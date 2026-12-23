/**
 * The new flight's "Show me" as the game list (plays.tsx) holds it: a light stand-in that loads the
 * lesson (its rules, forest and GL surface) the first time the teaching sheet draws it for a
 * switched-on world, as Rail Parade's lazy lesson does. Every other world never loads it.
 */
import React, { lazy, Suspense } from 'react';
import type { OutfitId } from '../../../progress';

const Lesson = lazy(() => import('./ShowMe').then((m) => ({ default: m.FlightShowMe })));

/**
 * `learning`: Number Canopy's lesson, choosing a ring, instead of the flying one. `ride`: the Islander rides Tavi in the
 * saddle `outfit` maps to (amendment 2, #463).
 */
export function LazyFlightLesson(p: { learning: boolean; active?: boolean; ride?: boolean; outfit?: OutfitId }) {
  return <Suspense fallback={null}><Lesson {...p}/></Suspense>;
}
