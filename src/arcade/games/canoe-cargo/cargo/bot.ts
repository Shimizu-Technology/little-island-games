/**
 * The planning bot (spec: "Fairness and certification"; issue CC1.04). It plays the real pure engine
 * the way a careful child does.
 *
 * What it reads is only what a child can see: the hold, the active bundle where it is, the Next
 * previews, the Deck, and the round's public numbers (level, Helper, rows and canoes sent, the best
 * multi-row send so far). `sightOf` removes the seed and the open bag before the planner sees the
 * round, so the planner cannot read either one, and no bundle beyond the previews is ever known.
 *
 * How it plays: when a bundle appears it waits REACTION_MS (0.35 s), then sends its turns, slides
 * and drop one at a time, at least ACTION_MS (0.25 s) apart, so never more than 4 actions a second.
 * It commits to the whole plan from what it saw when the bundle appeared. A Deck swap brings a new
 * bundle, and the bot waits its reaction time again before steering that one. It chooses Continue
 * after a Big Wave Rescue, and the reaction time starts again from that moment.
 *
 * How it plans: every candidate (turns then slides, or slides then turns, then a drop) is played
 * out through the real engine from the bundle's first frame on a blind copy of the round, with the
 * same timing the bot will use, so wall nudges, gravity and the lock delay are exactly the game's.
 * A candidate is kept only if every action succeeds and the bundle is still in play when the drop
 * comes. The board each one leaves is scored with one look ahead at the first Next preview.
 *
 * In Number Voyage (CC1.13) it plays for three stars: it never fills a row that misses the sum, and it
 * scores each hold with Helper's own measure (voyage.ts `voyageHoldScore`), reading the numbers on the
 * active bundle, the Next previews and the Deck, as a child can.
 */
import { BREATH_MS, CLEAR_MS, COLS, END_MS, RESCUE_MS, ROWS, SPAWN_COL } from "./tuning";
import { cargoDone, cargoReduce, cargoStep, fits, spawnRow, type CargoBuffered, type CargoInput, type CargoParcel, type CargoPiece, type CargoState } from "./engine";
import { bundleCells } from "./bundles";
import { voyageSum } from "./pace";
import { missedBy, placeVoyage, voyageHoldScore } from "./voyage";

/** A child's reaction time after a bundle appears, in milliseconds. */
export const REACTION_MS = 350;
/** The shortest time between two actions: at most 4 actions a second. */
export const ACTION_MS = 250;

/** One of the inputs the bot sends: a turn, a slide, a Deck press, a drop, or Continue after a rescue. */
export type BotAction = CargoBuffered | "drop" | "continue";
/** One recorded input: the engine millisecond it was sent on, and the action. */
export type BotInput = readonly [tick: number, action: BotAction];
/** The engine seam the bot drives, so tests can hand it a deliberately broken engine. */
export type CargoEngine = {
  step: (s: CargoState, input: CargoInput, dt: number) => CargoState;
  reduce: (s: CargoState, input: CargoInput) => CargoState;
};
export const realEngine: CargoEngine = { step: cargoStep, reduce: cargoReduce };

/** The round as a child sees it: everything but the seed and the open bag. */
export type CargoSight = Omit<CargoState, "seed" | "bag">;
export function sightOf(s: CargoState): CargoSight {
  const { seed: _seed, bag: _bag, ...sight } = s;
  return sight;
}

/**
 * What the bot is trying to do beyond clearing the level. `rows` is a dare to send at least that many
 * rows with one bundle: until it has, the bot keeps the right-hand column open and avoids single
 * rows. `pileUp` makes it spoil the hold on purpose to force a Big Wave Rescue: it places each bundle
 * where it sends no row and leaves the hold worst, choosing a placement that fills the hold as soon
 * as there is one. `letFall` makes it leave a placed bundle to fall and lock by itself instead of
 * dropping it.
 */
export type BotGoal = {
  rows?: number;
  until?: (s: CargoState) => boolean;
  pileUp?: (s: CargoSight) => boolean;
  letFall?: (s: CargoSight) => boolean;
};

/** The time left in a breath, clear, rescue or ending beat, in milliseconds. */
export function beatLeft(s: Pick<CargoState, "phase" | "beat">): number {
  const length = s.phase === "breath" ? BREATH_MS : s.phase === "clear" ? CLEAR_MS : s.phase === "rescue" ? RESCUE_MS : END_MS;
  return length - s.beat;
}

/** Run whole milliseconds of game time, at most one second a step. Time stops at a wait or the end. */
export function advance(engine: CargoEngine, s: CargoState, ms: number): CargoState {
  while (ms > 0 && !cargoDone(s) && s.phase !== "wait" && s.pause === "none") {
    const n = Math.min(ms, 1000);
    s = engine.step(s, { type: "tick" }, n / 1000);
    ms -= n;
  }
  return s;
}

