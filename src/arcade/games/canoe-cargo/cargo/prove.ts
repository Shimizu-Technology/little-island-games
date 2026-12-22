/**
 * What it takes to prove Canoe Cargo fair (spec: "Fairness and certification", the time-to-act
 * arithmetic and the today-against-new tables; issue CC1.04). Pure: scripts/arcade/prove-cargo.ts
 * searches and saves, and the tests replay what was saved and run the rest.
 *
 * Every check takes the engine as a parameter, so a test can hand it a deliberately broken engine and
 * see the check fail. CC1.07 extends PROVED_LEVELS and DARE_ROWS to Worlds 2 to 6, and adds the
 * world checks below: each level's fall time, opening rows, tide rows and time-to-act windows are
 * measured on the engine's real hold and clock, never read back from the rule tables. CC1.13 adds
 * Number Voyage's eight levels (VOYAGE_LEVELS) and their three-star rule.
 */
import { allLevelIds, type LevelId } from "../../../types";
import { advance, beatLeft, botPlay, realEngine, replay, REACTION_MS, ACTION_MS, type BotInput, type BotRun, type CargoEngine } from "./bot";
import { bundleCells, cargoDone, cargoResult, createCargo3D, fits, highWater, maxHearts, rowClock, tideEvery, validCargo3D, voyageMissed, type CargoParcel, type CargoState } from "./engine";
import { drawBundle } from "./bundles";
import { ENDLESS_TIER_MS, ENDLESS_TIER_ROWS, endlessTier, fallMs, tideRule, voyageShares, type CargoLevelId } from "./pace";
import { CLOCK_PER_TICK, COLS, COUNT_MS, HELPER_LOCK_MS, LOCK_MS, MAX_LOCK_RESETS, RESCUE_ROWS, ROWS, SHIFT_STEP, SPAWN_COL } from "./tuning";

export const HELPERS = [false, true] as const;
/** Served seeds per level. */
export const POOL = 8;
/** The arcade levels whose seed pools are proved here with recovery and their dares: all 48, w1-1 to w6-8. */
export const PROVED_LEVELS: readonly LevelId[] = allLevelIds.filter((id) => !id.startsWith("learn-"));
/** Number Voyage's eight levels, learn-1 to learn-8, proved for three stars with no missed sum (CC1.13). */
export const VOYAGE_LEVELS: readonly LevelId[] = allLevelIds.filter((id) => id.startsWith("learn-"));
/** Every level with a served seed pool, in the order proved.ts lists them: the 48 arcade levels, then Number Voyage. */
export const SERVED_LEVELS: readonly LevelId[] = [...PROVED_LEVELS, ...VOYAGE_LEVELS];
/** Dares proved on every served seed of their level: at least this many rows sent by one bundle. */
export const DARE_ROWS: Readonly<Partial<Record<LevelId, number>>> = { "w1-6": 2, "w5-2": 3 };
/** Endless's speed cap starts at 60 rows; the proof plays 80 rows past it. */
export const ENDLESS_CAP_ROWS = (ENDLESS_TIER_MS.length - 1) * ENDLESS_TIER_ROWS;
export const ENDLESS_PROOF_ROWS = ENDLESS_CAP_ROWS + 80;

/** A reproducible candidate order (the engines' own LCG). */
export function* candidates(start: number): Generator<number> {
  let x = start >>> 0;
  for (;;) {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    yield x;
  }
}

/** A run checked against its rule, with the reason when it falls short. */
export type Proof = BotRun & { problems: string[] };
const proof = (run: BotRun, problems: string[]): Proof => ({ ...run, ok: run.ok && !problems.length, problems: run.ok ? problems : [run.reason, ...problems] });

/** Problems with a finished level run: it must be cleared with three stars, no rescue, its dare and the right helped flag. */
export function levelProblems(level: LevelId, helper: boolean, s: CargoState): string[] {
  const out: string[] = [],
    result = cargoResult(s),
    dare = DARE_ROWS[level];
  if (s.phase !== "cleared" || !result) out.push(`ended in ${s.phase}`);
  if (result && result.stars !== 3) out.push(`${result.stars} stars`);
  if (s.rescues !== 0) out.push(`${s.rescues} rescues`);
  if (dare && s.bestRows < dare) out.push(`best send ${s.bestRows} rows, dare needs ${dare}`);
  if (result && result.helped !== helper) out.push(`helped ${result.helped}`);
  return out;
}
/** The bot plays one level seed and must earn an actual three-star result (and the level's dare). */
export function proveLevelRun(level: LevelId, seed: number, helper: boolean, engine: CargoEngine = realEngine): Proof {
  const run = botPlay(engine, createCargo3D(level, seed, helper), { rows: DARE_ROWS[level] });
  return proof(run, levelProblems(level, helper, run.state));
}

/**
 * Problems with a finished Number Voyage run: it must be cleared with three stars, no "Tide makes room!"
 * wave, every full row making the sum, and helped only where Helper was on.
 */
