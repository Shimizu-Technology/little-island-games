import React, { Suspense } from 'react';
import type { ArcadePlay } from '../../../plays';
import type { ArcadeLevel, LevelId } from '../../../types';
import { patrolLevel } from '../patrol/levels';
import { groveLevel } from '../patrol/numberGrove';
import { allPalmLevel, allPalmLevels } from './allLevels';
import { endlessBest } from './best';
import { palmHeaderMode } from './header';
import { resetPalmTally } from './meter';
import { palmWorldNote } from './notes';
import { GROVE_GOAL, GROVE_HELPER, SCREEN_HELPER } from './numberGrove';
import { sceneryCycle } from './scenery';
import { GROVE_SPEECH, GROVE_TEACHING, PATROL_FREE_PLAY_HELPER, PATROL_GOAL, PATROL_HELPER, PATROL_SPEECH, PATROL_TEACHING } from './words';

/**
 * The 3D board and its Pause-sheet meter load the first time a round shows them, never with the arcade:
 * the grove, three and the GL surface are not even loaded until then.
 */
export const PatrolBoard3D = React.lazy(() => import('./Board').then(m => ({ default: m.PatrolBoard })));
export const PalmPauseMeter3D = React.lazy(() => import('./PauseMeter').then(m => ({ default: m.PalmPauseMeter })));
/** The 3D Number Grove's board, loaded the same way the first time a Number Grove round shows it. */
export const NumberGroveBoard3D = React.lazy(() => import('./GroveBoard').then(m => ({ default: m.NumberGroveBoard })));
/** The 3D "Show me" lesson (play/ShowMe.tsx), loaded the same way the first time the teaching sheet draws it. */
export const PalmLesson3D = React.lazy(() => import('./ShowMe').then(m => ({ default: m.PalmLesson })));

/** What the arcade's own table (plays.tsx) gives Palm Patrol: its finish title, backdrop and learning credit. */
export type PalmOwn = Pick<ArcadePlay, 'clearedTitle' | 'Scene' | 'learningSkill'>;

/**
 * Palm Patrol's arcade entry: every world, Number Grove and Endless play the 3D grove. Each arcade level has its
 * own card (no printed time limit), goal, world note, board and scenery, Pause-sheet frame meter, slim header,
 * spoken intro, "Show me" lesson and words, and pictures (the child's Islander with Coco's launcher). Number Grove
 * plays the 3D Number Grove board with its own card, goal and Helper line. Endless has its own Free Play line.
 * Importing this module starts nothing: no sound, no asset and no 3D engine until a round mounts its board.
 */
export function palmPlay(own: PalmOwn): ArcadePlay {
  return {
    ...own,
    levels: allPalmLevels,
    level: (id: LevelId) => allPalmLevel(id)!,
    goal: level => (isGrove(level) ? GROVE_GOAL : PATROL_GOAL),
    // The 3D intros have their own keys: Number Grove's while the screen is learning, the arcade's otherwise.
    speech: learning => (learning ? GROVE_SPEECH : PATROL_SPEECH),
    // A level's words match its lesson: the arcade's slide and hold, or Number Grove's direct tap. With no level
    // (the sheet fading out after the child goes back to the map), `learning` picks.
    teachingDetail: (learning, _together, level) => ((level ? isGrove(level) : learning) ? GROVE_TEACHING : PATROL_TEACHING),
    // "Show me" plays the real 3D game (play/lesson.ts): Number Grove's lesson for a Number Grove level, the arcade's
    // for every other level and Endless, and with no level, the one `learning` picks.
    Teach: p => <Suspense fallback={null}><PalmLesson3D learning={p.level ? isGrove(p.level) : p.learning} outfit={p.outfit} active={p.active}/></Suspense>,
    // The pictures show the Islander with Coco's launcher in every world and Endless.
    heroWithIslander: () => true,
    headerMode: (level, view) => palmHeaderMode(level, view),
    // Each later world shows its own note on the level map; Coconut Cove and Number Grove keep the registry's.
    worldNote: world => palmWorldNote(world),
    PauseExtra: ({ level }) => <Suspense fallback={null}><PalmPauseMeter3D level={level}/></Suspense>,
    // The level map resets the frame meter's tally.
    onMap: resetPalmTally,
    // Helper's line on the card and the Pause sheet follows the level: Number Grove's glow, the slower beetles and
    // dives, longer dive warnings and five hearts in an arcade level, and its Free Play line in Endless.
    helperDetail: (_learning: boolean, level?: ArcadeLevel | 'endless') => palmHelper(level),
    // Free Play shows Endless's own Helper line.
    helperDetailInFreePlay: true,
    Board: p => {
      if (p.level !== 'endless' && p.level.world === 'learn') return <Suspense fallback={null}><NumberGroveBoard3D level={groveLevel(p.level.id)!} seed={p.seed} helper={p.helper} active={p.active} outfit={p.outfit} atmosphere={p.atmosphere}
        onResult={p.onResult} onEnd={p.onEnd} onTone={p.onTone} overlayTop={p.overlayTop} width={p.width} height={p.height}/></Suspense>;
      const level = p.level === 'endless' ? p.level : patrolLevel(p.level.id)!;
      return <Suspense fallback={null}><PatrolBoard3D level={level} seed={p.seed} helper={p.helper} active={p.active} outfit={p.outfit} atmosphere={p.atmosphere}
        onResult={p.onResult} onEnd={p.onEnd} onTone={p.onTone} overlayTop={p.overlayTop} width={p.width} height={p.height}
        best={level === 'endless' ? endlessBest(p.scores, p.family.names[0] ?? '') : null} scenery={sceneryCycle(level)}/></Suspense>;
    },
  };
}

const isGrove = (level: ArcadeLevel | 'endless') => level !== 'endless' && level.world === 'learn';

/**
 * Helper's line for a level: Number Grove's, the arcade's, or its Free Play line in Endless. With no level (the
 * screen has none to ask about), the shared screen's own line, as the screen would show it.
 */
export function palmHelper(level?: ArcadeLevel | 'endless') {
  if (!level) return SCREEN_HELPER;
  if (level === 'endless') return PATROL_FREE_PLAY_HELPER;
  return level.world === 'learn' ? GROVE_HELPER : PATROL_HELPER;
}
