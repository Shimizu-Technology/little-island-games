/**
 * p1.04: Rail Parade's six worlds as data (spec: Speed, "What makes each world different", Goals,
 * Fairness). Each world matches the spec table, no world is ever easier than the one before it,
 * Helper is never harder, every garden keeps the layout rules, and the new proved seeds are kept
 * apart from today's certified pools.
 */
import { describe, expect, it } from "vitest";
import { createLives } from "../src/arcade/lives";
import { certified } from "../src/arcade/games/rail-parade/certified";
import { railLevel, railLevels } from "../src/arcade/games/rail-parade/engine";
import { createParade, graceMsFor } from "../src/arcade/games/rail-parade/parade/engine";
import { FOUR, inside, isHedge, openSquares, stepMsFor, toward, type ParadeGarden } from "../src/arcade/games/rail-parade/parade/garden";
import { ENDLESS_GARDEN, PARADE_WORLDS, paradeLevel, paradeLevels, type ParadeLevel, learnLevels } from "../src/arcade/games/rail-parade/parade/levels";
import { proved } from "../src/arcade/games/rail-parade/parade/proved";
import { layoutProblems, SEEDS_PER_LEVEL } from "../src/arcade/games/rail-parade/parade/prove";

/** The spec's table: chick targets at levels 1 and 8, hedge squares, the snake, and step time at levels 1 and 8. */
const SPEC = {
  w1: { chicks: [6, 9], hedges: 0, snake: { row: 1, span: 3 }, step: [263, 245] },
  w2: { chicks: [9, 12], hedges: 4, snake: { row: 1, span: 4 }, step: [242, 224] },
  w3: { chicks: [12, 15], hedges: 8, snake: { row: 2, span: 5 }, step: [221, 203] },
  w4: { chicks: [15, 18], hedges: 10, snake: { row: 2, span: 5 }, step: [200, 186] },
  w5: { chicks: [18, 21], hedges: 12, snake: { row: 2, span: 6 }, step: [184, 177] },
  w6: { chicks: [21, 24], hedges: 14, snake: { row: 2, span: 6 }, step: [176, 172] },
} as const;
const WORLDS = Object.keys(SPEC) as (keyof typeof SPEC)[];
const ordinary = railLevels.filter((l) => l.world !== "learn");

/** One row of the difficulty table: a smaller step is harder; more chicks, hedges or snake is harder. */
type Row = { id: string; step: number; chicks: number; hedges: number; snake: number };
const row = (l: ParadeLevel): Row => ({ id: l.id, step: l.stepMs, chicks: l.target, hedges: l.hedges.length, snake: l.snake?.span ?? 0 });
/** Every place a level is easier than the level before it. */
function easings(rows: readonly Row[]): string[] {
  const out: string[] = [];
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1],
      b = rows[i];
    if (b.step > a.step) out.push(`${b.id} steps slower than ${a.id}`);
    if (b.chicks < a.chicks) out.push(`${b.id} has fewer chicks than ${a.id}`);
    if (b.hedges < a.hedges) out.push(`${b.id} has fewer hedge squares than ${a.id}`);
    if (b.snake < a.snake) out.push(`${b.id} has a shorter snake than ${a.id}`);
  }
  return out;
}

/** What breaks the layout rules in a garden, each rule checked on its own. */
function layoutBreaks(g: ParadeGarden): string[] {
  const out: string[] = [],
    hedged = new Set<string>();
  for (const h of g.hedges) {
    if (!Number.isInteger(h.col) || !Number.isInteger(h.row) || !inside(g, h)) out.push(`hedge at ${h.col},${h.row} off the garden`);
    if (hedged.has(`${h.col},${h.row}`)) out.push(`hedge at ${h.col},${h.row} twice`);
    hedged.add(`${h.col},${h.row}`);
    if (h.row === 0 || h.col === 0 || h.col === g.cols - 1 || h.row >= g.rows - 2) out.push(`hedge at ${h.col},${h.row} off the open edge`);
    if (g.snake && h.row === g.snake.row) out.push(`hedge at ${h.col},${h.row} on the snake's lane`);
  }
  const open = openSquares(g),
    ways = (p: { col: number; row: number }) => FOUR.map((d) => toward(p, d)).filter((q) => inside(g, q) && !isHedge(g, q));
  for (const p of open) if (ways(p).length < 2) out.push(`one-square dead end at ${p.col},${p.row}`);
  const seen = new Set([`${open[0].col},${open[0].row}`]),
    list = [open[0]];
  for (let i = 0; i < list.length; i++)
    for (const q of ways(list[i]))
      if (!seen.has(`${q.col},${q.row}`)) {
        seen.add(`${q.col},${q.row}`);
        list.push(q);
      }
  if (seen.size !== open.length) out.push(`${open.length - seen.size} open squares cut off`);
  return out;
}

