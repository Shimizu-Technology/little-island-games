/**
 * Hit feedback over the grove (spec: "Hit, capture, armor, Crown and player-hit feedback"): a crisp white
 * flash of about two frames on every hit and a short ring of sparkle on every net, with no screen shake and
 * no floating score text. Under Reduce Motion only the flash shows. Pure: the board feeds it the beetles
 * before and after each frame and draws what it lists.
 */
import type { BeetleView } from '../patrol/view';

/** The white flash lasts two frames at 60 fps. */
export const FLASH_SECONDS = 0.033;
/** A net's leaf-and-star sparkle ring. */
export const SPARKLE_SECONDS = 0.35;

export type HitFx = { id: number; x: number; y: number; at: number; netted: boolean };
export type LiveFx = { key: string; x: number; y: number; flash: boolean; sparkle: number | null };

export class Effects {
  private fx: HitFx[] = [];
  private seen = new Map<number, { hp: number; netted: boolean }>();
  private serial = 0;
  private keys = new WeakMap<HitFx, string>();

  /** Notes every beetle hit since the last call, at the clock `now` (seconds). A new wave starts afresh. */
  observe(beetles: readonly BeetleView[], now: number, newWave: boolean) {
    if (newWave) this.seen.clear();
    for (const b of beetles) {
      const before = this.seen.get(b.id), netted = b.mode === 'net';
      if (before && (b.hp < before.hp || (netted && !before.netted))) {
        const hit = { id: b.id, x: b.x, y: b.y, at: now, netted };
        this.keys.set(hit, `${++this.serial}`);
        this.fx.push(hit);
      }
      this.seen.set(b.id, { hp: b.hp, netted });
    }
  }

  /** What to draw now; anything finished is let go. */
  live(now: number, reducedMotion: boolean): LiveFx[] {
    this.fx = this.fx.filter((f) => now - f.at < (f.netted && !reducedMotion ? SPARKLE_SECONDS : FLASH_SECONDS));
    return this.fx.map((f) => {
      const t = now - f.at;
      return { key: this.keys.get(f)!, x: f.x, y: f.y, flash: t < FLASH_SECONDS, sparkle: f.netted && !reducedMotion ? t / SPARKLE_SECONDS : null };
    });
  }

  clear() {
    this.fx = [];
  }
}