// ---- Planning ----

type Board = readonly (CargoParcel | null)[];
/** The column the bot keeps open while it works on a multi-row dare. */
const WELL = COLS - 1;
/** Above this stack height the bot stops chasing a dare and clears what it can. */
const SAFE_HEIGHT = 8;

/** How tidy a hold is: lower stacks, fewer holes and a flatter top score higher. */
export function boardScore(board: Board, well: number | null): number {
  let total = 0,
    holes = 0,
    bump = 0,
    tallest = 0,
    prev = -1,
    covered = 0;
  for (let c = 0; c < COLS; c++) {
    if (c === well) continue;
    let top = ROWS;
    for (let r = 0; r < ROWS; r++)
      if (board[r * COLS + c]) {
        top = r;
        break;
      }
    const h = ROWS - top;
    for (let r = top + 1; r < ROWS; r++)
      if (!board[r * COLS + c]) {
        holes++;
        // Parcels resting over a hole make it harder to open again.
        covered += r - top;
      }
    total += h;
    tallest = Math.max(tallest, h);
    if (prev >= 0) bump += Math.abs(h - prev);
    prev = h;
  }
  let score = -0.51 * total - 2.4 * holes - 0.15 * covered - 0.2 * bump;
  if (tallest > SAFE_HEIGHT - 2) score -= (tallest - SAFE_HEIGHT + 2) * 3;
  if (well !== null) for (let r = 0; r < ROWS; r++) if (board[r * COLS + well]) score -= 4;
  return score;
}

/** What sending `lines` rows at once is worth, given how much of a dare is still to do. */
function linesScore(lines: number, dare: number, board: Board): number {
  if (!dare) return 0.8 * lines;
  if (lines >= dare) return 30;
  if (lines > 0 && stackHeight(board) <= SAFE_HEIGHT) return -6;
  return 0.8 * lines;
}
function stackHeight(board: Board): number {
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (board[r * COLS + c]) return ROWS - r;
  return 0;
}

/** Place a bundle straight down at a column and clear full rows; null if it would leave a parcel over the rim. */
function placeStatic(board: Board, piece: Pick<CargoPiece, "bundle" | "turn">, row: number, col: number): { board: Board; lines: number } | null {
  while (fits(board, piece, row + 1, col)) row++;
  const hold: (CargoParcel | null)[] = [...board];
  for (const [r, c] of bundleCells(piece)) {
    if (row + r < 0) return null;
    hold[(row + r) * COLS + col + c] = { kind: "crate", value: 1, stuck: false };
  }
  const kept: (CargoParcel | null)[] = [];
  let lines = 0;
  for (let r = 0; r < ROWS; r++) {
    const line = hold.slice(r * COLS, (r + 1) * COLS);
    if (line.every(Boolean)) lines++;
    else kept.push(...line);
  }
  return { board: [...Array<CargoParcel | null>(lines * COLS).fill(null), ...kept], lines };
}

/** The best a bundle can do on a hold when it is simply turned at the top, slid and dropped (the look-ahead). */
function bestStatic(board: Board, piece: Pick<CargoPiece, "bundle">, dare: number): number {
  let best = -Infinity;
  const row = spawnRow(piece);
  for (let turn = 0; turn < 4; turn++) {
    const p = { bundle: piece.bundle, turn };
    if (!fits(board, p, row, SPAWN_COL)) continue;
    for (const dir of [-1, 1]) {
      for (let col = dir < 0 ? SPAWN_COL : SPAWN_COL + 1; fits(board, p, row, col); col += dir) {
        const placed = placeStatic(board, p, row, col);
        if (!placed) continue;
        const left = placed.lines >= dare ? 0 : dare;
        best = Math.max(best, linesScore(placed.lines, dare, placed.board) + boardScore(placed.board, left ? WELL : null));
      }
    }
  }
  return best;
}

/** One way to play the active bundle: its actions, the round right after its drop, and what that is worth. */
type Candidate = { actions: BotAction[]; after: CargoState; value: number };

