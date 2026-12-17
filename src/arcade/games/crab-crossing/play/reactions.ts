/**
 * Reactions: how the Islander shows touch, hits and waiting. A finger down crouches them; a hit
 * plays its own animation (hits.ts) with what it leaves in the world (hitFx.ts); after it they
 * blink while protected, or wear a steady outline with Reduce Motion (outline.ts); and a child who
 * has stopped gets the bird (bird.ts).
 *
 * All of it sits on top of the round. The engine has already decided where the Islander stands, so
 * the animation ends there, and the child's next input cuts it short: control never waits.
 */
import type { Scene } from 'three';
import type { IslanderRig } from '../../../kit3d/islander';
import type { SceneMaterials } from '../../../kit3d/paint';
import type { CrossingState, CrossingView } from '../crossing/engine';
import { HELPER_PACE, PACE } from '../crossing/tuning';
import type { World } from '../crossing/world';
import { CENTER_COLUMN } from '../three/camera';
import { hopArcHeight, hopEaseOut, ISLANDER_SCALE } from '../three/hop';
import { IdleBird } from './bird';
import { HitFx } from './hitFx';
import { BLINK_FROM, clearPose, copyPose, fadePose, hitAge, poseHit, restingPose, type HitScene } from './hits';
import { SteadyOutline } from './outline';

/** Seconds for the crouch to reach full depth, and to let go. */
export const CROUCH_IN = 0.06;
export const CROUCH_OUT = 0.05;
/** Blinks a second while protected after a hit. */
export const BLINK_HZ = 9;
/** Seconds for an animation the child cut short to let go of the Islander. */
export const LET_GO = 0.07;

/** What a reaction does to the Islander this frame, on top of where the hop puts them. */
export type IslanderReaction = {
  /** 0 standing to 1 fully crouched. */
  crouch: number;
  visible: boolean;
  /** World units added to the hopped position. */
  offset: { x: number; y: number; z: number };
  /** Radians added to the facing. */
  turn: number;
  /** Multiplies the rig's scale on each axis: a squash is y below 1. */
  scale: { x: number; y: number; z: number };
};
export const restingReaction = (): IslanderReaction => ({ crouch: 0, visible: true, offset: { x: 0, y: 0, z: 0 }, turn: 0, scale: { x: 1, y: 1, z: 1 } });

/** Protected after a hit, or out of hearts while the last hit plays. */
const isProtected = (s: CrossingState) => s.lives.invulnerable > 0 || s.phase === 'ending';

/** The crouch and the blink, written into `out`. */
export function react<T extends Pick<IslanderReaction, 'crouch' | 'visible'>>(out: T, s: CrossingState, held: boolean, dt: number, clock: number, reduced: boolean): T {
  const want = held && !s.hop && s.phase === 'play' ? 1 : 0;
  if (s.hop) out.crouch = 0;
  else if (want > out.crouch) out.crouch = Math.min(1, out.crouch + dt / CROUCH_IN);
  else out.crouch = Math.max(0, out.crouch - dt / CROUCH_OUT);
  out.visible = !isProtected(s) || reduced || Math.floor(clock * BLINK_HZ * 2) % 2 === 0;
  return out;
}

/** The Islander's reactions in the 3D scene. One per round; its frame is rewritten in place. */
export class IslanderReactions {
  readonly frame = restingReaction();
  private readonly fx: HitFx;
  private readonly bird: IdleBird;
  private readonly outline: SteadyOutline;
  private readonly hit = restingPose();
  /** The hit as it was last drawn, let go of over LET_GO when the child cuts it short. */
  private readonly last = restingPose();
  private letGo = 0;
  /** Where the Islander was last drawn with no hit playing: a hit starts from there. */
  private readonly drawn = { x: 0, y: 0, z: 0 };
  private seen = false;
  private outlined = false;

  constructor(
    protected readonly scene: Scene,
    private readonly world: World,
    materials: SceneMaterials,
  ) {
    this.fx = new HitFx(scene);
    this.bird = new IdleBird(scene, materials);
    this.outline = new SteadyOutline(materials.ink);
  }

  /** One drawn frame of `s`. `dt` is 0 while paused; `clock` is the scene's clock and `idle` the time since the last input, in seconds. */
  update(s: CrossingState, view: CrossingView, held: boolean, idle: number, dt: number, clock: number, reduced: boolean): IslanderReaction {
    const f = react(this.frame, s, held, dt, clock, reduced),
      p = this.hit,
      age = hitAge(s, reduced);
    if (age !== null && s.impact) {
      poseHit(p, age, this.sceneOf(s), reduced);
      copyPose(this.last, p);
      this.letGo = LET_GO;
      this.fx.show(s.impact, age, reduced);
      if (age < BLINK_FROM) f.visible = true;
    } else {
      this.fx.hide();
      // Cut short by input, the pose eases off; played out, it has already come to rest.
      this.letGo = reduced ? 0 : Math.max(0, this.letGo - dt);
      if (this.letGo > 0) fadePose(p, this.last, this.letGo / LET_GO);
      else clearPose(p);
      this.remember(view);
    }
    f.offset.x = p.offset.x;
    f.offset.y = p.offset.y;
    f.offset.z = p.offset.z;
    f.turn = p.turn;
    f.scale.x = p.scale.x;
    f.scale.y = p.scale.y;
    f.scale.z = p.scale.z;
    this.outlined = reduced && isProtected(s);
    const waiting = s.phase === 'play' && !s.hop && !view.counting && this.world.row(s.row).kind === 'rest';
    this.bird.update(waiting, idle, s.row, s.x, dt, reduced);
    return f;
  }

  /** The parts of a pose only the rig itself can show: the tumble, the limbs, the shadow and the outline. */
  readonly pose = (rig: IslanderRig) => {
    const { hit: p } = this,
      sink = p.offset.y < -0.1;
    // Roll about the world's forward axis after the facing, so a tumble goes the tram's way whichever way they faced.
    rig.root.rotation.order = 'ZXY';
    rig.root.rotation.z = p.roll;
    if (p.flail > 0) {
      rig.armL.rotation.z -= p.flail * 2.1;
      rig.armR.rotation.z += p.flail * 2.1;
      rig.thighL.rotation.z -= p.flail * 0.42;
      rig.thighR.rotation.z += p.flail * 0.42;
    }
    // The shadow stays on the ground below them, and goes while they are rolled over or under water.
    rig.shadow.visible = !sink && p.roll === 0;
    if (p.offset.y > 0) rig.shadow.position.y -= p.offset.y / (ISLANDER_SCALE * p.scale.y);
    this.outline.show(rig.root, this.outlined);
  };

  private sceneOf(s: CrossingState): HitScene {
    const impact = s.impact!,
      lane = this.world.row(impact.row).lane;
    return {
      impact,
      home: { row: s.row, x: s.x },
      from: this.seen ? this.drawn : null,
      drift: lane ? lane.dir * lane.speed * (s.helper ? HELPER_PACE / PACE : 1) : 1,
    };
  }

  private remember({ hop, row, column }: CrossingView) {
    const d = this.drawn,
      e = hop ? hopEaseOut(hop.progress) : 0;
    d.x = (hop ? hop.fromColumn + (hop.toColumn - hop.fromColumn) * e : column) - CENTER_COLUMN;
    d.y = hop ? hopArcHeight(hop.progress) : 0;
    d.z = -(hop ? hop.fromRow + (hop.toRow - hop.fromRow) * e : row);
    this.seen = true;
  }

  dispose() {
    this.fx.dispose();
    this.bird.dispose();
    this.outline.dispose();
  }
}
