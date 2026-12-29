/**
 * Reef Builder 3D coral set and board constants.
 *
 * Our 14 non-rotating coral shapes are ordered by pool growth (1..14): the 11 original
 * Reef Builder silhouettes plus the 3 remaining nook turns (Nook ┘, Nook ┌, Nook ┐).
 * Max 6 cells, 3 rows, 4 columns. Pure data with zero external imports.
 */

export const BOARD_SIZE = 8;
export const BOARD_CELLS = BOARD_SIZE * BOARD_SIZE;
export const TRAY_SIZE = 3;
export const CORAL_COUNT = 14;
export const MAX_CORAL_CELLS = 6;
export const MAX_CORAL_ROWS = 3;
export const MAX_CORAL_COLS = 4;

/** Coral palette by colour index (0..3), hex only. */
export const CORAL_COLORS = ["#F47B7B", "#FFBE47", "#41C4A5", "#A87CE0"] as const;

/** Grid value sentinel for permanent rocks on the 8x8 board. */
export const ROCK_VALUE = 9;

export type CoralCell = readonly [row: number, col: number];

export type CoralId =
  | "polyp"
  | "pair-across"
  | "pair-up"
  | "trio-across"
  | "trio-up"
  | "nook-bl"
  | "block"
  | "long-across"
  | "nook-br"
  | "nook-tl"
  | "nook-tr"
  | "fan"
  | "boot"
  | "brain";

export type CoralShape = {
  /** Zero-based index in pool-growth order (0..13). */
  readonly index: number;
  readonly id: CoralId;
  readonly name: string;
  /** Occupied relative [row, col] offsets, normalized to top-left [0, 0] bounding box in row-major order. */
  readonly cells: readonly CoralCell[];
  readonly size: number;
  readonly rows: number;
  readonly cols: number;
  /** Matching index in the v2 11-shape table (0..10), or null for the 3 new nook turns. */
  readonly legacyIndex: number | null;
};

type RawCoral = {
  readonly id: CoralId;
  readonly name: string;
  readonly cells: readonly CoralCell[];
  readonly legacyIndex: number | null;
};

const RAW_CORALS: readonly RawCoral[] = [
  { id: "polyp", name: "Polyp", cells: [[0, 0]], legacyIndex: 0 },
  { id: "pair-across", name: "Pair, across", cells: [[0, 0], [0, 1]], legacyIndex: 1 },
  { id: "pair-up", name: "Pair, up", cells: [[0, 0], [1, 0]], legacyIndex: 2 },
  { id: "trio-across", name: "Trio, across", cells: [[0, 0], [0, 1], [0, 2]], legacyIndex: 3 },
  { id: "trio-up", name: "Trio, up", cells: [[0, 0], [1, 0], [2, 0]], legacyIndex: 4 },
  { id: "nook-bl", name: "Nook └", cells: [[0, 0], [1, 0], [1, 1]], legacyIndex: 5 },
  { id: "block", name: "Block 2×2", cells: [[0, 0], [0, 1], [1, 0], [1, 1]], legacyIndex: 6 },
  { id: "long-across", name: "Long, across", cells: [[0, 0], [0, 1], [0, 2], [0, 3]], legacyIndex: 7 },
  { id: "nook-br", name: "Nook ┘", cells: [[0, 1], [1, 0], [1, 1]], legacyIndex: null },
  { id: "nook-tl", name: "Nook ┌", cells: [[0, 0], [0, 1], [1, 0]], legacyIndex: null },
  { id: "nook-tr", name: "Nook ┐", cells: [[0, 0], [0, 1], [1, 1]], legacyIndex: null },
  { id: "fan", name: "Fan", cells: [[0, 1], [1, 0], [1, 1], [1, 2]], legacyIndex: 8 },
  { id: "boot", name: "Boot", cells: [[0, 0], [1, 0], [2, 0], [2, 1]], legacyIndex: 9 },
  { id: "brain", name: "Brain coral 2×3", cells: [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2]], legacyIndex: 10 },
];

/** All 14 non-rotating coral shapes in pool-growth order (indices 0..13). */
export const CORALS: readonly CoralShape[] = RAW_CORALS.map((raw, index) => {
  let maxRow = 0;
  let maxCol = 0;
  for (const [r, c] of raw.cells) {
    if (r > maxRow) maxRow = r;
    if (c > maxCol) maxCol = c;
  }
  return {
    index,
    id: raw.id,
    name: raw.name,
    cells: raw.cells,
    size: raw.cells.length,
    rows: maxRow + 1,
    cols: maxCol + 1,
    legacyIndex: raw.legacyIndex,
  };
});

/** Cell-offset arrays for each coral in pool-growth order (0..13). */
export const CORAL_SHAPES: readonly (readonly CoralCell[])[] = CORALS.map((c) => c.cells);

/** Index of the single-cell Polyp (Make Ten piece and kind-dealer fallback). */
export const POLYP_INDEX = 0;

/** World 1 fixed opening tray: Trio across, Block 2×2, Nook └. */
export const W1_OPENING_CORALS = [3, 6, 5] as const;

export function coralById(id: string): CoralShape | undefined {
  return CORALS.find((c) => c.id === id);
}

export function coralByIndex(index: number): CoralShape | undefined {
  if (!Number.isInteger(index) || index < 0 || index >= CORALS.length) return undefined;
  return CORALS[index];
}

/** Returns the prefix pool of `size` corals (1..14), or an empty list for out-of-range sizes. */
export function coralPool(size: number): readonly CoralShape[] {
  if (!Number.isInteger(size) || size < 1 || size > CORALS.length) return [];
  return CORALS.slice(0, size);
}

/**
 * Matches a cell list (such as from a v2 saved piece) to its canonical 3D coral shape.
 * Requires exact coordinate equality in canonical row-major order.
 */
export function findCoralByCells(cells: unknown): CoralShape | undefined {
  if (!Array.isArray(cells) || cells.length === 0 || cells.length > MAX_CORAL_CELLS) return undefined;
  for (const entry of cells) {
    if (
      !Array.isArray(entry) ||
      entry.length !== 2 ||
      typeof entry[0] !== "number" ||
      typeof entry[1] !== "number" ||
      !Number.isInteger(entry[0]) ||
      !Number.isInteger(entry[1])
    ) {
      return undefined;
    }
  }
  return CORALS.find(
    (coral) =>
      coral.cells.length === cells.length &&
      coral.cells.every(([r, c], i) => cells[i][0] === r && cells[i][1] === c),
  );
}
