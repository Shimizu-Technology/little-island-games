/**
 * Reef Builder 3D's card and Pause words for World 1 and Free Play (RB1.13, issue #587; spec *Everything around the
 * game*, "Goal line, tagline, Helper text…", and *Controls and access*, "First-time hint"). Pure data.
 *
 * Every line here goes through the word check. The star goals themselves live in the 3D level table (levels3d.ts):
 * "Clear N lines", "Need one tide at most" and "Need no tide".
 */

/** Helper on a World 1–6 level card and in its Pause sheet. */
export const REEF3D_HELPER_WORLDS = "Five hearts, Show a fit and a kinder drop. Same stars.";
/** Helper on the Free Play card and in its Pause sheet (`helperDetailInFreePlay`). */
export const REEF3D_HELPER_FREE_PLAY = "Five hearts, Show a fit and a kinder drop. No level stars in Free Play.";
/**
 * The shared screen's own Free Play Helper line (ArcadeScreen.tsx). Free Play played in 2D keeps it word for word
 * once the entry sets `helperDetailInFreePlay`.
 */
export const REEF2D_HELPER_FREE_PLAY = "Slower play. No level stars in free play.";
/** The first-time hint: shown only until the first drop of a learner's first round, then it fades for good. */
export const REEF3D_FIRST_DROP = "Drag a coral onto the reef";
/** The Pause sheet's place line for Free Play. */
export const REEF3D_FREE_PLAY = "Free Play";
/**
 * Our own praise word (RB1.14, issue #588): shown with the points only for 2 or more lines cleared at once or a streak
 * of 3 or more, never on a single-line clear.
 */
export const REEF3D_PRAISE = "Splendid!";
/** The whole-board clear's title. */
export const REEF3D_CLEAN_REEF = "Clean Reef!";
/**
 * The spoken intros for a level that plays 3D (RB1.17, issue #591; keys in scripts/arcade-speech.json): the worlds and
 * Free Play hear the Islander building, the landing light, and hearts and tides; Make Ten hears its totals. A level
 * that plays 2D keeps today's `arcade-reef-intro` and `arcade-reef-ten`.
 */
export const REEF3D_INTRO_SPEECH = "arcade-reef-intro-3d";
export const REEF3D_TEN_SPEECH = "arcade-reef-ten-3d";
