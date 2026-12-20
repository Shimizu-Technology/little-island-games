/**
 * p1.13: Rail Parade is the 3D parade only. Every level of every world, Clever Chicks and Endless
 * plays the new game with its own names, goals, rules version and board, and the old 2D board, its
 * off switch and its code are gone. Kept from the switch test (p1.03, p1.12): what the shipped game
 * does with every mode on.
 */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { arcadePlays } from '../src/arcade/plays';
import { railWorlds } from '../src/arcade/registry';
import { allLevelIds } from '../src/arcade/types';
import { ParadeBoard } from '../src/arcade/games/rail-parade/play/Board';
import { paradeLevel } from '../src/arcade/games/rail-parade/parade/levels';
import { paradeDetail, surfaceLabel } from '../src/arcade/games/rail-parade/play/words';

vi.mock('react-native', () => ({ View: 'View' }));
vi.mock('../src/arcade/games/reef-builder/View', () => ({ ReefBoard: () => null }));
vi.mock('../src/arcade/games/shell-song/View', () => ({ SongBoard: () => null }));
vi.mock('../src/arcade/games/canoe-cargo/Art', () => ({ CargoScene: () => null }));
vi.mock('../src/arcade/games/canoe-cargo/View', () => ({ CargoBoard: () => null }));
vi.mock('../src/arcade/games/scrolling/Art', () => ({ Scenery: () => null }));
vi.mock('../src/arcade/games/scrolling/Teaching', () => ({ Rehearsal: () => null }));
vi.mock('../src/arcade/games/scrolling/Board', () => ({ ScrollBoard: () => null }));
vi.mock('../src/arcade/games/rail-parade/play/Board', () => ({ ParadeBoard: function ParadeBoard() { return null; } }));
vi.mock('../src/arcade/games/rail-parade/play/PauseMeter', () => ({ RailPauseMeter: function RailPauseMeter() { return null; } }));
vi.mock('../src/arcade/games/crab-crossing/play/Board', () => ({ CrossingBoard: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseMeter', () => ({ CrossingPauseMeter: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseExtra', () => ({ CrossingPauseExtra: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/ShowMe', () => ({ CrossingLesson: () => null }));
vi.mock('../src/arcade/games/grid/Art', () => ({ GridBackdrop: () => null }));
vi.mock('../src/arcade/action/Art', () => ({ Scene: () => null }));
vi.mock('../src/arcade/action/Teaching', () => ({ Demo: () => null, actionInstruction: () => 'Goal' }));
vi.mock('../src/arcade/action/Playfield', () => ({ BeachBoard: () => null, PalmBoard: () => null }));

type El = { type: unknown; props: Record<string, unknown> };
const play = arcadePlays['rail-parade'];
const props = (level: unknown) => ({
  level, seed: 12345, helper: false, active: true, outfit: 'sunhat', onResult: vi.fn(), onEnd: vi.fn(), onTone: () => {}, onSay: () => false, debug: false,
  width: 390, height: 700, overlayTop: 0, family: { mode: 'solo', strength: 'gentle', names: ['Kai', 'Bibi'] }, scores: [],
});
/** Words that make Mama or Rilla the player, or promise a step limit (spec: Everything around the game). */
const OLD_PLAYER = /\bMama\b|\bRilla (walks|leads|turns|steps|runs)\b|\bsteps? or fewer\b|\bsteps?\b.*\blimit|\bmoves?\b/i;
const RAIL = 'src/arcade/games/rail-parade';

describe('Rail Parade as it ships', () => {
  it('has no off switch and no old 2D board, and lists its levels from level data only', () => {
    for (const gone of ['play/choose.ts', 'play/switch.ts', 'View.tsx', 'RailMotion.tsx', 'engine.ts', 'certified.ts', 'illustrated.ts']) expect(existsSync(`${RAIL}/${gone}`), gone).toBe(false);
    expect(readFileSync(`${RAIL}/play/allLevels.ts`, 'utf8').match(/^import .*$/gm)).toEqual([
      "import { allLevelIds } from '../../../types';",
      "import { paradeLevel, type ParadeLevel } from '../parade/levels';",
    ]);
  });

  it('plays every level of every world, Clever Chicks and Endless in 3D, by the new rules', () => {
    expect(play.levels.map(l => l.id)).toEqual(allLevelIds);
    for (const level of play.levels) {
      expect((level as unknown as { rulesVersion: number }).rulesVersion, level.id).toBe(3);
      expect(level, level.id).toBe(paradeLevel(level.id));
      expect(play.level(level.id), level.id).toBe(paradeLevel(level.id));
      expect((play.Board(props(level) as never) as unknown as El).type, level.id).toBe(ParadeBoard);
      expect(play.heroWithIslander!(level.world), level.id).toBe(true);
      expect(play.headerMode!(level, { width: 390, height: 844 } as never), level.id).toBe('overlay');
    }
    expect((play.Board(props('endless') as never) as unknown as El).type).toBe(ParadeBoard);
    expect(play.heroWithIslander!('endless')).toBe(true);
    expect(play.level('w2-3').name).toBe('Follow the leader');
    expect(play.level('w1-3').name).toBe('Follow the leader');
    // One spoken intro serves every world, as before.
    expect(play.speech(false)).toBe('arcade-rail-intro');
    expect(play.speech(true)).toBe('arcade-rail-learn');
  });

  it('never calls Mama or Rilla the player, and promises no step limit, in any line of Worlds 2 to 6', () => {
    const helper = play.helperDetail as (learning: boolean, level?: unknown) => string;
    let checked = 0;
    for (const level of play.levels.filter(l => /^w[2-6]$/.test(l.world))) {
      const world = railWorlds.find(w => w.id === level.world)!;
      const lines = [
        level.name, ...level.goals, play.goal!(level, false), play.teachingDetail!(false, false, level), helper(false, level),
        world.name, world.detail, paradeDetail(level.index * 2, 1), surfaceLabel(false),
      ];
      for (const line of lines) {
        expect(line, `${level.id}: ${line}`).not.toMatch(OLD_PLAYER);
        checked++;
      }
    }
    expect(checked).toBe(40 * 11);
  });
});
