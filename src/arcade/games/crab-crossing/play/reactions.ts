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
import { HELPER_PACE, PACE, PROTECT_TICKS, TICKS_PER_SECOND } from '../crossing/tuning';
import type { World } from '../crossing/world';
import { CENTER_COLUMN } from '../three/camera';
import { hopArcHeight, hopEaseOut, ISLANDER_SCALE } from '../three/hop';
import { IdleBird } from './bird';
import { HitFx } from './hitFx';
import { BLINK_FROM, clearPose, copyPose, fadePose, hitAge, poseHit, restingPose, type HitPlace, type HitScene, type ShownArea } from './hits';
import { SteadyOutline } from './outline';

/** Seconds for the crouch to reach full depth, and to let go. */
export const CROUCH_IN = 0.06;
export const CROUCH_OUT = 0.05;
/** Blinks a second while protected after a hit. Never more than 3 of anything flash in a second (WCAG 2.3.1). */
export const BLINK_HZ = 2.5;
/** The part of each blink the Islander is hidden for: each starts and ends with them in sight. */
export const BLINK_HIDDEN = [0.35, 0.65] as const;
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

/** Protected after a hit, with the round still going: nothing is shown once it is ending or over. */
const isProtected = (s: CrossingState) => s.phase === 'play' && s.lives.invulnerable > 0;

/** True while a blink hides the Islander. It runs on the protection's own time, so no hop, splash or pause adds a flash. */
function blinkedOut(s: CrossingState): boolean {
  if (!isProtected(s)) return false;
  if (s.impact && (s.tick - s.impact.tick) / TICKS_PER_SECOND + s.carry < BLINK_FROM) return false;
  const t = (PROTECT_TICKS / TICKS_PER_SECOND - s.lives.invulnerable + s.carry - BLINK_FROM) * BLINK_HZ,
    part = t - Math.floor(t);
  return part >= BLINK_HIDDEN[0] && part < BLINK_HIDDEN[1];
}

/** The crouch and the blink, written into `out`. */
export function react<T extends Pick<IslanderReaction, 'crouch' | 'visible'>>(out: T, s: CrossingState, held: boolean, dt: number, reduced: boolean): T {
  const want = held && !s.hop && s.phase === 'play' ? 1 : 0;
  if (s.hop) out.crouch = 0;
  else if (want > out.crouch) out.crouch = Math.min(1, out.crouch + dt / CROUCH_IN);
  else out.crouch = Math.max(0, out.crouch - dt / CROUCH_OUT);
  out.visible = reduced || !blinkedOut(s);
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
  /** The hit being drawn, filled in place each frame. */
  private readonly place: HitPlace = { row: 0, x: 0 };
  private readonly hitScene: HitScene = { impact: { kind: 'car', row: 0, x: 0, tick: 0 }, home: this.place, from: null, drift: 1, shown: null };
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

  /** One drawn frame of `s`. `dt` is 0 while paused, `idle` is the seconds since the last input, and `shown` is what the camera shows this frame. */
  update(s: CrossingState, view: CrossingView, held: boolean, idle: number, dt: number, shown: ShownArea, reduced: boolean): IslanderReaction {
    const f = react(this.frame, s, held, dt, reduced),
      p = this.hit,
      age = hitAge(s, reduced);
    if (age !== null && s.impact) {
      poseHit(p, age, this.sceneOf(s, shown), reduced);
      copyPose(this.last, p);
      this.letGo = LET_GO;
      this.fx.show(s.impact, age, reduced);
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

  private sceneOf(s: CrossingState, shown: ShownArea): HitScene {
    const at = this.hitScene,
      impact = s.impact!,
      lane = this.world.row(impact.row).lane;
    this.place.row = s.row;
    this.place.x = s.x;
    at.impact = impact;
    at.from = this.seen ? this.drawn : null;
    at.drift = lane ? lane.dir * lane.speed * (s.helper ? HELPER_PACE / PACE : 1) : 1;
    at.shown = shown;
    return at;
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
