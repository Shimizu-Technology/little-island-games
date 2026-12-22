/**
 * Canoe Cargo's arcade entry. Every world, Number Voyage and Free Play play the 3D canoe hold, each level
 * with its own card, goal line, Helper words, learning skill (Number Voyage), world note, harbors, board,
 * header, Pause-sheet controls, "Show me" lesson and its words, pictures (the child's Islander with Poko,
 * `heroWithIslander`) and spoken lines. plays.tsx gives the level map's backdrop, the finish card's title
 * and the learning skill's practice settings.
 *
 * Nothing here or in what it imports runs at load: the board, meter and lesson load lazily (lazy.tsx and
 * `CargoLesson` below), the board's own sounds load with the arcade's player (audio.ts), and no sound,
 * picture or engine starts until a round plays.
 */
import React, { Suspense } from 'react';
import type { ArcadePlay } from '../../../plays';
import type { ArcadeLevel } from '../../../types';
import { cargoBest } from './best';
import { voyageSum } from '../cargo/pace';
import { cargoLevel, cargoLevels } from './choose';
import { CargoPauseExtra, LazyCargoBoard3D } from './lazy';
import { resetCargoTally } from './meter';
import { cargoWorldNote } from './notes';
import { cargoSceneryCycle } from './scenery';
import {
  CARGO_SPEECH,
  CARGO_START_SPEECH,
  CARGO_TEACHING,
  cargoGoal,
  cargoHelperFor,
  VOYAGE_SPEECH,
  VOYAGE_START_SPEECH,
  VOYAGE_TEACHING,
} from './words';

/** The "Show me" lesson (play/ShowMe.tsx), loaded the first time the teaching sheet draws it, never with the arcade. */
export const CargoLesson3D = React.lazy(() => import('./ShowMe').then((m) => ({ default: m.CargoLesson })));

/** What plays.tsx gives the entry. */
export type CargoPlayBase = Pick<ArcadePlay, 'Scene' | 'clearedTitle' | 'learningSkill'>;

/** Number Voyage for a chosen level; with no level, the screen's learning flag says which part of the game it shows. */
const voyage = (learning: boolean, level?: ArcadeLevel | 'endless') => (level === undefined ? learning : level !== 'endless' && level.world === 'learn');

export function cargoPlay(base: CargoPlayBase): ArcadePlay {
  return {
    ...base,
    levels: cargoLevels,
    level: cargoLevel,
    // Each level hears its own intro and start line: Number Voyage's for a Number Voyage level, the hold's for every other.
    speech: (learning, _together, level) => (voyage(learning, level) ? VOYAGE_SPEECH : CARGO_SPEECH),
    startSpeech: (learning, _together, level) => (voyage(learning, level) ? VOYAGE_START_SPEECH : CARGO_START_SPEECH),
    // "Show me": the level's own lesson, played by the real round (play/lesson.ts), with its own words under it.
    Teach: (p) => {
      const learning = voyage(p.learning, p.level);
      return <Suspense fallback={null}><CargoLesson3D learning={learning} sum={(p.level && p.level !== 'endless' && voyageSum(p.level.id)) || undefined} outfit={p.outfit} active={p.active} goal={p.goal}/></Suspense>;
    },
    teachingDetail: (learning, _together, level) => (voyage(learning, level) ? VOYAGE_TEACHING : CARGO_TEACHING),
    goal: (level) => cargoGoal(level === 'endless' ? level : cargoLevel(level.id)),
    // Helper's words for the level on the card or Pause sheet; with no level, the words for the part of the game shown.
    helperDetail: (learning, level) => cargoHelperFor(level ?? (learning ? cargoLevel('learn-1') : cargoLevel('w1-1'))),
    helperDetailInFreePlay: true,
    // Worlds 2 to 6 show their own note on the level map; Picnic Harbor and Number Voyage keep the registry's.
    worldNote: cargoWorldNote,
    // Every picture shows the child's Islander with Poko on the level card, map and Pause sheet, and Poko alone
    // beside the shared Islander on the result.
    heroWithIslander: () => true,
    // The hold draws under the slim "controls" bar.
    headerMode: () => 'controls',
    PauseExtra: () => <CargoPauseExtra/>,
    onMap: resetCargoTally,
    Board: (p) => {
      // Scored levels play a proved seed from the round's entropy (cargoScoredSeed, in the board); Free Play keeps free entropy.
      const level = p.level === 'endless' ? p.level : cargoLevel(p.level.id);
      return <LazyCargoBoard3D level={level} seed={p.seed} helper={p.helper} active={p.active} outfit={p.outfit} atmosphere={p.atmosphere}
        best={level === 'endless' ? cargoBest(p.scores, p.family.names[0] ?? '') : null}
        onResult={p.onResult} onEnd={p.onEnd} onTone={p.onTone} overlayTop={p.overlayTop} width={p.width} height={p.height} onPause={p.onPause}
        scenery={cargoSceneryCycle(level)}/>;
    },
  };
}
