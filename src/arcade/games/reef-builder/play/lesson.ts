/**
 * Reef Builder 3D's "Show me" lesson (RB1.17, issue #591; spec *Everything around the game*, "Show me" lesson): a
 * round of the real game on a fixed lesson reef. Pure: ShowMe.tsx draws it.
 *
 * The lesson reef is a real World 1 round (the W1-1 rules and opening tray) with two more coral already on the bottom
 * row, so five of its eight spaces are coral, a fish waits in the opening coral, and three spaces are open. The board's
 * own run (run.ts) plays it: a scripted finger goes through the board's own touch path (`reef3DTouch`), each touch on
 * an exact millisecond of the round's own play time, as a child's finger would make it. Nothing is hand-animated: the
 * lagoon draws whatever the rules and the gesture do with these touches.
 *
 * 1. A hand comes to the tray's Trio (`REEF_LESSON_POINTER_LEAD_MS` before it presses, so a child sees which coral it
 *    picks), comes down on it and lifts it (the gesture lifts on touch-down), with the Islander and Pip behind the
 *    reef. The emptied slot keeps a soft outline of the coral while it is lifted, and a quiet line joins the fingertip
 *    to the coral it carries (`ReefLessonRound.cue`): neither touches the round, and the line stops short of the
 *    landing light.
 * 2. The hand carries it onto open reef: the landing light shows where it would land.
 * 3. The hand moves it over the bottom row's gap: the landing light fills the gap and the whole row glows.
 * 4. The hand lets go: the coral drops in, the row clears, and the fish swims free.
 *
 * Which lesson a level gets is `reefLessonFor(mode, world)`. Worlds 4–6 replace one extra coral beside the gap with
 * a permanent rock. The other worlds and Free Play have the original reef. Make Ten's lesson (a 6
 * going beside the 4) is RB1.21's, which adds a "make-ten" script in the same shape. Until then a Make Ten level keeps
 * the screen's own lesson.
 *
 * Reduce Motion and a screen reader play the lesson as four still poses with fades between (`reefLessonStills`); a
 * screen reader also hears each step, each at least `REEF_LESSON_READER_LEAD_MS` after the last. The lesson makes no
 * sounds of its own, so its words never talk over one.
 */
import type { LevelId, WorldId } from "../../../types";
import type { ReefSceneFrame } from "../three/frame";
import { reef3DBoardFrame, reef3DGoalText, reef3DNumber, type Reef3DBoardFrame } from "./band";
import { createReef3DFx, reef3DCelebration, reef3DFxOn, reef3DFxPrune, type Reef3DFx } from "./celebrate";
import { CORALS } from "./corals";
import { createReef3D, previewReef3DPlacement, resumeReef3DRuntime } from "./engine3d";
import { reef3DGrabOffsetX, reef3DTrayCoralRect, type Reef3DTouchEvent } from "./gesture";
import type { Reef3DLayoutMode, Reef3DRect } from "./layout";
import { reef3DLevel } from "./levels3d";
import { REEF_LESSON_MODES } from "./lessonModes";
import { createReef3DBoardRun, reef3DLandingOf, reef3DSceneFrame, reef3DStep, reef3DTouch, type Reef3DBoardRun } from "./run";
import { validReef3DState, type Reef3DState } from "./state";

/** A board space: row 0 is the far rim, row 7 the row nearest the tray. */
export type ReefLessonSpot = { readonly row: number; readonly col: number };

/** What the lesson shows at a moment, read from the round's own state (`reefLessonBeat`). */
export type ReefLessonBeat = "ready" | "lift" | "light" | "glow" | "clear";

export type ReefLessonScript = {
  /** The real level whose rules and opening tray the lesson reef plays. */
  readonly level: LevelId;
  /** Coral spaces (8 · row + col) the lesson reef has besides the level's own opening coral. */
  readonly extra: readonly number[];
  /** A permanent rock beside the gap of the rocky worlds' lesson. */
  readonly rock?: number;
  /** The tray slot the hand lifts. */
  readonly slot: number;
  /** Where the coral's top-left is carried first: open reef, where the landing light shows and nothing clears. */
  readonly aside: ReefLessonSpot;
  /** Where it drops: over the gap, where the row glows. */
  readonly target: ReefLessonSpot;
  /** The round's play time (ms) of each step. */
  readonly times: {
    /** The finger comes down on the tray coral, lifting it. */
    readonly down: number;
    /** The coral arrives over open reef, the landing light showing. */
    readonly light: number;
    /** It arrives over the gap, the row glowing. */
    readonly glow: number;
    /** The finger lifts: the drop. */
    readonly drop: number;
    /** The lesson has played out, and starts again after a rest. */
    readonly end: number;
  };
};

