/**
 * The "Show me" lesson as a round of the real game: a served level seed, the real engine and a
 * scripted list of hops, each made on an exact engine tick, as a child's tap would be. Nothing is
 * hand-animated: the scene draws whatever the rules do with these hops, and
 * tests/crossing-lesson.test.ts proves the rules take the Islander over a road and along a log
 * (or onto the right number stones) with no bump. The scene reads it as it reads a round
 * (`CrossingRound`): state, the crouch before each hop, no idle time (no drift, no bird) and no
 * sounds of its own.
 */
import type { LevelId } from '../../../types';
import type { Direction } from '../../grid/rules';
import { createCrossing, crossingReduce, crossingStep, type CrossingInput, type CrossingState } from '../crossing/engine';
import { crossingLevel } from '../crossing/levels';
import { TICKS_PER_SECOND } from '../crossing/tuning';
import type { CrossingRound } from './scene';

/** One scripted tap: the engine tick it is made on, and the hop. */
export type LessonHop = readonly [tick: number, dir: Direction];
export type Lesson = {
  /** A real level, played with one of the seeds it serves. */
  readonly level: LevelId;
  readonly seed: number;
  readonly hops: readonly LessonHop[];
  /** The scene has played out on this tick; the lesson then starts again. */
  readonly end: number;
  /** With Reduce Motion the lesson is one still, of this tick. */
  readonly still: number;
};

/**
 * W1-1, as served: sand, a road, two rows of sand, the lagoon, sand. The Islander waits for the car
 * to go by, hops over the road, waits on the sand for a log, rides it for about a second and hops
 * off onto the far sand. Kiko follows, as in play.
 */
export const CROSSING_LESSON: Lesson = {
  level: 'w1-1',
  seed: 1003928329,
  hops: [[300, 'up'], [408, 'up'], [576, 'up'], [1002, 'up'], [1302, 'up']],
  end: 1722,
  still: 1150,
};

/**
 * Number Lagoon's first level, "Count on": the Islander walks along the sand to the stone with 1,
 * hops onto it, hops on to the sand, walks back to the stone with 2 and hops onto that.
 */
export const COUNTING_LESSON: Lesson = {
  level: 'learn-1',
  seed: 1,
  hops: [[240, 'right'], [360, 'right'], [552, 'up'], [744, 'up'], [912, 'left'], [1032, 'left'], [1224, 'up']],
  end: 1680,
  still: 1300,
};

export const lessonFor = (learning: boolean) => (learning ? COUNTING_LESSON : CROSSING_LESSON);

/** A press is down this long before a scripted hop, so the Islander crouches as under a finger. */
export const CROUCH_TICKS = 24;
const TICK: CrossingInput = { type: 'tick' };
/** The engine takes at most a second a step; whole ticks go in smaller pieces than that. */
const STEP_TICKS = TICKS_PER_SECOND / 2;

export class LessonRound implements CrossingRound {
  state: CrossingState;
  held = false;
  /** Always 0: the camera never drifts and the bird never comes in a lesson. */
  readonly idle = 0;
  private next = 0;
  /** Ticks received but not yet taken, always under one. */
  private carry = 0;

  constructor(readonly lesson: Lesson) {
    const level = crossingLevel(lesson.level);
    if (!level) throw new Error(`${lesson.level} is not a crossing level`);
    // Throws unless the level serves this seed: the lesson is a round a child could be given.
    this.state = createCrossing(level, lesson.seed);
    this.apply();
  }
  get tick() {
    return this.state.tick;
  }
  /** The scene has played out. */
  get done() {
    return this.state.tick >= this.lesson.end;
  }
  /** `dt` seconds of the lesson: each scripted hop is made on its own tick, before time moves on. */
  advance(dt: number) {
    if (!(dt > 0) || this.done) return;
    this.carry += dt * TICKS_PER_SECOND;
    const whole = Math.floor(this.carry + 1e-9);
    this.carry = Math.max(0, this.carry - whole);
    this.run(Math.min(whole, this.lesson.end - this.state.tick));
  }
  /** Straight to `tick` (never back), for the still. */
  seek(tick: number) {
    this.run(Math.max(0, Math.min(tick, this.lesson.end) - this.state.tick));
  }
  private run(ticks: number) {
    const hops = this.lesson.hops;
    while (ticks > 0) {
      const due = this.next < hops.length ? hops[this.next][0] - this.state.tick : Infinity,
        // At least one tick, so a script out of order can never stall the lesson.
        take = Math.max(1, Math.min(ticks, due, STEP_TICKS));
      this.state = crossingStep(this.state, TICK, take / TICKS_PER_SECOND);
      ticks -= take;
      this.apply();
    }
    this.held = this.next < hops.length && hops[this.next][0] - this.state.tick <= CROUCH_TICKS;
  }
  /** Make every hop due on this tick. */
  private apply() {
    const hops = this.lesson.hops;
    while (this.next < hops.length && hops[this.next][0] === this.state.tick) {
      this.state = crossingReduce(this.state, { type: 'hop', direction: hops[this.next][1] });
      this.next++;
    }
    this.held = this.next < hops.length && hops[this.next][0] - this.state.tick <= CROUCH_TICKS;
  }
}
