/**
 * One Fruit Splash round outside React (design note §1, rule 2): the engine's state, the touches waiting for the next
 * drawn frame, and the moments the result is fixed and final. The board feeds it lagoon points; every rule runs in the
 * engine (splash/engine.ts).
 *
 * - Touches queue in arrival order and are applied at the start of the next drawn frame, before time moves.
 * - A move or lift whose id never touched down on the surface while it was active is dropped, whatever the engine is
 *   doing, so a drag that began on a control can never slice.
 * - Pause (the board going inactive: the Pause sheet, leaving the app, an iPad's four- or five-finger app switch) lets
 *   go of the queue and sends the engine's own pause, which lifts every finger. Coming back waits for a tap, then the
 *   3, 2, 1 count. Any change of size (an iPad turned between upright and sideways) freezes it the same way (`hold`).
 * - A 180° flip that keeps the size (a phone from one sideways way to the other, an upright iPad turned over) never
 *   freezes: every touch ends as if lifted, and play goes on (`flip`).
 * - The round's end (splash p1.21): the result is fixed at the last cut or Finish (`onEnd`), and the card opens
 *   (`onDone`) only after the end beat (endBeat.ts), counted in drawn seconds of play, so a held board's beat waits.
 *   After Free Play's Finish the beat waits for what is still in the air to be down, within its cap (splash p1.24).
 *   The card is handed the result fixed at the last cut; the engine's result is never read again.
 */
import { createSplash, splashReduce, splashResult, splashStep, type SplashInput, type SplashResult, type SplashState } from '../splash/engine';
import { splashLevel } from '../splash/levels';
import { COUNT_TICKS, MAX_STEP_SECONDS, TICKS_PER_SECOND } from '../splash/tuning';
import type { LevelId } from '../../../types';
import { PUFF_SECONDS } from './frame';
import { endBeatSeconds } from './endBeat';

const TICK: SplashInput = { type: 'tick' };
/** A quarter second of play: a size change before this is the arena's opening layout, not a turn. */
export const SETTLE_TICKS = TICKS_PER_SECOND / 4;

/**
 * What the board's own words and controls show, published only when it changes. `bigSplashes` counts the round's big
 * splashes so far: Flip's cheer, its sound and VoiceOver's line read it (splash p1.15, p1.17).
 */
export type SplashHud = {
  readonly score: number; readonly bigSplashes: number; readonly hold: SplashState['hold']; readonly count: 1 | 2 | 3 | null; readonly over: boolean;
  /** The puffer fish sliced in the last 0.8 s, and where: the board shows −3 there. */
  readonly puff: { readonly id: number; readonly x: number; readonly y: number } | null;
};
/** The latest puffer fish sliced, while its −3 shows. */
function puffOf(s: SplashState): SplashHud['puff'] {
  for (let i = s.events.length - 1; i >= 0; i--) {
    const e = s.events[i];
    if (e.kind === 'puff') return s.tick - e.tick < PUFF_SECONDS * TICKS_PER_SECOND ? { id: e.id, x: e.x, y: e.y } : null;
  }
  return null;
}
export const hudOf = (s: SplashState): SplashHud => ({
  puff: puffOf(s),
  score: s.score,
  bigSplashes: s.bigSplashes,
  hold: s.hold,
  count: s.hold === 'count' && s.count > 0 ? (Math.ceil((s.count * 3) / COUNT_TICKS) as 1 | 2 | 3) : null,
  over: s.phase !== 'play',
});
const sameHud = (a: SplashHud, b: SplashHud) => a.puff?.id === b.puff?.id && a.score === b.score && a.bigSplashes === b.bigSplashes && a.hold === b.hold && a.count === b.count && a.over === b.over;

export type SplashRunOptions = { level: LevelId | 'endless'; seed: number; helper: boolean };
export type SplashFixed = { result: SplashResult; helped: boolean };

export class SplashRun {
  state: SplashState;
  active = false;
  helper: boolean;
  onHud: (hud: SplashHud) => void = () => {};
  /** The round ended: its result, `helped` included, is fixed from here. */
  onEnd: (fixed: SplashFixed) => void = () => {};
  /** The result card may open. */
  onDone: (result: SplashResult) => void = () => {};
  private readonly waiting: SplashInput[] = [];
  /** Ids that touched down on the surface while it was active and haven't lifted. */
  private readonly fingers = new Set<number>();
  private hud: SplashHud;
  private ended = false;
  private done = false;
  /** The result fixed at the round's end, and the seconds of the end beat drawn since. */
  private fixed: SplashFixed | null = null;
  private beat = 0;
  /** Reduce Motion's shorter end beat. */
  reduced = false;