/**
 * The worlds' and Free Play's lesson: W1-1's rules and opening tray (Trio across, Block 2×2, Nook └). Its opening
 * coral fills the bottom row's first three spaces, with a fish in the middle one; the lesson reef adds two more, so
 * the Trio fills the last three.
 */
export const REEF_WORLD_LESSON = {
  level: "w1-1",
  extra: [59, 60],
  slot: 0,
  aside: { row: 3, col: 1 },
  target: { row: 7, col: 5 },
  times: { down: 700, light: 1900, glow: 3200, drop: 4300, end: 6300 },
} as const satisfies ReefLessonScript;

const ROCKY_WORLD_LESSON = { ...REEF_WORLD_LESSON, extra: [59], rock: 60 } as const satisfies ReefLessonScript;

/** The script for each kind of level that has a lesson (lessonModes.ts's `REEF_LESSON_MODES`); RB1.21 adds "make-ten". */
const REEF_LESSONS = { world: REEF_WORLD_LESSON, free: REEF_WORLD_LESSON } as Readonly<Partial<Record<Reef3DLayoutMode, ReefLessonScript>>>;
/** The lesson a level gets, or null while it keeps the screen's own lesson. */
export function reefLessonFor(mode: Reef3DLayoutMode, world?: WorldId): ReefLessonScript | null {
  if (!REEF_LESSON_MODES.has(mode)) return null;
  if (mode === "world" && (world === "w4" || world === "w5" || world === "w6")) return ROCKY_WORLD_LESSON;
  return REEF_LESSONS[mode] ?? null;
}

/** The fixed lesson reef: the level's own opening round with the script's extra coral. Throws if the rules would refuse it. */
export function reefLessonReef(lesson: ReefLessonScript): Reef3DState {
  const level = reef3DLevel(lesson.level);
  if (!level) throw new Error(`Unknown Reef lesson level: ${lesson.level}`);
  const opening = createReef3D(lesson.rock === undefined ? level : { ...level, rocks: [lesson.rock] }, 0, false);
  const board = opening.board.slice();
  for (const space of lesson.extra) board[space] = 1;
  const appearance = board.map((value, i) => (value > 0 && value < 9 ? (i + value) % 4 : opening.appearance[i]!));
  const state: Reef3DState = { ...opening, board, appearance };
  if (!validReef3DState(state)) throw new Error("The Reef lesson reef is not a valid round.");
  return state;
}

/** How often the finger reports a move while it slides (ms), as a touch surface does. */
export const REEF_LESSON_MOVE_MS = 20;
/** The hand rests on the lifted coral this long before it slides. */
export const REEF_LESSON_HOLD_MS = 400;
/** The hand comes to the tray coral this long before it presses it (ms), fading in over the first `…_FADE_MS`. */
export const REEF_LESSON_POINTER_LEAD_MS = 300;
export const REEF_LESSON_POINTER_FADE_MS = 150;
/** The fingertip-to-coral line keeps this far (pt) from the fingertip, the coral and the landing light, and is drawn only when at least `…_MIN` long. */
export const REEF_LESSON_LINK_GAP = 4;
export const REEF_LESSON_LINK_MIN = 8;

/** The lesson's hand as the picture draws it. */
export type ReefLessonPointer = { readonly x: number; readonly y: number; readonly opacity: number };
/** The picture's cues while the coral is carried (`ReefLessonRound.cue`), in screen points. */
export type ReefLessonCue = {
  /** The coral's outline in the tray slot it came from, while it is just lifted. */
  readonly from: Reef3DRect | null;
  /** The line from the fingertip up to the carried coral: its x, and where it starts and stops. */
  readonly link: { readonly x: number; readonly top: number; readonly bottom: number } | null;
};

/** The framing the lesson plays in, for an arena of `width × height` points (no safe insets: the sheet holds it). */
export function reefLessonFrame(width: number, height: number, mode: Reef3DLayoutMode): Reef3DBoardFrame {
  return reef3DBoardFrame({ width, height, textScale: 1, mode, helper: false, streak: 0, goalText: reef3DGoalText(0, 1), scoreText: reef3DNumber(0) });
}

