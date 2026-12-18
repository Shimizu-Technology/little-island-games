/**
 * One 3D Canoe Cargo round outside React (spec: "Controls, landing feel and clear choreography",
 * "High-water warning, hearts and Big Wave Rescue", "Pausing and Helper mid-round"). The frame loop,
 * the touch surface, the Deck and the Continue button call it; React only draws what it publishes.
 *
 * Touch, Deck and Continue go to the engine the moment they arrive, so the next drawn frame already
 * shows the turn or the slide; the frame loop then moves time. Every touch is bound to the bundle it
 * began on through cargo/touch.ts, so a touch whose bundle locked, or was swapped into the Deck,
 * never steers the bundle that replaced it, and a refused Deck swap leaves the touch alive.
 *
 * A touch that begins while the round waits for Continue (after a Big Wave Rescue, or back from
 * Pause) only wakes it: it never turns, slides or lands the bundle.
 */
import {
  cargoDone,
  cargoReduce,
  cargoResult,
  cargoStep,
  createCargo3D,
  maxHearts,
  type CargoInput,
  type CargoPiece,
  type CargoState,
} from '../cargo/engine';
import { isVoyage, voyageSum } from '../cargo/pace';
import { COUNT_MS, SPAWN_COL } from '../cargo/tuning';
import { cargoHint, cargoRowPreview, type CargoRowPreview } from '../cargo/voyage';
import { touchDown, touchInputs, type CargoGesture, type CargoTouch } from '../cargo/touch';
import type { Cargo3DLevel } from './choose';
import { CargoEffects, CHEER_EVERY_ROWS, type CargoCallout } from './effects';
import { CargoAnnouncer, resultWords } from './voice';

const TICK: CargoInput = { type: 'tick' };
/** How fast the Islander's lean and lift settle back (per second). */
const STEER_SETTLE = 5;
const LIFT_SETTLE = 3.2;

export type CargoResult = NonNullable<ReturnType<typeof cargoResult>>;

/** Things worth a sound, a haptic, a voice line or a celebration. */
export type CargoCue =
  | { kind: 'slide' }
  | { kind: 'turn' }
  | { kind: 'bump' }
  /** A bundle locked: `dropped` by a hard drop, and the rows it sent (the clear cue that follows carries the celebration). */
  | { kind: 'lock'; dropped: boolean; rows: number }
  | { kind: 'clear'; rows: number; combo: number }
  | { kind: 'deck' }
  | { kind: 'high' }
  | { kind: 'rescue'; hearts: number }
  | { kind: 'continue' }
  | { kind: 'count' }
  | { kind: 'sail' }
  | { kind: 'settle' }
  | { kind: 'passed-best' }
  /** Poko cheers: two or more rows at once, every 10 rows in Free Play, a level sailed, or the chosen name's best passed. */
  | { kind: 'cheer' };

/** What the HUD, the dock cards and the prompts show. */
export type CargoHud = {
  readonly canoes: number;
  /** Canoes to send, or null in Free Play. */
  readonly target: number | null;
  readonly score: number;
  readonly hearts: number;
  readonly max: number;
  readonly loads: number;
  readonly next: readonly CargoPiece[];
  readonly held: CargoPiece | null;
  readonly holdUsed: boolean;
  /** The round waits for Continue: after a Big Wave Rescue, or back from Pause mid-play. */
  readonly waiting: 'rescue' | 'pause' | null;
  /** The 3, 2, 1 count after Continue, or null. */
  readonly count: number | null;
  /** The 1.0 s settle or sail-out has begun, or the round is over. */
  readonly ending: boolean;
  /** Free Play passed the chosen name's saved best this round. */
  readonly passedBest: boolean;
  readonly high: boolean;
  /** "Double Sail!" and the rest, and the "Streak ×N" badge, while they show after a clear. */
  readonly callout: CargoCallout | null;
  /** How far the current 3, 2, 1 number has slid into place, 0..1 in eighths (1 when no count runs). */
  readonly countIn: number;
  /** Number Voyage's target sum, or null in every other world. */
  readonly sum: number | null;
  /**
   * Number Voyage's live row sums, read from the rules' own `cargoRowPreview`: the rows the bundle
   * completes where it would land (up to 4), or else the rows it touches. Empty in every other world.
   */
  readonly rows: readonly CargoRowPreview[];
  /** Number Voyage's "Tide makes room!" wave is washing the top rows, or the bundle waits for Continue after it. */
  readonly wave: boolean;
};
/** Each number of the 3, 2, 1 count slides into place over this long (ms). */
export const COUNT_SLIDE_MS = 160;

