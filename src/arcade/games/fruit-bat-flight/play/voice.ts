/**
 * What VoiceOver says in the flying worlds (spec: Controls and access): "Tap to fly", the 3, 2, 1 count, a hit
 * with the hearts left, every fifth tree and the result. These worlds are about timing, so it says only what
 * matters and never on every frame. Pure: the flight's states and the time that passed go in, a few short words
 * come out, and only when something happens (as Crab Crossing's play/voice.ts).
 *
 * Nothing piles up: everything one frame brings is said as one line, and a tree is never read while a hit is
 * still being read (`HIT_HOLD`), so the hit and the hearts left are always heard whole. Screen-reader text
 * only: no line here is recorded audio. The words are pinned in tests/flight-every-way-voice.test.ts.
 */
import type { FlightResult, FlightState } from '../flight/engine';
import { COUNT_TICKS } from '../flight/tuning';

/** How long a hit's words take to read (seconds of real time): no tree is announced until they are done. */
export const HIT_HOLD = 2.5;
/** Trees are announced at every multiple of this. */
export const TREES_EVERY = 5;

/** The words, one place, so the tests pin them exactly. */
export const FLIGHT_SAY = {
  tapToFly: 'Tap to fly.',
  count: (n: 3 | 2 | 1) => `${n}.`,
  hit: (hearts: number) => (hearts === 0 ? 'Bump! No hearts left.' : `Bump! ${hearts} ${hearts === 1 ? 'heart' : 'hearts'} left.`),
  hearts: (hearts: number) => `${hearts} ${hearts === 1 ? 'heart' : 'hearts'} left.`,
  trees: (passed: number, target: number | null) => (target === null ? `${passed} trees.` : `${passed} of ${target} trees.`),
  result: (r: Pick<FlightResult, 'outcome' | 'score' | 'detail'>, endless: boolean) => {
    const first = r.outcome === 'cleared' ? 'You made it!' : r.outcome === 'stopped' ? 'Finished.' : 'Out of hearts.';
    // The result line's dots read as pauses.
    const detail = `${r.detail.split(' · ').join(', ')}.`;
    return endless ? `${first} Score ${r.score}. ${detail}` : `${first} ${detail}`;
  },
} as const;

const TAP_TO_FLY = new Set<FlightState['phase']>(['start', 'hover', 'ready']);
const COUNT_PHASE = 'count';
const ENDED = new Set<FlightState['phase']>(['cleared', 'over', 'stopped']);


export class FlightAnnouncer {
  private started = false;
  /** Real seconds left in which a hit is still being read. */
  private hitLeft = 0;
  constructor(
    /** Trees to pass in a level; null in Endless. */
    private readonly target: number | null,
    private readonly result: (s: FlightState) => Pick<FlightResult, 'outcome' | 'score' | 'detail'> | null,
  ) {}

  /** The number the count shows (3, 2 or 1), or null outside it: the HUD's own rule (play/hud.ts). */
  private count(s: FlightState): 3 | 2 | 1 | null {
    return s.phase === COUNT_PHASE ? (Math.min(3, Math.ceil((s.count / COUNT_TICKS) * 3)) as 3 | 2 | 1) : null;
  }

  /** The words for going from `was` to `s`, `dt` real seconds later; null when nothing is worth saying. */
  next(was: FlightState, s: FlightState, dt: number): string | null {
    this.hitLeft = Math.max(0, this.hitLeft - Math.max(0, dt));
    if (!this.started) {
      this.started = true;
      // A screen reader that comes to a flight already ended hears nothing: the result card speaks for itself.
      if (ENDED.has(s.phase) || s.phase === 'landing') return null;
      if (TAP_TO_FLY.has(s.phase)) return FLIGHT_SAY.tapToFly;
      const n = this.count(s);
      return n === null ? null : FLIGHT_SAY.count(n);
    }
    const parts: string[] = [];
    const end = ENDED.has(s.phase) && !ENDED.has(was.phase) ? this.result(s) : null;
    const hit = s.lives.hit > was.lives.hit;
    if (hit) {
      parts.push(FLIGHT_SAY.hit(s.lives.hearts));
      this.hitLeft = HIT_HOLD;
    } else if (!end && (s.lives.hearts !== was.lives.hearts || s.lives.maxHearts !== was.lives.maxHearts)) {
      // Helper switched in the middle of a flight changes the hearts; say how many are left. Switched off
      // after three or more hits it ends the flight instead, and the result says so on its own.
      parts.push(FLIGHT_SAY.hearts(s.lives.hearts));
    }
    if (end) {
      parts.push(FLIGHT_SAY.result(end, this.target === null));
      return this.say(parts);
    }
    // Every fifth tree, never over a hit still being read.
    if (s.passed > was.passed && this.hitLeft === 0) {
      const fifth = Math.floor(s.passed / TREES_EVERY) * TREES_EVERY;
      if (fifth > was.passed && fifth > 0) parts.push(FLIGHT_SAY.trees(fifth, this.target));
    }
    if (TAP_TO_FLY.has(s.phase) && s.phase !== was.phase) parts.push(FLIGHT_SAY.tapToFly);
    const n = this.count(s);
    if (n !== null && n !== this.count(was)) parts.push(FLIGHT_SAY.count(n));
    return this.say(parts);
  }

  private say(parts: string[]): string | null {
    return parts.length ? parts.join(' ') : null;
  }
}
