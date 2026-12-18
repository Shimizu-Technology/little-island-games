import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { botPlay, decodeInputs, encodeInputs, realEngine, replay, type BotInput, type CargoEngine } from "../src/arcade/games/canoe-cargo/cargo/bot";
import { cargoResult, createCargo3D, validCargo3D, type CargoState } from "../src/arcade/games/canoe-cargo/cargo/engine";
import { COLS, ROWS } from "../src/arcade/games/canoe-cargo/cargo/tuning";
import {
  DARE_ROWS,
  ENDLESS_CAP_ROWS,
  ENDLESS_PROOF_ROWS,
  endlessSeen,
  levelProblems,
  newTideLoads,
  POOL,
  PROVED_LEVELS,
  proveLevelRun,
  SERVED_LEVELS,
  recoveryProblems,
  rescueRowsProblems,
  tideProblems,
  timingProblems,
  todayTideLoads,
} from "../src/arcade/games/canoe-cargo/cargo/prove";
import { provedCargo } from "../src/arcade/games/canoe-cargo/cargo/proved";
import { ENDLESS_TIER_MS } from "../src/arcade/games/canoe-cargo/cargo/pace";
import type { LevelId } from "../src/arcade/types";

type Pair = { off: string; on: string };
type Recovery = { seed: number; off: string[]; on: string[]; at?: { off: number[]; on: number[] } };
const proofs: {
  version: 1;
  levels: Record<string, Record<string, Pair>>;
  recovery: { proved: number; counts: Record<string, number>; levels: Record<string, Recovery> };
  endless: { rows: number; seeds: Record<string, Pair> };
} = JSON.parse(readFileSync(new URL("./fixtures/cargo-proofs.json", import.meta.url), "utf8"));
const runOf = (pair: Pair, helper: boolean) => decodeInputs(helper ? pair.on : pair.off);
/** The open cells on the keel row just after a tide rose. */
const tideWidth = (s: CargoState) => s.board.slice((ROWS - 1) * COLS).filter((p) => p === null).length;

/**
 * Replay a saved run and check every state it passes through, in plain code: one assertion per run,
 * not one per state, keeps the file quick. The message names the first invalid state.
 */
function replayValid(start: CargoState, inputs: readonly BotInput[]): { end: CargoState; invalid: string | null } {
  let count = 0,
    first: string | null = null;
  const end = replay(realEngine, start, inputs, (s) => {
    // The guard narrows a valid state away, so the fields the message needs are read first.
    const { tick, phase, loads } = s;
    if (validCargo3D(s)) return;
    count++;
    first ??= `tick ${tick} in ${phase} after ${loads} loads`;
  });
  return { end, invalid: first && `${count} invalid states, the first at ${first}` };
}
const W1 = PROVED_LEVELS.slice(0, 8);
const sha = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");
/** The load counts a level's kept recovery runs were forced after: every one in World 1, as CC1.04 saved them. */
const keptAt = (r: Recovery, helper: boolean) => r.at?.[helper ? "on" : "off"] ?? (helper ? r.on : r.off).map((_, i) => i);

