/**
 * Canoe Cargo's rules as a pure engine (spec: "Our own shapes", "Controls, landing feel and clear
 * choreography", "High-water warning, hearts and Big Wave Rescue", "Pausing and Helper mid-round",
 * "Goals, score, saves and dares", "Number Voyage"; issues CC1.02, CC1.03 and CC1.13).
 *
 * Seam: create, step, reduce, result, validate, the same as Crab Crossing's. No clock, no
 * Math.random: time comes in through `step` and is simulated in whole ticks of 1 ms (tuning.ts),
 * so how the caller cuts time into steps never changes the round.
 *
 * The round moves through these phases. In `play` a bundle falls, rests and locks. A lock that
 * sends nothing starts the 150 ms `breath`, and a lock that sends rows starts the 340 ms `clear`
 * beat; during either one a single turn, slide or Deck press waits in the buffer for the next
 * bundle. When a beat ends, a pending tide row rises and then the next bundle appears. A full hold
 * with a heart to spare starts the 0.70 s `rescue`, after which the next bundle waits in `wait`
 * until the child chooses Continue. The last heart starts the 1.0 s `settle` beat and then `over`;
 * sending the level's target starts the 1.0 s `sail` beat and then `cleared`; Endless's Finish
 * goes straight to `finished`. Pause sits beside the phase in `pause`, so it freezes any of them.
 *
 * Number Voyage (`learn-1` to `learn-8`) runs on the same phases. Its bundles never fall on their own,
 * it has no hearts and no tides, and a full hold always gets the gentle "Tide makes room!" wave (the
 * same rescue), so it never ends in a loss. Every full row either makes the level's sum and sails two
 * canoes, or misses it and sails one; a missed row or a wave marks the round helped.
 *
 * Today's 2D Canoe Cargo (../engine.ts) is separate and unchanged.
 */
import type { ArcadeResult } from "../../../types";
import { bundleCells, bundles, cargoKinds, drawBundle, NUDGES, type CargoKind, type CargoPiece, type Cell } from "./bundles";
import { nextRandom } from "../../../types";
import { cargoTarget, fallMs, isVoyage, OPENING_GAP, openingGap, openingRows, openingValue, tideRule, validCargoLevel, voyageSum, type CargoLevelId, type TideRule } from "./pace";
import {
  BREATH_MS,
  CEILING,
  CLEAR_MS,
  CLOCK_PER_TICK,
  COLS,
  COUNT_MS,
  END_MS,
  HEARTS,
  HELPER_FALL_NUMERATOR,
  HELPER_HEARTS,
  HELPER_LOCK_MS,
  HELPER_SOFT_MS,
  HELPER_TIDE_LOADS,
  HIGH_WATER_ROWS,
  LOCK_MS,
  MAX_LOCK_RESETS,
  MAX_STEP_SECONDS,
  NEXT_ENDLESS,
  NEXT_LEVEL,
  RESCUE_MS,
  RESCUE_ROWS,
  ROWS,
  SCORE_CAP,
  SHIFT_STEP,
  SOFT_MS,
  SPAWN_COL,
  SPAWN_ROW,
  TICK_SLACK,
  TICKS_PER_SECOND,
} from "./tuning";

export { bundleCells, bundles, type CargoKind, type CargoPiece, type Cell };

export type CargoParcel = { kind: CargoKind; value: number; stuck: boolean };
/** The round's phases, in the order the header comment describes them; the last three end the round. */
export type CargoPhase = "play" | "breath" | "clear" | "rescue" | "wait" | "settle" | "sail" | "over" | "cleared" | "finished";
/**
 * Pause beside the phase. `paused` freezes everything. Back from a pause mid-play, mid-breath or
 * mid-clear, `continue` holds until the child chooses Continue, then `count` runs the 1.5 s 3, 2, 1
 * count before play goes on from the frozen state.
 */
