/**
 * Fruit Splash's "Show me" lessons as rounds of the real game (spec-fruit-splash, the Show me row of its assets table;
 * design note §4, ticket map row p1.18). Each lesson is a real round, created by the real rules on a served seed and
 * played by a fixed script of swipes, each sample made on an exact rules tick (1/240 s), as a child's finger would make
 * it: down, a move every 4 ticks (60 a second, the rate a phone reports a moving finger) along a straight line, then up.
 * Nothing is hand-animated: every toss, slice, half in the basket and big splash comes from the engine (splash/engine.ts),
 * and the lagoon draws whatever the rules do with these swipes. tests/splash-lesson.test.ts proves what each shows.
 *
 * World 1's lesson: World 1's first two levels toss one fruit at a time, so no swipe there can make a big splash. The
 * lesson plays W1-4 with one of its served seeds, whose first toss is one fruit and whose second is two. Flip tosses the
 * first fruit; one slow swipe across it splits it, and its halves drop into the basket. Then Flip tosses two together,
 * and one swipe through both makes a big splash. World 1 has no puffer fish, so its lesson shows none.
 *
 * Free Play's lesson: the same first toss and slice. Then it skips ahead in the same round to the first toss with a
 * puffer fish (Free Play brings them from 20 s on): the swipe takes the fruit beside it and leaves the puffer fish alone,
 * which splashes back into the sea at no cost. Then it skips ahead to the first toss of two (from 40 s on), and one
 * swipe through both makes a big splash.
 *
 * World 2's lesson (splash p2.01), for every level from World 2 on: World 2 brings the sleepy puffer fish, so its lesson
 * leaves one alone. It plays W2-1 with one of its served seeds: the first toss is one fruit, sliced by one slow swipe; the
 * second is two, taken by one swipe for a big splash. Then it skips ahead in the same round to the first toss with a
 * puffer fish (none comes in a round's first 10 s): the swipe takes the fruit beside it and stops short of the puffer
 * fish, which splashes back into the sea at no cost.
 *
 * Nothing here touches a save, the stars or the chosen basket: a lesson is only an engine state the sheet draws.
 */
import type { LevelId } from '../../../types';
import { createSplash, splashReduce, splashStep, type SplashInput, type SplashState } from '../splash/engine';
import { knownSplashLevel } from '../splash/levels';
import { TICKS_PER_SECOND } from '../splash/tuning';

/** Each scripted input is the rules tick it is made on, with the input itself. */
export type LessonInput = readonly [tick: number, input: SplashInput];

/**
 * One swipe: the finger goes down at `from` (a lagoon point: H from the band's middle, up from the waterline) on `down`,
 * moves in a straight line to `to` by `reach`, and lifts on `up`.
 */
export type LessonSwipe = {
  readonly down: number;
  readonly from: readonly [x: number, y: number];
  readonly reach: number;
  readonly to: readonly [x: number, y: number];
  readonly up: number;
};

export type SplashLessonScript = {
  readonly name: 'world-1' | 'world-2' | 'free-play';
  /** The lesson plays this real level (or Free Play) with this seed, Helper off. */
  readonly level: LevelId | 'endless';
  readonly seed: number;
  readonly swipes: readonly LessonSwipe[];
  /** The stretches of the round the lesson shows, [from, to) in ticks; between them it skips ahead in the same round. */
  readonly clips: readonly (readonly [from: number, to: number])[];
  /** With Reduce Motion the lesson is one still frame of the real run, drawn at this tick. */
  readonly still: number;
};

/** The finger every lesson swipes with. */
export const LESSON_FINGER = 1;
/** A moving finger reports a move every 4 ticks (60 a second). */
export const MOVE_EVERY = 4;
export const ticksOf = (seconds: number) => Math.round(seconds * TICKS_PER_SECOND);

