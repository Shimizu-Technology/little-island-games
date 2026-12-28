/**
 * Reef Builder's own entry wrapper (spec *Off switch and shared code*, issues #577 and #587). `"reef-builder":
 * withReef3D({ … }, { Board3D })` in `plays.tsx` takes today's 2D entry and adds `savedRound`, which tells the shared
 * screen which levels keep their unfinished round in the device record instead of the family save.
 *
 * The four own-entry wrapper rules:
 * - **(a)** With `REEF_3D` empty, every field but `savedRound` is the very value it was given, and `plays3D` is false
 *   for every level and Free Play, so the screen behaves exactly as today unless a learner holds a device record.
 * - **(b)** Every swapped field decides by level: a world switched on plays the 3D reef, one switched off plays the 2D
 *   reef with today's value. The swapped fields (RB1.13, issue #587) are:
 *   - `Board`: the 3D board (`Board3D`, play/Round3D.tsx) or the 2D board;
 *   - `levels` and `level`: a 3D level carries the 3D level table's star goals ("Clear N lines", "Need one tide at
 *     most", "Need no tide") under the same id, world and name;
 *   - `helperDetail` and `helperDetailInFreePlay`: the 3D Helper lines for World levels and Free Play (play/words.ts);
 *     a 2D level keeps today's line, and 2D Free Play keeps the screen's own line word for word;
 *   - `headerMode`: the 48 pt "controls" bar the 3D board frames under;
 *   - `ownWeather`: the lagoon draws the Home sky and weather itself;
 *   - `PauseExtra`: the world and level name and Little Island Dev's frame meter (play/PauseExtra.tsx);
 *   - `onMap`: the level map starts a new frame tally (play/meter.ts), which only 3D rounds count into;
 *   - `heroWithIslander` (RB1.15, issue #589): true only for the worlds that play 3D;
 *   - `speech` (RB1.17, issue #591): a level that plays 3D hears the 3D intro (`arcade-reef-intro-3d`, or
 *     `arcade-reef-ten-3d` in Make Ten); a 2D level, and the screen's calls with no level, keep today's key;
 *   - `Teach`, `ownLesson` and `teachingDetail` (RB1.17): a level that plays 3D and has a 3D lesson (a world or Free
 *     Play) shows Reef Builder's own real-engine lesson (play/ShowMe.tsx) with the world intro's words under it
 *     (`REEF3D_INTRO_WORDS`); every other level keeps the screen's own lesson (`Teaching.tsx`), word for word. Which
 *     kinds have a lesson is decided here from the level alone, so nothing of the lesson loads with the arcade: its
 *     table (play/lessonModes.ts) loads with the lesson, and tests/reef-3d-lesson-wiring.test.ts holds the two to the
 *     same answer for every level;
 *   - `savedRound.plays3D`.
 * - **(c)** Nothing runs when this module loads.
 * - **(d)** Only existing `ArcadePlay` fields plus `savedRound`: no `edgeToEdge` and no `lockUpright`.
 *
 * A level plays 3D only where its world is switched on and there is a 3D board to play it.
 */
import type React from 'react';
import type { ArcadeTeachProps } from '../../../PlayTeaching';
import type { ArcadeBoardProps, ArcadePlay } from '../../../plays';
import type { ArcadeLevel, LevelId, WorldId } from '../../../types';
import { REEF_3D } from './choose';
import { REEF_WORLDS, reef3DLevel, type ReefWorld } from './levels3d';
import { resetReef3DTally } from './meter';
import {
  REEF2D_HELPER_FREE_PLAY, REEF3D_HELPER_FREE_PLAY, REEF3D_HELPER_WORLDS,
  REEF3D_INTRO_SPEECH, REEF3D_INTRO_WORDS, REEF3D_TEN_SPEECH, REEF3D_WORLD_GOALS,
} from './words';

export type Reef3DSwitch = ReadonlySet<WorldId | 'endless'>;
export type Reef3DRoundProps = ArcadeBoardProps & { sceneryCycle?: readonly ReefWorld[] };
export type Reef3DOptions = {
  /** Which worlds play the 3D reef; `REEF_3D` unless a test supplies its own. */
  on?: Reef3DSwitch;
  /** The board for a 3D level. It is given the saved round through `savedReef` and converts a v2 one with `fromSavedReef` itself. */
  Board3D?: (props: Reef3DRoundProps) => React.ReactElement;
  /**
   * The Pause sheet's part for a 3D level (play/PauseExtra.tsx). `plays.tsx` passes it with the board, so this module
   * never loads the screen's UI itself.
   */
  Pause3D?: React.ComponentType<{ level: ArcadeLevel | 'endless' }>;
  /** The "Show me" lesson for a level that plays 3D (play/ShowMe.tsx, loaded the first time the sheet draws it). */
  Teach3D?: (props: ArcadeTeachProps) => React.ReactElement;
};

