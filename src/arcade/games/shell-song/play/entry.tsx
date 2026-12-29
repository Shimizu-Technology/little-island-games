/**
 * Shell Song's own entry wrapper (spec *Off switch and shared code*, issues #607, #614 and #615).
 * `"shell-song": withSong3D({ … })` in `plays.tsx` takes today's 2D entry.
 *
 * The four own-entry wrapper rules:
 * - **(a)** With `SONG_3D` empty it returns the very entry it was given (`===`), so the game plays exactly as today.
 * - **(b)** Every swapped field decides by level: a world switched on plays the 3D shore, one switched off plays the
 *   2D game with today's value. The swapped fields (SS1.08, SS1.15, SS1.16) are:
 *   - `Board`: the lazy 3D board (`Round3D.tsx` -> `Board3D.tsx`) for switched-on worlds and Free Play, or today's 2D
 *     board (Sound a Word's 3D board is SS1.20);
 *   - `levels` and `level`: a 3D level carries the 3D level table's star goals ("Repeat N growing songs",
 *     "Finish with 1 slip or fewer", "Finish with no slips") under the same id, world and name;
 *   - `goal`: the 3D goal subtitle for switched-on levels, or today's `entry.goal` for 2D levels;
 *   - `helperDetail` and `helperDetailInFreePlay`: the 3D Helper lines for worlds, Free Play and Sound a Word
 *     (`play/words.ts`); a 2D level keeps today's line, and 2D Free Play keeps the screen's own line word for word;
 *   - `headerMode`: the 48 pt "controls" bar the 3D board frames under (`undefined` for 2D levels; never `"hidden"`);
 *   - `ownWeather`: the shore draws Home's sky and weather itself;
 *   - `PauseExtra`: the world and level name and Little Island Dev's frame meter (`SongPauseMeter`, `play/PauseExtra.tsx`);
 *   - `onMap`: the level map starts a new frame tally (`play/meter.ts`), which only 3D rounds count into;
 *   - `quietDuringPlay`: a 3D round plays with the music loop paused;
 *   - `speech`, `startSpeech`, `ownLesson`, `Teach`, and `teachingDetail`: the 3D lines and the lazy real-engine lesson;
 *   - `heroWithIslander`: true only for a world that plays 3D (Islander with Mina across the switched-on world's chrome).
 * - **(c)** Nothing runs when this module loads, and loading `plays.tsx` loads no store, UI kit, GL stage, three or board.
 * - **(d)** Uses only existing `ArcadePlay` fields: no `lockUpright`, no `lockSideways`, no `edgeToEdge`, never `"hidden"`.
 */
import type React from 'react';
import type { ArcadeBoardProps, ArcadePlay } from '../../../plays';
import type { ArcadeLevel, LevelId, WorldId } from '../../../types';
import { song3DLevel } from '../song/levels3d';
import { SONG_3D } from './choose';
import { resetSong3DTally } from './meter';
import { song3DLesson, song3DPause, song3DRound } from './Round3D';
import {
  SONG2D_HELPER_DEFAULT,
  SONG2D_HELPER_FREE_PLAY,
  SONG3D_GOAL_SHORE,
  SONG3D_HELPER_FREE_PLAY,
  SONG3D_HELPER_WORLDS,
  SONG3D_SPEECH,
  SONG3D_START_SPEECH,
  SONG3D_TEACHING,
  SONG3D_WORD_SPEECH,
  SONG3D_WORD_START_SPEECH,
  SONG3D_WORD_TEACHING,
} from './words';

export type Song3DSwitch = ReadonlySet<WorldId | 'endless'>;
export type Song3DOptions = {
  /** Which worlds play the 3D shore; `SONG_3D` unless a test supplies its own. */
  on?: Song3DSwitch;
  /** The board for a 3D level; defaults to the lazy `song3DRound` wrapper (`play/Round3D.tsx`). */
  Board3D?: (props: ArcadeBoardProps) => React.ReactElement;
  /** The Pause sheet's part for a 3D level; defaults to the lazy `song3DPause` wrapper (`play/Round3D.tsx`). */
  Pause3D?: React.ComponentType<{ level: ArcadeLevel | 'endless' }>;
};

export function withSong3D(entry: ArcadePlay, { on = SONG_3D, Board3D = song3DRound, Pause3D = song3DPause }: Song3DOptions = {}): ArcadePlay {
  if (on.size === 0) return entry;
  const worldOf = (level: ArcadeLevel | 'endless') => (level === 'endless' ? 'endless' : level.world);
  // One predicate for every field: Sound a Word stays wholly today's 2D until its 3D board lands in SS1.20.
  const plays3D = (level: ArcadeLevel | 'endless') => {
    const w = worldOf(level);
    return on.has(w) && w !== 'learn';
  };
  const level = (id: LevelId) => {
    const flat = entry.level(id);
    return plays3D(flat) ? song3DLevel(id) : flat;
  };
  const helper2D = (learning: boolean, at?: ArcadeLevel | 'endless') =>
    typeof entry.helperDetail === 'function' ? entry.helperDetail(learning, at) : entry.helperDetail ?? SONG2D_HELPER_DEFAULT;
  const Extra = entry.PauseExtra;
  const startSpeech2D = entry.startSpeech ?? entry.speech;
  // The switch is fixed for the wrapper's lifetime, so the level list is built once, on first read.
  let cachedLevels: readonly ArcadeLevel[] | undefined;
  return {
    ...entry,
    get levels() {
      return (cachedLevels ??= entry.levels.map(l => (plays3D(l) ? song3DLevel(l.id) : l)));
    },
    level,
    speech: (learning, together, at) => at && plays3D(at)
      ? (worldOf(at) === 'learn' ? SONG3D_WORD_SPEECH : SONG3D_SPEECH)
      : entry.speech(learning, together, at),
    startSpeech: (learning, together, at) => at && plays3D(at)
      ? (worldOf(at) === 'learn' ? SONG3D_WORD_START_SPEECH : SONG3D_START_SPEECH)
      : startSpeech2D(learning, together, at),
    ownLesson: plays3D,
    Teach: song3DLesson,
    teachingDetail: (learning, together, at) => at && plays3D(at)
      ? (worldOf(at) === 'learn' ? SONG3D_WORD_TEACHING : SONG3D_TEACHING)
      : entry.teachingDetail?.(learning, together, at) ?? '',
    Board: (p: ArcadeBoardProps) => (plays3D(p.level) ? Board3D(p) : entry.Board(p)),
    goal: (at, together) => (plays3D(at)
      ? SONG3D_GOAL_SHORE
      : entry.goal ? entry.goal(at, together) : (at === 'endless' ? 'Make it your own.' : at.goals[0])),
    helperDetail: (learning, at) => (!at ? helper2D(learning)
      : at === 'endless' ? (plays3D(at) ? SONG3D_HELPER_FREE_PLAY : SONG2D_HELPER_FREE_PLAY)
        : plays3D(at) ? SONG3D_HELPER_WORLDS : helper2D(learning, at)),
    helperDetailInFreePlay: true,
    headerMode: (at, view) => (plays3D(at) ? 'controls' : entry.headerMode?.(at, view)),
    ownWeather: at => plays3D(at) || !!entry.ownWeather?.(at),
    PauseExtra: ({ level: at }) => {
      const Shown = plays3D(at) ? Pause3D : Extra;
      return Shown ? <Shown level={at}/> : null;
    },
    onMap: () => { resetSong3DTally(); entry.onMap?.(); },
    quietDuringPlay: plays3D,
    heroWithIslander: world => on.has(world) && world !== 'learn',
  };
}
