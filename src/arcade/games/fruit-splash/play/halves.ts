/**
 * Where a split fruit's halves are, for drawing only (spec-fruit-splash: "Trail and cut"; design note §3). They turn
 * to the swipe's direction, each pushed away from the cut line at 0.8 H/s (inside the spec's 0.3–1.3 H/s) for 0.15 s,
 * then glide along a curve into the basket, the view's basket point, landing 1.0 s after the split (within 1.2 s).
 * They are not engine objects, so they can never be cut: a trail passes over them.
 */
import type { SplashEvent } from '../splash/engine';

type Split = Extract<SplashEvent, { kind: 'split' }>;
export type Half = { readonly x: number; readonly y: number; readonly r: number; readonly angle: number; readonly side: 0 | 1; readonly look: number };

/** How fast the halves push apart, in H/s, and for how long. */
export const PUSH_SPEED = 0.8;
export const PUSH_SECONDS = 0.15;
/** When the halves are in the basket, in seconds after the split. */
export const GLIDE_END = 1.0;

/** The two halves `t` seconds after the split, or none once they are in the basket. */
export function halfAt(split: Split, basket: { readonly x: number; readonly y: number }, t: number): readonly Half[] {
  if (t < 0 || t >= GLIDE_END) return [];
  const angle = Math.atan2(split.dy, split.dx);
  // Apart across the swipe: one half each side of the cut.
  const nx = -split.dy, ny = split.dx;
  const push = PUSH_SPEED * Math.min(t, PUSH_SECONDS);
  return ([0, 1] as const).map(side => {
    const sign = side === 0 ? 1 : -1;
    const px = split.x + sign * nx * push, py = split.y + sign * ny * push;
    if (t <= PUSH_SECONDS) return { x: px, y: py, r: split.r, angle, side, look: split.look };
    // A gentle curve from where the push left it to the basket, rising a little first.
    const u = (t - PUSH_SECONDS) / (GLIDE_END - PUSH_SECONDS), ease = u * u * (3 - 2 * u);
    const cx = (px + basket.x) / 2, cy = Math.max(py, basket.y) + 0.15;
    const x = (1 - ease) ** 2 * px + 2 * (1 - ease) * ease * cx + ease ** 2 * basket.x;
    const y = (1 - ease) ** 2 * py + 2 * (1 - ease) * ease * cy + ease ** 2 * basket.y;
    return { x, y, r: split.r * (1 - 0.4 * ease), angle: angle + ease * sign, side, look: split.look };
  });
}
