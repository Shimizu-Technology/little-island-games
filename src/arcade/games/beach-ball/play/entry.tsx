import React, { Suspense } from 'react';
import type { ArcadeBoardProps } from '../../../plays';
import type { ArcadeTeachProps } from '../../../PlayTeaching';
import type { ArcadeLevel, WorldId } from '../../../types';
import { freePlayBest } from './best';
import { BEACH_3D, playsBeach3D } from './choose';

export { resetBeachTally } from './meter';

/**
 * The 3D board, its Pause-sheet meter and its "Show me" lesson load the first time a 3D round or its teaching sheet
 * shows them, never with the arcade: with the switch empty, as it ships, the beach, three and the GL surface are not
 * even loaded.
 */
export const BeachBoard3DLazy = React.lazy(() => import('./Board').then(m => ({ default: m.BeachBoard3D })));
export const BeachPauseMeterLazy = React.lazy(() => import('./PauseMeter').then(m => ({ default: m.BeachPauseMeter })));
/** The 3D "Show me" lesson (play/ShowMe.tsx), loaded the same way the first time the teaching sheet draws it. */
export const BeachLessonLazy = React.lazy(() => import('./ShowMe').then(m => ({ default: m.BeachLesson })));

type Switch = ReadonlySet<WorldId | 'endless'>;

/**
 * Beach Ball's 3D board for a round the switch plays in 3D, or null for every other round, which keeps
 * today's 2D board exactly as it is. Solo Free Play passes the chosen name's saved best from the family
 * free-play board, so Seat 0's Islander cheers on passing it.
 */
export function beach3DBoard(p: ArcadeBoardProps, on: Switch = BEACH_3D): React.ReactElement | null {
  if (!playsBeach3D(p.level, on)) return null;
  const { mode, strength, names, partner } = p.family;
  const best = p.level === 'endless' && mode === 'solo' ? freePlayBest(p.scores, names[0] ?? '') : null;
  return <Suspense fallback={null}>
    <BeachBoard3DLazy level={p.level} seed={p.seed} helper={p.helper} active={p.active} outfit={p.outfit} atmosphere={p.atmosphere}
      mode={mode} strength={strength} names={names} partner={mode === 'together' ? partner?.look : undefined}
      onResult={p.onResult} onEnd={p.onEnd} onTone={p.onTone} onPause={p.onPause} overlayTop={p.overlayTop}
      width={p.width} height={p.height} best={best}/>
  </Suspense>;
}

/**
 * Beach Ball's real-engine "Show me" lesson for a level the switch plays in 3D, or null for every other level and
 * for no level at all, which keep today's 2D lesson exactly as it is. The lesson is solo or two-player as the
 * sheet is, and the child's Islander holds their chosen paddle design.
 */
export function beach3DLesson(p: ArcadeTeachProps, on: Switch = BEACH_3D): React.ReactElement | null {
  if (!p.level || !playsBeach3D(p.level, on)) return null;
  return <Suspense fallback={null}><BeachLessonLazy together={p.together} outfit={p.outfit} active={p.active}/></Suspense>;
}

/** The Pause sheet's frame meter for a 3D round. Every other round shows nothing here, as today. */
export function BeachPauseExtra({ level, on = BEACH_3D }: { level: ArcadeLevel | 'endless'; on?: Switch }) {
  return playsBeach3D(level, on) ? <Suspense fallback={null}><BeachPauseMeterLazy level={level} on={on}/></Suspense> : null;
}
