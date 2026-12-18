import { describe, expect, it } from "vitest";
import {
  ACTION_MS,
  botPlay,
  decodeInputs,
  encodeInputs,
  planBundle,
  REACTION_MS,
  realEngine,
  replay,
  sightOf,
  type BotInput,
  type CargoEngine,
} from "../src/arcade/games/canoe-cargo/cargo/bot";
import { cargoResult, createCargo3D, validCargo3D, type CargoState } from "../src/arcade/games/canoe-cargo/cargo/engine";
import {
  botNeeds,
  capPosition,
  capRowMs,
  gentlerProblems,
  groundedWindow,
  hiddenProblems,
  hiddenTwin,
  MAX_LOCK_RESETS,
  newRowMs,
  newTideLoads,
  timeToAct,
  timingProblems,
  todayRowMs,
  todayTideLoads,
} from "../src/arcade/games/canoe-cargo/cargo/prove";
import { ENDLESS_TIER_MS } from "../src/arcade/games/canoe-cargo/cargo/pace";

/** Every state the bot met while playing, one per input and beat, for the hidden-information check. */
function statesOf(start: CargoState, inputs: readonly BotInput[]): CargoState[] {
  const out: CargoState[] = [];
  replay(realEngine, start, inputs, undefined, (s) => {
    if (s.phase === "play") out.push(s);
  });
  return out;
}

describe("the planning bot plays like a careful child", () => {
  const start = createCargo3D("w1-4", 4242);
  const run = botPlay(realEngine, start);

  it("clears a World 1 level through the real engine with every state valid", () => {
    expect(run.ok, run.reason).toBe(true);
    expect(cargoResult(run.state)).toMatchObject({ cleared: true, stars: 3 });
    const end = replay(realEngine, start, run.inputs, (s) => expect(validCargo3D(s)).toBe(true));
    expect(end).toEqual(run.state);
  });

  it("waits 0.35 s after each bundle appears and sends at most 4 actions a second", () => {
    expect([REACTION_MS, ACTION_MS]).toEqual([350, 250]);
    expect(timingProblems(realEngine, start, run.inputs)).toEqual([]);
    const gaps = run.inputs.slice(1).map(([tick], i) => tick - run.inputs[i][0]);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(ACTION_MS);
    expect(run.inputs[0][0]).toBe(REACTION_MS);
  });

  it("flags inputs that come too soon (broken cases)", () => {
    const [first, second, ...rest] = run.inputs;
    const hurried: BotInput[] = [first, [first[0] + 100, second[1]], ...rest.map(([t, a]) => [t - 150, a] as BotInput)];
    expect(timingProblems(realEngine, start, hurried).some((p) => p.includes("ms after the input before"))).toBe(true);
    const early: BotInput[] = [[200, first[1]], ...run.inputs.slice(1)];
    expect(timingProblems(realEngine, start, early).some((p) => p.includes("after its bundle appeared"))).toBe(true);
    const woken: BotInput[] = [...run.inputs.slice(0, 3), [run.inputs[3][0], "continue"], ...run.inputs.slice(4)];
    expect(timingProblems(realEngine, start, woken).some((p) => p.includes("no bundle waiting"))).toBe(true);
  });

  it("flags a turn sent during a clear beat, which the buffer would run on the next bundle's first frame (broken case)", () => {
    // Find a drop that sent rows: its clear beat lasts 340 ms, so a turn 250 ms later falls inside it.
    let at = -1;
    replay(realEngine, start, run.inputs, undefined, (s, [tick, action]) => {
      if (at < 0 && action === "drop" && realEngine.reduce(s, { type: "drop" }).phase === "clear") at = tick;
    });
    expect(at).toBeGreaterThan(0);
    const sneaky: BotInput[] = [...run.inputs, [at + ACTION_MS, "rotate"] as BotInput].sort((a, z) => a[0] - z[0]);
    expect(timingProblems(realEngine, start, sneaky).some((p) => p.includes("during the clear"))).toBe(true);
  });

  it("reads only what a child can see: the seed and open bag never change a plan", () => {
    const sight = sightOf(start);
    expect(Object.keys(sight)).not.toContain("seed");
    expect(Object.keys(sight)).not.toContain("bag");
    const states = statesOf(start, run.inputs);
    expect(states.length).toBeGreaterThan(10);
    expect(hiddenProblems((s) => planBundle(sightOf(s)), states)).toEqual([]);
    // The same bundles seen, with a different seed and bag behind them: the first bundle's plan is the same.
    expect(planBundle(sightOf(hiddenTwin(start)))).toEqual(planBundle(sightOf(start)));
  });

  it("catches a planner that peeks at the open bag (broken case)", () => {
    const states = statesOf(start, run.inputs);
    const peeking = (s: CargoState) => (s.bag[0] === 1 || s.seed % 2 ? ["drop"] : planBundle(sightOf(s)));
    expect(hiddenProblems(peeking, states).length).toBeGreaterThan(0);
  });

  it("sends the dare's multi-row send on World 1's sixth level, Helper off and on", () => {
    for (const helper of [false, true]) {
      const dare = botPlay(realEngine, createCargo3D("w1-6", 77, helper), { rows: 2 });
      expect(dare.state.bestRows, `Helper ${helper}`).toBeGreaterThanOrEqual(2);
      expect(cargoResult(dare.state)?.stars).toBe(3);
    }
  });

  it("writes recorded inputs as compact text and reads them back exactly", () => {
    const text = encodeInputs(run.inputs);
    expect(text).toMatch(/^(\d*[tlrhdc])+$/);
    expect(decodeInputs(text)).toEqual(run.inputs);
    const odd: BotInput[] = [[350, "rotate"], [600, "left"], [850, "hold"], [1300, "drop"], [2600, "continue"], [2950, "right"]];
    expect(decodeInputs(encodeInputs(odd))).toEqual(odd);
  });
});

