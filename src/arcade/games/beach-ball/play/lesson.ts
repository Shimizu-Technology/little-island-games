/**
 * The 3D Beach Ball "Show me" lessons as rounds of the real game (spec-beach-ball: "Real-engine Show me
 * lesson"). Each lesson is a real match on one of World 1's or Counting Coast's levels, created by the real rules with
 * a fixed seed and played by a scripted list of touches, each made on an exact rules tick (1/500 s), as a child's finger would make it.
 * Nothing is hand-animated: every serve, bounce, paddle hit and point comes from `beachPlayStep`, and the beach
 * draws whatever the rules do with these touches. Bibi makes her own moves, as she does in a real match.
 * tests/beach-lesson.test.ts proves what each lesson shows. The lessons make no sounds of their own.
 *
 * The solo lesson: the ball drops in on its shrinking ring and comes to the child's Islander. A thumb on the sand
 * below the Islander slides the paddle in front of the ball, and keeps sliding as it hits, so the return flies off
 * at a sharp angle and faster. The angled shot gets past Bibi's paddle for a point, and the ball comes back on the
 * shrinking drop-in serve toward Bibi, who conceded. World 1's court has no edge spin, so the bend the child sees
 * is the slide's own: the slide turns the return off the straight line, exactly as it does in a World 1 match.
 *
 * The two-player lesson: both Islanders rally from opposite ends. A thumb at each end slides that end's paddle in
 * front of the ball and holds it still for a soft return, and the ball goes back and forth.
 *
 * Worlds 1 to 6 and Free Play show those two lessons, always on World 1's court. Counting Coast has its own four: two
 * on its first level for the levels that count by twos (1 to 4), and two on its fifth for those that count by fives
 * (5 to 8). In each, a flicked shot gets past the paddle at the far end, the splash adds 2 or 5 to the score, and the
 * ball comes back on its drop-in ring.
 */
import type { LevelId } from '../../../types';
import { MID_X, PADDLE_Y, TICKS_PER_SECOND, ticksOf } from './constants';
import type { Seat } from './controls';
import type { Court } from './court';
import { beachPlayStep, createBeachPlay, type BeachEvent, type BeachPlayInput, type BeachPlayState } from './engine';

/** Each scripted input is the rules tick it is made on, with the input itself. */
export type LessonInput = readonly [tick: number, input: BeachPlayInput];

export type BeachLessonScript = {
  /** The lesson plays this real level with this seed, as a match of this mode (a solo one is against Gentle Bibi). */
  readonly level: LevelId;
  readonly seed: number;
  readonly mode: 'solo' | 'together';
  readonly inputs: readonly LessonInput[];
  /** The lesson has played out on this tick, and then it starts again. */
  readonly end: number;
  /** With Reduce Motion the lesson is one still frame of the real run, drawn at this tick. */
  readonly still: number;
};

/** Each end has its own finger: Seat 0's thumb is finger 1, and Seat 1's thumb is finger 2. */
export const LESSON_FINGER: readonly [number, number] = [1, 2];
/**
 * Where each end's thumb touches the sand, in court y: below Seat 0's Islander near the bottom end, and above
 * Seat 1's near the top end. A solo touch anywhere claims Seat 0, and a two-player touch claims the half it lands in.
 */
export const THUMB_Y: readonly [number, number] = [PADDLE_Y[0] + 40, PADDLE_Y[1] - 40];
/** A sliding thumb reports a move every 8 ticks (62.5 a second), about the rate a phone reports a moving finger. */
export const MOVE_EVERY = 8;

/** This puts a thumb down at court x on the sand at its own end. */
const press = (tick: number, seat: Seat, x: number): LessonInput => [tick, { type: 'down', id: LESSON_FINGER[seat], x, y: THUMB_Y[seat] }];
/** This lifts a thumb off the sand. */
const lift = (tick: number, seat: Seat): LessonInput => [tick, { type: 'up', id: LESSON_FINGER[seat] }];
/** This slides a thumb in a straight line from x0 to x1 between two ticks, reporting a move every `MOVE_EVERY` ticks and at the end. */
function slide(from: number, to: number, seat: Seat, x0: number, x1: number): LessonInput[] {
  const moves: LessonInput[] = [];
  for (let t = from + MOVE_EVERY; t < to; t += MOVE_EVERY) moves.push([t, { type: 'move', id: LESSON_FINGER[seat], x: x0 + ((x1 - x0) * (t - from)) / (to - from), y: THUMB_Y[seat] }]);
  moves.push([to, { type: 'move', id: LESSON_FINGER[seat], x: x1, y: THUMB_Y[seat] }]);
  return moves;
}
const byTick = (inputs: LessonInput[]) => inputs.sort((a, b) => a[0] - b[0]);

