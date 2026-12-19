/**
 * What makes the 3D beach feel alive, read from the engine (spec-beach-ball: "Serve flow, point breath,
 * Match Point, and match-end celebration", Bibi's tiring, Free Play's twists, "Reduce Motion" and
 * "Performance"). It never runs a rule. Every effect starts from an engine cue the step heard (a paddle
 * hit, a wall or float ring bounce, a point) or is read straight from the state (the drop-in ring, the
 * surf splash, the tide's ring, the gust, Bibi's tiring and rest, the celebration's clock).
 *
 * Time here is the board's scene clock, which stands still while play is paused or held, so every effect
 * freezes with the match. The surf splash, the drop-in ring and the celebration run on the engine's own
 * clocks, so they always match the rules to the tick.
 *
 * Under Reduce Motion the ball's rolling spin, the paddle's dip and tilt, the ribbon and spin trails, the
 * wall and splash sparks, the confetti, the wind streaks and the palm sway are removed. A wall bounce shows a
 * calm 0.25 s steady highlight instead of its flare, a float ring bounce a steady ring for as long, and
 * Bibi's tiring a steady dimmed outline round her paddle instead of sparks. Ball travel, paddle drag, the
 * tide's drift and the steadily shrinking drop-in ring stay as they are. The ball's bounce scale and sun
 * offset are flattened by the beach itself (three/cues.ts), never here.
 */
import type { BeachEffectPiece } from '../three/frame';
import { CELEBRATE_SECONDS, SWING_SECONDS } from '../three/stance';
import { BREATH_TICKS, GUST_RATE, H, PADDLE_Y, PARTY_TICKS, R, RING_R, RING_SCALE, RING_Y, TICK, W } from './constants';
import { ringX } from './court';
import { bibiResting, bibiTired, breathView, courtOf, live, type BeachEvent, type BeachPlayState } from './engine';
import type { SeatCelebration } from './scene';

/** A wall bounce's warm flare along the driftwood rail lasts this long. */
export const FLARE_SECONDS = 0.45;
/** Under Reduce Motion a wall or float ring bounce shows a calm steady highlight for this long. */
export const CALM_SECONDS = 0.25;
/** A float ring bounce's ripple spreads out from the ring for this long. */
export const RIPPLE_SECONDS = 0.5;
/** The ripple starts just outside the 30 u ring and spreads to this radius, never inside it. */
export const RIPPLE_FROM = RING_R + 3;
export const RIPPLE_TO = RING_R + 14;
/** Sparks from a wall bounce fly for this long. */
export const SPARK_SECONDS = 0.35;
/** The surf splash plays for the first 0.80 s of the breath; its droplets fly for the first 0.60 s. */
export const SPLASH_SECONDS = 0.8;
export const DROPLET_SECONDS = 0.6;
/** A paddle's soft dip or crisp tilt after a return lasts this long. */
export const REBOUND_SECONDS = 0.2;
/** The ribbon trail keeps the ball's last centres for this long. */
export const TRAIL_SECONDS = 0.2;
/** This is the most trail samples the beach draws behind the ball. */
export const TRAIL_SAMPLES = 11;
/** A spin of at least this much (u/s²) on a spin court draws the curving spin trail. */
export const SPIN_TRAIL = 8;
/** These say how many pieces each effect draws at most. Each stays within its pool on the beach. */
export const WALL_SPARKS = 4;
export const DROPLETS = 6;
export const TIRED_SPARKS = 6;
export const CONFETTI = 48;
export const STREAKS = 10;
/** This is the most wall bounces, and the most ring bounces, that are drawn at once. */
export const BURSTS = 4;

/** Bibi's tiring sparks circle her paddle on this ellipse (u), this high above the sand. */
const TIRED_RX = 52, TIRED_RY = 18, TIRED_ALT = 22;
/** Wind streaks drift at this speed (u/s) at a full gust, across this span of x. */
const STREAK_SPEED = 260, STREAK_X0 = -80, STREAK_X1 = W + 80;

const clamp01 = (v: number) => (v > 0 ? (v < 1 ? v : 1) : 0);
const ease = (u: number) => 1 - (1 - clamp01(u)) ** 2;
/** This gives a repeatable number in [0, 1) for an index, so the same piece always draws the same way. */
const hash = (n: number) => {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};
const wrap = (v: number, lo: number, hi: number) => lo + ((((v - lo) % (hi - lo)) + (hi - lo)) % (hi - lo));

type Hit = { at: number; dir: -1 | 1; flick: boolean };
type Burst = { wall: boolean; x: number; y: number; at: number };
type Track = { samples: { x: number; y: number; at: number }[]; flick: boolean; roll: number; y: number };

