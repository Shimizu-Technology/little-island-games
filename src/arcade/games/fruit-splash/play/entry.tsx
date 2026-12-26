/**
 * Fruit Splash's arcade entry (splash p1.08, the tracer). plays.tsx delegates to it, so later Phase 1 tickets change
 * only this file and the game's own folder. The game stays switched off (`arcadeOffIds` in types.ts): the entry sits
 * in the play table while off, as a switched-off game's may, and nothing lists or routes to it until the switch
 * turns it on, which tests and a local dev setup may do.
 *
 * splash p1.13: a phone holds the screen sideways, either way round, while the game's screen is open (`lockSideways`,
 * phones only), and every round draws edge to edge. Sideways the shared header is hidden and the board draws its own
 * Pause, score and Finish beside the band; upright (an iPad, a narrow window) the header shows only Back and Pause.
 * The line between the two is the view's own (`splashLayout`), so the header and the board always agree. Nothing here
 * runs at load: the board loads lazily, and the orientation module only when a phone is about to be locked.
 *
 * splash p1.14: rounds draw the 3D lagoon, and Little Island Dev's Pause sheet shows the game's own frame meter, counted
 * across a visit to the level map (meter.ts), loaded the first time a Pause sheet shows it.
 *
 * splash p1.15: the 3D lagoon draws Home's sky and weather itself, so the entry turns the shared 2D weather layer off
 * (`ownWeather`), never by the game's name, and gives the board Home's atmosphere and the arcade's cue player.
 *
 * splash p1.16: the child's Islander carries the basket chosen in the Baskets closet, so every picture of the game is the
 * Islander with the basket (`heroWithIslander`), and the round is handed the chosen basket (the saved outfit id).
 *
 * splash p1.18: "Show me" plays a real round on the 3D lagoon (play/lesson.ts, a served seed played by scripted swipes):
 * World 1's lesson, or Free Play's, which also leaves a puffer fish alone. The words are final (words.ts).
 *
 * splash p2.01: from World 2 on, "Show me" plays World 2's lesson, which leaves a puffer fish alone, with Free Play's words
 * that say so. World 2's levels stay off the map until Phase 2 opens (levels.ts `PHASE_TWO_OPEN`).
 */
import React, { Suspense } from 'react';
import { lockSideways } from '../../../hold';
import type { ArcadeBoardProps, ArcadePlay } from '../../../plays';
import { servedSeed, splashLevel, splashLevels } from '../splash/levels';
import { SPLASH_WORLD } from './stage';
import { LazySplashBoard } from './lazy';
import { LazySplashLesson } from './lessonEntry';
import { resetSplashTally } from './meter';
import { splashLayout, type Insets } from './view';
import { SPLASH_CLEARED, SPLASH_FREE_TEACHING, SPLASH_HELPER, SPLASH_SPEECH, SPLASH_TEACHING, splashGoal } from './words';

/** The Pause sheet's frame meter loads the first time a Pause sheet shows it, as the board does. */
export const SplashPauseMeter = React.lazy(() => import('./PauseMeter').then(m => ({ default: m.SplashPauseMeter })));

/**
 * An edge-to-edge round gets the screen's whole safe-area insets (ArcadeScreen passes them as `overlayInsets`), the top
 * one included, though the shared type names only the sides and the bottom. The view needs the top too: sideways, with
 * no header, it is the top clearance's start.
 */
export const insetsOf = (i: ArcadeBoardProps['overlayInsets']): Insets | undefined => i && {
  top: 'top' in i && typeof i.top === 'number' ? i.top : 0, bottom: i.bottom, left: i.left, right: i.right,
};

/** A round drawn by the 3D lagoon draws Home's sky and weather itself (splash p1.15), so the shared 2D layer is off over it. */
export const splashOwnWeather = () => SPLASH_WORLD === 'lagoon';

export function splashPlay(): ArcadePlay {
  return {
    levels: splashLevels,
    level: splashLevel,
    speech: () => SPLASH_SPEECH,
    clearedTitle: SPLASH_CLEARED,
    teachingDetail: (_learning, _together, level) => (level === 'endless' || (level && level.world !== 'w1') ? SPLASH_FREE_TEACHING : SPLASH_TEACHING),
    // "Show me" plays a real round on the 3D lagoon: World 1's lesson, or World 2's or Free Play's with a puffer fish left alone.
    Teach: p => <LazySplashLesson level={p.level} outfit={p.outfit} active={p.active}/>,
    goal: level => splashGoal(level),
    helperDetail: SPLASH_HELPER,
    // Phase 1 has no learning world.
    learningSkill: () => null,
    // The map, the start card and the Pause sheet picture the Islander with the chosen basket; the result, the basket
    // and Flip by themselves beside the Islander already on the card (play/pictures.tsx).
    heroWithIslander: () => true,
    edgeToEdge: () => true,
    headerMode: (_level, view) => splashLayout(view.width, view.height) === 'side' ? 'hidden' : 'controls',
    lockSideways,
    // Little Island Dev's frame meter, counted across a visit to the level map (meter.ts).
    PauseExtra: () => <Suspense fallback={null}><SplashPauseMeter/></Suspense>,
    onMap: resetSplashTally,
    // Home's sky and weather are drawn in 3D by the lagoon, through this entry, never by the game's name.
    ownWeather: splashOwnWeather,
    // A level's round plays one of the seeds it serves; Free Play takes any.
    Board: p => <LazySplashBoard level={p.level === 'endless' ? p.level : splashLevel(p.level.id)} seed={p.level === 'endless' ? p.seed : servedSeed(splashLevel(p.level.id), p.seed)} helper={p.helper} active={p.active}
      onResult={p.onResult} onEnd={p.onEnd} onPause={p.onPause} overlayTop={p.overlayTop} overlayInsets={insetsOf(p.overlayInsets)} width={p.width} height={p.height}
      atmosphere={p.atmosphere} onTone={p.onTone} outfit={p.outfit}/>,
  };
}
