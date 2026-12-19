/**
 * What the beach draws each frame, worked out from the engine's state alone (spec-beach-ball: "One set
 * of measurements, straight-down 3D camera, and full-bleed framing"). It is pure, so the board never
 * runs rules of its own: every paddle, ball and seat comes straight from the state.
 *
 * The living effects come from their own module (play/effects.ts): the trails and rolling spin, the paddle
 * swing, dip and tilt, the drop-in ring, splash, flares, ripples and sparks, Bibi's tiring and rest, the
 * match-end cheer, clap and confetti, the tide-pool float ring and the gust. The board passes them through
 * as `fx` and draws none of them itself.
 */
import type { Atmosphere } from '../../../../atmosphere/palette';
import type { BeachBallFrame, BeachEffectPiece, BeachSceneFrame, BeachSeatFrame } from '../three/frame';
import type { PaddleDesignId } from '../three/paddle';
import type { CelebrateKind } from '../three/stance';
import { breathView } from './breath';
import type { EffectsFrame } from './effects';
import { TOP_BAR_PT, type BeachInsets } from './framing';
import { sceneryAt, type BeachWorldId } from './scenery';
import { live, paddleWidth, type BeachPlayState } from './state';
import { HELPER_PADDLE_W } from './constants';

/**
 * The insets the court's framing uses, from what the shared screen gives the board. The arcade route
 * keeps Beach Ball inside the safe areas, so the board's edges are already safe. In "controls" mode the
 * header's bar ends `overlayTop` = 48 pt below the board's top and the framing reserves exactly that
 * 48 pt bar, so its top inset is whatever lies above the bar: none. A hidden header gives 0.
 */
export function boardInsets(overlayTop: number): Required<BeachInsets> {
  return { top: Math.max(0, overlayTop - TOP_BAR_PT), bottom: 0, left: 0, right: 0 };
}

/** A running cheer or clap at one seat, and the seconds since it started. */
export type SeatCelebration = { readonly kind: CelebrateKind; readonly t: number } | null;

export type SceneOptions = {
  readonly width: number;
  readonly height: number;
  readonly insets: BeachInsets;
  /** The scene clock in seconds. */
  readonly clock: number;
  readonly reducedMotion: boolean;
  readonly atmosphere?: Atmosphere;
  /** The round's beaches by the engine's tier (play/scenery.ts). Without them the beach stays as it is. */
  readonly scenery?: readonly BeachWorldId[];
  /** Seat 0's chosen paddle design, from the child's saved unlock. */
  readonly design: PaddleDesignId;
  /** This gives each seat's running cheer or clap, if any. The match-end celebration in `fx` takes their place while it runs. */
  readonly celebrate?: readonly [SeatCelebration, SeatCelebration];
  /** These extra effect pieces are drawn exactly where they are placed, after those in `fx`. */
  readonly effects?: readonly BeachEffectPiece[];
  /** These are the living effects for this state (play/effects.ts). Without them the beach draws the bare court. */
  readonly fx?: EffectsFrame;
};

/**
 * A ball is drawn while it is live, and while its drop-in ring shrinks onto the serve spot. Through the
 * rest of a point breath it is gone: the splash has taken its place at the goal line.
 */
export function ballShown(s: BeachPlayState, index: number): boolean {
  const b = s.balls[index];
  if (!b) return false;
  if (live(b)) return s.phase === 'play' || s.phase === 'celebrate' || s.phase === 'cleared' || s.phase === 'over';
  return breathView(s, index).ring !== null;
}

/** The beach's frame for this state. */
export function beachScene(s: BeachPlayState, o: SceneOptions): BeachSceneFrame {
  const fx = o.fx;
  const seat = (i: 0 | 1): BeachSeatFrame => {
    const base: BeachSeatFrame = {
      x: s.paddles[i].x,
      helper: paddleWidth(s, i) === HELPER_PADDLE_W,
      // The star unlocks are the child's own, so only Seat 0 plays a chosen design. Player 2 and Bibi play plain driftwood.
      design: i === 0 ? o.design : 'island',
      celebrate: (fx?.celebrating ? fx.seats[i].celebrate : null) ?? o.celebrate?.[i] ?? null,
    };
    if (!fx) return base;
    const f = fx.seats[i];
    return { ...base, swing: f.swing, rebound: f.rebound, dim: f.dim, outline: f.outline };
  };
  const balls: BeachBallFrame[] = [];
  for (let i = 0; i < s.balls.length; i++) {
    if (!ballShown(s, i)) continue;
    const b = s.balls[i], f = fx?.balls[i];
    if (!f) balls.push({ x: b.x, y: b.y });
    else balls.push({ x: b.x, y: b.y, ...(f.spin !== undefined ? { spin: f.spin } : {}), ...(f.trail ? { trail: f.trail } : {}) });
  }
  return {
    seats: [seat(0), seat(1)],
    balls,
    ring: fx?.ring ?? null,
    effects: fx ? (o.effects ? [...fx.pieces, ...o.effects] : fx.pieces) : o.effects ?? [],
    ...(fx ? { gust: fx.gust } : {}),
    width: o.width,
    height: o.height,
    insets: o.insets,
    mode: s.mode,
    clock: o.clock,
    reducedMotion: o.reducedMotion,
    atmosphere: o.atmosphere,
    // The scenery follows the tier being played, which the engine moves on only while no ball is live.
    ...(o.scenery ? { world: sceneryAt(o.scenery, s.tier) } : {}),
  };
}
