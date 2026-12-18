import React from 'react';
import { ToggleRow } from '../../../../components/ui';
import { useStore } from '../../../../state/Store';
import type { ArcadeLevel } from '../../../types';
import { playsCrossing3D } from './choose';
import { CrossingPauseMeter } from './PauseMeter';

/** Crab Crossing's part of the Pause sheet: the arrows switch, then the frame meter in Little Island Dev. */
export function CrossingPauseExtra({ level }: { level: ArcadeLevel | 'endless' }) {
  const store = useStore();
  if (!playsCrossing3D(level)) return null;
  return <>
    <ToggleRow label="Arrow buttons" detail="Show the hop arrows on screen. Tapping and swiping always work."
      value={store.save.settings.crossingArrows !== false} onChange={crossingArrows => store.settings({ crossingArrows })}/>
    <CrossingPauseMeter level={level}/>
  </>;
}
