import type { CrossingLevel } from '../crossing/levels';
import type { CrossingHud } from './hud';

/** Number Lagoon's own piece of the HUD, under the row count (spec: Number Lagoon). p1.10 fills it in; no level shows one yet. */
export function LearningHud(_props: { level: CrossingLevel | 'endless'; hud: CrossingHud }) {
  return null;
}