/** The solo thumb touches down at 0.4 s, under the Islander in the middle of the beach. */
export const SOLO_PRESS = ticksOf(0.4);
/** The solo slide runs from the middle to the left of where the ball will come, from 0.4 s to 1.2 s. */
export const SOLO_SLIDE_END = ticksOf(1.2);
export const SOLO_WAIT_X = 61;
/** The solo flick is a quick 0.14 s slide to the right, straight through the ball as it arrives at about 1.72 s. */
export const SOLO_FLICK_FROM = ticksOf(1.63);
export const SOLO_FLICK_TO = ticksOf(1.77);
export const SOLO_FLICK_X = 148.5;
/** The solo thumb lifts once the shot is on its way, at 2.01 s. */
export const SOLO_LIFT = ticksOf(2.01);

/**
 * The solo lesson on W1-1, as tests/beach-lesson.test.ts proves it. The ball drops in on its shrinking ring for
 * 0.8 s and comes down the left side to the child's end. The thumb touches the sand under the Islander at 0.4 s and
 * slides the paddle to the left of the ball's path, then slides it quickly right through the ball as it arrives at
 * about 1.72 s, so the return is an active flick that flies off to the right and faster. The angled shot goes wide
 * of Bibi's paddle into the right-hand corner of her end for a point at about 3.72 s. After the 1.8 s point breath the ball
 * comes back on its shrinking drop-in ring, and is served toward Bibi, who conceded, at about 5.52 s. The lesson
 * ends at 5.9 s, with the served ball on its way. The Reduce Motion still is the moment at 1.9 s, just after the
 * flick, with the thumb still down and the angled shot on its way toward Bibi's side.
 */
export const SOLO_LESSON: BeachLessonScript = {
  level: 'w1-1',
  seed: 0,
  mode: 'solo',
  inputs: byTick([
    press(SOLO_PRESS, 0, MID_X),
    ...slide(SOLO_PRESS, SOLO_SLIDE_END, 0, MID_X, SOLO_WAIT_X),
    ...slide(SOLO_FLICK_FROM, SOLO_FLICK_TO, 0, SOLO_WAIT_X, SOLO_FLICK_X),
    lift(SOLO_LIFT, 0),
  ]),
  end: ticksOf(5.9),
  still: ticksOf(1.9),
};

/**
 * The two-player lesson on W1-1, as tests/beach-lesson.test.ts proves it. Player 1's thumb is down from 0.3 s and
 * Player 2's from 0.5 s, each in the middle of its own end. The ball drops in toward Player 1, whose thumb slides
 * the paddle a little left in front of it (1.03 s to 1.53 s) and holds still, so the return is soft. Player 2's
 * thumb slides the paddle across to the left (2.81 s to 3.31 s) and holds, and the ball comes back off the side.
 * Player 1 slides over to it again (4.6 s to 5.1 s). The paddles meet the ball at about 1.72 s, 3.5 s and 5.28 s,
 * and the lesson ends at 5.9 s with the ball on its way back up to Player 2. The Reduce Motion still is the moment
 * at 3.6 s, just after Player 2's return, with both thumbs down and the ball on its way back to Player 1.
 */
export const TOGETHER_LESSON: BeachLessonScript = {
  level: 'w1-1',
  seed: 0,
  mode: 'together',
  inputs: byTick([
    press(ticksOf(0.3), 0, MID_X),
    press(ticksOf(0.5), 1, MID_X),
    ...slide(ticksOf(1.03), ticksOf(1.53), 0, MID_X, 129),
    ...slide(ticksOf(2.812), ticksOf(3.312), 1, MID_X, 60),
    ...slide(ticksOf(4.596), ticksOf(5.096), 0, 129, 60),
  ]),
  end: ticksOf(5.9),
  still: ticksOf(3.6),
};