export type CargoPause = "none" | "paused" | "continue" | "count";
/** The one action a breath or clear beat keeps for the next bundle's first frame. */
export type CargoBuffered = "left" | "right" | "rotate" | "hold";
/** Where a hard-dropped bundle started and how far it fell: the sea-foam wake above where it landed. */
export type CargoDrop = { cells: Cell[]; distance: number };
export type CargoState = {
  version: 1;
  level: CargoLevelId;
  seed: number;
  helper: boolean;
  /**
   * Helper was on at some point this round; never cleared. In Number Voyage a full row that missed
   * the sum, or a "Tide makes room!" wave, marks it too.
   */
  helped: boolean;
  phase: CargoPhase;
  /** Milliseconds simulated. */
  tick: number;
  /** Seconds received but not yet simulated, always under one tick. */
  carry: number;
  /** Row-major, ROWS × COLS; row 0 is the rim. */
  board: (CargoParcel | null)[];
  piece: CargoPiece;
  /** The top-left corner of the active bundle's turning box. */
  row: number;
  col: number;
  next: CargoPiece[];
  /** Bundles left in the open bag, in the order they come out. */
  bag: number[];
  held: CargoPiece | null;
  holdUsed: boolean;
  /** Gravity time toward the next row, in quarter-milliseconds; 0 while grounded. */
  clock: number;
  /** Milliseconds spent resting on something toward the lock delay. */
  grounded: number;
  resets: number;
  soft: boolean;
  /** Piece identity: advances on every spawn and every successful Deck (Hold) swap, never otherwise. */
  token: number;
  loads: number;
  lines: number;
  canoes: number;
  freed: number;
  score: number;
  combo: number;
  /** Most rows one bundle has sent at once this round (dare fact `rows`). */
  bestRows: number;
  /** Hold rows the last lock filled, before they collapsed. */
  lastRows: number[];
  lastBonus: number;
  lastPoints: number;
  /** Refused moves, turns and swaps: each one is a soft bump. */
  bump: number;
  lastDrop: CargoDrop | null;
  /** The streak the last lock scored with; `combo` drops to 0 at a rescue but this keeps the last lock's points checkable. */
  lastCombo: number;
  pause: CargoPause;
  /** Milliseconds into the current breath, clear, rescue, settle or sail beat; 0 in every other phase. */
  beat: number;
  /** Milliseconds into the 3, 2, 1 count; 0 unless `pause` is `count`. */
  countdown: number;
  buffer: CargoBuffered | null;
  /** Hearts left: 3, or 5 with Helper, less one for each rescue; 0 once the last is spent and always in Number Voyage. */
  hearts: number;
  /** Big Wave Rescues used this round (the "Tide makes room!" waves in Number Voyage). */
  rescues: number;
  /** Loads locked since the last tide row, or since tides began. */
  sinceTide: number;
  /** A tide row is due when the current beat ends. */
  tidePending: boolean;
  /** Tide rows risen this round. */
  tides: number;
  /** The left column of the last tide row's gap (0 before any tide). */
  gap: number;
  /** The high-water warning: a settled parcel is in the top HIGH_WATER_ROWS rows. */
  high: boolean;
};
export type CargoInput =
  | { type: "tick" }
  | { type: "left" | "right" | "rotate" | "drop" | "hold" }
  | { type: "soft"; value: boolean }
  | { type: "helper"; value: boolean }
  | { type: "pause" | "resume" | "continue" | "finish" };

const KEYS = [
  "version", "level", "seed", "helper", "helped", "phase", "tick", "carry", "board", "piece", "row", "col", "next", "bag", "held", "holdUsed",
  "clock", "grounded", "resets", "soft", "token", "loads", "lines", "canoes", "freed", "score", "combo", "bestRows", "lastRows", "lastBonus",
  "lastPoints", "bump", "lastDrop", "lastCombo", "pause", "beat", "countdown", "buffer", "hearts", "rescues", "sinceTide", "tidePending",
  "tides", "gap", "high",
];
const PHASES: readonly CargoPhase[] = ["play", "breath", "clear", "rescue", "wait", "settle", "sail", "over", "cleared", "finished"];
const PAUSES: readonly CargoPause[] = ["none", "paused", "continue", "count"];
const BUFFERED: readonly CargoBuffered[] = ["left", "right", "rotate", "hold"];
/** The round has ended. */
export const cargoDone = (s: Pick<CargoState, "phase">) => s.phase === "over" || s.phase === "cleared" || s.phase === "finished";
/** A breath or clear beat: the phases that keep one action for the next bundle. */
const beating = (phase: CargoPhase) => phase === "breath" || phase === "clear";
/** The win or loss beat before the round ends: play input does nothing. */
const ending = (phase: CargoPhase) => phase === "settle" || phase === "sail";
/** Time moves the round on: not paused, not waiting for Continue, not over. */
export const cargoRunning = (s: Pick<CargoState, "phase" | "pause">) =>
  s.pause === "count" || (s.pause === "none" && s.phase !== "wait" && !cargoDone(s));
/** Beat lengths by phase. */
const beatMs = (phase: CargoPhase) => (phase === "breath" ? BREATH_MS : phase === "clear" ? CLEAR_MS : phase === "rescue" ? RESCUE_MS : END_MS);
/** Hearts a round starts with, or 0 in Number Voyage. */
export const maxHearts = (s: Pick<CargoState, "level" | "helper">) => (isVoyage(s.level) ? 0 : s.helper ? HELPER_HEARTS : HEARTS);
/** A settled parcel is in the top rows. */
export const highWater = (board: readonly (CargoParcel | null)[]) => board.slice(0, HIGH_WATER_ROWS * COLS).some(Boolean);
/** Loads between tide rows under a rule, with Helper's extra loads. */
export const tideEvery = (rule: TideRule, helper: boolean) => rule.every + (helper ? HELPER_TIDE_LOADS : 0);

