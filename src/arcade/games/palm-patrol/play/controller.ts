/**
 * One patrol round outside React: engine state, waiting input, the keyboard, Pause, sound cues, what
 * the HUD shows, and the moment play ends. The frame loop and the input handlers call it; React draws only
 * what it publishes. Touches wait for the next drawn frame, which applies them before it moves time, so a
 * slide moves the Islander on that frame (0 to 17 ms at 60 fps).
 *
 * Pause, turning the device and the app going away all freeze the round the same way, and let go of any
 * held finger or key (spec: "Pausing and Helper mid-round"). Coming back mid-wave shows "Tap to continue"
 * and then the 3, 2, 1 count; a break or a breather goes straight on; a clear or ending beat finishes at
 * once and the result card shows.
 */
import { createPatrol, patrolAim, patrolFixed, patrolReduce, patrolResult, patrolStep, playOver, type PatrolInput, type PatrolResult, type PatrolState } from '../patrol/engine';
import type { PatrolLevel } from '../patrol/levels';
import { RAIL_MAX, RAIL_MIN } from '../patrol/tuning';
import { patrolView, type PatrolView } from '../patrol/view';
import { hudChanged, hudOf, type PatrolHud } from './hud';
import { KEY_SLIDE_SPEED, type PatrolKey } from './keys';
import { momentsBetween, type PatrolMoment } from './moments';
import { PatrolAnnouncer, resultWords } from './voice';

const TICK: PatrolInput = { type: 'tick' };
/** A quarter second of play: size changes before this are the arena's opening layout (see `hold`). */
export const SETTLE_TICKS = 75;
/** The keyboard's finger id: no touch or pointer uses a negative id. */
export const KEY_FINGER = -1;
/** A screen reader's activation and its slide actions act as this finger. */
export const READER_FINGER = -2;
/** How far one screen reader slide action moves the Islander (u). */
export const READER_STEP = 36;

export type PatrolEnding = { result: PatrolResult; caught: number; aim: number; heartsLost: number };

export class PatrolRun {
  state: PatrolState;
  view: PatrolView;
  active = false;
  helper: boolean;
  onHud: (hud: PatrolHud) => void = () => {};
  /** Each moment since the last state, in order: two that happen together are both told (moments.ts). */
  onCue: (moment: PatrolMoment, s: PatrolState) => void = () => {};
  /** Play is over (a beat began, or the round ended): the round's result, `helped` included, is fixed from here. */
  onEnd: (fixed: PatrolEnding) => void = () => {};
  /** The round has ended: the result card may show. */
  onDone: (end: PatrolEnding) => void = () => {};
  /**
   * What a screen reader hears (voice.ts), or null while no screen reader is on: then nothing is worked out or
   * said. The words of one published state come as one announcement.
   */
  onSay: ((words: string) => void) | null = null;
  private readonly announcer = new PatrolAnnouncer();
  private readonly endless: boolean;
  /** Input waiting for the next drawn frame; emptied in place, never replaced. */
  private readonly waiting: PatrolInput[] = [];
  /** Touch fingers the surface has put down and not lifted. */
  private readonly fingers = new Set<number>();
  private readonly keys = { left: false, right: false, toss: false };
  private hud: PatrolHud;
  private ended = false;
  private done = false;

