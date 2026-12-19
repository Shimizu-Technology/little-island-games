/**
 * The "Show me" lessons as rounds of the real 3D game (spec: "Real-engine Show me lesson"). Each one is a real
 * level, played with one of the seeds the planning bot proved for it (cargo/proved.ts), by the board's own round
 * (controller.ts) on the game's pure rules. A scripted list of touches goes through the round's own touch binding
 * (cargo/touch.ts), each on an exact millisecond of the rules' time, as a child's finger would make it. Nothing is
 * hand-animated: the harbor draws whatever the rules do with these touches. tests/cargo-lesson.test.ts proves what
 * each lesson shows. The lessons make no sounds of their own.
 *
 * The arcade lesson plays W2-1, whose opening row of stuck crates leaves a gap four crates wide. A thumb slides a
 * Bamboo Plank over the gap and flicks it down into three of the four spaces. Then a tap turns the Corner Basket so
 * its corner points down, a slide takes it over the last space with the lantern landing light glowing in that
 * space, and a flick drops it in. The bottom row is full, so it flashes gold and a canoe sails away.
 *
 * The Number Voyage lesson plays learn-3, whose rows must make 12, with an opening row of five crates worth 1 and a
 * gap of four. A tap stands a Twin Crate of 1s up on its end, a slide takes it into the gap's first space, and the
 * live row total under the hold reads 6, with 3 spaces left; a flick drops it there. Then a Bamboo Plank of 2s comes,
 * and the total reads 6 so far while it hangs over the wrong spot. One slide to the right puts it over the last
 * three spaces, and the total turns gold: 12, a match, 2 canoes. A flick drops it in, and two canoes sail away.
 */
import { bundleCells, type CargoState } from '../cargo/engine';
import { cargoTarget } from '../cargo/pace';
import { MAX_STEP_SECONDS, TICKS_PER_SECOND } from '../cargo/tuning';
import type { Cargo3DLevel } from './choose';
import { CargoRun } from './controller';

/** One touch event of the script, as the round's touch surface would report it. */
export type LessonGesture =
  /** A finger comes down on the play area, under the bundle's middle. */
  | { readonly type: 'down' }
  /** The finger has slid this many whole columns from where it came down (negative is left). */
  | { readonly type: 'slide'; readonly columns: number }
  | { readonly type: 'tap' }
  | { readonly type: 'flick' }
  | { readonly type: 'lift' };

/** One scripted touch event: the rules millisecond it is made on, and the event. */
export type LessonStep = readonly [ms: number, gesture: LessonGesture];

export type CargoLessonScript = {
  /** A real level, played with one of the seeds the bot proved for it. */
  readonly level: 'w2-1' | 'learn-3';
  readonly seed: number;
  readonly steps: readonly LessonStep[];
  /** The lesson has played out on this millisecond, and then starts again. */
  readonly end: number;
  /** With Reduce Motion the lesson is one still, of this millisecond. */
  readonly still: number;
};

const ms = (seconds: number) => Math.round(seconds * TICKS_PER_SECOND);
/** A slide reports one more column every this many milliseconds, about the pace of a child's steady drag. */
export const SLIDE_COLUMN_MS = 110;
/** A tap's finger stays down this long, well inside the 300 ms a tap may take. */
export const TAP_MS = 180;
/** A flick's finger is down this long before it flicks, and lifts this long after. */
export const FLICK_DOWN_MS = 90;
export const FLICK_LIFT_MS = 60;

/** A drag: the finger comes down at `at`, slides `columns` one column at a time, and lifts a moment later. */
function drag(at: number, columns: number): LessonStep[] {
  const step = Math.sign(columns);
  return [
    [at, { type: 'down' }],
    ...Array.from({ length: Math.abs(columns) }, (_, i): LessonStep => [at + (i + 1) * SLIDE_COLUMN_MS, { type: 'slide', columns: (i + 1) * step }]),
    [at + (Math.abs(columns) + 1) * SLIDE_COLUMN_MS, { type: 'lift' }],
  ];
}
/** A tap: down, then the tap and the lift together, as the recognisers report a short touch. */
const tap = (at: number): LessonStep[] => [[at, { type: 'down' }], [at + TAP_MS, { type: 'tap' }], [at + TAP_MS, { type: 'lift' }]];
/** A flick: down, a quick downward flick, then the lift. */
const flick = (at: number): LessonStep[] => [[at, { type: 'down' }], [at + FLICK_DOWN_MS, { type: 'flick' }], [at + FLICK_DOWN_MS + FLICK_LIFT_MS, { type: 'lift' }]];

/**
 * W2-1, as the bot proved it. The gap in its opening row is columns 1 to 4. The Bamboo Plank comes in over
 * columns 3 to 5, a drag of one column takes it over 2 to 4, and a flick lands it there. The Corner Basket
 * comes next: a tap turns it so its single corner crate points down, a drag of two columns takes that crate
 * over column 1, the last open space, and a flick drops it in. The bottom row sails, and the lesson ends once
 * its canoe has sailed out past the hold. The still is the turned basket over the gap, the lantern light
 * glowing in the space it will fill, with the thumb still down after the slide.
 */
export const CARGO_LESSON: CargoLessonScript = {
  level: 'w2-1',
  seed: 1717389914,
  steps: [...drag(ms(0.4), -1), ...flick(ms(1.0)), ...tap(ms(1.6)), ...drag(ms(2.15), -2), ...flick(ms(2.9))],
  end: ms(4.8),
  still: ms(2.15) + 2 * SLIDE_COLUMN_MS + 20,
};

