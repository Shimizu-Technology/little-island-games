/**
 * Tall Order's header while a round plays (spec-tall-order L85, L87, L89; design note order p1.01, section 4). It is
 * chosen from the window's size and text size, as Fruit Bat's is, never from the device kind: `isPhone()` is false on
 * the web and in an iPad window, and either of those may be a narrow upright view.
 *
 * - Landscape (wider than tall): "controls", Back and Pause alone in the top corners, beside the play envelope.
 * - Upright, shorter side under 600 pt (phones, a 320 × 800 web view, a narrow iPad window): "controls", Back and Pause
 *   in a 48 pt bar, at every text size. The game's name and level stay on the start card.
 * - Upright, shorter side 600 pt or more (an iPad, a wide web window): "overlay", the usual header laid over the sand,
 *   with the order card under it. Where the usual header at this text size would leave the card no room above the
 *   playfield at the lowest fill the spec allows, the header gives way to "controls" before the card's pictures shrink.
 *
 * No view uses the in-flow header, which would push the sand below it. The choice follows the window, the text size and
 * the top safe area, so a change of any of them mid-round swaps the header and the board plays on.
 */
import { headerLines, PHONE_SHORT_SIDE, ROUND_HEADER_CHROME } from '../../../roundHeaderFit';

/** The usual header's sizes, as ArcadeScreen draws it: the name over the round line, 8 pt above and below a 44 pt row. */
const USUAL = { nameSize: 17, nameLine: 1.364, lineSize: 12, lineHeight: 16, pad: 8, row: 44, border: 1 } as const;
/** The header's text stops at 2x (ArcadeScreen's `headerTextMax`). */
export const HEADER_TEXT_MAX = 2;
/** The game's name and its longest round line, as ArcadeScreen writes them (Tall Order has no dares). */
const NAME = 'Tall Order', LONGEST_LINE = 'Fruit Stand · Level\u00a08';
/** The screen gives the header no bottom safe area, so the tallest a home indicator takes (34 pt) stands in: the header gives way no later than it needs to. */
export const BOTTOM_INSET_MAX = 34;

export type OrderHeaderMode = 'controls' | 'overlay';
/** What Tall Order reads of the window: its size, the text size (1 when left out), the top safe area and both side safe areas together (0 when left out). */
export type OrderHeaderView = { width: number; height: number; fontScale?: number; topInset?: number; sideInsets?: number };

const finite = (v: number | undefined, fallback: number) => (v !== undefined && Number.isFinite(v) ? Math.max(0, v) : fallback);

/** The usual header's height on a `width`-wide window at text size `fontScale`, under a top safe area `top`, as ArcadeScreen draws it. */
export function usualHeaderHeight(width: number, fontScale: number, top: number, sides = 0) {
  const m = Math.min(Math.max(fontScale || 1, 1), HEADER_TEXT_MAX), column = width - sides - ROUND_HEADER_CHROME;
  const text = headerLines(NAME, USUAL.nameSize * m, column, 'name') * Math.ceil(USUAL.nameLine * USUAL.nameSize * m)
    + headerLines(LONGEST_LINE, USUAL.lineSize * m, column, 'line') * Math.ceil(USUAL.lineHeight * m);
  return top + USUAL.pad + Math.max(USUAL.row, text) + USUAL.pad + USUAL.border;
}

/**
 * The header every round gets on this window. `room(top, band)` says whether the order card fits under a header band
 * ending at `band` at the lowest fill the spec allows; framing.ts supplies it, so the header and the view share one rule.
 */
export function orderHeaderMode(view: OrderHeaderView, cardFitsUnder: (bandBottom: number) => boolean): OrderHeaderMode {
  if (!(view.width > 0 && view.height > 0) || view.width > view.height || Math.min(view.width, view.height) < PHONE_SHORT_SIDE) return 'controls';
  const usual = usualHeaderHeight(view.width, view.fontScale ?? 1, finite(view.topInset, 0), finite(view.sideInsets, 0));
  return Number.isFinite(usual) && cardFitsUnder(usual) ? 'overlay' : 'controls';
}
