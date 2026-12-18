import React from 'react';
import { ToggleRow } from '../../../../components/ui';
import { useStore } from '../../../../state/Store';
import type { ArcadeLevel } from '../../../types';
import { playsRail3D } from './choose';
import { RailPauseMeter } from './PauseMeter';
import { railArrowsSaved } from './settings';

/**
 * Rail Parade's part of the Pause sheet: on a 3D level, the "Show arrows" switch, saved as Rail
 * Parade's own setting and off until turned on; then the frame meter in Little Island Dev. An old
 * 2D level shows only what it did before.
 */
export function RailPauseExtra({ level }: { level: ArcadeLevel | 'endless' }) {
  const store = useStore();
  if (!playsRail3D(level)) return null;
  return <>
    <ToggleRow label="Show arrows" detail="Arrow buttons to turn the parade. Swiping always works."
      value={railArrowsSaved(store.save.settings)} onChange={railArrows => store.settings({ railArrows })}/>
    <RailPauseMeter level={level}/>
  </>;
}