/**
 * learn-3, as the bot proved it. Bundles in Number Voyage wait for the child, so nothing falls on its own. The
 * gap in the opening row is columns 3 to 6. The Twin Crate of 1s comes first: a tap stands it on its end in
 * column 4, a drag of one column takes it to column 3, where the total of the bottom row reads 6 with 3 spaces
 * left, and a flick drops it in. The Bamboo Plank of 2s comes over columns 3 to 5, where it would sit on the
 * Twin Crate, and its row reads 6 so far. A drag of one column takes it over columns 4 to 6, the bottom row's
 * total turns gold, 12, a match for 2 canoes, and a flick drops it in. The still is that gold match, with the
 * thumb still down after the slide.
 */
export const VOYAGE_LESSON: CargoLessonScript = {
  level: 'learn-3',
  seed: 793756931,
  steps: [...tap(ms(0.5)), ...drag(ms(1.0), -1), ...flick(ms(1.7)), ...drag(ms(2.5), 1), ...flick(ms(3.3))],
  end: ms(5.5),
  still: ms(2.5) + SLIDE_COLUMN_MS + 20,
};

/**
 * The level a lesson plays, as the 3D board takes it, with its canoe target and its one proved seed. The round
 * reads only the level's id and target; the name, place and goals are never shown.
 */
function lessonLevel(lesson: CargoLessonScript): Cargo3DLevel {
  const learn = lesson.level === 'learn-3', target = cargoTarget(lesson.level);
  if (target === null) throw new Error(`${lesson.level} has no canoe target`);
  return { id: lesson.level, world: learn ? 'learn' : 'w2', index: learn ? 2 : 0, name: '', target, seeds: [lesson.seed], goals: ['', '', ''] };
}

/**
 * Where the lesson's thumb is: the column it is under (fractional), the whole columns it has slid since it came
 * down (negative is left), and how far a flick has carried it down (0..1).
 */
export type LessonThumb = { readonly col: number; readonly columns: number; readonly down: number };

/**
 * One lesson round: the board's own round on the real rules, moved in whole milliseconds, with each scripted
 * touch made on its own millisecond before time moves on. Seeking jumps straight to a later millisecond (never
 * back), for the Reduce Motion still.
 */
export class CargoLessonRound {
  readonly run: CargoRun;
  /** Milliseconds of the lesson played. */
  ms = 0;
  private next = 0;
  /** Seconds received but not yet played, always under one millisecond. */
  private carry = 0;
  private finger: { col: number; columns: number; flickAt: number | null } | null = null;
  constructor(readonly lesson: CargoLessonScript) {
    this.run = new CargoRun(lessonLevel(lesson), lesson.seed, false, null);
    this.run.configure({ active: true, helper: false });
    this.apply();
  }
  get state(): CargoState {
    return this.run.state;
  }
  /** The lesson has played out. */
  get done() {
    return this.ms >= this.lesson.end;
  }
  /** Where the thumb is, or null while it is lifted. */
  get thumb(): LessonThumb | null {
    const f = this.finger;
    if (!f) return null;
    const down = f.flickAt === null ? 0 : Math.min(1, (this.ms - f.flickAt) / FLICK_LIFT_MS);
    return { col: f.col + f.columns, columns: f.columns, down };
  }
  /** `dt` seconds of the lesson. */
  advance(dt: number) {
    if (!(dt > 0) || this.done) return;
    this.carry += dt * TICKS_PER_SECOND;
    const whole = Math.floor(this.carry + 1e-9);
    this.carry = Math.max(0, this.carry - whole);
    this.play(Math.min(whole, this.lesson.end - this.ms));
  }
  /** Straight to millisecond `at` (never back). */
  seek(at: number) {
    this.play(Math.max(0, Math.floor(Math.min(at, this.lesson.end)) - this.ms));
  }
  private play(total: number) {
    const steps = this.lesson.steps;
    while (total > 0) {
      const due = this.next < steps.length ? steps[this.next][0] - this.ms : Infinity,
        // At least one millisecond, so a script out of order can never stall the lesson.
        take = Math.max(1, Math.min(total, due, MAX_STEP_SECONDS * TICKS_PER_SECOND));
      this.run.step(take / TICKS_PER_SECOND);
      this.ms += take;
      total -= take;
      this.apply();
    }
  }
  /** Make every touch event due on this millisecond, through the round's own touch binding. */
  private apply() {
    const steps = this.lesson.steps;
    while (this.next < steps.length && steps[this.next][0] <= this.ms) {
      this.touch(steps[this.next][1]);
      this.next++;
    }
  }
  private touch(g: LessonGesture) {
    const run = this.run;
    switch (g.type) {
      case 'down': {
        run.touchBegin();
        this.finger = { col: middleColumn(run.state), columns: 0, flickAt: null };
        return;
      }
      case 'slide':
        run.slide(g.columns);
        if (this.finger) this.finger.columns = g.columns;
        return;
      case 'tap':
        run.tap();
        return;
      case 'flick':
        run.flick();
        if (this.finger) this.finger.flickAt = this.ms;
        return;
      case 'lift':
        run.lift();
        this.finger = null;
        return;
    }
  }
}

/** The middle of the active bundle's columns, as it is turned now: where the thumb comes down. */
export function middleColumn(s: Pick<CargoState, 'piece' | 'col'>): number {
  const cols = bundleCells(s.piece).map(([, c]) => c);
  return s.col + (Math.min(...cols) + Math.max(...cols)) / 2;
}
