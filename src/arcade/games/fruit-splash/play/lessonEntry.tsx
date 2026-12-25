/**
 * Fruit Splash's "Show me" as the play entry holds it: a light stand-in that loads the lesson (its rules, lagoon and GL
 * surface) the first time the teaching sheet draws it, as Tall Order's and Fruit Bat's lazy lessons do.
 */
import React, { lazy, Suspense } from 'react';
import type { OutfitId } from '../../../progress';
import type { ArcadeLevel } from '../../../types';

const Lesson = lazy(() => import('./ShowMe').then(m => ({ default: m.SplashShowMe })));

/** `level`: Free Play's lesson for "endless", World 1's otherwise. The Islander carries the basket `outfit` maps to. */
export function LazySplashLesson(p: { level?: ArcadeLevel | 'endless'; outfit?: OutfitId; active?: boolean }) {
  return <Suspense fallback={null}><Lesson {...p}/></Suspense>;
}
