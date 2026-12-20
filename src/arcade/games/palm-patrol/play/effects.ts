/**
 * How every hit, net, catch and bump looks over the grove (spec: "Hit, capture, armor, Crown and player-hit
 * feedback", "Power-ups", "A level's clear beat catches any falling bubble"). Pure timing: the board tells it
 * what the rules show each frame and each moment as it happens, and draws the `StageFx` it gives back.
 *
 * - Every hit: the beetle flashes white for two frames (0.033 s) with a soft sparkle. No hitstop, no screen
 *   shake and no floating score text: nothing here moves the camera or stops the clock.
 * - A net: a 0.35 s radial ring of leaves and stars. The Crown's net adds a 1.2 s burst of golden net-confetti
 *   and palm blossoms.
 * - A power-up caught: a ring of sparkles round the Islander (gold stars for Twin Toss, leaves and stars for
 *   Leaf Repair).
 * - A leaf shield bounce: the shield rustles and a few leaf bits flutter off it.
 * - A lost heart: the Islander dips gently for 0.6 s.
 * - The clear beat: each falling bubble glides smoothly to the Islander, reaching them three quarters of the way
 *   through the beat (0.6 s, or the Crown's 1.2 s celebration), and pops there with a catch sparkle.
 *
 * Under Reduce Motion the grove draws no sparkle, ring, confetti or rustle (see three/bursts.ts); the flash,
 * the armor's cracked gold and pips, the net wrap, the dip and the glide all stay.
 */
import { RAIL_Y, SHIELD_X, SHIELD_Y } from '../patrol/tuning';
import type { PatrolState, PowerUp } from '../patrol/engine';
import type { PatrolView } from '../patrol/view';
import { BURST_SECONDS, type BurstKind } from '../three/bursts';
import type { GroveBurst } from '../three/frame';
import { DIP_SECONDS } from '../three/stance';
import { shieldBounces, type PatrolMoment } from './moments';

/** The white flash lasts two frames at 60 fps. */
export const FLASH_SECONDS = 0.033;
/** A net's leaf-and-star sparkle ring. */
export const SPARKLE_SECONDS = BURST_SECONDS.ring;
/** The Crown's net-confetti and palm-blossom celebration. */
export const CONFETTI_SECONDS = BURST_SECONDS.confetti;
/** A leaf shield's rustle after a bounce. */
export const RUSTLE_SECONDS = BURST_SECONDS.rustle;
/** How far through the clear beat a gliding bubble reaches the Islander and pops. */
export const CLEAR_ARRIVE = 0.75;
/** Where a leaf shield's rustling leaf bits start: the top of the shield. */
const SHIELD_TOP = SHIELD_Y - 26;

/** A gliding bubble in the clear beat: where it is drawn. */
export type GlideBubble = { kind: PowerUp; x: number; y: number };

/** What the grove draws for the effects this frame. */
export type StageFx = {
  /** Beetles (by id) hit in the last two frames: drawn white. */
  flashes: ReadonlySet<number>;
  bursts: GroveBurst[];
  /** Each leaf shield's rustle, 0..1 while it runs, else null. */
  rustle: (number | null)[];
  /** The Islander's dip after a lost heart, 0..1 while it runs, else null. */
  dip: number | null;
  /** In the clear beat, the bubbles still gliding to the Islander (eased); null outside it. */
  glide: GlideBubble[] | null;
};

const smooth = (u: number) => { const t = Math.max(0, Math.min(1, u)); return t * t * (3 - 2 * t); };

type Running = { kind: BurstKind; x: number; y: number; at: number; seed: number };

export class Effects {
  private hits = new Map<number, number>();
  private bursts: Running[] = [];
  private seen = new Map<number, { hp: number; netted: boolean }>();
  /** The rules' state at the last frame drawn, to read the leaf shields' bounces from. */
  private last: PatrolState | null = null;
  private rustles: (number | null)[] = [null, null, null];
  private dipAt: number | null = null;
  private serial = 0;
  /** The clear beat's bubbles where they were when it began, and whether they have popped. */
  private glide: { from: GlideBubble[]; popped: boolean } | null = null;
  /**
   * True once this clear beat's bubbles have popped on screen, which is when their chime plays (Board.tsx). It
   * stays true after the beat, so the rules' own `pop` as the beat ends is not heard a second time; a beat finished
   * at once from Pause before the bubbles reached the Islander leaves it false, and that `pop` is the chime.
   */
  chimed = false;

