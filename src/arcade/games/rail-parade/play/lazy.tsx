/**
 * Rail Parade's 3D "Show me", loaded the first time the teaching sheet draws it. The game list
 * (plays.tsx) imports this file, which needs nothing but React, so the lesson, its garden scene and
 * the motion helpers load only when a switched-on level opens the sheet, never with the game list.
 */
import React, { lazy, Suspense } from 'react';
import type { OutfitId } from '../../../progress';

const Lesson = lazy(() => import('./ShowMe').then((m) => ({ default: m.ParadeLesson })));

export function LazyParadeLesson(p: { outfit?: OutfitId; active?: boolean }) {
  return <Suspense fallback={null}><Lesson {...p}/></Suspense>;
}