/** The hold cells a piece covers with its box corner at (row, col). */
export function cellsAt(piece: Pick<CargoPiece, "bundle" | "turn">, row: number, col: number): Cell[] {
  return bundleCells(piece).map(([r, c]) => [row + r, col + c] as Cell);
}
/** Inside the walls and keel, at most CEILING rows above the rim, and on empty cells only. */
export function fits(board: readonly (CargoParcel | null)[], piece: Pick<CargoPiece, "bundle" | "turn">, row: number, col: number): boolean {
  return bundleCells(piece).every(([r, c]) => {
    const y = row + r,
      x = col + c;
    return y >= -CEILING && y < ROWS && x >= 0 && x < COLS && (y < 0 || !board[y * COLS + x]);
  });
}
const resting = (s: Pick<CargoState, "board" | "piece" | "row" | "col">) => !fits(s.board, s.piece, s.row + 1, s.col);
/** The row the active bundle's box will come to rest on if it falls straight down. */
export function landingRow(s: Pick<CargoState, "board" | "piece" | "row" | "col">): number {
  let row = s.row;
  while (fits(s.board, s.piece, row + 1, s.col)) row++;
  return row;
}
/** The exact hold cells the lantern light fills: (landingRow(s) + r, s.col + c). */
export const landingCells = (s: Pick<CargoState, "board" | "piece" | "row" | "col">) => cellsAt(s.piece, landingRow(s), s.col);
/** The box row a bundle appears on: its unturned top parcels sit on SPAWN_ROW. */
export const spawnRow = (piece: Pick<CargoPiece, "bundle">) => SPAWN_ROW - Math.min(...bundleCells({ bundle: piece.bundle, turn: 0 }).map(([r]) => r));
export const nextCount = (level: CargoLevelId) => (level === "endless" ? NEXT_ENDLESS : NEXT_LEVEL);
export const lockMs = (s: Pick<CargoState, "helper">) => (s.helper ? HELPER_LOCK_MS : LOCK_MS);
/** Gravity clock units a row takes now, or null while a Number Voyage bundle waits. */
export function rowClock(s: Pick<CargoState, "level" | "lines" | "helper" | "soft">): number | null {
  if (s.soft) return (s.helper ? HELPER_SOFT_MS : SOFT_MS) * CLOCK_PER_TICK;
  const ms = fallMs(s.level, s.lines);
  return ms === null ? null : ms * (s.helper ? HELPER_FALL_NUMERATOR : CLOCK_PER_TICK);
}
/** Points for one lock: rows × 100 + bonus × 100 + streak + multi-row extra + 5, before the cap. */
export const lockPoints = (rows: number, bonus: number, combo: number) => rows * 100 + bonus * 100 + Math.max(0, combo - 1) * 40 + (rows > 1 ? rows * 40 : 0) + 5;

/**
 * The hold a level opens with: its opening rows of stuck crates on the keel, each with a 4-wide gap
 * (pace.ts). They use no random numbers, so a level's bundles come in the same order with or without them.
 * Number Voyage's crates carry the level's opening number (pace.ts `openingValue`); every other is worth 1.
 */
export function openingHold(level: CargoLevelId): (CargoParcel | null)[] {
  const board: (CargoParcel | null)[] = Array(COLS * ROWS).fill(null),
    value = openingValue(level);
  for (let j = 0; j < openingRows(level); j++) {
    const gap = openingGap(level, j);
    for (let c = 0; c < COLS; c++) if (c < gap || c >= gap + OPENING_GAP) board[(ROWS - 1 - j) * COLS + c] = { kind: "crate", value, stuck: true };
  }
  return board;
}

/** Number Voyage: full rows that made the level's sum (each sailed a second canoe). */
export const voyageMatched = (s: Pick<CargoState, "level" | "lines" | "canoes">) => (isVoyage(s.level) ? s.canoes - s.lines : 0);
/** Number Voyage: full rows that missed the level's sum. Every full row there either makes it or misses it. */
export const voyageMissed = (s: Pick<CargoState, "level" | "lines" | "canoes">) => (isVoyage(s.level) ? s.lines - voyageMatched(s) : 0);

export function createCargo3D(level: CargoLevelId, seed: number, helper = false): CargoState {
  if (!validCargoLevel(level)) throw new Error(`${String(level)} is not a cargo level`);
  const numbered = isVoyage(level);
  let draw = drawBundle(seed >>> 0, [], numbered);
  const piece = draw.piece,
    next: CargoPiece[] = [];
  for (let i = 0; i < nextCount(level); i++) {
    draw = drawBundle(draw.seed, draw.bag, numbered);
    next.push(draw.piece);
  }
  return {
    version: 1,
    level,
    seed: draw.seed,
    helper,
    helped: helper,
    phase: "play",
    tick: 0,
    carry: 0,
    board: openingHold(level),
    piece,
    row: spawnRow(piece),
    col: SPAWN_COL,
    next,
    bag: draw.bag,
    held: null,
    holdUsed: false,
    clock: 0,
    grounded: 0,
    resets: 0,
    soft: false,
    token: 1,
    loads: 0,
    lines: 0,
    canoes: 0,
    freed: 0,
    score: 0,
    combo: 0,
    bestRows: 0,
    lastRows: [],
    lastBonus: 0,
    lastPoints: 0,
    bump: 0,
    lastDrop: null,
    lastCombo: 0,
    pause: "none",
    beat: 0,
    countdown: 0,
    buffer: null,
    hearts: isVoyage(level) ? 0 : helper ? HELPER_HEARTS : HEARTS,
    rescues: 0,
    sinceTide: 0,
    tidePending: false,
    tides: 0,
    gap: 0,
    high: false,
  };
}

/** Bring the next bundle in at the top (spawnRow, SPAWN_COL); the caller has checked it fits. */
function spawn(s: CargoState) {
  const draw = drawBundle(s.seed, s.bag, isVoyage(s.level));
  s.seed = draw.seed;
  s.bag = draw.bag;
  s.piece = s.next[0];
  s.next = [...s.next.slice(1), draw.piece];
  s.row = spawnRow(s.piece);
  s.col = SPAWN_COL;
  s.clock = 0;
  s.grounded = 0;
  s.resets = 0;
  s.soft = false;
  s.holdUsed = false;
  s.token++;
}

