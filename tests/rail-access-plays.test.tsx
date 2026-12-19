/**
 * p1.09 (#218), rework 1: plays.tsx loads with only `{ View: 'View' }` for react-native, the way other
 * games' tests import it (tests/cargo-play-switch.test.ts), and with no stand-in for anything of Rail
 * Parade's Pause sheet. That piece (the arrows switch, the store and the frame meter) is not in its import
 * graph: it loads only when a 3D level's Pause sheet draws it (play/lazy.tsx). Rail Parade's two boards
 * keep the stand-ins every plays.tsx test has had since before p1.09: they draw with reanimated and GL.
 */
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { arcadePlays } from '../src/arcade/plays';
import { RAIL_3D } from '../src/arcade/games/rail-parade/play/choose';
import { LazyRailPauseExtra } from '../src/arcade/games/rail-parade/play/lazy';
import { railLevel } from '../src/arcade/games/rail-parade/engine';

vi.mock('react-native', () => ({ View: 'View' }));
// Rail Parade's two boards, as before p1.09; nothing of its Pause sheet.
vi.mock('../src/arcade/games/rail-parade/View', () => ({ RailBoard: () => null }));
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
vi.mock('../src/arcade/games/grid/Teaching', () => ({ GridTeaching: () => null }));
vi.mock('../src/arcade/action/Art', () => ({ Scene: () => null }));
vi.mock('../src/arcade/action/Teaching', () => ({ Demo: () => null, actionInstruction: () => 'Goal' }));
vi.mock('../src/arcade/action/Playfield', () => ({ BeachBoard: () => null, PalmBoard: () => null }));

// These tests start from an empty switch and add the worlds they need; afterwards the shipped worlds go back.
const served = RAIL_3D as Set<string>, shipped = [...served];
beforeEach(() => served.clear());
afterEach(() => { served.clear(); for (const w of shipped) served.add(w); });

describe('plays.tsx under a minimal react-native mock', () => {
  it('loads with no stand-in for Rail Parade\'s Pause piece, and Rail Parade\'s Pause sheet adds nothing on a switched-off level', async () => {
    const rail = arcadePlays['rail-parade'];
    expect(rail.PauseExtra).toBe(LazyRailPauseExtra);
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    let sheet!: ReactTestRenderer;
    const Extra = rail.PauseExtra!;
    await act(async () => { sheet = create(<Extra level={railLevel('w1-1')}/>); });
    expect(sheet.toJSON()).toBeNull();
    await act(async () => sheet.update(<Extra level="endless"/>));
    expect(sheet.toJSON()).toBeNull();
    await act(async () => sheet.unmount());
    vi.unstubAllGlobals();
  });
});
