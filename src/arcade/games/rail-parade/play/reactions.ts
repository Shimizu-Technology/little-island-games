/**
 * Reactions and effects: what the garden does when something happens (spec: Bumps, Pickups,
 * Sound, Haptics). For now each engine cue plays one of today's Rail Parade sounds; the bonk,
 * hop ripple, stars, nest celebration and their own sounds and haptics belong to p1.06, which owns
 * this file and builds its 3D effects into the stage through `ParadeReactions`.
 */
import type { Scene } from 'three';
import type { ParadeCue, ParadeState } from '../parade/engine';

/** One of today's tones for a cue, and whether it buzzes; null plays nothing. */
export function paradeTone(cue: ParadeCue): { tone: string; haptic: boolean } | null {
  switch (cue) {
    case 'go':
    case 'turn':
    case 'save':
      return { tone: 'rail-step', haptic: false };
    case 'mango':
      return { tone: 'rail-chirp', haptic: true };
    case 'nest':
      return { tone: 'rail-nest', haptic: true };
    case 'bump':
      return { tone: 'shell-0', haptic: true };
    default:
      return null;
  }
}

/** Seconds the nest's warm celebration plays before the result card (spec: Cozy nest, ~0.35 s). */
export const NEST_BEAT = 0.35;

/** The 3D effects over the parade, built with the stage and disposed with it. Empty until p1.06. */
export class ParadeReactions {
  constructor(readonly scene: Scene) {}
  update(_s: ParadeState, _dt: number, _reduced: boolean) {}
  dispose() {}
}
