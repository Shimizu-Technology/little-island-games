/**
 * The "Show me" lessons as rounds of the real game (spec: Real-engine "Show me" lesson). Each is a real level,
 * played with one of the seeds the planning bot proved for it, driven by the game's own pure rules and a scripted
 * list of touches, each made on an exact rules tick (1/300 s), as a child's finger would make it. Nothing is
 * hand-animated: the grove draws whatever the rules do with these touches. tests/patrol-lesson.test.ts proves what
 * each lesson shows. The lessons make no sounds of their own.
 *
 * The arcade lesson plays W1-1: a thumb touches the sand just below the child's Islander, slides them along the
 * beach and holds, so coconut nets keep tossing, and a net catches a beetle low on its curving swoop in, before
 * the wave has settled. The Number Grove lesson plays learn-1: once the first fact's beetles have settled, a tap
 * lands right on the beetle wearing the answer, the Islander glides under it, tosses, and the beetle is netted.
 */
import { createPatrol, patrolReduce, patrolStep, type PatrolInput, type PatrolState } from '../patrol/engine';
import { patrolLevel, type PatrolLevel } from '../patrol/levels';
import {
  createGrove,
  groveLevel,
  groveReduce,
  groveStep,
  HOVER_Y,
  SLOT_X,
  type GroveInput,
  type GroveLevel,
  type GroveState,
  type Slot,
} from '../patrol/numberGrove';
import { MAX_STEP_SECONDS, MID_X, TICKS_PER_SECOND, ticksOf } from '../patrol/tuning';

/** One scripted input: the rules tick it is made on, and the input itself. */
export type LessonInput<I> = readonly [tick: number, input: I];

export type PatrolLessonScript = {
  /** A real arcade level, played with one of the seeds the bot proved for it. */
  readonly level: 'w1-1';
  readonly seed: number;
  readonly inputs: readonly LessonInput<PatrolInput>[];
  /** The lesson has played out on this tick, and then starts again. */
  readonly end: number;
  /** With Reduce Motion the lesson is one still, of this tick. */
  readonly still: number;
};

export type GroveLessonScript = {
  /** A real Number Grove level, played with one of the seeds the bot proved for it. */
  readonly level: 'learn-1';
  readonly seed: number;
  /** Each direct tap: the tick it lands on, and the beetle it lands on. */
  readonly taps: readonly LessonInput<Slot>[];
  readonly end: number;
  readonly still: number;
};

/** The finger the lesson's thumb is. */
export const LESSON_FINGER = 1;
/** When the slide starts and ends (rules ticks), and where it ends on the beach; it starts under the Islander. */
export const SLIDE_FROM = ticksOf(0.1);
export const SLIDE_TO = ticksOf(0.5);
export const SLIDE_END_X = 270;
/** The sliding thumb reports a move every 5 ticks (60 a second), about the rate a phone reports a moving finger. */
export const SLIDE_EVERY = 5;

/** The sliding thumb's move on `tick`, along a straight line from the middle of the beach to the slide's end. */
function slideMove(tick: number): LessonInput<PatrolInput> {
  const x = MID_X + ((SLIDE_END_X - MID_X) * (tick - SLIDE_FROM)) / (SLIDE_TO - SLIDE_FROM);
  return [tick, { type: 'move', id: LESSON_FINGER, x }];
}

/**
 * W1-1, as the bot proved it. A tenth of a second in, as the first beetles start to swoop in from the canopy, the
 * thumb touches the sand under the Islander (in the middle of the beach) and slides them right for 0.4 s, holding
 * all the while, so a net tosses every 0.22 s. A net tossed on the way catches a beetle low on its swoop, about
 * 0.9 s in, while the wave is still entering. The thumb holds a moment more, then lifts, and the netted beetle
 * floats away wrapped in its net. The still is the moment just after that first net, with the thumb still down.
 */
export const PATROL_LESSON: PatrolLessonScript = {
  level: 'w1-1',
  seed: 821991052,
  inputs: [
    [SLIDE_FROM, { type: 'down', id: LESSON_FINGER, x: MID_X }],
    ...Array.from({ length: (SLIDE_TO - SLIDE_FROM) / SLIDE_EVERY }, (_, i) => slideMove(SLIDE_FROM + (i + 1) * SLIDE_EVERY)),
    [ticksOf(1.4), { type: 'up', id: LESSON_FINGER }],
  ],
  end: ticksOf(2.2),
  still: 300,
};

/**
 * learn-1, as the bot proved it. The first fact's beetles glide in and settle (0.5 s); at 1.0 s a tap lands right
 * on the beetle wearing the answer (the right-hand one for this seed, so the Islander glides across to it), the
 * Islander tosses, and the beetle is netted and floats away. The next fact's beetles then glide in. The still is
 * the netted beetle wrapped in its net.
 */
