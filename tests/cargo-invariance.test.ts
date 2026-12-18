import { describe, expect, it } from "vitest";
import { botPlay, realEngine, replay, type CargoEngine } from "../src/arcade/games/canoe-cargo/cargo/bot";
import { cargoResult, createCargo3D, maxHearts, validCargo3D, type CargoState } from "../src/arcade/games/canoe-cargo/cargo/engine";
import {
  helperAfterRescues,
  helperSwitchProblems,
  pauseMoments,
  pauseProblems,
  plainStates,
  proveHelperSwitches,
  proveRecoveryRun,
  recoveryProblems,
  rescueRowsProblems,
  switchHelper,
} from "../src/arcade/games/canoe-cargo/cargo/prove";
import { provedCargo } from "../src/arcade/games/canoe-cargo/cargo/proved";

const SEED = provedCargo.levels["w1-8"][0];
/** Up to `n` moments spread evenly through a list, always with the first and last. */
const spread = (ticks: readonly number[], n: number) =>
  ticks.length <= n ? [...ticks] : Array.from({ length: n }, (_, i) => ticks[Math.round((i * (ticks.length - 1)) / (n - 1))]);

describe("pausing and resuming changes nothing", () => {
  // One round that meets every moment: every third bundle is left to fall and lock by itself (so its
  // lock delay runs), a rescue is forced after six loads, and the level is then won (the sail-out).
  const start = createCargo3D("w1-8", SEED);
  const rich = botPlay(realEngine, start, { letFall: (s) => s.loads % 3 === 1, pileUp: (s) => s.loads >= 6 && s.rescues === 0 });
  const plain = plainStates(realEngine, start, rich.inputs);
  const moments = pauseMoments(realEngine, start, rich.inputs);
  // A second round that runs out of hearts, for the settle beat.
  const lost = botPlay(realEngine, start, { pileUp: () => true });
  const lostPlain = plainStates(realEngine, start, lost.inputs);
  const lostMoments = pauseMoments(realEngine, start, lost.inputs);

  it("plays the rich round to a win after one rescue, and the lost round to the end", () => {
    expect(rich.ok, rich.reason).toBe(true);
    expect([rich.state.phase, rich.state.rescues]).toEqual(["cleared", 1]);
    expect([lost.state.phase, lost.state.rescues]).toEqual(["over", 2]);
    expect([...moments.keys()].sort()).toEqual(["breath", "clear beat", "ending beat", "fall", "lock delay", "rescue", "rescue wait"]);
    expect(lostMoments.get("ending beat")!.length).toBeGreaterThan(900);
  });

  it.each(["fall", "lock delay", "breath", "clear beat", "rescue", "rescue wait", "ending beat"])("mid-%s: the same inputs give exactly the same round", (kind) => {
    const ticks = spread(moments.get(kind)!, 12);
    expect(ticks.length).toBeGreaterThan(0);
    for (const at of ticks) {
      const { kind: landed, problems } = pauseProblems(realEngine, start, rich.inputs, at, plain);
      expect(landed, `pause at ${at}`).toBe(kind);
      expect(problems, `pause at ${at}`).toEqual([]);
    }
  });

  it("mid-settle beat after the last heart: the same round to the end", () => {
    for (const at of spread(lostMoments.get("ending beat")!, 6)) {
      const { kind, problems } = pauseProblems(realEngine, start, lost.inputs, at, lostPlain);
      expect([kind, problems]).toEqual(["ending beat", []]);
    }
  });

  it("catches an engine whose pause forgets the row timer or the lock delay (broken case)", () => {
    const forgetful: CargoEngine = {
      ...realEngine,
      reduce: (s, input) => {
        const next = realEngine.reduce(s, input);
        return input.type === "pause" && next !== s ? { ...next, clock: 0, grounded: 0 } : next;
      },
    };
    for (const kind of ["fall", "lock delay"]) {
      const at = moments.get(kind)![Math.floor(moments.get(kind)!.length / 2)];
      expect(pauseProblems(forgetful, start, rich.inputs, at).problems.length, kind).toBeGreaterThan(0);
    }
  });
});