describe("the proved seed pool for all 48 arcade levels", () => {
  it("serves 8 distinct proved seeds on each of w1-1 to w6-8, and Endless has its fixed proved seeds", () => {
    expect(PROVED_LEVELS).toEqual(Array.from({ length: 48 }, (_, i) => `w${Math.floor(i / 8) + 1}-${(i % 8) + 1}`));
    // proved.ts lists the 48 arcade levels, then Number Voyage's eight (cargo-voyage-proofs.test.ts).
    expect(Object.keys(provedCargo.levels)).toEqual([...SERVED_LEVELS]);
    expect(Object.keys(proofs.levels)).toEqual([...PROVED_LEVELS]);
    for (const level of PROVED_LEVELS) {
      const seeds = provedCargo.levels[level];
      expect(seeds).toHaveLength(POOL);
      expect(new Set(seeds).size).toBe(POOL);
      expect(Object.keys(proofs.levels[level]).map(Number).sort()).toEqual([...seeds].sort());
    }
    expect(provedCargo.endless.map(String).sort()).toEqual(Object.keys(proofs.endless.seeds).sort());
    expect(provedCargo.endless.length).toBeGreaterThanOrEqual(6);
  });

  it("keeps World 1 and Endless exactly as CC1.04 proved them: the same seeds and the same saved runs, byte for byte", () => {
    // Hashes of CC1.04's proved.ts and cargo-proofs.json entries for w1-1 to w1-8 and Endless.
    expect(sha({ levels: Object.fromEntries(W1.map((l) => [l, provedCargo.levels[l]])), endless: provedCargo.endless })).toBe("7c243a4658dac427a3f4a7441e4ff5cc4364615297bbec966284d2a90d0f9798");
    expect(
      sha({ levels: Object.fromEntries(W1.map((l) => [l, proofs.levels[l]])), recovery: Object.fromEntries(W1.map((l) => [l, proofs.recovery.levels[l]])), endless: proofs.endless }),
    ).toBe("b8ed6469c87c82dc0bca9ed80b65ba55e2b8a15f8155bed91ee44258aa0f72dd");
  });

  it.each(PROVED_LEVELS)("%s: every served seed earns an actual three-star result with no rescue, Helper off and on (replayed)", (level) => {
    let runs = 0,
      loads = 0;
    for (const seed of provedCargo.levels[level])
      for (const helper of [false, true]) {
        const start = createCargo3D(level, seed, helper),
          inputs = runOf(proofs.levels[level][seed], helper),
          { end, invalid } = replayValid(start, inputs);
        expect(invalid, `${level}:${seed} Helper ${helper}`).toBeNull();
        expect(levelProblems(level, helper, end), `${level}:${seed} Helper ${helper}`).toEqual([]);
        expect(cargoResult(end)).toMatchObject({ cleared: true, stars: 3, helped: helper });
        expect(end.rescues).toBe(0);
        expect(timingProblems(realEngine, start, inputs)).toEqual([]);
        runs++;
        loads += end.loads;
      }
    expect(runs).toBe(POOL * 2);
    // The script forced a rescue after every load count each of these runs reached, and recovered from each one.
    expect(proofs.recovery.counts[level]).toBe(loads);
  });

  it.each(Object.entries(DARE_ROWS))("%s: every served seed earns its dare (%i rows from one bundle), Helper off and on", (level, rows) => {
    expect(DARE_ROWS).toEqual({ "w1-6": 2, "w5-2": 3 });
    for (const seed of provedCargo.levels[level])
      for (const helper of [false, true]) {
        const end = replay(realEngine, createCargo3D(level as LevelId, seed, helper), runOf(proofs.levels[level][seed], helper));
        expect(end.bestRows, `${seed} Helper ${helper}`).toBeGreaterThanOrEqual(rows!);
        expect(cargoResult(end)?.facts).toEqual({ rows: end.bestRows });
        expect(cargoResult(end)?.stars).toBe(3);
      }
  });

  it("the bot made these runs: playing the first seed again on w1-1, w1-6, w1-8, w5-2 and w6-8 gives exactly the saved inputs", () => {
    for (const level of ["w1-1", "w1-6", "w1-8", "w5-2", "w6-8"] as const) {
      const seed = provedCargo.levels[level][0];
      for (const helper of [false, true]) {
        const saved = proofs.levels[level][seed];
        expect(encodeInputs(proveLevelRun(level, seed, helper).inputs), `${level} Helper ${helper}`).toBe(helper ? saved.on : saved.off);
      }
    }
  });

  it("names the first invalid state a replay passes through (broken case)", () => {
    const level = "w2-3" as LevelId,
      seed = provedCargo.levels[level][0],
      inputs = runOf(proofs.levels[level][seed], false);
    expect(replayValid(createCargo3D(level, seed), inputs).invalid).toBeNull();
    // A round that claims a canoe it never sailed is invalid from its first state on.
    const { invalid } = replayValid({ ...createCargo3D(level, seed), canoes: 1 }, inputs);
    expect(invalid).toMatch(/^\d+ invalid states, the first at tick \d+ in play after 0 loads$/);
  });

  it("a run replayed on the wrong seed, or with its last drop missing, is not a proof (broken cases)", () => {
    const [a, b] = provedCargo.levels["w1-8"];
    const wrong = replay(realEngine, createCargo3D("w1-8", b), runOf(proofs.levels["w1-8"][a], false));
    expect(levelProblems("w1-8", false, wrong).length).toBeGreaterThan(0);
    const inputs = runOf(proofs.levels["w1-3"][provedCargo.levels["w1-3"][0]], false);
    const short = replay(realEngine, createCargo3D("w1-3", provedCargo.levels["w1-3"][0]), inputs.slice(0, -1));
    expect(levelProblems("w1-3", false, short)).toContain(`ended in ${short.phase}`);
  });

  it("a cleared three-star w1-6 run that never sent two rows at once fails on the dare alone (broken case)", () => {
    // The bot plays w1-6 without chasing the dare until a served seed gives a clean win made only of single rows.
    const level = "w1-6" as LevelId,
      runs = provedCargo.levels[level].map((seed) => botPlay(realEngine, createCargo3D(level, seed)).state),
      singles = runs.find((s) => s.phase === "cleared" && s.rescues === 0 && s.bestRows === 1);
    expect(singles, "a w1-6 win with single rows only").toBeDefined();
    expect(cargoResult(singles!)).toMatchObject({ cleared: true, stars: 3, facts: { rows: 1 } });
    expect(levelProblems(level, false, singles!)).toEqual(["best send 1 rows, dare needs 2"]);
  });
});

