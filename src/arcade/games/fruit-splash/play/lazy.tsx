/**
 * The board, loaded the first time a round needs it. The entry imports this file, which needs nothing but React, so
 * nothing of the round (three, the GL surface, the gesture worklets) loads with the app's game list.
 */
import React, { lazy, Suspense } from 'react';
import type { SplashBoardProps } from './Board';

const Board = lazy(() => import('./Board').then(m => ({ default: m.SplashBoard })));

export function LazySplashBoard(p: SplashBoardProps) {
  return <Suspense fallback={null}><Board {...p}/></Suspense>;
}
