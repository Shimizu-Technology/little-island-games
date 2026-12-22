/**
 * The 3D board and its Pause sheet controls, loaded the first time a round needs them. The entry
 * (entry.tsx) imports this file, which needs nothing but React, so nothing of the 3D game (three, the
 * GL surface, the gesture worklets, the buttons and keys) loads with the app's game list.
 */
import React, { lazy, Suspense } from 'react';
import type { CargoBoardProps } from './Board';

const Board = lazy(() => import('./SavedBoard').then((m) => ({ default: m.CargoSavedBoard })));
const Controls = lazy(() => import('./pauseControls').then((m) => ({ default: m.CargoPauseControls })));

export function LazyCargoBoard3D(p: CargoBoardProps) {
  return <Suspense fallback={null}><Board {...p}/></Suspense>;
}

/**
 * Canoe Cargo's part of the Pause sheet: "Show buttons", "Drag feel" and the test build's frame meter.
 */
export function CargoPauseExtra() {
  return <Suspense fallback={null}><Controls/></Suspense>;
}