describe("Helper switched mid-round keeps every rule", () => {
  it.each([
    ["w1-8", false, [2, 5, 9, 14]],
    ["w1-3", true, [1, 4, 8]],
    ["w1-6", false, [3, 6]],
  ] as const)("%s starting with Helper %s: valid after every switch and still three stars", (level, helper, at) => {
    const { state, problems } = proveHelperSwitches(level, provedCargo.levels[level][0], helper, at);
    expect(problems).toEqual([]);
    expect(cargoResult(state)).toMatchObject({ stars: 3, helped: true });
  });

  it("Endless: switched six times on the way through the tides and the cap, with no rescue", () => {
    const { state, problems } = proveHelperSwitches("endless", provedCargo.endless[0], false, [20, 60, 100, 140, 180, 220], 70);
    expect(problems).toEqual([]);
    expect(state.lines).toBeGreaterThanOrEqual(70);
    expect(state.tides).toBeGreaterThan(3);
  });

  it("after 2 rescues, Helper off leaves 1 heart and the round goes on to a 1-star win", () => {
    const { after, problems } = helperAfterRescues("w1-5", provedCargo.levels["w1-5"][0], 2);
    expect(problems).toEqual([]);
    expect([after.phase, after.hearts, after.helped]).toEqual(["play", 1, true]);
    const end = botPlay(realEngine, after).state;
    expect(cargoResult(end)).toMatchObject({ cleared: true, stars: 1, helped: true });
  });

  it.each([3, 4])("after %i rescues, Helper off ends the round at once with no stars", (rescues) => {
    const { before, after, problems } = helperAfterRescues("w1-5", provedCargo.levels["w1-5"][0], rescues);
    expect(problems).toEqual([]);
    expect(before.rescues).toBe(rescues);
    expect([after.phase, after.hearts, validCargo3D(after)]).toEqual(["over", 0, true]);
    expect(cargoResult(after)).toMatchObject({ cleared: false, outcome: "game-over", stars: 0, helped: true });
  });

  it("Helper on after 2 rescues with it off brings the hearts up to 3", () => {
    const run = botPlay(realEngine, createCargo3D("w1-2", provedCargo.levels["w1-2"][0]), { pileUp: (s) => s.rescues < 2, until: (s) => s.rescues >= 2 && s.phase === "play" });
    const after = switchHelper(realEngine, run.state, true);
    expect(helperSwitchProblems(realEngine, run.state, after, true)).toEqual([]);
    expect([after.hearts, maxHearts(after) - after.rescues]).toEqual([3, 3]);
  });

  it("catches an engine that forgets spent rescues or keeps the old row timer (broken cases)", () => {
    const generous: CargoEngine = {
      ...realEngine,
      reduce: (s, input) => {
        const next = realEngine.reduce(s, input);
        return input.type === "helper" && next !== s && next.phase !== "over" ? { ...next, hearts: maxHearts(next) } : next;
      },
    };
    const run = botPlay(realEngine, createCargo3D("w1-2", provedCargo.levels["w1-2"][0], true), { pileUp: (s) => s.rescues < 1, until: (s) => s.rescues >= 1 && s.phase === "play" });
    const switched = switchHelper(generous, run.state, false);
    expect(helperSwitchProblems(generous, run.state, switched, false).some((p) => p.includes("hearts"))).toBe(true);

    const stale: CargoEngine = {
      ...realEngine,
      reduce: (s, input) => {
        const next = realEngine.reduce(s, input);
        return input.type === "helper" && next !== s ? { ...next, clock: s.clock } : next;
      },
    };
    const fresh = createCargo3D("w1-1", 5);
    const moving: CargoState = realEngine.step(fresh, { type: "tick" }, 0.6);
    expect(moving.clock).toBeGreaterThan(0);
    const late = switchHelper(stale, moving, true);
    expect(helperSwitchProblems(stale, moving, late, true).some((p) => p.includes("a row took"))).toBe(true);
  });
});

describe("recovery after a forced Big Wave Rescue", () => {
  it("is proved from a rescue forced after any number of loads in a sample level, and rows 0 to 5 are open after it", () => {
    const start = createCargo3D("w1-7", provedCargo.levels["w1-7"][1], true);
    for (const at of [0, 4, 9]) {
      const run = proveRecoveryRun("w1-7", provedCargo.levels["w1-7"][1], true, at);
      expect(run.problems, `after ${at} loads`).toEqual([]);
      expect(rescueRowsProblems(realEngine, start, run.inputs)).toEqual([]);
      replay(realEngine, start, run.inputs, (s) => expect(validCargo3D(s)).toBe(true));
    }
  });

  it("catches a player who keeps piling up after the rescue (broken case)", () => {
    const run = botPlay(realEngine, createCargo3D("w1-7", provedCargo.levels["w1-7"][1]), { pileUp: (s) => s.loads >= 3 && s.rescues < 2 });
    expect(recoveryProblems(run.state).length).toBeGreaterThan(0);
  });
});
