import React from 'react';
import { ToggleRow } from '../../../../components/ui';
import { useStore } from '../../../../state/Store';
import { RailPauseMeter } from './PauseMeter';
import { railArrowsSaved } from './settings';

/**
 * Rail Parade's part of the Pause sheet: the "Show arrows" switch, saved as Rail Parade's own
 * setting and off until turned on; then the frame meter in Little Island Dev.
 */
export function RailPauseExtra() {
  const store = useStore();
  return <>
    <ToggleRow label="Show arrows" detail="Arrow buttons to turn the parade. Swiping always works."
      value={railArrowsSaved(store.save.settings)} onChange={railArrows => store.settings({ railArrows })}/>
    <RailPauseMeter/>
  </>;
}
