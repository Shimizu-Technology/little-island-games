/**
 * Learning rows: Number Lagoon's walkways and number stones (spec: Number Lagoon). No counting
 * level is played by the 3D crossing yet. The scene already knows when a level counts, so later
 * pieces (drift, the idle bird, Kiko) can stay away from it, and this module will add the stones.
 */
import type { CrossingView } from '../crossing/engine';

/** True on a counting level: no drift, no idle cue, no traffic. */
export const countingLevel = (view: Pick<CrossingView, 'counting'>) => view.counting;
