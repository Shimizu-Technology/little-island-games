/**
 * Canoe Cargo's arcade entry with the off switch applied (spec: "Off switch"). `today` is the 2D entry
 * exactly as it plays now. A level whose world is in `on` plays the 3D hold with its own card, goal
 * line, Helper words, learning skill (Number Voyage), world note, harbors, board, header,
 * Pause-sheet controls and pictures (the child's Islander with Poko, `heroWithIslander`); every other
 * world, Number Voyage and Free Play keep all of today's, field by field and level by level.
 * With the switch empty, as it ships, the entry is today's own object, unchanged.
 *
 * Nothing here or in what it imports runs at load: the 3D board and meter load lazily (lazy.tsx), the
 * board's own sounds load with the arcade's player only while CARGO_3D has a world (audio.ts), and no
 * sound, picture or engine starts until a round plays in 3D.
 */
import React from 'react';
import type { ArcadePlay } from '../../../plays';
import type { ArcadeLevel } from '../../../types';
import { cargoBest } from './best';
import { voyageSkill } from '../cargo/pace';
import { CARGO_3D, cargo3DLevel, cargoHeaderMode, playsCargo3D, type Cargo3DSwitch } from './choose';
import { CargoPauseExtra, LazyCargoBoard3D } from './lazy';
import { resetCargoTally } from './meter';
import { cargoWorldNote } from './notes';
import { cargoSceneryCycle } from './scenery';
import { CARGO_HELPER_2D, cargoGoal, cargoHelperFor } from './words';

export function withCargo3D(today: ArcadePlay, on: Cargo3DSwitch = CARGO_3D): ArcadePlay {
  if (!on.size) return today;
  const own = (level: ArcadeLevel): ArcadeLevel => cargo3DLevel(level, on) ?? level;
  const TodayExtra = today.PauseExtra;
  const todayHelper = today.helperDetail;
  const todayNote = today.worldNote;
  return {
    ...today,
    levels: today.levels.map(own),
    level: (id) => own(today.level(id)),
    goal: (level, together) => (playsCargo3D(level, on) ? cargoGoal(level === 'endless' ? level : cargo3DLevel(level, on)!) : today.goal ? today.goal(level, together) : ''),
    // Helper's words for the level on the card or Pause sheet: the 3D words for a level that plays in 3D, today's for every other.
    helperDetail: (learning, level) => (level !== undefined && playsCargo3D(level, on)
      ? cargoHelperFor(level, on)
      : typeof todayHelper === 'function' ? todayHelper(learning, level) : todayHelper ?? CARGO_HELPER_2D),
    // Free Play shows its own Helper line only while it plays the 3D hold, whose Helper that line describes.
    ...(playsCargo3D('endless', on) ? { helperDetailInFreePlay: true as const } : {}),
    // A world the switch plays in 3D shows its own note on the level map; every other keeps today's.
    worldNote: (world) => cargoWorldNote(world, on) ?? todayNote?.(world),
    // A Number Voyage level credits its new sum's skill only once "learn" is switched on and the level
    // plays in 3D. Otherwise today's own function stays, today's 2D levels keep crediting their own sums,
    // and credit already saved is never moved.
    ...(on.has('learn') ? {
      learningSkill: (level: ArcadeLevel) => {
        const credit = today.learningSkill(level),
          skill = playsCargo3D(level, on) ? voyageSkill(level.id) : null;
        return credit && skill ? { ...credit, skill } : credit;
      },
    } : {}),
    // A world whose levels play the 3D hold pictures the child's Islander with Poko on the level card, map
    // and Pause sheet, and Poko alone beside the shared Islander on the result; every other keeps today's picture.
    heroWithIslander: (world) => {
      const first = world === 'endless' ? world : today.levels.find(l => l.world === world);
      return first !== undefined && playsCargo3D(first, on);
    },
    // The 3D hold draws under the slim "controls" bar; a 2D level keeps today's header.
    headerMode: (level, view) => cargoHeaderMode(level, on) ?? today.headerMode?.(level, view),
    PauseExtra: ({ level }) => (playsCargo3D(level, on) ? <CargoPauseExtra level={level} on={on}/> : TodayExtra ? <TodayExtra level={level}/> : null),
    onMap: () => {
      today.onMap?.();
      resetCargoTally();
    },
    Board: (p) => {
      if (!playsCargo3D(p.level, on)) return today.Board(p);
      // Scored levels play a proved seed from the round's entropy (cargoScoredSeed, in the board); Free Play keeps free entropy.
      const level = p.level === 'endless' ? p.level : cargo3DLevel(p.level, on)!;
      return <LazyCargoBoard3D level={level} seed={p.seed} helper={p.helper} active={p.active} outfit={p.outfit} atmosphere={p.atmosphere}
        best={level === 'endless' ? cargoBest(p.scores, p.family.names[0] ?? '') : null}
        onResult={p.onResult} onEnd={p.onEnd} onTone={p.onTone} overlayTop={p.overlayTop} width={p.width} height={p.height} onPause={p.onPause}
        scenery={cargoSceneryCycle(level, on)}/>;
    },
  };
}
