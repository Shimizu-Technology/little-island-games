/**
 * Tall Order's "Show me" lessons as rounds of the real game (spec-tall-order, the Show me row of its assets table;
 * design note order p1.01, ticket map row p1.14). Each lesson is a real round, created by the real rules with a fixed
 * seed and played by a scripted list of drags, each made on an exact rules tick (1/240 s), as a child's finger would
 * make it. Nothing is hand-animated: every drop, catch, ribbon and bounce comes from `orderStep`, World 1's drops from
 * its plan (order/plan.ts) and Free Play's from its own schedule (order/free.ts), and the beach draws whatever the rules
 * do with these drags. tests/order-lesson.test.ts proves what each lesson shows.
 *
 * World 1's lesson, on W1-1: Rio's card asks for two of one fruit. A finger goes down on the sand under the tray and
 * slides it under the first falling fruit, which lands on the tray. A second drag catches the next one, the order is
 * finished and the tower gets its leaf ribbon. No fruit bounces in World 1, so its lesson shows none.
 *
 * Free Play's lesson: three drags catch the first card's three fruit, and the order gets its ribbon. Then it skips
 * ahead in the same round to the first fruit the card doesn't want (Free Play drops those from 20 s on), and a fourth
 * drag puts the tray under it, so it bounces off the tower top.
 *
 * World 2's lesson (from World 2 on; issue #513): three drags catch W2-1's first card, two breadfruit and a mango, and
 * the order gets its ribbon. Then it skips ahead in the same round to the first fruit dropped as unneeded, and a fourth
 * drag puts the tray under it, so it bounces off the tower top with its "−2". World 2 is behind the Phase 2 switch
 * (order/world2.ts), so the shipped game never shows this lesson until `order p2.09` opens the world.
 *
 * Nothing here touches a save, the stars or the chosen tray: a lesson is only an engine state the sheet draws.
 */
import type { LevelId } from '../../../types';
import { createOrder, orderReduce, orderStep, type OrderInput, type OrderState } from '../order/engine';
import { DT, TICKS_PER_SECOND } from '../order/tuning';

/** Each scripted input is the rules tick it is made on, with the input itself. */
export type LessonInput = readonly [tick: number, input: OrderInput];

/** One drag: the finger goes down at `x0` (H from the envelope's middle) on `down`, slides to `x1` by `to`, and lifts on `up`. */
export type LessonDrag = { readonly down: number; readonly x0: number; readonly to: number; readonly x1: number; readonly up: number };

export type OrderLessonScript = {
  readonly name: 'world-1' | 'world-2' | 'free-play';
  /** The lesson plays this real level (or Free Play) with this seed, Helper off. */
  readonly level: LevelId | 'endless';
  readonly seed: number;
  readonly drags: readonly LessonDrag[];
  /** The stretches of the round the lesson shows, [from, to) in ticks; between them it skips ahead in the same round. */
  readonly clips: readonly (readonly [from: number, to: number])[];
  /** With Reduce Motion the lesson is one still frame of the real run, drawn at this tick. */
  readonly still: number;
};

/** The finger every lesson drags with. */
export const LESSON_FINGER = 1;
/** A sliding finger reports a move every 4 ticks (60 a second), about the rate a phone reports a moving finger. */
export const MOVE_EVERY = 4;
export const ticksOf = (seconds: number) => Math.round(seconds * TICKS_PER_SECOND);

/** A drag as the touches a finger makes: down, a move every `MOVE_EVERY` ticks along a straight slide, then up. */
export function dragInputs(d: LessonDrag): LessonInput[] {
  const out: LessonInput[] = [[d.down, { type: 'down', id: LESSON_FINGER, x: d.x0 }]];
  for (let t = d.down + MOVE_EVERY; t < d.to; t += MOVE_EVERY) out.push([t, { type: 'move', id: LESSON_FINGER, x: d.x0 + ((d.x1 - d.x0) * (t - d.down)) / (d.to - d.down) }]);
  out.push([d.to, { type: 'move', id: LESSON_FINGER, x: d.x1 }], [d.up, { type: 'up', id: LESSON_FINGER }]);
  return out;
}

/** Every input of a lesson, in tick order. */
export const lessonInputs = (script: OrderLessonScript): LessonInput[] => script.drags.flatMap(dragInputs).sort((a, b) => a[0] - b[0]);

/**
 * World 1's lesson, on W1-1 with its first served seed. The card asks for 2 starfruit: the first falls at the left
 * (x −0.117) from 1.5 s, the second at the right (x 0.108) from 3.1 s (World 1's drops land 0.10 to 0.12 H out, either
 * side: order/plan.ts, `w1LandingX`).
 */
export const WORLD_1_LESSON: OrderLessonScript = {
  name: 'world-1', level: 'w1-1', seed: 782238181,
  drags: [
    // The finger goes down under the tray once the first fruit has come into view, and slides it left under the fruit.
    { down: ticksOf(1.9), x0: 0, to: ticksOf(2.7), x1: -0.117, up: ticksOf(4.75) },
    // Then it slides the tray right, under the second fruit; that catch finishes the order. It is still down at the still.
    { down: ticksOf(4.95), x0: -0.117, to: ticksOf(5.6), x1: 0.108, up: ticksOf(6.6) },
  ],
  clips: [[0, ticksOf(7.4)]],
  still: ticksOf(6.4),
};