export type EffectsBall = {
  /** This holds the ball's last centres, newest first, while it draws a ribbon or spin trail, and it is null otherwise. */
  readonly trail: readonly { readonly x: number; readonly y: number }[] | null;
  /** This is the ball's rolling spin in radians while it rolls, and it is undefined on its serve spot or under Reduce Motion. */
  readonly spin?: number;
};
export type EffectsSeat = {
  readonly swing: { readonly t: number; readonly dir: -1 | 1 } | null;
  readonly rebound: { readonly t: number; readonly flick: boolean; readonly dir: -1 | 1 } | null;
  /** This is the match-end cheer or clap, and it is null while the match is not celebrating. */
  readonly celebrate: SeatCelebration;
  readonly dim: boolean;
  readonly outline: boolean;
};
export type EffectsFrame = {
  readonly pieces: readonly BeachEffectPiece[];
  /** Each ball's trail and spin sit at its own index in the match's balls. */
  readonly balls: readonly EffectsBall[];
  readonly seats: readonly [EffectsSeat, EffectsSeat];
  /** This is true while the match is celebrating its win. */
  readonly celebrating: boolean;
  /** This is the float ring's centre x, and it is null on a court with no tide pool. */
  readonly ring: { readonly x: number } | null;
  /** This is the gust's push from -1 to 1, and it is 0 with no gust or under Reduce Motion. */
  readonly gust: number;
};

/** This gives the seconds into the celebration by the engine's own celebration clock, or null while it is not celebrating. */
export function celebrationTime(s: Pick<BeachPlayState, 'phase' | 'party'>): number | null {
  return s.phase === 'celebrate' ? (PARTY_TICKS - s.party) * TICK : null;
}

/** This gives the gust's push this tick from -1 to 1, as the engine's wind has it, or 0 on a court with no gust. */
export function gustAt(s: BeachPlayState): number {
  return courtOf(s).gust ? Math.sin(s.tick * TICK * GUST_RATE) : 0;
}

/** This gives the float ring's centre this tick, exactly where the engine bounces balls off it, or null with no tide pool. */
export function ringAt(s: BeachPlayState): { x: number } | null {
  const court = courtOf(s);
  return court.pool ? { x: ringX(court, s.tideClock) } : null;
}

/**
 * The match-end cheer and clap. The winning Islander jumps and cheers; in a two-player match the other
 * Islander claps kindly. When Bibi wins a solo match, no Islander of the child's cheers.
 */
export function celebrationSeats(s: BeachPlayState): [SeatCelebration, SeatCelebration] | null {
  const t = celebrationTime(s);
  if (t === null || s.winner === null || t >= CELEBRATE_SECONDS) return null;
  const out: [SeatCelebration, SeatCelebration] = [null, null];
  if (s.mode === 'together') {
    out[s.winner] = { kind: 'cheer', t };
    out[s.winner === 0 ? 1 : 0] = { kind: 'clap', t };
  } else if (s.winner === 0) out[0] = { kind: 'cheer', t };
  return out;
}

/**
 * The beach's living effects for one match. `step` reads each drawn frame of play; `frame` says what to
 * draw. One tracker serves one match, as the board's beach does.
 */
export class BeachEffects {
  private bursts: Burst[] = [];
  private hits: [Hit | null, Hit | null] = [null, null];
  private tracks: Track[] = [];
  private clock = 0;

  /** Reads one drawn frame of play: the cues its ticks raised, the state they led to, and the scene clock. */
  step(s: BeachPlayState, heard: readonly BeachEvent[], clock: number): void {
    this.clock = clock;
    for (const e of heard) {
      if (e.cue === 'paddle' && e.seat !== null) {
        this.hits[e.seat] = { at: clock, dir: e.vx < 0 ? -1 : 1, flick: e.flick };
        // A return starts the ball's trail afresh, so a ribbon or spin trail shows only the new shot.
        const t = this.track(e.ball);
        t.flick = e.flick;
        t.samples.length = 0;
      } else if (e.cue === 'wall' || e.cue === 'ring') {
        this.bursts.push({ wall: e.cue === 'wall', x: e.x, y: e.y, at: clock });
      }
    }
    // Only the newest few of each kind stay, and each goes once it has played out.
    this.bursts = this.bursts.filter(b => clock - b.at < (b.wall ? FLARE_SECONDS : RIPPLE_SECONDS));
    for (const wall of [true, false]) {
      const kind = this.bursts.filter(b => b.wall === wall);
      if (kind.length > BURSTS) this.bursts = this.bursts.filter(b => b.wall !== wall || kind.indexOf(b) >= kind.length - BURSTS);
    }
    for (let i = 0; i < s.balls.length; i++) {
      const b = s.balls[i], t = this.track(i);
      if (!live(b)) {
        // A ball that has scored or waits on its serve spot starts its trail afresh.
        t.samples.length = 0;
        t.flick = false;
        t.y = b.y;
        continue;
      }
      if (t.samples.length === 0 || clock > t.samples[0].at) {
        t.roll += (b.y - t.y) / R;
        t.y = b.y;
        t.samples.unshift({ x: b.x, y: b.y, at: clock });
        while (t.samples.length > TRAIL_SAMPLES + 1 || (t.samples.length > 1 && clock - t.samples[t.samples.length - 1].at > TRAIL_SECONDS)) t.samples.pop();
      }
    }
    this.tracks.length = Math.max(this.tracks.length, s.balls.length);
  }

