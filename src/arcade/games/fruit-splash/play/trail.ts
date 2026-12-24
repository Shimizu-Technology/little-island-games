/**
 * The finger trail (spec-fruit-splash: "Trail and cut"): each finger's last 0.18 s, gone 0.18 s after the finger
 * stops, about 0.04 H wide at the head and thin at the tail, and the same for everyone (nothing unlocks a different
 * one). Drawing only: the cut is the engine's, along the raw samples.
 *
 * A finger that stops still sends no samples, so its trace ages and its trail shrinks to nothing 0.18 s later. A finger
 * that lifts leaves the engine's state at once; `TrailMemory` keeps its last trace so its trail fades the same way, from
 * the same engine ticks, and nothing about the round changes.
 */
import type { SplashState } from '../splash/engine';
import { TICKS_PER_SECOND } from '../splash/tuning';
import type { FrameTrail } from './frame';

/** The trail shows the finger's last 0.18 s: 43 ticks at 240 Hz. */
export const TRAIL_SECONDS = 0.18;
export const TRAIL_TICKS = Math.round(TRAIL_SECONDS * TICKS_PER_SECOND);
/** The trail's width at its head, in H. It narrows to nothing at the tail, 0.18 s back. */
export const TRAIL_HEAD = 0.04;
/** The most trails drawn at once: four fingers down and as many just lifted, still fading. */
export const TRAIL_SLOTS = 8;

/** The trail's width at a point `age` seconds old: 0.04 H new, nothing at 0.18 s. */
export const trailWidth = (age: number) => TRAIL_HEAD * Math.max(0, Math.min(1, 1 - age / TRAIL_SECONDS));

/** A finger's trace as a trail: its points of the last 0.18 s, oldest first, each with its age in seconds. */
export function trailPoints(trace: readonly { readonly t: number; readonly x: number; readonly y: number }[], tick: number): FrameTrail['points'] {
  return trace.filter(p => tick - p.t <= TRAIL_TICKS && tick >= p.t).map(p => ({ x: p.x, y: p.y, age: (tick - p.t) / TICKS_PER_SECOND }));
}

/**
 * The ribbon a trail is drawn as: two edge points per trail point, each half the width away from the trail's line,
 * across it. Written into `out` (x, y pairs: left edge, right edge, for each point, oldest first); returns how many
 * trail points it wrote. A ribbon of fewer than two points draws nothing.
 */
export function trailRibbon(points: FrameTrail['points'], out: Float32Array, most: number): number {
  const n = Math.min(points.length, most);
  if (n < 2) return 0;
  const from = points.length - n;
  for (let k = 0; k < n; k++) {
    const p = points[from + k], a = points[from + Math.max(0, k - 1)], b = points[from + Math.min(n - 1, k + 1)];
    let dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len > 1e-9) { dx /= len; dy /= len; } else { dx = 1; dy = 0; }
    const half = trailWidth(p.age) / 2;
    out[k * 4] = p.x - dy * half;
    out[k * 4 + 1] = p.y + dx * half;
    out[k * 4 + 2] = p.x + dy * half;
    out[k * 4 + 3] = p.y - dx * half;
  }
  return n;
}

/**
 * Keeps the trace of each finger that has just lifted (or was let go by a flip or a pause), so its trail fades out
 * over 0.18 s as a still finger's does. One per board, read once per drawn frame with the engine's state.
 */
export class TrailMemory {
  private readonly down = new Map<string, { finger: number; trace: { t: number; x: number; y: number }[] }>();
  private readonly lifted = new Map<string, { finger: number; trace: { t: number; x: number; y: number }[] }>();
  private tick = -1;

  /** The trails of fingers no longer down whose last 0.18 s is not yet over, at the state's tick. */
  see(s: Pick<SplashState, 'tick' | 'hands'>): FrameTrail[] {
    if (s.tick < this.tick) { this.down.clear(); this.lifted.clear(); }
    this.tick = s.tick;
    const now = new Set<string>();
    for (const f of s.hands.fingers) {
      if (f.stale) continue;
      const key = `${f.id}@${f.down}`;
      now.add(key);
      this.down.set(key, { finger: f.id, trace: f.trace.map(p => ({ t: p.t, x: p.x, y: p.y })) });
    }
    for (const [key, f] of this.down) if (!now.has(key)) { this.down.delete(key); this.lifted.set(key, f); }
    const out: FrameTrail[] = [];
    for (const [key, f] of this.lifted) {
      const points = trailPoints(f.trace, s.tick);
      if (points.length > 1) out.push({ finger: f.finger, points });
      else this.lifted.delete(key);
    }
    return out;
  }
}
