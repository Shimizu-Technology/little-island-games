/**
 * Connects `ArcadeBoardProps` to `Song3DBoard` and reads Little Island Dev's frame-meter flag once per round (SS1.16,
 * issue #615). `Round3D.tsx` loads this lazily on the first 3D round, so `plays.tsx` never loads `Board3D`, `Stage3D`,
 * `three`, `expo-gl` or `expo-constants` when the arcade opens.
 *
 * A family build never passes `measureFrames`, so the stage never calls `getPresentedFrames`.
 */
import React, { useState } from 'react';
import Constants from 'expo-constants';
import type { ArcadeBoardProps } from '../../../plays';
import { Song3DBoard } from './Board3D';
import { showSong3DFrameMeter } from './meter';

/** Whether the chosen dare is a listen-only dare (zero Replays allowed), keeping the idle Replay glow off. */
export const isSong3DListenOnlyDare = (dare: ArcadeBoardProps['dare']): boolean =>
  dare?.fact === 'replays' && dare.at === 'most' && dare.value === 0;

export function SongRoundBoard(p: ArcadeBoardProps) {
  const [measureFrames] = useState(() => showSong3DFrameMeter(Constants.expoConfig));
  return <Song3DBoard
    level={p.level}
    seed={p.seed}
    helper={p.helper}
    active={p.active}
    outfit={p.outfit}
    atmosphere={p.atmosphere}
    onResult={p.onResult}
    onEnd={p.onEnd}
    onTone={p.onTone}
    width={p.width}
    height={p.height}
    listenOnly={isSong3DListenOnlyDare(p.dare)}
    onPause={p.onPause}
    measureFrames={measureFrames}
  />;
}
