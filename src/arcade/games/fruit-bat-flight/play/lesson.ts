/**
 * The "Show me" lessons of the new flight (issue #196) as rounds of the real game: a served level, the
 * game's own round controllers (controller.ts, canopyRun.ts) over the real rules (flight/engine.ts,
 * flight/canopy.ts), and a short list of scripted taps, each made on an exact tick, as a child's
 * finger would. Nothing is hand-animated: the scene draws whatever the rules do with these taps.
 *
 * - Flying: the child's Islander hovers on the glider, a tap takes off, they glide down and brush the
 *   leaves (a soft edge: no heart lost), then taps lift them through two openings.
 * - Number Canopy: the glider drifts up to three rings and waits; a tap on the ring with the answer
 *   flies it through. It happens twice.
 *
 * The flying taps are planned once, the same way every time, by a simple rule played against the
 * real engine: after the leaves, tap whenever the glider is falling below a little under the next
 * opening's middle, never more than four taps a second. The plan reads only the engine's own view
 * (height, speed, the next opening), so it holds whatever course the level serves. Tests replay the
 * planned taps through the bare engine and check the story: two openings passed, the leaves brushed,
 * no tree touched, every heart kept (tests/flight-lesson.test.ts).
 *
 * Like the board, a lesson makes no sounds; it keeps the moments a drawn frame needs (a leaf touch).
 */
import type { LevelId } from '../../../types';
import { answerRing, canopyLevel, type CanopyView, type RingIndex } from '../flight/canopy';
import { flightLevel } from '../flight/levels';
import { DT, TICKS_PER_SECOND } from '../flight/tuning';
import { CanopyRun } from './canopyRun';
import { FlightRun } from './controller';
import type { FlightMoment } from './moments';

const secs = (s: number) => Math.round(s * TICKS_PER_SECOND);

/** The flying lesson's level: Sunset Forest's first, as served. Endless shows the same lesson. */
export const FLIGHT_LESSON_LEVEL: LevelId = 'w1-1';
/** Number Canopy's lesson level. Its seed picks today's questions, as a round's does. */
export const CANOPY_LESSON_LEVEL: LevelId = 'learn-1';
export const CANOPY_LESSON_SEED = 7;

/** Before the first tap the Islander hovers this long, so the start is seen. */
export const TAKE_OFF = secs(0.8);
/** After the leaves are touched, the glider rests on them this long before the next tap. */
export const ON_LEAVES = secs(0.3);
/** No two taps closer than this: four a second, a child's pace. */
export const TAP_GAP = TICKS_PER_SECOND / 4;
/** The plan aims this far under the next opening's middle: one lift rises about 0.11 H above where it starts. */
export const AIM_BELOW = 0.04;
/** After the second opening the scene plays on this long, then ends. */
export const AFTER_SECOND = secs(0.6);
/** The plan gives up here; a served course always finishes the story long before. */
const PLAN_LIMIT = secs(20);

export type FlightLessonScript = {
  readonly level: LevelId;
  /** Picks one of the level's proved seeds (flightSeed), as a round's entropy does. */
  readonly entropy: number;
  /** The lesson ticks a tap is made on, in order. */
  readonly taps: readonly number[];
  /** The tick the glider first touched the leaves. */
  readonly leaves: number;
  /** The ticks the first and second openings were passed. */
  readonly passes: readonly [number, number];
  /** The scene has played out on this tick; the lesson then starts again. */
  readonly end: number;
  /** With Reduce Motion the lesson is one still, of this tick: the glider in the first opening. */
  readonly still: number;
};

/** The flying lesson's round: the board's own controller, given scripted taps on exact ticks. */
export class FlightLessonRound {
  readonly run: FlightRun;
  /** Lesson ticks played, from 0; the engine's own clock starts only at the first tap. */
  tick = 0;
  /** Taps made so far. */
  tapped = 0;
  /** Every moment since the last `take`, in order. */
  private readonly pending: FlightMoment[] = [];
  private readonly out: FlightMoment[] = [];