/** The round waits for Continue. */
export const wakeable = (s: Pick<CargoState, 'pause' | 'phase'>) => s.pause === 'continue' || (s.pause === 'none' && s.phase === 'wait');
/** The win or loss beat has begun, or the round is over. */
export const ending = (s: Pick<CargoState, 'phase'>) => s.phase === 'settle' || s.phase === 'sail' || cargoDone(s);

export function hudOf(s: CargoState, target: number | null, passedBest: boolean, callout: CargoCallout | null = null): CargoHud {
  const tick = COUNT_MS / 3;
  const voyage = isVoyage(s.level);
  return {
    canoes: s.canoes,
    target,
    score: s.score,
    hearts: s.hearts,
    max: maxHearts(s),
    loads: s.loads,
    next: s.next,
    held: s.held,
    holdUsed: s.holdUsed,
    waiting: s.pause === 'continue' ? 'pause' : s.pause === 'none' && s.phase === 'wait' ? 'rescue' : null,
    count: s.pause === 'count' ? Math.max(1, 3 - Math.floor((s.countdown * 3) / COUNT_MS)) : null,
    ending: ending(s),
    passedBest,
    high: s.high,
    callout,
    countIn: s.pause === 'count' ? Math.floor(Math.min(1, (s.countdown % tick) / COUNT_SLIDE_MS) * 8) / 8 : 1,
    sum: voyage ? voyageSum(s.level) : null,
    rows: voyage ? cargoRowPreview(s) : NO_ROWS,
    wave: voyage && (s.phase === 'rescue' || (s.phase === 'wait' && s.pause === 'none')),
  };
}
const NO_ROWS: readonly CargoRowPreview[] = [];
/** One string for the rows a HUD shows, so an unchanged readout never redraws. */
const rowsKey = (rows: readonly CargoRowPreview[]) => rows.map((r) => `${r.row}:${r.sum}:${r.missing}:${r.canoes}`).join('|');
const sameHud = (a: CargoHud, b: CargoHud) =>
  a.canoes === b.canoes && a.score === b.score && a.hearts === b.hearts && a.max === b.max && a.loads === b.loads && a.next === b.next && a.held === b.held &&
  a.holdUsed === b.holdUsed && a.waiting === b.waiting && a.count === b.count && a.ending === b.ending && a.passedBest === b.passedBest && a.high === b.high &&
  a.callout?.key === b.callout?.key && a.countIn === b.countIn && a.wave === b.wave && rowsKey(a.rows) === rowsKey(b.rows);

/** The cues between two states of the round, in the order a child would notice them. */
export function cuesBetween(a: CargoState, b: CargoState): CargoCue[] {
  const out: CargoCue[] = [];
  if (b.bump > a.bump) out.push({ kind: 'bump' });
  if (b.token === a.token && b.loads === a.loads) {
    // A turn that nudges the bundle off a wall or the stack also moves its column: that is still one turn, never a slide as well.
    if (b.piece.turn !== a.piece.turn) out.push({ kind: 'turn' });
    else if (b.col !== a.col) out.push({ kind: 'slide' });
  }
  const handed = handedOver(a, b);
  if (handed) out.push(handed);
  if (b.loads > a.loads) {
    out.push({ kind: 'lock', dropped: b.lastDrop !== null && b.lastDrop !== a.lastDrop, rows: b.lastRows.length });
    if (b.lastRows.length) out.push({ kind: 'clear', rows: b.lastRows.length, combo: b.lastCombo });
  }
  if (!beatEnded(a, b) && b.holdUsed && !a.holdUsed && b.token !== a.token) out.push({ kind: 'deck' });
  if (b.high && !a.high) out.push({ kind: 'high' });
  if (b.rescues > a.rescues) out.push({ kind: 'rescue', hearts: b.hearts });
  if (a.pause === 'continue' && b.pause === 'count') out.push({ kind: 'count' });
  if (b.phase === 'sail' && a.phase !== 'sail') out.push({ kind: 'sail' });
  if (b.phase === 'settle' && a.phase !== 'settle') out.push({ kind: 'settle' });
  return out;
}