export function voyageProblems(level: LevelId, helper: boolean, s: CargoState): string[] {
  const out: string[] = [],
    result = cargoResult(s);
  if (s.phase !== "cleared" || !result) out.push(`ended in ${s.phase}`);
  if (result && result.stars !== 3) out.push(`${result.stars} stars`);
  if (s.rescues !== 0) out.push(`${s.rescues} waves`);
  if (voyageMissed(s) !== 0) out.push(`${voyageMissed(s)} rows missed the sum`);
  if (result && result.helped !== helper) out.push(`helped ${result.helped}`);
  if (!level.startsWith("learn-")) out.push(`${level} is not a Number Voyage level`);
  return out;
}
/** The Number Voyage levels that deal more 1s (learn-1 to learn-4), whose served deals must also be short (issue #439). */
export const EASY_VOYAGE_LEVELS: readonly LevelId[] = VOYAGE_LEVELS.filter((level) => voyageShares(level));
/** The most bundles the bot may need for three stars on a served deal of those levels. */
export const EASY_MOST_BUNDLES = 24;
/** Each of those levels' served deals must average fewer bundles than this. */
export const EASY_AVERAGE_UNDER = 18;
/** One of a served deal's first bundles, this many, must be a 2 or a 3, so a child still has to check the numbers. */
export const EASY_FIRST_BUNDLES = 6;
/** The numbers on the first `count` bundles a seed deals, in order, whatever the child does with them. */
export function dealtValues(level: CargoLevelId, seed: number, count: number): number[] {
  const out: number[] = [];
  let bag: number[] = [];
  seed >>>= 0;
  while (out.length < count) {
    const draw = drawBundle(seed, bag, level);
    ({ seed, bag } = draw);
    out.push(draw.piece.value);
  }
  return out;
}
/** Problems with how long a deal of learn-1 to learn-4 is and how it starts; none on any other level. */
export function easyDealProblems(level: LevelId, loads: number, values: readonly number[]): string[] {
  if (!EASY_VOYAGE_LEVELS.includes(level)) return [];
  const out: string[] = [];
  if (loads > EASY_MOST_BUNDLES) out.push(`${loads} bundles, more than ${EASY_MOST_BUNDLES}`);
  if (values.slice(0, EASY_FIRST_BUNDLES).every((v) => v === 1)) out.push(`no 2 or 3 in the first ${EASY_FIRST_BUNDLES} bundles`);
  return out;
}
/** Problems with a level's whole served pool, from the bundles each deal took: learn-1 to learn-4 must average under EASY_AVERAGE_UNDER. */
export function easyPoolProblems(level: LevelId, loads: readonly number[]): string[] {
  if (!EASY_VOYAGE_LEVELS.includes(level)) return [];
  const average = loads.reduce((n, v) => n + v, 0) / loads.length;
  return average < EASY_AVERAGE_UNDER ? [] : [`${average} bundles a deal on average, not under ${EASY_AVERAGE_UNDER}`];
}
/** The bot plays one Number Voyage seed and must earn an actual three-star result, on a short enough deal where the level asks for one. */
export function proveVoyageRun(level: LevelId, seed: number, helper: boolean, engine: CargoEngine = realEngine): Proof {
  const run = botPlay(engine, createCargo3D(level, seed, helper));
  return proof(run, [...voyageProblems(level, helper, run.state), ...easyDealProblems(level, run.state.loads, dealtValues(level, seed, EASY_FIRST_BUNDLES))]);
}

/**
 * Recovery: the bot plays normally until `at` bundles have locked, then piles bundles up on purpose,
 * sending no row, until the hold fills and a Big Wave Rescue empties rows 0 to 5. After Continue it
 * plays on and must clear the level with no further rescue.
 */
export function proveRecoveryRun(level: LevelId, seed: number, helper: boolean, at: number, engine: CargoEngine = realEngine): Proof {
  const run = botPlay(engine, createCargo3D(level, seed, helper), { rows: DARE_ROWS[level], pileUp: (s) => s.loads >= at && s.rescues === 0 });
  return proof(run, recoveryProblems(run.state));
}
export function recoveryProblems(s: CargoState): string[] {
  const out: string[] = [];
  if (s.rescues !== 1) out.push(`${s.rescues} rescues, not exactly the forced one`);
  if (s.phase !== "cleared") out.push(`ended in ${s.phase}`);
  return out;
}
/** Every state a rescue leaves behind has rows 0 to 5 empty: checked on a replay of a recovery run. */
export function rescueRowsProblems(engine: CargoEngine, start: CargoState, inputs: readonly BotInput[]): string[] {
  const out: string[] = [];
  let waits = 0;
  replay(engine, start, inputs, (s) => {
    if (s.phase !== "wait") return;
    waits++;
    if (s.board.slice(0, RESCUE_ROWS * COLS).some(Boolean)) out.push(`rows 0 to 5 not empty at ${s.tick}`);
  });
  if (!waits) out.push("no rescue wait was reached");
  return out;
}

/**
 * One tide row as it was found in the hold just after it rose: the keel row's open cells (`width`, from
 * column `gap`), the engine's own `gap`, whether the open cells were side by side with stuck crates in
 * every other cell, and the loads since the tide row before (-1 for the first one).
 */
export type SeenTide = { lines: number; width: number; gap: number; stateGap: number; wellFormed: boolean; loads: number };
/** What an Endless run saw: the speed tiers it passed through and every tide row it measured. */
export type EndlessSeen = { tiers: number[]; tides: SeenTide[] };
/** Endless: the bot sends ENDLESS_PROOF_ROWS rows with no rescue. */
export function proveEndlessRun(seed: number, helper: boolean, engine: CargoEngine = realEngine): Proof {
  const run = botPlay(engine, createCargo3D("endless", seed, helper), { until: (s) => s.lines >= ENDLESS_PROOF_ROWS });
  const out: string[] = [];
  if (run.state.lines < ENDLESS_PROOF_ROWS) out.push(`${run.state.lines} rows sent`);
  if (run.state.rescues) out.push(`${run.state.rescues} rescues`);
  return proof(run, out);
}
/**
 * Measure the tide row that just rose, on the keel row of the hold: the replay stops each step where a
 * beat ends, so the new row is still the keel row here. `loads` is left for the caller to count.
 */
function keelTide(s: CargoState): Omit<SeenTide, "loads"> {
  const keel = s.board.slice((ROWS - 1) * COLS),
    open = keel.flatMap((p, c) => (p ? [] : [c])),
    gap = open.length ? open[0] : -1,
    wellFormed = open.length > 0 && open[open.length - 1] - gap === open.length - 1 && keel.every((p) => p === null || (p.stuck && p.kind === "crate"));
  return { lines: s.lines, width: open.length, gap, stateGap: s.gap, wellFormed };
}
/** Replay an Endless run and note its tiers, and measure every tide row on the keel row of the hold. */
export function endlessSeen(engine: CargoEngine, start: CargoState, inputs: readonly BotInput[]): EndlessSeen {
  const tiers = new Set<number>(),
    tides: SeenTide[] = [];
  let prev = start,
    lastTideLoads = -1;
  replay(engine, start, inputs, (s) => {
    tiers.add(endlessTier(s.lines));
    if (s.tides > prev.tides) {
      // The first tide counts loads from when tides began; later ones from the tide before.
      tides.push({ ...keelTide(s), loads: lastTideLoads < 0 ? -1 : s.loads - lastTideLoads });
      lastTideLoads = s.loads;
    }
    prev = s;
  });
  return { tiers: [...tiers].sort((a, z) => a - z), tides };
}
/**
 * Problems with the tide rows an Endless run measured. Each row must be one open gap with stuck crates
 * everywhere else, at the engine's own gap, as wide as the tier's rule. The widths must come in the
 * order wide 4, shifting 3, narrow 2, and every 3-wide gap must sit 2 columns right of the gap before
 * it, wrapping round its valid positions.
 */
