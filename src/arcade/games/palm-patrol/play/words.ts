/**
 * The 3D grove's own cards and copy (spec: "Everything around the game"): every world, Number Grove and Endless
 * read these, since PP1.17 retired the 2D game.
 */
import type { ArcadeResult } from '../../../types';
import type { PatrolResult } from '../patrol/engine';

/** The goal line on the level card and at the start of a 3D round. */
export const PATROL_GOAL = 'Slide your Islander. Hold to toss nets at the beetles!';
/**
 * The words under "Show me" for an arcade level or Endless that plays the 3D grove, matching the lesson above
 * them (play/lesson.ts): the thumb slides on the sand below the Islander, with room there for it, and holds to
 * keep tossing. They tell the child to move their own Islander, never Coco, which is the launcher the Islander
 * uses (spec decision Q1), and to hold to toss, as the goal line says (spec decision Q3). Then they tell what the
 * leaf shields do and that a netted beetle is only wrapped gently.
 */
export const PATROL_TEACHING =
  'Put your thumb on the sand below your Islander and slide. Hold to keep tossing coconut nets, and lift to stop. ' +
  'Leaf shields bounce diving beetles back up. Every beetle you net is wrapped gently and floats away.';
/**
 * The words under "Show me" for a Number Grove level that plays in 3D, matching its lesson: a tap right on the
 * beetle wearing the answer, or a slide below it and a tap, as the goal line says.
 */
export const GROVE_TEACHING =
  'Tap the beetle wearing the answer, and your Islander glides under it and tosses a coconut net. ' +
  'You can also slide below a beetle and tap. A wrong number bounces the net back gently. No timer and no lost hearts.';
/**
 * The spoken intro for the 3D arcade, a key in scripts/arcade-speech.json. It has its own key, apart from the
 * retired 2D game's intro, whose words and clips stay as they were; both voices are recorded (src/content/neuralAudio.ts).
 */
export const PATROL_SPEECH = 'arcade-palm-intro-3d';
/** The spoken intro for the 3D Number Grove, kept apart from the retired 2D game's in the same way. */
export const GROVE_SPEECH = 'arcade-palm-math-3d';
/**
 * What Helper does in a 3D arcade level, on the level card and the Pause sheet (spec: "Pausing and Helper
 * mid-round"): the beetles drift and dive slower, a dive is warned for longer, and there are five hearts.
 */
export const PATROL_HELPER = 'Slower beetles and dives, longer dive warnings and five hearts. Same stars.';
/**
 * Helper's line in Endless, which the arcade calls Free Play: the same help as a 3D level, but Endless never awards
 * level stars (spec: Endless), so it makes no promise about stars.
 */
export const PATROL_FREE_PLAY_HELPER = 'Slower beetles and dives, longer dive warnings and five hearts. No level stars in free play.';
/** The first-toss tip, which fades away for good after the child's first toss. */
export const TOSS_TIP = '← Slide · hold to toss ↑';
/** What the round waits for, if anything: a tap to go on after Pause, or the 3, 2, 1 count to end. */
export type SurfaceWait = 'tap' | 'count' | null;
/**
 * What a screen reader hears on the grove itself. On a phone or iPad the reader takes every drag and hold for itself,
 * so it names the moves that work there (touchSurface.ts `SURFACE_ACTIONS`). A browser (`web`) has only the touch moves.
 */
export function surfaceLabel(endless: boolean, web = false, wait: SurfaceWait = null): string {
  const moves = wait === 'count' ? 'Get ready.' : wait === 'tap' ? (web ? 'Tap to keep playing.' : 'Double tap to keep playing.')
    : web ? 'Slide anywhere to move your Islander. Hold to keep tossing nets.'
    : 'Swipe up to slide your Islander right, or down to slide left. Double tap to toss a net.';
  return `Palm grove${endless ? ', Free Play' : ''}. ${moves}`;
}

/** "Wave 2/3" in a level, "Wave 7" in Endless. */
export const waveLine = (wave: number, waves: number | null) => (waves === null ? `Wave ${wave}` : `Wave ${wave}/${waves}`);

/**
 * The result line: beetles netted, aim and hearts lost (the time limit is gone). The result card shows it
 * under the stars.
 */
export function patrolDetail(caught: number, aim: number, heartsLost: number) {
  return `Beetles netted ${caught} · ${aim}% aim · ${heartsLost} ${heartsLost === 1 ? 'heart' : 'hearts'} lost`;
}

/** The shared screen's result from the engine's, with the 3D result line and nothing the shared card doesn't read. */
export function patrolTerminal(r: PatrolResult, caught: number, aim: number, heartsLost: number): ArcadeResult {
  return { cleared: r.cleared, outcome: r.outcome, stars: r.stars, score: r.score, detail: patrolDetail(caught, aim, heartsLost), ...(r.facts ? { facts: r.facts } : {}) };
}
