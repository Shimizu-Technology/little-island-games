/**
 * Canoe Cargo's core rules as a pure engine (spec: "Our own shapes", "Controls, landing feel and
 * clear choreography", "Goals, score, saves and dares"; issue CC1.02).
 *
 * Seam: create, step, reduce, result, validate, the same as Crab Crossing's. No clock, no
 * Math.random: time comes in through `step` and is simulated in whole ticks of 1 ms (tuning.ts),
 * so how the caller cuts time into steps never changes the round.
 *
 * Not here yet, and added as new phases and keys without reshaping these: the landing breath and
 * clear beat with their one-action buffer, tide rows, hearts and Big Wave Rescue, Pause, the
 * settle beats, canoe targets and stars. Until hearts arrive, a full hold ends the round ("over").
 * Today's 2D Canoe Cargo (../engine.ts) is separate and unchanged.
 */
import type { ArcadeResult } from "../../../types";
import { bundleCells, bundles, cargoKinds, drawBundle, NUDGES, type CargoKind, type CargoPiece, type Cell } from "./bundles";
import { fallMs, isVoyage, validCargoLevel, voyageSum, type CargoLevelId } from "./pace";
import {
  CEILING,
  CLOCK_PER_TICK,
  COLS,
  HELPER_FALL_NUMERATOR,
  HELPER_LOCK_MS,
  HELPER_SOFT_MS,
  LOCK_MS,
  MAX_LOCK_RESETS,
  MAX_STEP_SECONDS,
  NEXT_ENDLESS,
  NEXT_LEVEL,
  ROWS,
  SCORE_CAP,
  SOFT_MS,
  SPAWN_COL,
  SPAWN_ROW,
  TICK_SLACK,
  TICKS_PER_SECOND,
} from "./tuning";

export { bundleCells, bundles, type CargoKind, type CargoPiece, type Cell };

export type CargoParcel = { kind: CargoKind; value: number; stuck: boolean };
export type CargoPhase = "play" | "over";
/** Where a hard-dropped bundle started and how far it fell: the sea-foam wake above where it landed. */
export type CargoDrop = { cells: Cell[]; distance: number };
export type CargoState = {
  version: 1;
  level: CargoLevelId;
  seed: number;
  helper: boolean;
  /** Helper was on at some point this round; never cleared. */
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
};
export type CargoInput =
  | { type: "tick" }
  | { type: "left" | "right" | "rotate" | "drop" | "hold" }
  | { type: "soft"; value: boolean }
  | { type: "helper"; value: boolean };

const KEYS = [
  "version", "level", "seed", "helper", "helped", "phase", "tick", "carry", "board", "piece", "row", "col", "next", "bag", "held", "holdUsed",
  "clock", "grounded", "resets", "soft", "token", "loads", "lines", "canoes", "freed", "score", "combo", "bestRows", "lastRows", "lastBonus",
  "lastPoints", "bump", "lastDrop",
];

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
    board: Array(COLS * ROWS).fill(null),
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
  };
}

/** Bring the next bundle in at the top (spawnRow, SPAWN_COL). A bundle that cannot fit there fills the hold. */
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
  if (!fits(s.board, s.piece, s.row, s.col)) end(s);
}
/** The hold is full. Until hearts and Big Wave Rescue arrive, that ends the round. */
function end(s: CargoState) {
  s.phase = "over";
  s.carry = 0;
}

/**
 * Settle the active bundle, clear every full row (any number, touching or not) and collapse the
 * rest, ceiling cells included. The hold is full only if a cell is still above the rim after that,
 * so a clear that makes room never fills it.
 */
