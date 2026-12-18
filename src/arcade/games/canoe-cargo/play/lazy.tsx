/**
 * The 3D board and its Pause meter, loaded the first time a 3D round needs them. plays.tsx imports
 * this file, which needs nothing but React, so while CARGO_3D is empty nothing of the 3D game
 * (three, the GL surface, the gesture worklets) loads with the app's game list.
 */
import React, { lazy, Suspense } from 'react';
import type { ArcadeLevel } from '../../../types';
import type { CargoBoardProps } from './Board';
import { playsCargo3D } from './choose';

const Board = lazy(() => import('./Board').then((m) => ({ default: m.CargoBoard3D })));
const Meter = lazy(() => import('./PauseMeter').then((m) => ({ default: m.CargoPauseMeter })));

export function LazyCargoBoard3D(p: CargoBoardProps) {
  return <Suspense fallback={null}><Board {...p}/></Suspense>;
}

/** Canoe Cargo's part of the Pause sheet: the test build's frame meter, for a 3D round only. */
export function CargoPauseExtra({ level }: { level: ArcadeLevel | 'endless' }) {
  if (!playsCargo3D(level)) return null;
  return <Suspense fallback={null}><Meter level={level}/></Suspense>;
}
