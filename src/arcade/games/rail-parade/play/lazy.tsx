/**
 * Rail Parade's pieces that load only when they are first drawn. The game list (plays.tsx) imports
 * this file, which needs nothing but React and two types, so the heavy parts never load with the
 * game list:
 * - the 3D "Show me" (its lesson, garden scene and motion helpers) loads the first time the teaching
 *   sheet draws it;
 * - the Pause sheet piece (the "Show arrows" switch, the store and the frame meter) loads the first
 *   time a round's Pause sheet needs it.
 */
import React, { lazy, Suspense } from 'react';
import type { OutfitId } from '../../../progress';

const Lesson = lazy(() => import('./ShowMe').then((m) => ({ default: m.ParadeLesson })));
const Extra = lazy(() => import('./PauseExtra').then((m) => ({ default: m.RailPauseExtra })));

/** `learning`: Clever Chicks' lesson, one untimed swipe onto the next tile, instead of the parade's. */
export function LazyParadeLesson(p: { outfit?: OutfitId; active?: boolean; learning?: boolean }) {
  return <Suspense fallback={null}><Lesson {...p}/></Suspense>;
}

export function LazyRailPauseExtra() {
  return <Suspense fallback={null}><Extra/></Suspense>;
}