/**
 * Player 1's thumb in both of Counting Coast's lessons by twos. Their ball is calmer than World 1's, so it reaches the child's
 * end at about 1.85 s, and the slide and the flick are timed to it: the paddle slides to the left of the ball's path
 * (0.4 s to 1.2 s), then flicks right through the ball (1.72 s to 1.88 s), so the return flies off to the right.
 */
const COUNT_FLICK: readonly LessonInput[] = [
  press(ticksOf(0.4), 0, MID_X),
  ...slide(ticksOf(0.4), ticksOf(1.2), 0, MID_X, 52),
  ...slide(ticksOf(1.72), ticksOf(1.88), 0, 52, 130),
];

/**
 * Counting Coast's solo lesson by twos, on learn-1, as tests/beach-lesson.test.ts proves it. The flicked shot goes wide of
 * Bibi's paddle at about 4.21 s, and that splash counts 2. The ball comes back on its drop-in ring and is served
 * toward Bibi at about 6.01 s, and the lesson ends at 6.4 s. The Reduce Motion still is the moment at 4.6 s, with the
 * "+2" showing, the score at 2 and the thumb still down.
 */
export const COUNT_LESSON: BeachLessonScript = {
  level: 'learn-1',
  seed: 0,
  mode: 'solo',
  inputs: byTick([...COUNT_FLICK, lift(ticksOf(5), 0)]),
  end: ticksOf(6.4),
  still: ticksOf(4.6),
};

/**
 * Counting Coast's two-player lesson by twos, on learn-1, as tests/beach-lesson.test.ts proves it. Player 1 makes the same
 * flicked shot. Player 2 slides across after it (2.9 s to 3.5 s) but not far enough, so it splashes in the corner at
 * about 4.21 s and counts 2. Then Player 2 slides back in front of the next ball (6.1 s to 6.6 s) and holds still, and
 * sends it back softly at about 7.03 s. The lesson ends at 7.5 s. The Reduce Motion still is the moment at 4.6 s,
 * with the "+2" showing, Player 1's score at 2 and both thumbs down.
 */
export const COUNT_TOGETHER_LESSON: BeachLessonScript = {
  level: 'learn-1',
  seed: 0,
  mode: 'together',
  inputs: byTick([
    ...COUNT_FLICK,
    press(ticksOf(0.5), 1, MID_X),
    ...slide(ticksOf(2.9), ticksOf(3.5), 1, MID_X, 225),
    ...slide(ticksOf(6.1), ticksOf(6.6), 1, 225, 130),
  ]),
  end: ticksOf(7.5),
  still: ticksOf(4.6),
};

/**
 * Player 1's thumb in both of Counting Coast's lessons by fives. The ball on learn-5 is a little faster than the one
 * on learn-1 and reaches the child's end at about 1.79 s, so the flick comes a little sooner (1.66 s to 1.82 s).
 */
const FIVES_FLICK: readonly LessonInput[] = [
  press(ticksOf(0.4), 0, MID_X),
  ...slide(ticksOf(0.4), ticksOf(1.2), 0, MID_X, 52),
  ...slide(ticksOf(1.66), ticksOf(1.82), 0, 52, 125),
];

/**
 * Counting Coast's solo lesson by fives, on learn-5, as tests/beach-lesson.test.ts proves it. The flicked shot goes
 * wide of Bibi's paddle at about 3.96 s, and that splash counts 5. The ball comes back on its drop-in ring and is
 * served toward Bibi, and the lesson ends at 6.1 s. The Reduce Motion still is the moment at 4.35 s, with the "+5"
 * showing, the score at 5 and the thumb still down.
 */
export const FIVES_LESSON: BeachLessonScript = {
  level: 'learn-5',
  seed: 0,
  mode: 'solo',
  inputs: byTick([...FIVES_FLICK, lift(ticksOf(4.75), 0)]),
  end: ticksOf(6.1),
  still: ticksOf(4.35),
};

/**
 * Counting Coast's two-player lesson by fives, on learn-5, as tests/beach-lesson.test.ts proves it. Player 1 makes
 * the same flicked shot. Player 2 slides across after it (2.8 s to 3.4 s) but not far enough, so it splashes in the
 * corner at about 3.96 s and counts 5. Then Player 2 slides back in front of the next ball (5.9 s to 6.4 s) and holds
 * still, and sends it back softly at about 6.72 s. The lesson ends at 7.2 s. The Reduce Motion still is the moment at
 * 4.35 s, with the "+5" showing, Player 1's score at 5 and both thumbs down.
 */
