/**
 * What the new flight plays for each thing the engine hears, from today's Fruit Bat sounds. The
 * flight's own new sounds come with p2.08 (issue #192). Vibration follows today's rule: a lift, a
 * golden fruit and a tree bump only (spec: Controls and access).
 */
import type { FlightCue } from '../flight/engine';

export type FlightTone = { tone: string; haptic: boolean };
const TONES: Partial<Record<FlightCue, FlightTone>> = {
  lift: { tone: 'flight-flap', haptic: true },
  golden: { tone: 'flight-fruit', haptic: true },
  trail: { tone: 'flight-fruit', haptic: false },
  // The last fruit of a trail: the engine says `line` in place of `trail` on that tick.
  line: { tone: 'flight-fruit', haptic: false },
  bump: { tone: 'flight-bump', haptic: true },
  clear: { tone: 'flight-clear', haptic: false },
};
/**
 * The tone for a cue, or null for one that is silent until p2.08 (soft edges, gusts, landing). Game
 * over plays nothing after its last bump: the clear chime is for a cleared level only. Finish's sound is the screen's.
 */
export const flightTone = (cue: FlightCue): FlightTone | null => TONES[cue] ?? null;
