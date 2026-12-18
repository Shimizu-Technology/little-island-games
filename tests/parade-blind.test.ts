/**
 * p1.04 rework 1: the bot never looks ahead at a pickup that has not appeared (spec: Fairness; the
 * honesty bar from PR #243). Every look-ahead it plays (the coast past a mango, the way past the
 * next square, the short safe way it takes while thinking) is played blind to the next pickup, so
 * moving a pickup that has not appeared yet can never change a swipe made before it appears.
 */
import { describe, expect, it } from "vitest";
import { botPlay, type BotRun, type Engine } from "../src/arcade/games/rail-parade/parade/bot";
import { createParade, paradeIn, type ParadeState } from "../src/arcade/games/rail-parade/parade/engine";
import { paradeLevel, ENDLESS_GARDEN, endlessSeeds } from "../src/arcade/games/rail-parade/parade/levels";
import type { ParadeLevel } from "../src/arcade/games/rail-parade/parade/levels";
import { scatter } from "../src/arcade/games/rail-parade/parade/spawn";
import { REACTION_MS } from "../src/arcade/games/rail-parade/parade/tuning";
import { checked, garden, line, sq } from "./helpers/parade";

/** The engine, except that the pickup that appears when chick k+1 is gathered comes out of another generator. */
function moveSpawn(base: Engine, k: number, mix: number): Engine {
  return {
    reduce: base.reduce,
    step: (s, input, dt) => {
      const r = base.step(s, input, dt);
      return s.collected === k && r.collected > k ? base.step({ ...s, rng: (s.rng ^ mix) >>> 0 }, input, dt) : r;
    },
  };
}
/** The swipes made before the pickup gathered at `t` brought out the next one, and in the 0.35 s after it. */
const before = (run: BotRun, t: number) => run.inputs.filter(([ms]) => ms < t + REACTION_MS);

describe("the short safe way the bot takes while it thinks", () => {
  // 150 ms steps: a coast straight on lasts three squares. The parade glides down column 6 toward a
  // mango at (6,13); two squares past it is the fence row. If the coast gathered that mango it would
  // bring out the nest, and a nest at (6,15) would end the round before the fence: a coast that looked
  // safe only because of where the unseen nest happened to land.
  const g = garden({ stepMs: 150, target: 2, firstPickup: sq(6, 13) }),
    e = checked(g),
    // The bot's own look-ahead states are blind (no pickup on the garden), which the checked engine refuses.
    plain = paradeIn(g, "w1-1"),
    gathered = line(sq(6, 13), "down");
  const start = (rng: number): ParadeState => {
    const s: ParadeState = {
      ...e.create(1),
      body: line(sq(6, 4), "down"),
      direction: "down",
      rng,
      phase: "step",
      cue: "go",
      event: 1,
      move: { next: sq(6, 5), elapsed: 0, ms: 150, snake: null },
    };
    expect(e.validate(s)).toBe(true);
    return s;
  };
  const rngs = Array.from({ length: 400 }, (_, i) => i + 1),
    nestOnTheWay = rngs.filter((r) => {
      const at = scatter(g, gathered, true, r).at;
      return at.col === 6 && at.row === 15;
    });

  it("is chosen the same wherever the unseen nest would land", () => {
    // Both kinds of generator are here: the nest on the coast against the fence, and elsewhere.
    expect(nestOnTheWay.length).toBeGreaterThan(0);
    expect(nestOnTheWay.length).toBeLessThan(rngs.length);
    // No search nodes: the plan to the mango finds nothing, so the bot takes the short safe way (stall).
    const plan = (rng: number) => botPlay(plain, g, start(rng), { chicks: 2 }, { maxNodes: 0, maxPlans: 1 });
    const seen = plan(rngs.find((r) => !nestOnTheWay.includes(r))!);
    // Straight on into the mango would run into the fence within 0.35 s, and it may not gather the
    // mango on a way it takes while thinking, so it turns off the column one square before the mango.
    expect(seen.inputs).toEqual([[1050, "left"]]);
    for (const r of nestOnTheWay.slice(0, 4)) expect(plan(r).inputs, `rng ${r}`).toEqual(seen.inputs);
  });
});

describe("moving a pickup before it appears never changes a swipe made before it appears", () => {
  const cases: [string, ParadeLevel | null, number, boolean, number][] = [
    // World 6 steps at 172 ms: a coast lasts three squares, where a look-ahead could reach the next pickup.
    ["w6-8", paradeLevel("w6-8")!, 0, false, 24],
    ["w6-2", paradeLevel("w6-2")!, 3, false, 21],
    ["w2-5", paradeLevel("w2-5")!, 5, true, 10],
    ["endless", null, 2, false, 20],
  ];
  it.each(cases)("%s: each pickup in turn moved", (_, level, slot, helper, chicks) => {
    const g = level ?? ENDLESS_GARDEN,
      engine = paradeIn(g, level ? level.id : "endless"),
      s0 = createParade(level ?? "endless", (level ? level.seeds : endlessSeeds)[slot], helper),
      goal = { chicks },
      run = botPlay(engine, g, s0, goal);
    expect(run.ok, run.reason).toBe(true);
    let changed = 0;
    for (let k = 0; k <= chicks - 2; k++) {
      const t = run.appear[k + 1],
        moved = botPlay(moveSpawn(engine, k, 0x9e3779b9), g, s0, goal);
      expect(moved.appear.slice(0, k + 2), `pickup ${k + 2} moved`).toEqual(run.appear.slice(0, k + 2));
      expect(before(moved, t), `pickup ${k + 2} moved`).toEqual(before(run, t));
      if (JSON.stringify(moved.inputs) !== JSON.stringify(run.inputs)) changed++;
    }
    // The moves were real: later swipes follow the pickups where they now appear.
    expect(changed).toBeGreaterThan((chicks - 1) / 2);
  });
});