describe("the six worlds", () => {
  it("are the 48 levels of today, with their ids, names and chick targets (each world's third level now follows the leader)", () => {
    expect(paradeLevels.map((l) => l.id)).toEqual(ordinary.map((l) => l.id));
    for (const l of paradeLevels) {
      const old = railLevel(l.id);
      expect([l.world, l.index, l.target], l.id).toEqual([old.world, old.index, old.target]);
      expect(l.name, l.id).toBe(l.index === 3 ? "Follow the leader" : old.name);
      expect(l.goals).toEqual([`Bring ${l.target} chicks to the nest`, "At most 1 bump", "No bumps"]);
      expect(l.rulesVersion, l.id).toBe(3);
      expect([l.cols, l.rows]).toEqual([12, 16]);
    }
  });

  it.each(WORLDS)("%s matches the spec table: hedges, snake, chick targets and steady speed", (w) => {
    const spec = SPEC[w],
      levels = paradeLevels.filter((l) => l.world === w);
    expect(levels.map((l) => l.index)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect([levels[0].target, levels[7].target]).toEqual(spec.chicks);
    expect([levels[0].stepMs, levels[7].stepMs]).toEqual(spec.step);
    for (const l of levels) {
      expect(l.hedges, l.id).toHaveLength(spec.hedges);
      expect(l.hedges).toEqual(levels[0].hedges);
      expect(l.snake, l.id).toEqual(w === "w1" && l.index < 5 ? null : spec.snake);
      // Steady from the first chick to the nest, and only the first level of World 1 teaches with a fixed mango.
      for (let n = 0; n <= l.target; n++) expect(stepMsFor(l, n, false), l.id).toBe(l.stepMs);
      expect(l.firstPickup === null, l.id).toBe(l.id !== "w1-1");
    }
  });

  it("each have their own garden", () => {
    const layouts = PARADE_WORLDS.map((w) => JSON.stringify(w.hedges));
    expect(new Set(layouts).size).toBe(6);
    expect(layouts).not.toContain(JSON.stringify(ENDLESS_GARDEN.hedges));
  });
});

describe("never easier", () => {
  it("no level is easier than the one before it, from W1-1 to W6-8", () => {
    expect(easings(paradeLevels.map(row))).toEqual([]);
    expect(paradeLevels.at(-1)).toMatchObject({ id: "w6-8", stepMs: 172, target: 24 });
  });

  it("names any easing it finds", () => {
    const rows = paradeLevels.map(row),
      at = rows.findIndex((r) => r.id === "w3-1");
    const softer = rows.map((r, i) => (i === at ? { ...r, step: r.step + 30, chicks: r.chicks - 4, hedges: 2, snake: 3 } : r));
    expect(easings(softer)).toEqual([
      "w3-1 steps slower than w2-8",
      "w3-1 has fewer chicks than w2-8",
      "w3-1 has fewer hedge squares than w2-8",
      "w3-1 has a shorter snake than w2-8",
    ]);
  });

  it("Helper is never harder: a slower step, a wider grace pause and more hearts", () => {
    for (const l of paradeLevels) {
      expect(stepMsFor(l, 0, true), l.id).toBeGreaterThan(stepMsFor(l, 0, false));
      expect(stepMsFor(l, l.target, true), l.id).toBeGreaterThan(stepMsFor(l, l.target, false));
    }
    expect(graceMsFor(true)).toBeGreaterThan(graceMsFor(false));
    expect(createLives(true).maxHearts).toBeGreaterThan(createLives(false).maxHearts);
    // Helper's own curve never eases either.
    expect(easings(paradeLevels.map((l) => ({ ...row(l), step: stepMsFor(l, 0, true) })))).toEqual([]);
  });
});

describe("layout rules", () => {
  it.each([...paradeLevels.map((l) => [l.id, l] as const), ["endless", ENDLESS_GARDEN] as const])(
    "%s keeps the outer ring and bottom two rows open, no hedge on the snake's lane, every open square connected, no one-square dead end",
    (_, g) => {
      expect(layoutBreaks(g)).toEqual([]);
    }
  );

  it("catches each broken rule", () => {
    const w2 = paradeLevel("w2-1")!;
    expect(layoutBreaks({ ...w2, hedges: [...w2.hedges, { col: 5, row: 1 }] })).toContain("hedge at 5,1 on the snake's lane");
    expect(layoutBreaks({ ...w2, hedges: [...w2.hedges, { col: 6, row: 14 }] })).toContain("hedge at 6,14 off the open edge");
    expect(layoutBreaks({ ...w2, hedges: [{ col: 1, row: 4 }, { col: 2, row: 5 }, { col: 1, row: 6 }] })).toContain("one-square dead end at 1,5");
    expect(layoutBreaks({ ...w2, hedges: [{ col: 4, row: 8 }, { col: 6, row: 8 }, { col: 5, row: 7 }, { col: 5, row: 9 }] })).toContain("1 open squares cut off");
  });

  it("catches a hedge square listed twice or off the garden, here and in the proof's own check", () => {
    const w2 = paradeLevel("w2-1")!,
      twice = { ...w2, hedges: [...w2.hedges, w2.hedges[0]] };
    // Same count as the spec asks for, but one square fewer on the garden.
    expect(twice.hedges).toHaveLength(w2.hedges.length + 1);
    expect(layoutBreaks(twice)).toContain(`hedge at ${w2.hedges[0].col},${w2.hedges[0].row} twice`);
    expect(layoutProblems(twice)).toContain(`hedge twice at ${w2.hedges[0].col},${w2.hedges[0].row}`);
    for (const off of [
      { col: -1, row: 6 },
      { col: 6, row: -1 },
      { col: 12, row: 6 },
      { col: 6, row: 16 },
      { col: 5.5, row: 6 },
    ]) {
      const g = { ...w2, hedges: [...w2.hedges, off] };
      expect(layoutBreaks(g), JSON.stringify(off)).toContain(`hedge at ${off.col},${off.row} off the garden`);
      expect(layoutProblems(g), JSON.stringify(off)).toContain(`hedge off the garden at ${off.col},${off.row}`);
    }
  });
});

describe("proved seeds kept apart", () => {
  it("every new level serves only its own proved pool, in Rail Parade's new pool file", () => {
    // The 48 arcade levels and Clever Chicks' eight (p1.10), each with its own pool.
    expect(Object.keys(proved.levels).sort()).toEqual([...paradeLevels, ...learnLevels].map((l) => l.id).sort());
    for (const l of [...paradeLevels, ...learnLevels]) {
      expect(l.seeds, l.id).toBe(proved.levels[l.id]);
      expect(new Set(l.seeds).size, l.id).toBe(SEEDS_PER_LEVEL);
    }
  });

  it("today's levels keep their own certified seeds, par and rules version, untouched by the new pools", () => {
    for (const old of ordinary) {
      expect(old.seeds, old.id).toEqual(certified.levels[old.id].seeds);
      expect(old.par, old.id).toBe(certified.levels[old.id].par);
      expect(old.rulesVersion).toBe(2);
      // An old seed the new rules never proved is refused by the new engine.
      const unproved = old.seeds.find((s) => !paradeLevel(old.id)!.seeds.includes(s));
      if (unproved !== undefined) expect(() => createParade(paradeLevel(old.id)!, unproved)).toThrow(/not proved/);
    }
  });
});