describe("Endless is gentler than today's at every tier (measured in both engines)", () => {
  it("falls strictly slower and raises tides strictly less often at every row count to 200, Helper off and on", () => {
    expect(gentlerProblems(200)).toEqual([]);
    // Spot checks of what was measured: the first tier, the cap, and today's floor.
    expect([newRowMs(0, false), todayRowMs(0, false)]).toEqual([800, 650]);
    expect([newRowMs(60, false), todayRowMs(60, false)]).toEqual([300, 100]);
    expect([newRowMs(60, true), todayRowMs(60, true)]).toEqual([375, 125]);
    expect([0, 10, 20, 30, 40, 50, 60].map((r) => [newTideLoads(r, false), todayTideLoads(r, false)])).toEqual([
      [null, 14],
      [14, 12],
      [12, 10],
      [11, 8],
      [10, 6],
      [9, 6],
      [8, 6],
    ]);
  });

  it("flags a tier that falls as fast as today's or a tide as often (broken cases)", () => {
    const fast = gentlerProblems(70, (lines, helper) => (lines >= 40 && lines < 50 ? todayRowMs(lines, helper) : newRowMs(lines, helper)));
    expect(fast.length).toBeGreaterThan(0);
    expect(fast[0]).toMatch(/^row 40 Helper false: .* not slower/);
    const often = gentlerProblems(70, undefined, (lines, helper) => (lines >= 50 ? todayTideLoads(lines, helper) : newTideLoads(lines, helper)));
    expect(often.some((p) => p.startsWith("row 50") && p.includes("not rarer"))).toBe(true);
  });
});

describe("time to act at Endless's 0.300 s a row cap (measured, Helper off and on)", () => {
  /** [pile top row, bundle, turn, Helper off ms, Helper on ms]: the spec's windows. */
  const windows: [number, number, number, number, number][] = [
    [9, 4, 1, 2000, 2625],
    [6, 4, 1, 1100, 1500],
    [4, 4, 1, 500, 750],
    [4, 3, 0, 1100, 1500],
    [4, 2, 0, 1100, 1500],
    [4, 5, 0, 1100, 1500],
  ];

  it("falls 0.300 s a row (0.375 s with Helper) at 60 rows and beyond", () => {
    expect([capRowMs(false), capRowMs(true)]).toEqual([300, 375]);
    expect(ENDLESS_TIER_MS[ENDLESS_TIER_MS.length - 1]).toBe(300);
  });

  it.each(windows)("pile top %i, bundle %i turned %i: locks after %i ms (%i ms with Helper)", (pileTop, bundle, turn, off, on) => {
    for (const [helper, want] of [[false, off], [true, on]] as const) {
      const s = capPosition(helper, pileTop, bundle, turn);
      expect(validCargo3D(s)).toBe(true);
      expect(timeToAct(s), `Helper ${helper}`).toBe(want);
    }
  });

  it("gives the bot room for its reaction and five actions above the opening stack (1.60 s of a 2.00 s window)", () => {
    expect(botNeeds(5)).toBe(1600);
    expect(timeToAct(capPosition(false, 9, 4, 1))).toBeGreaterThan(botNeeds(5));
  });

  it("lets a mast that lands at once on the high-water line be slid 15 times, each restarting the lock delay", () => {
    expect(MAX_LOCK_RESETS).toBe(15);
    expect(groundedWindow(capPosition(false, 4, 4, 1))).toEqual({ resets: 15, ms: 15 * ACTION_MS + 500 });
    expect(groundedWindow(capPosition(true, 4, 4, 1))).toEqual({ resets: 15, ms: 15 * ACTION_MS + 750 });
  });

  it("measures a different window when the engine runs time too fast (broken case)", () => {
    const hasty: CargoEngine = { ...realEngine, step: (s, input, dt) => realEngine.step(s, input, dt * 2) };
    expect(timeToAct(capPosition(false, 9, 4, 1), hasty)).not.toBe(2000);
    expect(groundedWindow(capPosition(false, 4, 4, 1), hasty).ms).not.toBe(4250);
  });
});
