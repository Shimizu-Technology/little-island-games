/**
 * One parade round outside React: engine state, waiting input, the touch layer, Pause, sound cues,
 * what the HUD shows, and the beat between the end and the result card. The frame loop and the
 * input handlers call it; React draws only what it publishes. Input waits for the next drawn frame,
 * which applies it before it moves time, so a swipe turns on that frame.
 *
 * Pause, rotation and the app going away all hold the parade the same way: the engine freezes a
 * moving parade where it stands until "Tap to go", then counts 3, 2, 1; an idle wait just goes on
 * waiting (spec: Pausing).
 *
 * A turn's swoosh and haptic come as soon as the turn is certain (`paradeAhead`: queued,
 * and the rules will take it at the next square), which is the frame that takes the swipe, not the
 * step that makes the turn; the garden draws it from then too. That turn's own cue at the square
 * then plays nothing more. A swipe the rules refuse (a third, the same way, straight back) or a turn
 * into something is never certain, so it sounds only if and when the rules act on it.
 */
import type { Direction } from '../../grid/rules';
import { paradeBumps, paradeGarden, paradeReduce, paradeResult, paradeStep, createParade, type ParadeInput, type ParadeResult, type ParadeState } from '../parade/engine';
import { DELTA } from '../parade/garden';
import type { ParadeLevel } from '../parade/levels';
import { paradeAhead } from './ahead';
import { SwipeGesture } from './gesture';
import { hudChanged, hudOf, type ParadeHud } from './hud';
import { paradeCheer } from './cheers';
import { NEST_BEAT } from './moments';
import type { ParadeSound } from './reactions';
import { LearnAnnouncer, learnResultWords, ParadeAnnouncer, resultWords } from './voice';

const TICK: ParadeInput = { type: 'tick' };

/** How a round ended: the engine's result, chicks or answers gathered, bumps, and in Clever Chicks the wrong tiles (null elsewhere). */
export type ParadeEnding = { result: ParadeResult; collected: number; bumps: number; wrong: number | null };

export class ParadeRun {
  state: ParadeState;
  active = false;
  helper: boolean;
  onHud: (hud: ParadeHud) => void = () => {};
  /** `heading` is the way the parade now goes (the board's default) or, for a turn heard early, the way it will go. */
  onSound: (sound: ParadeSound, heading?: Direction) => void = () => {};
  /** Rilla's cheers so far this round: at the nest, and in Endless every 10 chicks and past the player's best. */
  cheers = 0;
  /** The engine reports a result: the round's result, `helped` included, is fixed from here. */
  onEnd: (end: ParadeEnding) => void = () => {};
  /** The ending's beat has played: the result card may show. */
  onDone: () => void = () => {};
  /** Speaks to a screen reader; null while none is on, and then nothing is worked out or said. */
  onSay: ((words: string) => void) | null = null;
  private readonly announcer: ParadeAnnouncer | LearnAnnouncer;
  private readonly endless: boolean;
  private readonly gesture = new SwipeGesture();
  /** Input waiting for the next drawn frame; emptied in place, never replaced. */
  private readonly waiting: ParadeInput[] = [];
  private readonly target: number | null;
  /** Endless: the chosen player's saved best, to cheer as it is passed; null when they have none. */
  private readonly best: number | null;
  private hud: ParadeHud;
  private ended = false;
  private done = false;
  /** Seconds of the ending's beat still to play; counted only on drawn, playing frames. */
  private beat = 0;
  /** The certain turn already heard: the square it is made on and its way; its own cue there is quiet. */
  private heard: { col: number; row: number; way: Direction } | null = null;

