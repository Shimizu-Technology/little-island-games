/**
 * Where a sliced puffer fish's −3 stands (splash p1.21): fully clear above the puffed fish's top spike, never on it.
 *
 * The puffed fish is drawn at its launch-plane size, `PUFFER_SIZE / 2 · PUFF_GROW` in radius, its spikes reaching 0.99 of
 * that and its ink outline `INK` past them (three/LagoonWorld's placePuffs). After that it only rolls back down into the
 * sea, so its top spike is highest while it puffs up. The label's box is a fixed height that holds the digits at the
 * largest font scale the label allows, with the digits at its bottom, and its bottom stands `PUFF_LABEL_GAP` above that
 * top. Where the screen has no room above (a puffer cut near the top), it stands beside the fish instead, as far from its
 * outline, on the side toward the band's middle: the fish rolls away from the middle and sinks, so it only moves off.
 * tests/splash-puff-label.test.ts measures it against the real puffed fish through the real camera.
 */
import { PUFFER_SIZE } from '../splash/tuning';
import { lagoonToScreen, type SplashView } from './view';

/** How much the puffed fish grows and its ink outline (three/LagoonWorld's PUFF_GROW, three/pieces' INK), kept here so the board needn't load three; tests pin them equal. */
export const PUFF_LABEL_GROW = 1.35, PUFF_LABEL_INK = 0.04;
/** How far the puffed fish's outline reaches from its centre, in H, ink included. */
export const PUFF_TOP = (PUFFER_SIZE / 2) * PUFF_LABEL_GROW * (1 + PUFF_LABEL_INK);
/** Room between the fish's top spike and the label's digits, in points. */
export const PUFF_LABEL_GAP = 8;
export const PUFF_LABEL_SIZE = 30;
export const PUFF_LABEL_LINE = 36;
/** The largest font scale the label allows. */
export const PUFF_LABEL_SCALE = 1.2;
/** The label's box height: its line at the largest font scale. */
export const PUFF_LABEL_HEIGHT = PUFF_LABEL_LINE * PUFF_LABEL_SCALE;
/** The dark outline's reach round the digits, in points. */
export const PUFF_OUTLINE = 2;

/** The −3's digits, light, and their outline, the lagoon's deepest ink: the outline reads on the pale day and sunset skies, the digits on the night's. */
export const PUFF_DIGITS = '#FFF8E8', PUFF_INK = '#102F39';

/** `side` is where the label stands from the fish: 0 above it, −1 to its left, 1 to its right (the digits then toward the fish). */
export type PuffLabelBox = { left: number; top: number; width: number; height: number; side: -1 | 0 | 1 };

/** The screen's chrome the label keeps clear of: the shared header, the score, Finish's place and the board's own Pause. */
type Chrome = Pick<SplashView, 'H' | 'origin' | 'width' | 'height' | 'insets' | 'header' | 'score' | 'finish' | 'pause'>;
type Box = { left: number; top: number; width: number; height: number };
/** Overlaps under this many points are float dust (a box moved to an edge plus the outline, minus it again), not overlap. */
const DUST = 1e-6;
const meets = (b: Box, r: { x: number; y: number; width: number; height: number }) =>
  b.left - PUFF_OUTLINE < r.x + r.width - DUST && r.x + DUST < b.left + b.width + PUFF_OUTLINE &&
  b.top - PUFF_OUTLINE < r.y + r.height - DUST && r.y + DUST < b.top + b.height + PUFF_OUTLINE;

/**
 * The −3's box for a puffer fish cut with its centre at lagoon point `at`. It stays on screen with its outline, below the
 * top inset, and off the header, the score, Finish and Pause: above the fish where that fits, else beside it, moved down
 * past any of them it would meet.
 */
export function puffLabelBox(view: Chrome, at: { x: number; y: number }): PuffLabelBox {
  const p = lagoonToScreen(view, at.x, at.y), reach = PUFF_TOP * view.H, width = 0.3 * view.H, height = PUFF_LABEL_HEIGHT;
  const chrome = [view.header, view.score, view.finish, view.pause].filter((r): r is NonNullable<typeof r> => !!r);
  const minTop = view.insets.top + PUFF_OUTLINE, maxTop = view.height - height - PUFF_OUTLINE;
  // Kept on screen across, outline and all: near a side, the box slides in and its centred digits stay above the fish.
  const across = (left: number) => Math.max(PUFF_OUTLINE, Math.min(view.width - width - PUFF_OUTLINE, left));
  const above = { left: across(p.x - width / 2), top: p.y - reach - PUFF_LABEL_GAP - PUFF_OUTLINE - height, width, height };
  if (above.top >= minTop && above.top <= maxTop && !chrome.some(r => meets(above, r))) return { ...above, side: 0 };
  // Beside it, toward the middle: it rolls the other way (three/LagoonWorld's placePuffs, side = sign of x).
  const side = at.x < 0 ? 1 : -1, near = reach + PUFF_LABEL_GAP + PUFF_OUTLINE;
  const box = { left: across(side > 0 ? p.x + near : p.x - near - width), top: Math.max(minTop, Math.min(maxTop, p.y - height / 2)), width, height };
  // Down past any chrome it meets (the header and the score row sit at the top), top first. Each move only ever lowers
  // the box, to just under a piece's bottom, so it never meets that piece again; a lowered box can meet only a piece
  // further down, and there are `chrome.length` of them. So at most that many passes, each one fixed: it ends by
  // construction, whatever the floats do.
  const down = [...chrome].sort((a, b) => a.y - b.y);
  for (let pass = 0; pass < down.length; pass++) {
    let moved = false;
    for (const r of down) {
      const under = r.y + r.height + PUFF_OUTLINE;
      if (under <= maxTop && under > box.top && meets(box, r)) { box.top = under; moved = true; }
    }
    if (!moved) break;
  }
  return { ...box, side };
}
