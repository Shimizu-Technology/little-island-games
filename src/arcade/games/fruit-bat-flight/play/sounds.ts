/**
 * What the new flight plays for each thing the engine hears (p2.08, issue #192): its own sounds from
 * scripts/art/flight-sounds.mjs, loaded only while a world plays the 3D flight (src/arcade/audio.ts).
 * Every cue follows the sound setting there. Vibration follows the spec (Controls and access): a lift,
 * a golden fruit, a right ring and a tree bump only. Soft edges, small fruit, wind and wrong rings
 * never vibrate.
 */
import type { FlightCue } from '../flight/engine';

/** Cues the engine doesn't make yet: Tavi's cheer (#193) and Number Canopy's rings (#194) wire their triggers. */
export type FlightLaterCue = 'cheer' | 'ring-right' | 'ring-wrong';
export type FlightTone = { tone: string; haptic: boolean };

/** A fruit trail climbs one step of the scale for each small fruit taken in its line (3 to 5). */
export const TRAIL_STEPS = 5;
const TRAIL: readonly FlightTone[] = Array.from({ length: TRAIL_STEPS }, (_, i) => ({ tone: `flight3d-trail-${i + 1}`, haptic: false }));

const TONES: Partial<Record<FlightCue | FlightLaterCue, FlightTone>> = {
  lift: { tone: 'flight3d-lift', haptic: true },
  golden: { tone: 'flight3d-golden', haptic: true },
  cloud: { tone: 'flight3d-cloud', haptic: false },
  leaves: { tone: 'flight3d-leaves', haptic: false },
  // A tree touched under protection brushes through its leaves: no heart, no buzz.
  brush: { tone: 'flight3d-leaves', haptic: false },
  gust: { tone: 'flight3d-gust', haptic: false },
  bump: { tone: 'flight3d-bump', haptic: true },
  land: { tone: 'flight3d-land', haptic: false },
  // A cleared level keeps today's clear chime.
  clear: { tone: 'flight-clear', haptic: false },
  cheer: { tone: 'flight3d-cheer', haptic: false },
  'ring-right': { tone: 'flight3d-ring-right', haptic: true },
  'ring-wrong': { tone: 'flight3d-ring-wrong', haptic: false },
};

/**
 * The tone for a cue, or null for one that is silent. `inLine` is a trail fruit's place in its line,
 * from 1. A whole line (`line`) adds no sound of its own: its last fruit's note has just played. A pass,
 * "Tap to fly", Game Over and Finish play nothing (Finish's sound is the screen's).
 */
export function flightTone(cue: FlightCue | FlightLaterCue, inLine = 1): FlightTone | null {
  if (cue === 'trail') return TRAIL[Math.max(0, Math.min(TRAIL_STEPS - 1, Math.floor(Number.isFinite(inLine) ? inLine : 1) - 1))];
  return TONES[cue] ?? null;
}
/** Every tone the flight can play, once each. */
export const flightTones = (): FlightTone[] => [...new Map([...Object.values(TONES), ...TRAIL].map(t => [t!.tone, t!])).values()];
