/**
 * The little moments' timing (spec: Bumps, Pickups, anticipation and growth, Cozy nest, Reduce
 * Motion): plain numbers from the round, with no 3D in them, so the tests can check each beat and
 * the scene only lays out what these say.
 *
 * A bump's beat is read from the engine's own bonk timer, so Pause holds it exactly. A pickup's
 * ripple, the nest's celebration and the lean toward a pickup count the frames' seconds, which are
 * 0 while paused or held, so they hold too.
 */
import { BONK_MS, ENDING_MS, PROTECT_MS } from '../parade/tuning';
import type { ParadeState, ParadeView } from '../parade/engine';
import { easeStep } from '../three/path';
import type { Direction } from '../../grid/rules';

/** Seconds the nest's warm celebration plays before the result card (spec: Cozy nest, ~0.35 s). */
export const NEST_BEAT = 0.35;

/** The soft bonk: the Islander presses into what it met, then recoils (Google Snake: 0.30 s squish, 0.22 s recoil). */
export const PRESS_SECONDS = 0.25;
export const RECOIL_SECONDS = 0.22;
/** Squares pressed in, and squares travelled back by the recoil. */
export const PRESS_SQUARES = 0.3;
export const RECOIL_SQUARES = 0.7;
/** The squash at the press: height multiplied by this. */
export const SQUASH = 0.82;
/** The last heart: dizzy stars circle from the recoil's end until the result card. */
export const DIZZY_FROM = PRESS_SECONDS + RECOIL_SECONDS;
/** Turns a second the dizzy stars make round the Islander's head. */
export const DIZZY_HZ = 1.1;

/** The Islander leans in and Rilla perks up this close to a mango or the nest (spec: 1.7 to 2.0 squares). */
export const APPROACH_SQUARES = 1.85;
/** Seconds the lean takes to settle. */
export const APPROACH_TAU = 0.08;

/** The mango's zip into the Islander's hand. */
export const ZIP_SECONDS = 0.16;
/** The hop ripple starts this long after a pickup (Google Snake's +150 ms bulge), and runs from Rilla to the tail. */
export const RIPPLE_DELAY = 0.15;
/** Seconds between one place's hop and the next one's, each hop's length, and its height in squares. */
export const RIPPLE_GAP = 0.045;
export const HOP_SECONDS = 0.18;
export const HOP_HEIGHT = 0.12;
/** At the nest the whole line hops once together, over the nest's beat. */
export const NEST_HOP = 0.16;

/** Blinks a second while protected; never more than 3 flashes a second (WCAG 2.3.1). */
export const BLINK_HZ = 2.5;
/** The part of each blink the Islander is hidden for: each starts and ends with them in sight. */
export const BLINK_HIDDEN = [0.35, 0.65] as const;

const ease = (t: number) => 1 - (1 - t) * (1 - t);
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));

export type Bonk = { age: number; final: boolean };

/**
 * The bump being played, from the engine's own timer, written into `out`; or null. The last
 * heart's pose holds behind the card.
 */
export function bonkOf(s: Pick<ParadeState, 'phase' | 'timer' | 'end' | 'impact'>, out: Bonk): Bonk | null {
  if (!s.impact || s.impact.soft) return null;
  if (s.phase === 'bonk') out.age = (BONK_MS - s.timer) / 1000;
  else if (s.phase === 'ending') out.age = (ENDING_MS - s.timer) / 1000;
  else if (s.phase === 'over' && s.end === 'hearts') out.age = ENDING_MS / 1000;
  else return null;
  out.final = s.phase !== 'bonk';
  return out;
}

/** Squares along the way the Islander was going: in at the press, then back with the recoil. None with Reduce Motion. */
export function bonkShift(age: number, reduced: boolean): number {
  if (reduced) return 0;
  if (age < PRESS_SECONDS) return PRESS_SQUARES * ease(clamp01(age / 0.08));
  return PRESS_SQUARES - RECOIL_SQUARES * ease(clamp01((age - PRESS_SECONDS) / RECOIL_SECONDS));
}

/** The Islander's height at the bonk, as a share of their own: squashed at the press, back by the recoil's end. */
export function bonkSquash(age: number, reduced: boolean): number {
  if (reduced) return 1;
  if (age < PRESS_SECONDS) return 1 - (1 - SQUASH) * Math.sin(Math.PI * clamp01(age / PRESS_SECONDS)) ** 0.5;
  return 1;
}

/** How far place `index` (1 Rilla, 2 on the chicks) is lifted `age` seconds after a pickup. */
export function rippleLift(index: number, age: number, reduced: boolean): number {
  if (reduced || index < 1) return 0;
  const t = age - RIPPLE_DELAY - (index - 1) * RIPPLE_GAP;
  return t > 0 && t < HOP_SECONDS ? HOP_HEIGHT * Math.sin((Math.PI * t) / HOP_SECONDS) : 0;
}

/** The whole line's hop at the nest, `age` seconds into its beat. */
export function nestLift(age: number, reduced: boolean): number {
  if (reduced || age < 0 || age >= NEST_BEAT) return 0;
  return NEST_HOP * Math.sin((Math.PI * age) / NEST_BEAT);
}

