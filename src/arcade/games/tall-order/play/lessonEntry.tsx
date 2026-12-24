/**
 * Tall Order's "Show me" as the play entry holds it: a light stand-in that loads the lesson (its rules, beach and GL
 * surface) the first time the teaching sheet draws it, as Fruit Bat's lazy lesson does.
 */
import React, { lazy, Suspense } from 'react';
import type { OutfitId } from '../../../progress';
import type { ArcadeLevel } from '../../../types';

const Lesson = lazy(() => import('./ShowMe').then(m => ({ default: m.OrderShowMe })));

/** `level`: Free Play's lesson for "endless", World 1's otherwise. The Islander carries the tray `outfit` maps to. */
export function LazyOrderLesson(p: { level?: ArcadeLevel | 'endless'; outfit?: OutfitId; active?: boolean }) {
  return <Suspense fallback={null}><Lesson {...p}/></Suspense>;
}