/** Every placement the bot can reach in time, played through the real engine on a blind copy. */
function candidates(sight: CargoSight, goal: BotGoal): Candidate[] {
  const blind: CargoState = { ...sight, seed: 0, bag: [] },
    dare = goal.rows && sight.bestRows < goal.rows ? goal.rows : 0,
    states = new Map<string, CargoState | null>(),
    out = new Map<string, Candidate>();
  // The round right after the given actions, each sent at its time; null if one failed or the bundle locked first.
  const reach = (actions: BotAction[]): CargoState | null => {
    const key = actions.join();
    if (states.has(key)) return states.get(key)!;
    let s: CargoState | null = null;
    if (!actions.length) s = blind;
    else {
      const before = reach(actions.slice(0, -1));
      if (before) {
        const at = advance(realEngine, before, actions.length === 1 ? REACTION_MS : ACTION_MS);
        if (at.phase === "play" && at.token === blind.token) {
          const moved = cargoReduce(at, { type: actions[actions.length - 1] });
          s = moved.bump === at.bump ? moved : null;
        }
      }
    }
    states.set(key, s);
    return s;
  };
  const tryDrop = (moves: BotAction[]) => {
    const actions: BotAction[] = [...moves, "drop"],
      after = reach(actions);
    if (!after || after.phase === "play") return;
    const key = `${after.lines}|${after.board.map((p) => (p ? 1 : 0)).join("")}`;
    if (out.has(key) && out.get(key)!.actions.length <= actions.length) return;
    out.set(key, { actions, after, value: valueOf(sight, after, dare) });
  };
  const slides = (n: number): BotAction[] => Array<BotAction>(Math.abs(n)).fill(n < 0 ? "left" : "right");
  for (let turns = 0; turns < 4; turns++) {
    const turning = Array<BotAction>(turns).fill("rotate");
    for (let shift = -COLS; shift <= COLS; shift++) {
      tryDrop([...turning, ...slides(shift)]);
      if (turns && shift) tryDrop([...slides(shift), ...turning]);
    }
  }
  return [...out.values()];
}

/** The worth of the round right after a drop, looking one bundle ahead at the first Next preview. */
function valueOf(sight: CargoSight, after: CargoState, dare: number): number {
  if (after.phase === "rescue" || after.phase === "settle" || after.phase === "over") return -1e9;
  const sum = voyageSum(sight.level);
  if (sum) return voyageValue(sight, after, sum);
  const lines = after.lines - sight.lines,
    met = dare && lines >= dare;
  // Sending the level's target wins at once, unless a dare is still to do.
  if (after.phase === "sail" && (!dare || met)) return 1e6;
  const still = met ? 0 : dare,
    ahead = bestStatic(after.board, sight.next[0], still);
  return linesScore(lines, dare, after.board) + (ahead === -Infinity ? boardScore(after.board, still ? WELL : null) - 50 : ahead);
}

// ---- Number Voyage ----

/** Making the sum is worth this much a row, on top of what the hold it leaves is worth. */
const MATCH = 10;
/** The worth of a Number Voyage round right after a drop: a missed sum is never played, a match is prized, and one bundle ahead is read. */
function voyageValue(sight: CargoSight, after: CargoState, sum: number): number {
  if (missedBy(sight, after) > 0) return -1e9;
  if (after.phase === "sail") return 1e6;
  const matched = after.canoes - sight.canoes - (after.lines - sight.lines),
    ahead = bestVoyage(after.board, sight.next[0], sum);
  return MATCH * matched + (ahead === -Infinity ? voyageHoldScore(after.board, sum) - 50 : ahead);
}
/** The best a numbered bundle can do on a hold when it is turned at the top, slid and dropped, never missing the sum. */
function bestVoyage(board: Board, piece: Pick<CargoPiece, "bundle" | "value">, sum: number): number {
  let best = -Infinity;
  const row = spawnRow(piece);
  for (let turn = 0; turn < 4; turn++) {
    const p = { bundle: piece.bundle, turn, value: piece.value };
    if (!fits(board, p, row, SPAWN_COL)) continue;
    for (const dir of [-1, 1]) {
      for (let col = dir < 0 ? SPAWN_COL : SPAWN_COL + 1; fits(board, p, row, col); col += dir) {
        const placed = placeVoyage(board, p, row, col, sum, fits);
        if (!placed || placed.matched < placed.lines) continue;
        best = Math.max(best, MATCH * placed.matched + voyageHoldScore(placed.board, sum));
      }
    }
  }
  return best;
}

/**
 * The bot's whole plan for the bundle it sees, decided once when the bundle appears: a list of
 * actions to send REACTION_MS after it appeared and then ACTION_MS apart. The plan is a single Deck
 * press when the other bundle would clearly do better.
 */
