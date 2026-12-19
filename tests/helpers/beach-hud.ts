/**
 * Beach Ball's HUD fixtures: the spec's 12 framing-table viewports, each screen rectangle a drawn board really
 * covers, the topmost thing under a touch, and the drawn ball's bounds. It reads the mounted tree, never the
 * layout code it checks.
 */
import type { ReactTestInstance } from 'react-test-renderer';
import type { BeachFraming, Rect } from '../../src/arcade/games/beach-ball/play/framing';
import { BEACH_DEVICES } from './beach-devices';

export type HudMode = 'solo' | 'together';
export type HudView = {
  readonly tag: string;
  readonly mode: HudMode;
  readonly width: number;
  readonly height: number;
  readonly overlayTop: number;
  /** The table's own safe insets, or null for the arcade route, which keeps the board inside the safe areas. */
  readonly insets: { top: number; bottom: number; left: number; right: number } | null;
};

/** The table's 12 rows: three solo phones, six two-player screens, and three short landscape phones in both modes. */
const ROWS = BEACH_DEVICES.flatMap(d => {
  const modes: HudMode[] = d.h > 450 && d.w >= 744 ? ['together'] : ['solo', 'together'];
  return modes.map(mode => ({ d, mode }));
});
/** Solo iPads are not in the table, but they use the top bar too, so every fixture covers them as well. */
const PADS = BEACH_DEVICES.filter(d => d.h > 450 && d.w >= 744).map(d => ({ d, mode: 'solo' as HudMode }));

/** This is how much of the board the shared header covers: its 48 pt bar, or nothing for two players and short landscape phones. */
export const overlayTopOf = (mode: HudMode, w: number, h: number) => (mode === 'solo' && !(w > h && h <= 450) ? 48 : 0);

/** Every viewport as the table frames it, and again as the arcade route sizes the board inside the safe areas. */
export const HUD_VIEWS: readonly HudView[] = [...ROWS, ...PADS].flatMap(({ d, mode }) => {
  const overlayTop = overlayTopOf(mode, d.w, d.h);
  const at = { mode, overlayTop, width: d.w };
  return [
    { ...at, tag: `${d.label} ${mode}`, height: d.h, insets: { top: d.top, bottom: d.bottom, left: 0, right: 0 } },
    { ...at, tag: `${d.label} ${mode} on the arcade route`, height: d.h - d.top - d.bottom, insets: null },
  ];
});

export const flat = (style: unknown): Record<string, unknown> => (Array.isArray(style) ? Object.assign({}, ...style.map(flat)) : ((style as Record<string, unknown>) ?? {}));
export type Drawn = { readonly node: ReactTestInstance; readonly rect: Rect; readonly touchable: boolean };

/**
 * Every host element in paint order with the screen rectangle it covers and whether it can take a touch, by
 * React Native's `pointerEvents` rules. An element with no fixed box counts as its parent's whole box.
 */
export function drawnHosts(root: ReactTestInstance, width: number, height: number): Drawn[] {
  const out: Drawn[] = [];
  const walk = (node: ReactTestInstance, box: Rect, blocked: boolean) => {
    let mine = box, dead = blocked;
    if (typeof node.type === 'string') {
      const s = flat(node.props.style), n = (k: string) => (typeof s[k] === 'number' ? (s[k] as number) : null);
      const w = n('width'), h = n('height');
      if (w !== null && h !== null) mine = { x: box.x + (n('left') ?? 0), y: box.y + (n('top') ?? 0), width: w, height: h };
      const events = node.props.pointerEvents;
      dead = blocked || events === 'none';
      out.push({ node, rect: mine, touchable: !dead && events !== 'box-none' });
    }
    for (const c of node.children) if (typeof c !== 'string') walk(c, mine, dead);
  };
  walk(root, { x: 0, y: 0, width, height }, false);
  return out;
}

export const holds = (r: Rect, x: number, y: number) => x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height;
/** The topmost element that would take a touch at this point. */
export function touched(drawn: readonly Drawn[], x: number, y: number): ReactTestInstance | null {
  for (let i = drawn.length - 1; i >= 0; i--) if (drawn[i].touchable && holds(drawn[i].rect, x, y)) return drawn[i].node;
  return null;
}

export type Disc = { readonly x: number; readonly y: number; readonly r: number };
/**
 * The gap in points between a rectangle and a drawn ball, which is clipped at both goal lines. It is negative
 * or 0 when they touch, and endless when the ball is past the line and not drawn beside the rectangle at all.
 */
export function gapTo(f: BeachFraming, r: Rect, ball: Disc): number {
  const top = f.court.y, bottom = f.court.y + f.court.height;
  // The part of the disc between the goal lines that lies nearest to the rectangle, by a search down its height.
  const y0 = Math.max(top, ball.y - ball.r), y1 = Math.min(bottom, ball.y + ball.r);
  if (y1 <= y0) return Infinity;
  let best = Infinity;
  const steps = 48;
  for (let i = 0; i <= steps; i++) {
    const y = y0 + ((y1 - y0) * i) / steps, half = Math.sqrt(Math.max(0, ball.r ** 2 - (y - ball.y) ** 2));
    const dx = Math.max(0, r.x - (ball.x + half), ball.x - half - (r.x + r.width));
    const dy = Math.max(0, r.y - y, y - (r.y + r.height));
    const gap = Math.hypot(dx, dy);
    if (gap < best) best = gap;
  }
  return best;
}
