import React, { Suspense } from 'react';
import type { ArcadePlay } from '../../../plays';
import type { ArcadeLevel } from '../../../types';
import { endlessBest } from './best';
import { PALM_3D, palm3DLevel, playsPalm3D, type PalmSwitch } from './choose';
import { palmHeaderMode } from './header';
import { resetPalmTally } from './meter';
import { palmWorldNote } from './notes';
import { sceneryCycle } from './scenery';
import { PATROL_GOAL, PATROL_TEACHING } from './words';

/**
 * The 3D board and its Pause-sheet meter load the first time a 3D round shows them, never with the arcade:
 * with the switch empty, as it ships, the grove, three and the GL surface are not even loaded.
 */
export const PatrolBoard3D = React.lazy(() => import('./Board').then(m => ({ default: m.PatrolBoard })));
export const PalmPauseMeter3D = React.lazy(() => import('./PauseMeter').then(m => ({ default: m.PalmPauseMeter })));

/**
 * Palm Patrol's arcade entry with the off switch applied (spec: Off switch). `today` is the 2D entry exactly as
 * it plays now. A world in `on` plays the 3D grove with its own level card (no printed time limit), goal,
 * world note, board and scenery, Pause-sheet frame meter, header, "Show me" words and pictures (the child's
 * Islander with Coco's launcher, `heroWithIslander`); every other world, Number Grove and Endless keep all of today's.
 * With the switch empty, as it ships, the entry is today's own object, unchanged. Only fields `ArcadePlay`
 * already has are swapped, and importing this module starts nothing: no sound, no asset and no 3D engine
 * until a 3D round mounts its board (`PatrolBoard3D`).
 */
export function withPalm3D(today: ArcadePlay, on: PalmSwitch = PALM_3D): ArcadePlay {
  if (!on.size) return today;
  const own = (level: ArcadeLevel): ArcadeLevel => palm3DLevel(level, on) ?? level;
  return {
    ...today,
    levels: today.levels.map(own),
    level: id => own(today.level(id)),
    goal: (level, together) => (playsPalm3D(level, on) ? PATROL_GOAL : today.goal ? today.goal(level, together) : ''),
    // With no level given, today's words stay; the shared screen passes the level it shows.
    teachingDetail: (learning, together, level) => (level && playsPalm3D(level, on) ? PATROL_TEACHING : today.teachingDetail ? today.teachingDetail(learning, together, level) : ''),
    // The pictures follow the world's first level, as its rounds do: the Islander with Coco's launcher in 3D.
    heroWithIslander: world => playsPalm3D(world === 'endless' ? world : { id: `${world}-1`, world }, on),
    headerMode: (level, view) => palmHeaderMode(level, view, on),
    // A world the switch plays in 3D shows its 3D note on the level map; every other world keeps today's.
    worldNote: world => palmWorldNote(world, on) ?? today.worldNote?.(world),
    // Every swapped field asks the level, never the game: a world off keeps today's, field by field.
    PauseExtra: ({ level }) => (playsPalm3D(level, on) ? <Suspense fallback={null}><PalmPauseMeter3D level={level} on={on}/></Suspense> : null),
    // The level map resets the frame meter's tally, which only 3D rounds count into: a no-op for every other round.
    onMap: resetPalmTally,
    Board: p => {
      if (!playsPalm3D(p.level, on)) return today.Board(p);
      const level = p.level === 'endless' ? p.level : palm3DLevel(p.level, on)!;
      return <Suspense fallback={null}><PatrolBoard3D level={level} seed={p.seed} helper={p.helper} active={p.active} outfit={p.outfit} atmosphere={p.atmosphere}
        onResult={p.onResult} onEnd={p.onEnd} onTone={p.onTone} overlayTop={p.overlayTop} width={p.width} height={p.height}
        best={level === 'endless' ? endlessBest(p.scores, p.family.names[0] ?? '') : null} scenery={sceneryCycle(level, on)}/></Suspense>;
    },
  };
}
