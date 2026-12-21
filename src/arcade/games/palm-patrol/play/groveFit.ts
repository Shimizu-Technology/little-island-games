/**
 * Where Number Grove's Help button, worked hint and "Try another" sit, so that at every supported text size (up to
 * 2×) and on every screen they stay whole on screen and hide neither a beetle nor a button (spec: "Controls and
 * access"; carried from PP1.13's review: a tall hint at 667×375 with the largest text reached the bottom edge).
 *
 * Every piece is sized from fixed numbers rather than measured: each text has its own largest size (its
 * `maxFontSizeMultiplier`), a line height and a most lines, and the hint's dots sit in fixed cells, a fixed number
 * to a row. So the tallest each can grow is known before it is drawn, and the board and the tests read the same
 * numbers here.
 *
 * On a tall screen the hint takes Help's own place under the beetles, and the button comes back with the next fact:
 * between the beetles and the leaf shields there is room for one of them, and the hint must hide neither the shields
 * nor the Islander and the launcher the child is about to aim (PP1.18). On a short landscape phone (the "side"
 * header) even that is too low, so Help stays under the beetles and the hint moves into the right margin, under the
 * Fact and score lines, with smaller dots.
 */
import type { GroveFraming } from '../three/view';

/** Where things sit in the playfield (logical units): the notice under the beetles, and Help below their tap columns. */
export const NOTICE_Y = 222;
export const HELP_Y = 296;
/** Just above the drawn tops of the leaf shields: the hint on a tall screen ends here. */
export const HINT_END_Y = 436;

/** The largest each text grows: Help's words, the hint's words, the dots, the stats and "Try another". */
export const HELP_TEXT_MAX = 1.4;
export const HINT_TEXT_MAX = 1.3;
export const DOT_TEXT_MAX = 1.2;
export const STAT_TEXT_MAX = 1.3;
export const NOTICE_TEXT_MAX = 1.4;
/** A short landscape phone's "Try another" keeps under the beetles' hover line, so it grows less. */
export const NOTICE_SIDE_TEXT_MAX = 1.2;

/** Help: a compact button (9 pt above and below its words, 3 pt of border) whose words take at most two 20 pt lines. */
export const HELP_LINE = 20;
export const HELP_LINES = 2;
export const HELP_PAD_Y = 9;
export const HELP_EDGES = 3;
export const HELP_MIN_H = 44;
/** The hint: 10 pt of padding, at most three 20 pt lines of words (two in the wide place), then each group of dots, 5 pt between each. */
export const HINT_PAD = 10;
export const HINT_GAP = 5;
export const HINT_LINE = 20;
export const HINT_LINES = 3;
export const HINT_WIDE_LINES = 2;
export const HINT_FONT = 15;
/**
 * The hint card is never wider than this, however wide the column under the beetles is (an iPad in portrait),
 * so its rows of dots are counted for this width and never spill past the card onto the sand.
 */
export const HINT_MAX_W = 430;
/** The side stats: their top, each line's height and the gap between them. */
export const SIDE_STATS_TOP = 60;
export const STAT_LINE = 22;
export const STAT_GAP = 6;
export const STAT_COUNT = 2;
/** "Try another": one line at most, with 8 pt above and below (6 pt beside a short landscape phone's grove). */
export const NOTICE_LINE = 24;
export const NOTICE_PAD_Y = 8;
export const NOTICE_SIDE_PAD_Y = 6;
/** Room kept clear of every edge. */
export const EDGE = 8;

/** One way to lay out the dots: each in a square cell this wide, this gap between cells and rows, a glyph this big. */
export type DotGrid = { readonly cell: number; readonly gap: number; readonly glyph: number };
export const DOTS_ROOMY: DotGrid = { cell: 28, gap: 5, glyph: 20 };
export const DOTS_SNUG: DotGrid = { cell: 22, gap: 3, glyph: 15 };
/** A group of ten is counted as ten, so it always stays on one row, and a bigger group shows its ten first. */
export const TEN = 10;
/** For a margin too narrow for ten snug dots, the biggest that fit ten: a group broken over two rows would read as two numbers. */
export function smallDots(width: number): DotGrid {
  const gap = 1, cell = Math.max(1, Math.min(DOTS_SNUG.cell, Math.floor((width - 2 * HINT_PAD - (TEN - 1) * gap) / TEN)));
  return { cell, gap, glyph: Math.round(cell * 0.75) };
}

/** How many dots go in one row of a hint this wide: as many as fit, and never more than ten. */
export const dotsPerRow = (width: number, grid: DotGrid) => Math.max(1, Math.min(TEN, Math.floor((width - 2 * HINT_PAD + grid.gap) / (grid.cell + grid.gap))));