export function tideProblems(seen: EndlessSeen): string[] {
  const out: string[] = [],
    order: number[] = [];
  seen.tides.forEach((t, i) => {
    const rule = tideRule("endless", t.lines);
    if (!t.wellFormed) out.push(`tide ${i} at row ${t.lines} is not one open gap among stuck crates`);
    if (t.gap !== t.stateGap) out.push(`tide ${i} at row ${t.lines} opens at column ${t.gap}, not the engine's ${t.stateGap}`);
    if (!rule || t.width !== rule.width) out.push(`tide ${i} at row ${t.lines} is ${t.width} wide, not ${rule?.width ?? "absent"}`);
    if (order[order.length - 1] !== t.width) order.push(t.width);
    if (t.width === 3) {
      const before = i ? seen.tides[i - 1].gap : 0,
        want = (before + SHIFT_STEP) % (COLS - 3 + 1);
      if (t.gap !== want) out.push(`shifting tide ${i} at row ${t.lines} opens at column ${t.gap}, not ${want}`);
    }
  });
  if (order.join() !== "4,3,2") out.push(`tide widths came in the order ${order.join(", ")}`);
  return out;
}

// ---- Playing like a child ----

/**
 * Problems with how recorded inputs were timed: every turn, slide, Deck press or drop comes at least
 * REACTION_MS after its bundle appeared (or after Continue woke it), every input at least ACTION_MS
 * after the one before, and Continue only while a bundle waits after a rescue. A play input sent during
 * a breath or clear beat is refused too: the bot never uses the buffer that would run it on the next
 * bundle's first frame, before the child could react to that bundle.
 */
export function timingProblems(engine: CargoEngine, start: CargoState, inputs: readonly BotInput[]): string[] {
  const out: string[] = [];
  let token = start.token,
    seen = start.tick,
    last = Number.NEGATIVE_INFINITY;
  const look = (s: CargoState) => {
    if (s.token === token) return;
    token = s.token;
    seen = s.tick;
  };
  replay(engine, start, inputs, look, (s, [tick, action]) => {
    look(s);
    if (tick - last < ACTION_MS) out.push(`${action} at ${tick}, ${tick - last} ms after the input before`);
    last = tick;
    if (action === "continue") {
      if (s.phase !== "wait") out.push(`Continue at ${tick} with no bundle waiting`);
      seen = tick;
    } else if (s.phase !== "play") out.push(`${action} at ${tick} during the ${s.phase}, before the next bundle appeared`);
    else if (tick < seen + REACTION_MS) out.push(`${action} at ${tick}, ${tick - seen} ms after its bundle appeared`);
  });
  return out;
}
/** A planner's choice for a round. */
export type Planner = (s: CargoState) => readonly string[];
/** The same round with a different seed and open bag: everything a child cannot see changed. */
export function hiddenTwin(s: CargoState): CargoState {
  const open = [0, 1, 2, 3, 4, 5].filter((b) => !s.bag.includes(b)).slice(0, Math.max(0, 5 - s.bag.length));
  return { ...s, seed: (s.seed ^ 0x5bd1e995) >>> 0, bag: [...s.bag].reverse().concat(open).slice(0, 5) };
}
/** Rounds where a planner chose differently once only the hidden seed and bag changed. */
export function hiddenProblems(planner: Planner, states: readonly CargoState[]): string[] {
  return states.flatMap((s) => (JSON.stringify(planner(s)) === JSON.stringify(planner(hiddenTwin(s))) ? [] : [`a different plan at ${s.tick} when only the seed and bag changed`]));
}

// ---- The 2D Canoe Cargo against the new one ----

/*
 * The 2D Canoe Cargo's own numbers, measured on its engine by stepping it 1 ms at a time before CC1.18
 * deleted it, and kept here so the new game can still be held to them. Row times are in milliseconds; tide
 * gaps are loads between tide rows, Helper's two extra loads included. Each Endless list ends where the 2D
 * game stopped changing (a row every 100 ms off and 125 ms on from 46 rows sent, a tide every 6 or 8 loads
 * from 40), so a later row reads the last entry.
 */
