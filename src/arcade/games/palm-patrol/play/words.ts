/**
 * The 3D grove's own cards and copy (spec: "Everything around the game"). Today's 2D levels keep their
 * cards, goals and dare copy; only a level the off switch plays in 3D reads these.
 */
import type { ArcadeResult } from '../../../types';
import type { PatrolResult } from '../patrol/engine';

/** The goal line on the level card and at the start of a 3D round. */
export const PATROL_GOAL = 'Slide your Islander. Hold to toss nets at the beetles!';
/**
 * The words under "Show me" for a level that plays the 3D grove. They tell the child to move their own
 * Islander, never Coco, which is the launcher the Islander uses (spec decision Q1), and to hold to toss,
 * as the goal line above them says (spec decision Q3). These are the interim words until PP1.15 replaces
 * them with the final lesson's teaching text.
 */
export const PATROL_TEACHING = 'Slide anywhere to move your Islander. Hold to toss.';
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
/** What a screen reader hears on the grove itself. */
export const surfaceLabel = (endless: boolean) =>
  `Palm grove${endless ? ', Endless' : ''}. Slide anywhere to move your Islander. Hold to keep tossing nets.`;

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
