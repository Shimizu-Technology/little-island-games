/**
 * The "Show me" lesson as a round of the real game (spec: Real-engine "Show me" lesson): a seed
 * World 1's first level serves, the real engine and a scripted list of swipes, each made on an
 * exact engine tick (one simulated millisecond), as a child's swipe would be. Nothing is
 * hand-animated: the garden draws whatever the rules do with these swipes, and
 * tests/rail-lesson.test.ts proves the rules turn the Islander into a mango and grow the line with
 * no bump. The lesson makes no sounds of its own.
 */
import type { Direction } from '../../grid/rules';
import { createParade, paradeReduce, paradeStep, type ParadeInput, type ParadeState } from '../parade/engine';
import { paradeLevel, type ParadeLevel } from '../parade/levels';
import { MAX_STEP_SECONDS } from '../parade/tuning';

/** One scripted swipe: the engine tick (ms of play) it is made on, and its way. */
export type LessonSwipe = readonly [tick: number, dir: Direction];
export type ParadeLessonScript = {
  /** A real level, played with one of the seeds it serves. */
  readonly level: 'w1-1' | 'learn-1';
  readonly seed: number;
  readonly swipes: readonly LessonSwipe[];
  /** The garden has played out on this tick; the lesson then starts again. */
  readonly end: number;
  /** With Reduce Motion the lesson is one still, of this tick. */
  readonly still: number;
};

/**
 * W1-1, as served. The parade waits a calm second, a swipe starts it toward the teaching mango
 * straight ahead, and a chick joins. The next mango sits just above the row, so a swipe up turns the
 * Islander into it as they reach its column, and a second chick joins. The parade walks on up the
 * open lawn until the lesson rests. The swipe up is made on the last tick of the step into the
 * mango's column: a tick later and the turn comes a square too late, past the mango.
 */
export const RAIL_LESSON: ParadeLessonScript = {
  level: 'w1-1',
  seed: 420203215,
  swipes: [[1000, 'right'], [2577, 'up']],
  end: 3800,
  still: 2710,
};

/**
 * Clever Chicks' lesson (spec: Show me): learn-1, as served. The garden waits; one swipe down glides
 * the Islander a square and stops, and the garden waits again; then one untimed swipe down steps
 * onto the 1, a chick joins, and the next tiles appear. tests/rail-lesson.test.ts proves it on the
 * real engine.
 */
export const RAIL_LEARN_LESSON: ParadeLessonScript = {
  level: 'learn-1',
  seed: 667305797,
  swipes: [[1000, 'down'], [2200, 'down']],
  end: 3600,
  still: 2500,
};

const TICKS_PER_SECOND = 1000;
const TICK: ParadeInput = { type: 'tick' };
/** The engine takes at most a second a step; whole ticks go in pieces no bigger than that. */
const STEP_TICKS = MAX_STEP_SECONDS * TICKS_PER_SECOND;

export class ParadeLessonRound {
  state: ParadeState;
  readonly level: ParadeLevel;
  private next = 0;
  /** Ticks received but not yet taken, always under one. */
  private carry = 0;

  constructor(readonly lesson: ParadeLessonScript) {
    const level = paradeLevel(lesson.level);
    if (!level) throw new Error(`${lesson.level} is not a parade level`);
    this.level = level;
    // Throws unless the level serves this seed: the lesson is a round a child could be given.
    this.state = createParade(level, lesson.seed);
    this.apply();
  }
  get tick() {
    return this.state.time;
  }
  /** The garden has played out. */
  get done() {
    return this.state.time >= this.lesson.end;
  }
  /** `dt` seconds of the lesson: each scripted swipe is made on its own tick, before time moves on. */
  advance(dt: number) {
    if (!(dt > 0) || this.done) return;
    this.carry += dt * TICKS_PER_SECOND;
    const whole = Math.floor(this.carry + 1e-9);
    this.carry = Math.max(0, this.carry - whole);
    this.run(Math.min(whole, this.lesson.end - this.state.time));
  }
  /**
   * Straight to `tick` (never back), for the still. The target is a whole tick, so the engine is only
   * ever given whole ticks and keeps no part of one over: no later step can come a tick early.
   */
  seek(tick: number) {
    const target = Math.floor(Math.min(tick, this.lesson.end));
    this.run(Math.max(0, target - this.state.time));
  }
  private run(ticks: number) {
    const swipes = this.lesson.swipes;
    while (ticks > 0) {
      const due = this.next < swipes.length ? swipes[this.next][0] - this.state.time : Infinity,
        // At least one tick, so a script out of order can never stall the lesson.
        take = Math.max(1, Math.min(ticks, due, STEP_TICKS)),
        before = this.state.time;
      this.state = paradeStep(this.state, TICK, take / TICKS_PER_SECOND);
      // A round that has ended takes no more time; the lesson never does, but it must not spin.
      if (this.state.time === before) break;
      ticks -= this.state.time - before;
      this.apply();
    }
  }
  /** Make every swipe due on this tick. */
  private apply() {
    const swipes = this.lesson.swipes;
    while (this.next < swipes.length && swipes[this.next][0] <= this.state.time) {
      this.state = paradeReduce(this.state, { type: 'turn', direction: swipes[this.next][1] });
      this.next++;
    }
  }
}
