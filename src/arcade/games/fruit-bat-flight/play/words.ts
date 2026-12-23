/**
 * Cards and words for the new flight (spec: "Everything around the game", Goals, Endless). Level
 * names and star goals come from the level itself (flight/levels.ts, "golden fruit" on the card);
 * this file holds the lines around them. Each follows its world's switch (choose.ts): for a world
 * still on the old flight, the functions taking a level give today's words, and the play entry asks for
 * the rest only on a switched-on world, so nothing a child sees changes.
 *
 * Not here yet: the Show me lesson, its detail text and the recorded intros (p2.12, issue #196), and
 * the pictures (p2.09, issue #193). Until those land, every world keeps today's.
 */
import type { ArcadeLevel, ArcadeResult } from '../../../types';
import type { FlightResult } from '../flight/engine';
import type { FlightLevel } from '../flight/levels';
import { CANOPY_HELPER } from './canopyWords';
import { playsFlight3D } from './choose';

type Level = Pick<ArcadeLevel, 'id' | 'world'> | 'endless';

/** The card's goal line: a tap lifts, nobody flaps. */
export const flightGoal = (level: FlightLevel | 'endless') =>
  level === 'endless' ? 'Tap to lift. How far can you fly?' : 'Tap to lift. Fly through the openings.';

/** What Helper does, on the card and the Pause sheet: wider openings and a gentler fall; Endless has hearts too. */
export const FLIGHT_HELPER = 'Wider openings, a gentler fall and a slower flight. Five hearts. Same stars.';
export const FLIGHT_ENDLESS_HELPER = 'Wider openings, a gentler fall and a slower flight. Five hearts. No level stars.';
/** The finish title: no wings. */
export const FLIGHT_CLEARED_TITLE = 'What a glide!';

/** Today's words, kept word for word wherever the old flight plays. */
export const TODAY_HELPER = 'Slower play. Five hearts. Same stars.';
/** Today's Free Play Helper line, moved word for word from the shared screen. */
export const TODAY_ENDLESS_HELPER = 'Slower flight. One heart in free play. No level stars.';
export const TODAY_CLEARED_TITLE = 'Golden wings!';

/** The finish card's title for a level (ArcadePlay.clearedTitle). */
export const flightClearedTitle = (level: Level) => (playsFlight3D(level) ? FLIGHT_CLEARED_TITLE : TODAY_CLEARED_TITLE);
/**
 * What Helper does, on the card and the Pause sheet (ArcadePlay.helperDetail). Where the old flight plays it is
 * today's line, the same with or without a level. Fruit Bat gives its own Free Play line too
 * (ArcadePlay.helperDetailInFreePlay): today's while Endless is off, the new Endless words once it is on.
 */
export function flightHelperDetail(_learning: boolean, level?: Level) {
  if (level === 'endless') return playsFlight3D(level) ? FLIGHT_ENDLESS_HELPER : TODAY_ENDLESS_HELPER;
  if (!level || !playsFlight3D(level)) return TODAY_HELPER;
  return level.world === 'learn' ? CANOPY_HELPER : FLIGHT_HELPER;
}

/**
 * The dares' words for the new flight: only golden fruit counts. Title and detail are no part of a
 * dare's meaning (dares.ts hashes the rest), so a saved mark never depends on them.
 */
export const FLIGHT_DARE_WORDS: Readonly<Record<'w1-6' | 'w4-4', readonly [title: string, detail: string]>> = {
  'w1-6': ['Collect 15 golden fruit', 'Fly through the golden fruit. Bumps are fine.'],
  'w4-4': ['Collect 28 golden fruit', 'Fly through the golden fruit in the gusts. Bumps are fine.'],
};

/**
 * A place for the new recorded intros (p2.12). Null until that ticket writes and records them: every
 * world, switched on or not, keeps today's intro key word for word until then.
 */
export const FLIGHT_INTRO_KEYS: { readonly flying: string | null; readonly math: string | null } = { flying: null, math: null };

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