  private burst(kind: BurstKind, x: number, y: number, at: number) {
    this.bursts.push({ kind, x, y, at, seed: ++this.serial });
  }

  /**
   * Notes what changed since the last frame, at the clock `now` (seconds): hits, nets, the Crown's net, bumps
   * on the leaf shields and the start of the clear beat. A new wave starts the beetles afresh. True on the frame
   * the clear beat's bubbles pop at the Islander, for their chime.
   */
  observe(v: PatrolView, s: PatrolState, now: number, newWave: boolean): boolean {
    let popped = false;
    if (newWave) {
      this.seen.clear();
      this.hits.clear();
    }
    for (const b of v.beetles) {
      const before = this.seen.get(b.id), netted = b.mode === 'net';
      if (before && (b.hp < before.hp || (netted && !before.netted))) {
        this.hits.set(b.id, now);
        if (netted) {
          this.burst('ring', b.x, b.y, now);
          if (b.kind === 'crown') this.burst('confetti', b.x, b.y, now);
        } else this.burst('hit', b.x, b.y, now);
      }
      this.seen.set(b.id, { hp: b.hp, netted });
    }
    // The same count of bounces the sounds use (moments.ts), so a shield mended on the frame it was bounced off
    // still rustles.
    if (this.last) {
      shieldBounces(this.last, s).forEach((n, i) => {
        if (!n) return;
        this.rustles[i] = now;
        this.burst('rustle', SHIELD_X[i], SHIELD_TOP, now);
      });
    }
    this.last = s;
    if (v.beat?.kind === 'clearing') {
      // The rules' own bubbles keep where they were when the beat began; the view glides them in a straight line.
      if (!this.glide) {
        this.glide = { from: s.bubbles.map((b) => ({ kind: b.kind, x: b.x, y: b.y })), popped: false };
        this.chimed = false;
      }
      // The Crown's celebration may have no bubble at all: nothing pops and nothing chimes.
      if (this.glide.from.length && !this.glide.popped && v.beat.progress >= CLEAR_ARRIVE) {
        this.glide.popped = true;
        this.chimed = popped = true;
        for (const b of this.glide.from) this.burst(b.kind === 'twin' ? 'catch-twin' : 'catch-repair', v.islander.x, RAIL_Y, now);
      }
    } else this.glide = null;
    return popped;
  }

  /** A moment of the round as it happens (moments.ts): a lost heart dips the Islander, a power-up caught sparkles. */
  moment(m: PatrolMoment, v: PatrolView, now: number) {
    if (m === 'heart') this.dipAt = now;
    else if (m === 'twin' || m === 'repair') this.burst(m === 'twin' ? 'catch-twin' : 'catch-repair', v.islander.x, RAIL_Y, now);
  }

  /** What to draw now; anything finished is let go. */
  frame(v: PatrolView, now: number): StageFx {
    this.bursts = this.bursts.filter((b) => now - b.at < BURST_SECONDS[b.kind]);
    const flashes = new Set<number>();
    for (const [id, at] of this.hits) {
      if (now - at < FLASH_SECONDS) flashes.add(id);
      else this.hits.delete(id);
    }
    const rustle = this.rustles.map((at, i) => {
      if (at === null || now - at >= RUSTLE_SECONDS) return (this.rustles[i] = null);
      return (now - at) / RUSTLE_SECONDS;
    });
    if (this.dipAt !== null && now - this.dipAt >= DIP_SECONDS) this.dipAt = null;
    const dip = this.dipAt === null ? null : (now - this.dipAt) / DIP_SECONDS;
    let glide: GlideBubble[] | null = null;
    if (this.glide && v.beat?.kind === 'clearing') {
      const e = smooth(v.beat.progress / CLEAR_ARRIVE);
      glide = this.glide.popped ? [] : this.glide.from.map((b) => ({ kind: b.kind, x: b.x + (v.islander.x - b.x) * e, y: b.y + (RAIL_Y - b.y) * e }));
    }
    return {
      flashes,
      bursts: this.bursts.map((b) => ({ kind: b.kind, x: b.x, y: b.y, t: now - b.at, seed: b.seed })),
      rustle,
      dip,
      glide,
    };
  }

  clear() {
    this.bursts = [];
    this.hits.clear();
    this.last = null;
    this.chimed = false;
  }
}
