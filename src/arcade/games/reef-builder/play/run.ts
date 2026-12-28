/**
 * Reef Builder 3D board run (RB1.12, issue #586): the round's runtime engine, the touch gesture and the "Show a fit"
 * hint held together, and what the lagoon draws from them each frame. Pure: the board (Board3D.tsx) keeps one of
 * these in a ref, feeds it touches and frame steps, and draws `reef3DSceneFrame` on the GL stage.
 *
 * - Touches go through RB1.07's `reduceReef3DGesture`; its engine inputs go to RB1.05's runtime unchanged, so the
 *   landing light, the forgiving drop and the drop itself all come from the same `resolveDropSpot`.
 * - Drag cancellation is owned here (spec "Drag cancels"): Pause, the background and a sheet (`reef3DCancel` with
 *   "pause", "background" or "sheet"), a turn or resize ("turn"), and a tide starting or the round leaving play
 *   (sent from `reef3DStep` when the runtime says so). Each sends the gesture's `external-cancel`, so the coral
 *   floats home with nothing placed and the next touch starts clean.
 * - The hint (lead notes on #586): `showReef3DFit` runs in `reef3DPlanHint`, which the board calls once a frame
 *   after drawing, for a tray it has not planned yet (a new deal, a drop, a tide or a Helper change). A tap on
 *   "Show a fit" (`reef3DShowFit`) only reads the stored plan: it never runs the planner.
 *
 * No clock and no randomness: elapsed time arrives only as `reef3DStep`'s frame milliseconds.
 */
import type { ReefCelebration, ReefSceneFrame, ReefTraySlot } from "../three/frame";
import type { Atmosphere } from "../../../../atmosphere/palette";
import type { Reef3DBoardFrame } from "./band";
import { BOARD_SIZE, CORALS } from "./corals";
import {
  isReef3DInputLocked,
  makeTenPastTenAt,
  previewMakeTenHover,
  previewReef3DPlacement,
  reduceReef3DRuntime,
  reef3DDisplay,
  REEF_3D_FLOAT_HOME_MS,
  type Reef3DEvent,
  type Reef3DRuntime,
  type Reef3DRuntimeInput,
  type MakeTenHoverPreview,
} from "./engine3d";
import {
  createReef3DGestureState,
  reduceReef3DGesture,
  reef3DResolveLanding,
  reef3DTrayCoralRect,
  type Reef3DCancelReason,
  type Reef3DGestureEngineInput,
  type Reef3DGestureOutcome,
  type Reef3DGestureState,
  type Reef3DGridCell,
  type Reef3DTouchEvent,
} from "./gesture";
import { showReef3DFit, type Reef3DFitHint } from "./hint";
import type { Reef3DLayout, Reef3DRect } from "./layout";
import type { Reef3DTrayPiece } from "./state";

/** A coral floating home: where it was drawn (screen points, full size) when it let go. */
export type Reef3DFloat = { readonly slot: number; readonly from: Reef3DRect };

export type Reef3DPlannedHint = {
  /** Which tray and reef the plan was made for (`reef3DHintKey`). */
  readonly key: string;
  readonly fit: Reef3DFitHint | null;
};

export type Reef3DBoardRun = {
  readonly runtime: Reef3DRuntime;
  readonly gesture: Reef3DGestureState;
  /** Frame time not yet stepped: the runtime takes whole milliseconds. */
  readonly carryMs: number;
  /** The "Show a fit" plan for the tray it was made for, or null before the first plan. */
  readonly hint: Reef3DPlannedHint | null;
  /** True from a tap on "Show a fit" until the next drop, tray or Helper change: the glow is up (or comes up the frame its plan lands). */
  readonly fitShown: boolean;
  readonly floats: readonly Reef3DFloat[];
  readonly swappedOut: readonly (Reef3DTrayPiece | null)[] | null;
  /**
   * The keyboard's and the screen reader's spot for the chosen coral (RB1.16): its top-left space, kept even where the
   * coral can't land (the landing light shows only where it can). Set by `reef3DAim`; any touch lets go of it.
   */
  readonly aim: Reef3DAim | null;
};

/** A chosen coral's top-left space as the keyboard or the screen reader moved it. */
export type Reef3DAim = { readonly slot: number; readonly row: number; readonly col: number };

export type Reef3DRunStep = {
  readonly run: Reef3DBoardRun;
  readonly events: readonly Reef3DEvent[];
  readonly outcome: Reef3DGestureOutcome;
};