/**
 * While it waits aside, the coral is held this far (in spaces) up and right of the spot it would land on, so its landing
 * light shows beside it rather than hidden under it. The board rounds it to the same spot.
 */
export const REEF_LESSON_ASIDE_NUDGE = { row: -0.35, col: 0.3 } as const;

/** Where the finger comes down on the lesson's tray coral, and where it is when the coral's top-left is over `spot`. */
export function reefLessonFinger(frame: Reef3DBoardFrame, state: Reef3DState, lesson: ReefLessonScript) {
  const L = frame.layout, piece = state.pieces[lesson.slot]!, coral = CORALS[piece.shape]!;
  const s = L.tray.slots[lesson.slot]!, down = { x: s.x + s.width / 2, y: s.y + s.height / 2 };
  const grab = reef3DGrabOffsetX(L, lesson.slot, coral, down.x);
  const over = (spot: ReefLessonSpot, nudge = { row: 0, col: 0 }) => ({ x: L.board.x + (spot.col + nudge.col) * L.space + grab, y: L.board.y + (spot.row + nudge.row + coral.rows) * L.space + L.lift });
  return { down, aside: over(lesson.aside, REEF_LESSON_ASIDE_NUDGE), target: over(lesson.target) };
}

const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t));

/** Every touch of the lesson, on its play-time millisecond, in the board's screen points. */
export function reefLessonTouches(frame: Reef3DBoardFrame, state: Reef3DState, lesson: ReefLessonScript): (readonly [number, Reef3DTouchEvent])[] {
  const { down, aside, target } = reefLessonFinger(frame, state, lesson), t = lesson.times;
  const touches: (readonly [number, Reef3DTouchEvent])[] = [[t.down, { kind: "down", fingerId: 1, x: down.x, y: down.y }]];
  const slide = (from: { x: number; y: number }, to: { x: number; y: number }, start: number, end: number) => {
    for (let ms = start + REEF_LESSON_MOVE_MS; ms < end; ms += REEF_LESSON_MOVE_MS) {
      const k = ease((ms - start) / (end - start));
      touches.push([ms, { kind: "move", fingerId: 1, x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k }]);
    }
    touches.push([end, { kind: "move", fingerId: 1, x: to.x, y: to.y }]);
  };
  slide(down, aside, t.down + REEF_LESSON_HOLD_MS, t.light);
  slide(aside, target, t.light + REEF_LESSON_HOLD_MS * 2, t.glow);
  touches.push([t.drop, { kind: "up", fingerId: 1, x: target.x, y: target.y }]);
  return touches;
}

/** What the lesson shows now, from the round itself: the drag, its landing light, the glow over a line, and the clear. */
export function reefLessonBeat(run: Reef3DBoardRun): ReefLessonBeat {
  const round = run.runtime.round;
  if (round.lines > 0) return "clear";
  if (!run.gesture.drag) return "ready";
  const landing = reef3DLandingOf(run);
  if (!landing) return "lift";
  const piece = round.pieces[landing.slot];
  const placed = piece ? previewReef3DPlacement(round, piece, landing.row, landing.col, false) : null;
  return placed && placed.clear.count > 0 ? "glow" : "light";
}

/**
 * One showing of a lesson: the board's run on the lesson reef, its celebrations, and the scripted finger. `advance`
 * plays it on by frame time; `seek` goes straight to a moment (Reduce Motion's stills).
 */
export class ReefLessonRound {
  run: Reef3DBoardRun;
  fx: Reef3DFx = createReef3DFx();
  /** Where the finger is (screen points), or null while it is up. */
  finger: { x: number; y: number } | null = null;
  private ms = 0;
  private next = 0;
  private readonly touches: (readonly [number, Reef3DTouchEvent])[];
  /** Where the finger comes down on the tray coral (screen points). */
  private readonly press: { readonly x: number; readonly y: number };

  constructor(readonly lesson: ReefLessonScript, readonly frame: Reef3DBoardFrame) {
    const state = reefLessonReef(lesson);
    this.run = createReef3DBoardRun(resumeReef3DRuntime(state));
    this.touches = reefLessonTouches(frame, state, lesson);
    this.press = reefLessonFinger(frame, state, lesson).down;
  }

