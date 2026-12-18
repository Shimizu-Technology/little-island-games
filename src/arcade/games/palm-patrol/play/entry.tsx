import React, { Suspense } from 'react';
import type { ArcadePlay } from '../../../plays';
import type { ArcadeLevel } from '../../../types';
import type { PatrolLevel } from '../patrol/levels';
import { endlessBest } from './best';
import { PALM_3D, palm3DLevel, playsPalm3D, type PalmSwitch } from './choose';
import { palmHeaderMode } from './header';
import { resetPalmTally } from './meter';
import { palmWorldNote } from './notes';
import { GROVE_GOAL, GROVE_HELPER, numberGrove3D, SCREEN_HELPER } from './numberGrove';
import { sceneryCycle } from './scenery';
import { PATROL_FREE_PLAY_HELPER, PATROL_GOAL, PATROL_HELPER, PATROL_TEACHING } from './words';

/**
 * The 3D board and its Pause-sheet meter load the first time a 3D round shows them, never with the arcade:
 * with the switch empty, as it ships, the grove, three and the GL surface are not even loaded.
 */
export const PatrolBoard3D = React.lazy(() => import('./Board').then(m => ({ default: m.PatrolBoard })));
export const PalmPauseMeter3D = React.lazy(() => import('./PauseMeter').then(m => ({ default: m.PalmPauseMeter })));
/** The 3D Number Grove's board, loaded the same way the first time a 3D Number Grove round shows it. */
export const NumberGroveBoard3D = React.lazy(() => import('./GroveBoard').then(m => ({ default: m.NumberGroveBoard })));

/**
 * Palm Patrol's arcade entry with the off switch applied (spec: Off switch). `today` is the 2D entry exactly as
 * it plays now. A world in `on` plays the 3D grove with its own level card (no printed time limit), goal,
 * world note, board and scenery, Pause-sheet frame meter, header, "Show me" words and pictures (the child's
 * Islander with Coco's launcher, `heroWithIslander`); every other world, Number Grove and Endless keep all of today's.
 * Number Grove in `on` plays the 3D Number Grove board with its own card, goal and Helper line, and a 3D world or
 * Endless has its own Helper line too; every level the switch leaves on the 2D board keeps the shared screen's own
 * line, word for word. Only while Endless plays in 3D does the entry ask the screen to show its own Free Play line
 * (`helperDetailInFreePlay`); otherwise Free Play keeps the screen's line.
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
    goal: (level, together) => (playsPalm3D(level, on) ? (level !== 'endless' && level.world === 'learn' ? GROVE_GOAL : PATROL_GOAL) : today.goal ? today.goal(level, together) : ''),
    // With no level given, today's words stay; the shared screen passes the level it shows. Number Grove keeps
    // today's words, since its 3D goal asks for a tap, not a hold.
    teachingDetail: (learning, together, level) => (level && playsPalm3D(level, on) && (level === 'endless' || level.world !== 'learn') ? PATROL_TEACHING : today.teachingDetail ? today.teachingDetail(learning, together, level) : ''),
    // The pictures follow the world's first level, as its rounds do: the Islander with Coco's launcher in 3D.
    heroWithIslander: world => playsPalm3D(world === 'endless' ? world : { id: `${world}-1`, world }, on),
    headerMode: (level, view) => palmHeaderMode(level, view, on),
    // A world the switch plays in 3D shows its 3D note on the level map; every other world keeps today's.
    worldNote: world => palmWorldNote(world, on) ?? today.worldNote?.(world),
    // Every swapped field asks the level, never the game: a world off keeps today's, field by field.
    PauseExtra: ({ level }) => (playsPalm3D(level, on) ? <Suspense fallback={null}><PalmPauseMeter3D level={level} on={on}/></Suspense> : null),
    // The level map resets the frame meter's tally, which only 3D rounds count into: a no-op for every other round.
    onMap: resetPalmTally,
    // Helper's line on the card and the Pause sheet follows the level: Number Grove's glow in the 3D Number Grove,
    // the slower beetles and dives, longer dive warnings and five hearts in a 3D world or Endless, and today's
    // line, word for word, everywhere the switch leaves the 2D board.
    helperDetail: (learning: boolean, level?: ArcadeLevel | 'endless') => palmHelper(today, on, learning, level),
    // Free Play shows that line only while Endless plays the 3D grove, whose Helper the line describes.
    ...(playsPalm3D('endless', on) ? { helperDetailInFreePlay: true as const } : {}),
    Board: p => {
      if (!playsPalm3D(p.level, on)) return today.Board(p);
      const grove = p.level === 'endless' ? null : numberGrove3D(p.level);
      if (grove) return <Suspense fallback={null}><NumberGroveBoard3D level={grove} seed={p.seed} helper={p.helper} active={p.active} outfit={p.outfit} atmosphere={p.atmosphere}
        onResult={p.onResult} onEnd={p.onEnd} onTone={p.onTone} overlayTop={p.overlayTop} width={p.width} height={p.height}/></Suspense>;
      const level = p.level === 'endless' ? p.level : (palm3DLevel(p.level, on) as PatrolLevel);
      return <Suspense fallback={null}><PatrolBoard3D level={level} seed={p.seed} helper={p.helper} active={p.active} outfit={p.outfit} atmosphere={p.atmosphere}
        onResult={p.onResult} onEnd={p.onEnd} onTone={p.onTone} overlayTop={p.overlayTop} width={p.width} height={p.height}
        best={level === 'endless' ? endlessBest(p.scores, p.family.names[0] ?? '') : null} scenery={sceneryCycle(level, on)}/></Suspense>;
    },
  };
}

/** Helper's line for a level: the 3D Number Grove's, the 3D grove's, its Free Play line in Endless, or today's. */
export function palmHelper(today: ArcadePlay, on: PalmSwitch, learning: boolean, level?: ArcadeLevel | 'endless') {
  if (!level || !playsPalm3D(level, on)) return todayHelper(today, learning, level);
  if (level === 'endless') return PATROL_FREE_PLAY_HELPER;
  return level.world === 'learn' ? GROVE_HELPER : PATROL_HELPER;
}

/** Today's Helper line for a level: the entry's own, or the shared screen's when the entry leaves it to the screen. */
function todayHelper(today: ArcadePlay, learning: boolean, level?: ArcadeLevel | 'endless') {
  const own = today.helperDetail;
  return typeof own === 'function' ? own(learning, level) : own ?? SCREEN_HELPER;
}
