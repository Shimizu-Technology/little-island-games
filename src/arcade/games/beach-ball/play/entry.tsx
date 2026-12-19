import React, { Suspense } from 'react';
import type { ArcadeBoardProps } from '../../../plays';
import type { ArcadeLevel, WorldId } from '../../../types';
import { freePlayBest } from './best';
import { BEACH_3D, playsBeach3D } from './choose';

export { resetBeachTally } from './meter';

/**
 * The 3D board and its Pause-sheet meter load the first time a 3D round shows them, never with the
 * arcade: with the switch empty, as it ships, the beach, three and the GL surface are not even loaded.
 */
export const BeachBoard3DLazy = React.lazy(() => import('./Board').then(m => ({ default: m.BeachBoard3D })));
export const BeachPauseMeterLazy = React.lazy(() => import('./PauseMeter').then(m => ({ default: m.BeachPauseMeter })));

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

/** The Pause sheet's frame meter for a 3D round. Every other round shows nothing here, as today. */
export function BeachPauseExtra({ level, on = BEACH_3D }: { level: ArcadeLevel | 'endless'; on?: Switch }) {
  return playsBeach3D(level, on) ? <Suspense fallback={null}><BeachPauseMeterLazy level={level} on={on}/></Suspense> : null;
}
