import { describe, expect, it } from "vitest";
import { botPlay } from "../src/arcade/games/rail-parade/parade/bot";
import { createParade, paradeIn, paradeView, type ParadeState } from "../src/arcade/games/rail-parade/parade/engine";
import { FOUR, inside, isHedge, manhattan, toward, type ParadeGarden, type Square } from "../src/arcade/games/rail-parade/parade/garden";
import { ENDLESS_GARDEN, endlessSeeds, paradeLevel, paradeLevels, W1_SNAKE_FROM } from "../src/arcade/games/rail-parade/parade/levels";
import { proveEndlessRun, proveLevelRun } from "../src/arcade/games/rail-parade/parade/prove";
import { runway, scatter } from "../src/arcade/games/rail-parade/parade/spawn";
import { PARADE_SLOTS, RUNWAY, SPAWN_MIN_DISTANCE } from "../src/arcade/games/rail-parade/parade/tuning";
import { garden, sq } from "./helpers/parade";

/** Squares reachable from the head with the rest of the line as walls. */
function reachable(g: ParadeGarden, body: readonly Square[]): Set<string> {
  const seen = new Set([`${body[0].col},${body[0].row}`]),
    list = [body[0]];
  for (let i = 0; i < list.length; i++)
    for (const d of FOUR) {
      const q = toward(list[i], d),
        k = `${q.col},${q.row}`;
      if (!inside(g, q) || isHedge(g, q) || seen.has(k) || body.some((b) => b.col === q.col && b.row === q.row)) continue;
      seen.add(k);
      list.push(q);
    }
  return seen;
}

/** Replays a bot run arrival by arrival, calling `at` every time a pickup appears. */
function eachPickup(g: ParadeGarden, s: ParadeState, inputs: readonly (readonly [number, string])[], end: number, at: (s: ParadeState) => void) {
  const e = paradeIn(g, s.level);
  let i = 0;
  while (s.time < end) {
    const nextInput = i < inputs.length ? inputs[i][0] : Infinity,
      nextArrival = s.phase === "step" && !s.hold ? s.time + s.move!.ms - s.move!.elapsed : Infinity,
      to = Math.min(nextInput, nextArrival, end);
    const before = s.collected;
    s = e.step(s, { type: "tick" }, (to - s.time) / 1000);
    if (s.collected > before && s.pickup) at(s);
    while (i < inputs.length && inputs[i][0] === s.time) s = e.reduce(s, { type: "turn", direction: inputs[i++][1] as "up" });
  }
  return s;
}

describe("World 1: Garden Parade", () => {
  const world1 = paradeLevels.filter((l) => l.world === "w1");
  it("keeps its names, chick targets and three simple goals, with no step limits", () => {
    expect(world1.map((l) => l.id)).toEqual(["w1-1", "w1-2", "w1-3", "w1-4", "w1-5", "w1-6", "w1-7", "w1-8"]);
    expect(world1.map((l) => l.target)).toEqual([6, 6, 7, 7, 8, 8, 9, 9]);
    expect(paradeLevel("w1-3")!.name).toBe("Follow the leader");
    for (const l of world1) {
      expect(l.goals).toEqual([`Bring ${l.target} chicks to the nest`, "At most 1 bump", "No bumps"]);
      expect(l.rulesVersion).toBe(3);
      expect([l.cols, l.rows]).toEqual([12, 16]);
    }
  });

  it("is an open lawn with no snake in its first four levels, and a 3-square snake on row 1 from level 5", () => {
    for (const l of world1) {
      expect(l.hedges).toEqual([]);
      expect(l.snake).toEqual(l.index < W1_SNAKE_FROM ? null : { row: 1, span: 3 });
      const s = createParade(l, l.seeds[0]);
      expect(s.snake === null).toBe(l.index < W1_SNAKE_FROM);
      expect(paradeView(s).snake === null).toBe(l.index < W1_SNAKE_FROM);
    }
  });
});

describe("Endless", () => {
  it("uses one fixed garden: four fern squares and a 4-square snake on row 2, unchanged all run", () => {
    expect(ENDLESS_GARDEN.hedges).toHaveLength(4);
    expect(ENDLESS_GARDEN.snake).toEqual({ row: 2, span: 4 });
    const run = proveEndlessRun(endlessSeeds[0], false);
    expect(run.ok).toBe(true);
    const start = createParade("endless", endlessSeeds[0]);
    let views = 0;
    eachPickup(ENDLESS_GARDEN, start, run.inputs, run.state.time, (s) => {
      expect(paradeView(s).hedges).toEqual(ENDLESS_GARDEN.hedges);
      expect(s.snake!.cells).toHaveLength(4);
      views++;
    });
    expect(views).toBeGreaterThanOrEqual(59);
  });
});