export function planBundle(sight: CargoSight, goal: BotGoal = {}): BotAction[] {
  if (goal.pileUp?.(sight)) {
    const quiet = candidates(sight, {}).filter((o) => o.after.lines === sight.lines);
    if (!quiet.length) return ["drop"];
    const fills = quiet.find((o) => o.after.rescues > sight.rescues || o.after.phase === "settle");
    return (fills ?? quiet.reduce((a, b) => (boardScore(b.after.board, null) < boardScore(a.after.board, null) ? b : a))).actions;
  }
  const options = candidates(sight, goal);
  if (!options.length) return ["drop"];
  const best = options.reduce((a, b) => (b.value > a.value ? b : a));
  if (!sight.holdUsed && best.value < 1e6) {
    const dare = goal.rows && sight.bestRows < goal.rows ? goal.rows : 0,
      other = sight.held ?? sight.next[0],
      sum = voyageSum(sight.level),
      here = sum ? bestVoyage(sight.board, sight.piece, sum) : bestStatic(sight.board, sight.piece, dare),
      there = sum ? bestVoyage(sight.board, other, sum) : bestStatic(sight.board, other, dare);
    if (fits(sight.board, { ...other, turn: 0 }, spawnRow(other), SPAWN_COL) && there > here + 3) return ["hold"];
  }
  return goal.letFall?.(sight) ? best.actions.slice(0, -1) : best.actions;
}

// ---- Playing ----

export type BotRun = { state: CargoState; inputs: BotInput[]; ok: boolean; reason: string };

/**
 * Play a round from `start` until it ends or `goal.until` holds. The bot never pauses. `ok` means no
 * bundle locked before the bot finished steering it.
 */
export function botPlay(engine: CargoEngine, start: CargoState, goal: BotGoal = {}, limit = 100000): BotRun {
  let s = start;
  const inputs: BotInput[] = [];
  const send = (action: BotAction) => {
    inputs.push([s.tick, action]);
    s = engine.reduce(s, { type: action });
  };
  const fail = (reason: string): BotRun => ({ state: s, inputs, ok: false, reason });
  for (let n = 0; n < limit && !cargoDone(s) && !goal.until?.(s); n++) {
    if (s.pause !== "none") return fail("the round is paused");
    if (s.phase === "wait") {
      send("continue");
      continue;
    }
    if (s.phase !== "play") {
      s = advance(engine, s, beatLeft(s));
      continue;
    }
    const token = s.token,
      seen = s.tick,
      plan = planBundle(sightOf(s), goal);
    for (let i = 0; i < plan.length; i++) {
      s = advance(engine, s, seen + REACTION_MS + i * ACTION_MS - s.tick);
      if (s.phase !== "play" || s.token !== token) return fail(`bundle ${token} locked before the bot sent ${plan[i]} at ${s.tick}`);
      send(plan[i]);
    }
    // A bundle left to fall locks by itself.
    while (s.phase === "play" && s.token === token) s = advance(engine, s, 50);
  }
  return { state: s, inputs, ok: true, reason: "" };
}

/**
 * Play recorded inputs back through an engine. Between inputs, time runs in steps that stop exactly
 * when a beat ends, so `visit` sees every bundle on the tick it appears, and `before` sees the round
 * just before each input. After the last input, an ending beat (sail-out or settle) runs out.
 */
export function replay(
  engine: CargoEngine,
  start: CargoState,
  inputs: readonly BotInput[],
  visit?: (s: CargoState) => void,
  before?: (s: CargoState, input: BotInput) => void,
): CargoState {
  let s = start;
  const runTo = (tick: number) => {
    while (s.tick < tick && !cargoDone(s) && s.phase !== "wait" && s.pause === "none") {
      const n = s.phase === "play" ? Math.min(tick - s.tick, 50) : Math.min(tick - s.tick, beatLeft(s));
      s = engine.step(s, { type: "tick" }, n / 1000);
      visit?.(s);
    }
  };
  for (const [tick, action] of inputs) {
    runTo(tick);
    if (cargoDone(s)) break;
    before?.(s, [tick, action]);
    s = engine.reduce(s, { type: action });
    visit?.(s);
  }
  if (s.phase === "sail" || s.phase === "settle") runTo(s.tick + beatLeft(s));
  return s;
}

/**
 * Compact text for saved runs. Each action is written as one letter, the one at its index in CODES,
 * preceded by how many milliseconds after the last input it came when that is not ACTION_MS.
 */
const ACTIONS: readonly BotAction[] = ["rotate", "left", "right", "hold", "drop", "continue"];
const CODES = "tlrhdc";
export function encodeInputs(inputs: readonly BotInput[]): string {
  let last = 0,
    out = "";
  for (const [tick, action] of inputs) {
    const gap = tick - last;
    out += `${gap === ACTION_MS ? "" : gap}${CODES[ACTIONS.indexOf(action)]}`;
    last = tick;
  }
  return out;
}
export function decodeInputs(text: string): BotInput[] {
  const out: BotInput[] = [];
  let last = 0;
  for (const m of text.matchAll(/(\d*)([tlrhdc])/g)) {
    last += m[1] === "" ? ACTION_MS : Number(m[1]);
    out.push([last, ACTIONS[CODES.indexOf(m[2])]]);
  }
  return out;
}