const worldOf = (level: ArcadeLevel | 'endless') => (level === 'endless' ? 'endless' : level.world);

export function withReef3D(entry: Omit<ArcadePlay, 'savedRound'>, { on = REEF_3D, Board3D, Pause3D, Teach3D }: Reef3DOptions = {}): ArcadePlay {
  const plays3D = (level: ArcadeLevel | 'endless') => !!Board3D && on.has(worldOf(level));
  const some3D = !!Board3D && on.size > 0;
  if (!some3D) return { ...entry, savedRound: { plays3D } };
  const board3D = Board3D!;
  const sceneryCycle = REEF_WORLDS.filter(world => world === 'w1' || on.has(world));
  const goal2D = entry.goal;
  const goal: ArcadePlay['goal'] = goal2D && ((at, together) => {
    const world = worldOf(at);
    return plays3D(at) && world !== 'w1' && world !== 'learn' && world !== 'endless'
      ? REEF3D_WORLD_GOALS[world] : goal2D(at, together);
  });
  const level = (id: LevelId) => {
    const flat = entry.level(id);
    return plays3D(flat) ? reef3DLevel(id) ?? flat : flat;
  };
  const helper2D = (learning: boolean, at?: ArcadeLevel | 'endless') =>
    typeof entry.helperDetail === 'function' ? entry.helperDetail(learning, at) : entry.helperDetail ?? '';
  const Extra = entry.PauseExtra, Extra3D = Pause3D ?? Extra;
  // A Make Ten level: its own intro, and (until RB1.21) the screen's own lesson.
  const makeTen = (at: ArcadeLevel | 'endless') => at !== 'endless' && at.world === 'learn';
  // The 3D lesson only where the level plays 3D and has one: the worlds and Free Play. Make Ten's comes with RB1.21.
  const ownLesson = (at: ArcadeLevel | 'endless') => !!Teach3D && plays3D(at) && !makeTen(at);
  return {
    ...entry,
    speech: (learning, together, at) => (at !== undefined && plays3D(at) ? (makeTen(at) ? REEF3D_TEN_SPEECH : REEF3D_INTRO_SPEECH) : entry.speech(learning, together, at)),
    ...(Teach3D ? {
      Teach: Teach3D,
      ownLesson,
      teachingDetail: (learning: boolean, together: boolean, at?: ArcadeLevel | 'endless') =>
        (at !== undefined && ownLesson(at) ? REEF3D_INTRO_WORDS : entry.teachingDetail?.(learning, together, at) ?? ''),
    } : {}),
    levels: entry.levels.map(l => (plays3D(l) ? reef3DLevel(l.id) ?? l : l)),
    level,
    Board: (p: ArcadeBoardProps) => plays3D(p.level)
      ? board3D(p.level === 'endless' ? { ...p, sceneryCycle } : p)
      : entry.Board(p),
    ...(goal && sceneryCycle.length > 1 ? { goal } : {}),
    // Make Ten's own 3D Helper line comes with its 3D board (RB1.21); until then it keeps today's.
    helperDetail: (learning, at) => !at ? helper2D(learning)
      : at === 'endless' ? (plays3D(at) ? REEF3D_HELPER_FREE_PLAY : REEF2D_HELPER_FREE_PLAY)
        : plays3D(at) && at.world !== 'learn' ? REEF3D_HELPER_WORLDS : helper2D(learning, at),
    helperDetailInFreePlay: true,
    headerMode: (at, view) => (plays3D(at) ? 'controls' : entry.headerMode?.(at, view)),
    ownWeather: at => plays3D(at) || !!entry.ownWeather?.(at),
    PauseExtra: ({ level: at }) => {
      const Shown = plays3D(at) ? Extra3D : Extra;
      return Shown ? <Shown level={at}/> : null;
    },
    onMap: () => { resetReef3DTally(); entry.onMap?.(); },
    heroWithIslander: (world: ArcadeLevel['world'] | 'endless') => on.has(world),
    savedRound: { plays3D },
  };
}