/** A breath or clear beat handed over to a fresh bundle in play between two states. */
const beatEnded = (a: CargoState, b: CargoState) => (a.phase === 'breath' || a.phase === 'clear') && b.phase === 'play' && b.token > a.token;

/**
 * The cue for the one action kept through a breath or clear beat, which the rules run on the new
 * bundle's first frame. That frame also brings the new bundle, so the action is read from the buffer
 * the beat held rather than from the bundle's own change: a kept turn, slide or Deck swap that went
 * through is heard like any other, and one the rules refused is heard only as its bump.
 */
export function handedOver(a: CargoState, b: CargoState): CargoCue | null {
  if (!beatEnded(a, b) || !a.buffer || b.bump !== a.bump) return null;
  switch (a.buffer) {
    case 'rotate':
      return b.piece.turn !== 0 ? { kind: 'turn' } : null;
    case 'left':
    case 'right':
      return b.col !== SPAWN_COL ? { kind: 'slide' } : null;
    case 'hold':
      return b.holdUsed ? { kind: 'deck' } : null;
  }
}

/**
 * Poko cheers between two states (spec: "Islander, Poko and star unlocks"): a bundle sending two or
 * more rows, every 10th row sent in Free Play, and a level sailing. Passing the chosen name's best is
 * the run's own to tell, because only it knows that best.
 */
export function cheersBetween(a: CargoState, b: CargoState): boolean {
  if (b.loads > a.loads && b.lastRows.length >= 2) return true;
  if (b.level === 'endless' && Math.floor(b.lines / CHEER_EVERY_ROWS) > Math.floor(a.lines / CHEER_EVERY_ROWS)) return true;
  return b.phase === 'sail' && a.phase !== 'sail';
}

export type CargoRunOptions = {
  active: boolean;
  helper: boolean;
  onHud?: (hud: CargoHud) => void;
  onCue?: (cue: CargoCue) => void;
  /** The round is decided: its 1.0 s beat begins, or it ended with no beat. Called once. */
  onEnd?: (result: CargoResult) => void;
  /** The beat is over and the result is final. Called once. */
  onDone?: (result: CargoResult) => void;
  /**
   * Words for a screen reader (voice.ts), or null while none is on. The words of one change come as one
   * announcement, and a bundle's column and row totals come once it has stayed put.
   */
  onSay?: ((words: string) => void) | null;
};

/** The round is moving: not frozen on Continue or the count, and no bundle waiting for Continue. */
export const live = (s: CargoState) => s.pause === 'none' && s.phase !== 'wait';

export class CargoRun {
  state: CargoState;
  readonly level: Cargo3DLevel | 'endless';
  active = false;
  helper: boolean;
  /** The Islander's live motion: lean toward a slide (-1 left .. 1 right) and lift on a drop (0 .. 1). */
  readonly pose = { steer: 0, lift: 0 };
  /** Seconds of play drawn this round (paused frames add nothing). */
  time = 0;
  readonly effects = new CargoEffects();
  private onHud: (hud: CargoHud) => void = () => {};
  private onCue: (cue: CargoCue) => void = () => {};
  private onEnd: (result: CargoResult) => void = () => {};
  private onDone: (result: CargoResult) => void = () => {};
  private onSay: ((words: string) => void) | null = null;
  private readonly voice: CargoAnnouncer;
  /** Seconds the board has drawn while active, paused or not: the announcer's clock. */
  private sayClock = 0;
  private hud: CargoHud;
  private touch: CargoTouch | null = null;
  /** The touch as it was just before its lift: a tap the recognisers report after the lift still turns the bundle. */
  private beforeLift: CargoTouch | null = null;
  private ended = false;
  private finished = false;
  private passed = false;
  /** The saved Free Play best for the chosen name, or null when that name has none. */
  private readonly best: number | null;