export function createReef3DBoardRun(runtime: Reef3DRuntime): Reef3DBoardRun {
  return { runtime, gesture: createReef3DGestureState(), carryMs: 0, hint: null, fitShown: false, floats: [], swappedOut: null, aim: null };
}

/** True while the round takes no new touch: a tide, an ending, Pause, or a round no longer in play. */
export function reef3DTouchLocked(run: Reef3DBoardRun): boolean {
  return run.runtime.timeline.paused || isReef3DInputLocked(run.runtime) || run.runtime.round.status !== "playing";
}

/** Which tray and reef a plan belongs to: a drop, a tide, a new deal and a Helper switch each change it. */
export function reef3DHintKey(runtime: Reef3DRuntime): string {
  const r = runtime.round;
  const tray = r.pieces.map((p) => (p ? `${p.shape}.${p.value}` : "-")).join(",");
  return `${r.moves}|${r.tides}|${r.lines}|${r.helper ? 1 : 0}|${tray}`;
}

/** True when the board should plan "Show a fit" this frame: Helper on, the round in play, and this tray not planned yet. */
export function reef3DNeedsHint(run: Reef3DBoardRun): boolean {
  const r = run.runtime.round;
  if (!r.helper || r.status !== "playing" || isReef3DInputLocked(run.runtime)) return false;
  return run.hint?.key !== reef3DHintKey(run.runtime);
}

/** Puts the "Show a fit" glow on the planned coral and spot, as a two-tap preview: tapping the glow places it. */
function applyFit(run: Reef3DBoardRun): Reef3DBoardRun {
  const fit = run.hint?.key === reef3DHintKey(run.runtime) ? run.hint.fit : null;
  if (!run.fitShown || !fit || run.gesture.drag !== null || run.gesture.activeFinger !== null) return run;
  const round = run.runtime.round, piece = round.pieces[fit.slot];
  if (!piece) return run;
  const landing = reef3DResolveLanding(round, piece, fit.row, fit.col, false);
  if (!landing) return run;
  // The spot and its light move together (review 1 on #673): an older keyboard or reader spot never confirms this light.
  return {
    ...run,
    aim: { slot: fit.slot, row: fit.row, col: fit.col },
    gesture: { ...run.gesture, selectedSlot: fit.slot, tapTarget: { ...landing, slot: fit.slot, anchorRow: fit.row, anchorCol: fit.col } },
  };
}

/**
 * True when the frame loop should plan "Show a fit" now: a plan is missing and the new tray has finished budding, so
 * the search never runs inside the tray's 150 ms bud (it runs on the frame after the bud ends, after that frame is drawn).
 */
export function reef3DHintDue(run: Reef3DBoardRun): boolean {
  return reef3DNeedsHint(run) && run.runtime.timeline.trayBud === null;
}

function plan(run: Reef3DBoardRun, fit: typeof showReef3DFit): Reef3DBoardRun {
  return applyFit({ ...run, hint: { key: reef3DHintKey(run.runtime), fit: fit(run.runtime.round) } });
}

/**
 * The frame loop's plan: "Show a fit" for the current tray with `fit` (RB1.08's `showReef3DFit`), once
 * `reef3DHintDue` says so.
 */
export function reef3DPlanHint(run: Reef3DBoardRun, fit: typeof showReef3DFit = showReef3DFit): Reef3DBoardRun {
  return reef3DHintDue(run) ? plan(run, fit) : run;
}

/**
 * A tap on "Show a fit": the glow shows the stored plan at once. Tapped before the frame loop has planned this tray
 * (inside the bud), it plans now, so the tap always answers.
 */
export function reef3DShowFit(run: Reef3DBoardRun, fit: typeof showReef3DFit = showReef3DFit): Reef3DBoardRun {
  const round = run.runtime.round;
  if (!round.helper || reef3DTouchLocked(run)) return run;
  const planned = reef3DNeedsHint(run) ? plan(run, fit) : run;
  return applyFit({ ...planned, fitShown: true });
}

