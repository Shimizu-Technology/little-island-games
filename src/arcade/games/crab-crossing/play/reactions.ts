/**
 * Reactions: how the Islander shows touch and hits. A finger down crouches them; after a hit they
 * blink while protected, or stay still and visible with Reduce Motion. The car, tram and splash
 * animations are p1.08's and belong in this module: the scene builds `IslanderReactions` with the
 * 3D scene, updates it every drawn frame and disposes it with the round, and its frame can move,
 * turn, squash or hide the Islander.
 */
import type { Scene } from 'three';
import type { CrossingState } from '../crossing/engine';

/** Seconds for the crouch to reach full depth, and to let go. */
export const CROUCH_IN = 0.06;
export const CROUCH_OUT = 0.05;
/** Blinks a second while protected after a hit. */
export const BLINK_HZ = 9;

/** What a reaction does to the Islander this frame, on top of where the hop puts them. */
export type IslanderReaction = {
  /** 0 standing to 1 fully crouched. */
  crouch: number;
  visible: boolean;
  /** World units added to the hopped position. */
  offset: { x: number; y: number; z: number };
  /** Radians added to the facing. */
  turn: number;
  /** Multiplies the rig's scale on each axis: a squash is y below 1. */
  scale: { x: number; y: number; z: number };
};
export const restingReaction = (): IslanderReaction => ({ crouch: 0, visible: true, offset: { x: 0, y: 0, z: 0 }, turn: 0, scale: { x: 1, y: 1, z: 1 } });

/** The crouch and the blink, written into `out`. */
export function react<T extends Pick<IslanderReaction, 'crouch' | 'visible'>>(out: T, s: CrossingState, held: boolean, dt: number, clock: number, reduced: boolean): T {
  const want = held && !s.hop && s.phase === 'play' ? 1 : 0;
  if (s.hop) out.crouch = 0;
  else if (want > out.crouch) out.crouch = Math.min(1, out.crouch + dt / CROUCH_IN);
  else out.crouch = Math.max(0, out.crouch - dt / CROUCH_OUT);
  const protectedNow = s.lives.invulnerable > 0 || s.phase === 'ending';
  out.visible = !protectedNow || reduced || Math.floor(clock * BLINK_HZ * 2) % 2 === 0;
  return out;
}

/** The Islander's reactions in the 3D scene. One per round; its frame is rewritten in place. */
export class IslanderReactions {
  readonly frame = restingReaction();
  constructor(protected readonly scene: Scene) {}
  /** One drawn frame of `s`. `dt` is 0 while paused; `clock` is the scene's clock in seconds. */
  update(s: CrossingState, held: boolean, dt: number, clock: number, reduced: boolean): IslanderReaction {
    return react(this.frame, s, held, dt, clock, reduced);
  }
  dispose() {}
}
