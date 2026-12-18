/**
 * Number Voyage's shared pure helpers (spec: "Number Voyage", "Helper in Number Voyage"; issue CC1.13).
 *
 * `cargoRowPreview` is the live row-sum readout: it projects where the active bundle lands, exactly as
 * a drop would (`landingRow`), and reads the rows it touches. `cargoHint` is Helper's lantern shimmer:
 * one placement the child can reach with turns and slides that makes the sum or works toward it. Both
 * read the round only, change nothing and use the engine's own rules, so the 3D view, the rules and
 * the planning bot all agree. The bot scores a Number Voyage hold with `voyageHoldScore`, the same
 * measure the hint uses.
 */
import { cargoReduce, cellsAt, landingRow, type CargoBuffered, type CargoParcel, type CargoPiece, type CargoState } from "./engine";
import { voyageSum } from "./pace";
import { COLS, ROWS } from "./tuning";

type Board = readonly (CargoParcel | null)[];

/** One hold row as the preview reads it, with the active bundle's parcels in place where it would land. */
export type CargoRowPreview = {
  /** Hold row, 0 at the rim. */
  row: number;
  /** The row's numbers from left to right, empty cells left out. */
  values: number[];
  sum: number;
  /** Empty cells left in the row. */
  missing: number;
  /** The bundle fills the row, so it sails. */
  complete: boolean;
  /** Canoes the row sails: 2 when a full row makes the level's sum, 1 for any other full row, 0 if it is not full. */
  canoes: number;
  /** A full row that makes the level's sum. */
  match: boolean;
};

/**
 * The rows the active bundle will complete where it would land (up to 4), with their sums and canoes.
 * When it completes none, the rows it touches, with their running totals and spaces left. Parcels that
 * would sit above the rim are left out, as they are when the bundle locks. Empty outside play and the
 * wait for Continue, when no bundle is there to place.
 */
export function cargoRowPreview(s: Pick<CargoState, "phase" | "level" | "board" | "piece" | "row" | "col">): CargoRowPreview[] {
  if (s.phase !== "play" && s.phase !== "wait") return [];
  const target = voyageSum(s.level),
    board = [...s.board],
    touched = new Set<number>();
  for (const [r, c] of cellsAt(s.piece, landingRow(s), s.col)) {
    if (r < 0) continue;
    board[r * COLS + c] = { kind: s.piece.kind, value: s.piece.value, stuck: false };
    touched.add(r);
  }
  const rows = [...touched]
    .sort((a, z) => a - z)
    .map((row): CargoRowPreview => {
      const values = board.slice(row * COLS, (row + 1) * COLS).flatMap((p) => (p ? [p.value] : [])),
        sum = values.reduce((n, v) => n + v, 0),
        complete = values.length === COLS,
        match = complete && target > 0 && sum === target;
      return { row, values, sum, missing: COLS - values.length, complete, canoes: complete ? (match ? 2 : 1) : 0, match };
    });
  const complete = rows.filter((r) => r.complete);
  return complete.length ? complete : rows;
}

/** A row with `sum` so far and `empty` cells left can still make `target`: each cell left adds 1 to 3. */
export const reachable = (sum: number, empty: number, target: number) => empty > 0 && sum + empty <= target && target <= sum + 3 * empty;

/** Never-full rows that can no longer make the sum fill the hold, so each one costs this much. */
const DEAD_ROW = 2.5;

/**
 * How healthy a Number Voyage hold is for making the sum `target`, higher is better. A row that can
 * no longer make the sum ("dead") costs a little and must never be filled, while a row that still can
 * earns credit for every parcel already in it. Holes under a parcel cost only in rows that can still
 * make the sum, because a dead row is safer sealed. Height, the tallest column and an uneven top cost
 * as they do in the other worlds.
 */
export function voyageHoldScore(board: Board, target: number): number {
  let score = 0,
    total = 0,
    bump = 0,
    tallest = 0,
    prev = -1;
  const tops: number[] = [];
  for (let c = 0; c < COLS; c++) {
    let top = ROWS;
    for (let r = 0; r < ROWS; r++)
      if (board[r * COLS + c]) {
        top = r;
        break;
      }
    tops.push(top);
    const h = ROWS - top;
    total += h;
    tallest = Math.max(tallest, h);
    if (prev >= 0) bump += Math.abs(h - prev);
    prev = h;
  }
  for (let r = 0; r < ROWS; r++) {
    let filled = 0,
      sum = 0;
    for (let c = 0; c < COLS; c++) {
      const p = board[r * COLS + c];
      if (p) {
        filled++;
        sum += p.value;
      }
    }
    if (!filled) continue;
    if (!reachable(sum, COLS - filled, target)) {
      score -= DEAD_ROW;
      continue;
    }
    score += 0.35 * filled;
    // A hole in a row that can still make the sum is hard to fill: the parcel above blocks a straight drop.
    for (let c = 0; c < COLS; c++) if (!board[r * COLS + c] && tops[c] < r) score -= 3;
  }
  score -= 0.45 * total + 0.2 * bump;
  if (tallest > 8) score -= (tallest - 8) * 4;
  return score;
}

/** Place a bundle straight down at a box position and clear full rows, reading Number Voyage's sums; null if a parcel would stay above the rim. */
export function placeVoyage(board: Board, piece: Pick<CargoPiece, "bundle" | "turn" | "value">, row: number, col: number, target: number, fits: (b: Board, p: Pick<CargoPiece, "bundle" | "turn">, row: number, col: number) => boolean): { board: Board; lines: number; matched: number } | null {
  while (fits(board, piece, row + 1, col)) row++;
  const hold: (CargoParcel | null)[] = [...board];
  for (const [r, c] of cellsAt(piece, row, col)) {
    if (r < 0) return null;
    hold[r * COLS + c] = { kind: "crate", value: piece.value, stuck: false };
  }
  const kept: (CargoParcel | null)[] = [];
  let lines = 0,
    matched = 0;
  for (let r = 0; r < ROWS; r++) {
    const line = hold.slice(r * COLS, (r + 1) * COLS);
    if (line.every(Boolean)) {
      lines++;
      if (line.reduce((n, p) => n + p!.value, 0) === target) matched++;
    } else kept.push(...line);
  }
  return { board: [...Array<CargoParcel | null>(lines * COLS).fill(null), ...kept], lines, matched };
}

