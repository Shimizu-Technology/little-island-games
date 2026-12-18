/**
 * What it takes to prove Canoe Cargo fair (spec: "Fairness and certification", the time-to-act
 * arithmetic and the today-against-new tables; issue CC1.04). Pure: scripts/arcade/prove-cargo.ts
 * searches and saves, and the tests replay what was saved and run the rest.
 *
 * Every check takes the engine as a parameter, so a test can hand it a deliberately broken engine and
 * see the check fail. CC1.07 extends PROVED_LEVELS and DARE_ROWS to Worlds 2 to 6.
 */
import { allLevelIds, type LevelId } from "../../../types";
import { cargoCadence as todayCadence, cargoStep as stepToday, createCargo as createToday } from "../engine";
import { advance, beatLeft, botPlay, realEngine, replay, REACTION_MS, ACTION_MS, type BotInput, type BotRun, type CargoEngine } from "./bot";
import { bundleCells, cargoDone, cargoResult, createCargo3D, fits, highWater, maxHearts, rowClock, tideEvery, validCargo3D, type CargoParcel, type CargoState } from "./engine";
import { ENDLESS_TIER_MS, ENDLESS_TIER_ROWS, endlessTier, fallMs, tideRule, type CargoLevelId } from "./pace";
import { CLOCK_PER_TICK, COLS, COUNT_MS, MAX_LOCK_RESETS, RESCUE_ROWS, ROWS, SHIFT_STEP, SPAWN_COL } from "./tuning";

export const HELPERS = [false, true] as const;
/** Served seeds per level. */
export const POOL = 8;
/** The levels whose seed pools are proved here: all 48 arcade levels, w1-1 to w6-8 (Number Voyage comes with CC1.13). */
export const PROVED_LEVELS: readonly LevelId[] = allLevelIds.filter((id) => !id.startsWith("learn-"));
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
/** Replay an Endless run and note its tiers, and measure every tide row on the keel row of the hold. */
export function endlessSeen(engine: CargoEngine, start: CargoState, inputs: readonly BotInput[]): EndlessSeen {
  const tiers = new Set<number>(),
    tides: SeenTide[] = [];
  let prev = start,
    lastTideLoads = -1;
  replay(engine, start, inputs, (s) => {
    tiers.add(endlessTier(s.lines));
    if (s.tides > prev.tides) {
      // The replay stops each step where a beat ends, so the new row is still the keel row here.
      const keel = s.board.slice((ROWS - 1) * COLS),
        open = keel.flatMap((p, c) => (p ? [] : [c])),
        gap = open.length ? open[0] : -1,
        wellFormed = open.length > 0 && open[open.length - 1] - gap === open.length - 1 && keel.every((p) => p === null || (p.stuck && p.kind === "crate"));
      // The first tide counts loads from when tides began; later ones from the tide before.
      tides.push({ lines: s.lines, width: open.length, gap, stateGap: s.gap, wellFormed, loads: lastTideLoads < 0 ? -1 : s.loads - lastTideLoads });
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

// ---- Today's Canoe Cargo against the new one ----

/** Today's Endless round (the 2D engine, read only) with `lines` rows sent. */
const todayAt = (lines: number, helper: boolean) => ({ ...createToday("endless", 1, helper), lines });
/** Milliseconds a row takes to fall in today's Endless, measured by stepping its own engine 1 ms at a time. */
export function todayRowMs(lines: number, helper: boolean): number {
  let s = todayAt(lines, helper);
  const start = s.row;
  for (let ms = 1; ms <= 5000; ms++) {
    s = stepToday(s, { type: "idle" }, 0.001);
    if (s.row !== start) return ms;
  }
  return -1;
}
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
/** Loads between tide rows: today's cadence, and the new one (null where no tide rises). */
export const todayTideLoads = (lines: number, helper: boolean) => todayCadence(todayAt(lines, helper)) + (helper ? 2 : 0);
export function newTideLoads(lines: number, helper: boolean): number | null {
  const rule = tideRule("endless", lines);
  return rule ? tideEvery(rule, helper) : null;
}
/**
 * Every Endless row count up to `rows`, Helper off and on: the new fall must be strictly slower
 * than today's (measured in both engines) and tides strictly less frequent (or none at all).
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
