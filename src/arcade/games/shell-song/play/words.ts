/**
 * Shell Song 3D's gated World 1 and Free Play card and Pause copy (SS1.16, issue #615; spec *Everything around the
 * game*, "Goal lines, Helper text, world details, finish title"). Pure data with zero imports.
 *
 * Every line here goes through the word check. The star goals themselves live in the 3D level table (song/levels3d.ts):
 * "Repeat N growing songs", "Finish with 1 slip or fewer" and "Finish with no slips".
 */

/** Helper on a World 1–6 level card and in its Pause sheet. */
export const SONG3D_HELPER_WORLDS = 'Shorter, slower songs and a longer look at the right shell. Same stars.';
/** Helper on the Free Play card and in its Pause sheet (`helperDetailInFreePlay`). */
export const SONG3D_HELPER_FREE_PLAY = 'Five hearts, shorter, slower songs and a longer look at the right shell. No level stars in Free Play.';
/** Helper on a Sound a Word level card and in its Pause sheet. */
export const SONG3D_HELPER_WORD = 'The next shell glows. Same stars.';
/** The shared screen's own default Helper line (ArcadeScreen.tsx), kept for 2D worlds. */
export const SONG2D_HELPER_DEFAULT = 'Slower play. Five hearts. Same stars.';
/** The shared screen's own Free Play Helper line (ArcadeScreen.tsx), kept when Free Play plays 2D. */
export const SONG2D_HELPER_FREE_PLAY = 'Slower play. No level stars in free play.';
/** Start-card goal subtitle for 3D World 1–6 levels and Free Play. */
export const SONG3D_GOAL_SHORE = 'Watch the shells. Echo their song.';
/** Start-card goal subtitle for 3D Sound a Word levels. */
export const SONG3D_GOAL_WORD = 'Hear the sounds. Find their picture.';
/** Result-card win title (unchanged from 2D). */
export const SONG3D_CLEARED_TITLE = 'A song worth sharing';
/** The Pause sheet's place line for Free Play. */
export const SONG3D_FREE_PLAY = 'Free Play';

export const SONG3D_SPEECH = 'arcade-song-intro-3d';
export const SONG3D_START_SPEECH = 'arcade-song-start-3d';
export const SONG3D_WORD_SPEECH = 'arcade-song-word-3d';
export const SONG3D_WORD_START_SPEECH = 'arcade-song-word-start-3d';
export const SONG3D_TEACHING = 'On the beach, Mina sings first. Watch the dots, then tap the shells in order. Miss one? Listen again. Follow the light for help.';
export const SONG3D_WORD_TEACHING = 'Listen to the sounds. Tap them in order, then put them together and pick the picture. Take your time.';