/** Start a timed phase from its first millisecond. */
function begin(s: CargoState, phase: CargoPhase) {
  s.phase = phase;
  s.beat = 0;
  if (beating(phase)) return;
  // Only a breath or clear beat keeps a buffered action or a pending tide.
  s.buffer = null;
  s.tidePending = false;
}
/** End the round in a terminal phase, with every timer and buffer cleared. */
function finishRound(s: CargoState, phase: "over" | "cleared" | "finished") {
  begin(s, phase);
  s.pause = "none";
  s.countdown = 0;
  s.carry = 0;
  s.soft = false;
  s.clock = 0;
  s.grounded = 0;
  s.resets = 0;
}

/**
 * The hold is full. With a heart to spare (or always in Number Voyage, which never loses) a Big
 * Wave Rescue clears the top rows; on the last heart the canoe settles and the round ends.
 */
function fill(s: CargoState) {
  if (!isVoyage(s.level) && s.hearts <= 1) {
    s.hearts = 0;
    begin(s, "settle");
    return;
  }
  if (isVoyage(s.level)) s.helped = true;
  else s.hearts--;
  s.rescues++;
  s.combo = 0;
  // A rescue sends nothing: every parcel in the top rows, and any above the rim, is simply washed away.
  s.board = [...Array(RESCUE_ROWS * COLS).fill(null), ...s.board.slice(RESCUE_ROWS * COLS)];
  s.high = false;
  // Beginning the rescue also cancels any tide row due for this lock.
  begin(s, "rescue");
}

/** A tide row rises: every parcel moves up a row and a row of stuck crates with an open gap comes in at the keel. */
function rise(s: CargoState, rule: TideRule) {
  const positions = COLS - rule.width + 1;
  let gap: number;
  if (rule.shift) gap = (s.gap + SHIFT_STEP) % positions;
  else {
    let n: number;
    [s.seed, n] = nextRandom(s.seed);
    gap = Math.floor(n * positions);
  }
  s.gap = gap;
  s.tides++;
  const row = Array.from({ length: COLS }, (_, c): CargoParcel | null => (c >= gap && c < gap + rule.width ? null : { kind: "crate", value: 1, stuck: true }));
  s.board = [...s.board.slice(COLS), ...row];
  s.high = highWater(s.board);
}

/**
 * A breath or clear beat has ended: a pending tide row rises, then the next bundle appears and runs
 * the buffered action, if any, on its first frame. A tide that would push a rim parcel over the top,
 * or a bundle with no room to appear, fills the hold instead.
 */
function arrive(s: CargoState) {
  if (s.tidePending) {
    s.tidePending = false;
    const rule = tideRule(s.level, s.lines);
    if (rule) {
      // The hold is full, and the rescue cancels the tide, if a parcel on the rim row would go over the
      // top or the lifted stack would leave the next bundle no room. The bundle only reaches rows -1 to
      // 1, so the new keel row does not matter to it.
      const lifted = [...s.board.slice(COLS), ...Array<CargoParcel | null>(COLS).fill(null)];
      if (s.board.slice(0, COLS).some(Boolean) || !fits(lifted, s.next[0], spawnRow(s.next[0]), SPAWN_COL)) return fill(s);
      rise(s, rule);
    }
  }
  if (!fits(s.board, s.next[0], spawnRow(s.next[0]), SPAWN_COL)) return fill(s);
  const buffered = s.buffer;
  spawn(s);
  begin(s, "play");
  if (buffered) Object.assign(s, reduceIn(s, { type: buffered }));
}

/**
 * Settle the active bundle, clear every full row (any number, touching or not) and collapse the
 * rest, ceiling cells included. The hold is full only if a cell is still above the rim after that,
 * so a clear that makes room never fills it. Then the tide count moves on, and the round sails, fills
 * or starts its breath or clear beat.
 */
function lock(s: CargoState, drop: CargoDrop | null) {
  const sum = voyageSum(s.level),
    hold: (CargoParcel | null)[] = [...Array(CEILING * COLS).fill(null), ...s.board];
  for (const [r, c] of cellsAt(s.piece, s.row, s.col)) hold[(r + CEILING) * COLS + c] = { kind: s.piece.kind, value: s.piece.value, stuck: false };
  const rows: number[] = [];
  let freed = 0,
    bonus = 0;
  for (let row = 0; row < ROWS; row++) {
    const line = hold.slice((row + CEILING) * COLS, (row + CEILING + 1) * COLS);
    if (!line.every(Boolean)) continue;
    rows.push(row);
    freed += line.filter((p) => p!.stuck).length;
    if (sum && line.reduce((n, p) => n + p!.value, 0) === sum) bonus++;
  }
  const kept = hold.filter((_, i) => !rows.includes(Math.floor(i / COLS) - CEILING)),
    after = [...Array(rows.length * COLS).fill(null), ...kept],
    combo = rows.length ? s.combo + 1 : 0,
    points = lockPoints(rows.length, bonus, combo);
  s.board = after.slice(CEILING * COLS);
  s.high = highWater(s.board);
  s.loads++;
  s.lines += rows.length;
  s.canoes += rows.length + bonus;
  s.freed += freed;
  s.score = Math.min(SCORE_CAP, s.score + points);
  s.combo = combo;
  s.lastCombo = combo;
  s.bestRows = Math.max(s.bestRows, rows.length);
  s.lastRows = rows;
  s.lastBonus = bonus;
  s.lastPoints = points;
  s.lastDrop = drop;
  // A full row that missed the sum keeps the round from counting as independent learning credit.
  if (sum && bonus < rows.length) s.helped = true;
  s.soft = false;
  s.clock = 0;
  s.grounded = 0;
  s.resets = 0;
  // Tide cadence counts loads, read with this lock's rows and Helper as they are now.
  const rule = tideRule(s.level, s.lines);
  if (!rule) s.sinceTide = 0;
  else if (++s.sinceTide >= tideEvery(rule, s.helper)) {
    s.sinceTide = 0;
    s.tidePending = true;
  }
  const target = cargoTarget(s.level);
  // Sending the target wins even if this lock also left a parcel above the rim.
  if (target !== null && s.canoes >= target) begin(s, "sail");
  else if (after.slice(0, CEILING * COLS).some(Boolean)) fill(s);
  else begin(s, rows.length ? "clear" : "breath");
}