  constructor(level: ParadeLevel | 'endless', seed: number, helper: boolean, best: number | null = null) {
    this.state = createParade(level, seed, helper);
    this.helper = helper;
    this.target = level === 'endless' ? null : level.target;
    this.best = level === 'endless' ? best : null;
    this.hud = hudOf(this.state, this.target);
    this.announcer = this.state.learn ? new LearnAnnouncer() : new ParadeAnnouncer(this.target);
    this.endless = level === 'endless';
  }
  get currentHud() {
    return this.hud;
  }
  /** True once the ending's beat has played. */
  get finished() {
    return this.done;
  }
  configure(o: { active: boolean; helper: boolean; onHud: (hud: ParadeHud) => void; onSound: (sound: ParadeSound, heading?: Direction) => void; onEnd: (end: ParadeEnding) => void; onDone: () => void; onSay?: ((words: string) => void) | null }) {
    const was = this.active;
    this.active = o.active;
    this.onHud = o.onHud;
    this.onSound = o.onSound;
    this.onEnd = o.onEnd;
    this.onDone = o.onDone;
    this.onSay = o.onSay ?? null;
    // Helper switched on the Pause sheet counts at once: hearts follow it, and switching it off after
    // too many hits ends the round there and then, so closing Pause goes straight to the result.
    if (o.helper !== this.helper) {
      this.helper = o.helper;
      this.apply({ type: 'helper', value: o.helper });
    }
    if (!o.active) {
      this.release();
      if (was) this.apply({ type: 'pause' });
    }
  }
  /**
   * The screen turned or changed size: hold the parade as Pause does. A finger left down through
   * the turn and what waits are let go, so lifting it is not the tap that ends "Tap to go".
   */
  hold() {
    if (!this.active) return;
    const before = this.state;
    this.apply({ type: 'pause' });
    if (this.state !== before) this.release();
  }
  touchDown(id: number, x: number, y: number) {
    if (this.active) this.gesture.start(id, x, y);
  }
  touchMove(id: number, x: number, y: number) {
    const dir = this.gesture.move(id, x, y);
    if (dir) this.turn(dir);
  }
  touchUp(id: number) {
    if (this.gesture.end(id) === 'tap') this.go();
  }
  touchCancel(id: number | null) {
    this.gesture.cancel(id);
  }
  /** A swipe, an arrow key or a screen reader's action. While "Tap to go" shows it is the tap. */
  turn(direction: Direction) {
    if (!this.active) return;
    if (this.state.hold?.stage === 'held') return this.go();
    this.waiting.push({ type: 'turn', direction });
  }
  /** "Tap to go": a tap, Space or Enter, or a screen reader's activation starts the count. */
  go() {
    if (this.active && this.state.hold?.stage === 'held') this.waiting.push({ type: 'resume' });
  }
  finish() {
    if (this.active) this.waiting.push({ type: 'finish' });
  }
  /** Drops what waits and lets go of the finger: on pause, and when the board goes away. */
  release() {
    this.waiting.length = 0;
    this.gesture.cancel();
  }
  /**
   * One drawn frame: waiting input first, then `dt` seconds of play. Paused frames pass 0 and
   * change nothing. The ending's beat counts down on these frames only, so Pause, rotation or the
   * app going away holds it where it is and it finishes when play comes back, with no tap.
   */
  step(dt: number) {
    if (!(dt > 0)) return;
    const before = this.state,
      waiting = this.waiting;
    for (let i = 0; i < waiting.length; i++) this.apply(waiting[i]);
    waiting.length = 0;
    this.hear();
    const event = this.state.event, collected = this.state.collected;
    this.state = paradeStep(this.state, TICK, dt);
    // A chick gathered on a square where the parade turns or meets a wall (or a tile gathered just
    // before the parade makes room) still chirps.
    const cue = this.state.cue;
    if (this.state.collected > collected && cue !== 'mango' && cue !== 'tile' && cue !== 'nest') this.onSound(this.state.learn ? 'tile' : 'mango');
    if (this.state.event !== event && !this.heardHere()) this.onSound(cue);
    this.hear();
    if (paradeCheer(before, this.state, this.target === null, this.best)) {
      this.cheers++;
      this.onSound('cheer');
    }
    if (this.onSay) {
      const words = this.announcer.next(before, this.state);
      if (words) this.onSay(words);
    }
    this.publish();
    if (this.ended && !this.done) {
      this.beat -= dt;
      if (this.beat <= 0) this.finishBeat();
    }
  }
  /**
   * A turn just became certain: its swoosh and haptic now, once. A turn heard for the square ahead
   * that is no longer certain there (a swipe in Pause's count chose straight on, or the other way)
   * is forgotten, so swiping it again sounds again.
   */
  private hear() {
    const s = this.state;
    if (this.heard && !(s.move && (this.at(s.move.next) || this.at(s.body[0])))) this.heard = null;
    const way = paradeAhead(s);
    if (!s.move) return;
    if (this.at(s.move.next)) {
      if (this.heard!.way === way) return;
      this.heard = null;
    }
    if (!way) return;
    this.heard = { col: s.move.next.col, row: s.move.next.row, way };
    this.onSound('turn', way);
  }
  /**
   * The engine's turn cue is the one already heard: the parade now heads the heard way, and the
   * heard square is where it turned, straight behind the Islander. Usually the Islander stands on
   * it; after a frame long enough to take the turn and step on (a hitch), it is further back on the
   * same line. No other turn the heard way can come in that frame: the second queued turn is never
   * the first's way, and a turn the heard way made anywhere else leaves the heard square off the line.
   */
  private heardHere() {
    const s = this.state, h = this.heard;
    if (s.cue !== 'turn' || !h || h.way !== s.direction) return false;
    const at = s.body[0], d = DELTA[h.way];
    // Squares from the heard square up to the Islander along the heard way; negative if not on that line behind it.
    const back = d.col !== 0 ? (at.row === h.row ? (at.col - h.col) * d.col : -1) : at.col === h.col ? (at.row - h.row) * d.row : -1;
    if (back < 0) return false;
    this.heard = null;
    return true;
  }
  private at(p: { col: number; row: number }) {
    return !!this.heard && this.heard.col === p.col && this.heard.row === p.row;
  }
  private apply(input: ParadeInput) {
    const before = this.state;
    this.state = paradeReduce(before, input);
    if (this.state.event !== before.event) this.onSound(this.state.cue);
    this.publish();
    // An ending with no beat (Finish, Helper switched off) needs no frame to show its result.
    if (this.ended && !this.done && this.beat <= 0) this.finishBeat();
  }
  private publish() {
    const s = this.state;
    if (hudChanged(this.hud, s)) {
      this.hud = hudOf(s, this.target);
      this.onHud(this.hud);
    }
    const result = paradeResult(s);
    if (result && !this.ended) {
      this.ended = true;
      // The out-of-hearts bonk has already played in the engine; the nest's warm moment plays here.
      this.beat = result.end === 'nest' ? NEST_BEAT : 0;
      this.onEnd({ result, collected: s.collected, bumps: paradeBumps(s), wrong: s.learn ? s.learn.wrong : null });
      this.onSay?.(s.learn ? learnResultWords(result, s.learn.wrong, paradeGarden(s).learn!.word) : resultWords(result, s.collected, this.endless));
    }
  }
  private finishBeat() {
    this.done = true;
    this.onDone();
  }
}