  constructor(level: Cargo3DLevel | 'endless', seed: number, helper: boolean, best: number | null = null) {
    this.level = level;
    this.state = createCargo3D(level === 'endless' ? 'endless' : level.id, seed, helper);
    this.helper = helper;
    this.best = level === 'endless' && best !== null && best > 0 ? best : null;
    this.hud = hudOf(this.state, this.target, false);
    this.voice = new CargoAnnouncer(this.target);
  }
  get target() {
    return this.level === 'endless' ? null : this.level.target;
  }
  get currentHud() {
    return this.hud;
  }
  /**
   * Helper's hint in Number Voyage: the hold cells of the spot `cargoHint` chooses, from the rules'
   * own engine, or null when Helper is off, outside Number Voyage, or with no bundle to place. The
   * hint is worked out once for each bundle (and again if the Deck swaps it or Helper turns on), so
   * it stays put while the child steers and costs no frame time after that.
   */
  get hintCells(): readonly { row: number; col: number }[] | null {
    const s = this.state;
    if (!isVoyage(s.level) || !s.helper || s.pause !== 'none' || (s.phase !== 'play' && s.phase !== 'wait')) return null;
    const key = `${s.token}|${s.loads}|${s.held?.bundle ?? -1}`;
    if (this.hintKey !== key || this.hintBoard !== s.board) {
      this.hintKey = key;
      this.hintBoard = s.board;
      this.hintNow = cargoHint(s)?.cells.map(([row, col]) => ({ row, col })) ?? null;
    }
    return this.hintNow;
  }
  private hintKey = '';
  private hintBoard: CargoState['board'] | null = null;
  private hintNow: readonly { row: number; col: number }[] | null = null;
  configure(o: CargoRunOptions) {
    this.onHud = o.onHud ?? (() => {});
    this.onCue = o.onCue ?? (() => {});
    this.onEnd = o.onEnd ?? (() => {});
    this.onDone = o.onDone ?? (() => {});
    this.onSay = o.onSay ?? null;
    this.helper = o.helper;
    if (o.active === this.active) return;
    this.active = o.active;
    // Helper changed on the Pause sheet takes effect before the round resumes, so spent rescues end it with no Continue in between.
    if (o.active) this.syncHelper();
    const s = this.state;
    if (!o.active) {
      this.release();
      // A round that has not moved yet has nothing to freeze, so it still starts calmly with no Continue.
      if (s.tick > 0 || s.loads > 0) this.apply(cargoReduce(this.state, { type: 'pause' }));
    } else this.apply(cargoReduce(s, { type: 'resume' }));
  }

  // ---- Touch: begin, then slides, pulls, a flick or a tap, then lift. ----

  touchBegin() {
    if (!this.active) return;
    const s = this.state;
    this.beforeLift = null;
    // The touch is made from the state it came down on: waiting for Continue, it is spent at once.
    this.touch = touchDown(s);
    if (wakeable(s)) this.wake();
  }
  slide(columns: number) {
    this.gesture({ type: 'slide', columns });
  }
  pull(on: boolean) {
    this.gesture({ type: 'pull', on });
  }
  flick() {
    this.gesture({ type: 'flick' });
  }
  tap() {
    const t = this.touch && !this.touch.done ? this.touch : this.beforeLift;
    this.beforeLift = null;
    if (!t || !this.active) return;
    this.touch = t;
    this.gesture({ type: 'tap' });
  }
  lift() {
    const t = this.touch;
    if (!t) return;
    this.beforeLift = t.done ? null : t;
    this.gesture({ type: 'lift' });
  }
  private gesture(g: CargoGesture) {
    const t = this.touch;
    if (!t) return;
    if (!this.active && g.type !== 'lift') return;
    const { touch, inputs } = touchInputs(this.state, t, g);
    this.touch = touch;
    let s = this.state;
    for (const input of inputs) s = cargoReduce(s, input);
    this.apply(s);
  }
  /** Lets go of any touch: a held pull stops. On pause, and when the board goes away. */
  release() {
    if (this.touch?.soft) this.apply(cargoReduce(this.state, { type: 'soft', value: false }));
    this.touch = this.touch ? { ...this.touch, done: true, soft: false } : null;
    this.beforeLift = null;
  }

  // ---- Buttons and keys. ----