/** A successful move or turn. Only one made while resting restarts the lock delay, at most MAX_LOCK_RESETS times a bundle. */
function moved(before: CargoState, after: CargoState): CargoState {
  if (resting(before) && before.resets < MAX_LOCK_RESETS) {
    after.grounded = 0;
    after.resets = before.resets + 1;
  }
  if (resting(after)) after.clock = 0;
  return after;
}

function reduceIn(s: CargoState, input: CargoInput): CargoState {
  if (cargoDone(s) || !input || typeof input !== "object") return s;
  switch (input.type) {
    case "pause":
      if (s.pause === "paused") return s;
      // A held soft drop is a finger on the hold: pausing lifts it, as a lift would.
      return { ...s, pause: "paused", countdown: 0, carry: 0, soft: false, clock: s.soft ? 0 : s.clock };
    case "resume": {
      if (s.pause !== "paused") return s;
      // A waiting bundle, a rescue, an ending beat or anything in Number Voyage goes straight on; mid-play needs Continue and a count.
      const straight = s.phase === "wait" || s.phase === "rescue" || ending(s.phase) || isVoyage(s.level);
      return { ...s, pause: straight ? "none" : "continue" };
    }
    case "continue":
      if (s.pause === "continue") return { ...s, pause: "count", countdown: 0 };
      // Continue only wakes the waiting bundle; steering starts with the next input.
      if (s.pause === "none" && s.phase === "wait") return { ...s, phase: "play" };
      return s;
    case "finish": {
      if (s.level !== "endless" || ending(s.phase)) return s;
      const next = { ...s };
      finishRound(next, "finished");
      return next;
    }
    case "helper": {
      if (ending(s.phase) || typeof input.value !== "boolean" || input.value === s.helper) return s;
      // A new fall speed restarts the row timer; a shorter lock delay locks on the next tick at the latest.
      const next = { ...s, helper: input.value, helped: s.helped || input.value, clock: 0 };
      next.grounded = Math.min(s.grounded, lockMs(next) - 1);
      if (isVoyage(s.level)) return next;
      // Rescues already used stay spent: switching Helper off after three or more ends the round at once.
      next.hearts = maxHearts(next) - s.rescues;
      if (next.hearts <= 0) {
        next.hearts = 0;
        finishRound(next, "over");
      }
      return next;
    }
  }
  if (s.pause !== "none") return s;
  if (beating(s.phase)) {
    // One action waits for the next bundle; a later one replaces it.
    const t = input.type;
    return t === "left" || t === "right" || t === "rotate" || t === "hold" ? { ...s, buffer: t } : s;
  }
  if (s.phase !== "play") return s;
  switch (input.type) {
    case "soft":
      // Banked gravity time is never spent at soft-drop speed, or the other way round.
      if (typeof input.value !== "boolean" || input.value === s.soft) return s;
      return { ...s, soft: input.value, clock: 0 };
    case "left":
    case "right": {
      const col = s.col + (input.type === "left" ? -1 : 1);
      return fits(s.board, s.piece, s.row, col) ? moved(s, { ...s, col }) : { ...s, bump: s.bump + 1 };
    }
    case "rotate": {
      const piece = { ...s.piece, turn: (s.piece.turn + 1) % 4 };
      for (const [dr, dc] of NUDGES)
        if (fits(s.board, piece, s.row + dr, s.col + dc)) return moved(s, { ...s, piece, row: s.row + dr, col: s.col + dc });
      return { ...s, bump: s.bump + 1 };
    }
    case "drop": {
      const row = landingRow(s),
        next = { ...s, row };
      lock(next, { cells: cellsAt(s.piece, s.row, s.col), distance: row - s.row });
      return next;
    }
    case "hold": {
      if (s.holdUsed) return s;
      const incoming = s.held ? { ...s.held, turn: 0 } : s.next[0];
      // Refused: nothing changes but the bump, so the bundle, its touch and its fall all carry on.
      if (!fits(s.board, incoming, spawnRow(incoming), SPAWN_COL)) return { ...s, bump: s.bump + 1 };
      const next: CargoState = { ...s, held: { ...s.piece, turn: 0 } };
      if (s.held) next.piece = incoming;
      else {
        // The first swap brings the next bundle in early; it is not a load.
        const draw = drawBundle(s.seed, s.bag, isVoyage(s.level));
        next.seed = draw.seed;
        next.bag = draw.bag;
        next.piece = s.next[0];
        next.next = [...s.next.slice(1), draw.piece];
      }
      return { ...next, row: spawnRow(incoming), col: SPAWN_COL, clock: 0, grounded: 0, resets: 0, soft: false, holdUsed: true, token: s.token + 1 };
    }
    default:
      return s;
  }
}