const TODAY_ENDLESS_ROW_MS = {
  off: [650, 638, 626, 614, 602, 590, 578, 566, 554, 542, 530, 518, 506, 494, 482, 470, 458, 446, 434, 422, 410, 398, 386, 374, 362, 350, 338, 326, 314, 302, 290, 278, 266, 254, 242, 230, 218, 206, 194, 182, 170, 158, 146, 134, 122, 110, 100],
  on: [813, 798, 783, 768, 753, 738, 723, 708, 693, 678, 663, 648, 633, 618, 603, 588, 573, 558, 543, 528, 513, 498, 483, 468, 453, 438, 423, 408, 393, 378, 363, 348, 333, 318, 303, 288, 273, 258, 243, 228, 213, 198, 183, 168, 153, 138, 125],
} as const;
const TODAY_ENDLESS_TIDE_LOADS = {
  off: [14, 14, 14, 14, 14, 13, 13, 13, 13, 13, 12, 12, 12, 12, 12, 11, 11, 11, 11, 11, 10, 10, 10, 10, 10, 9, 9, 9, 9, 9, 8, 8, 8, 8, 8, 7, 7, 7, 7, 7, 6],
  on: [16, 16, 16, 16, 16, 15, 15, 15, 15, 15, 14, 14, 14, 14, 14, 13, 13, 13, 13, 13, 12, 12, 12, 12, 12, 11, 11, 11, 11, 11, 10, 10, 10, 10, 10, 9, 9, 9, 9, 9, 8],
} as const;
/** Each level's row time in the 2D game: Helper off at the start and at its target, then Helper on at the start and at its target. */
const TODAY_LEVEL_ROW_MS: Readonly<Record<string, readonly [number, number, number, number]>> = {
  "w1-1": [800, 680, 1000, 850],
  "w1-2": [775, 659, 969, 824],
  "w1-3": [750, 638, 938, 797],
  "w1-4": [725, 617, 907, 771],
  "w1-5": [700, 595, 875, 744],
  "w1-6": [675, 574, 844, 718],
  "w1-7": [650, 553, 813, 691],
  "w1-8": [625, 532, 782, 665],
  "w2-1": [530, 451, 663, 564],
  "w2-2": [512, 436, 640, 544],
  "w2-3": [494, 420, 618, 525],
  "w2-4": [476, 405, 595, 506],
  "w2-5": [458, 390, 573, 487],
  "w2-6": [440, 374, 550, 468],
  "w2-7": [422, 359, 528, 449],
  "w2-8": [404, 344, 505, 430],
  "w3-1": [370, 315, 463, 394],
  "w3-2": [360, 306, 450, 383],
  "w3-3": [350, 298, 438, 372],
  "w3-4": [340, 289, 425, 362],
  "w3-5": [330, 281, 413, 351],
  "w3-6": [320, 272, 400, 340],
  "w3-7": [310, 264, 388, 330],
  "w3-8": [300, 255, 375, 319],
  "w4-1": [240, 204, 300, 255],
  "w4-2": [231, 197, 289, 246],
  "w4-3": [222, 189, 278, 236],
  "w4-4": [213, 182, 267, 227],
  "w4-5": [204, 174, 255, 217],
  "w4-6": [195, 166, 244, 208],
  "w4-7": [186, 159, 233, 198],
  "w4-8": [177, 151, 222, 189],
  "w5-1": [165, 141, 207, 176],
  "w5-2": [159, 136, 199, 169],
  "w5-3": [153, 131, 192, 163],
  "w5-4": [147, 125, 184, 157],
  "w5-5": [141, 120, 177, 150],
  "w5-6": [135, 115, 169, 144],
  "w5-7": [129, 110, 162, 138],
  "w5-8": [123, 105, 154, 131],
  "w6-1": [115, 98, 144, 123],
  "w6-2": [113, 97, 142, 121],
  "w6-3": [111, 95, 139, 118],
  "w6-4": [109, 93, 137, 116],
  "w6-5": [107, 91, 134, 114],
  "w6-6": [105, 90, 132, 112],
  "w6-7": [103, 88, 129, 110],
  "w6-8": [101, 86, 127, 108],
};
const lastOr = (list: readonly number[], at: number) => list[Math.min(Math.max(0, at), list.length - 1)];

/** Milliseconds a row took to fall in the 2D game's Endless with `lines` rows sent. */
export const todayRowMs = (lines: number, helper: boolean): number => lastOr(TODAY_ENDLESS_ROW_MS[helper ? "on" : "off"], lines);
/** Milliseconds a row takes to fall in the new Endless, measured by stepping the engine 1 ms at a time. */
export function newRowMs(lines: number, helper: boolean, engine: CargoEngine = realEngine): number {
  let s = { ...createCargo3D("endless", 1, helper), lines, canoes: lines, loads: Math.ceil(lines / 4) };
  const start = s.row;
  for (let ms = 1; ms <= 5000; ms++) {
    s = engine.step(s, { type: "tick" }, 0.001);
    if (s.row !== start) return ms;
  }
  return -1;
}
/** Loads between tide rows: the 2D game's cadence, and the new one (null where no tide rises). */
export const todayTideLoads = (lines: number, helper: boolean): number => lastOr(TODAY_ENDLESS_TIDE_LOADS[helper ? "on" : "off"], lines);
export function newTideLoads(lines: number, helper: boolean): number | null {
  const rule = tideRule("endless", lines);
  return rule ? tideEvery(rule, helper) : null;
}
/**
 * Every Endless row count up to `rows`, Helper off and on: the new fall must be strictly slower
 * than the 2D game's (kept above) and tides strictly less frequent (or none at all).
 */
export function gentlerProblems(rows: number, newMs: (lines: number, helper: boolean) => number = (l, h) => newRowMs(l, h), newTide = newTideLoads): string[] {
  const out: string[] = [];
  for (const helper of HELPERS)
    for (let lines = 0; lines <= rows; lines++) {
      const was = todayRowMs(lines, helper),
        now = newMs(lines, helper),
        tide = newTide(lines, helper);
      if (!(now > was)) out.push(`row ${lines} Helper ${helper}: ${now} ms a row is not slower than today's ${was} ms`);
      if (tide !== null && !(tide > todayTideLoads(lines, helper))) out.push(`row ${lines} Helper ${helper}: a tide every ${tide} loads is not rarer than today's ${todayTideLoads(lines, helper)}`);
    }
  return out;
}

// ---- Time to act ----

/**
 * An Endless round at the 0.300 s a row cap with a stack whose top is row `pileTop`. Every stack row
 * is full but for the last column, so no row is complete, and the bundle is placed unturned or turned
 * with its top parcel on row 0 at the spawn column.
 */
export function capPosition(helper: boolean, pileTop: number, bundle: number, turn: number): CargoState {
  const s = createCargo3D("endless", 1, helper),
    lines = ENDLESS_CAP_ROWS,
    loads = lines / 4,
    board: (CargoParcel | null)[] = Array.from({ length: COLS * ROWS }, (_, i) =>
      Math.floor(i / COLS) >= pileTop && i % COLS !== COLS - 1 ? { kind: "fish", value: 1, stuck: false } : null,
    ),
    piece = { ...s.piece, bundle, turn },
    row = -Math.min(...bundleCells(piece).map(([r]) => r));
  return { ...s, board, high: highWater(board), piece, row, col: SPAWN_COL, lines, canoes: lines, loads, bestRows: 4, score: loads * 5 + lines * 100, lastPoints: 5, token: loads + 1 };
}
/** Milliseconds from the bundle's position until it locks with no input, measured 1 ms at a time. */
export function timeToAct(start: CargoState, engine: CargoEngine = realEngine): number {
  let s = start;
  for (let ms = 1; ms <= 30000; ms++) {
    s = engine.step(s, { type: "tick" }, 0.001);
    if (s.phase !== "play" || s.token !== start.token) return ms;
  }
  return -1;
}
/**
 * At the high-water line a vertical Canoe Mast lands at once. Sliding it back and forth at the bot's
 * fastest pace keeps restarting the lock delay, at most MAX_LOCK_RESETS times. Returns how many
 * slides restarted it and when it locked.
 */
