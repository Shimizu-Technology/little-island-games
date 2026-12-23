/**
 * One cut segment against one circle (spec-fruit-splash: "Trail and cut"). A cut is tested along the line between
 * one touch sample and the next, so a fast swipe never skips a fruit, however far apart its samples are.
 */
export type Point = { readonly x: number; readonly y: number };

/**
 * Where along the segment from `a` to `b` it first reaches the circle at `c` with radius `r`, as a share of the
 * segment from 0 to 1, or null when it never does. A segment that starts inside the circle reaches it at 0.
 */
export function segmentHits(a: Point, b: Point, c: Point, r: number): number | null {
  const dx = b.x - a.x, dy = b.y - a.y, fx = a.x - c.x, fy = a.y - c.y;
  const inside = fx * fx + fy * fy - r * r;
  if (inside <= 0) return 0;
  const len = dx * dx + dy * dy;
  if (len === 0) return null;
  // Solve |a + t(b - a) - c|² = r² for the first t in [0, 1].
  const half = fx * dx + fy * dy, disc = half * half - len * inside;
  if (disc < 0) return null;
  const t = (-half - Math.sqrt(disc)) / len;
  return t >= 0 && t <= 1 ? t : null;
}

export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
