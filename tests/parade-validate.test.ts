import { afterEach, describe, expect, it, vi } from "vitest";
import { advance, botPlay, type Engine } from "../src/arcade/games/rail-parade/parade/bot";
import { createParade, live, paradeEngine, paradeIn, paradeResult, paradeStars, validParade, type ParadeInput, type ParadeState } from "../src/arcade/games/rail-parade/parade/engine";
import { stepMsFor } from "../src/arcade/games/rail-parade/parade/garden";
import { ENDLESS_GARDEN, endlessSeeds, paradeLevel } from "../src/arcade/games/rail-parade/parade/levels";
import { proveEndlessRun, proveLevelRun } from "../src/arcade/games/rail-parade/parade/prove";
import { nextRandom } from "../src/arcade/types";
import { apart, tick } from "./helpers/parade";

const W15 = paradeLevel("w1-5")!,
  real: Engine = { step: paradeEngine.step!, reduce: paradeEngine.reduce };
type Timed = readonly [ms: number, input: ParadeInput];
const canonical = (s: ParadeState) => JSON.stringify({ ...s, carry: Math.round(s.carry * 1e9) });

/** Plays timed inputs, cutting the time between them with `slice` (seconds in, a list of steps out). */
function run(start: ParadeState, inputs: readonly Timed[], end: number, slice: (seconds: number, at: number) => number[]) {
  let s = start;
  const to = (ms: number) => {
    for (const dt of slice((ms - s.time) / 1000, s.time)) s = paradeEngine.step!(s, tick, dt);
  };
  for (const [ms, input] of inputs) {
    to(ms);
    expect(s.time).toBe(ms);
    s = paradeEngine.reduce(s, input);
  }
  to(end);
  return s;
}
const cut = (size: number) => (seconds: number) => {
  const out: number[] = [];
  let left = seconds;
  while (left > 1e-12) {
    const d = Math.min(size, left);
    out.push(d);
    left -= d;
  }
  return out;
};
function randomCut(seed: number) {
  let r = seed;
  return (seconds: number) => {
    const out: number[] = [];
    let left = seconds;
    while (left > 1e-12) {
      const [next, x] = nextRandom(r);
      r = next;
      const d = Math.min(left, 0.0001 + x * 0.05);
      out.push(d);
      left -= d;
    }
    return out;
  };
}

/** The bot's swipes on W1-5 plus awkward extras: a swipe on an arrival, a pause mid-step with a swipe in the count, Helper on and off. */
function script(): { start: ParadeState; inputs: Timed[]; end: number } {
  const level = W15,
    seed = level.seeds[2],
    bot = proveLevelRun(level, seed, false);
  expect(bot.ok).toBe(true);
  const inputs: Timed[] = bot.inputs.map(([ms, d]) => [ms, { type: "turn", direction: d }]);
  const mid = bot.inputs[3][0] + 1;
  inputs.push([mid, { type: "pause" }], [mid + 700, { type: "helper", value: true }], [mid + 900, { type: "resume" }], [mid + 1000, { type: "turn", direction: "up" }]);
  inputs.push([mid + 5000, { type: "helper", value: false }], [mid + 5263, { type: "turn", direction: "left" }], [mid + 5264, { type: "turn", direction: "down" }]);
  inputs.sort((a, b) => a[0] - b[0]);
  return { start: createParade(level, seed), inputs, end: bot.state.time + 12000 };
}