/** A group of dots split into rows of at most `perRow`, in order. */
export function dotRows<T>(group: readonly T[], perRow: number): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < group.length; i += perRow) rows.push(group.slice(i, i + perRow));
  return rows;
}

/** Help's tallest, with its words at their largest. */
export const helpHeight = () => Math.max(HELP_MIN_H, 2 * HELP_PAD_Y + HELP_LINES * HELP_LINE * HELP_TEXT_MAX + HELP_EDGES);

/** The hint's tallest at this width, with its words and dots at their largest. */
export function hintHeight(groups: readonly (readonly unknown[])[], width: number, grid: DotGrid, lines = HINT_LINES): number {
  const perRow = dotsPerRow(width, grid);
  let h = 2 * HINT_PAD + lines * HINT_LINE * HINT_TEXT_MAX;
  for (const g of groups) {
    const rows = Math.max(1, Math.ceil(g.length / perRow));
    h += HINT_GAP + rows * grid.cell + (rows - 1) * grid.gap;
  }
  return h;
}

/** The side stats' bottom edge, with their words at their largest. */
export const sideStatsBottom = () => SIDE_STATS_TOP + STAT_COUNT * STAT_LINE * STAT_TEXT_MAX + (STAT_COUNT - 1) * STAT_GAP;

/** "Try another" at its tallest. */
export const noticeHeight = (side: boolean) => (side ? NOTICE_LINE * NOTICE_SIDE_TEXT_MAX + 2 * NOTICE_SIDE_PAD_Y : NOTICE_LINE * NOTICE_TEXT_MAX + 2 * NOTICE_PAD_Y);

export type Box = { readonly left: number; readonly top: number; readonly width: number };
export type GroveHelpPlace = {
  /** Help, and the hint in its place when `hint` is null. */
  readonly help: Box;
  /** The hint's own place in the right margin, or null when it takes Help's. */
  readonly hint: Box | null;
  readonly grid: DotGrid;
  /** "Try another": its top, and the largest its words grow. */
  readonly notice: { readonly top: number; readonly textMax: number; readonly padY: number };
};

/**
 * Where Help, the hint and "Try another" go on this framing, for a hint with these dot groups (none before Help is
 * asked). The dots are roomy where the hint ends above the leaf shields with them and ten fit in a row, and snug
 * where they would not. In a landscape phone's margin they are snug where ten fit in a row, and small where not.
 */
export function groveHelpPlace(f: GroveFraming, groups: readonly (readonly unknown[])[] = []): GroveHelpPlace {
  const at = (y: number) => f.boxTop + y * f.scale;
  const help: Box = { left: f.boxLeft + EDGE, top: at(HELP_Y), width: Math.max(0, f.boxWidth - 2 * EDGE) };
  if (!f.sideHud) {
    const notice = { top: at(NOTICE_Y), textMax: NOTICE_TEXT_MAX, padY: NOTICE_PAD_Y };
    const roomy: GroveHelpPlace = { help, hint: null, grid: DOTS_ROOMY, notice };
    return hintBottom(roomy, groups) <= at(HINT_END_Y) && dotsPerRow(hintWidth(roomy), DOTS_ROOMY) >= TEN ? roomy : { ...roomy, grid: DOTS_SNUG };
  }
  const hint: Box = { left: f.boxLeft + f.boxWidth + EDGE, top: sideStatsBottom() + EDGE, width: Math.max(0, f.sideMargin - 2 * EDGE) };
  const grid = dotsPerRow(hint.width, DOTS_SNUG) >= TEN ? DOTS_SNUG : smallDots(hint.width);
  return { help, hint, grid, notice: { top: at(NOTICE_Y), textMax: NOTICE_SIDE_TEXT_MAX, padY: NOTICE_SIDE_PAD_Y } };
}

/** The most lines the hint's words take: fewer in the wide place under the beetles than in a narrow margin. */
export const hintLines = (place: GroveHelpPlace) => (place.hint ? HINT_LINES : HINT_WIDE_LINES);

/** The widest the hint card is drawn: its place in the margin, or Help's column, and never past `HINT_MAX_W`. */
export const hintWidth = (place: GroveHelpPlace) => Math.min((place.hint ?? place.help).width, HINT_MAX_W);

/** The bottom edge of the hint, at its tallest, for these dot groups. */
export function hintBottom(place: GroveHelpPlace, groups: readonly (readonly unknown[])[]): number {
  return (place.hint ?? place.help).top + hintHeight(groups, hintWidth(place), place.grid, hintLines(place));
}
