/**
 * The new flight's "Show me" as the game list (plays.tsx) holds it: a light stand-in that loads the
 * lesson (its rules, forest and GL surface) the first time the teaching sheet draws it for a
 * switched-on world, as Rail Parade's lazy lesson does. Every other world never loads it.
 */
import React, { lazy, Suspense } from 'react';

const Lesson = lazy(() => import('./ShowMe').then((m) => ({ default: m.FlightShowMe })));

/** `learning`: Number Canopy's lesson, choosing a ring, instead of the flying one. */
export function LazyFlightLesson(p: { learning: boolean; active?: boolean }) {
  return <Suspense fallback={null}><Lesson {...p}/></Suspense>;
}
