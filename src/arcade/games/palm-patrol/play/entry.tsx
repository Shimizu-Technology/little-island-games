import React from 'react';
import type { ArcadePlay } from '../../../plays';
import type { ArcadeLevel } from '../../../types';
import { endlessBest } from './best';
import { PatrolBoard } from './Board';
import { PALM_3D, palm3DLevel, playsPalm3D, type PalmSwitch } from './choose';
import { palmHeaderMode } from './header';
import { resetPalmTally } from './meter';
import { PalmPauseMeter } from './PauseMeter';
import { PATROL_GOAL } from './words';

/**
 * Palm Patrol's arcade entry with the off switch applied (spec: Off switch). `today` is the 2D entry exactly as
 * it plays now. A world in `on` plays the 3D grove with its own level card (no printed time limit), goal,
 * board, Pause-sheet frame meter and header; every other world, Number Grove and Endless keep all of today's.
 * With the switch empty, as it ships, the entry is today's own object, unchanged.
 */
export function withPalm3D(today: ArcadePlay, on: PalmSwitch = PALM_3D): ArcadePlay {
  if (!on.size) return today;
  const own = (level: ArcadeLevel): ArcadeLevel => palm3DLevel(level, on) ?? level;
  return {
    ...today,
    levels: today.levels.map(own),
    level: id => own(today.level(id)),
    goal: (level, together) => (playsPalm3D(level, on) ? PATROL_GOAL : today.goal ? today.goal(level, together) : ''),
    headerMode: (level, view) => palmHeaderMode(level, view, on),
    PauseExtra: ({ level }) => <PalmPauseMeter level={level} on={on}/>,
    onMap: resetPalmTally,
    Board: p => {
      if (!playsPalm3D(p.level, on)) return today.Board(p);
      const level = p.level === 'endless' ? p.level : palm3DLevel(p.level, on)!;
      return <PatrolBoard level={level} seed={p.seed} helper={p.helper} active={p.active} outfit={p.outfit} atmosphere={p.atmosphere}
        onResult={p.onResult} onEnd={p.onEnd} onTone={p.onTone} overlayTop={p.overlayTop} width={p.width} height={p.height}
        best={level === 'endless' ? endlessBest(p.scores, p.family.names[0] ?? '') : null}/>;
    },
  };
}