/** A swipe as the touches a finger makes: down, a move every `MOVE_EVERY` ticks along a straight line, then up. */
export function swipeInputs(w: LessonSwipe): LessonInput[] {
  const [x0, y0] = w.from, [x1, y1] = w.to;
  const out: LessonInput[] = [[w.down, { type: 'down', id: LESSON_FINGER, x: x0, y: y0 }]];
  for (let t = w.down + MOVE_EVERY; t < w.reach; t += MOVE_EVERY) {
    const u = (t - w.down) / (w.reach - w.down);
    out.push([t, { type: 'move', id: LESSON_FINGER, x: x0 + (x1 - x0) * u, y: y0 + (y1 - y0) * u }]);
  }
  out.push([w.reach, { type: 'move', id: LESSON_FINGER, x: x1, y: y1 }], [w.up, { type: 'up', id: LESSON_FINGER }]);
  return out;
}

/** Every input of a lesson, in tick order. */
export const lessonInputs = (script: SplashLessonScript): LessonInput[] => script.swipes.flatMap(swipeInputs).sort((a, b) => a[0] - b[0]);

/**
 * World 1's lesson, on W1-4 with one of its served seeds. Flip tosses one fruit at 1.5 s from x 0.27, at its highest
 * (0.72 H) near 2.55 s; then two together from 3.84 s, from x −0.23 and 0.03, both at their highest near 4.9 s.
 */
export const WORLD_1_LESSON: SplashLessonScript = {
  name: 'world-1', level: 'w1-4', seed: 178341381,
  swipes: [
    // A slow swipe up and across the first fruit as it slows at the top of its arc.
    { down: 560, from: [0.02, 0.68], reach: 644, to: [0.4, 0.76], up: 668 },
    // One swipe through both fruit of the second toss, each cut within 0.3 s of the other: a big splash.
    { down: 1130, from: [-0.4, 0.735], reach: 1236, to: [0.26, 0.69], up: 1256 },
  ],
  clips: [[0, ticksOf(6.4)]],
  still: 1290,
};

/**
 * Free Play's lesson, with seed 1. Its first toss is one fruit from x −0.21 at 1.5 s. Its first puffer fish leaves at
 * 29.8 s from x −0.15, beside a fruit from x 0.21; its first toss of two leaves at 58.4 s, from x 0.15 and −0.13.
 */
export const FREE_PLAY_LESSON: SplashLessonScript = {
  name: 'free-play', level: 'endless', seed: 1,
  swipes: [
    { down: 560, from: [-0.4, 0.62], reach: 650, to: [0, 0.7], up: 676 },
    // Skipped ahead: the swipe takes the fruit and goes nowhere near the puffer fish, which is left alone.
    { down: 7330, from: [0.08, 0.62], reach: 7410, to: [0.4, 0.72], up: 7436 },
    // Skipped ahead again: one swipe through both fruit of a toss of two, a big splash.
    { down: 14200, from: [0.34, 0.64], reach: 14312, to: [-0.36, 0.7], up: 14332 },
  ],
  clips: [[0, ticksOf(4)], [7080, 7740], [14140, 14660]],
  still: 7440,
};

/**
 * World 2's lesson, on W2-1 with one of its served seeds. Flip tosses one fruit at 1.5 s, at its highest (0.78 H, x −0.14)
 * near 2.6 s; then two from 3.7 s, both at their highest near 4.8 s (x 0.19 and −0.09). Its first puffer fish leaves at
 * 16.9 s, from x 0.24 (at its highest x 0.27, 0.66 H), 0.04 s after the fruit beside it, which is at its highest near
 * 17.9 s at x −0.07, 0.70 H.
 */
