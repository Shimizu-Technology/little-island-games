/**
 * Which world's scenery the grove shows (spec: "What makes each world different" and Endless: "Scenery
 * cycles to the next world palette every 4 waves (repeating after World 6) without changing rules").
 *
 * A level plays in its own world from start to end. Endless starts in Coconut Cove and moves on to the
 * next world every four waves, then starts again after the last. It cycles only through the worlds the
 * off switch plays in 3D, so while only World 1 is on (the checkpoint build) Endless stays in Coconut
 * Cove, as the spec asks. The move is drawn, never played: the palette and the scenery ease across the
 * 2.0 s wave break after every fourth wave, and nothing here is read by the rules.
 *
 * Pure, and loaded with the arcade: it builds nothing, so the 3D board still loads only when a round shows it.
 */
import type { WorldId } from '../../../types';
import type { PatrolLevel } from '../patrol/levels';
import type { PatrolView } from '../patrol/view';
import { BREAK_TICKS, TICKS_PER_SECOND } from '../patrol/tuning';
import { palm3DLevel, PALM_3D, type PalmSwitch } from './choose';

/** A world the 3D grove can be drawn as: every arcade world, not Number Grove. */
export type SceneryWorld = Exclude<WorldId, 'learn'>;
/** Endless waves in each world before the scenery moves on. */
export const WAVES_PER_WORLD = 4;
/** The scenery eases across the whole wave break, 2.0 s. */
export const SCENERY_EASE_SECONDS = BREAK_TICKS / TICKS_PER_SECOND;
/** The arcade worlds in the order Endless meets them. */
const ORDER: readonly SceneryWorld[] = ['w1', 'w2', 'w3', 'w4', 'w5', 'w6'];

/** `t` of the way from one world's scenery to the next: 0 is all `from`, 1 is all `to`. */
export type SceneryBlend = { readonly from: SceneryWorld; readonly to: SceneryWorld; readonly t: number };

/**
 * The worlds a round's grove can show, in order: a level's own world, or Endless's cycle. Endless always
 * starts in Coconut Cove and adds each later world the switch plays in 3D (a world plays in 3D only while
 * it has proved seeds), so the cycle follows the switch a test passes.
 */
export function sceneryCycle(level: Pick<PatrolLevel, 'world'> | 'endless', on: PalmSwitch = PALM_3D): readonly SceneryWorld[] {
  if (level !== 'endless') return [level.world as SceneryWorld];
  return ORDER.filter((world, i) => i === 0 || palm3DLevel({ id: `${world}-1`, world }, on) !== null);
}

/** Endless's world for a wave: a new one every four waves, repeating after the last. */
export function worldForWave(cycle: readonly SceneryWorld[], wave: number): SceneryWorld {
  return cycle[Math.floor(Math.max(0, wave - 1) / WAVES_PER_WORLD) % cycle.length];
}

const smooth = (u: number) => {
  const t = Math.max(0, Math.min(1, u));
  return t * t * (3 - 2 * t);
};

/**
 * The scenery for what the rules show now. During the break after every fourth Endless wave it eases from
 * this world to the next, smoothly from 0 to 1 across the break, so the frame the next wave starts already
 * shows the next world in full: no jump, and the break is no longer than any other.
 */
export function sceneryAt(v: Pick<PatrolView, 'wave' | 'stage' | 'rest'>, cycle: readonly SceneryWorld[]): SceneryBlend {
  const from = worldForWave(cycle, v.wave);
  if (v.stage !== 'break') return { from, to: from, t: 0 };
  const to = worldForWave(cycle, v.wave + 1);
  if (to === from) return { from, to, t: 0 };
  return { from, to, t: smooth(1 - v.rest / SCENERY_EASE_SECONDS) };
}
