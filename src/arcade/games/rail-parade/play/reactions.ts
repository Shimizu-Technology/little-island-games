/**
 * Reactions and effects: what the garden does and sounds like when something happens (spec:
 * Bumps, Pickups, anticipation and growth, Cozy nest, Sound, Haptics, Reduce Motion).
 *
 * `paradeSounds` names the sounds for each cue; the board hands them to the arcade's own player,
 * which follows the sound setting and goes quiet on Pause. `ParadeReactions` lays the little
 * moments over the walk: the Islander's lean toward a pickup, the bonk and recoil, the blink (or
 * steady outline) while protected, Rilla perking up, the hop ripple and the effects in `fx.ts`.
 * The engine has already decided where everyone stands, so all of it sits on top and never holds
 * up control.
 */
import type { Scene } from 'three';
import { Box3, Vector3 } from 'three';
import type { Direction } from '../../grid/rules';
import type { ParadeCue, ParadeState, ParadeView } from '../parade/engine';
import { colToX, rowToZ } from '../three/frame';
import type { RailGarden } from '../three/GardenWorld';
import { ISLANDER_SCALE } from '../three/pose';
import { MomentFx } from './fx';
import { blinkHidden, bonkShift, bonkSquash, DIZZY_FROM, nudgeShift, ParadeMoments, steadyOutline } from './moments';
import { SteadyOutline } from './outline';

export { NEST_BEAT } from './moments';

/**
 * Every sound the round can ask for: the engine's cues (Clever Chicks' among them) and Rilla's cheer.
 */
export type ParadeSound = ParadeCue | 'cheer' | 'wrong' | 'fence';
export type ParadePlay = { key: string; haptic: boolean };

/**
 * The sounds for one cue, each with no wait before it. `heading` is the way the parade now goes:
 * the turn swoosh is a little higher going up and lower going down. Haptics follow the spec: a
 * light tick on a turn, a crisp pop on a pickup, a warm pulse at the nest and a soft thud on a
 * bump; nothing on a soft stop, a wrong tile or a cheer.
 */
export function paradeSounds(sound: ParadeSound, heading: Direction): ParadePlay[] {
  switch (sound) {
    case 'go':
    case 'turn':
    case 'save':
      return [{ key: `rail-swoosh-${heading}`, haptic: true }];
    case 'mango':
    case 'tile':
      return [{ key: 'rail-mango', haptic: true }, { key: 'rail-chick', haptic: false }];
    case 'nest':
      return [{ key: 'rail-cozy', haptic: true }];
    case 'bump':
      return [{ key: 'rail-bonk', haptic: true }];
    // Clever Chicks' soft stops and its unfold ("Let's make room!") rustle with no haptic.
    case 'soft':
    case 'fence':
    case 'stop':
    case 'unfold':
      return [{ key: 'rail-rustle', haptic: false }];
    case 'wrong':
      return [{ key: 'rail-boop', haptic: false }];
    case 'cheer':
      return [{ key: 'rail-cheer', haptic: false }];
    default:
      return [];
  }
}

/** Forward lean of the Islander's body at a pickup's door, in radians. */
export const LEAN = 0.32;
/** Rilla perking up: her chin lifts this much, she stands this much taller, and turns toward the pickup by up to this. */
export const PERK_TILT = 0.22;
export const PERK_STRETCH = 0.1;
export const PERK_LOOK = 0.7;
/** At the recoil Rilla gives way by this share of the Islander's step back. */
const RILLA_GIVE = 0.45;
/**
 * The dizzy stars circle this far above the top of the Islander's head, hair and hat included,
 * measured from the head's own bounding box each frame: their lowest point stays clear of it.
 */
export const DIZZY_CLEAR = 0.3;
/**
 * Where the bonk's stars burst, seen from the 65° camera, so the Islander's body never hides them
 * (spec: Bumps). Bumping up the garden they burst over the Islander's head; bumping down, out in
 * front of their feet, toward the camera; bumping sideways, beside their head. In squares, from
 * the middle of the Islander's square: how far above the top of their head, how far out in front
 * and at what height, and how far out to the side and how far below the top of their head.
 */
export const BURST_OVER = 0.75;
export const BURST_FRONT = 1.25;
export const BURST_FRONT_Y = 0.45;
export const BURST_SIDE = 0.75;
export const BURST_SIDE_DROP = 0.2;

/** Shortest signed angle from a to b. */
function angleTo(a: number, b: number) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** The 3D effects over the parade, built with the stage and disposed with it. */
export class ParadeReactions {
  readonly moments = new ParadeMoments();
  readonly fx: MomentFx;
  readonly outline: SteadyOutline;
  private readonly _v = new Vector3();
  private readonly box = new Box3();
  private readonly at = { x: 0, y: 0, z: 0 };
  private readonly to = { x: 0, y: 0, z: 0 };
  private readonly puff = { x: 0, y: 0, z: 0 };
  /** The top of the Islander's head standing, hair and hat included, above the ground in squares. */
  readonly crown: number;

  constructor(
    readonly scene: Scene,
    private readonly garden: RailGarden,
  ) {
    this.fx = new MomentFx(scene, garden.materials);
    this.outline = new SteadyOutline(garden.materials.ink);
    // Measured once from the built rig: its head's top over its feet, at the parade's scale.
    const root = garden.islander.root;
    root.updateMatrixWorld(true);
    this.crown = ((this.box.setFromObject(garden.islander.head).max.y - root.position.y) / root.scale.y) * ISLANDER_SCALE;
  }