  constructor(readonly script: FlightLessonScript) {
    this.run = startFlight(script.level, script.entropy);
    this.run.configure({ active: true, helper: false, onHud: () => {}, onEnd: () => {}, onSound: (_cue, moment) => { this.pending.push(moment); } });
  }
  get done() {
    return this.tick >= this.script.end;
  }
  view() {
    return this.run.view();
  }
  /** The moments since the last call, for the scene's effects; the array is reused. */
  take(): readonly FlightMoment[] {
    this.out.length = 0;
    for (const m of this.pending) this.out.push(m);
    this.pending.length = 0;
    return this.out;
  }
  /** `dt` seconds of the lesson, a tick at a time: each scripted tap is made on its own tick, before time moves on. */
  advance(dt: number) {
    if (!(dt > 0)) return;
    this.carry += dt * TICKS_PER_SECOND;
    const whole = Math.floor(this.carry + 1e-9);
    this.carry = Math.max(0, this.carry - whole);
    this.seek(this.tick + whole);
  }
  private carry = 0;
  /** Straight to `tick` (never back). */
  seek(tick: number) {
    const to = Math.min(tick, this.script.end);
    while (this.tick < to) {
      if (this.script.taps[this.tapped] === this.tick) {
        this.run.tap();
        this.tapped++;
      }
      this.run.step(DT);
      this.tick++;
    }
  }
}

function startFlight(level: LevelId, entropy: number) {
  const rules = flightLevel(level);
  if (!rules) throw new Error(`${level} is not a flight level`);
  // Helper off; the seed is one the level serves (flightSeed throws for a level with none).
  return new FlightRun(rules, entropy, false);
}

/**
 * Plans the flying lesson on one served seed: hover, take off, glide down to the leaves, then lift
 * through two openings. Null when the story can't be told on that course (a tree touched, or no
 * leaves before the first opening).
 */
export function planFlightLesson(level: LevelId = FLIGHT_LESSON_LEVEL, entropy = 0): FlightLessonScript | null {
  const run = startFlight(level, entropy);
  const cues: string[] = [];
  run.configure({ active: true, helper: false, onHud: () => {}, onEnd: () => {}, onSound: (cue) => { cues.push(cue); } });
  const taps: number[] = [];
  let leaves = -1, still = -1, first = -1, second = -1;
  for (let tick = 0; tick < PLAN_LIMIT; tick++) {
    const v = run.view();
    if (v.trees.some((t) => t.mark === 'hit' || t.mark === 'brushed') || v.hearts < v.maxHearts) return null;
    if (second >= 0 && tick >= second + AFTER_SECOND) {
      return { level, entropy, taps, leaves, passes: [first, second], end: tick, still };
    }
    const last = taps.length ? taps[taps.length - 1] : -Infinity;
    let tap = false;
    if (tick === TAKE_OFF) tap = true;
    else if (leaves >= 0 && tick >= leaves + ON_LEAVES && tick - last >= TAP_GAP && v.vy <= 0 && v.next && v.y < v.next.mid - AIM_BELOW) tap = true;
    if (tap) {
      taps.push(tick);
      run.tap();
    }
    cues.length = 0;
    run.step(DT);
    if (cues.includes('leaves') && leaves < 0) {
      // The leaves must come before the first opening: the climb is what the openings teach.
      if (first >= 0) return null;
      leaves = tick + 1;
    }
    const after = run.view();
    const firstTree = after.trees.find((t) => t.index === 0);
    if (still < 0 && firstTree && after.x >= firstTree.x) still = tick + 1;
    if (cues.includes('pass')) {
      if (first < 0) first = tick + 1;
      else if (second < 0) second = tick + 1;
    }
  }
  return null;
}

let planned: FlightLessonScript | null = null;
/**
 * The flying lesson: the first of the level's served seeds that tells the whole story, planned once.
 * Every served seed is tried in order; the tests prove the one chosen tells it.
 */