/** The "Show a fit" glow is up: the plan is ready and shown. */
export function reef3DFitGlowing(run: Reef3DBoardRun): boolean {
  return run.fitShown && run.hint?.key === reef3DHintKey(run.runtime) && !!run.hint.fit;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function engine(run: Reef3DBoardRun, input: Reef3DRuntimeInput, events: Reef3DEvent[], from?: Reef3DRect): Reef3DBoardRun {
  const out = reduceReef3DRuntime(run.runtime, input);
  events.push(...out.events);
  let floats = run.floats;
  for (const e of out.events) {
    if (e.kind !== "float-home-start" && e.kind !== "float-home-done" && e.kind !== "pick") continue;
    floats = floats.filter((f) => f.slot !== e.slot);
    if (e.kind === "float-home-start" && from) floats = [...floats, { slot: e.slot, from }];
  }
  const swapped = out.events.some((e) => e.kind === "tray-swap") && input.type === "place";
  const swappedOut = swapped ? run.runtime.round.pieces.map((piece, slot) => slot === input.slot ? null : piece)
    : out.state.timeline.trayBud && !out.events.some((e) => e.kind === "place") ? run.swappedOut : null;
  let next: Reef3DBoardRun = { ...run, runtime: out.state, floats, swappedOut };
  // A new tray, a drop, a tide or a Helper switch takes the glow down: the next tap on "Show a fit" shows the new plan.
  if (out.events.some((e) => e.kind === "place" || e.kind === "helper-changed" || e.kind === "tray-swap" || e.kind === "tide-hold-start" || e.kind === "past-ten-refused")) {
    next = { ...next, fitShown: false };
  }
  // A Helper switch changes where a spot lands (its forgiving drop): the light is worked out again from the spot.
  if (out.events.some((e) => e.kind === "helper-changed")) next = reef3DFreshAim(next);
  return next;
}

function sendGestureInput(run: Reef3DBoardRun, input: Reef3DGestureEngineInput | null, events: Reef3DEvent[], from?: Reef3DRect): Reef3DBoardRun {
  if (!input) return run;
  let next = engine(run, input, events, from);
  // The runtime refused a pick (a lock or another drag): nothing is held, so the gesture lets go too.
  if (input.type === "pick" && next.runtime.timeline.drag === null) {
    next = { ...next, gesture: { ...next.gesture, activeFinger: null, drag: null } };
  }
  return next;
}

function clearPastTenPreview(run: Reef3DBoardRun): Reef3DBoardRun {
  const { runtime } = run;
  if (!runtime.timeline.pastTenPreview) return run;
  return { ...run, runtime: { ...runtime, timeline: { ...runtime.timeline, pastTenPreview: null } } };
}

/** Where a refused number starts its float home, at full size over the reef. */
function pastTenRect(layout: Reef3DLayout, row: number, col: number): Reef3DRect {
  const { board, space } = layout;
  return { x: board.x + col * space, y: board.y + row * space, width: space, height: space };
}

/** One touch from the surface, in screen points. */
export function reef3DTouch(run: Reef3DBoardRun, layout: Reef3DLayout, event: Reef3DTouchEvent): Reef3DRunStep {
  const events: Reef3DEvent[] = [];
  // No new touch while the reef holds (a tide, an ending, Pause): the finger is not owned, so nothing is stuck later.
  if (event.kind === "down" && reef3DTouchLocked(run)) return { run, events, outcome: "ignored" };
  const before = run.gesture.drag;
  const step = reduceReef3DGesture(run.gesture, layout, run.runtime.round, event);
  // A touch takes over from the keyboard's and the reader's spot.
  let next: Reef3DBoardRun = { ...run, gesture: step.state, aim: event.kind === "down" && step.state !== run.gesture ? null : run.aim };
  // A coral let go without landing floats home from where it was drawn.
  const input = step.engineInput;
  const tap = input?.type === "place" && input.mode === "tap";
  const from = before?.pose.rect ?? (tap ? pastTenRect(layout, input.row, input.col) : undefined);
  next = sendGestureInput(next, input, events, from);
  const preview = events.find((e) => e.kind === "past-ten-preview");
  if (preview) {
    next = { ...next, aim: { slot: preview.slot, row: preview.row, col: preview.col } };
  } else if (events.some((e) => e.kind === "past-ten-refused")) {
    next = reef3DPutBack(next);
  } else if (run.gesture.boardTap && event.kind === "up") {
    next = clearPastTenPreview(next);
  }
  if (step.outcome === "placed" || step.outcome === "tap-preview") next = { ...next, fitShown: false };
  next = letGoIfLeft(next, layout, events);
  return { run: next, events, outcome: step.outcome };
}

/**
 * Cancels any drag at once (spec "Drag cancels"): sends the gesture's `external-cancel`, so the coral floats home with
 * nothing placed and the finger lets go. A selected coral stays selected; a coral already floating home finishes going home.
 */
export function reef3DCancel(run: Reef3DBoardRun, layout: Reef3DLayout, reason: Reef3DCancelReason): Reef3DRunStep {
  const events: Reef3DEvent[] = [];
  const before = run.gesture.drag;
  const step = reduceReef3DGesture(run.gesture, layout, run.runtime.round, { kind: "external-cancel", reason });
  let next: Reef3DBoardRun = { ...clearPastTenPreview(run), gesture: step.state };
  if (run.runtime.timeline.drag !== null) next = engine(next, { type: "cancel-drag" }, events, before?.pose.rect);
  return { run: next, events, outcome: step.outcome };
}

/** Pause, a sheet or the background: cancel the drag, then freeze the reef (a coral floating home still gets there). */
export function reef3DPause(run: Reef3DBoardRun, layout: Reef3DLayout, reason: "pause" | "sheet" | "background" = "pause"): Reef3DRunStep {
  const cancelled = reef3DCancel(run, layout, reason);
  const events = [...cancelled.events];
  return { run: engine(cancelled.run, { type: "pause" }, events), events, outcome: cancelled.outcome };
}

export function reef3DResume(run: Reef3DBoardRun): Reef3DRunStep {
  const events: Reef3DEvent[] = [];
  return { run: engine(run, { type: "resume" }, events), events, outcome: "ignored" };
}

/** Any runtime input the board sends itself (Helper switch, Finish). */
export function reef3DSend(run: Reef3DBoardRun, layout: Reef3DLayout, input: Reef3DRuntimeInput): Reef3DRunStep {
  const events: Reef3DEvent[] = [];
  const next = letGoIfLeft(applyFit(engine(run, input, events)), layout, events);
  return { run: next, events, outcome: "ignored" };
}

/**
 * A tide starting or the round leaving play (an ending, out of hearts, a Helper switch that ends it) cancels any
 * touch, so the gesture never keeps a finger the round no longer listens to (lead note on #586), and a selected coral
 * or a two-tap glow from before never carries over.
 */
function letGoIfLeft(run: Reef3DBoardRun, layout: Reef3DLayout, events: Reef3DEvent[]): Reef3DBoardRun {
  const t = run.runtime.timeline;
  if (t.paused || !reef3DTouchLocked(run)) return run;
  const g = run.gesture;
  let next = run;
  if (g.activeFinger !== null || g.drag !== null || g.boardTap !== null) {
    const cancelled = reef3DCancel(next, layout, t.stage.kind === "tide" ? "tide" : "pause");
    next = cancelled.run;
    events.push(...cancelled.events);
  }
  if (next.gesture.selectedSlot !== null || next.gesture.tapTarget !== null || next.aim !== null) {
    next = { ...next, gesture: { ...next.gesture, selectedSlot: null, tapTarget: null }, aim: null };
  }
  return next;
}

// ---------------------------------------------------------------------------------------------
// The keyboard and the screen reader (RB1.16, issue #590): the same choose, landing light and place as two taps.
// ---------------------------------------------------------------------------------------------

/** True when the keyboard and the reader may act: the round in play, nothing held by a finger, no tide or ending. */
export function reef3DAccessOpen(run: Reef3DBoardRun): boolean {
  return !reef3DTouchLocked(run) && run.gesture.activeFinger === null && run.gesture.drag === null;
}

/** The chosen coral's spot: the keyboard's or reader's aim, or else the two-tap light's first-tapped space. */
export function reef3DAimOf(run: Reef3DBoardRun): Reef3DAim | null {
  const g = run.gesture, slot = g.selectedSlot;
  if (slot === null || g.drag) return null;
  if (run.aim && run.aim.slot === slot) return run.aim;
  if (g.tapTarget && g.tapTarget.slot === slot) return { slot, row: g.tapTarget.anchorRow, col: g.tapTarget.anchorCol };
  return null;
}

/**
 * Chooses the coral in tray `slot`, as a tap on it does (it rises with its soft ring); nothing lifts. Choosing the one
 * already chosen keeps its spot. A slot with no coral, or a round that can't take a choice now, changes nothing.
 */
export function reef3DChoose(run: Reef3DBoardRun, slot: number): Reef3DBoardRun {
  if (!reef3DAccessOpen(run) || !run.runtime.round.pieces[slot]) return run;
  if (run.gesture.selectedSlot === slot) return run;
  return { ...clearPastTenPreview(run), fitShown: false, aim: null, gesture: { ...run.gesture, selectedSlot: slot, tapTarget: null, boardTap: null } };
}

/** Puts the chosen coral back: nothing chosen, no landing light (`Escape`). */
export function reef3DPutBack(run: Reef3DBoardRun): Reef3DBoardRun {
  if (run.gesture.selectedSlot === null && run.gesture.tapTarget === null && run.aim === null) return run;
  return { ...clearPastTenPreview(run), fitShown: false, aim: null, gesture: { ...run.gesture, selectedSlot: null, tapTarget: null, boardTap: null } };
}

/**
 * Moves the chosen coral's spot to top-left (row, col) and shows the landing light there where it can land, as a first
 * tap on that space does (Helper's forgiving drop included). Where it can't, the light goes and the spot stays, so the
 * next move goes on from it. `keepOn` (the keyboard's and the custom actions' moves) keeps the whole coral on the reef.
 */
export function reef3DAim(run: Reef3DBoardRun, row: number, col: number, keepOn = false): Reef3DBoardRun {
  const slot = run.gesture.selectedSlot, round = run.runtime.round;
  const piece = slot === null ? null : round.pieces[slot];
  const coral = piece ? CORALS[piece.shape] : undefined;
  if (slot === null || !piece || !coral || !reef3DAccessOpen(run)) return run;
  const r = keepOn ? clamp(Math.round(row), 0, BOARD_SIZE - coral.rows) : clamp(Math.round(row), 0, BOARD_SIZE - 1);
  const c = keepOn ? clamp(Math.round(col), 0, BOARD_SIZE - coral.cols) : clamp(Math.round(col), 0, BOARD_SIZE - 1);
  const landing = reef3DResolveLanding(round, piece, r, c);
  const pending = run.runtime.timeline.pastTenPreview;
  const same = pending?.slot === slot && pending.row === r && pending.col === c;
  return {
    ...(same ? run : clearPastTenPreview(run)),
    fitShown: false,
    aim: { slot, row: r, col: c },
    gesture: { ...run.gesture, boardTap: null, tapTarget: landing ? { ...landing, slot, anchorRow: r, anchorCol: c } : null },
  };
}

/** Moves the chosen coral's spot one space (the arrow keys, the reader's custom actions); from the reef's middle if it has none. */
export function reef3DNudge(run: Reef3DBoardRun, dRow: number, dCol: number): Reef3DBoardRun {
  const at = reef3DAimOf(run) ?? reef3DStartAim(run);
  if (!at) return run;
  return reef3DAim(run, at.row + dRow, at.col + dCol, true);
}

/**
 * The reader's Move (its custom actions): the chosen coral's spot goes one space up, down, left or right on the reef's
 * 8 by 8 spaces, as a double tap on that space would, so the reader lands on the space next to the one it was on
 * (review 1 on #673). Off the reef's edge it stays (`edge`). The keyboard's arrows keep the whole coral on the reef
 * instead (`reef3DNudge`).
 */
export function reef3DReaderMove(run: Reef3DBoardRun, dRow: number, dCol: number): { readonly run: Reef3DBoardRun; readonly edge: boolean } {
  const at = reef3DAimOf(run) ?? reef3DStartAim(run);
  if (!at || !reef3DAccessOpen(run)) return { run, edge: false };
  const row = at.row + dRow, col = at.col + dCol;
  if (row < 0 || row >= BOARD_SIZE || col < 0 || col >= BOARD_SIZE) return { run, edge: true };
  return { run: reef3DAim(run, row, col), edge: false };
}

/**
 * Where the keyboard's light starts for a newly chosen coral: the spot nearest the reef's middle where it can land
 * (ties to the larger row, then the smaller column), or the middle itself when it fits nowhere.
 */
export function reef3DStartAim(run: Reef3DBoardRun): Reef3DAim | null {
  const slot = run.gesture.selectedSlot, round = run.runtime.round;
  const piece = slot === null ? null : round.pieces[slot];
  const coral = piece ? CORALS[piece.shape] : undefined;
  if (slot === null || !piece || !coral) return null;
  const mid = { row: (BOARD_SIZE - coral.rows) / 2, col: (BOARD_SIZE - coral.cols) / 2 };
  let best: Reef3DAim | null = null, bestD = Infinity;
  for (let r = 0; r <= BOARD_SIZE - coral.rows; r++) {
    for (let c = 0; c <= BOARD_SIZE - coral.cols; c++) {
      const landing = reef3DResolveLanding(round, piece, r, c, false);
      if (!landing || landing.row !== r || landing.col !== c) continue;
      const d = (r - mid.row) ** 2 + (c - mid.col) ** 2;
      if (d < bestD - 1e-9 || (Math.abs(d - bestD) <= 1e-9 && best && (r > best.row || (r === best.row && c < best.col)))) { best = { slot, row: r, col: c }; bestD = d; }
    }
  }
  return best ?? { slot, row: Math.floor(mid.row), col: Math.floor(mid.col) };
}

/** Where the chosen coral's spot lands now, as the light it should show: null where it can't land. */
function landingNow(run: Reef3DBoardRun, at: Reef3DAim): Reef3DBoardRun["gesture"]["tapTarget"] {
  const piece = run.runtime.round.pieces[at.slot];
  const landing = piece ? reef3DResolveLanding(run.runtime.round, piece, at.row, at.col) : null;
  return landing ? { ...landing, slot: at.slot, anchorRow: at.row, anchorCol: at.col } : null;
}

/**
 * True when the chosen coral's spot and its landing light still agree: the light is where the spot lands on the round
 * as it is now. A Helper switch or another light (Show a fit) since the spot was set makes the pair stale.
 */
export function reef3DAimFresh(run: Reef3DBoardRun): boolean {
  const at = reef3DAimOf(run), t = run.gesture.tapTarget;
  if (!at) return t === null;
  const now = landingNow(run, at);
  if (!now || !t) return now === t;
  return now.slot === t.slot && now.row === t.row && now.col === t.col && now.anchorRow === t.anchorRow && now.anchorCol === t.anchorCol;
}

/** Works the chosen coral's light out again from its spot, so the two are one pair (unchanged when they already are). */
export function reef3DFreshAim(run: Reef3DBoardRun): Reef3DBoardRun {
  const at = reef3DAimOf(run);
  if (!at || reef3DAimFresh(run)) return run;
  return { ...run, aim: at, gesture: { ...run.gesture, boardTap: null, tapTarget: landingNow(run, at) } };
}

/**
 * Places the chosen coral where its landing light shows (`Enter`/`Space`, or the reader's second double tap), through
 * the same engine drop as a tap's: "keyboard" and "voiceover" confirm twice on a Make Ten past-ten space, as a tap does.
 * No light, nothing placed. A light that no longer matches its spot (`reef3DAimFresh`) places nothing either: the pair is
 * worked out again, and the caller says the spot's line as it is now.
 */
export function reef3DPlaceAimed(run: Reef3DBoardRun, layout: Reef3DLayout, mode: "keyboard" | "voiceover"): Reef3DRunStep {
  const events: Reef3DEvent[] = [];
  const t = run.gesture.tapTarget, at = reef3DAimOf(run);
  if (!reef3DAccessOpen(run) || !at) return { run, events, outcome: "ignored" };
  if (!reef3DAimFresh(run)) return { run: reef3DFreshAim(run), events, outcome: "ignored" };
  const { round } = run.runtime, piece = round.pieces[at.slot];
  const refused = !t && piece && makeTenPastTenAt(round, piece, at.row, at.col);
  if (!t && !refused) return { run, events, outcome: "ignored" };
  const spot = t ?? at;
  let next = engine(run, { type: "place", slot: at.slot, row: spot.row, col: spot.col, mode }, events,
    refused ? pastTenRect(layout, at.row, at.col) : undefined);
  if (events.some((e) => e.kind === "place" || e.kind === "past-ten-refused")) next = reef3DPutBack(next);
  next = letGoIfLeft(next, layout, events);
  return { run: next, events, outcome: events.some((e) => e.kind === "place") ? "placed" : "ignored" };
}

/** Advances the round by one frame's `ms`, then lets go of any touch if the round has left play. */
export function reef3DStep(run: Reef3DBoardRun, layout: Reef3DLayout, ms: number): Reef3DRunStep {
  const total = run.carryMs + (Number.isFinite(ms) && ms > 0 ? ms : 0);
  const whole = Math.floor(total);
  const events: Reef3DEvent[] = [];
  let next: Reef3DBoardRun = { ...run, carryMs: total - whole };
  if (whole > 0) next = engine(next, { type: "step", ms: whole }, events);
  next = letGoIfLeft(next, layout, events);
  return { run: next, events, outcome: "ignored" };
}

// ---------------------------------------------------------------------------------------------
// What the lagoon draws this frame.
// ---------------------------------------------------------------------------------------------

export type Reef3DSceneOptions = {
  readonly clock: number;
  readonly reducedMotion: boolean;
  readonly outfit?: ReefSceneFrame["outfit"];
  readonly atmosphere?: Atmosphere;
  /** RB1.14's celebrations this frame (play/celebrate.ts). The Clean Reef's school swims from it. */
  readonly celebration?: ReefCelebration;
};

const easeOut = (t: number) => 1 - (1 - t) * (1 - t);
/** A selected tray coral rises this far in its slot (spec "Tap to place"). */
export const REEF3D_SELECTED_RISE = 5;
/** The tray bud: all three new corals grow from this share of their size over 150 ms. */
export const REEF3D_BUD_FROM = 0.55;

/** The landing light's spaces and spot: the drag's, or the two-tap glow's. */
export function reef3DLandingOf(run: Reef3DBoardRun): { readonly slot: number; readonly row: number; readonly col: number; readonly cells: readonly Reef3DGridCell[] } | null {
  const g = run.gesture;
  if (g.drag?.landing) return { slot: g.drag.slot, row: g.drag.landing.row, col: g.drag.landing.col, cells: g.drag.landing.cells };
  if (!g.drag && g.tapTarget) return { slot: g.tapTarget.slot, row: g.tapTarget.row, col: g.tapTarget.col, cells: g.tapTarget.cells };
  return null;
}

/** Running totals and any sum bubbles at the current Make Ten aim or active drag. */
export function reef3DNumberPreview(run: Reef3DBoardRun): MakeTenHoverPreview | null {
  const { round } = run.runtime, drag = run.gesture.drag;
  if (round.rules.targetSum === undefined) return null;
  if (drag) {
    const piece = round.pieces[drag.slot];
    return drag.dragActivated && piece ? previewMakeTenHover(round, piece, drag.pose.fractionalRow, drag.pose.fractionalCol, drag.helper) : null;
  }
  const aim = reef3DAimOf(run), piece = aim && round.pieces[aim.slot];
  return aim && piece ? previewMakeTenHover(round, piece, aim.row, aim.col) : null;
}

/** A coral floating home this frame: its full-size top-left and scale, sliding to its slot and shrinking to the tray's scale. */
export function reef3DFloatPose(run: Reef3DBoardRun, layout: Reef3DLayout, slot: number): { left: number; top: number; scale: number; t: number } | null {
  const anim = run.runtime.timeline.floatHomes.find((f) => f.slot === slot);
  const float = run.floats.find((f) => f.slot === slot);
  const piece = reef3DDisplay(run.runtime).pieces[slot];
  const coral = piece ? CORALS[piece.shape] : undefined;
  if (!anim || !float || !coral) return null;
  const t = easeOut(clamp(1 - anim.remainingMs / (anim.durationMs || REEF_3D_FLOAT_HOME_MS), 0, 1));
  const home = reef3DTrayCoralRect(layout, slot, coral);
  const scale = 1 + (layout.tray.scale - 1) * t;
  return { left: float.from.x + (home.x - float.from.x) * t, top: float.from.y + (home.y - float.from.y) * t, scale, t };
}

/** Everything the lagoon stage draws this frame, from the run and the board's framing. */
export function reef3DSceneFrame(run: Reef3DBoardRun, frame: Reef3DBoardFrame, options: Reef3DSceneOptions): ReefSceneFrame {
  const { runtime, gesture } = run, round = runtime.round, layout = frame.layout;
  const display = reef3DDisplay(runtime);
  const makeTen = round.rules.targetSum !== undefined;
  const ox = frame.origin.x, oy = frame.origin.y;
  const dragSlot = gesture.drag?.slot ?? null;

  let held: ReefSceneFrame["held"] = null;
  if (gesture.drag) {
    const piece = display.pieces[gesture.drag.slot];
    if (piece) held = { shape: piece.shape, color: piece.color, ...(makeTen ? { value: piece.value } : {}), left: gesture.drag.pose.rect.x - ox, top: gesture.drag.pose.rect.y - oy };
  }

  const bud = runtime.timeline.trayBud;
  const budProgress = bud ? clamp(1 - bud.remainingMs / bud.durationMs, 0, 1) : 1;
  const swapping = bud && run.swappedOut && !options.reducedMotion && !gesture.drag && gesture.selectedSlot === null;
  const arriving = swapping ? Math.max(0, (budProgress - 0.45) / 0.55) : budProgress;
  const budScale = REEF3D_BUD_FROM + (1 - REEF3D_BUD_FROM) * easeOut(arriving);
  const tray: (ReefTraySlot | null)[] = display.pieces.map((piece, i) => {
    if (swapping && budProgress < 0.45) {
      const old = run.swappedOut?.[i], slot = frame.slots[i];
      if (!old || !slot) return null;
      const t = budProgress / 0.45;
      return { shape: old.shape, color: old.color, value: old.value, scale: 1 - 0.85 * t,
        at: { x: slot.x + slot.width / 2, y: slot.y + slot.height * (0.5 - 0.3 * t) } };
    }
    if (!piece || i === dragSlot) return null;
    const base: ReefTraySlot = { shape: piece.shape, color: piece.color, ...(makeTen ? { value: piece.value } : {}), ...(display.dimmed[i] ? { dim: true } : {}) };
    const float = reef3DFloatPose(run, layout, i);
    const coral = CORALS[piece.shape];
    if (float && coral) {
      // Floating home: in the hand's pool when the hand is free (full detail), else in the tray's at its own spot.
      if (!held) {
        held = { shape: piece.shape, color: piece.color, ...(makeTen ? { value: piece.value } : {}), left: float.left - ox, top: float.top - oy, scale: float.scale };
        return null;
      }
      const cell = layout.space * float.scale;
      return { ...base, at: { x: float.left - ox + (coral.cols * cell) / 2, y: float.top - oy + (coral.rows * cell) / 2 }, scale: float.scale / layout.tray.scale };
    }
    const selected = gesture.selectedSlot === i && !gesture.drag;
    if (selected && coral) {
      const rest = reef3DTrayCoralRect(layout, i, coral);
      return { ...base, at: { x: rest.x - ox + rest.width / 2, y: rest.y - oy + rest.height / 2 - REEF3D_SELECTED_RISE }, ...(budScale !== 1 ? { scale: budScale } : {}) };
    }
    return budScale !== 1 ? { ...base, scale: budScale } : base;
  });

  const landing = reef3DLandingOf(run);
  let preview: ReefSceneFrame["preview"] = null;
  let look = 0;
  if (landing) {
    const piece = round.pieces[landing.slot];
    const placed = piece ? previewReef3DPlacement(round, piece, landing.row, landing.col, false) : null;
    if (placed && placed.clear.count > 0) {
      const glow = options.reducedMotion ? 1 : 0.82 + 0.18 * Math.sin(options.clock * 5);
      preview = { spaces: placed.clear.cells, glow };
    }
    const coral = piece ? CORALS[piece.shape] : undefined;
    const centre = landing.col + (coral ? coral.cols / 2 : 0.5);
    look = clamp((centre - 4) / 4, -1, 1);
  }

  return {
    width: frame.stage.width,
    height: frame.stage.height,
    layout: frame.stage,
    board: display.board,
    appearance: display.appearance,
    rocks: round.rules.rocks,
    fish: display.fish,
    makeTen,
    landing: landing ? landing.cells.map((c) => c.row * BOARD_SIZE + c.col) : [],
    preview,
    tray,
    held,
    // The Clean Reef school sweeps the band; under Reduce Motion it is a still glow halfway across.
    school: options.celebration?.clean ? (options.celebration.clean.still ? 0.5 : options.celebration.clean.t) : null,
    ...(options.celebration ? { celebration: options.celebration } : {}),
    islander: { look },
    ...(options.outfit ? { outfit: options.outfit } : {}),
    clock: options.clock,
    reducedMotion: options.reducedMotion,
    ...(options.atmosphere ? { atmosphere: options.atmosphere } : {}),
  };
}

/** The held coral's rectangle in arena points (for keeping the band's controls from covering it), or null. */
export function reef3DHeldRect(run: Reef3DBoardRun, frame: Reef3DBoardFrame): Reef3DRect | null {
  const d = run.gesture.drag;
  if (!d) return null;
  return { x: d.pose.rect.x - frame.origin.x, y: d.pose.rect.y - frame.origin.y, width: d.pose.rect.width, height: d.pose.rect.height };
}
