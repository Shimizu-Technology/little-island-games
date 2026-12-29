/**
 * The 3D Shell Song layout table, copied from the spec ("Screen layout", the table after "Choosing one
 * row or two", re-measured after nits 5 and 6). These are the spec's literal figures, never recomputed
 * by the layout's own formula. Insets are top / bottom / each side.
 */
import type { Song3DInsets } from '../../src/arcade/games/shell-song/play/layout';

export type Song3DWindowRow = {
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly insets: Song3DInsets;
  readonly hud: 'band' | 'bar';
  readonly reserve: number;
  readonly floor: number;
  readonly oneRow: number;
  readonly twoRows: number;
  readonly rows: 1 | 2;
  readonly d: number;
  readonly t: number;
  readonly scene: number;
};

type Cells = [name: string, width: number, height: number, top: number, bottom: number, sides: number, hud: 'band' | 'bar', reserve: number, floor: number, oneRow: number, twoRows: number, rows: 1 | 2, d: number, t: number, scene: number];

// | Window | top / bottom / sides | HUD | reserve | floor | one row D | two rows D | chosen | D × T | scene |
const TABLE: readonly Cells[] = [
  ['Phone 320×568', 320, 568, 20, 0, 0, 'band', 128, 110, 42, 93, 2, 93, 95, 110],
  ['Phone 375×667', 375, 667, 20, 0, 0, 'band', 128, 110, 51, 111, 2, 111, 139, 121],
  ['Phone 390×844', 390, 844, 47, 34, 0, 'band', 128, 110, 54, 116, 2, 116, 145, 225],
  ['Phone 430×932', 430, 932, 59, 34, 0, 'band', 128, 110, 61, 130, 2, 130, 163, 265],
  ['Phone sideways 568×320', 568, 320, 0, 0, 0, 'bar', 68, 64, 84, 48, 1, 84, 105, 67],
  ['Phone sideways 667×375', 667, 375, 0, 0, 0, 'bar', 68, 75, 100, 70, 1, 100, 125, 102],
  ['Phone sideways 844×390', 844, 390, 0, 21, 47, 'bar', 68, 74, 114, 67, 1, 114, 143, 78],
  ['Phone sideways 932×430', 932, 430, 0, 21, 59, 'bar', 68, 82, 125, 83, 1, 125, 156, 105],
  ['iPad mini 744×1133', 744, 1133, 24, 20, 0, 'bar', 68, 110, 113, 180, 2, 180, 225, 479],
  ['iPad mini sideways 1133×744', 1133, 744, 24, 20, 0, 'bar', 68, 110, 178, 180, 2, 180, 215, 110],
  ['iPad 1024×768', 1024, 768, 20, 0, 0, 'bar', 68, 110, 160, 180, 2, 180, 225, 138],
  ['iPad Split View 566×744', 566, 744, 24, 20, 0, 'bar', 68, 110, 83, 175, 2, 175, 215, 110],
  ['iPad Split View 755×744', 755, 744, 24, 20, 0, 'bar', 68, 110, 115, 180, 2, 180, 215, 110],
  ['Web 900×500', 900, 500, 0, 0, 0, 'bar', 68, 100, 139, 120, 1, 139, 174, 178],
  ['Web 800×500', 800, 500, 0, 0, 0, 'bar', 68, 100, 122, 120, 1, 122, 153, 199],
  ['Web 700×900', 700, 900, 0, 0, 0, 'bar', 68, 110, 106, 180, 2, 180, 225, 290],
  ['Web 1000×700', 1000, 700, 0, 0, 0, 'bar', 68, 110, 156, 180, 2, 180, 215, 110],
];

export const SONG3D_WINDOWS: readonly Song3DWindowRow[] = TABLE.map(([name, width, height, top, bottom, sides, hud, reserve, floor, oneRow, twoRows, rows, d, t, scene]) => ({
  name, width, height, insets: { top, bottom, left: sides, right: sides }, hud, reserve, floor, oneRow, twoRows, rows, d, t, scene,
}));

/** The two text sizes every row is checked at: 1× and the board's 1.3× cap. */
export const SONG3D_TEXT_SIZES = [1, 1.3] as const;
export const SONG3D_SHELL_COUNTS = [3, 4, 5, 6] as const;
