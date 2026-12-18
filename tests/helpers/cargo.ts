import { cargoDone, cargoFrame, cargoReduce, cargoStep, createCargo3D, highWater, spawnRow, type CargoInput, type CargoParcel, type CargoPiece, type CargoState } from "../../src/arcade/games/canoe-cargo/cargo/engine";
import type { CargoLevelId } from "../../src/arcade/games/canoe-cargo/cargo/pace";
import { COLS, ROWS } from "../../src/arcade/games/canoe-cargo/cargo/tuning";

export const clone = (s: CargoState): CargoState => JSON.parse(JSON.stringify(s));
export const parcel = (stuck = false, value = 1): CargoParcel => ({ kind: stuck ? "crate" : "fish", value, stuck });
export const idx = (row: number, col: number) => row * COLS + col;

/**
 * A hold drawn as text, bottom rows last: `#` a parcel, `x` a stuck crate, `.` empty. Shorter
 * pictures fill the bottom rows.
 */
export function holdOf(...lines: string[]): (CargoParcel | null)[] {
  const board: (CargoParcel | null)[] = Array(COLS * ROWS).fill(null),
    top = ROWS - lines.length;
  lines.forEach((line, i) => [...line].forEach((ch, c) => (board[idx(top + i, c)] = ch === "#" ? parcel() : ch === "x" ? parcel(true) : null)));
  return board;
}

/** A position set up by hand: a real start with a chosen hold and active bundle. */
export function position(opts: { level?: CargoLevelId; seed?: number; helper?: boolean; board?: (CargoParcel | null)[]; piece?: Partial<CargoPiece>; row?: number; col?: number }): CargoState {
  const s = createCargo3D(opts.level ?? "w1-1", opts.seed ?? 7, opts.helper ?? false),
    piece = { ...s.piece, ...opts.piece },
    board = opts.board ?? s.board;
  return {
    ...s,
    board,
    high: highWater(board),
    piece,
    row: opts.row ?? spawnRow(piece),
    col: opts.col ?? s.col,
  };
}

/**
 * A fresh Endless round moved on to `rows` rows already sent, as a real round could stand: enough
 * loads for the rows (at most four a load) and the least score they could have earned.
 */
export function endlessAt(rows: number, seed = 7, helper = false): CargoState {
  const s = createCargo3D("endless", seed, helper),
    loads = Math.ceil(rows / 4);
  return { ...s, lines: rows, canoes: rows, loads, bestRows: Math.min(4, rows), score: loads * 5 + rows * 100, lastPoints: 5, token: loads + 1 };
}

/** Run whole milliseconds at a steady 1 ms step. */
export function run(s: CargoState, ms: number): CargoState {
  for (let i = 0; i < ms && !cargoDone(s); i++) s = cargoStep(s, { type: "tick" }, 0.001);
  return s;
}
/** Run a breath or clear beat out, 1 ms at a time, until the next bundle is in play (or the round moves elsewhere). */
export function land(s: CargoState): CargoState {
  while (s.phase === "breath" || s.phase === "clear") s = cargoStep(s, { type: "tick" }, 0.001);
  return s;
}
/** Hard-drop the active bundle and run its beat out. */
export const drop = (s: CargoState) => land(cargoReduce(s, { type: "drop" }));
/** Milliseconds until `done` holds, stepping 1 ms at a time (or -1 after `limit`). */
export function msUntil(s: CargoState, done: (s: CargoState) => boolean, limit = 60000): { ms: number; state: CargoState } {
  for (let ms = 1; ms <= limit; ms++) {
    s = cargoStep(s, { type: "tick" }, 0.001);
    if (done(s)) return { ms, state: s };
  }
  return { ms: -1, state: s };
}
export const press = (s: CargoState, ...inputs: CargoInput[]) => inputs.reduce(cargoReduce, s);
export const cells = (board: readonly (CargoParcel | null)[]) =>
  board.flatMap((p, i) => (p ? [[Math.floor(i / COLS), i % COLS] as [number, number]] : []));

/** Small seeded generator for test scripts. */
export function rng(seed: number) {
  let x = seed >>> 0 || 1;
  const next = () => {
    x ^= x << 13;
    x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5;
    x >>>= 0;
    return x / 0x100000000;
  };
  return { next, int: (n: number) => Math.floor(next() * n), pick: <T>(a: readonly T[]) => a[Math.floor(next() * a.length)] };
}