/** One millisecond of the count, a beat, or gravity and lock delay. Mutates `s`. */
function tick(s: CargoState) {
  s.tick++;
  if (s.pause === "count") {
    if (++s.countdown >= COUNT_MS) {
      s.pause = "none";
      s.countdown = 0;
    }
    return;
  }
  if (s.phase === "play") return fall(s);
  if (++s.beat < beatMs(s.phase)) return;
  if (beating(s.phase)) arrive(s);
  else if (s.phase === "rescue") {
    // Rows 0 to 5 are empty, so the next bundle always has room.
    spawn(s);
    begin(s, "wait");
  } else finishRound(s, s.phase === "sail" ? "cleared" : "over");
}
/** One millisecond of gravity and lock delay for the active bundle. */
function fall(s: CargoState) {
  const per = rowClock(s);
  // A Number Voyage bundle waits for the child: no gravity, no lock delay unless they pull it down.
  if (per === null) return;
  if (resting(s)) {
    s.clock = 0;
    s.grounded++;
    if (s.grounded >= lockMs(s)) lock(s, null);
    return;
  }
  // In open air the lock delay starts over, unless the bundle has used all its restarts.
  if (s.resets < MAX_LOCK_RESETS) s.grounded = 0;
  s.clock += CLOCK_PER_TICK;
  if (s.clock >= per) {
    s.row++;
    s.clock -= per;
    if (resting(s)) s.clock = 0;
  }
}

function stepIn(s: CargoState, input: CargoInput, dt: number): CargoState {
  if (input?.type !== "tick") return reduceIn(s, input);
  if (!cargoRunning(s) || !Number.isFinite(dt) || dt <= 0) return s;
  const total = s.carry + Math.min(MAX_STEP_SECONDS, dt),
    ticks = Math.max(0, Math.floor(total * TICKS_PER_SECOND + TICK_SLACK)),
    // The remainder is kept with its sign, so no time is ever thrown away.
    next = { ...s, carry: total - ticks / TICKS_PER_SECOND };
  for (let i = 0; i < ticks && cargoRunning(next); i++) tick(next);
  // Time stops at a wait or the end, and the rest of this step is not kept for later.
  if (!cargoRunning(next)) next.carry = 0;
  return next;
}

export const cargoReduce = (s: CargoState, input: CargoInput) => reduceIn(s, input);
export const cargoStep = (s: CargoState, input: CargoInput, dt: number) => stepIn(s, input, dt);
/** Discrete inputs that arrive together apply strictly in arrival order. */
export const cargoInputs = (s: CargoState, inputs: readonly CargoInput[]) => inputs.reduce(reduceIn, s);
/** One frame: this frame's inputs in arrival order, then its time. */
export const cargoFrame = (s: CargoState, inputs: readonly CargoInput[], dt: number) => stepIn(cargoInputs(s, inputs), { type: "tick" }, dt);

/** Worlds 1 to 6: 1 star for sending the target, 2 with at most one wave rescue, 3 with none. */
export function cargoStars(s: Pick<CargoState, "phase" | "rescues">): 0 | 1 | 2 | 3 {
  if (s.phase !== "cleared") return 0;
  return s.rescues === 0 ? 3 : s.rescues === 1 ? 2 : 1;
}
/**
 * Number Voyage: 1 star for sending the target (a round that needed a "Tide makes room!" wave stays
 * at 1), 2 with at most one row that missed the sum and no wave, 3 when every full row made the sum
 * and no wave came. Helper's hints never change stars.
 */
export function voyageStars(s: Pick<CargoState, "phase" | "rescues" | "level" | "lines" | "canoes">): 0 | 1 | 2 | 3 {
  if (s.phase !== "cleared") return 0;
  if (s.rescues > 0) return 1;
  const missed = voyageMissed(s);
  return missed === 0 ? 3 : missed === 1 ? 2 : 1;
}
export function cargoResult(s: CargoState): (ArcadeResult & { helped: boolean }) | null {
  if (!cargoDone(s)) return null;
  const cleared = s.phase === "cleared",
    voyage = isVoyage(s.level),
    parts = [`${s.canoes} canoe${s.canoes === 1 ? "" : "s"} sailed`];
  if (voyage) {
    const matched = voyageMatched(s);
    parts.push(`${matched} matching sum${matched === 1 ? "" : "s"}`);
  } else {
    parts.push(`${s.rescues} rescue${s.rescues === 1 ? "" : "s"}`);
    // Crates freed are worth a line only where stuck crates came in: opening rows or tide rows.
    if (openingRows(s.level) > 0 || s.tides > 0 || s.freed > 0) parts.push(`${s.freed} crate${s.freed === 1 ? "" : "s"} freed`);
  }
  return {
    cleared,
    outcome: cleared ? "cleared" : s.phase === "finished" ? "stopped" : "game-over",
    stars: voyage ? voyageStars(s) : cargoStars(s),
    score: s.score,
    detail: parts.join(" · "),
    facts: { rows: s.bestRows },
    helped: s.helped,
  };
}

// ---- Validation: refuses anything a real round cannot reach. ----

const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const exact = (v: unknown, keys: readonly string[]): v is Record<string, unknown> =>
  object(v) && Object.keys(v).sort().join() === [...keys].sort().join();
