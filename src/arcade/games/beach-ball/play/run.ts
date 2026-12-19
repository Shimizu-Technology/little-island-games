/**
 * One 3D Beach Ball match outside React: the engine's state, the input waiting for the next frame, the
 * keyboard, Pause, what the board's controls show, what a screen reader hears, and the moments the
 * result is fixed and final. The frame loop and the input handlers call it, and React draws only what
 * it publishes. Every rule runs in the engine (play/engine.ts): this class only feeds it touches, keys
 * and time, in the engine's own input shapes, so touch, keys and the rules share one implementation.
 *
 * Pause, turning the device and the app going to the background all freeze the match the same way and
 * let go of every finger and key (spec-beach-ball: "Pausing and Helper mid-match"). Coming back mid-rally
 * shows "Tap to continue" and then the 3, 2, 1 count; a breath or drop-in goes straight on; a celebration
 * finishes at once and the result card opens.
 */
import { COUNT_TICKS, PADDLE_Y, TICKS_PER_SECOND } from './constants';
import { clampRail, seatAt, type Mode, type Seat } from './controls';
import {
  beachPlayFixed,
  beachPlayReduce,
  beachPlayResult,
  beachPlayStep,
  createBeachPlay,
  paddleWidth,
  terminal,
  type BeachEvent,
  type BeachFixed,
  type BeachHold,
  type BeachPlayInput,
  type BeachPlayResult,
  type BeachPlayState,
  type Strength,
} from './engine';
import type { BeachFraming } from './framing';
import { drawnHud, sameDrawn, type DrawnHud } from './hudView';
import { KEY_NUDGE, KEY_SPEED, type BeachKey } from './keys';
import { announcementBetween, PAUSED, resumeWords, startWords, type SpokenNames } from './voice';
import type { LevelId } from '../../../types';

const TICK: BeachPlayInput = { type: 'tick' };
/** A quarter second of play. A size change before this is the arena's opening layout, not a turn (see `hold`). */
export const SETTLE_TICKS = TICKS_PER_SECOND / 4;
/** The keyboard's fingers, one per seat. No touch or pointer uses a negative id. */
export const KEY_FINGER: readonly [number, number] = [-1, -2];
/** A screen reader's activation acts as this finger. */
export const READER_FINGER = -3;
/** How far one screen reader slide action moves the child's paddle, in court units. */
export const READER_STEP = 36;
/** The 3, 2, 1 count shows each number for a third of its 1.5 s. */
const COUNT_STEP = COUNT_TICKS / 3;

/** What the board's own controls and words show, published only when it changes. */
export type BoardHud = {
  readonly hold: BeachHold;
  /** The 3, 2, 1 count's number, or null while play is not counting down. */
  readonly count: 1 | 2 | 3 | null;
  /** How far into the current count number play is, 0 to 1 in tenths, for its gentle pop. */
  readonly countAt: number;
  /** The match has been won or finished: its result is fixed. */
  readonly over: boolean;
  /** The drawn HUD: scores, pops, the Match point ribbon, "Phew!" and the match-end banners (hudView.ts). */
  readonly drawn: DrawnHud;
};

export function hudOf(s: BeachPlayState, framing: BeachFraming | null = null): BoardHud {
  const counting = s.hold === 'count' && s.count > 0;
  const count = counting ? (Math.ceil(s.count / COUNT_STEP) as 1 | 2 | 3) : null;
  const into = counting ? 1 - (s.count - (count! - 1) * COUNT_STEP) / COUNT_STEP : 0;
  return { hold: s.hold, count, countAt: Math.round(into * 10) / 10, over: s.phase !== 'play', drawn: drawnHud(s, framing) };
}

const sameHud = (a: BoardHud, b: BoardHud) => a.hold === b.hold && a.count === b.count && a.countAt === b.countAt && a.over === b.over && a.drawn === b.drawn;

export type BeachRunOptions = {
  level: LevelId | 'endless';
  seed: number;
  helper: boolean;
  mode: Mode;
  strength: Strength;
  /** The seat the opening serve goes to: Seat 0 in a solo match, alternating in a two-player one. */
  opening: Seat;
  names: SpokenNames;
};

export class BeachRun {
  state: BeachPlayState;
  active = false;
  helper: boolean;
  readonly names: SpokenNames;
  onHud: (hud: BoardHud) => void = () => {};
  /** The winning point landed, or Free Play finished: the result, `helped` included, is fixed from here. */
  onEnd: (fixed: BeachFixed) => void = () => {};
  /** The match has ended and the result card may open. */
  onDone: (result: BeachPlayResult) => void = () => {};
  /** What a screen reader hears, or null while none is on: then nothing is worked out or said. */
  onSay: ((words: string) => void) | null = null;
  /**
   * Every cue the last drawn frame's ticks raised, in order: the board's effects, sounds and haptics
   * read it after each step. It is emptied in place at the start of every step, never replaced.
   */
  readonly heard: BeachEvent[] = [];
  /** Input waiting for the next drawn frame. It is emptied in place, never replaced. */
  private readonly waiting: BeachPlayInput[] = [];
  /** Touch fingers the surface has put down and not lifted. */
  private readonly fingers = new Set<number>();
  /** Held slide keys by seat, as left and right. */
  private readonly keys: [{ left: boolean; right: boolean }, { left: boolean; right: boolean }] = [{ left: false, right: false }, { left: false, right: false }];
  /** Each seat's waiting key or reader nudge, in court units. */
  private readonly nudges: [number, number] = [0, 0];
  private hud: BoardHud;
  /** The court's framing on this screen, which the drawn HUD is placed by. */
  private framing: BeachFraming | null = null;
  private greeted = false;
  private ended = false;
  private done = false;