export function groundedWindow(start: CargoState, engine: CargoEngine = realEngine): { resets: number; ms: number } {
  let s = start,
    resets = 0;
  for (let ms = 1; ms <= 30000; ms++) {
    s = engine.step(s, { type: "tick" }, 0.001);
    if (s.phase !== "play" || s.token !== start.token) return { resets, ms };
    if (ms % ACTION_MS === 0) {
      const before = s.resets;
      s = engine.reduce(s, { type: (ms / ACTION_MS) % 2 ? "left" : "right" });
      if (s.resets > before) resets++;
    }
  }
  return { resets, ms: -1 };
}
/** Fall time a row at the cap: 0.300 s, or 0.375 s with Helper, read from the engine's own clock. */
export const capRowMs = (helper: boolean) => rowClock({ level: "endless", lines: ENDLESS_CAP_ROWS, helper, soft: false })! / CLOCK_PER_TICK;
/**
 * When the drop comes for a fresh bundle that the bot first turns or slides `actions` times: the
 * reaction time before the first move, then ACTION_MS before each later move and before the drop.
 * The spec's 1.60 s budget is botNeeds(5): five moves and then the drop.
 */
export const botNeeds = (actions: number) => REACTION_MS + actions * ACTION_MS;
export { MAX_LOCK_RESETS };

// ---- Pause ----

/** Where a pause can land, named the way the spec lists them. */
export function pauseKind(s: CargoState): string | null {
  if (s.phase === "play") {
    if (s.grounded > 0) return "lock delay";
    return s.clock > 0 ? "fall" : null;
  }
  if (s.phase === "wait") return "rescue wait";
  if (s.beat === 0) return null;
  return s.phase === "breath" ? "breath" : s.phase === "clear" ? "clear beat" : s.phase === "rescue" ? "rescue" : s.phase === "sail" || s.phase === "settle" ? "ending beat" : null;
}
/**
 * Replay inputs with one pause at tick `at`, before any input sent on that tick: pause, let ten
 * seconds pass, resume, let ten more pass, choose Continue if asked, and let the 3, 2, 1 count run.
 * Later inputs keep their place in play time, so they come as much later as the count took.
 * Returns the paused round's state after every input and at the end, with play time put back.
 */
export function pausedReplay(engine: CargoEngine, start: CargoState, inputs: readonly BotInput[], at: number): { kind: string | null; states: CargoState[] } {
  let s = start,
    shift = 0,
    kind: string | null = null,
    paused = false;
  const states: CargoState[] = [];
  const runTo = (tick: number) => {
    while (s.tick < tick + shift && !cargoDone(s) && s.phase !== "wait" && s.pause === "none") {
      const n = s.phase === "play" ? tick + shift - s.tick : Math.min(tick + shift - s.tick, beatLeft(s));
      s = advance(engine, s, n);
    }
  };
  const pauseHere = () => {
    paused = true;
    runTo(at);
    kind = pauseKind(s);
    const before = s.tick;
    s = engine.reduce(s, { type: "pause" });
    for (let i = 0; i < 10; i++) s = engine.step(s, { type: "tick" }, 1);
    s = engine.reduce(s, { type: "resume" });
    if (s.pause === "continue") {
      // Back from mid-play or a beat, the round holds for Continue however long the child takes.
      for (let i = 0; i < 10; i++) s = engine.step(s, { type: "tick" }, 1);
      s = engine.reduce(s, { type: "continue" });
      s = engine.step(s, { type: "tick" }, 1);
      s = engine.step(s, { type: "tick" }, (COUNT_MS - 1000) / 1000);
    }
    shift = s.tick - before;
  };
  const back = (x: CargoState): CargoState => ({ ...x, tick: x.tick - shift });
  for (const [tick, action] of inputs) {
    if (!paused && tick >= at) pauseHere();
    runTo(tick);
    if (cargoDone(s)) break;
    s = engine.reduce(s, { type: action });
    states.push(back(s));
  }
  if (!paused) pauseHere();
  if (s.phase === "sail" || s.phase === "settle") runTo(s.tick - shift + beatLeft(s));
  states.push(back(s));
  return { kind, states };
}
/** The same replay with no pause, state after every input and at the end. */
export function plainStates(engine: CargoEngine, start: CargoState, inputs: readonly BotInput[]): CargoState[] {
  return pausedReplay(engine, start, inputs, Number.POSITIVE_INFINITY).states;
}
/** Differences between a paused replay and the plain one, input by input. */
export function pauseProblems(engine: CargoEngine, start: CargoState, inputs: readonly BotInput[], at: number, plain = plainStates(engine, start, inputs)): { kind: string | null; problems: string[] } {
  const paused = pausedReplay(engine, start, inputs, at),
    out: string[] = [];
  if (paused.states.length !== plain.length) out.push(`${paused.states.length} states after inputs, not ${plain.length}`);
  const i = paused.states.findIndex((x, k) => JSON.stringify(x) !== JSON.stringify(plain[k]));
  if (i >= 0) out.push(`state ${i} differs after a pause at ${at} (${paused.kind})`);
  return { kind: paused.kind, problems: out };
}
/** Every tick of a replay, 1 ms at a time, with where a pause would land. */
export function pauseMoments(engine: CargoEngine, start: CargoState, inputs: readonly BotInput[]): Map<string, number[]> {
  const out = new Map<string, number[]>();
  let s = start,
    i = 0;
  const note = () => {
    const kind = pauseKind(s);
    if (!kind) return;
    const list = out.get(kind) ?? [];
    if (list[list.length - 1] !== s.tick) list.push(s.tick);
    out.set(kind, list);
  };
  while (!cargoDone(s)) {
    // The state before any input on this tick is the one a pause on this tick sees.
    note();
    while (i < inputs.length && inputs[i][0] === s.tick) s = engine.reduce(s, { type: inputs[i++][1] });
    if (cargoDone(s)) break;
    // Time stands still at a wait until the Continue sent on this tick.
    if (s.phase === "wait") break;
    s = engine.step(s, { type: "tick" }, 0.001);
  }
  return out;
}

