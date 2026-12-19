import React, { Suspense } from 'react';
import type { ArcadeBoardProps } from '../../../plays';
import type { ArcadeTeachProps } from '../../../PlayTeaching';
import type { ArcadeLevel, WorldId } from '../../../types';
import { freePlayBest } from './best';
import { BEACH_3D, playsBeach3D } from './choose';
import { courtFor } from './court';
import { showFrameMeter } from './meter';
import { beachScenery } from './scenery';

export { resetBeachTally } from './meter';

/**
 * The 3D board, its Pause-sheet meter and its "Show me" lesson load the first time a 3D round or its teaching sheet
 * shows them, never with the arcade: with the switch empty, as it ships, the beach, three and the GL surface are not
 * even loaded.
 */
export const BeachBoard3DLazy = React.lazy(() => import('./Board').then(m => ({ default: m.BeachBoard3D })));

/**
 * True only in Little Island Dev, by the frame meter's own switch. The app's config is read when a 3D round first
 * asks for it, never with the arcade, and once only.
 */
let asked: Promise<boolean> | undefined;
const testBuild = () => (asked ??= import('expo-constants').then(m => showFrameMeter(m.default.expoConfig)));
/**
 * Solo Free Play. In a release build this is the 3D board itself, and the watchable 20-point match is never loaded.
 * A test build gets the board with that match to offer (FreePlay.tsx).
 */
export const BeachFreePlayLazy = React.lazy(async () => ({
  default: (await testBuild()) ? (await import('./FreePlay')).BeachFreePlay : (await import('./Board')).BeachBoard3D,
}));
export const BeachPauseMeterLazy = React.lazy(() => import('./PauseMeter').then(m => ({ default: m.BeachPauseMeter })));
/** The Pause sheet's control for that match. A release build draws nothing here and never loads it. */
export const BeachPauseFixtureLazy = React.lazy(async (): Promise<{ default: React.ComponentType }> => ({
  default: (await testBuild()) ? (await import('./PauseFixture')).BeachPauseFixture : () => null,
}));
/** The 3D "Show me" lesson (play/ShowMe.tsx), loaded the same way the first time the teaching sheet draws it. */
export const BeachLessonLazy = React.lazy(() => import('./ShowMe').then(m => ({ default: m.BeachLesson })));

type Switch = ReadonlySet<WorldId | 'endless'>;

/**
 * Beach Ball's 3D board for a round the switch plays in 3D, or null for every other round, which keeps
 * today's 2D board exactly as it is. Solo Free Play passes the chosen name's saved best from the family
 * free-play board, so Seat 0's Islander cheers on passing it. `scenery` is the round's own beaches.
 */
export function beach3DBoard(p: ArcadeBoardProps, on: Switch = BEACH_3D): React.ReactElement | null {
  if (!playsBeach3D(p.level, on)) return null;
  const { mode, strength, names, partner } = p.family;
  const soloFree = p.level === 'endless' && mode === 'solo';
  const best = soloFree ? freePlayBest(p.scores, names[0] ?? '') : null;
  const Board = soloFree ? BeachFreePlayLazy : BeachBoard3DLazy;
  return <Suspense fallback={null}>
    <Board level={p.level} seed={p.seed} helper={p.helper} active={p.active} outfit={p.outfit} atmosphere={p.atmosphere} scenery={beachScenery(p.level, on)}
      mode={mode} strength={strength} names={names} partner={mode === 'together' ? partner?.look : undefined}
      onResult={p.onResult} onEnd={p.onEnd} onTone={p.onTone} onPause={p.onPause} overlayTop={p.overlayTop}
      width={p.width} height={p.height} best={best}/>
  </Suspense>;
}

/**
 * Beach Ball's real-engine "Show me" lesson for a level the switch plays in 3D, or null for every other level and
 * for no level at all, which keep today's 2D lesson exactly as it is. The lesson is solo or two-player as the
 * sheet is, and the child's Islander holds their chosen paddle design. Worlds 1 to 6 and Free Play show World 1's
 * lesson, and Counting Coast shows its own, by twos or by fives as that level's court counts.
 */
export function beach3DLesson(p: ArcadeTeachProps, on: Switch = BEACH_3D): React.ReactElement | null {
  if (!p.level || !playsBeach3D(p.level, on)) return null;
  const { countBy } = courtFor(p.level === 'endless' ? p.level : p.level.id, p.together ? 'together' : 'solo');
  return <Suspense fallback={null}><BeachLessonLazy together={p.together} countBy={countBy} outfit={p.outfit} active={p.active}/></Suspense>;
}

/**
 * The Pause sheet's test-build tools for a 3D round: the frame meter, and the 20-point match in solo Free Play.
 * Each shows nothing in a release build, and every other round shows nothing here, as today.
 */
export function BeachPauseExtra({ level, on = BEACH_3D }: { level: ArcadeLevel | 'endless'; on?: Switch }) {
  return playsBeach3D(level, on) ? <Suspense fallback={null}>
    <BeachPauseMeterLazy level={level} on={on}/>
    {level === 'endless' ? <BeachPauseFixtureLazy/> : null}
  </Suspense> : null;
}