/**
 * Free Play's lesson, with seed 1. The first card asks for 3 bananas (x 0.044, −0.102 and −0.113, from 1.5 s); the
 * first unneeded fruit, a banana after the card has moved on to papaya, drops at 23.7 s near the middle (x −0.015).
 */
export const FREE_PLAY_LESSON: OrderLessonScript = {
  name: 'free-play', level: 'endless', seed: 1,
  drags: [
    { down: ticksOf(1.9), x0: 0, to: ticksOf(2.5), x1: 0.044, up: ticksOf(4.7) },
    { down: ticksOf(4.85), x0: 0.044, to: ticksOf(5.5), x1: -0.102, up: ticksOf(6.15) },
    { down: ticksOf(6.3), x0: -0.102, to: ticksOf(6.6), x1: -0.113, up: ticksOf(7.75) },
    // Skipped ahead: the tray goes under the fruit the card doesn't want, and it bounces off.
    { down: ticksOf(24.1), x0: -0.113, to: ticksOf(24.7), x1: -0.015, up: ticksOf(26.0) },
  ],
  clips: [[0, ticksOf(8.6)], [ticksOf(23.8), ticksOf(26.6)]],
  still: ticksOf(25.9),
};

/**
 * World 2's lesson, on W2-1 with its first served seed. The card asks for 2 breadfruit and 1 mango: a mango at x −0.062
 * from 1.5 s, then breadfruit at x 0.064 and 0.055 from 3.0 s and 4.5 s. The round's first unneeded fruit drops at 12.0 s
 * at x −0.051 and lands at about 14.3 s.
 */
export const WORLD_2_LESSON: OrderLessonScript = {
  name: 'world-2', level: 'w2-1', seed: 3160794068,
  drags: [
    { down: ticksOf(1.9), x0: 0, to: ticksOf(2.5), x1: -0.062, up: ticksOf(4.7) },
    { down: ticksOf(4.85), x0: -0.062, to: ticksOf(5.5), x1: 0.064, up: ticksOf(6.3) },
    { down: ticksOf(6.45), x0: 0.064, to: ticksOf(6.8), x1: 0.055, up: ticksOf(7.75) },
    // Skipped ahead: the tray goes under the fruit the card doesn't want, and it bounces off.
    { down: ticksOf(13.2), x0: 0.055, to: ticksOf(13.8), x1: -0.051, up: ticksOf(15.0) },
  ],
  clips: [[0, ticksOf(8.2)], [ticksOf(12.9), ticksOf(15.4)]],
  still: ticksOf(14.9),
};

/**
 * A level's lesson: Free Play's for Free Play, World 1's for World 1 (and with no level, as on the level map), and World
 * 2's, with its unneeded fruit bouncing, for World 2 on (spec L217).
 */
export const lessonFor = (level: { world: string } | 'endless' | undefined): OrderLessonScript => (level === 'endless' ? FREE_PLAY_LESSON : !level || level.world === 'w1' ? WORLD_1_LESSON : WORLD_2_LESSON);

/** The lesson's whole length in ticks: what it shows of each clip. */
export const lessonLength = (script: OrderLessonScript) => script.clips.reduce((sum, [from, to]) => sum + to - from, 0);

/**
 * A lesson's real round, stepped one rules tick at a time with each scripted input made on its own tick. It only ever
 * moves forward; a lesson that starts again makes a new round.
 */
export class OrderLessonRound {
  readonly script: OrderLessonScript;
  private readonly inputs: LessonInput[];
  private next = 0;
  state: OrderState;
  /** How many drags have started so far. */
  drags = 0;
  constructor(script: OrderLessonScript) {
    this.script = script;
    this.inputs = lessonInputs(script);
    this.state = createOrder(script.level === 'endless' ? 'endless' : { id: script.level }, script.seed, false);
  }
  get tick() { return this.state.tick; }
  /** Runs the round on to `tick` (or until it ends), making each input on its tick before that tick is stepped. */
  seek(tick: number) {
    while (this.state.tick < tick && this.state.phase === 'play') {
      while (this.next < this.inputs.length && this.inputs[this.next][0] <= this.state.tick) {
        const input = this.inputs[this.next++][1];
        if (input.type === 'down') this.drags++;
        this.state = orderReduce(this.state, input);
      }
      this.state = orderStep(this.state, { type: 'tick' }, DT);
    }
  }
  /** Where the finger is (H from the envelope's middle), or null while it is lifted. */
  get finger(): number | null { return this.state.tray.finger?.x ?? null; }
}

/** Which clip a lesson tick (counted along what the lesson shows) falls in, and the round tick it shows there. */
export function lessonAt(script: OrderLessonScript, shown: number): { clip: number; tick: number } {
  let left = Math.max(0, shown);
  for (let i = 0; i < script.clips.length; i++) {
    const [from, to] = script.clips[i];
    if (left < to - from || i === script.clips.length - 1) return { clip: i, tick: Math.min(to, from + left) };
    left -= to - from;
  }
  return { clip: 0, tick: 0 };
}
