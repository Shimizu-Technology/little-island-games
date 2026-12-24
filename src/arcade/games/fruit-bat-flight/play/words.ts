/**
 * Cards and words for the flight (spec: "Everything around the game", Goals, Endless). Level names and star goals
 * come from the level itself (flight/levels.ts, "golden fruit" on the card); this file holds the lines around them.
 * The Show me lesson, its words and the recorded intros are in play/lessonWords.ts, and the pictures in
 * play/pictures.tsx.
 */
import type { ArcadeLevel, ArcadeResult } from '../../../types';
import type { FlightResult } from '../flight/engine';
import type { FlightLevel } from '../flight/levels';
import { CANOPY_HELPER } from './canopyWords';

type Level = Pick<ArcadeLevel, 'id' | 'world'> | 'endless';

/** The card's goal line: a tap lifts, nobody flaps. */
export const flightGoal = (level: FlightLevel | 'endless') =>
  level === 'endless' ? 'Tap to lift. How far can you fly?' : 'Tap to lift. Fly through the openings.';

/** What Helper does, on the card and the Pause sheet: wider openings and a gentler fall; Endless has hearts too. */
export const FLIGHT_HELPER = 'Wider openings, a gentler fall and a slower flight. Five hearts. Same stars.';
export const FLIGHT_ENDLESS_HELPER = 'Wider openings, a gentler fall and a slower flight. Five hearts. No level stars.';
/** The finish title: no wings. */
export const FLIGHT_CLEARED_TITLE = 'What a glide!';

/** The finish card's title, the same for every level (ArcadePlay.clearedTitle). */
export const flightClearedTitle = (_level: Level) => FLIGHT_CLEARED_TITLE;
/**
 * What Helper does, on the card and the Pause sheet (ArcadePlay.helperDetail). Fruit Bat gives its own Free Play
 * line too (ArcadePlay.helperDetailInFreePlay). With no level, Number Canopy's line when learning, else the flight's.
 */
export function flightHelperDetail(learning: boolean, level?: Level) {
  if (level === 'endless') return FLIGHT_ENDLESS_HELPER;
  const canopy = level ? level.world === 'learn' : learning;
  return canopy ? CANOPY_HELPER : FLIGHT_HELPER;
}

/**
 * The dares' words: only golden fruit counts. Title and detail are no part of a
 * dare's meaning (dares.ts hashes the rest), so a saved mark never depends on them.
 */
export const FLIGHT_DARE_WORDS: Readonly<Record<'w1-6' | 'w4-4', readonly [title: string, detail: string]>> = {
  'w1-6': ['Collect 15 golden fruit', 'Fly through the golden fruit. Bumps are fine.'],
  'w4-4': ['Collect 28 golden fruit', 'Fly through the golden fruit in the gusts. Bumps are fine.'],
};

/**
 * The result the app saves: the engine's own stars, score, facts and result line ("palms passed",
 * "golden fruit", "hits"). `helped` travels beside it; why the flight ended stays here.
 */
export function flightTerminal(r: FlightResult): ArcadeResult {
  return { cleared: r.cleared, outcome: r.outcome, stars: r.stars, score: r.score, detail: r.detail, ...(r.facts ? { facts: r.facts } : {}) };
}

/**
 * What a screen reader hears over the forest, and the touch surface's label. Constant for the round, so it never
 * re-renders the surface. `ride`: the mode shows the Islander riding Tavi (play/rideLook.ts, #463).
 */
export const surfaceLabel = (endless: boolean, ride = false) =>
  ride
    ? endless ? 'Fruit Bat Flight, Endless. Double-tap to lift Tavi.' : 'Fruit Bat Flight. Double-tap to lift Tavi through the openings.'
    : endless ? 'Fruit Bat Flight, Endless. Double-tap to lift the glider.' : 'Fruit Bat Flight. Double-tap to lift the glider through the openings.';