export const WORLD_2_LESSON: SplashLessonScript = {
  name: 'world-2', level: 'w2-1', seed: 764296016,
  swipes: [
    // A slow swipe across the first fruit as it slows at the top of its arc.
    { down: 560, from: [-0.45, 0.76], reach: 670, to: [0.1, 0.8], up: 690 },
    // One swipe through both fruit of the second toss, right to left, each cut within 0.3 s of the other: a big splash.
    { down: 1110, from: [0.4, 0.7], reach: 1200, to: [-0.3, 0.68], up: 1220 },
    // Skipped ahead: the swipe takes the fruit and stops well short of the puffer fish, which is left alone.
    { down: 4250, from: [-0.42, 0.7], reach: 4340, to: [0.1, 0.7], up: 4360 },
  ],
  clips: [[0, 1560], [3990, 4640]],
  still: 4330,
};

/**
 * A level's lesson: Free Play's for Free Play, World 2's from World 2 on (it leaves a puffer fish alone), and World 1's
 * for World 1 (and with no level, as on the level map).
 */
export const lessonFor = (level: { world: string } | 'endless' | undefined): SplashLessonScript =>
  level === 'endless' ? FREE_PLAY_LESSON : level && level.world !== 'w1' ? WORLD_2_LESSON : WORLD_1_LESSON;

/** The lesson's whole length in ticks: what it shows of each clip. */
export const lessonLength = (script: SplashLessonScript) => script.clips.reduce((sum, [from, to]) => sum + to - from, 0);

/** Ticks stepped at once while no input waits: the engine's own longest step (1 s). */
const STRIDE = TICKS_PER_SECOND;

/**
 * A lesson's real round, run tick by tick with each scripted input made on its own tick. It only ever moves forward;
 * a lesson that starts again makes a new round. A skip ahead between clips steps the same rules a second at a time.
 */
export class SplashLessonRound {
  readonly script: SplashLessonScript;
  private readonly inputs: LessonInput[];
  private next = 0;
  state: SplashState;
  /** How many swipes have started so far. */
  swipes = 0;
  constructor(script: SplashLessonScript) {
    this.script = script;
    this.inputs = lessonInputs(script);
    this.state = createSplash(script.level === 'endless' ? 'endless' : knownSplashLevel(script.level), script.seed, false);
  }
  get tick() { return this.state.tick; }
  /** Runs the round on to `tick` (or until it ends), making each input on its tick before that tick is stepped. */
  seek(tick: number) {
    // A round that takes no time (held) comes back as itself, and that stops it; otherwise each pass plays at least a tick
    // or a tick of the count, so at most `tick − state.tick` + the count + 1 passes.
    for (let most = Math.max(0, tick - this.state.tick) + this.state.count + 1; most > 0 && this.state.tick < tick && this.state.phase === 'play'; most--) {
      while (this.next < this.inputs.length && this.inputs[this.next][0] <= this.state.tick) {
        const input = this.inputs[this.next++][1];
        if (input.type === 'down') this.swipes++;
        this.state = splashReduce(this.state, input);
      }
      const until = Math.min(tick, this.next < this.inputs.length ? this.inputs[this.next][0] : Infinity, this.state.tick + STRIDE);
      const next = splashStep(this.state, { type: 'tick' }, (until - this.state.tick) / TICKS_PER_SECOND);
      if (next === this.state) break;
      this.state = next;
    }
  }
  /** The lesson's finger, where it is (a lagoon point), or null while it is lifted. */
  get finger(): { x: number; y: number } | null {
    const f = this.state.hands.fingers.find(h => h.id === LESSON_FINGER);
    return f ? { x: f.x, y: f.y } : null;
  }
}

/** Which clip a lesson tick (counted along what the lesson shows) falls in, and the round tick it shows there. */
export function lessonAt(script: SplashLessonScript, shown: number): { clip: number; tick: number } {
  let left = Math.max(0, shown);
  for (let i = 0; i < script.clips.length; i++) {
    const [from, to] = script.clips[i];
    if (left < to - from || i === script.clips.length - 1) return { clip: i, tick: Math.min(to, from + left) };
    left -= to - from;
  }
  return { clip: 0, tick: 0 };
}
