/**
 * Where the missed fruit lie in the sand (order p1.27b). Drawing only: the engine still keeps and counts every miss
 * (order/engine.ts, `sand` and `missed`); this only says where each is drawn lying. Pure: no React and no three.
 *
 * Misses that fell at the same place used to land on the same spot and merge into a heap beside the Islander. Now:
 *
 * - **Each lies in its own place.** The sand behind the tray has REST_PLACES places side by side, REST_GAP apart, wider
 *   than any fruit lying on its side, so no two resting misses overlap. A miss lands in the free place nearest where it
 *   fell, and keeps it while it lies there: a later miss never moves it.
 * - **At most SAND_SHOWN lie at once.** When one more lands, the oldest sinks into the sand (SINK_SECONDS) and its place
 *   is free once it has gone, so the sand never shows a lump. The places reach no further out than the narrowest screen
 *   shows at the sand's depth (a 320-wide web view), so every lying miss is in view before the camera climbs.
 * - **Behind the tray and the Islander.** The sand is SAND_DEPTH behind the fruit plane, behind both, so a lying miss
 *   is never drawn in front of either.
 */
import type { FruitKind } from '../order/levels';
import { SINK_SECONDS } from './alive';

/** How many misses lie in the sand at once, how many places there are, and how far apart they are, in H. */
export const SAND_SHOWN = 5, REST_PLACES = 6, REST_GAP = 0.115;
/** Place `i`'s x, centred on the envelope's middle. */
export const restX = (i: number) => (i - (REST_PLACES - 1) / 2) * REST_GAP;

/** One miss's place, and the drawing clock (seconds) it began to sink at, once newer misses push it out of the shown few. */
type Rest = { place: number; sinking: number | null; readonly kind: FruitKind };

export class SandRest {
  private readonly rests = new Map<number, Rest>();
  private missed = 0;
  private tick = -1;
  private first = 0;

  /**
   * Shown the round each frame: its miss count, the kept misses (`kept`, the engine's sand, oldest first, numbered from
   * `missed - kept.length`) and the tick. A state it can't follow (a new round, a restore) starts it afresh, with the
   * newest SAND_SHOWN already lying in their places and none sinking.
   */
  update(missed: number, kept: readonly { readonly kind: FruitKind; readonly x: number }[], tick: number, clock: number): void {
    const fresh = this.tick < 0 || tick < this.tick || missed < this.missed;
    if (fresh) this.rests.clear();
    const first = missed - kept.length, shownFrom = missed - SAND_SHOWN;
    // One the engine let go of while it still lay here sinks away too, never blinking out; forget the ones done sinking.
    for (const [n, r] of this.rests) {
      if (n < first && r.sinking === null) r.sinking = clock;
      if (r.sinking !== null && (clock - r.sinking >= SINK_SECONDS || clock < r.sinking)) this.rests.delete(n);
    }
    kept.forEach((k, j) => {
      const n = first + j, r = this.rests.get(n);
      if (n < shownFrom) { if (r && r.sinking === null) r.sinking = clock; return; }
      if (!r) this.rests.set(n, { place: this.freeNear(k.x), sinking: null, kind: k.kind });
    });
    this.first = first;
    this.missed = missed;
    this.tick = tick;
  }

  /** The free place nearest `x`; if every place is taken (several sinking at once), the one whose sinking began first. */
  private freeNear(x: number): number {
    const taken = new Map<number, Rest>();
    for (const r of this.rests.values()) taken.set(r.place, r);
    let best = -1, bestD = Infinity;
    for (let i = 0; i < REST_PLACES; i++) {
      const d = Math.abs(restX(i) - x);
      if (!taken.has(i) && d < bestD) { best = i; bestD = d; }
    }
    if (best >= 0) return best;
    let oldest = 0, at = Infinity;
    for (const [i, r] of taken) if (r.sinking !== null && r.sinking < at) { oldest = i; at = r.sinking; }
    return oldest;
  }

  /** The misses the engine has let go of that are still sinking away: their kind, place and how far they have sunk. */
  leaving(clock: number): { kind: FruitKind; x: number; sunk: number }[] {
    const out: { kind: FruitKind; x: number; sunk: number }[] = [];
    for (const [n, r] of this.rests) if (n < this.first && r.sinking !== null) out.push({ kind: r.kind, x: restX(r.place), sunk: Math.min(1, Math.max(0, (clock - r.sinking) / SINK_SECONDS)) });
    return out;
  }

  /** Where miss number `n` lies (x, H), and how far it has sunk (0 lying, 1 gone); null if it is not drawn lying. */
  restOf(n: number, clock: number): { x: number; sunk: number } | null {
    const r = this.rests.get(n);
    if (!r) return null;
    return { x: restX(r.place), sunk: r.sinking === null ? 0 : Math.min(1, Math.max(0, (clock - r.sinking) / SINK_SECONDS)) };
  }
}