describe("same seed, same inputs, same run, however time is cut", () => {
  it("repeats exactly with many short steps, frame steps, uneven steps or long steps", () => {
    const { start, inputs, end } = script();
    const once = run(start, inputs, end, cut(1));
    expect(canonical(run(start, inputs, end, cut(1)))).toBe(canonical(once));
    for (const slicer of [cut(0.001), cut(1 / 60), cut(1 / 240), cut(0.0173), randomCut(9), randomCut(77)]) expect(canonical(run(start, inputs, end, slicer))).toBe(canonical(once));
    // The round really went somewhere: chicks, Helper and a pause.
    expect(once.collected).toBeGreaterThan(0);
    expect(once.helped).toBe(true);
  });

  it("Endless repeats exactly over a long run, cut in frames or in seconds", () => {
    const seed = endlessSeeds[4],
      bot = proveEndlessRun(seed, true);
    expect(bot.ok).toBe(true);
    const inputs: Timed[] = bot.inputs.map(([ms, d]) => [ms, { type: "turn", direction: d }]),
      start = createParade("endless", seed, true);
    const a = run(start, inputs, bot.state.time, cut(1)),
      b = run(start, inputs, bot.state.time, cut(1 / 60));
    expect(canonical(a)).toBe(canonical(b));
    expect(a).toMatchObject({ collected: bot.state.collected, body: bot.state.body });
  });
});

describe("no clock and no Math.random", () => {
  afterEach(() => vi.restoreAllMocks());
  it("plays whole rounds without reading the time or Math.random", () => {
    const boom = () => {
      throw new Error("read the clock or Math.random");
    };
    vi.spyOn(Math, "random").mockImplementation(boom);
    vi.spyOn(Date, "now").mockImplementation(boom);
    vi.spyOn(performance, "now").mockImplementation(boom);
    expect(proveLevelRun(W15, W15.seeds[0], true).ok).toBe(true);
    const { start, inputs, end } = script();
    expect(live(run(start, inputs, end, cut(1 / 60)))).toBe(false);
  });
});

/** Random play: swipes, waits of 1 to 20 ms, pauses, taps to go, Helper switches and Finish. */
function fuzz(level: typeof W15 | "endless", seed: number, rngSeed: number, actions: number) {
  const g = level === "endless" ? ENDLESS_GARDEN : level;
  let s = createParade(level, seed),
    r = rngSeed;
  const rand = () => {
    const [next, x] = nextRandom(r);
    r = next;
    return x;
  };
  let bumps = 0;
  for (let i = 0; i < actions && live(s); i++) {
    const x = rand(),
      prev = s;
    if (x < 0.84) s = paradeEngine.step!(s, tick, (1 + Math.floor(rand() * 20) + rand() * 0.999) / 1000);
    else if (x < 0.94) s = paradeEngine.reduce(s, { type: "turn", direction: (["up", "right", "down", "left"] as const)[Math.floor(rand() * 4)] });
    else if (x < 0.944) s = paradeEngine.reduce(s, { type: "pause" });
    else if (x < 0.97) s = paradeEngine.reduce(s, { type: "resume" });
    else if (x < 0.995) s = paradeEngine.reduce(s, { type: "helper", value: rand() < 0.5 });
    else if (level === "endless" && rand() < 0.02) s = paradeEngine.reduce(s, { type: "finish" });
    expect(validParade(s), `invalid at action ${i}`).toBe(true);
    apart(s);
    if (s.move) expect([stepMsFor(g, s.collected, false), stepMsFor(g, s.collected, true)]).toContain(s.move.ms);
    // Nobody is bumped by a fence, hedge or the parade without the whole grace pause first.
    if (s.impact && s.impact !== prev.impact) {
      bumps++;
      if (s.impact.kind !== "snake") {
        expect(prev.phase, `touch at action ${i} came without a grace pause`).toBe("grace");
        expect(prev.grace!.kind).toBe(s.impact.kind);
        expect(prev.grace!.guarded).toBe(s.impact.soft);
      }
    }
    // Protection never runs out inside a grace pause.
    if (prev.phase === "grace" && s.phase === "grace") expect(s.lives.invulnerable).toBe(prev.lives.invulnerable);
    // Nothing moves in a grace pause, a wait, a bonk or while held.
    if ((prev.phase === "grace" || prev.phase === "wait" || prev.hold) && (s.phase === prev.phase || s.hold) && s.move === prev.move) {
      expect(s.body).toEqual(prev.body);
      expect(s.snake).toEqual(prev.snake);
    }
  }
  return { s, bumps };
}