function lock(s: CargoState, drop: CargoDrop | null) {
  const target = voyageSum(s.level),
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
    if (target && line.reduce((n, p) => n + p!.value, 0) === target) bonus++;
  }
  const kept = hold.filter((_, i) => !rows.includes(Math.floor(i / COLS) - CEILING)),
    after = [...Array(rows.length * COLS).fill(null), ...kept],
    combo = rows.length ? s.combo + 1 : 0,
    points = lockPoints(rows.length, bonus, combo);
  s.board = after.slice(CEILING * COLS);
  s.loads++;
  s.lines += rows.length;
  s.canoes += rows.length + bonus;
  s.freed += freed;
  s.score = Math.min(SCORE_CAP, s.score + points);
  s.combo = combo;
  s.bestRows = Math.max(s.bestRows, rows.length);
  s.lastRows = rows;
  s.lastBonus = bonus;
  s.lastPoints = points;
  s.lastDrop = drop;
  s.soft = false;
  s.clock = 0;
  s.grounded = 0;
  s.resets = 0;
  if (after.slice(0, CEILING * COLS).some(Boolean)) end(s);
  else spawn(s);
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
  if (s.phase !== "play" || !input || typeof input !== "object") return s;
  switch (input.type) {
    case "helper": {
      if (typeof input.value !== "boolean" || input.value === s.helper) return s;
      // A new fall speed restarts the row timer; a shorter lock delay locks on the next tick at the latest.
      const next = { ...s, helper: input.value, helped: s.helped || input.value, clock: 0 };
      return { ...next, grounded: Math.min(s.grounded, lockMs(next) - 1) };
    }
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

/** One millisecond of gravity and lock delay. Mutates `s`. */
function tick(s: CargoState) {
  s.tick++;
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
  if (s.phase !== "play" || !Number.isFinite(dt) || dt <= 0) return s;
  const total = s.carry + Math.min(MAX_STEP_SECONDS, dt),
    ticks = Math.max(0, Math.floor(total * TICKS_PER_SECOND + TICK_SLACK)),
    // The remainder is kept with its sign, so no time is ever thrown away.
    next = { ...s, carry: total - ticks / TICKS_PER_SECOND };
  for (let i = 0; i < ticks && next.phase === "play"; i++) tick(next);
  if (next.phase !== "play") next.carry = 0;
  return next;
}

export const cargoReduce = (s: CargoState, input: CargoInput) => reduceIn(s, input);
export const cargoStep = (s: CargoState, input: CargoInput, dt: number) => stepIn(s, input, dt);
/** Discrete inputs that arrive together apply strictly in arrival order. */
export const cargoInputs = (s: CargoState, inputs: readonly CargoInput[]) => inputs.reduce(reduceIn, s);
/** One frame: this frame's inputs in arrival order, then its time. */
export const cargoFrame = (s: CargoState, inputs: readonly CargoInput[], dt: number) => stepIn(cargoInputs(s, inputs), { type: "tick" }, dt);

export function cargoResult(s: CargoState): ArcadeResult | null {
  if (s.phase === "play") return null;
  return {
    cleared: false,
    outcome: "game-over",
    stars: 0,
    score: s.score,
    detail: `${s.canoes} canoes sailed · ${s.loads} loads packed.`,
    facts: { rows: s.bestRows },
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
function validParcel(v: unknown, numbered: boolean): v is CargoParcel {
  return (
    exact(v, ["kind", "value", "stuck"]) &&
    cargoKinds.includes(v.kind as CargoKind) &&
    int(v.value, 1, numbered ? 3 : 1) &&
    typeof v.stuck === "boolean" &&
    // Stuck parcels are always weathered crates.
    (!v.stuck || v.kind === "crate")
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
    numbered = isVoyage(level);
  if (!int(v.seed, 0, 0xffffffff) || typeof v.helper !== "boolean" || typeof v.helped !== "boolean" || (v.helper && !v.helped)) return false;
  if (v.phase !== "play" && v.phase !== "over") return false;
  if (!int(v.tick, 0, Number.MAX_SAFE_INTEGER) || typeof v.carry !== "number" || !(v.carry > -1e-9 && v.carry < 1 / TICKS_PER_SECOND)) return false;
  if (v.phase !== "play" && v.carry !== 0) return false;

  // The hold: parcels only, never a full row (a full row always sails at once).
  if (!Array.isArray(v.board) || v.board.length !== COLS * ROWS || !v.board.every((p) => p === null || validParcel(p, numbered))) return false;
  for (let row = 0; row < ROWS; row++) if (v.board.slice(row * COLS, (row + 1) * COLS).every(Boolean)) return false;

  // Pieces: the bag of six, the queue, the Deck.
  if (!validPiece(v.piece, numbered, true) || !Array.isArray(v.next) || v.next.length !== nextCount(level) || !v.next.every((p) => validPiece(p, numbered, false))) return false;
  if (!(v.held === null || validPiece(v.held, numbered, false)) || typeof v.holdUsed !== "boolean" || (v.holdUsed && v.held === null)) return false;
  if (!Array.isArray(v.bag) || v.bag.length > bundles.length - 1 || new Set(v.bag).size !== v.bag.length || !v.bag.every((b) => int(b, 0, bundles.length - 1))) return false;
  if (!int(v.row, -CEILING, ROWS - 1) || !int(v.col, -3, COLS - 1)) return false;

  // Counts and score.
  if (!["loads", "lines", "canoes", "freed", "score", "combo", "lastBonus", "lastPoints", "bump", "token"].every((k) => count(v[k]))) return false;
  const s = v as CargoState;
  if (!int(s.bestRows, 0, 4) || !Array.isArray(s.lastRows) || !s.lastRows.every((r) => int(r, 0, ROWS - 1))) return false;
  if (s.lastRows.some((r, i) => i > 0 && r <= s.lastRows[i - 1])) return false;
  if (s.lines > s.loads * 4 || s.bestRows > s.lines || s.bestRows < s.lastRows.length || s.freed > s.lines * COLS || s.combo > s.loads) return false;
  if (s.lastBonus > s.lastRows.length || s.canoes < s.lines || s.canoes > s.lines * 2 || (!numbered && (s.canoes !== s.lines || s.lastBonus !== 0))) return false;
  if ((s.combo > 0) !== (s.lastRows.length > 0)) return false;
  if (s.loads === 0) {
    if (s.lines || s.score || s.lastPoints || s.lastRows.length || s.lastDrop !== null) return false;
  } else if (s.lastPoints !== lockPoints(s.lastRows.length, s.lastBonus, s.combo) || s.score < Math.min(SCORE_CAP, s.loads * 5 + s.lines * 100) || s.score < s.lastPoints) return false;
  if (!validDrop(s.lastDrop)) return false;

  // Piece identity: one per spawn (the first included) and one per successful swap, at most one swap a bundle.
  if (s.token < Math.max(1, s.loads) || s.token > 2 * (s.loads + 1) || (s.phase === "play" && s.token < s.loads + 1)) return false;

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
  } else if (s.soft || s.clock !== 0 || s.grounded !== 0 || s.resets !== 0) return false;
  return true;
}

export const cargo3DEngine = {
  create: createCargo3D,
  step: cargoStep,
  reduce: cargoReduce,
  result: cargoResult,
  validate: validCargo3D,
};