  /** The round's play time (ms). */
  get time(): number { return this.ms; }

  /**
   * Where the lesson's hand is drawn (screen points), and how solid: on the finger while it is down, and on the tray
   * coral for `REEF_LESSON_POINTER_LEAD_MS` before it presses, fading in. Only the picture's: the round's touches are
   * the script's, unchanged.
   */
  get pointer(): ReefLessonPointer | null {
    if (this.finger) return { ...this.finger, opacity: 1 };
    const down = this.lesson.times.down, from = down - REEF_LESSON_POINTER_LEAD_MS;
    if (this.ms < from || this.ms >= down) return null;
    return { x: this.press.x, y: this.press.y, opacity: Math.min(1, (this.ms - from) / REEF_LESSON_POINTER_FADE_MS) };
  }

  /**
   * The picture's two cues while the coral is carried (screen points): the outline of the coral in the slot it came
   * from, while it is just lifted, and the line from the fingertip up to the coral it carries, which stops short of
   * the landing light so the light is never crossed. Neither is the round's.
   */
  get cue(): ReefLessonCue {
    const drag = this.run.gesture.drag, L = this.frame.layout;
    if (!drag || !this.finger) return { from: null, link: null };
    const piece = this.run.runtime.round.pieces[drag.slot], coral = piece ? CORALS[piece.shape] : undefined;
    const from = this.beat === "lift" && coral ? reef3DTrayCoralRect(L, drag.slot, coral) : null;
    let top = drag.pose.rect.y + drag.pose.rect.height + REEF_LESSON_LINK_GAP;
    const landing = reef3DLandingOf(this.run), x = this.finger.x;
    for (const cell of landing?.cells ?? []) {
      const left = L.board.x + cell.col * L.space;
      if (x > left - REEF_LESSON_LINK_GAP && x < left + L.space + REEF_LESSON_LINK_GAP) top = Math.max(top, L.board.y + (cell.row + 1) * L.space + REEF_LESSON_LINK_GAP);
    }
    const bottom = this.finger.y - REEF_LESSON_LINK_GAP;
    return { from, link: bottom - top >= REEF_LESSON_LINK_MIN ? { x, top, bottom } : null };
  }
  get done(): boolean { return this.ms >= this.lesson.times.end; }
  get beat(): ReefLessonBeat { return reefLessonBeat(this.run); }

  private step(ms: number) {
    if (ms <= 0) return;
    const before = this.run.runtime;
    const out = reef3DStep(this.run, this.frame.layout, ms);
    this.run = out.run;
    this.fx = reef3DFxPrune(reef3DFxOn(this.fx, before, out.events, { streaks: true }), this.run.runtime.timeline.playTimeMs);
    this.ms += ms;
  }

  private touch(event: Reef3DTouchEvent) {
    const before = this.run.runtime;
    const out = reef3DTouch(this.run, this.frame.layout, event);
    this.run = out.run;
    this.fx = reef3DFxOn(this.fx, before, out.events, { streaks: true });
    this.finger = event.kind === "down" || event.kind === "move" ? { x: event.x, y: event.y } : null;
  }

  /** Plays the lesson on by `ms`, touching on the exact millisecond of each scripted touch. */
  advance(ms: number) {
    const to = Math.min(this.lesson.times.end, this.ms + Math.max(0, Number.isFinite(ms) ? ms : 0));
    while (this.next < this.touches.length && this.touches[this.next]![0] <= to) {
      const [at, event] = this.touches[this.next++]!;
      this.step(at - this.ms);
      this.touch(event);
    }
    this.step(to - this.ms);
  }

  /** Plays straight on to play time `ms` (never back). */
  seek(ms: number) { this.advance(ms - this.ms); }

  /** What the lagoon draws now. Under Reduce Motion the clock is held, so nothing drifts. */
  scene(clock: number, reduced: boolean, outfit?: ReefSceneFrame["outfit"]): ReefSceneFrame {
    const celebration = reef3DCelebration(this.fx, this.run.runtime, reduced, { bandRight: this.frame.layout.orientation === "sideways" });
    return reef3DSceneFrame(this.run, this.frame, { clock: reduced ? 0 : clock, reducedMotion: reduced, celebration, ...(outfit ? { outfit } : {}) });
  }
}