export type Timed = { at: number; input: CargoInput };
/**
 * A random input script: times in whole ms, inputs a child could send. With `breaks`, it also
 * pauses, resumes and chooses Continue, so rescue waits and the 3, 2, 1 count come into play.
 */
export function script(seed: number, length: number, spanMs: number, breaks = false): Timed[] {
  const r = rng(seed),
    out: Timed[] = [];
  let at = 0;
  for (let i = 0; i < length; i++) {
    at += r.int(Math.max(1, Math.floor(spanMs / length)) * 2);
    const roll = r.next();
    const input: CargoInput =
      roll < 0.25 ? { type: "left" } : roll < 0.5 ? { type: "right" } : roll < 0.68 ? { type: "rotate" } : roll < 0.74 ? { type: "drop" } : roll < 0.8 ? { type: "hold" } : roll < 0.95 ? { type: "soft", value: r.next() < 0.5 } : { type: "helper", value: r.next() < 0.5 };
    out.push({ at, input });
    if (!breaks) continue;
    // Every few inputs: Continue (which also wakes a rescue wait), and now and then a pause and a resume.
    if (r.next() < 0.3) out.push({ at, input: { type: "continue" } });
    if (r.next() < 0.08) out.push({ at, input: { type: "pause" } }, { at: at + 1 + r.int(400), input: { type: "resume" } });
  }
  return out.sort((a, z) => a.at - z.at);
}

/** Play a script, cutting the time between inputs with `slice` (seconds for the next piece of a gap). */
export function playScript(start: CargoState, timed: Timed[], endMs: number, slice: (left: number, i: number) => number): CargoState {
  let s = start,
    now = 0,
    n = 0;
  const advance = (to: number) => {
    let left = (to - now) / 1000;
    while (left > 1e-12 && !cargoDone(s)) {
      const dt = Math.min(left, slice(left, n++));
      s = cargoStep(s, { type: "tick" }, dt);
      left -= dt;
    }
    now = to;
  };
  let i = 0;
  while (i < timed.length) {
    const at = timed[i].at;
    advance(at);
    const batch: CargoInput[] = [];
    while (i < timed.length && timed[i].at === at) batch.push(timed[i++].input);
    s = cargoFrame(s, batch, 0);
  }
  advance(endMs);
  return s;
}

/** Holes (empty cells under a parcel) and the tallest column: lower is a tidier hold. */
function mess(board: readonly (CargoParcel | null)[]) {
  let holes = 0,
    top = ROWS;
  for (let c = 0; c < COLS; c++) {
    let seen = false;
    for (let r = 0; r < ROWS; r++) {
      if (board[r * COLS + c]) {
        if (!seen) top = Math.min(top, r);
        seen = true;
      } else if (seen) holes++;
    }
  }
  return holes * 4 + (ROWS - top);
}
/** The inputs a tidy player would send for the active bundle: turns, slides, then a drop. */
export function tidyMoves(s: CargoState): CargoInput[] {
  let best: { inputs: CargoInput[]; score: number } | null = null;
  for (let turns = 0; turns < 4; turns++)
    for (let shift = -5; shift <= 5; shift++) {
      const inputs: CargoInput[] = [...Array(turns).fill({ type: "rotate" }), ...Array(Math.abs(shift)).fill({ type: shift < 0 ? "left" : "right" })];
      const placed = inputs.reduce(cargoReduce, s);
      if (placed.bump !== s.bump) continue;
      const dropped = cargoReduce(placed, { type: "drop" }),
        score = (dropped.lines - s.lines) * 20 - mess(dropped.board) - (dropped.rescues > s.rescues || dropped.phase === "settle" ? 1000 : 0);
      if (!best || score > best.score) best = { inputs: [...inputs, { type: "drop" }], score };
    }
  return best?.inputs ?? [{ type: "drop" }];
}

/** Stand a straight bundle (Twin Crate, Bamboo Plank or Canoe Mast) upright and drop it down column `col`. */
export function dropUpright(s: CargoState, bundle: 0 | 1 | 4, col: number): CargoState {
  return cargoReduce({ ...s, piece: { ...s.piece, bundle, turn: 1 }, col: col - (bundle === 4 ? 2 : 1), row: 0 }, { type: "drop" });
}