  /** Before the garden is laid out: the moments' clocks, and each place's hop in the line. */
  update(s: ParadeState, v: ParadeView, dt: number, reduced: boolean) {
    const mo = this.moments, lift = this.garden.lift;
    mo.update(s, v, dt, reduced);
    const n = Math.min(v.body.length + 1, lift.length);
    for (let i = 0; i < lift.length; i++) lift[i] = i < n ? mo.lift(i, reduced) : 0;
  }

  /** After the garden is laid out: what the moments do to the Islander and Rilla, and the effects. */
  pose(s: ParadeState, v: ParadeView, reduced: boolean) {
    const g = this.garden, rig = g.islander, root = rig.root, rilla = g.rilla, mo = this.moments, fx = this.fx;
    const shown = v.body.length > 0;
    fx.begin();

    // Leaning in toward the mango or the nest.
    rig.spine.rotation.x = -LEAN * mo.approach;

    // The bonk: a press and a recoil along the way the Islander met it, with a squash.
    const bonk = mo.bonk, impact = s.impact;
    if (bonk && impact && shown) {
      const head = v.body[0],
        dc = Math.sign(impact.col - head.col),
        dr = Math.sign(impact.row - head.row),
        shift = bonkShift(bonk.age, reduced),
        squash = bonkSquash(bonk.age, reduced);
      root.position.x += dc * shift;
      root.position.z += dr * shift;
      root.scale.y *= squash;
      if (squash !== 1) {
        root.scale.x /= Math.sqrt(squash);
        root.scale.z /= Math.sqrt(squash);
      }
      // The last heart: a dizzy wobble under the stars.
      if (bonk.final && !reduced && bonk.age >= DIZZY_FROM) root.rotation.y += 0.22 * Math.sin((bonk.age - DIZZY_FROM) * Math.PI * 2 * 1.6);
      const back = Math.min(0, shift) * RILLA_GIVE;
      rilla.position.x += dc * back;
      rilla.position.z += dr * back;
      const at = this.at, puff = this.puff, x = colToX(v.cols, head.col), z = rowToZ(v.rows, head.row);
      puff.x = x + dc * 0.5;
      puff.z = z + dr * 0.5;
      if (dc !== 0) {
        at.x = x + dc * BURST_SIDE;
        at.y = this.crown - BURST_SIDE_DROP;
        at.z = z;
      } else if (dr > 0) {
        at.x = x;
        at.y = BURST_FRONT_Y;
        at.z = z + BURST_FRONT;
      } else {
        at.x = x;
        at.y = this.crown + BURST_OVER;
        at.z = z - 0.5;
      }
      fx.bonk(at, puff, bonk.age, reduced);
    }

    // Clever Chicks: a soft stop or a wrong tile presses the Islander gently toward it and back.
    const nudge = mo.nudge;
    if (nudge && shown && v.learning) {
      const k = nudgeShift(nudge.age, reduced),
        dc = nudge.dir === 'left' ? -1 : nudge.dir === 'right' ? 1 : 0,
        dr = nudge.dir === 'up' ? -1 : nudge.dir === 'down' ? 1 : 0;
      root.position.x += dc * k;
      root.position.z += dr * k;
    }

    // Protected: a blink, or a steady outline with Reduce Motion.
    root.visible = shown && !blinkHidden(s, reduced);
    this.outline.show(root, shown && steadyOutline(s, reduced));

    // Rilla perks up and looks toward the pickup.
    const a = mo.approach;
    rilla.scale.set(1, 1 + PERK_STRETCH * a, 1);
    if (a > 0 && v.pickup && v.body.length > 1) {
      rilla.position.y += 0.03 * a;
      rilla.rotation.x += PERK_TILT * a;
      const want = Math.atan2(-(v.pickup.col - (rilla.position.x + (v.cols - 1) / 2)), -(v.pickup.row - (rilla.position.z + (v.rows - 1) / 2)));
      rilla.rotation.y += Math.max(-PERK_LOOK, Math.min(PERK_LOOK, angleTo(rilla.rotation.y, want))) * a;
    }

    root.updateMatrixWorld(true);
    rilla.updateMatrixWorld(true);

    if (bonk?.final && shown) {
      rig.head.getWorldPosition(this._v);
      this.at.x = this._v.x;
      this.at.y = this.box.setFromObject(rig.head).max.y + DIZZY_CLEAR;
      this.at.z = this._v.z;
      fx.dizzy(this.at, bonk.age, reduced);
    }

    // The mango zips from where it lay into the Islander's hand.
    const pick = mo.pickup;
    // A learning tile stays a tile: no mango zips from it.
    if (pick && shown && !v.learning) {
      rig.foreR.getWorldPosition(this._v);
      this.at.x = colToX(v.cols, pick.col);
      this.at.y = 0.2;
      this.at.z = rowToZ(v.rows, pick.row);
      this.to.x = this._v.x;
      this.to.y = this._v.y - 0.12;
      this.to.z = this._v.z;
      fx.catch(this.at, this.to, pick.age, reduced);
    }

    // The nest's warm celebration, under the Islander standing on it.
    if (mo.nest !== null && shown) {
      this.at.x = colToX(v.cols, v.body[0].col);
      this.at.y = 0;
      this.at.z = rowToZ(v.rows, v.body[0].row);
      fx.nest(this.at, mo.nest, reduced);
    }
    fx.end();
  }

  dispose() {
    this.outline.dispose();
    this.fx.dispose();
  }
}