/** The lesson's steps as a screen reader hears them, one for each still. */
export const REEF_LESSON_LINES = {
  lift: "A hand lifts a coral from the tray.",
  light: "A light on the reef shows where it will land.",
  glow: "Over the gap, the whole row glows.",
  clear: "The coral drops in. The row clears, and a fish swims free.",
} as const satisfies Readonly<Record<Exclude<ReefLessonBeat, "ready">, string>>;
/** The whole lesson in one line, the picture's label. */
export const REEF_LESSON_LABEL = "Your Islander and Pip behind the reef. A hand lifts a coral from the tray, a light shows where it will land, the row glows, and the drop clears it so a fish swims free.";
const ROCK_STAYS = "The rock stays put.";
export const reefLessonLabel = (lesson: ReefLessonScript) => lesson.rock === undefined ? REEF_LESSON_LABEL : `${REEF_LESSON_LABEL} ${ROCK_STAYS}`;

/** The finished lesson rests this long before it fades and starts again (ms). */
export const REEF_LESSON_REST_MS = 1200;

/**
 * How covered the moving lesson is as it loops, from 0 (clear) to 1 (paper): clear while it plays and rests, then over
 * `REEF_LESSON_FADE_MS` it fades to paper, the next showing starts under the full cover, and over the same time it
 * fades back in. The first showing starts clear. Read from the showing's own frame time (seconds played, and rested
 * after it is done), so the fade and the picture keep one clock: the cover can never jump ahead of the picture.
 */
export function reefLessonVeil(showing: { readonly first: boolean; readonly clock: number; readonly rest: number }): number {
  const fade = REEF_LESSON_FADE_MS / 1000, rest = REEF_LESSON_REST_MS / 1000;
  const out = Math.min(1, Math.max(0, (showing.rest - rest) / fade));
  const back = showing.first ? 0 : Math.min(1, Math.max(0, 1 - showing.clock / fade));
  return Math.max(out, back);
}

/** A screen reader's line is followed by nothing else for at least this long (ms): the #665 lead time. */
export const REEF_LESSON_READER_LEAD_MS = 1800;
/** Each still shows this long under Reduce Motion (ms), and the fade between two takes this long. */
export const REEF_LESSON_STILL_MS = 2200;
export const REEF_LESSON_FADE_MS = 300;
/** With a screen reader, each still holds this long, longer than the lead, so a line is never cut short. */
export const REEF_LESSON_READER_STILL_MS = 2600;
/** A still's step that comes within this much of its planned time (ms: a frame or two of drawing) keeps to the plan. */
export const REEF_LESSON_FRAME_SLACK_MS = 100;

export type ReefLessonStill = {
  readonly beat: Exclude<ReefLessonBeat, "ready">;
  /** The play time the still shows. */
  readonly at: number;
};

/**
 * The four still poses, each a moment of the real round: the coral just lifted (before it moves), the landing light
 * over open reef, the row glowing over the gap, and the clear with the fish fading where it was.
 */
export function reefLessonStills(lesson: ReefLessonScript): readonly ReefLessonStill[] {
  const t = lesson.times;
  return [
    { beat: "lift", at: t.down + REEF_LESSON_HOLD_MS / 2 },
    { beat: "light", at: t.light + REEF_LESSON_HOLD_MS },
    { beat: "glow", at: t.glow + REEF_LESSON_HOLD_MS },
    { beat: "clear", at: t.drop + 200 },
  ];
}

/**
 * When each still starts (ms after the lesson opens) and the line it says. A screen reader waits one lead before the
 * first line, so the sheet's own title is read first, and the stills play once; under Reduce Motion alone they loop.
 */
export function reefLessonSchedule(lesson: ReefLessonScript, reader: boolean): readonly (ReefLessonStill & { readonly start: number; readonly line: string | null })[] {
  const hold = reader ? REEF_LESSON_READER_STILL_MS : REEF_LESSON_STILL_MS;
  const first = reader ? REEF_LESSON_READER_LEAD_MS : 0;
  return reefLessonStills(lesson).map((still, i) => {
    const line = REEF_LESSON_LINES[still.beat];
    const rockStays = still.beat === "clear" && lesson.rock !== undefined;
    const spoken = rockStays ? `${line} ${ROCK_STAYS}` : line;
    return { ...still, start: first + i * (hold + REEF_LESSON_FADE_MS), line: reader ? spoken : null };
  });
}