describe("new mangoes", () => {
  it("appear on reachable squares at least two steps from the Islander, off the snake's row and off the line", () => {
    const cases: [ParadeGarden, ParadeState, readonly (readonly [number, string])[], number][] = [];
    for (const l of [paradeLevel("w1-2")!, paradeLevel("w1-8")!]) {
      const run = proveLevelRun(l, l.seeds[1], false);
      cases.push([l, createParade(l, l.seeds[1]), run.inputs, run.state.time]);
    }
    const run = proveEndlessRun(endlessSeeds[1], true);
    cases.push([ENDLESS_GARDEN, createParade("endless", endlessSeeds[1], true), run.inputs, run.state.time]);
    let checked = 0;
    for (const [g, s, inputs, end] of cases)
      eachPickup(g, s, inputs, end, (now) => {
        const p = now.pickup!;
        expect(manhattan(p, now.body[0])).toBeGreaterThanOrEqual(SPAWN_MIN_DISTANCE);
        expect(p.row).not.toBe(g.snake?.row ?? -1);
        expect(isHedge(g, p)).toBe(false);
        expect(now.body.some((b) => b.col === p.col && b.row === p.row)).toBe(false);
        expect(reachable(g, now.body).has(`${p.col},${p.row}`)).toBe(true);
        checked++;
      });
    expect(checked).toBeGreaterThan(70);
  });

  it("are spread uniformly over the squares that pass", () => {
    const g = garden({ snake: { row: 1, span: 3 } }),
      body = [sq(4, 12), sq(3, 12), sq(2, 12)],
      counts = new Map<string, number>();
    let rng = 7;
    for (let i = 0; i < 20000; i++) {
      const out = scatter(g, body, false, rng);
      rng = out.rng;
      expect(out.tier).toBe(0);
      counts.set(`${out.at.col},${out.at.row}`, (counts.get(`${out.at.col},${out.at.row}`) ?? 0) + 1);
    }
    // 192 squares, less the snake's row (12), the line (3) and the three open squares next to the head.
    expect(counts.size).toBe(192 - 12 - 3 - 3);
    const mean = 20000 / counts.size;
    for (const n of counts.values()) expect(Math.abs(n - mean)).toBeLessThan(mean * 0.5);
  });

  it("relax in a fixed order when nothing passes, and never sit under the line", () => {
    const small: ParadeGarden = { ...garden(), cols: 4, rows: 4, start: { body: [sq(1, 3), sq(0, 3), sq(0, 2)], direction: "right" } };
    // A coiled 15-square line leaves one square, next to the head: the distance rule gives way first.
    const coil = [sq(1, 1), sq(1, 2), sq(2, 2), sq(3, 2), sq(3, 3), sq(2, 3), sq(1, 3), sq(0, 3), sq(0, 2), sq(0, 1), sq(0, 0), sq(1, 0), sq(2, 0), sq(3, 0), sq(3, 1)];
    const one = scatter(small, coil, false, 3);
    expect(one.at).toEqual(sq(2, 1));
    expect(one.tier).toBeGreaterThan(0);
    // A pocket the head cannot reach: only the last rule, any open square off the line, is left.
    const walled = [sq(0, 0), sq(0, 1), sq(1, 1), sq(1, 0)];
    const pocket = scatter(small, walled, false, 3);
    expect(pocket.tier).toBe(3);
    expect(walled.some((b) => b.col === pocket.at.col && b.row === pocket.at.row)).toBe(false);
    // Never on the snake's row, even as the last resort.
    const rowOnly: ParadeGarden = { ...small, snake: { row: 1, span: 1 } };
    for (let seed = 0; seed < 50; seed++) {
      const out = scatter(rowOnly, walled, false, seed);
      expect(out.at.row).not.toBe(1);
      expect(walled.some((b) => b.col === out.at.col && b.row === out.at.row)).toBe(false);
    }
  });

  it("a regroup runway has four clear squares ahead, off the snake's row and never on the pickup", () => {
    for (const g of [...paradeLevels, ENDLESS_GARDEN])
      for (let row = 0; row < g.rows; row++)
        for (let col = 0; col < g.cols; col++) {
          const pickup = { col, row },
            r = runway(g, isHedge(g, pickup) ? null : pickup),
            dx = r.direction === "right" ? 1 : -1,
            cells = [...r.body, ...Array.from({ length: RUNWAY }, (_, i) => sq(r.body[0].col + (i + 1) * dx, r.body[0].row))];
          for (const p of cells) {
            expect(inside(g, p)).toBe(true);
            expect(isHedge(g, p)).toBe(false);
            expect(p.row).not.toBe(g.snake?.row ?? -1);
            if (!isHedge(g, pickup)) expect(p).not.toEqual(pickup);
          }
        }
  });
});

describe("the planning bot", () => {
  it("plays at most four swipes a second and never within 0.35 s of something new", () => {
    const l = paradeLevel("w1-5")!,
      run = botPlay(paradeIn(l, l.id), l, createParade(l, l.seeds[0]), { chicks: l.target });
    expect(run.ok).toBe(true);
    for (let i = 1; i < run.inputs.length; i++) expect(run.inputs[i][0] - run.inputs[i - 1][0]).toBeGreaterThanOrEqual(250);
    for (const [ms] of run.inputs) for (const a of run.appear) expect(ms < a || ms >= a + 350).toBe(true);
  });

  it("Endless keeps at most 40 in the line on a long run", () => {
    const run = proveEndlessRun(endlessSeeds[2], false);
    expect(run.ok).toBe(true);
    expect(run.state.body.length).toBeLessThanOrEqual(PARADE_SLOTS);
    expect(run.state.collected).toBeGreaterThanOrEqual(60);
  });
});
