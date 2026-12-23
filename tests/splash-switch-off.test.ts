/**
 * splash p1.08 (issue #476): as it ships, Fruit Splash stays switched off. Its finished descriptor is in the full
 * games list for its own tests, and nothing lists or plays it.
 */
import { describe, expect, it, vi } from 'vitest';
import { arcadeOffIds, playableArcade } from '../src/arcade/types';

vi.mock('../src/arcade/games/canoe-cargo/play/Backdrop', () => ({ CargoScene: () => null }));
vi.mock('react-native', () => ({ View: () => null }));
vi.mock('../src/arcade/games/reef-builder/View', () => ({ ReefBoard: () => null }));
vi.mock('../src/arcade/games/shell-song/View', () => ({ SongBoard: () => null }));
vi.mock('../src/arcade/games/scrolling/Art', () => ({ Scenery: () => null }));
vi.mock('../src/arcade/games/scrolling/Teaching', () => ({ Rehearsal: () => null }));
vi.mock('../src/arcade/games/scrolling/Board', () => ({ ScrollBoard: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/Board', () => ({ CrossingBoard: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseMeter', () => ({ CrossingPauseMeter: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseExtra', () => ({ CrossingPauseExtra: () => null }));
vi.mock('../src/arcade/games/rail-parade/play/Board', () => ({ ParadeBoard: () => null }));
vi.mock('../src/arcade/games/rail-parade/play/PauseMeter', () => ({ RailPauseMeter: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/ShowMe', () => ({ CrossingLesson: () => null }));
vi.mock('../src/arcade/games/grid/Art', () => ({ GridBackdrop: () => null }));
vi.mock('../src/arcade/action/Art', () => ({ Scene: () => null }));
vi.mock('../src/arcade/action/Teaching', () => ({ Demo: () => null, actionInstruction: () => 'Goal' }));
vi.mock('../src/arcade/action/Playfield', () => ({ BeachBoard: () => null }));

describe('Fruit Splash as it ships', () => {
  it('keeps both new games in the off list', () => {
    expect([...arcadeOffIds]).toEqual(['fruit-splash', 'tall-order']);
    expect(playableArcade('fruit-splash')).toBe(false);
  });
  it('is in the full games list only; the shelf and the play table leave it out', async () => {
    const { allArcadeGames, arcadeGames, arcadeShelfGames } = await import('../src/arcade/registry');
    const { arcadePlays } = await import('../src/arcade/plays');
    expect(allArcadeGames.some(g => g.id === 'fruit-splash')).toBe(true);
    expect(arcadeGames.some(g => (g.id as string) === 'fruit-splash')).toBe(false);
    expect(arcadeShelfGames().some(g => (g.id as string) === 'fruit-splash')).toBe(false);
    expect(Object.keys(arcadePlays)).not.toContain('fruit-splash');
  });
});