  constructor(o: SplashRunOptions) {
    this.state = createSplash(o.level === 'endless' ? 'endless' : splashLevel(o.level), o.seed, o.helper);
    this.helper = o.helper;
    this.hud = hudOf(this.state);
  }
  get currentHud() {
    return this.hud;
  }
  /** Seconds of the end beat drawn so far: 0 until the round ends. */
  get afterEnd() {
    return this.beat;
  }
  configure(o: { active: boolean; helper: boolean; reduced?: boolean; onHud: (hud: SplashHud) => void; onEnd: (fixed: SplashFixed) => void; onDone: (result: SplashResult) => void }) {
    const was = this.active;
    this.active = o.active;
    this.reduced = !!o.reduced;
    this.onHud = o.onHud;
    this.onEnd = o.onEnd;
    this.onDone = o.onDone;
    if (o.helper !== this.helper) {
      this.helper = o.helper;
      this.apply({ type: 'helper', on: o.helper });
    }
    if (!o.active && was) {
      this.release();
      this.apply({ type: 'pause' });
    } else if (o.active && !was && this.state.hold === 'paused') this.apply({ type: 'resume' });
  }
  /** The screen changed size mid-round: freeze as Pause does and wait for the tap. The opening layout holds nothing. */
  hold() {
    if (!this.active || this.state.phase !== 'play' || this.state.tick < SETTLE_TICKS) return;
    this.release();
    this.apply({ type: 'pause' });
    this.apply({ type: 'resume' });
  }
  /**
   * The screen turned 180° and kept its size: every finger ends as if lifted, their chains close as a lift closes
   * them, and their ids stay dead until they touch down again. Time keeps running; nothing waits for a tap.
   */
  flip() {
    if (this.state.phase !== 'play') return;
    this.release();
    this.apply({ type: 'releaseAll' });
  }
  touchDown(id: number, x: number, y: number) {
    if (!this.active) return;
    this.fingers.add(id);
    this.waiting.push({ type: 'down', id, x, y });
  }
  touchMove(id: number, x: number, y: number) {
    if (this.fingers.has(id)) this.waiting.push({ type: 'move', id, x, y });
  }
  touchUp(id: number) {
    if (this.fingers.delete(id)) this.waiting.push({ type: 'up', id });
  }
  /** The system took the touch, or the surface went away: let go of that finger, or of every one. */
  touchCancel(id: number | null) {
    for (const f of id === null ? [...this.fingers] : [id]) if (this.fingers.delete(f)) this.waiting.push({ type: 'cancel', id: f });
  }
  /** A screen reader's activation: the resuming tap. */
  readerTap() {
    if (this.active) this.waiting.push({ type: 'tap' });
  }
  finish() {
    if (this.active) this.waiting.push({ type: 'finish' });
  }
  /**
   * When the board goes away: drops what waits, holds the round and lets go of the board's callbacks, so a frame the
   * stage still draws after that (mid-beat, say) never reports a result to a screen that has moved on.
   */
  detach() {
    this.release();
    this.active = false;
    this.onHud = () => {};
    this.onEnd = () => {};
    this.onDone = () => {};
  }
  /** Drops what waits and forgets every finger: on pause, and when the board goes away. */
  release() {
    this.waiting.length = 0;
    this.fingers.clear();
  }
  /** One drawn frame: the waiting input first, then `dt` seconds of play. A paused frame passes 0. */
  step(dt: number) {
    // Whether the round was still on before this frame: the frame a Finish or the last cut ends it on adds no beat.
    const playing = !this.ended;
    const waiting = this.waiting;
    for (let i = 0; i < waiting.length; i++) this.apply(waiting[i]);
    waiting.length = 0;
    if (dt > 0 && !this.ended) this.moved(splashStep(this.state, TICK, dt));
    // The end beat runs in drawn seconds after the frame the round ended on, each frame's share capped as the engine's
    // is. A held board (dt 0), or a frame with no real time, adds nothing and never opens the card.
    if (this.fixed && !this.done && !playing && Number.isFinite(dt) && dt > 0) {
      this.beat += Math.min(MAX_STEP_SECONDS, dt);
      if (this.beat >= endBeatSeconds(this.reduced, this.state) - 1e-9) {
        this.done = true;
        this.onDone(this.fixed.result);
      }
    }
  }
  private apply(input: SplashInput) {
    const next = splashReduce(this.state, input);
    if (next !== this.state) this.moved(next);
  }
  private moved(next: SplashState) {
    this.state = next;
    const hud = hudOf(next);
    if (!sameHud(this.hud, hud)) {
      this.hud = hud;
      this.onHud(hud);
    }
    if (this.ended) return;
    const result = splashResult(next);
    if (result) {
      this.ended = true;
      this.release();
      this.fixed = { result, helped: result.helped };
      this.onEnd(this.fixed);
    }
  }
}
