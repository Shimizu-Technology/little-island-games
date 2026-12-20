import { describe, expect, it } from "vitest";
import { BAG_CELLS, bundleCells, bundles, cargoKinds, drawBundle, NUDGES, type Cell } from "../src/arcade/games/canoe-cargo/cargo/bundles";
import { cellsAt, createCargo3D, spawnRow } from "../src/arcade/games/canoe-cargo/cargo/engine";
import { VOYAGE_SHARES, voyageShares, type CargoLevelId } from "../src/arcade/games/canoe-cargo/cargo/pace";
import { COLS, ROWS } from "../src/arcade/games/canoe-cargo/cargo/tuning";
import { allLevelIds } from "../src/arcade/types";

/** A shape moved to its top-left corner, as a comparable string. */
const norm = (cells: readonly Cell[]) => {
  const r0 = Math.min(...cells.map((p) => p[0])),
    c0 = Math.min(...cells.map((p) => p[1]));
  return cells
    .map(([r, c]) => [r - r0, c - c0])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1])
    .join(";");
};
const turns = (cells: Cell[]) => {
  const out = [cells];
  for (let i = 1; i < 4; i++) out.push(out[i - 1].map(([r, c]) => [c, -r] as Cell));
  return out.map(norm);
};

describe("the hold and our six Guam bundles", () => {
  it("is a 9 × 14 hold", () => {
    expect([COLS, ROWS]).toEqual([9, 14]);
    expect(createCargo3D("w1-1", 1).board).toHaveLength(126);
  });

  it("has exactly our six named bundles with their sizes and turning boxes", () => {
    expect(bundles.map((b) => [b.name, b.cells.length, b.size])).toEqual([
      ["Twin Crate", 2, 2],
      ["Bamboo Plank", 3, 3],
      ["Corner Basket", 3, 2],
      ["Lashed Square", 4, 2],
      ["Canoe Mast", 4, 4],
      ["Outrigger Boom", 4, 3],
    ]);
    expect(BAG_CELLS).toBe(20);
    // Straight 1×2, 1×3, 1×4; the 2×2 square; the 3-cell corner; and the 4-cell boom with one foot.
    expect(norm(bundles[0].cells)).toBe("0,0;0,1");
    expect(norm(bundles[1].cells)).toBe("0,0;0,1;0,2");
    expect(norm(bundles[4].cells)).toBe("0,0;0,1;0,2;0,3");
    expect(norm(bundles[3].cells)).toBe("0,0;0,1;1,0;1,1");
    expect(turns([...bundles[2].cells])).toContain("0,0;1,0;1,1");
    expect(turns([...bundles[5].cells])).toContain("0,0;0,1;0,2;1,0");
  });

  it("has no zigzag fours, no three-with-a-middle-bump and no mirrored boom", () => {
    const zigzagA = turns([[0, 0], [0, 1], [1, 1], [1, 2]]),
      zigzagB = turns([[0, 1], [0, 2], [1, 0], [1, 1]]),
      bump = turns([[0, 1], [1, 0], [1, 1], [1, 2]]),
      mirroredBoom = turns([[0, 0], [0, 1], [0, 2], [1, 2]]);
    const ours = new Set(bundles.flatMap((b) => [0, 1, 2, 3].map((turn) => norm(bundleCells({ bundle: bundles.indexOf(b), turn })))));
    for (const forbidden of [...zigzagA, ...zigzagB, ...bump, ...mirroredBoom]) expect(ours.has(forbidden), forbidden).toBe(false);
    // The 4-cell bundles are only the mast, the square and the boom.
    const fours = new Set(bundles.filter((b) => b.cells.length === 4).map((b) => turns([...b.cells]).sort()[0]));
    expect(fours.size).toBe(3);
  });

  it("keeps every turn inside the bundle's fixed turning box", () => {
    for (const [i, b] of bundles.entries())
      for (let turn = 0; turn < 4; turn++) for (const [r, c] of bundleCells({ bundle: i, turn })) expect(r >= 0 && c >= 0 && r < b.size && c < b.size).toBe(true);
    expect(bundles.map((b) => b.size)).toEqual([2, 3, 2, 2, 4, 3]);
  });

  it("uses our own nudge table, in order", () => {
    expect(NUDGES).toEqual([[0, 0], [0, -1], [0, 1], [0, -2], [0, 2], [-1, 0], [-1, -1], [-1, 1]]);
  });
});