  constructor(o: BeachRunOptions) {
    this.state = createBeachPlay(o.level, o.seed, o.helper, o.mode, o.strength, o.opening);
    this.helper = o.helper;
    this.names = o.names;
    this.hud = hudOf(this.state);
  }
  get currentHud() {
    return this.hud;
  }
  get over() {
    return this.ended;
  }
  configure(o: {
    active: boolean;
    helper: boolean;
    framing?: BeachFraming;
    onHud: (hud: BoardHud) => void;
    onEnd: (fixed: BeachFixed) => void;
    onDone: (result: BeachPlayResult) => void;
    onSay?: ((words: string) => void) | null;
  }) {
    const was = this.active;
    this.active = o.active;
    this.onHud = o.onHud;
    this.onEnd = o.onEnd;
    this.onDone = o.onDone;
    this.onSay = o.onSay ?? null;
    if (o.framing && o.framing !== this.framing) {
      this.framing = o.framing;
      this.publish();
    }
    // Helper switched on the Pause sheet counts at once; during the celebration the rules leave it for the next round.
    if (o.helper !== this.helper) {
      this.helper = o.helper;
      this.apply({ type: 'helper', on: o.helper });
    }
    if (!o.active && was) {
      this.release();
      this.apply({ type: 'pause' });
      if (!terminal(this.state.phase)) this.say(PAUSED);
    } else if (o.active && !was && this.state.hold === 'paused') {
      this.apply({ type: 'resume' });
      this.say(resumeWords(this.state));
    }
  }
  /**
   * The screen turned or changed size mid-match: freeze as Pause does and come straight back, so a rally
   * waits for "Tap to continue" and a celebration finishes. A size change in the first quarter second is
   * the arena's opening layout, not a turn, and holds nothing.
   */
  hold() {
    if (!this.active || terminal(this.state.phase) || this.state.tick < SETTLE_TICKS) return;
    this.release();
    this.apply({ type: 'pause' });
    this.apply({ type: 'resume' });
    this.say(resumeWords(this.state));
  }
  touchDown(id: number, x: number, y: number) {
    if (!this.active) return;
    this.fingers.add(id);
    this.waiting.push({ type: 'down', id, x, y });
  }
  touchMove(id: number, x: number, y: number) {
    if (this.active && this.fingers.has(id)) this.waiting.push({ type: 'move', id, x, y });
  }
  touchUp(id: number) {
    if (!this.fingers.delete(id)) return;
    this.waiting.push({ type: 'up', id });
  }
  /** The system took the touch, or the surface went away: let go of that finger, or of every one. */
  touchCancel(id: number | null) {
    for (const f of id === null ? [...this.fingers] : [id]) this.touchUp(f);
  }
  key(k: BeachKey, down: boolean) {
    if (!this.active) return;
    if (k.kind === 'resume') {
      if (down) this.readerTap();
      return;
    }
    if (k.seat === 1 && this.state.mode === 'solo') return;
    const held = this.keys[k.seat];
    const was = k.dir < 0 ? held.left : held.right;
    if (k.dir < 0) held.left = down;
    else held.right = down;
    // A fresh press nudges the paddle, so a quick tap still moves it.
    if (down && !was) this.nudges[k.seat] += k.dir * KEY_NUDGE;
  }
  /** A screen reader's activation, or Space or Enter: "Tap to continue" after a pause. */
  readerTap() {
    if (!this.active || this.state.hold !== 'tap') return;
    const y = PADDLE_Y[0];
    this.waiting.push({ type: 'down', id: READER_FINGER, x: this.state.paddles[0].x, y }, { type: 'up', id: READER_FINGER });
  }
  /** A screen reader's slide action moves the child's paddle one step. */
  readerSlide(dir: -1 | 1) {
    if (this.active) this.nudges[0] += dir * READER_STEP;
  }
  finish() {
    if (this.active) this.waiting.push({ type: 'finish' });
  }
  /** The page lost focus: let go of every held key, since its key-up goes elsewhere. Touches are the surface's own. */
  releaseKeys() {
    for (const k of this.keys) k.left = k.right = false;
    this.nudges[0] = this.nudges[1] = 0;
  }
  /** Drops what waits and lets go of every finger and key: on pause, and when the board goes away. */
  release() {
    this.waiting.length = 0;
    this.fingers.clear();
    this.releaseKeys();
  }
  /**
   * One drawn frame: the waiting input first, then the keyboard, then `dt` seconds of play. Paused
   * frames pass 0 and change nothing.
   */
  step(dt: number) {
    this.heard.length = 0;
    if (!(dt > 0)) return;
    this.greet();
    const waiting = this.waiting;
    for (let i = 0; i < waiting.length; i++) this.applyTouch(waiting[i]);
    waiting.length = 0;
    this.keyboard(dt);
    this.moved(beachPlayStep(this.state, TICK, dt, this.heard));
  }
  /**
   * Held keys and the reader's slides act as one finger per seat, put down on the paddle itself so it
   * follows 1:1 through the engine's own touch rules. A touch finger on that half always wins. The key
   * finger lifts on the first frame with nothing to move, after the paddle has reached it.
   */
  private keyboard(dt: number) {
    const s = this.state;
    if (s.phase !== 'play' || s.hold !== 'none') {
      this.nudges[0] = this.nudges[1] = 0;
      return;
    }
    for (const seat of [0, 1] as const) {
      if (seat === 1 && s.mode === 'solo') continue;
      const id = KEY_FINGER[seat],
        p = this.state.paddles[seat],
        held = this.keys[seat],
        dir = (held.right ? 1 : 0) - (held.left ? 1 : 0),
        shift = dir * KEY_SPEED * Math.min(dt, 0.05) + this.nudges[seat];
      this.nudges[seat] = 0;
      if (p.finger && p.finger.id !== id) continue;
      if (shift === 0) {
        if (p.finger) this.apply({ type: 'up', id });
        continue;
      }
      const from = p.finger ? p.finger.x : p.x;
      if (!p.finger) this.apply({ type: 'down', id, x: p.x, y: PADDLE_Y[seat] });
      this.apply({ type: 'move', id, x: clampRail(from + shift, paddleWidth(this.state, seat)), y: PADDLE_Y[seat] });
    }
  }
  /**
   * Says the match start once a screen reader is known to be on. The reader's state arrives after the first
   * frames, so the greeting waits for it, but only while the match is still at 0 to 0 in play: a reader turned
   * on later hears the next point, never a late match start.
   */
  private greet() {
    if (this.greeted) return;
    const s = this.state;
    if (s.phase !== 'play' || s.points[0] + s.points[1] > 0) {
      this.greeted = true;
    } else if (this.onSay) {
      this.greeted = true;
      this.say(startWords(s, this.names));
    }
  }
  /**
   * Applies one waiting input. A real finger put down on a half the keyboard's finger holds takes it over: the
   * key finger lifts first, so the touch wins even while a key is held or on the frame after a key tap.
   */
  private applyTouch(input: BeachPlayInput) {
    if (input.type === 'down' && !KEY_FINGER.includes(input.id)) {
      const seat = seatAt(input.y, this.state.mode),
        key = KEY_FINGER[seat];
      if (this.state.paddles[seat].finger?.id === key) this.apply({ type: 'up', id: key });
    }
    this.apply(input);
  }
  private say(words: string) {
    if (words && this.onSay) this.onSay(words);
  }
  private apply(input: BeachPlayInput) {
    const next = beachPlayReduce(this.state, input);
    if (next !== this.state) this.moved(next);
  }
  /** The match moved on to `next`: say what happened, then publish. */
  private moved(next: BeachPlayState) {
    const before = this.state;
    this.state = next;
    if (this.onSay) this.say(announcementBetween(before, next, this.names));
    this.publish();
  }
  private publish() {
    const s = this.state,
      next = hudOf(s, this.framing),
      // The same drawn HUD stays the same object, so React draws it again only when something in it changed.
      hud = sameDrawn(this.hud.drawn, next.drawn) ? { ...next, drawn: this.hud.drawn } : next;
    if (!sameHud(this.hud, hud)) {
      this.hud = hud;
      this.onHud(hud);
    }
    if (s.phase !== 'play' && !this.ended) {
      // The result is fixed the moment the winning point lands or Free Play finishes, before the celebration.
      this.ended = true;
      this.release();
      const fixed = beachPlayFixed(s);
      if (fixed) this.onEnd(fixed);
    }
    const result = beachPlayResult(s);
    if (result && !this.done) {
      this.done = true;
      this.onDone(result);
    }
  }
}

/** A value that can be read but not changed at any depth, so nothing reached through it can be written. */
export type DeepReadonly<T> = T extends (...args: never[]) => unknown ? T : T extends object ? { readonly [K in keyof T]: DeepReadonly<T[K]> } : T;

/**
 * What a board's `driver` may use of the match: its state to read, at every depth, and the touches, tap and
 * Finish a child has.
 */
export type BeachDriverRun = Readonly<Pick<BeachRun, 'active' | 'touchDown' | 'touchMove' | 'touchUp' | 'readerTap' | 'finish'>> & {
  readonly state: DeepReadonly<BeachRun['state']>;
};