const isProtected = (s: Pick<ParadeState, 'phase' | 'lives'>) =>
  s.lives.invulnerable > 0 && (s.phase === 'step' || s.phase === 'wait' || s.phase === 'grace');

/**
 * True while a blink hides the Islander. It runs on the protection's own time, which counts only
 * while the parade moves, so the Islander is always in sight while it waits or a grace pause holds.
 */
export function blinkHidden(s: Pick<ParadeState, 'phase' | 'lives'>, reduced: boolean): boolean {
  if (reduced || s.phase !== 'step' || !isProtected(s)) return false;
  const t = (PROTECT_MS / 1000 - s.lives.invulnerable) * BLINK_HZ,
    part = t - Math.floor(t);
  return part >= BLINK_HIDDEN[0] && part < BLINK_HIDDEN[1];
}

/** With Reduce Motion, protection is a steady outline instead of a blink. */
export const steadyOutline = (s: Pick<ParadeState, 'phase' | 'lives'>, reduced: boolean) => reduced && isProtected(s);

/** Where the Islander is drawn, in decimal squares: along its step, as the garden eases it. */
export function drawnHead(v: Pick<ParadeView, 'body' | 'next' | 'progress' | 'learning'>, out: { col: number; row: number }) {
  const head = v.body[0];
  if (!head) return out;
  const e = v.next ? easeStep(v.progress, v.learning) : 0;
  out.col = head.col + (v.next ? (v.next.col - head.col) * e : 0);
  out.row = head.row + (v.next ? (v.next.row - head.row) * e : 0);
  return out;
}

/**
 * Clever Chicks' gentle bounce (spec: Wrong tile, Soft stops): at a soft stop or a wrong tile the
 * Islander presses a little way toward it and springs back to their square, with no shake.
 */
export const NUDGE_SECONDS = 0.24;
export const NUDGE_SQUARES = 0.22;
/** Squares toward what the Islander pressed into, `age` seconds into the bounce. None with Reduce Motion. */
export function nudgeShift(age: number, reduced: boolean): number {
  if (reduced || age < 0 || age >= NUDGE_SECONDS) return 0;
  return NUDGE_SQUARES * Math.sin((Math.PI * age) / NUDGE_SECONDS);
}

/** One round's moments, laid out once a drawn frame. Its fields are rewritten in place. */
export class ParadeMoments {
  /** The latest pickup: seconds since, and its square. Null before the first. */
  pickup: { age: number; col: number; row: number } | null = null;
  /** Seconds into the nest's celebration, or null before it. */
  nest: number | null = null;
  /** 0 to 1: how far the Islander leans in toward a mango or the nest. */
  approach = 0;
  /** The bump being played, if any. */
  bonk: Bonk | null = null;
  /** Clever Chicks' bounce at a soft stop or a wrong tile: seconds since, and which way. Null before the first. */
  nudge: { age: number; dir: Direction } | null = null;
  /** The Islander's drawn square, this frame. */
  readonly head = { col: 0, row: 0 };
  private readonly playing: Bonk = { age: 0, final: false };
  private collected: number | null = null;
  private event: number | null = null;

  /** One drawn frame. `dt` is 0 while paused or held. */
  update(s: ParadeState, v: ParadeView, dt: number, reduced: boolean) {
    const step = Math.max(0, dt);
    drawnHead(v, this.head);
    if (this.pickup) this.pickup.age += step;
    if (this.nest !== null) this.nest += step;
    if (this.nudge) this.nudge.age += step;
    const pressed = s.learn?.nudge;
    if (this.event !== null && s.event !== this.event && pressed && (s.cue === 'stop' || s.cue === 'wrong')) this.nudge = { age: 0, dir: pressed.dir };
    // A new glide or an unfold ends the bounce at once, so none of it rides along.
    else if (this.nudge && (s.phase === 'step' || (s.event !== this.event && s.cue === 'unfold'))) this.nudge = null;
    this.event = s.event;
    // A round brought back part-way starts with nothing playing.
    if (this.collected !== null && s.collected > this.collected) {
      const at = s.body[0];
      if (s.phase === 'cleared') this.nest = 0;
      else this.pickup = { age: 0, col: at.col, row: at.row };
    }
    this.collected = s.collected;
    this.bonk = bonkOf(s, this.playing);
    const p = v.pickup,
      near = !!p && (s.phase === 'step' || s.phase === 'wait' || s.phase === 'grace')
        && Math.hypot(p.col - this.head.col, p.row - this.head.row) <= APPROACH_SQUARES;
    const want = near ? 1 : 0;
    if (reduced) this.approach = want;
    else if (step > 0) this.approach += (want - this.approach) * (1 - Math.exp(-step / APPROACH_TAU));
  }

  /** How far place `index` in the line is lifted this frame: the ripple after a pickup, or the nest's hop. */
  lift(index: number, reduced: boolean): number {
    const ripple = this.pickup ? rippleLift(index, this.pickup.age, reduced) : 0;
    return Math.max(ripple, this.nest !== null ? nestLift(this.nest, reduced) : 0);
  }
}
