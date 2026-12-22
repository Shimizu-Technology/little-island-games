/**
 * BB1.22 (issue #290): Beach Ball's own play entry with every world on, with some on and some off, and with the
 * switch empty, as it ships. A world the switch leaves off gets exactly what the empty switch gives it: the same 2D
 * board dealt by today's engine, the same goal, words, lesson, header and family setup. A world that is on gets the
 * 3D board in both modes. The shipped `BEACH_3D` is never changed: it holds World 1 and Free Play for the family
 * checkpoint (BB1.19), so this file reads an empty one in its place. All names here are made up.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { beachLevels } from '../src/arcade/games/beach-ball/engine';
import { BEACH_3D } from '../src/arcade/games/beach-ball/play/choose';
import { arcadePlays } from '../src/arcade/plays';
import { worldIds, type ArcadeLevel } from '../src/arcade/types';
import { ALL_3D, MIXED_3D, MODES, ROUNDS, shownNames, type BeachSwitch } from './helpers/beach-rounds';

// This is the test's own switch, read wherever a level is asked about, and the set itself reads empty, as it did before the checkpoint.
const given = vi.hoisted(() => ({ on: new Set<string>() as ReadonlySet<string> }));
vi.mock('../src/arcade/games/beach-ball/play/choose', async original => {
  const actual = await original<typeof import('../src/arcade/games/beach-ball/play/choose')>();
  return { ...actual, BEACH_3D: new Set(), playsBeach3D: (level: ArcadeLevel | 'endless') => actual.playsBeach3D(level, given.on as BeachSwitch) };
});
vi.mock('react-native', () => ({ View: () => null }));
vi.mock('../src/arcade/games/reef-builder/View', () => ({ ReefBoard: () => null }));
vi.mock('../src/arcade/games/shell-song/View', () => ({ SongBoard: () => null }));
vi.mock('../src/arcade/games/canoe-cargo/Art', () => ({ CargoScene: () => null }));
vi.mock('../src/arcade/games/canoe-cargo/View', () => ({ CargoBoard: () => null }));
vi.mock('../src/arcade/games/scrolling/Art', () => ({ Scenery: () => null }));
vi.mock('../src/arcade/games/scrolling/Teaching', () => ({ Rehearsal: () => null }));
vi.mock('../src/arcade/games/scrolling/Board', () => ({ ScrollBoard: () => null }));
vi.mock('../src/arcade/games/rail-parade/play/Board', () => ({ ParadeBoard: () => null }));
vi.mock('../src/arcade/games/rail-parade/play/PauseMeter', () => ({ RailPauseMeter: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/Board', () => ({ CrossingBoard: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseMeter', () => ({ CrossingPauseMeter: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseExtra', () => ({ CrossingPauseExtra: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/ShowMe', () => ({ CrossingLesson: () => null }));
vi.mock('../src/arcade/games/grid/Art', () => ({ GridBackdrop: () => null }));
vi.mock('../src/arcade/action/Art', () => ({ Scene: function Scene() { return null; } }));
vi.mock('../src/arcade/action/Playfield', () => ({ BeachBoard: function BeachBoard() { return null; }, PalmBoard: () => null }));
vi.mock('../src/arcade/action/Teaching', () => ({ Demo: function Demo() { return null; }, actionInstruction: (palm: boolean, learning: boolean, together?: boolean) => `goal ${palm} ${learning} ${together}` }));

const play = arcadePlays['beach-ball'];
type Shown = { type: unknown; props: Record<string, unknown> };
const levels = [...beachLevels, 'endless' as const];
const worldOf = (level: ArcadeLevel | 'endless') => (level === 'endless' ? level : level.world);
const noop = () => {};
const saySo = () => false;
/** This is everything the entry gives the shared screen for one round, with the board as its type and its plain props. */
function entryOf(level: ArcadeLevel | 'endless') {
  return MODES.map(mode => {
    const together = mode === 'together', learning = worldOf(level) === 'learn';
    const board = play.Board({
      level, seed: 4321, helper: false, active: true, outfit: 'sunhat', scores: [], debug: false, width: 390, height: 700, overlayTop: 0,
      family: { mode, strength: 'steady', names: shownNames(mode) }, onResult: noop, onEnd: noop, onTone: noop, onSay: saySo,
    } as never) as unknown as Shown;
    const teach = (play.Teach as unknown as (p: object) => Shown)({ level, learning, together, outfit: 'sunhat', active: true });
    const { onResult: _onResult, ...props } = board.props;
    return {
      board: board.type, props,
      teach: teach.type, teachProps: teach.props,
      goal: play.goal!(level, together),
      words: play.teachingDetail!(learning, together, level),
      helper: typeof play.helperDetail === 'function' ? play.helperDetail(learning, level) : play.helperDetail,
      speech: play.speech(learning, together),
      header: [[390, 844], [844, 390], [820, 1180]].map(([width, height]) => play.headerMode!(level, { width, height, players: together ? 2 : 1 })),
      learners: play.familyLearners!(level),
      pause: (play.PauseExtra as unknown as (p: object) => unknown)({ level }) === null,
      note: level === 'endless' ? null : play.worldNote?.(level.world),
    };
  });
}

beforeEach(() => { given.on = new Set(); });

describe('worlds the switch leaves off', () => {
  it('read an empty set here, while the app ships World 1 and Free Play on', async () => {
    expect([...BEACH_3D]).toEqual([]);
    const actual = await vi.importActual<typeof import('../src/arcade/games/beach-ball/play/choose')>('../src/arcade/games/beach-ball/play/choose');
    expect([...actual.BEACH_3D]).toEqual(['w1', 'endless']);
  });

  for (const [name, on] of [['some worlds on', MIXED_3D], ['only World 1 and Free Play on', new Set(['w1', 'endless']) as BeachSwitch]] as const) {
    it(`are exactly today's game in every level, with ${name}`, () => {
      let off = 0;
      for (const level of levels) {
        given.on = new Set();
        const today = entryOf(level);
        given.on = on;
        const now = entryOf(level), tag = level === 'endless' ? level : level.id;
        if (on.has(worldOf(level))) expect(now.map(x => x.board), tag).not.toEqual(today.map(x => x.board));
        else { expect(now, tag).toEqual(today); off++; }
      }
      expect(off).toBe(levels.filter(level => !on.has(worldOf(level))).length);
      expect(off).toBeGreaterThan(0);
    });
  }
});

it('gives every world, Counting Coast and Free Play the 3D board, lesson, header and saved learners once all eight are on', () => {
  expect(new Set(ROUNDS.map(round => worldOf(round.level)))).toEqual(new Set([...worldIds, 'endless']));
  for (const level of levels) {
    given.on = new Set();
    const today = entryOf(level);
    given.on = ALL_3D;
    entryOf(level).forEach((now, k) => {
      const tag = `${level === 'endless' ? level : level.id} ${MODES[k]}`;
      expect(now.board, tag).not.toBe(today[k].board);
      expect(now.teach, tag).not.toBe(today[k].teach);
      expect(now.header, tag).toEqual(MODES[k] === 'solo' ? ['controls', 'hidden', 'controls'] : ['hidden', 'hidden', 'hidden']);
      expect([now.learners, now.pause], tag).toEqual([true, false]);
    });
  }
});
