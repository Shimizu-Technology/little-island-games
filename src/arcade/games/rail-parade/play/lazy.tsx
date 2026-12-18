/**
 * Rail Parade's part of the Pause sheet, loaded the first time a 3D round's Pause sheet needs it.
 * plays.tsx imports this file, which needs nothing but React and the level switch, so the real piece
 * (the "Show arrows" switch, the store and the frame meter) never loads with the app's game list, and
 * a switched-off level answers at once with nothing.
 */
import React, { lazy, Suspense } from 'react';
import type { ArcadeLevel } from '../../../types';
import { playsRail3D } from './choose';

const Extra = lazy(() => import('./PauseExtra').then((m) => ({ default: m.RailPauseExtra })));

export function LazyRailPauseExtra({ level }: { level: ArcadeLevel | 'endless' }) {
  if (!playsRail3D(level)) return null;
  return <Suspense fallback={null}><Extra level={level}/></Suspense>;
}