describe("every state a real run reaches is valid", () => {
  it.each([
    ["w1-5", 1],
    ["w1-5", 2],
    ["w1-1", 3],
    ["endless", 4],
    ["endless", 5],
  ] as const)("random play on %s (#%i): valid, the snake apart from the line, every wall touch graced first", (id, n) => {
    const level = id === "endless" ? "endless" : paradeLevel(id)!,
      seed = id === "endless" ? endlessSeeds[n % endlessSeeds.length] : (level as typeof W15).seeds[n],
      total = { bumps: 0 };
    for (let k = 0; k < 6; k++) total.bumps += fuzz(level, seed, n * 1000 + k, 6000).bumps;
    expect(total.bumps).toBeGreaterThan(0);
  });

  it("bot rounds stay valid at every arrival", () => {
    const e = paradeIn(W15, W15.id),
      bot = botPlay(e, W15, createParade(W15, W15.seeds[4]), { chicks: W15.target });
    let s = createParade(W15, W15.seeds[4]);
    for (const [ms, d] of bot.inputs) {
      while (s.time < ms) {
        s = advance(real, s, Math.min(ms - s.time, s.move ? s.move.ms - s.move.elapsed : ms - s.time));
        expect(validParade(s)).toBe(true);
        apart(s);
      }
      s = real.reduce(s, { type: "turn", direction: d });
    }
  });
});

