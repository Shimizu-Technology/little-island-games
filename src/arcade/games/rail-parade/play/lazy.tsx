/**
 * Rail Parade's pieces that load only when they are first drawn. The game list (plays.tsx) imports
 * this file, which needs nothing but React, two types and the level switch, so the heavy parts never
 * load with the game list:
 * - the 3D "Show me" (its lesson, garden scene and motion helpers) loads the first time the teaching
 *   sheet draws it for a switched-on level;
 * - the Pause sheet piece (the "Show arrows" switch, the store and the frame meter) loads the first
 *   time a 3D round's Pause sheet needs it, and a switched-off level answers at once with nothing.
 */
import React, { lazy, Suspense } from 'react';
import type { OutfitId } from '../../../progress';
import type { ArcadeLevel } from '../../../types';
import { playsRail3D } from './choose';

const Lesson = lazy(() => import('./ShowMe').then((m) => ({ default: m.ParadeLesson })));
const Extra = lazy(() => import('./PauseExtra').then((m) => ({ default: m.RailPauseExtra })));

/** `learning`: Clever Chicks' lesson, one untimed swipe onto the next tile, instead of the parade's. */
export function LazyParadeLesson(p: { outfit?: OutfitId; active?: boolean; learning?: boolean }) {
  return <Suspense fallback={null}><Lesson {...p}/></Suspense>;
}

export function LazyRailPauseExtra({ level }: { level: ArcadeLevel | 'endless' }) {
  if (!playsRail3D(level)) return null;
  return <Suspense fallback={null}><Extra level={level}/></Suspense>;
}