export const GROVE_LESSON: GroveLessonScript = {
  level: 'learn-1',
  seed: 813734042,
  taps: [[ticksOf(1.0), 2]],
  end: ticksOf(3.0),
  still: ticksOf(1.8),
};

/** How long the thumb shows on a beetle after a direct tap (s). */
export const TAP_SHOW = 0.45;

/**
 * One lesson round: real rules state, moved in whole ticks, with each scripted input made on its own tick before
 * time moves on. Seeking jumps straight to a later tick (never back), for the Reduce Motion still.
 */
class Round<S extends { tick: number }, I> {
  private next = 0;
  /** Ticks received but not yet taken, always under one. */
  private carry = 0;
  constructor(
    public state: S,
    private readonly inputs: readonly LessonInput<I>[],
    readonly end: number,
    private readonly step: (s: S, dt: number) => S,
    private readonly reduce: (s: S, input: I) => S,
  ) {
    this.apply();
  }
  get tick() {
    return this.state.tick;
  }
  /** The lesson has played out. */
  get done() {
    return this.state.tick >= this.end;
  }
  /** `dt` seconds of the lesson. */
  advance(dt: number) {
    if (!(dt > 0) || this.done) return;
    this.carry += dt * TICKS_PER_SECOND;
    const whole = Math.floor(this.carry + 1e-9);
    this.carry = Math.max(0, this.carry - whole);
    this.run(Math.min(whole, this.end - this.state.tick));
  }
  /** Straight to `tick` (never back). The target is a whole tick, so the rules are only ever given whole ticks. */
  seek(tick: number) {
    const target = Math.floor(Math.min(tick, this.end));
    this.run(Math.max(0, target - this.state.tick));
  }
  private run(ticks: number) {
    const inputs = this.inputs;
    while (ticks > 0) {
      const due = this.next < inputs.length ? inputs[this.next][0] - this.state.tick : Infinity,
        // At least one tick, so a script out of order can never stall the lesson.
        take = Math.max(1, Math.min(ticks, due, MAX_STEP_SECONDS * TICKS_PER_SECOND)),
        before = this.state.tick;
      this.state = this.step(this.state, take / TICKS_PER_SECOND);
      // A round that no longer runs takes no more time; the lessons never get there, but they must not spin.
      if (this.state.tick === before) break;
      ticks -= this.state.tick - before;
      this.apply();
    }
  }
  /** Make every input due on this tick. */
  private apply() {
    const inputs = this.inputs;
    while (this.next < inputs.length && inputs[this.next][0] <= this.state.tick) {
      this.state = this.reduce(this.state, inputs[this.next][1]);
      this.next++;
    }
  }
}

const TICK = { type: 'tick' } as const;

/** The arcade lesson's round: W1-1 on the real Palm Patrol rules. */
export class PatrolLessonRound extends Round<PatrolState, PatrolInput> {
  readonly level: PatrolLevel;
  constructor(readonly lesson: PatrolLessonScript = PATROL_LESSON) {
    const level = patrolLevel(lesson.level);
    if (!level) throw new Error(`${lesson.level} is not a Palm Patrol level`);
    super(createPatrol(level, lesson.seed), lesson.inputs, lesson.end, (s, dt) => patrolStep(s, TICK, dt), patrolReduce);
    this.level = level;
  }
  /** Where the thumb is on the beach (logical x), or null while it is lifted. */
  get thumb(): number | null {
    return this.state.finger ? this.state.finger.x : null;
  }
}

/** The Number Grove lesson's round: learn-1 on the real Number Grove rules. */
export class GroveLessonRound extends Round<GroveState, GroveInput> {
  readonly level: GroveLevel;
  constructor(readonly lesson: GroveLessonScript = GROVE_LESSON) {
    const level = groveLevel(lesson.level);
    if (!level) throw new Error(`${lesson.level} is not a Number Grove level`);
    super(createGrove(level, lesson.seed), lesson.taps.map(([tick, slot]) => [tick, { type: 'pick', slot }] as const), lesson.end, (s, dt) => groveStep(s, TICK, dt), groveReduce);
    this.level = level;
  }
  /**
   * The thumb on a beetle just tapped: where (logical, at the beetle's middle) and how far through its short showing
   * (0..1), or null when no tap is showing.
   */
  get thumb(): { x: number; y: number; t: number } | null {
    for (const [tick, slot] of this.lesson.taps) {
      const since = (this.state.tick - tick) / TICKS_PER_SECOND;
      if (since >= 0 && since < TAP_SHOW) return { x: SLOT_X[slot], y: HOVER_Y, t: since / TAP_SHOW };
    }
    return null;
  }
}