  constructor(level: PatrolLevel | 'endless', seed: number, helper: boolean) {
    this.state = createPatrol(level, seed, helper);
    this.endless = level === 'endless';
    this.helper = helper;
    this.view = patrolView(this.state);
    this.hud = hudOf(this.view, false);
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
    onHud: (hud: PatrolHud) => void;
    onCue: (moment: PatrolMoment, s: PatrolState) => void;
    onEnd: (fixed: PatrolEnding) => void;
    onDone: (end: PatrolEnding) => void;
    onSay?: ((words: string) => void) | null;
  }) {
    const was = this.active;
    this.active = o.active;
    this.onHud = o.onHud;
    this.onCue = o.onCue;
    this.onEnd = o.onEnd;
    this.onDone = o.onDone;
    this.onSay = o.onSay ?? null;
    // Helper switched on the Pause sheet counts on the next tick; once play is over the rules ignore it.
    if (o.helper !== this.helper) {
      this.helper = o.helper;
      this.apply({ type: 'helper', value: o.helper });
    }
    if (!o.active && was) {
      this.release();
      this.apply({ type: 'pause' });
    } else if (o.active && !was) this.apply({ type: 'resume' });
  }
  /**
   * The screen turned or changed size mid-round: freeze as Pause does, and come straight back to "Tap to
   * continue". The arena settles its first measured size as the round opens (the shared screen first guesses
   * it, then lays it out), and on the web the first frames can tick before that layout lands, so a size change
   * before the round has played SETTLE_TICKS is the opening layout, not a turn, and holds nothing. Once play is
   * over there is nothing left to freeze.
   */
  hold() {
    if (!this.active || this.ended || this.state.tick < SETTLE_TICKS) return;
    this.release();
    this.apply({ type: 'pause' });
    this.apply({ type: 'resume' });
  }
  touchDown(id: number, x: number) {
    if (!this.active) return;
    this.fingers.add(id);
    this.waiting.push({ type: 'down', id, x });
  }
  touchMove(id: number, x: number) {
    if (this.active && this.fingers.has(id)) this.waiting.push({ type: 'move', id, x });
  }
  touchUp(id: number) {
    if (!this.fingers.delete(id)) return;
    this.waiting.push({ type: 'up', id });
  }
  /** The system took the touch (or the surface went away): let go of that finger, or of every one. */
  touchCancel(id: number | null) {
    for (const f of id === null ? [...this.fingers] : [id]) this.touchUp(f);
  }
  key(k: PatrolKey, down: boolean) {
    if (!this.active) return;
    if (k.kind === 'toss') {
      if (down && !this.keys.toss) this.waiting.push({ type: 'down', id: KEY_FINGER, x: this.state.launcher });
      this.keys.toss = down;
    } else if (k.dir < 0) this.keys.left = down;
    else this.keys.right = down;
  }
  /** A screen reader's activation: one toss, or "Tap to continue". */
  readerTap() {
    if (!this.active) return;
    this.waiting.push({ type: 'down', id: READER_FINGER, x: this.state.launcher }, { type: 'up', id: READER_FINGER });
  }
  /** A screen reader's slide action, one step left or right, with no toss. */
  readerSlide(dir: -1 | 1) {
    if (!this.active) return;
    const x = Math.max(RAIL_MIN, Math.min(RAIL_MAX, this.state.launcher + dir * READER_STEP));
    this.waiting.push({ type: 'move', id: READER_FINGER, x }, { type: 'up', id: READER_FINGER });
  }
  finish() {
    if (this.active) this.waiting.push({ type: 'finish' });
  }
  /** The page lost focus: let go of every held key, since its key-up goes elsewhere. Touches are the surface's own. */
  releaseKeys() {
    this.keys.left = this.keys.right = this.keys.toss = false;
  }
  /** Drops what waits and lets go of every finger and key: on pause, and when the board goes away. */
  release() {
    this.waiting.length = 0;
    this.fingers.clear();
    this.keys.left = this.keys.right = this.keys.toss = false;
  }
  /**
   * One drawn frame: waiting input first, then the keyboard, then `dt` seconds of play. Paused frames pass 0
   * and change nothing.
   */
  step(dt: number) {
    if (!(dt > 0)) return;
    const waiting = this.waiting;
    for (let i = 0; i < waiting.length; i++) this.apply(waiting[i]);
    waiting.length = 0;
    this.keyboard(dt);
    this.moved(patrolStep(this.state, TICK, dt));
  }
  /**
   * Held keys act as one finger: Space, ArrowUp or W hold it down at the Islander, and the arrows (or A and D)
   * slide it. Sliding with no toss key held lifts it again before time moves, so the Islander moves and tosses
   * nothing. A touch finger on the beach always wins.
   */
  private keyboard(dt: number) {
    const s = this.state,
      dir = (this.keys.right ? 1 : 0) - (this.keys.left ? 1 : 0);
    if (s.finger && s.finger.id !== KEY_FINGER) return;
    if (!this.keys.toss && s.finger?.id === KEY_FINGER) this.apply({ type: 'up', id: KEY_FINGER });
    // A toss key still held after the count, or after a touch lifted, takes the beach again.
    if (this.keys.toss && !this.state.finger && this.state.phase === 'play') this.apply({ type: 'down', id: KEY_FINGER, x: this.state.launcher });
    if (!dir) return;
    const x = Math.max(RAIL_MIN, Math.min(RAIL_MAX, this.state.launcher + dir * KEY_SLIDE_SPEED * Math.min(dt, 0.05)));
    this.apply({ type: 'move', id: KEY_FINGER, x });
    if (!this.keys.toss) this.apply({ type: 'up', id: KEY_FINGER });
  }
  private apply(input: PatrolInput) {
    const next = patrolReduce(this.state, input);
    if (next !== this.state) this.moved(next);
  }
  /** The round moved on to `next`: tell every moment since the last state, then publish. */
  private moved(next: PatrolState) {
    const before = this.state, beforeView = this.view;
    this.state = next;
    this.view = patrolView(next);
    const moments = next.event !== before.event ? momentsBetween(before, beforeView, next, this.view) : [];
    for (const m of moments) this.onCue(m, next);
    if (this.onSay) {
      const words = this.announcer.next(moments, this.view, next.tick);
      if (words) this.onSay(words);
    }
    this.publish();
  }
  private publish() {
    const s = this.state;
    const over = playOver(s),
      hud = hudOf(this.view, over);
    if (hudChanged(this.hud, hud)) {
      this.hud = hud;
      this.onHud(hud);
    }
    if (over && !this.ended) {
      // The round's result is fixed as soon as play is over: at the start of a clear or ending beat.
      this.ended = true;
      this.release();
      this.onEnd(this.ending(patrolFixed(s)!));
    }
    const result = patrolResult(s);
    if (result && !this.done) {
      this.done = true;
      this.onSay?.(resultWords(result, s.caught, this.endless));
      this.onDone(this.ending(result));
    }
  }
  private ending(result: PatrolResult): PatrolEnding {
    const s = this.state;
    return { result, caught: s.caught, aim: patrolAim(s), heartsLost: s.lives.hit };
  }
}
