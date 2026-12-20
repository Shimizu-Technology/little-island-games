/**
 * p1.09 (#218), rework 1: plays.tsx loads with only `{ View: 'View' }` for react-native, the way other
 * games' tests import it (tests/cargo-play-switch.test.ts), and with no stand-in for anything of Rail
 * Parade's Pause sheet. That piece (the arrows switch, the store and the frame meter) is not in its import
 * graph: it loads only when a Pause sheet draws it (play/lazy.tsx). Rail Parade's board keeps the
 * stand-in every plays.tsx test has had since before p1.09: it draws with GL.
 */
import { describe, expect, it, vi } from 'vitest';
import { arcadePlays } from '../src/arcade/plays';
import { LazyRailPauseExtra } from '../src/arcade/games/rail-parade/play/lazy';

vi.mock('react-native', () => ({ View: 'View' }));
// Rail Parade's board, as before p1.09; nothing of its Pause sheet.
vi.mock('../src/arcade/games/rail-parade/play/Board', () => ({ ParadeBoard: () => null }));
// Other games' boards and art.
vi.mock('../src/arcade/games/reef-builder/View', () => ({ ReefBoard: () => null }));
vi.mock('../src/arcade/games/shell-song/View', () => ({ SongBoard: () => null }));
vi.mock('../src/arcade/games/canoe-cargo/Art', () => ({ CargoScene: () => null }));
vi.mock('../src/arcade/games/canoe-cargo/View', () => ({ CargoBoard: () => null }));
vi.mock('../src/arcade/games/scrolling/Art', () => ({ Scenery: () => null }));
vi.mock('../src/arcade/games/scrolling/Teaching', () => ({ Rehearsal: () => null }));
vi.mock('../src/arcade/games/scrolling/Board', () => ({ ScrollBoard: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/Board', () => ({ CrossingBoard: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseMeter', () => ({ CrossingPauseMeter: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseExtra', () => ({ CrossingPauseExtra: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/ShowMe', () => ({ CrossingLesson: () => null }));
vi.mock('../src/arcade/games/grid/Art', () => ({ GridBackdrop: () => null }));
vi.mock('../src/arcade/action/Art', () => ({ Scene: () => null }));
vi.mock('../src/arcade/action/Teaching', () => ({ Demo: () => null, actionInstruction: () => 'Goal' }));
vi.mock('../src/arcade/action/Playfield', () => ({ BeachBoard: () => null, PalmBoard: () => null }));

describe('plays.tsx under a minimal react-native mock', () => {
  it('loads with no stand-in for Rail Parade\'s Pause piece, which it reaches only through the lazy piece', () => {
    expect(arcadePlays['rail-parade'].PauseExtra).toBe(LazyRailPauseExtra);
  });
});