  private track(i: number): Track {
    while (this.tracks.length <= i) this.tracks.push({ samples: [], flick: false, roll: 0, y: 0 });
    return this.tracks[i];
  }

  /** This returns what the beach draws for this state, at the clock of the last step. */
  frame(s: BeachPlayState, reducedMotion: boolean): EffectsFrame {
    const clock = this.clock, rm = reducedMotion, court = courtOf(s), pieces: BeachEffectPiece[] = [];
    const playing = s.phase === 'play';

    // The drop-in ring shrinks from 3x to 1x onto the serve spot, turning more solid as it lands, and the
    // surf splash plays at the scoring edge, both on each ball's own serve clock. The ring starts clearly
    // see-through and lands nearly solid, which tells a child when the ball goes live. Its ink is deep enough
    // to stay at 3:1 or more on every sand from the first moment.
    for (let i = 0; i < s.balls.length; i++) {
      const b = s.balls[i], v = breathView(s, i);
      if (v.ring !== null) pieces.push({ kind: 'drop-ring', x: b.x, y: b.y, scale: v.ring, opacity: 0.58 + 0.4 * (1 - (v.ring - 1) / (RING_SCALE - 1)) });
      if (v.splash !== null && v.scorer !== null) {
        const since = (BREATH_TICKS - b.wait) * TICK, u = since / SPLASH_SECONDS, y = v.scorer === 0 ? 0 : H, out = v.scorer === 0 ? -1 : 1;
        pieces.push(rm ? { kind: 'surf-splash', x: v.splash, y, opacity: 1 } : { kind: 'surf-splash', x: v.splash, y, scale: 0.8 + 0.6 * ease(u), opacity: 1 - clamp01((u - 0.55) / 0.45) });
        if (!rm && since < DROPLET_SECONDS) {
          const d = since / DROPLET_SECONDS;
          for (let k = 0; k < DROPLETS; k++) {
            const a = -1.1 + (k * 2.2) / (DROPLETS - 1), reach = 8 + 30 * ease(d);
            pieces.push({ kind: 'spark', x: v.splash + Math.sin(a) * reach, y: y + out * Math.cos(a) * reach, alt: 4 + 52 * d * (1 - d), scale: 0.8, opacity: 1 - d });
          }
        }
      }
    }

    // A wall bounce flares warmly along the driftwood rail with a few sparks, and a float ring bounce
    // ripples out from the ring. Under Reduce Motion each is a calm steady highlight for 0.25 s.
    const ring = ringAt(s);
    for (let n = 0; n < this.bursts.length; n++) {
      const b = this.bursts[n], since = clock - b.at;
      if (b.wall) {
        const left = b.x < W / 2, x = left ? 0 : W, turn = left ? 0 : Math.PI;
        if (rm) {
          if (since < CALM_SECONDS) pieces.push({ kind: 'wall-flare', x, y: b.y, turn, opacity: 0.8 });
          continue;
        }
        const u = since / FLARE_SECONDS;
        pieces.push({ kind: 'wall-flare', x, y: b.y, turn, scale: 1 + 0.25 * ease(u), opacity: (1 - u) ** 1.5 });
        if (since < SPARK_SECONDS) {
          const d = since / SPARK_SECONDS;
          for (let k = 0; k < WALL_SPARKS; k++) {
            const along = (k - (WALL_SPARKS - 1) / 2) * 10 * ease(d), inward = 6 + 22 * ease(d) * (0.7 + 0.3 * hash(n * 7 + k));
            pieces.push({ kind: 'spark', x: left ? inward : W - inward, y: b.y + along, alt: 8 + 10 * d, scale: 0.7, opacity: 1 - d });
          }
        }
      } else {
        const x = ring ? ring.x : b.x;
        if (rm) {
          if (since < CALM_SECONDS) pieces.push({ kind: 'ring-ripple', x, y: RING_Y, scale: RIPPLE_FROM / R, opacity: 0.7 });
          continue;
        }
        const u = since / RIPPLE_SECONDS;
        pieces.push({ kind: 'ring-ripple', x, y: RING_Y, scale: (RIPPLE_FROM + (RIPPLE_TO - RIPPLE_FROM) * ease(u)) / R, opacity: 0.9 * (1 - u) });
      }
    }

    // Bibi puffs soft sparks once she tires, from her 6th return until any point is scored.
    const tired = playing && s.mode === 'solo' && bibiTired(s.bibi), resting = playing && s.mode === 'solo' && bibiResting(s.bibi);
    if (tired && !rm) {
      const px = s.paddles[1].x;
      for (let k = 0; k < TIRED_SPARKS; k++) {
        const a = (k * Math.PI * 2) / TIRED_SPARKS + clock * 1.6;
        pieces.push({ kind: 'spark', x: px + Math.cos(a) * TIRED_RX, y: PADDLE_Y[1] + Math.sin(a) * TIRED_RY, alt: TIRED_ALT, scale: 0.9, opacity: 0.55 + 0.45 * Math.sin(clock * 5 + k * 1.7) });
      }
    }

    // The winning point bursts water-star confetti over the court, which falls and fades by 1.60 s.
    const party = celebrationTime(s);
    if (party !== null && !rm) {
      for (let k = 0; k < CONFETTI; k++) {
        const a = hash(k) * Math.PI * 2, speed = 60 + 90 * hash(k + 100), t = party;
        const spread = speed * (1 - Math.exp(-2.2 * t)) / 2.2;
        const x = 180 + (hash(k + 200) - 0.5) * 200 + Math.cos(a) * spread, y = 300 + (hash(k + 300) - 0.5) * 260 + Math.sin(a) * spread;
        const alt = Math.max(2, 70 + 60 * t - 55 * t * t);
        pieces.push({ kind: 'confetti', x, y, alt, turn: a + t * (3 + 4 * hash(k + 400)), scale: 0.8 + 0.4 * hash(k + 500), opacity: clamp01((CELEBRATE_SECONDS - t) / 0.35) * clamp01(t / 0.05) });
      }
    }

    // Reversing gusts blow streaks across the beach the same way as the engine's wind, as strong as it is.
    const gust = gustAt(s);
    if (playing && court.gust && !rm) {
      for (let k = 0; k < STREAKS; k++) {
        const y = -40 + (k + 0.5) * ((H + 80) / STREAKS) + (hash(k + 600) - 0.5) * 30;
        const x = wrap(STREAK_X0 + hash(k + 700) * (STREAK_X1 - STREAK_X0) + gustDrift(s, k), STREAK_X0, STREAK_X1);
        const edge = Math.min(1, (x - STREAK_X0) / 40, (STREAK_X1 - x) / 40);
        pieces.push({ kind: 'wind-streak', x, y, alt: 40, scale: 0.7 + 0.6 * hash(k + 800), opacity: 0.8 * Math.abs(gust) * clamp01(edge) });
      }
    }

    const seat = (i: 0 | 1, celebrate: SeatCelebration): EffectsSeat => {
      const hit = this.hits[i], since = hit ? clock - hit.at : Infinity;
      return {
        swing: hit && since < SWING_SECONDS ? { t: since, dir: hit.dir } : null,
        rebound: hit && !rm && since < REBOUND_SECONDS ? { t: since, flick: hit.flick, dir: hit.dir } : null,
        celebrate,
        dim: i === 1 && resting,
        outline: i === 1 && rm && tired,
      };
    };
    const cheer = celebrationSeats(s);
    const balls: EffectsBall[] = [];
    for (let i = 0; i < s.balls.length; i++) {
      const t = this.track(i), b = s.balls[i];
      const shown = !rm && live(b) && (t.flick || (court.spin > 0 && Math.abs(b.spin) >= SPIN_TRAIL));
      balls.push({ trail: shown ? t.samples.slice(1).map(p => ({ x: p.x, y: p.y })) : null, spin: rm || !live(b) ? undefined : t.roll });
    }
    return {
      pieces,
      balls,
      seats: [seat(0, cheer?.[0] ?? null), seat(1, cheer?.[1] ?? null)],
      celebrating: party !== null,
      ring,
      gust: rm ? 0 : gust,
    };
  }
}

/**
 * How far streak `k` has drifted with the wind so far, from the engine's play clock: the integral of the
 * gust, so a streak moves the way the wind pushes and turns back as it reverses.
 */
function gustDrift(s: BeachPlayState, k: number): number {
  const t = s.tick * TICK;
  return ((STREAK_SPEED * (1 - Math.cos(t * GUST_RATE))) / GUST_RATE) * (0.8 + 0.4 * hash(k + 900));
}