describe("post-rescue recovery (replayed)", () => {
  it("the script proved recovery from a rescue forced after every possible load count on every served seed", () => {
    // Each level's served runs above check its own count; together they make the total.
    expect(Object.keys(proofs.recovery.counts)).toEqual([...PROVED_LEVELS]);
    expect(proofs.recovery.proved).toBe(PROVED_LEVELS.reduce((n, l) => n + proofs.recovery.counts[l], 0));
    expect(W1.reduce((n, l) => n + proofs.recovery.counts[l], 0)).toBe(2042);
  });

  it.each(PROVED_LEVELS)("%s: from a rescue forced after 0 loads up to the last, the bot clears the rest with no further rescue", (level) => {
    const saved = proofs.recovery.levels[level];
    expect(saved.seed).toBe(provedCargo.levels[level][0]);
    for (const helper of [false, true]) {
      const points = helper ? saved.on : saved.off,
        at = keptAt(saved, helper),
        loads = replay(realEngine, createCargo3D(level, saved.seed, helper), runOf(proofs.levels[level][saved.seed], helper)).loads;
      // World 1 keeps a point for every load count; later worlds keep points spread from the first load count to the last.
      if (level.startsWith("w1-")) expect(points).toHaveLength(loads);
      else expect([points.length, at.length, at[0], at[at.length - 1]]).toEqual([at.length, Math.min(6, loads), 0, loads - 1]);
      points.forEach((text, i) => {
        const start = createCargo3D(level, saved.seed, helper),
          inputs = decodeInputs(text);
        let rescuedAt = -1;
        const end = replay(realEngine, start, inputs, (s) => {
          if (rescuedAt < 0 && s.rescues) rescuedAt = s.loads;
        });
        expect(recoveryProblems(end), `${level} Helper ${helper} after ${at[i]} loads`).toEqual([]);
        expect(rescuedAt).toBeGreaterThanOrEqual(at[i]);
        expect(cargoResult(end)).toMatchObject({ cleared: true, stars: 2 });
        expect(rescueRowsProblems(realEngine, start, inputs)).toEqual([]);
        expect(timingProblems(realEngine, start, inputs)).toEqual([]);
      });
    }
  });

  it("a replay that never reached its rescue is not a recovery, and a rescue that leaves a parcel in rows 0 to 5 is caught (broken cases)", () => {
    const saved = proofs.recovery.levels["w1-4"],
      start = createCargo3D("w1-4", saved.seed),
      plainRun = runOf(proofs.levels["w1-4"][saved.seed], false);
    expect(rescueRowsProblems(realEngine, start, plainRun)).toEqual(["no rescue wait was reached"]);
    expect(recoveryProblems(replay(realEngine, start, plainRun))[0]).toMatch(/^0 rescues/);
    // This engine's rescue leaves one parcel behind on row 5.
    const leaky: CargoEngine = {
      ...realEngine,
      step: (s, input, dt) => {
        const next = realEngine.step(s, input, dt);
        if (next.phase !== "wait" || s.phase === "wait") return next;
        const board = [...next.board];
        board[5 * COLS] = { kind: "fish", value: 1, stuck: false };
        return { ...next, board };
      },
    };
    const forced = decodeInputs(saved.off[2]);
    expect(rescueRowsProblems(realEngine, start, forced)).toEqual([]);
    expect(rescueRowsProblems(leaky, start, forced).some((p) => p.startsWith("rows 0 to 5 not empty"))).toBe(true);
  });
});

