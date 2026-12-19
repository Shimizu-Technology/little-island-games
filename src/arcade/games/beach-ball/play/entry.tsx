import React, { Suspense } from 'react';
import type { ArcadeBoardProps } from '../../../plays';
import type { ArcadeLevel, WorldId } from '../../../types';
import { freePlayBest } from './best';
import { BEACH_3D, playsBeach3D } from './choose';
import { beachScenery } from './scenery';

export { resetBeachTally } from './meter';

/**
 * The 3D board and its Pause-sheet meter load the first time a 3D round shows them, never with the
 * arcade: with the switch empty, as it ships, the beach, three and the GL surface are not even loaded.
 */
export const BeachBoard3DLazy = React.lazy(() => import('./Board').then(m => ({ default: m.BeachBoard3D })));
/** Solo Free Play's board, which in a test build can also play the watchable 20-point match (FreePlay.tsx). */
export const BeachFreePlayLazy = React.lazy(() => import('./FreePlay').then(m => ({ default: m.BeachFreePlay })));
export const BeachPauseMeterLazy = React.lazy(() => import('./PauseMeter').then(m => ({ default: m.BeachPauseMeter })));
export const BeachPauseFixtureLazy = React.lazy(() => import('./PauseFixture').then(m => ({ default: m.BeachPauseFixture })));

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
 * The Pause sheet's test-build tools for a 3D round: the frame meter, and the 20-point match in solo Free Play.
 * Each shows nothing in a release build, and every other round shows nothing here, as today.
 */
export function BeachPauseExtra({ level, on = BEACH_3D }: { level: ArcadeLevel | 'endless'; on?: Switch }) {
  return playsBeach3D(level, on) ? <Suspense fallback={null}>
    <BeachPauseMeterLazy level={level} on={on}/>
    {level === 'endless' ? <BeachPauseFixtureLazy/> : null}
  </Suspense> : null;
}