describe("the six-bundle bag", () => {
  const drawMany = (seed: number, n: number, level: CargoLevelId = "w1-1") => {
    let bag: number[] = [];
    const out = [];
    for (let i = 0; i < n; i++) {
      const d = drawBundle(seed, bag, level);
      seed = d.seed;
      bag = d.bag;
      out.push(d.piece);
    }
    return out;
  };

  it("uses up a whole shuffled bag of six before opening another, 20 crates a bag", () => {
    for (const seed of [1, 2, 99, 12345, 0xffffffff]) {
      const pieces = drawMany(seed, 60);
      for (let b = 0; b < 10; b++) {
        const bag = pieces.slice(b * 6, b * 6 + 6);
        expect(bag.map((p) => p.bundle).sort()).toEqual([0, 1, 2, 3, 4, 5]);
        expect(bag.reduce((n, p) => n + bundles[p.bundle].cells.length, 0)).toBe(20);
      }
    }
  });

  it("draws the same bundles from the same seed and different orders from different seeds", () => {
    expect(drawMany(42, 30)).toEqual(drawMany(42, 30));
    const orders = new Set([1, 2, 3, 4, 5, 6, 7, 8].map((seed) => drawMany(seed, 6).map((p) => p.bundle).join()));
    expect(orders.size).toBeGreaterThan(4);
  });

  it("picks the commodity apart from the shape, and every parcel is worth 1 outside Number Voyage", () => {
    const pieces = drawMany(5, 600);
    for (let b = 0; b < 6; b++) expect(new Set(pieces.filter((p) => p.bundle === b).map((p) => p.kind))).toEqual(new Set(cargoKinds));
    expect(pieces.every((p) => p.value === 1 && p.turn === 0)).toBe(true);
    expect(cargoKinds).toEqual(["crate", "coconut", "fish", "taro"]);
  });

  it("numbers Number Voyage parcels 1 to 3", () => {
    const values = new Set(drawMany(5, 300, "learn-5").map((p) => p.value));
    expect(values).toEqual(new Set([1, 2, 3]));
    const s = createCargo3D("learn-1", 3);
    expect([s.piece, ...s.next].every((p) => p.value >= 1 && p.value <= 3)).toBe(true);
  });

  it("deals 1s, 2s and 3s at 60, 25 and 15% on Number Voyage levels 1 and 2, 50, 35 and 15% on 3 and 4, and equally from 5 up", () => {
    const equal = [100 / 3, 100 / 3, 100 / 3],
      want = { "learn-1": [60, 25, 15], "learn-2": [60, 25, 15], "learn-3": [50, 35, 15], "learn-4": [50, 35, 15], "learn-5": equal, "learn-6": equal, "learn-7": equal, "learn-8": equal } as const;
    expect(VOYAGE_SHARES).toEqual([[60, 25, 15], [60, 25, 15], [50, 35, 15], [50, 35, 15], null, null, null, null]);
    expect([voyageShares("w1-1"), voyageShares("w6-8"), voyageShares("endless")]).toEqual([null, null, null]);
    for (const [level, shares] of Object.entries(want)) {
      const pieces = [11, 222, 3333].flatMap((seed) => drawMany(seed, 10000, level as CargoLevelId));
      shares.forEach((share, i) => expect(Math.abs((pieces.filter((p) => p.value === i + 1).length / pieces.length) * 100 - share), `${level} ${i + 1}s`).toBeLessThan(1));
    }
  });

  /** A deal as text: each bundle's place in our list, its commodity's first letter and its number; then the seed it leaves. */
  const dealText = (seed: number, level: CargoLevelId) => {
    let bag: number[] = [];
    const out: string[] = [];
    while (out.length < 24) {
      const d = drawBundle(seed, bag, level);
      ({ seed, bag } = d);
      out.push(`${d.piece.bundle}${d.piece.kind[0]}${d.piece.value}`);
    }
    return `${out.join(" ")} ${seed}`;
  };
  // Written down from the rules as they were before levels 1 to 4 dealt more 1s (issue #439).
  const NUMBERED = {
    1: "4c3 0f1 3f1 2c2 5t1 1t3 5c1 4c3 0f2 2c3 3t1 1c3 0f3 3t1 4c3 1c2 5c2 2t1 1c1 3c1 2t2 5c2 4t3 0c1 131922181",
    2026: "3c2 2t1 1t1 4c3 5c2 0t3 5c2 3t2 2c3 4c3 1t1 0c3 2c1 3c1 1c2 4c2 5f3 0t3 2t1 5t2 3t3 4c1 0c3 1f2 1759550462",
  };
  const PLAIN = {
    1: "4c1 0t1 3f1 2c1 5f1 1c1 4t1 1c1 0f1 3f1 5c1 2c1 3c1 4c1 2t1 5t1 1c1 0c1 0t1 3f1 4t1 2t1 1c1 5c1 1598909997",
    2026: "3c1 2f1 1t1 4c1 5t1 0c1 0t1 2c1 4c1 5c1 3f1 1t1 4f1 0c1 5t1 3t1 2c1 1c1 2c1 1c1 3c1 4c1 0c1 5c1 1821068230",
  };
  it("deals Number Voyage levels 5 to 8, Worlds 1 to 6 and Free Play bundle for bundle as before", () => {
    for (const seed of [1, 2026] as const) {
      for (const level of ["learn-5", "learn-6", "learn-7", "learn-8"] as const) expect(dealText(seed, level), level).toBe(NUMBERED[seed]);
      for (const level of [...allLevelIds.filter((id) => !id.startsWith("learn-")), "endless" as const]) expect(dealText(seed, level), level).toBe(PLAIN[seed]);
    }
  });

  it("changes only the numbers on levels 1 to 4: a seed keeps its shapes, commodities, bag order and number of draws", () => {
    const shapes = (text: string) => text.replace(/(\d[a-z])\d/g, "$1");
    for (const seed of [1, 2026] as const)
      for (const level of ["learn-1", "learn-2", "learn-3", "learn-4"] as const) {
        expect(shapes(dealText(seed, level)), level).toBe(shapes(NUMBERED[seed]));
        expect(dealText(seed, level), level).not.toBe(NUMBERED[seed]);
      }
  });

  it("shows two bundles next in levels and three in Endless", () => {
    expect(createCargo3D("w2-4", 9).next).toHaveLength(2);
    expect(createCargo3D("endless", 9).next).toHaveLength(3);
  });

  it("starts every bundle unturned with its top parcels on row 0 and its turning box at spawnRow, column 3", () => {
    const seen = new Set<number>();
    for (let seed = 1; seen.size < bundles.length; seed++) {
      const s = createCargo3D("w1-1", seed);
      seen.add(s.piece.bundle);
      expect([s.row, s.col, s.token, s.phase]).toEqual([spawnRow(s.piece), 3, 1, "play"]);
      expect(Math.min(...cellsAt(s.piece, s.row, s.col).map(([r]) => r))).toBe(0);
    }
  });
});