export function flightLesson(): FlightLessonScript {
  if (planned) return planned;
  const level = flightLevel(FLIGHT_LESSON_LEVEL)!;
  for (let entropy = 0; entropy < Math.max(1, level.seeds.length); entropy++) {
    const script = planFlightLesson(FLIGHT_LESSON_LEVEL, entropy);
    if (script) return (planned = script);
  }
  throw new Error(`no served ${FLIGHT_LESSON_LEVEL} seed tells the flying lesson`);
}

/** One scripted ring tap: the lesson tick it is made on, and the ring. */
export type RingTap = readonly [tick: number, ring: RingIndex];
export type CanopyLessonScript = {
  readonly level: LevelId;
  readonly seed: number;
  readonly taps: readonly RingTap[];
  /** The ticks the first and second right rings were flown through. */
  readonly rights: readonly [number, number];
  readonly end: number;
  /** With Reduce Motion: the glider waiting in front of the first chosen ring. */
  readonly still: number;
};
/** In front of the rings the glider waits this long before the tap, so the waiting is seen. */
export const THINK = secs(1);
/** After the second right ring the scene plays on this long. */
export const AFTER_RING = secs(0.5);

/** The Number Canopy lesson's round: the board's own controller, given scripted ring taps. */
export class CanopyLessonRound {
  readonly run: CanopyRun;
  tick = 0;
  tapped = 0;
  private carry = 0;
  constructor(readonly script: CanopyLessonScript) {
    this.run = startCanopy(script.level, script.seed);
  }
  get done() {
    return this.tick >= this.script.end;
  }
  view(): CanopyView {
    return this.run.view();
  }
  advance(dt: number) {
    if (!(dt > 0)) return;
    this.carry += dt * TICKS_PER_SECOND;
    const whole = Math.floor(this.carry + 1e-9);
    this.carry = Math.max(0, this.carry - whole);
    this.seek(this.tick + whole);
  }
  seek(tick: number) {
    const to = Math.min(tick, this.script.end);
    while (this.tick < to) {
      const due = this.script.taps[this.tapped];
      if (due && due[0] === this.tick) {
        this.run.ring(due[1]);
        this.tapped++;
      }
      this.run.tick(DT);
      this.tick++;
    }
  }
}

function startCanopy(level: LevelId, seed: number) {
  const rules = canopyLevel(level);
  if (!rules) throw new Error(`${level} is not a Number Canopy level`);
  const run = new CanopyRun(rules, seed, false);
  run.configure({ active: true, helper: false, onHud: () => {}, onEnd: () => {}, onCue: () => {} });
  return run;
}

let plannedCanopy: CanopyLessonScript | null = null;
/** Number Canopy's lesson: two questions, each answered by a tap on the ring with the answer. */
export function canopyLesson(): CanopyLessonScript {
  if (plannedCanopy) return plannedCanopy;
  const run = startCanopy(CANOPY_LESSON_LEVEL, CANOPY_LESSON_SEED);
  const taps: RingTap[] = [], rights: number[] = [];
  let hovering = -1, still = -1;
  for (let tick = 0; tick < PLAN_LIMIT; tick++) {
    if (rights.length === 2 && tick >= rights[1] + AFTER_RING) {
      plannedCanopy = { level: CANOPY_LESSON_LEVEL, seed: CANOPY_LESSON_SEED, taps, rights: [rights[0], rights[1]], end: tick, still };
      return plannedCanopy;
    }
    const v = run.view();
    if (v.phase === 'hover') {
      if (hovering < 0) hovering = tick;
      if (tick === hovering + THINK) {
        const ring = answerRing(v.question);
        taps.push([tick, ring]);
        run.ring(ring);
      }
    } else hovering = -1;
    const score = v.score;
    run.tick(DT);
    const after = run.view();
    if (still < 0 && after.phase === 'wait') still = tick + secs(0.4);
    if (after.score > score) rights.push(tick + 1);
  }
  throw new Error('the Number Canopy lesson never finished');
}
