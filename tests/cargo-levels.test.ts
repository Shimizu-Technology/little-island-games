import { describe, expect, it } from "vitest";
import { allLevelIds, type LevelId } from "../src/arcade/types";
import { cargoDone, cargoReduce, cargoResult, cargoStep, createCargo3D, nextCount, validCargo3D, type CargoInput, type CargoState } from "../src/arcade/games/canoe-cargo/cargo/engine";
import { cargoTarget, ENDLESS_TIER_MS, endlessTier, fallMs, tideRule, W1_TARGETS } from "../src/arcade/games/canoe-cargo/cargo/pace";
import { tidyMoves } from "./helpers/cargo";

const W1 = Array.from({ length: 8 }, (_, i) => `w1-${i + 1}` as LevelId);

/**
 * Play a round with the tidy test player: it thinks for a set time, then turns, slides and drops; it
 * chooses Continue after a rescue. Every state on the way is checked.
 */
function playTidy(s: CargoState, thinkMs: number, until: (s: CargoState) => boolean, limit = 4000) {
  const widths = new Set<string>(),
    tiers = new Set<number>();
  for (let k = 0; k < limit && !cargoDone(s) && !until(s); k++) {
    s = cargoStep(s, { type: "tick" }, thinkMs / 1000);
    expect(validCargo3D(s)).toBe(true);
    const inputs: CargoInput[] = s.phase === "play" ? tidyMoves(s) : s.phase === "wait" ? [{ type: "continue" }] : [];
    for (const input of inputs) s = cargoReduce(s, input);
    for (let ms = 0; ms < 400 && !cargoDone(s); ms += 50) {
      const before = s.tides;
      s = cargoStep(s, { type: "tick" }, 0.05);
      if (s.tides > before) widths.add(`${tideRule(s.level, s.lines)?.width}${tideRule(s.level, s.lines)?.shift ? " shifting" : ""}`);
    }
    tiers.add(endlessTier(s.lines));
    expect(validCargo3D(s)).toBe(true);
  }
  return { s, widths, tiers };
}

describe("World 1, Picnic Harbor", () => {
  it("asks for 4, 4, 5, 5, 6, 6, 7 and 7 canoes, with no tides, no opening rows and two bundles next", () => {
    expect(W1.map(cargoTarget)).toEqual([4, 4, 5, 5, 6, 6, 7, 7]);
    expect([...W1_TARGETS]).toEqual([4, 4, 5, 5, 6, 6, 7, 7]);
    for (const id of W1) {
      const s = createCargo3D(id, 9);
      expect([tideRule(id, 0), tideRule(id, 50), s.board.some(Boolean), nextCount(id), s.hearts]).toEqual([null, null, false, 2, 3]);
    }
  });

  it("falls steadily from 0.950 s to 0.775 s a row, 0.025 s faster each level", () => {
    expect(W1.map((id) => fallMs(id, 0))).toEqual([950, 925, 900, 875, 850, 825, 800, 775]);
    for (const id of W1) expect(fallMs(id, 40)).toBe(fallMs(id, 0));
  });

  it("gives every level a target, Number Voyage included (Worlds 2 to 6 are in cargo-worlds.test.ts, Number Voyage in cargo-voyage.test.ts)", () => {
    expect(allLevelIds.filter((x) => x.startsWith("learn-")).map(cargoTarget)).toEqual([4, 4, 5, 5, 6, 6, 7, 7]);
    for (const id of allLevelIds.filter((x) => !x.startsWith("learn-"))) expect(cargoTarget(id), id).toBeGreaterThanOrEqual(4);
    expect(cargoTarget("endless")).toBeNull();
  });

  it.each(W1)("plays %s cleanly from start to a cleared level, Helper off and on", (id) => {
    for (const helper of [false, true]) {
      const { s } = playTidy(createCargo3D(id, 11, helper), 400, () => false);
      expect(s.phase, `${id} Helper ${helper}`).toBe("cleared");
      expect(s.canoes).toBeGreaterThanOrEqual(cargoTarget(id)!);
      const result = cargoResult(s)!;
      expect(result).toMatchObject({ cleared: true, outcome: "cleared", helped: helper });
      expect(result.stars).toBe(s.rescues === 0 ? 3 : s.rescues === 1 ? 2 : 1);
      expect(result.detail).toBe(`${s.canoes} canoes sailed · ${s.rescues} rescue${s.rescues === 1 ? "" : "s"}`);
    }
  });
});

describe("Endless", () => {
  it("shows three bundles next and steps through seven speed tiers, 0.800 s down to a 0.300 s cap", () => {
    expect(nextCount("endless")).toBe(3);
    expect([0, 9, 10, 19, 20, 30, 40, 50, 60, 500].map((rows) => fallMs("endless", rows))).toEqual([800, 800, 700, 700, 600, 500, 420, 350, 300, 300]);
    expect([...ENDLESS_TIER_MS]).toEqual([800, 700, 600, 500, 420, 350, 300]);
  });

  it("plays cleanly past the 60-row cap through every tier and tide, Helper off and on, then finishes keeping its score", () => {
    for (const helper of [false, true]) {
      const { s, widths, tiers } = playTidy(createCargo3D("endless", 21, helper), 300, (x) => x.lines >= 75);
      expect(s.lines, `Helper ${helper}`).toBeGreaterThanOrEqual(75);
      expect([...tiers].sort()).toEqual([0, 1, 2, 3, 4, 5, 6]);
      expect([...widths].sort()).toEqual(["2", "3 shifting", "4"]);
      expect(s.tides).toBeGreaterThan(5);
      const done = cargoReduce(s, { type: "finish" });
      expect(done.phase).toBe("finished");
      expect(validCargo3D(done)).toBe(true);
      expect(cargoResult(done)).toMatchObject({ cleared: false, outcome: "stopped", stars: 0, score: s.score });
      expect(cargoResult(done)!.detail).toMatch(/canoes sailed · \d+ rescues? · \d+ crates? freed$/);
    }
  });
});