export const FIVES_TOGETHER_LESSON: BeachLessonScript = {
  level: 'learn-5',
  seed: 0,
  mode: 'together',
  inputs: byTick([
    ...FIVES_FLICK,
    press(ticksOf(0.5), 1, MID_X),
    ...slide(ticksOf(2.8), ticksOf(3.4), 1, MID_X, 225),
    ...slide(ticksOf(5.9), ticksOf(6.4), 1, 225, 130),
  ]),
  end: ticksOf(7.2),
  still: ticksOf(4.35),
};

/** Each count's lessons are its solo one and then its two-player one. */
const LESSONS: Record<Court['countBy'], readonly [solo: BeachLessonScript, together: BeachLessonScript]> = {
  1: [SOLO_LESSON, TOGETHER_LESSON],
  2: [COUNT_LESSON, COUNT_TOGETHER_LESSON],
  5: [FIVES_LESSON, FIVES_TOGETHER_LESSON],
};
/**
 * This gives the lesson a sheet shows, by how its level counts each point (court.ts `countBy`): Counting Coast's own
 * by twos or by fives, and World 1's for every other level and Free Play, which count by ones.
 */
export const lessonFor = (countBy: Court['countBy'], together: boolean): BeachLessonScript => LESSONS[countBy][together ? 1 : 0];

/**
 * One lesson round: real rules state, moved in whole ticks, with each scripted input made on its own tick before
 * time moves on. Every cue the rules raise while it moves is kept in `heard` for the beach's effects, as the board
 * keeps them for each drawn frame.
 */
export class BeachLessonRound {
  state: BeachPlayState;
  /** These are the cues raised since the last `advance`, emptied in place at the start of each one. */
  readonly heard: BeachEvent[] = [];
  private next = 0;
  /** These are the ticks received but not yet taken, always under one. */
  private carry = 0;
  constructor(readonly lesson: BeachLessonScript) {
    this.state = createBeachPlay(lesson.level, lesson.seed, false, lesson.mode, 'gentle', 0);
    this.apply();
  }
  get tick() {
    return this.state.tick;
  }
  /** This is true once the lesson has played out. */
  get done() {
    return this.state.tick >= this.lesson.end;
  }
  /** This plays `dt` more seconds of the lesson, never past its end. */
  advance(dt: number) {
    this.heard.length = 0;
    if (!(dt > 0) || this.done) return;
    this.carry += dt * TICKS_PER_SECOND;
    const whole = Math.floor(this.carry + 1e-9);
    this.carry = Math.max(0, this.carry - whole);
    this.run(Math.min(whole, this.lesson.end - this.state.tick));
  }
  /**
   * This plays the lesson straight on to `tick` (never back, and never past its end), for the Reduce Motion still.
   * The cues it raises are kept in `heard`, as `advance` keeps them.
   */
  seek(tick: number) {
    this.heard.length = 0;
    this.run(Math.max(0, Math.min(tick, this.lesson.end) - this.state.tick));
  }
  /** This gives where an end's thumb is on its rail (court x), or null while that thumb is lifted. */
  thumb(seat: Seat): number | null {
    const finger = this.state.paddles[seat].finger;
    return finger && finger.id === LESSON_FINGER[seat] ? finger.x : null;
  }
  private run(ticks: number) {
    const inputs = this.lesson.inputs;
    while (ticks > 0) {
      const due = this.next < inputs.length ? inputs[this.next][0] - this.state.tick : Infinity,
        // The step takes at least one tick, so a script out of order can never stall the lesson.
        take = Math.max(1, Math.min(ticks, due)),
        before = this.state.tick;
      this.state = beachPlayStep(this.state, { type: 'tick' }, take / TICKS_PER_SECOND, this.heard);
      // A match that no longer runs takes no more time; the lessons never get there, but they must not spin.
      if (this.state.tick === before) break;
      ticks -= this.state.tick - before;
      this.apply();
    }
  }
  /** This makes every input due on this tick, through the rules' own input step. */
  private apply() {
    const inputs = this.lesson.inputs;
    while (this.next < inputs.length && inputs[this.next][0] <= this.state.tick) {
      this.state = beachPlayStep(this.state, inputs[this.next][1], 0);
      this.next++;
    }
  }
}