describe("damaged states are refused", () => {
  /** A rich state: World 1 level 5 with a snake, chicks in the line, mid-step with a turn queued. */
  function rich() {
    const bot = proveLevelRun(W15, W15.seeds[1], false);
    let s = createParade(W15, W15.seeds[1]);
    for (const [ms, d] of bot.inputs) {
      s = real.reduce(advance(real, s, ms - s.time), { type: "turn", direction: d });
      if (s.collected >= 3 && s.phase === "step" && s.queue.length === 1) break;
    }
    expect(s.collected).toBeGreaterThanOrEqual(3);
    expect(validParade(s)).toBe(true);
    return s;
  }
  const s = rich();
  const damaged: [string, (s: ParadeState) => unknown][] = [
    ["an extra key", (s) => ({ ...s, extra: 1 })],
    ["a missing key", (s) => Object.fromEntries(Object.entries(s).filter(([k]) => k !== "rng"))],
    ["another version", (s) => ({ ...s, version: 2 })],
    ["a level not in the new garden", (s) => ({ ...s, level: "w2-1" })],
    ["a seed never proved", (s) => ({ ...s, seed: 12345 })],
    ["a gap in the line", (s) => ({ ...s, body: [s.body[0], ...s.body.slice(2)] })],
    ["the line on itself", (s) => ({ ...s, body: [s.body[0], s.body[1], s.body[0]] })],
    ["the line off the garden", (s) => ({ ...s, body: s.body.map((p) => ({ col: p.col + 12, row: p.row })) })],
    ["a line longer than its chicks", (s) => ({ ...s, collected: 0, score: 0, streak: 0, bestStreak: 0 })],
    ["the snake on the line", (s) => ({ ...s, snake: { cells: [s.body[1], s.body[1], s.body[1]], heading: "right" } })],
    ["the snake in pieces", (s) => ({ ...s, snake: { ...s.snake!, cells: [s.snake!.cells[0], s.snake!.cells[2], s.snake!.cells[1]] } })],
    ["the snake off its row", (s) => ({ ...s, snake: { ...s.snake!, cells: s.snake!.cells.map((c) => ({ ...c, row: 2 })) } })],
    ["the score not 40 a chick", (s) => ({ ...s, score: s.score + 1 })],
    ["a streak above the best", (s) => ({ ...s, streak: s.bestStreak + 1 })],
    ["hearts that do not match the hits", (s) => ({ ...s, lives: { ...s.lives, hearts: 2 } })],
    ["protection with no hit", (s) => ({ ...s, lives: { ...s.lives, invulnerable: 0.5 } })],
    ["Helper on but not helped", (s) => ({ ...s, helper: true, helped: false, lives: { ...s.lives, maxHearts: 5, hearts: 5 } })],
    ["a reversal queued", (s) => ({ ...s, queue: [s.queue[0], { up: "down", down: "up", left: "right", right: "left" }[s.queue[0]]] })],
    ["three queued turns", (s) => ({ ...s, queue: [s.queue[0], s.direction, s.queue[0]] })],
    ["a step that ramps the speed", (s) => ({ ...s, move: { ...s.move!, ms: s.move!.ms - 10 } })],
    ["a step back into Rilla", (s) => ({ ...s, move: { ...s.move!, next: s.body[1] } })],
    ["a step already done", (s) => ({ ...s, move: { ...s.move!, elapsed: s.move!.ms } })],
    ["a pickup under the line", (s) => ({ ...s, pickup: { ...s.pickup!, col: s.body[2].col, row: s.body[2].row } })],
    ["a pickup on the snake's row", (s) => ({ ...s, pickup: { ...s.pickup!, row: 1 } })],
    ["the nest too early", (s) => ({ ...s, pickup: { ...s.pickup!, kind: "nest" } })],
    ["a grace pause while stepping", (s) => ({ ...s, grace: { left: 40, dir: s.direction, kind: "fence", guarded: false } })],
    ["a hold while waiting", (s) => ({ ...s, phase: "wait", move: null, queue: [], hold: { stage: "held", left: 0, pending: null } })],
    ["a count past its length", (s) => ({ ...s, hold: { stage: "count", left: 99999, pending: null } })],
    ["over with hearts left", (s) => ({ ...s, phase: "over", end: "hearts", move: null, queue: [], carry: 0 })],
    ["ended with no reason", (s) => ({ ...s, phase: "stopped", end: null, move: null, queue: [], carry: 0 })],
    ["cleared short of the target", (s) => ({ ...s, phase: "cleared", end: "nest", cue: "nest", pickup: null, move: null, queue: [], carry: 0 })],
    ["time that is not whole", (s) => ({ ...s, time: s.time + 0.5 })],
    ["carry of a whole ms", (s) => ({ ...s, carry: 0.001 })],
    ["NaN in the clock", (s) => ({ ...s, time: Number.NaN })],
    ["an impact with no hit", (s) => ({ ...s, impact: { kind: "fence", col: 12, row: 3, soft: false } })],
    ["not an object", () => "parade"],
  ];
  it.each(damaged)("refuses %s", (_, damage) => {
    expect(validParade(damage(s))).toBe(false);
  });

  it("refuses a grace pause or bonk that does not add up", () => {
    const e = paradeIn(W15, W15.id);
    let g = createParade(W15, W15.seeds[0]);
    g = { ...g, body: [{ col: 10, row: 8 }, { col: 9, row: 8 }, { col: 8, row: 8 }] };
    g = e.reduce(g, { type: "turn", direction: "right" });
    while (g.phase === "step") g = advance(real, g, g.move!.ms - g.move!.elapsed);
    expect(g.phase).toBe("grace");
    expect(validParade(g)).toBe(true);
    expect(validParade({ ...g, grace: { ...g.grace!, guarded: true } })).toBe(false);
    expect(validParade({ ...g, grace: { ...g.grace!, left: 200 } })).toBe(false);
    expect(validParade({ ...g, grace: { ...g.grace!, dir: "up" } })).toBe(false);
    expect(validParade({ ...g, grace: { ...g.grace!, kind: "snake" } })).toBe(false);
    const b = advance(real, g, 80);
    expect(b.phase).toBe("bonk");
    expect(validParade(b)).toBe(true);
    expect(validParade({ ...b, streak: 1, bestStreak: 1, collected: 1, score: 40 })).toBe(false);
    expect(validParade({ ...b, lives: { ...b.lives, invulnerable: 0.5 } })).toBe(false);
    expect(validParade({ ...b, timer: 0 })).toBe(false);
  });
});

