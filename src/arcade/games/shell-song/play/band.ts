/**
 * Where the board draws its own parts inside SS1.06's layout (spec: "Bands, top to bottom", "The controls band", the
 * fullest screens): the controls band's buttons, the song dots in the bar's open middle, and the HUD line, in the bar
 * where its middle is at least 360 pt wide and in the 28 pt HUD band below it otherwise. Pure: the view draws exactly
 * these rectangles, and the layout view test checks the drawn ones.
 */
import {
  SONG3D_BUTTON_HEIGHT, SONG3D_DOT, SONG3D_DOTS_PER_ROW, SONG3D_DOT_GAP, SONG3D_GAP, SONG3D_MARGIN, SONG3D_SIDE_LINES, SONG3D_WRAP_EXTRA, song3DButtonWidth,
  type Song3DButton, type Song3DLayout, type Song3DMeasure, type Song3DRect,
} from "./layout";

const rect = (x: number, y: number, width: number, height: number): Song3DRect => ({ x, y, width, height });

/** A 15 pt line at the 1.3× cap is 27 pt tall: the HUD line keeps that height at every text size. */
export const SONG3D_HUD_LINE = 27;
/** In the bar: the HUD line, 4 pt, then one row of dots, 27 + 4 + 10 = 41 pt inside the 48. */
const BAR_HUD_TOP = 3;
const BAR_DOTS_GAP = 4;
/** 12 pt of padding each side of a label, and Replay's 20 pt icon with 6 pt beside it. */
export const SONG3D_LABEL_PADDING = 12;
export const SONG3D_REPLAY_ICON = 20;
export const SONG3D_REPLAY_ICON_GAP = 6;

export type Song3DPlacedButton = { readonly button: Song3DButton; readonly rect: Song3DRect; readonly label?: string; readonly wrap?: boolean };

/** The band's buttons: each row centred in the arena, 52 pt tall, 8 pt apart, 8 pt in from the band's top. */
export function song3DButtonRects(layout: Song3DLayout, measure: Song3DMeasure = song3DButtonWidth): Song3DPlacedButton[] {
  const picture = layout.picture;
  if (picture?.kind === "side") return picture.buttons.map((button, i) => ({
    ...button, label: SONG3D_SIDE_LINES.slice(2 * i, 2 * i + 2).join("\n"), wrap: true,
  }));
  const band = picture?.band ?? layout.controls;
  const rows = picture?.rows ?? layout.buttonRows;
  const room = layout.arena.width - 2 * SONG3D_MARGIN;
  const out: Song3DPlacedButton[] = [];
  let y = band.y + SONG3D_GAP;
  rows.forEach(row => {
    const widths = row.map(b => picture ? Math.min(room, measure(b, layout.text.scale)) : measure(b, layout.text.scale));
    const total = widths.reduce((a, w) => a + w, 0) + SONG3D_GAP * (row.length - 1);
    let x = layout.arena.x + (layout.arena.width - total) / 2;
    let rowHeight = SONG3D_BUTTON_HEIGHT;
    row.forEach((button, i) => {
      const wrap = !!picture?.wrapped.includes(button);
      const height = SONG3D_BUTTON_HEIGHT + (wrap ? SONG3D_WRAP_EXTRA : 0);
      out.push({ button, rect: rect(x, y, widths[i], height), ...(wrap ? { wrap } : {}) });
      x += widths[i] + SONG3D_GAP;
      rowHeight = Math.max(rowHeight, height);
    });
    y += rowHeight + SONG3D_GAP;
  });
  return out;
}

/** The HUD line's box: the top of the bar's middle, or the 28 pt band under the bar. */
export function song3DHudRect(layout: Song3DLayout): Song3DRect {
  const line = layout.hud.line;
  if (layout.hud.place === "bar") return rect(line.x, line.y + BAR_HUD_TOP, line.width, SONG3D_HUD_LINE);
  return rect(line.x, line.y + (line.height - SONG3D_HUD_LINE) / 2, line.width, SONG3D_HUD_LINE);
}

/** The song dots: 10 pt, 5 pt apart, in the bar's middle; one row under the HUD line, or up to two rows of 12 centred in the bar. */
export function song3DDotRects(layout: Song3DLayout, count: number): Song3DRect[] {
  if (count <= 0) return [];
  const m = layout.middle;
  const perRow = layout.dotRows === 1 ? count : SONG3D_DOTS_PER_ROW;
  const rows = Math.ceil(count / perRow);
  const top = layout.hud.place === "bar"
    ? m.y + BAR_HUD_TOP + SONG3D_HUD_LINE + BAR_DOTS_GAP
    : m.y + (m.height - (rows * SONG3D_DOT + (rows - 1) * SONG3D_DOT_GAP)) / 2;
  const out: Song3DRect[] = [];
  for (let r = 0; r < rows; r++) {
    const n = Math.min(perRow, count - r * perRow);
    const width = n * SONG3D_DOT + (n - 1) * SONG3D_DOT_GAP;
    const left = m.x + (m.width - width) / 2;
    for (let i = 0; i < n; i++) out.push(rect(left + i * (SONG3D_DOT + SONG3D_DOT_GAP), top + r * (SONG3D_DOT + SONG3D_DOT_GAP), SONG3D_DOT, SONG3D_DOT));
  }
  return out;
}

/**
 * Real measurement as the view takes it: each label's width at 1×, scaled to the text size, with its padding and icon.
 * A label not yet measured falls back to the width model.
 */
export function song3DMeasured(labels: Readonly<Record<string, number>>, label: (button: Song3DButton) => string): Song3DMeasure {
  return (button, scale) => {
    const w = labels[label(button)];
    if (w === undefined) return song3DButtonWidth(button, scale);
    return Math.ceil(w * scale - 1e-9) + 2 * SONG3D_LABEL_PADDING + (button === "replay" ? SONG3D_REPLAY_ICON + SONG3D_REPLAY_ICON_GAP : 0);
  };
}