const int = (v: unknown, lo: number, hi: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi;
const count = (v: unknown, max = SCORE_CAP): v is number => int(v, 0, max);

function validPiece(v: unknown, numbered: boolean, turned: boolean): v is CargoPiece {
  return (
    exact(v, ["bundle", "turn", "kind", "value"]) &&
    int(v.bundle, 0, bundles.length - 1) &&
    int(v.turn, 0, turned ? 3 : 0) &&
    cargoKinds.includes(v.kind as CargoKind) &&
    int(v.value, 1, numbered ? 3 : 1)
  );
}
function validParcel(v: unknown, level: CargoLevelId): v is CargoParcel {
  return (
    exact(v, ["kind", "value", "stuck"]) &&
    cargoKinds.includes(v.kind as CargoKind) &&
    int(v.value, 1, isVoyage(level) ? 3 : 1) &&
    typeof v.stuck === "boolean" &&
    // Stuck parcels are always weathered crates, carrying the level's opening number.
    (!v.stuck || (v.kind === "crate" && v.value === openingValue(level)))
  );
}
function validDrop(v: unknown): v is CargoDrop {
  if (v === null) return true;
  if (!exact(v, ["cells", "distance"]) || !count(v.distance, ROWS + CEILING - 1) || !Array.isArray(v.cells)) return false;
  const cells = v.cells as unknown[];
  if (cells.length < 2 || cells.length > 4) return false;
  if (!cells.every((p) => Array.isArray(p) && p.length === 2 && int(p[0], -CEILING, ROWS - 1 - (v.distance as number)) && int(p[1], 0, COLS - 1))) return false;
  return new Set(cells.map((p) => (p as number[]).join())).size === cells.length;
}

export const validCargo3D = (v: unknown): v is CargoState => {
  try {
    return validState(v);
  } catch {
    return false;
  }
};
function validState(v: unknown): v is CargoState {
  if (!exact(v, KEYS) || v.version !== 1 || !validCargoLevel(v.level)) return false;
  const level = v.level as CargoLevelId,
    numbered = isVoyage(level),
    target = cargoTarget(level);
  if (!int(v.seed, 0, 0xffffffff) || typeof v.helper !== "boolean" || typeof v.helped !== "boolean" || (v.helper && !v.helped)) return false;
  if (!PHASES.includes(v.phase as CargoPhase) || !PAUSES.includes(v.pause as CargoPause)) return false;
  if (!int(v.tick, 0, Number.MAX_SAFE_INTEGER) || typeof v.carry !== "number" || !(v.carry > -1e-9 && v.carry < 1 / TICKS_PER_SECOND)) return false;
  // Time left over is kept only while time is running.
  if (!cargoRunning(v as CargoState) && v.carry !== 0) return false;

  // The hold: parcels only, never a full row (a full row always sails at once).
  if (!Array.isArray(v.board) || v.board.length !== COLS * ROWS || !v.board.every((p) => p === null || validParcel(p, level))) return false;
  for (let row = 0; row < ROWS; row++) if (v.board.slice(row * COLS, (row + 1) * COLS).every(Boolean)) return false;

  // Pieces: the bag of six, the queue, the Deck.
  if (!validPiece(v.piece, numbered, true) || !Array.isArray(v.next) || v.next.length !== nextCount(level) || !v.next.every((p) => validPiece(p, numbered, false))) return false;
  if (!(v.held === null || validPiece(v.held, numbered, false)) || typeof v.holdUsed !== "boolean" || (v.holdUsed && v.held === null)) return false;
  if (!Array.isArray(v.bag) || v.bag.length > bundles.length - 1 || new Set(v.bag).size !== v.bag.length || !v.bag.every((b) => int(b, 0, bundles.length - 1))) return false;
  if (!int(v.row, -CEILING, ROWS - 1) || !int(v.col, -3, COLS - 1)) return false;

  // Counts and score.
  const counts = ["loads", "lines", "canoes", "freed", "score", "combo", "lastCombo", "lastBonus", "lastPoints", "bump", "token", "rescues", "tides", "sinceTide"];
  if (!counts.every((k) => count(v[k]))) return false;
  const s = v as CargoState;
  if (!int(s.bestRows, 0, 4) || !Array.isArray(s.lastRows) || !s.lastRows.every((r) => int(r, 0, ROWS - 1))) return false;
  if (s.lastRows.some((r, i) => i > 0 && r <= s.lastRows[i - 1])) return false;
  if (s.lines > s.loads * 4 || s.bestRows > s.lines || s.bestRows < s.lastRows.length || s.freed > s.lines * COLS || s.lastCombo > s.loads) return false;
  if (s.lastBonus > s.lastRows.length || s.canoes < s.lines || s.canoes > s.lines * 2 || (!numbered && (s.canoes !== s.lines || s.lastBonus !== 0))) return false;
  // The last lock's matching rows are among every matching row the round has sailed.
  if (numbered && s.lastBonus > voyageMatched(s)) return false;
  if ((s.lastCombo > 0) !== (s.lastRows.length > 0)) return false;
  // The streak is the last lock's, unless a rescue has since reset it.
  if (s.combo !== s.lastCombo && !(s.combo === 0 && s.rescues > 0)) return false;
  if (s.loads === 0) {
    // Rows sent before any load already break lines ≤ loads × 4 and lastCombo ≤ loads.
    if (s.score || s.lastPoints || s.lastDrop !== null) return false;
  } else if (s.lastPoints !== lockPoints(s.lastRows.length, s.lastBonus, s.lastCombo) || s.score < Math.min(SCORE_CAP, s.loads * 5 + s.lines * 100) || s.score < s.lastPoints) return false;
  if (!validDrop(s.lastDrop)) return false;

  // Phases and their beats.
  const done = cargoDone(s),
    live = s.phase === "play" || s.phase === "wait",
    beat = beating(s.phase),
    sent = target !== null && s.canoes >= target;
  if (!int(s.beat, 0, END_MS - 1) || !int(s.countdown, 0, COUNT_MS - 1)) return false;
  if (live || done ? s.beat !== 0 : s.beat >= beatMs(s.phase)) return false;
  if (s.phase === "breath" && s.lastRows.length > 0) return false;
  // Every beat, rescue and ending comes after a lock.
  if (!live && !done && s.loads === 0) return false;
  if (s.phase === "clear" && s.lastRows.length === 0) return false;
  // The target is won only through the sail beat; nothing ends the round in Number Voyage, and only Endless finishes.
  if (sent !== (s.phase === "sail" || s.phase === "cleared")) return false;
  if ((numbered && (s.phase === "settle" || s.phase === "over")) || (s.phase === "finished" && level !== "endless")) return false;

  // Pause: frozen anywhere the round is on; Continue and the count only back from mid-play, a breath or a clear beat.
  if (done && s.pause !== "none") return false;
  if ((s.pause === "continue" || s.pause === "count") && (numbered || !(s.phase === "play" || beat))) return false;
  if (s.countdown > 0 && s.pause !== "count") return false;

  // The buffer holds one action, only during a breath or clear beat.
  if (!(s.buffer === null || (BUFFERED.includes(s.buffer) && beat))) return false;

  // Hearts: 3 (5 with Helper) less one a rescue; the last one spent only on the way out.
  if (numbered) {
    // A wave or a full row that missed the sum always marks the round helped.
    if (s.hearts !== 0 || ((s.rescues > 0 || voyageMissed(s) > 0) && !s.helped)) return false;
    // The only stuck crates are the opening row's, so no more can have been freed.
    if (s.freed > openingRows(level) * (COLS - OPENING_GAP)) return false;
  } else {
    const left = maxHearts(s) - s.rescues;
    if (!int(s.rescues, 0, HELPER_HEARTS - 1)) return false;
    // Without Helper ever on there are 3 hearts, so at most 2 rescues before the last one ends the round.
    if (s.rescues >= HEARTS && !s.helped) return false;
    if (s.phase === "settle" ? s.hearts !== 0 || left !== 1 : s.phase === "over" ? s.hearts !== 0 || left > 1 : s.hearts !== left || left < 1) return false;
  }
  if ((s.phase === "rescue" || s.phase === "wait") && (s.rescues === 0 || s.combo !== 0)) return false;
  // A rescue leaves the top rows empty, and nothing settles before the waiting bundle moves.
  if ((s.phase === "rescue" || s.phase === "wait") && s.board.slice(0, RESCUE_ROWS * COLS).some(Boolean)) return false;

  // Tides: none before the rule allows them, and a pending row only during a beat, its load count just restarted.
  const rule = tideRule(level, s.lines);
  if (!int(s.gap, 0, COLS - 2) || (s.tides === 0 && s.gap !== 0) || s.tides > s.loads || typeof s.tidePending !== "boolean") return false;
  if (!rule) {
    if (s.tides || s.sinceTide || s.tidePending) return false;
    // Gaps only narrow as Endless goes on, so the last gap also fits the rule in force now.
    // Helper's two extra loads can only have been counted if Helper was on at some point.
  } else if (s.sinceTide >= tideEvery(rule, s.helped) || (s.tides > 0 && s.gap > COLS - rule.width)) return false;
  if (s.tidePending && (!beat || s.sinceTide !== 0)) return false;
  if (s.high !== highWater(s.board)) return false;

  // Piece identity: one per spawn (the first included) and one per successful swap, at most one swap a bundle.
  // A breath, clear, rescue or ending beat comes after a lock and before the next bundle appears.
  const spawned = live ? s.loads + 1 : Math.max(1, s.loads);
  if (s.token < spawned || s.token > 2 * (done ? s.loads + 1 : spawned)) return false;

  // Timers.
  if (!int(s.resets, 0, MAX_LOCK_RESETS) || !int(s.grounded, 0, HELPER_LOCK_MS - 1) || !int(s.clock, 0, Number.MAX_SAFE_INTEGER) || typeof s.soft !== "boolean") return false;
  if (s.phase === "play") {
    if (!fits(s.board, s.piece, s.row, s.col) || s.grounded >= lockMs(s)) return false;
    const per = rowClock(s);
    if (resting(s)) {
      if (s.clock !== 0) return false;
    } else {
      if (per === null ? s.clock !== 0 : s.clock >= per) return false;
      // In open air the lock delay is at zero unless every restart is spent.
      if (s.resets < MAX_LOCK_RESETS && s.grounded !== 0) return false;
    }
    // Paused, waiting for Continue or counting, no finger holds a soft drop.
    if (s.soft && s.pause !== "none") return false;
  } else if (s.soft || s.clock !== 0 || s.grounded !== 0 || s.resets !== 0) return false;
  // The waiting bundle sits unturned where it appeared, and has not used the Deck. It fits there, as
  // rows 0 to 5 are empty.
  if (s.phase === "wait" && (s.row !== spawnRow(s.piece) || s.col !== SPAWN_COL || s.piece.turn !== 0 || s.holdUsed)) return false;
  return true;
}

export const cargo3DEngine = {
  create: createCargo3D,
  step: cargoStep,
  reduce: cargoReduce,
  result: cargoResult,
  validate: validCargo3D,
};
