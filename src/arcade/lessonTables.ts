/**
 * The Show me lesson cover's pure tables (hub/lesson-first-frame): which games' own lessons draw in 3D, and the colour,
 * corner and words the cover uses. Data only, with no React Native import, so tests that run without React Native can
 * load it. Nothing here is named `*_3D`: that name is the games' world switches' (Sets of modes), and
 * tests/lexicon-switch-guard.test.ts loads every src/arcade module exporting one.
 */
import type { ArcadeLevel } from './types';

/** The words the cover shows (and says once to a screen reader) while a lesson's first picture is still to come. */
export const LESSON_HINT = 'Getting ready';
/** The cover's colour for a lesson whose entry gives no `lessonBackdrop` (plays.tsx): the calm sky most lessons draw on. */
export const LESSON_SKY = '#BFE6F2';
/**
 * Each 3D lesson's own backdrop, as its lesson box draws it (games/<game>/play/ShowMe.tsx), for the cover: kept here so
 * the games' entries stay as they are. Only the colour; an entry's own `lessonBackdrop` (plays.tsx) comes first.
 */
export const LESSON_BACKDROPS: Readonly<Partial<Record<string, string>>> = {
  'beach-ball': '#F3DDA8', 'canoe-cargo': '#9FD8E8', 'crab-crossing': '#BFE6DF', 'fruit-bat-flight': '#F6C98B',
  'fruit-splash': '#BFE6F2', 'palm-patrol': '#BFE6B0', 'rail-parade': '#BFE6B0', 'reef-builder': '#BFE6F2',
  'shell-song': '#9FDCEA', 'tall-order': '#BFE6F2',
};
/** Every level's own lesson draws a GLStage. */
const always = () => true;
/**
 * Whether a game's own lesson (`Teach`, on a level `ownLesson` gives it) draws a GLStage, by level: what the screen
 * covers, and whose intro waits for the first picture. Not a world switch (those are the `*_3D` Sets), so not named as one. An entry's own `lesson3D` (plays.tsx) comes first. Each game here
 * draws its lesson in 3D on every level it is shown for (Reef and Shell Song show it only on their 3D levels, by
 * `ownLesson`); Lagoon Run's 2D rehearsal is not here. tests/arcade-lesson-3d-guard.test.tsx draws every game's
 * lesson on every level and holds this table to it.
 */
export const LESSON_3D_BY_GAME: Readonly<Partial<Record<string, (level: ArcadeLevel | 'endless' | undefined) => boolean>>> = {
  'beach-ball': always, 'canoe-cargo': always, 'crab-crossing': always, 'fruit-bat-flight': always, 'fruit-splash': always,
  'palm-patrol': always, 'rail-parade': always, 'reef-builder': always, 'shell-song': always, 'tall-order': always,
};
/** Each 3D lesson box's corner radius (games/<game>/play/ShowMe.tsx), for the cover; an entry's `lessonRadius` comes first. */
export const LESSON_RADII: Readonly<Partial<Record<string, number>>> = { 'fruit-splash': 16, 'shell-song': 16, 'tall-order': 16 };
/** The corner most lesson boxes have. */
export const LESSON_RADIUS = 20;