// ---- Helper switched mid-round ----

/** Switch Helper from the Pause sheet the way a child does: pause, switch, resume, Continue and the count. */
export function switchHelper(engine: CargoEngine, s: CargoState, on: boolean): CargoState {
  s = engine.reduce(s, { type: "pause" });
  s = engine.reduce(s, { type: "helper", value: on });
  if (cargoDone(s)) return s;
  s = engine.reduce(s, { type: "resume" });
  if (s.pause === "continue") {
    s = engine.reduce(s, { type: "continue" });
    s = engine.step(s, { type: "tick" }, 1);
    s = engine.step(s, { type: "tick" }, (COUNT_MS - 1000) / 1000);
  }
  return s;
}
/** Milliseconds until the active bundle falls a row, or -1 if it locks or nothing happens in 5 s. */
function msToNextRow(engine: CargoEngine, start: CargoState): number {
  let s = start;
  for (let ms = 1; ms <= 5000; ms++) {
    s = engine.step(s, { type: "tick" }, 0.001);
    if (s.token !== start.token || s.phase !== "play") return -1;
    if (s.row !== start.row) return ms;
  }
  return -1;
}
/** Problems with a round just after Helper was switched: every rule that reads Helper, and spent hearts. */
export function helperSwitchProblems(engine: CargoEngine, before: CargoState, after: CargoState, on: boolean): string[] {
  const out: string[] = [];
  if (!validCargo3D(after)) out.push("the round is not valid");
  if (after.helper !== on) out.push("Helper did not switch");
  if (!after.helped && (on || before.helped)) out.push("helped was not kept");
  if (after.rescues !== before.rescues) out.push("rescues changed");
  const left = maxHearts({ level: after.level, helper: on }) - before.rescues;
  if (left <= 0) {
    if (after.phase !== "over" || after.hearts !== 0) out.push(`Helper off after ${before.rescues} rescues did not end the round`);
    return out;
  }
  if (after.hearts !== left) out.push(`${after.hearts} hearts, not ${left}`);
  if (after.phase === "play" && fits(after.board, after.piece, after.row + 1, after.col)) {
    // The row timer restarts at the switch, so the next row takes one whole new fall time, in whole ticks.
    const want = Math.ceil(((fallMs(after.level, after.lines) ?? 0) * (on ? 5 : 4)) / 4),
      got = msToNextRow(engine, after);
    if (got !== want) out.push(`a row took ${got} ms after the switch, not ${want}`);
  }
  return out;
}
/**
 * The bot plays a round and switches Helper at each load count in `at`, flipping it every time.
 * Every switch is checked. A level must still be cleared with three stars; Endless stops once
 * `stop` rows have sailed and must have needed no rescue.
 */
export function proveHelperSwitches(level: CargoLevelId, seed: number, helper: boolean, at: readonly number[], stop = ENDLESS_PROOF_ROWS, engine: CargoEngine = realEngine): { state: CargoState; problems: string[] } {
  let s = createCargo3D(level, seed, helper),
    on = helper;
  const out: string[] = [],
    rows = level === "endless" ? undefined : DARE_ROWS[level],
    stopped = (x: CargoState) => level === "endless" && x.lines >= stop;
  for (const loads of [...at, Number.POSITIVE_INFINITY]) {
    const run = botPlay(engine, s, { rows, until: (x) => (x.loads >= loads && x.phase === "play") || stopped(x) });
    s = run.state;
    if (!run.ok) return { state: s, problems: [...out, run.reason] };
    if (cargoDone(s) || stopped(s) || loads === Number.POSITIVE_INFINITY) break;
    on = !on;
    const after = switchHelper(engine, s, on);
    out.push(...helperSwitchProblems(engine, s, after, on).map((p) => `after ${s.loads} loads: ${p}`));
    s = after;
  }
  if (level !== "endless") {
    if (s.phase !== "cleared") out.push(`ended in ${s.phase}`);
    if (cargoResult(s)?.stars !== 3) out.push(`${cargoResult(s)?.stars} stars`);
  } else if (s.rescues || s.lines < stop) out.push(`${s.lines} rows with ${s.rescues} rescues`);
  return { state: s, problems: out };
}
/**
 * Helper switched after rescues: with Helper on, the bot piles bundles up until `rescues` rescues
 * have happened, then switches Helper off at the next bundle. Returns the round right after the
 * switch and its problems.
 */
export function helperAfterRescues(level: LevelId, seed: number, rescues: number, engine: CargoEngine = realEngine): { before: CargoState; after: CargoState; problems: string[] } {
  const run = botPlay(engine, createCargo3D(level, seed, true), { pileUp: (s) => s.rescues < rescues, until: (s) => s.rescues >= rescues && s.phase === "play" });
  const before = run.state,
    after = switchHelper(engine, before, false);
  return { before, after, problems: [...(run.ok ? [] : [run.reason]), ...helperSwitchProblems(engine, before, after, false)] };
}

// ---- Worlds 1 to 6 (CC1.07) ----

/** A world's rules as the spec states them, written out apart from pace.ts so a check never reads back the table it checks. */
export type WorldSpec = {
  /** Steady fall time of level 1 and the step to each next level, in milliseconds a row. */
  fallMs: number;
  stepMs: number;
  targets: readonly number[];
  opening: number;
  /** World 6's opening rows leave their crates on alternating left and right edges. */
  edges: boolean;
  tide: { width: number; shift: boolean; loads: readonly number[] } | null;
};

