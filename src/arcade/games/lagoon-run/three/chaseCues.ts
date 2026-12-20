import { isLearning, type RunState } from '../track/engine';

/** What just changed between the runner and the crab, read from counters so a shell picked up in the same frame can't hide it. */
export type ChaseNews = 'bump' | 'crash' | 'caught' | 'away' | null;
export function chaseNews(a: RunState, b: RunState): ChaseNews {
  if (isLearning(b)) return null;
  if (b.caught > a.caught) return 'caught';
  if (b.bumps > a.bumps) return 'crash';
  if (b.stumbles > a.stumbles) return 'bump';
  return a.wobble > 0 && b.wobble <= 0 ? 'away' : null;
}

/** The crab's own sound and words wait this long after the hit, as it pulls up beside the runner. */
export const ARRIVE_SECONDS = .35;

/** Sounds for each moment, all already in the game: [sound, haptic]. */
export const CHASE_SOUND = {
  bump: [['lagoon-snap', true]],
  crash: [['lagoon-thump', true]],
  arrive: [['run-near', false]],
  // The thump of the grab with the snap of a claw.
  caught: [['lagoon-thump', true], ['lagoon-snap', false]],
} as const;

/** For the screen reader. */
export const CHASE_SAYS = { arrive: 'The crab is close!', away: 'The crab dropped back.', caught: 'The crab got you!' } as const;