describe("a chick just joined when the round ends (the held tail never outlasts the round)", () => {
  const W11 = paradeLevel("w1-1")!,
    sq = (col: number, row: number) => ({ col, row }),
    right = (col: number, row: number) => [sq(col, row), sq(col - 1, row), sq(col - 2, row)];
  /** A real round standing on row 12 with a mango at `mango`: glide right onto it, so the tail holds next. */
  function joined(start: ParadeState, head: number, mango: number) {
    let s: ParadeState = { ...start, body: right(head, 12), direction: "right", pickup: { col: mango, row: 12, kind: "mango" } };
    expect(validParade(s)).toBe(true);
    s = real.reduce(s, { type: "turn", direction: "right" });
    while (s.collected === 0) s = advance(real, s, s.move!.ms - s.move!.elapsed);
    expect(s.grow).toBe(true);
    expect(validParade(s)).toBe(true);
    return s;
  }
  /** The mango one square before the fence: the step after it holds the tail. At the fence: the grace pause does. */
  const moments = (start: ParadeState) => {
    const stepping = advance(real, joined(start, 9, 10), 40),
      grace = advance(real, joined(start, 10, 11), 20);
    expect(stepping).toMatchObject({ phase: "step", grow: true });
    expect(grace).toMatchObject({ phase: "grace", grow: true });
    return [
      ["stepping", stepping],
      ["in the grace pause", grace],
      ["stepping, held by Pause", real.reduce(stepping, { type: "pause" })],
      ["in the grace pause, held by Pause", real.reduce(grace, { type: "pause" })],
      ["stepping, in the count", real.reduce(real.reduce(stepping, { type: "pause" }), { type: "resume" })],
    ] as const;
  };

  it("Finish in Endless", () => {
    for (const [when, s] of moments(createParade("endless", endlessSeeds[0]))) {
      const done = real.reduce(s, { type: "finish" });
      expect(done, when).toMatchObject({ phase: "stopped", end: "finish", grow: false });
      expect(validParade(done), when).toBe(true);
    }
  });

  it("Helper switched off after three hits", () => {
    const hits: Partial<ParadeState> = {
      lives: { hearts: 2, maxHearts: 5, invulnerable: 0, hit: 3 },
      impact: { kind: "fence", col: 12, row: 9, soft: false },
      cue: "regroup",
      event: 3,
    };
    for (const [when, s] of moments({ ...createParade(W11, W11.seeds[0], true), ...hits })) {
      const done = real.reduce(s, { type: "helper", value: false });
      expect(done, when).toMatchObject({ phase: "over", end: "helper", grow: false, hold: null });
      expect(validParade(done), when).toBe(true);
    }
  });
});