/** A level's round with `lines` rows already sent, as a real round could stand. */
function levelAt(level: LevelId, helper: boolean, lines: number): CargoState {
  const s = createCargo3D(level, 1, helper),
    loads = Math.ceil(lines / 4);
  return lines ? { ...s, lines, canoes: lines, loads, bestRows: Math.min(4, lines), score: loads * 5 + lines * 100, lastPoints: 5, token: loads + 1 } : s;
}
/** Milliseconds the first bundle takes to fall a row in a level with `lines` rows sent, measured by stepping the engine 1 ms at a time. */
export function levelRowMs(level: LevelId, helper: boolean, lines = 0, engine: CargoEngine = realEngine): number {
  let s = levelAt(level, helper, lines);
  const start = s.row;
  for (let ms = 1; ms <= 5000; ms++) {
    s = engine.step(s, { type: "tick" }, 0.001);
    if (s.row !== start) return ms;
  }
  return -1;
}
/** Milliseconds a row took in the 2D game's level, at its start or at its hardest point (the target sent). */
export function todayLevelRowMs(level: LevelId, helper: boolean, peak: boolean): number {
  const row = TODAY_LEVEL_ROW_MS[level];
  if (!row) throw new Error(`No 2D row time for ${level}`);
  return row[(helper ? 2 : 0) + (peak ? 1 : 0)];
}
/**
 * Fall time across all 48 levels, measured: each level holds one steady speed (the same with no rows
 * sent and one row short of its target), it matches the spec's ladder (Helper ×1.25, in whole ticks),
 * it is strictly slower than today's start and peak, it gets strictly faster at every level, and
 * nothing is faster than the 0.300 s a row cap.
 */
export function fallProblems(spec: readonly WorldSpec[], engine: CargoEngine = realEngine): string[] {
  const out: string[] = [];
  for (const helper of HELPERS) {
    let before = Number.POSITIVE_INFINITY;
    PROVED_LEVELS.forEach((level, i) => {
      const world = spec[Math.floor(i / 8)],
        want = Math.ceil(((world.fallMs - (i % 8) * world.stepMs) * (helper ? 5 : 4)) / 4),
        start = levelRowMs(level, helper, 0, engine),
        late = levelRowMs(level, helper, world.targets[i % 8] - 1, engine),
        name = `${level} Helper ${helper ? "on" : "off"}`;
      if (start !== late) out.push(`${name}: ${start} ms a row at the start but ${late} ms one row short of the target, not steady`);
      if (start !== want) out.push(`${name}: ${start} ms a row, spec ${want} ms`);
      if (!(start < before)) out.push(`${name}: ${start} ms a row is not faster than the level before's ${before} ms`);
      if (start < (helper ? 375 : 300)) out.push(`${name}: ${start} ms a row is faster than the ${helper ? 375 : 300} ms cap`);
      const today = Math.max(todayLevelRowMs(level, helper, false), todayLevelRowMs(level, helper, true));
      if (!(start > today)) out.push(`${name}: ${start} ms a row is not slower than today's ${today} ms`);
      before = start;
    });
  }
  return out;
}

/** One opening row as found in the hold, counted up from the keel: its stuck crates, its open columns, and which walls its crates touch. */
export type SeenOpening = { crates: number; open: number[]; left: boolean; right: boolean; stuck: boolean };
/**
 * The opening rows of a hold: every row from the keel up to the highest one that holds a parcel. A
 * stray parcel above an empty row is still read, with the empty rows below it, so it shows as extra rows.
 */
export function openingSeen(start: Pick<CargoState, "board">): SeenOpening[] {
  const out: SeenOpening[] = [],
    first = start.board.findIndex(Boolean),
    top = first < 0 ? ROWS : Math.floor(first / COLS);
  for (let row = ROWS - 1; row >= top; row--) {
    const line = start.board.slice(row * COLS, (row + 1) * COLS);
    out.push({
      crates: line.filter(Boolean).length,
      open: line.flatMap((p, c) => (p ? [] : [c])),
      left: !!line[0],
      right: !!line[COLS - 1],
      stuck: line.every((p) => p === null || (p.stuck && p.kind === "crate")),
    });
  }
  return out;
}
/** Problems with a level's opening hold: the spec's number of rows, 5 stuck crates around one 4-wide gap each, on alternating edges in World 6, and nothing above. */
export function openingProblems(level: LevelId, world: WorldSpec, seen: readonly SeenOpening[]): string[] {
  const out: string[] = [];
  if (seen.length !== world.opening) out.push(`${level}: ${seen.length} opening rows, spec ${world.opening}`);
  seen.forEach((row, j) => {
    const gap = row.open.length === 4 && row.open[3] - row.open[0] === 3;
    if (!row.stuck || row.crates !== 5 || !gap) out.push(`${level}: opening row ${j} is not 5 stuck crates around one 4-wide gap`);
    // Counted up from the keel, even rows touch the left wall only and odd rows the right wall only.
    if (world.edges && (row.left !== (j % 2 === 0) || row.right !== (j % 2 === 1))) out.push(`${level}: opening row ${j} is not on the ${j % 2 ? "right" : "left"} edge`);
  });
  return out;
}

/**
 * What a level run saw, in one replay: every tide row measured on the keel row as it rose (the first
 * one's `loads` counts from the start), and the rows sent just before and just after the lock that
 * started the sail-out (null if the run never sailed).
 */
export type LevelSeen = { tides: SeenTide[]; sailed: readonly [number, number] | null };
export function levelSeen(engine: CargoEngine, start: CargoState, inputs: readonly BotInput[]): LevelSeen {
  const tides: SeenTide[] = [];
  let prev = start,
    lastTideLoads = 0,
    sailed: readonly [number, number] | null = null;
  replay(engine, start, inputs, (s) => {
    if (s.tides > prev.tides) {
      tides.push({ ...keelTide(s), loads: s.loads - lastTideLoads });
      lastTideLoads = s.loads;
    }
    if (s.phase === "sail" && prev.phase !== "sail") sailed = [prev.lines, s.lines];
    prev = s;
  });
  return { tides, sailed };
}
/**
 * Problems with the tide rows one level run measured, against the spec: none where the world has no
 * tide; otherwise every row is one open gap among stuck crates at the engine's own gap, as wide as the
 * world's rule, arriving after exactly the level's loads (2 more with Helper) every time, with a
 * shifting gap 2 columns right of the one before (the first at column 2).
 */