  /** The Deck (Hold) card. */
  deck() {
    if (this.active) this.apply(cargoReduce(this.state, { type: 'hold' }));
  }
  /**
   * A button or key (held.ts): one slide, turn or landing for the bundle in play. During a breath or
   * clear beat a slide or turn waits in the engine's one-action buffer for the next bundle.
   */
  press(type: 'left' | 'right' | 'rotate' | 'drop') {
    if (this.active) this.apply(cargoReduce(this.state, { type }));
  }
  /** The soft-drop button or key held down or let go. Letting go always reaches the engine. */
  soft(on: boolean) {
    if (this.active || !on) this.apply(cargoReduce(this.state, { type: 'soft', value: on }));
  }
  /** The Continue button, Space or Enter: wakes the round and never steers. */
  wake() {
    if (!this.active || !wakeable(this.state)) return false;
    this.apply(cargoReduce(this.state, { type: 'continue' }));
    this.cue({ kind: 'continue' });
    return true;
  }
  /**
   * The device turned mid-round: freeze the hold as Pause does, so the child sees Continue and then
   * 3, 2, 1. A rescue wait, an ending beat or Number Voyage goes straight on, as after Pause. A round
   * that has not moved yet has nothing to freeze.
   */
  hold() {
    const s = this.state;
    if (!this.active || (s.tick === 0 && s.loads === 0)) return false;
    this.release();
    this.apply(cargoReduce(cargoReduce(this.state, { type: 'pause' }), { type: 'resume' }));
    return this.state.pause !== 'none';
  }
  /** Free Play's Finish keeps the score. */
  finish() {
    if (this.active && this.level === 'endless') this.apply(cargoReduce(this.state, { type: 'finish' }));
  }

  // ---- Time. ----

  /** One drawn frame: Helper as it is now, then `dt` seconds of play. Paused frames pass 0. */
  step(dt: number) {
    this.syncHelper();
    if (!(dt > 0) || !this.active) return;
    this.sayClock += dt;
    // A hold frozen on Continue, the count or the rescue wait stays still: its drop wake, canoes and water wait too.
    if (live(this.state)) this.time += dt;
    this.apply(cargoStep(this.state, TICK, dt));
    this.pose.steer *= Math.exp(-STEER_SETTLE * dt);
    this.pose.lift = this.state.soft ? Math.max(0.45, this.pose.lift * Math.exp(-LIFT_SETTLE * dt)) : this.pose.lift * Math.exp(-LIFT_SETTLE * dt);
    if (this.onSay) {
      const words = this.voice.due(this.state, this.sayClock);
      if (words) this.onSay(words);
    }
  }

  /** Take a new state: cues, the Islander's motion, effects, the HUD and the round's end. */
  private apply(next: CargoState) {
    const was = this.state;
    if (next === was) return;
    this.state = next;
    const cues = cuesBetween(was, next);
    for (const cue of cues) {
      // A slide kept through a beat moves the new bundle from where it appeared.
      if (cue.kind === 'slide') this.pose.steer = next.col > (next.token === was.token ? was.col : SPAWN_COL) ? 1 : -1;
      if (cue.kind === 'lock') this.pose.lift = 1;
      this.cue(cue);
    }
    this.effects.note(was, next, this.time);
    let cheer = cheersBetween(was, next);
    if (this.best !== null && !this.passed && next.score > this.best) {
      this.passed = true;
      this.cue({ kind: 'passed-best' });
      cheer = true;
    }
    // One cheer however many reasons a frame brings, so Poko's call never doubles up.
    if (cheer) {
      this.effects.cheer(this.time);
      this.cue({ kind: 'cheer' });
    }
    if (this.onSay) {
      const words = this.voice.next(was, next, cues, this.sayClock);
      if (words) this.onSay(words);
    }
    const hud = hudOf(next, this.target, this.passed, this.effects.callout(this.time));
    if (!sameHud(hud, this.hud)) {
      this.hud = hud;
      this.onHud(hud);
    }
    if (!this.ended && ending(next)) {
      this.ended = true;
      this.release();
      this.onEnd(this.resultOf(next));
    }
    if (!this.finished && cargoDone(next)) {
      this.finished = true;
      const result = this.resultOf(next);
      this.onSay?.(resultWords(result, this.level === 'endless'));
      this.onDone(result);
    }
  }
  private syncHelper() {
    if (this.state.helper !== this.helper) this.apply(cargoReduce(this.state, { type: 'helper', value: this.helper }));
  }
  private cue(cue: CargoCue) {
    this.onCue(cue);
  }
  /** The result as it stands. From the start of the ending beat it no longer changes: the beat only plays out. */
  private resultOf(s: CargoState): CargoResult {
    if (cargoDone(s)) return cargoResult(s)!;
    // The beat's end is fixed by its phase: a sail-out clears, a settle runs out of hearts.
    const cleared = s.phase === 'sail';
    return cargoResult({ ...s, phase: cleared ? 'cleared' : 'over' })!;
  }
}
