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

/** The −3's box for a puffer fish cut with its centre at lagoon point `at`. */
export function puffLabelBox(view: Pick<SplashView, 'H' | 'origin' | 'width'>, at: { x: number; y: number }): PuffLabelBox {
  const p = lagoonToScreen(view, at.x, at.y), reach = PUFF_TOP * view.H, width = 0.3 * view.H;
  // Kept on screen across: near a side, the box slides in and its centred digits stay above the fish.
  const across = (left: number) => Math.max(0, Math.min(view.width - width, left));
  const above = p.y - reach - PUFF_LABEL_GAP - PUFF_OUTLINE - PUFF_LABEL_HEIGHT;
  if (above >= 0) return { left: across(p.x - width / 2), top: above, width, height: PUFF_LABEL_HEIGHT, side: 0 };
  // Beside it, toward the middle: it rolls the other way (three/LagoonWorld's placePuffs, side = sign of x).
  const side = at.x < 0 ? 1 : -1, near = reach + PUFF_LABEL_GAP + PUFF_OUTLINE;
  return { left: side > 0 ? p.x + near : p.x - near - width, top: Math.max(0, p.y - PUFF_LABEL_HEIGHT / 2), width, height: PUFF_LABEL_HEIGHT, side };
}