export function levelTideProblems(level: LevelId, helper: boolean, world: WorldSpec, tides: readonly SeenTide[]): string[] {
  const out: string[] = [],
    tide = world.tide,
    name = `${level} Helper ${helper ? "on" : "off"}`;
  if (!tide) return tides.length ? [`${name}: ${tides.length} tide rows rose, spec none`] : [];
  const every = tide.loads[Number(level.split("-")[1]) - 1] + (helper ? 2 : 0);
  tides.forEach((t, i) => {
    if (!t.wellFormed) out.push(`${name}: tide ${i} is not one open gap among stuck crates`);
    if (t.gap !== t.stateGap) out.push(`${name}: tide ${i} opens at column ${t.gap}, not the engine's ${t.stateGap}`);
    if (t.width !== tide.width) out.push(`${name}: tide ${i} is ${t.width} wide, spec ${tide.width}`);
    if (t.loads !== every) out.push(`${name}: tide ${i} came ${t.loads} loads after the one before, spec ${every}`);
    if (tide.shift) {
      const want = ((i ? tides[i - 1].gap : 0) + SHIFT_STEP) % (COLS - tide.width + 1);
      if (t.gap !== want) out.push(`${name}: shifting tide ${i} opens at column ${t.gap}, not ${want}`);
    }
  });
  return out;
}

/** Problems with when a level run sailed: rows sent just before the winning lock were short of the spec's target, and the lock reached it. */
export function targetProblems(level: LevelId, target: number, seen: Pick<LevelSeen, "sailed">): string[] {
  if (!seen.sailed) return [`${level}: never sailed`];
  const [before, after] = seen.sailed;
  return before < target && after >= target ? [] : [`${level}: sailed going from ${before} to ${after} rows sent, spec target ${target}`];
}

/** A level round with a stack whose top is row `pileTop` (every stack row full but its last column) and the bundle turned with its top parcel on row 0 at `col`. */
export function levelPosition(level: LevelId, helper: boolean, pileTop: number, bundle: number, turn: number, col = SPAWN_COL): CargoState {
  const s = createCargo3D(level, 1, helper),
    board: (CargoParcel | null)[] = Array.from({ length: COLS * ROWS }, (_, i) => (Math.floor(i / COLS) >= pileTop && i % COLS !== COLS - 1 ? { kind: "fish", value: 1, stuck: false } : null)),
    piece = { ...s.piece, bundle, turn },
    row = -Math.min(...bundleCells(piece).map(([r]) => r));
  return { ...s, board, high: highWater(board), piece, row, col };
}
/** A vertical Canoe Mast with its top parcel on row 0 over the tallest column of the level's own opening hold. */
export function openingPosition(level: LevelId, helper: boolean): CargoState {
  const s = createCargo3D(level, 1, helper),
    piece = { ...s.piece, bundle: MAST, turn: 1 },
    [[, offset]] = bundleCells(piece),
    tops = Array.from({ length: COLS }, (_, c) => {
      let r = 0;
      while (r < ROWS && !s.board[r * COLS + c]) r++;
      return r;
    }),
    column = tops.indexOf(Math.min(...tops));
  return { ...s, piece, row: 0, col: column - offset };
}
/** The Canoe Mast, the tallest bundle, which stands four parcels high turned once. */
const MAST = 4;
/** The spec's time-to-act floors in milliseconds, Helper off and on (spec: "Time-to-act arithmetic"). */
export const WINDOW_FLOORS = { opening: [2000, 2625], mid: [1100, 1500], high: [LOCK_MS, HELPER_LOCK_MS], twoTall: [1100, 1500] } as const;
/** The measured windows a level gives, in milliseconds: the places the spec's time-to-act arithmetic names. */
export type LevelWindows = { stack: number; opening: number; mid: number; high: number; highResets: number; twoTall: number[] };
export function levelWindows(level: LevelId, helper: boolean, engine: CargoEngine = realEngine): LevelWindows {
  return {
    // A vertical mast over World 6's 5-row opening stack (pile top row 9).
    stack: timeToAct(levelPosition(level, helper, 9, MAST, 1), engine),
    // The same mast over this level's own opening hold.
    opening: timeToAct(openingPosition(level, helper), engine),
    mid: timeToAct(levelPosition(level, helper, 6, MAST, 1), engine),
    high: timeToAct(levelPosition(level, helper, 4, MAST, 1), engine),
    highResets: groundedWindow(levelPosition(level, helper, 4, MAST, 1), engine).resets,
    // The 2-tall bundles at the high-water line: Lashed Square, Corner Basket and Outrigger Boom.
    twoTall: [3, 2, 5].map((bundle) => timeToAct(levelPosition(level, helper, 4, bundle, 0), engine)),
  };
}
/** Problems with a level's measured windows against the spec's floors. */
export function windowProblems(level: LevelId, helper: boolean, w: LevelWindows): string[] {
  const out: string[] = [],
    h = helper ? 1 : 0,
    name = `${level} Helper ${helper ? "on" : "off"}`;
  if (w.stack < WINDOW_FLOORS.opening[h]) out.push(`${name}: a vertical mast over a 5-row stack locks after ${w.stack} ms, floor ${WINDOW_FLOORS.opening[h]} ms`);
  if (w.opening < WINDOW_FLOORS.opening[h]) out.push(`${name}: a vertical mast over the opening rows locks after ${w.opening} ms, floor ${WINDOW_FLOORS.opening[h]} ms`);
  if (w.mid < WINDOW_FLOORS.mid[h]) out.push(`${name}: a vertical mast mid-stack locks after ${w.mid} ms, floor ${WINDOW_FLOORS.mid[h]} ms`);
  if (w.high < WINDOW_FLOORS.high[h]) out.push(`${name}: a vertical mast at the high-water line locks after ${w.high} ms, floor ${WINDOW_FLOORS.high[h]} ms`);
  if (w.highResets !== MAX_LOCK_RESETS) out.push(`${name}: ${w.highResets} slides restarted the lock delay at the high-water line, not ${MAX_LOCK_RESETS}`);
  w.twoTall.forEach((ms, i) => {
    if (ms < WINDOW_FLOORS.twoTall[h]) out.push(`${name}: 2-tall bundle ${i} at the high-water line locks after ${ms} ms, floor ${WINDOW_FLOORS.twoTall[h]} ms`);
  });
  return out;
}