describe("damaged endings and cues are refused", () => {
  const W11 = paradeLevel("w1-1")!,
    fence = { kind: "fence" as const, col: 12, row: 12, soft: false };
  /** A real round that hits the fence on row 12 with the given lives, then plays `ms` more. */
  function toFence(start: ParadeState, ms: number) {
    let s: ParadeState = { ...start, body: [{ col: 10, row: 12 }, { col: 9, row: 12 }, { col: 8, row: 12 }], direction: "right", pickup: { col: 6, row: 5, kind: "mango" } };
    expect(validParade(s)).toBe(true);
    s = real.reduce(s, { type: "turn", direction: "right" });
    s = advance(real, s, s.move!.ms + ms);
    expect(validParade(s)).toBe(true);
    return s;
  }
  const lastHeart = (helper: boolean, hit: number): Partial<ParadeState> => ({
    lives: { hearts: (helper ? 5 : 3) - hit, maxHearts: helper ? 5 : 3, invulnerable: 0, hit },
    impact: fence,
    cue: "regroup",
    event: hit,
  });

  it("Endless cleared: Endless has no nest, and never awards stars", () => {
    const s = createParade("endless", endlessSeeds[0]),
      cleared: ParadeState = { ...s, phase: "cleared", end: "nest", cue: "nest", event: 1, pickup: null };
    expect(validParade({ ...s, phase: "stopped", end: "finish", cue: "finish", event: 1 })).toBe(true);
    expect(validParade(cleared)).toBe(false);
    expect(paradeStars(cleared)).toBe(0);
    expect(paradeResult(cleared)).toMatchObject({ stars: 0 });
  });

  it("hearts that are not the hearts left after the hits taken", () => {
    const over = toFence({ ...createParade(W11, W11.seeds[0]), ...lastHeart(false, 2) }, 20000);
    expect(over).toMatchObject({ phase: "over", end: "hearts", lives: { hearts: 0, hit: 3 } });
    expect(validParade({ ...over, lives: { ...over.lives, hit: 2 } })).toBe(false);
    expect(validParade({ ...over, lives: { ...over.lives, hit: 0 }, impact: null })).toBe(false);
    const going = toFence({ ...createParade(W11, W11.seeds[0]), ...lastHeart(false, 1) }, 0);
    expect(validParade({ ...going, lives: { ...going.lives, hearts: 3 } })).toBe(false);
  });

  it("Helper's ending while Helper is still on or was never used; out of hearts without every heart lost", () => {
    const start = { ...createParade(W11, W11.seeds[0], true), ...lastHeart(true, 4) },
      off = real.reduce(start, { type: "helper", value: false });
    expect(off).toMatchObject({ phase: "over", end: "helper", helper: false, helped: true, lives: { hearts: 0, maxHearts: 3, hit: 4 } });
    expect(validParade(off)).toBe(true);
    // Helper still on, every heart lost: that is out of hearts, never Helper's ending.
    expect(validParade({ ...off, helper: true, lives: { ...off.lives, maxHearts: 5, hit: 5 } })).toBe(false);
    expect(validParade({ ...off, helper: true, end: "hearts", lives: { ...off.lives, maxHearts: 5, hit: 5 } })).toBe(true);
    // Helper never used.
    expect(validParade({ ...off, helped: false, lives: { ...off.lives, hit: 3 } })).toBe(false);
    // Out of hearts, or the last heart's bump, with more hits than hearts: only switching Helper off does that.
    expect(validParade({ ...off, end: "hearts" })).toBe(false);
    const ending = advance(real, toFence({ ...createParade(W11, W11.seeds[0]), ...lastHeart(false, 2) }, 0), 80);
    expect(ending).toMatchObject({ phase: "ending", lives: { hit: 3 } });
    expect(validParade(ending)).toBe(true);
    expect(validParade({ ...ending, helped: true, lives: { ...ending.lives, hit: 4 } })).toBe(false);
  });

  it("a snake standing still on an open row", () => {
    const s = createParade(W15, W15.seeds[0]),
      going = real.reduce(s, { type: "turn", direction: "up" });
    expect(going.move!.snake).not.toBeNull();
    expect(validParade(going)).toBe(true);
    expect(validParade({ ...going, move: { ...going.move!, snake: null } })).toBe(false);
  });

  it("the ready cue outside the wait, and a regroup cue with no hit", () => {
    const s = createParade(W15, W15.seeds[0]),
      going = real.reduce(s, { type: "turn", direction: "up" });
    expect(validParade(going)).toBe(true);
    expect(validParade({ ...going, cue: "ready", event: 0 })).toBe(false);
    expect(validParade({ ...s, cue: "regroup", event: 1 })).toBe(false);
    expect(validParade({ ...s, ...{ lives: { hearts: 2, maxHearts: 3, invulnerable: 0, hit: 1 }, impact: fence }, cue: "regroup", event: 1 })).toBe(true);
  });
});