describe(`Endless: ${ENDLESS_PROOF_ROWS - ENDLESS_CAP_ROWS} rows past the ${ENDLESS_CAP_ROWS}-row cap with no rescue (replayed)`, () => {
  it.each(provedCargo.endless.map((seed) => [seed]))("seed %i, Helper off and on: every tier, every tide pattern, gentler than today", (seed) => {
    for (const helper of [false, true]) {
      const start = createCargo3D("endless", seed, helper),
        inputs = runOf(proofs.endless.seeds[seed], helper),
        { end, invalid } = replayValid(start, inputs);
      expect(invalid, `endless ${seed} Helper ${helper}`).toBeNull();
      expect(end.lines, `Helper ${helper}`).toBeGreaterThanOrEqual(ENDLESS_PROOF_ROWS);
      expect(end.rescues).toBe(0);
      expect(timingProblems(realEngine, start, inputs)).toEqual([]);
      const seen = endlessSeen(realEngine, start, inputs);
      expect(seen.tiers).toEqual(ENDLESS_TIER_MS.map((_, i) => i));
      // Measured on the hold: no tide in the first tier, then wide 4, shifting 3 (2 columns right each rise) and narrow 2.
      expect(tideProblems(seen)).toEqual([]);
      expect([...new Set(seen.tides.map((t) => t.width))]).toEqual([4, 3, 2]);
      expect(seen.tides.filter((t) => t.width === 3).length).toBeGreaterThan(1);
      expect(Math.min(...seen.tides.map((t) => t.lines))).toBeGreaterThanOrEqual(10);
      for (const tide of seen.tides.filter((t) => t.loads >= 0)) {
        // Measured loads between tide rows: at least the new cadence, and more than today's at the same row count.
        expect(tide.loads).toBeGreaterThanOrEqual(newTideLoads(tide.lines, helper)!);
        expect(tide.loads).toBeGreaterThan(todayTideLoads(tide.lines, helper));
      }
    }
  });

  it("an engine that raises a wrong tide row fails the measured check (broken cases)", () => {
    const seed = provedCargo.endless[0],
      start = createCargo3D("endless", seed),
      inputs = runOf(proofs.endless.seeds[seed], false);
    /** An engine whose tide rows come out changed by `change`, given the round before and just after the rise. */
    const wrongRise = (change: (before: CargoState, after: CargoState) => CargoState): CargoEngine => ({
      ...realEngine,
      step: (s, input, dt) => {
        const next = realEngine.step(s, input, dt);
        return next.tides > s.tides ? change(s, next) : next;
      },
    });
    const keelWith = (after: CargoState, open: (c: number) => boolean): CargoState => ({
      ...after,
      board: [...after.board.slice(0, (ROWS - 1) * COLS), ...Array.from({ length: COLS }, (_, c) => (open(c) ? null : { kind: "crate" as const, value: 1, stuck: true }))],
    });
    // One more open cell than the rule allows.
    const wide = wrongRise((_, after) => {
      const width = tideWidth(after),
        from = after.gap + width < COLS ? after.gap : after.gap - 1;
      return { ...keelWith(after, (c) => c >= from && c <= from + width), gap: from };
    });
    expect(tideProblems(endlessSeen(wide, start, inputs)).some((p) => p.includes("wide, not"))).toBe(true);
    // A shifting gap that moves 1 column instead of 2.
    const lazy = wrongRise((before, after) => {
      if (tideWidth(after) !== 3) return after;
      const gap = (before.gap + 1) % (COLS - 2);
      return { ...keelWith(after, (c) => c >= gap && c < gap + 3), gap };
    });
    expect(tideProblems(endlessSeen(lazy, start, inputs)).some((p) => p.startsWith("shifting tide"))).toBe(true);
    // The real engine's rows pass.
    expect(tideProblems(endlessSeen(realEngine, start, inputs))).toEqual([]);
  });

  it("a run cut short is not a proof (broken case)", () => {
    const seed = provedCargo.endless[0],
      inputs = runOf(proofs.endless.seeds[seed], false);
    const end = replay(realEngine, createCargo3D("endless", seed), inputs.slice(0, Math.floor(inputs.length / 2)));
    expect(end.lines).toBeLessThan(ENDLESS_PROOF_ROWS);
  });
});
