/**
 * splash p1.08 (issue #476): Fruit Splash shipped switched off. Its finished descriptor was in the full games list and
 * its entry in the play table, for its own tests; the shelf, the games list and the routes left it out.
 *
 * splash p1.19 (issue #487): the switch-on deletes it from the off list, so this file is turned round on purpose: it is
 * in the full games list, the play table, the shelf, the games list and the playable ids. Tall Order is already on, so
 * the off list is now empty.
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

describe('Fruit Splash as it ships, switched on', () => {
  it('is out of the off list, which is now empty since Tall Order and Fruit Splash switched on', () => {
    expect([...arcadeOffIds]).toEqual([]);
    expect(playableArcade('fruit-splash')).toBe(true);
    expect(playableArcade('tall-order')).toBe(true);
  });
  it('is in the full games list, the play table, the shelf, the games list and the playable ids', async () => {
    const { allArcadeGames, arcadeGames, arcadeShelfGames } = await import('../src/arcade/registry');
    const { arcadePlays } = await import('../src/arcade/plays');
    expect(allArcadeGames.some(g => g.id === 'fruit-splash')).toBe(true);
    expect(arcadeGames.some(g => (g.id as string) === 'fruit-splash')).toBe(true);
    expect(arcadeShelfGames().some(g => (g.id as string) === 'fruit-splash')).toBe(true);
    expect(Object.keys(arcadePlays)).toContain('fruit-splash');
    const { playableArcadeIds } = await import('../src/arcade/types');
    expect(playableArcadeIds as readonly string[]).toContain('fruit-splash');
  });
});
