/**
 * The 3D board and its Pause sheet controls, loaded the first time a 3D round needs them. The entry
 * (entry.tsx) imports this file, which needs nothing but React, so while CARGO_3D is empty nothing of
 * the 3D game (three, the GL surface, the gesture worklets, the buttons and keys) loads with the app's
 * game list.
 */
import React, { lazy, Suspense } from 'react';
import type { ArcadeLevel } from '../../../types';
import type { CargoBoardProps } from './Board';
import { CARGO_3D, playsCargo3D, type Cargo3DSwitch } from './choose';

const Board = lazy(() => import('./SavedBoard').then((m) => ({ default: m.CargoSavedBoard })));
const Controls = lazy(() => import('./pauseControls').then((m) => ({ default: m.CargoPauseControls })));

export function LazyCargoBoard3D(p: CargoBoardProps) {
  return <Suspense fallback={null}><Board {...p}/></Suspense>;
}

/**
 * Canoe Cargo's part of the Pause sheet, for a 3D round only: "Show buttons", "Drag feel" and the test
 * build's frame meter.
 */
export function CargoPauseExtra({ level, on = CARGO_3D }: { level: ArcadeLevel | 'endless'; on?: Cargo3DSwitch }) {
  if (!playsCargo3D(level, on)) return null;
  return <Suspense fallback={null}><Controls level={level} on={on}/></Suspense>;
}