/** One way to place the active bundle: the turns and slides that reach it, where it lands, and the round right after it is dropped there. */
export type VoyagePlacement = { actions: CargoBuffered[]; turn: number; row: number; col: number; after: CargoState };

/**
 * Every placement the active bundle can reach from where it is: some quarter turns, then slides (or
 * slides, then turns), then a drop, each played through the engine's own rules, nudges included. A
 * Number Voyage bundle never falls by itself, so how long the child takes does not matter.
 */
export function voyagePlacements(s: CargoState): VoyagePlacement[] {
  const start: CargoState = s.phase === "wait" ? { ...s, phase: "play" } : s,
    out = new Map<string, VoyagePlacement>();
  if (start.phase !== "play" || start.pause !== "none") return [];
  const steer = (actions: CargoBuffered[]): CargoState | null => {
    let x = start;
    for (const a of actions) {
      const next = cargoReduce(x, { type: a });
      if (next.bump !== x.bump || next.token !== x.token) return null;
      x = next;
    }
    return x;
  };
  const slides = (n: number): CargoBuffered[] => Array<CargoBuffered>(Math.abs(n)).fill(n < 0 ? "left" : "right");
  for (let turns = 0; turns < 4; turns++) {
    const turning = Array<CargoBuffered>(turns).fill("rotate");
    for (let shift = -COLS; shift <= COLS; shift++)
      for (const actions of turns && shift ? [[...turning, ...slides(shift)], [...slides(shift), ...turning]] : [[...turning, ...slides(shift)]]) {
        const at = steer(actions);
        if (!at) continue;
        const key = `${at.piece.turn}|${at.col}|${landingRow(at)}`;
        if (out.has(key) && out.get(key)!.actions.length <= actions.length) continue;
        out.set(key, { actions, turn: at.piece.turn, row: landingRow(at), col: at.col, after: cargoReduce(at, { type: "drop" }) });
      }
  }
  return [...out.values()];
}

/** Rows a drop filled that missed the level's sum: never allowed in a hint or in the bot's three-star play. */
export const missedBy = (before: Pick<CargoState, "lines" | "canoes">, after: Pick<CargoState, "lines" | "canoes">) =>
  after.lines - before.lines - (after.canoes - before.canoes - (after.lines - before.lines));

/** Helper's hint: where to place the active bundle, the moves that get it there, and the hold cells the shimmer lights. */
export type CargoHint = {
  turn: number;
  col: number;
  /** The row the bundle's turning box lands on. */
  row: number;
  /** The hold cells the bundle fills there. */
  cells: [number, number][];
  /** Quarter turns and slides from where the bundle is now, before the drop. */
  actions: CargoBuffered[];
  /** Full rows it makes the sum with. */
  matches: number;
  /**
   * It makes the sum, or every row it touches can still make the sum. False only when no placement
   * can: then the hint is the spot that spoils the hold least.
   */
  advances: boolean;
};

/**
 * Helper's hint for a Number Voyage bundle (spec: "Helper in Number Voyage"): the reachable
 * placement that fills the most rows making the sum; failing that, one where every row it touches can
 * still make the sum; failing that, the least harmful spot. It never fills a row that misses the sum
 * and never fills the hold. Ties go to the healthiest hold (`voyageHoldScore`), then the fewest moves.
 * Null outside Number Voyage, when no bundle is in play, or when every placement would miss a sum or
 * fill the hold. It reads the round and changes nothing, so it cannot change stars.
 */
export function cargoHint(s: CargoState): CargoHint | null {
  const target = voyageSum(s.level);
  if (!target) return null;
  let best: { hint: CargoHint; rank: number[] } | null = null;
  for (const p of voyagePlacements(s)) {
    const after = p.after;
    if (after.phase === "rescue" || missedBy(s, after) > 0) continue;
    const matches = after.canoes - s.canoes - (after.lines - s.lines),
      cells = cellsAt({ bundle: s.piece.bundle, turn: p.turn }, p.row, p.col).map(([r, c]) => [r, c] as [number, number]),
      touched = new Set(cells.map(([r]) => r)),
      advances = matches > 0 || [...touched].every((r) => rowStillMakes(s.board, cells, r, s.piece.value, target)),
      rank = [matches, advances ? 1 : 0, voyageHoldScore(after.board, target), -p.actions.length];
    if (!best || better(rank, best.rank)) best = { hint: { turn: p.turn, col: p.col, row: p.row, cells, actions: p.actions, matches, advances }, rank };
  }
  return best?.hint ?? null;
}

/** Whether row `r`, with the bundle's cells added, is full and makes the sum, or still can. */
function rowStillMakes(board: Board, cells: readonly (readonly [number, number])[], r: number, value: number, target: number): boolean {
  if (r < 0) return false;
  let filled = 0,
    sum = 0;
  for (let c = 0; c < COLS; c++) {
    const p = board[r * COLS + c];
    if (p) {
      filled++;
      sum += p.value;
    }
  }
  for (const [y] of cells)
    if (y === r) {
      filled++;
      sum += value;
    }
  return filled === COLS ? sum === target : reachable(sum, COLS - filled, target);
}

function better(a: readonly number[], b: readonly number[]): boolean {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}
