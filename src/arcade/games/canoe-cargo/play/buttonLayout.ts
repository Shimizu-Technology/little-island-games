/**
 * Where the optional five buttons sit (spec: "Controls, accessibility and sound" and the framing
 * table's buttons-ON rows). In portrait they fill the framing's bottom bar in one row; in landscape
 * they make a 2-row cluster in the right dock's `buttons` item, three on top and two below. Pure, so
 * every framing row is checked without a screen.
 *
 * Buttons are numbered by index in the order the bar shows them, the same order as today's 2D bar:
 * slide left, turn, slide right, lower while held, and land.
 */
import type { HarborFraming, Rect } from '../three/view';
import type { PressAction } from './held';

export const BUTTON_COUNT = 5;
/** The smallest a button may be in either direction (pt). */
export const BUTTON_MIN = 44;
/** Room between buttons (pt). */
export const BUTTON_GAP = 6;
/** Padding inside the landscape cluster, matching the framing's 102 pt item (4 + 44 + 6 + 44 + 4). */
export const CLUSTER_PAD = 4;
/** Buttons in the landscape cluster's top row; the rest sit in the row below. */
const TOP_ROW = 3;

/** What button `i` does. */
export function buttonAction(i: number): PressAction {
  switch (i) {
    case 0:
      return 'left';
    case 1:
      return 'rotate';
    case 2:
      return 'right';
    case 3:
      return 'soft';
    default:
      return 'drop';
  }
}

/** The symbol drawn on button `i`. */
export function buttonGlyph(i: number): string {
  switch (i) {
    case 0:
      return '←';
    case 1:
      return '↻';
    case 2:
      return '→';
    case 3:
      return '↓';
    default:
      return '⇓';
  }
}

/** What VoiceOver says for button `i`. */
export function buttonLabel(i: number): string {
  switch (i) {
    case 0:
      return 'Slide the bundle left. Hold to keep sliding.';
    case 1:
      return 'Turn the bundle.';
    case 2:
      return 'Slide the bundle right. Hold to keep sliding.';
    case 3:
      return 'Lower the bundle while you hold this.';
    default:
      return 'Land the bundle now.';
  }
}

/** Equal buttons across one row of `area`, `BUTTON_GAP` apart. */
function row(area: Rect, count: number, y: number, height: number): Rect[] {
  const width = (area.width - BUTTON_GAP * (count - 1)) / count;
  return Array.from({ length: count }, (_, i) => ({ x: area.x + i * (width + BUTTON_GAP), y, width, height }));
}

/** The five buttons' rectangles in the board's frame, or null when the buttons are off. */
export function buttonRects(f: HarborFraming): Rect[] | null {
  if (!f.showButtons) return null;
  if (f.orientation === 'portrait') {
    const bar = f.buttonBar;
    return bar ? row(bar, BUTTON_COUNT, bar.y, bar.height) : null;
  }
  const item = f.items.find((i) => i.id === 'buttons');
  if (!item) return null;
  const r = item.rect;
  const inner = { x: r.x + CLUSTER_PAD, y: r.y + CLUSTER_PAD, width: r.width - 2 * CLUSTER_PAD, height: r.height - 2 * CLUSTER_PAD };
  const h = (inner.height - BUTTON_GAP) / 2;
  return [...row(inner, TOP_ROW, inner.y, h), ...row(inner, BUTTON_COUNT - TOP_ROW, inner.y + h + BUTTON_GAP, h)];
}

/** The area the buttons sit on: the portrait bar or the landscape cluster. */
export function buttonArea(f: HarborFraming): Rect | null {
  if (!f.showButtons) return null;
  if (f.orientation === 'portrait') return f.buttonBar;
  return f.items.find((i) => i.id === 'buttons')?.rect ?? null;
}
