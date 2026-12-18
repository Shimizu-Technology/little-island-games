/**
 * Our six Guam cargo bundles, their turning boxes and our own nudge table (spec: "Our own shapes,
 * hold size and look").
 *
 * A bundle's cells are written as [row, column] inside a fixed square turning box. The state keeps
 * the box's top-left corner, so a bundle's hold cells are always (row + r, col + c). A clockwise
 * quarter turn maps (r, c) to (c, size - 1 - r): a turn about the box's centre, so four turns in
 * open space return every bundle to exactly the same hold cells.
 */
import { nextRandom } from "../../../types";

export type Cell = readonly [number, number];
export type BundleId = "twin-crate" | "bamboo-plank" | "corner-basket" | "lashed-square" | "canoe-mast" | "outrigger-boom";
export type Bundle = { id: BundleId; name: string; size: 2 | 3 | 4; cells: readonly Cell[] };

/** In bag order: index is what the state stores. */
export const bundles: readonly Bundle[] = [
  { id: "twin-crate", name: "Twin Crate", size: 2, cells: [[0, 0], [0, 1]] },
  { id: "bamboo-plank", name: "Bamboo Plank", size: 3, cells: [[1, 0], [1, 1], [1, 2]] },
  { id: "corner-basket", name: "Corner Basket", size: 2, cells: [[0, 0], [1, 0], [1, 1]] },
  { id: "lashed-square", name: "Lashed Square", size: 2, cells: [[0, 0], [0, 1], [1, 0], [1, 1]] },
  { id: "canoe-mast", name: "Canoe Mast", size: 4, cells: [[1, 0], [1, 1], [1, 2], [1, 3]] },
  { id: "outrigger-boom", name: "Outrigger Boom", size: 3, cells: [[1, 0], [1, 1], [1, 2], [2, 0]] },
];
export const BUNDLE_COUNT = bundles.length;
/** Crates in one full bag of six bundles. */
export const BAG_CELLS = bundles.reduce((n, b) => n + b.cells.length, 0);

/** Tried in order after a clockwise turn, as [row, column] offsets: in place, sideways off a wall or parcel, then up off the floor. */
export const NUDGES: readonly Cell[] = [[0, 0], [0, -1], [0, 1], [0, -2], [0, 2], [-1, 0], [-1, -1], [-1, 1]];

/** Island commodities, chosen apart from the bundle's shape. */
export const cargoKinds = ["crate", "coconut", "fish", "taro"] as const;
export type CargoKind = (typeof cargoKinds)[number];

export type CargoPiece = { bundle: number; turn: number; kind: CargoKind; value: number };

const turned: readonly (readonly (readonly Cell[])[])[] = bundles.map((b) => {
  const all: Cell[][] = [b.cells.map(([r, c]) => [r, c] as Cell)];
  for (let t = 1; t < 4; t++) all.push(all[t - 1].map(([r, c]) => [c, b.size - 1 - r] as Cell));
  return all.map((cells) => [...cells].sort((a, z) => a[0] - z[0] || a[1] - z[1]));
});

/** A piece's cells inside its turning box, in reading order. */
export function bundleCells(piece: Pick<CargoPiece, "bundle" | "turn">): readonly Cell[] {
  return turned[piece.bundle][piece.turn & 3];
}

/**
 * Draws the next bundle: a whole bag of six, shuffled Fisher–Yates, is used up before another is
 * opened. The commodity is drawn apart from the shape; a value of 1 to 3 is drawn only when the
 * round counts row sums (Number Voyage), otherwise every parcel is worth 1.
 */
export function drawBundle(seed: number, bag: readonly number[], numbered: boolean): { seed: number; bag: number[]; piece: CargoPiece } {
  let remaining = [...bag],
    n: number;
  if (!remaining.length) {
    remaining = bundles.map((_, i) => i);
    for (let i = remaining.length - 1; i > 0; i--) {
      [seed, n] = nextRandom(seed);
      const j = Math.floor(n * (i + 1));
      [remaining[i], remaining[j]] = [remaining[j], remaining[i]];
    }
  }
  const bundle = remaining.shift()!;
  [seed, n] = nextRandom(seed);
  const kind = cargoKinds[Math.floor(n * cargoKinds.length)];
  let value = 1;
  if (numbered) {
    [seed, n] = nextRandom(seed);
    value = 1 + Math.floor(n * 3);
  }
  return { seed, bag: remaining, piece: { bundle, turn: 0, kind, value } };
}
