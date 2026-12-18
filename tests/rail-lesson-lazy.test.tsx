/**
 * p1.08 (issue #217): Rail Parade's 3D "Show me" stays out of the game list's load. plays.tsx loads
 * with the same minimal react-native mock other games' tests use and no Rail lesson stand-ins, and
 * loading it never touches the lesson (ShowMe.tsx), its script (lesson.ts), the garden scene or the
 * motion helpers. The lesson module loads the first time the sheet draws it, with the outfit and
 * active passed through.
 */
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { describe, expect, it, vi } from 'vitest';

// The same mocks tests/cargo-play-switch.test.ts uses for the other games, and nothing for Rail's lesson.
vi.mock('react-native', () => ({ View: 'View' }));
vi.mock('../src/arcade/games/reef-builder/View', () => ({ ReefBoard: () => null }));
vi.mock('../src/arcade/games/shell-song/View', () => ({ SongBoard: () => null }));
vi.mock('../src/arcade/games/canoe-cargo/Art', () => ({ CargoScene: () => null }));
vi.mock('../src/arcade/games/canoe-cargo/View', () => ({ CargoBoard: function CargoBoard() { return null; } }));
vi.mock('../src/arcade/games/scrolling/Art', () => ({ Scenery: () => null }));
vi.mock('../src/arcade/games/scrolling/Teaching', () => ({ Rehearsal: () => null }));
vi.mock('../src/arcade/games/scrolling/Board', () => ({ ScrollBoard: () => null }));
vi.mock('../src/arcade/games/rail-parade/View', () => ({ RailBoard: () => null }));
vi.mock('../src/arcade/games/rail-parade/play/Board', () => ({ ParadeBoard: () => null }));
vi.mock('../src/arcade/games/rail-parade/play/PauseMeter', () => ({ RailPauseMeter: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/Board', () => ({ CrossingBoard: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseMeter', () => ({ CrossingPauseMeter: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseExtra', () => ({ CrossingPauseExtra: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/ShowMe', () => ({ CrossingLesson: () => null }));
vi.mock('../src/arcade/games/grid/Art', () => ({ GridBackdrop: () => null }));
vi.mock('../src/arcade/games/grid/Teaching', () => ({ GridTeaching: () => null }));
vi.mock('../src/arcade/action/Art', () => ({ Scene: () => null }));
vi.mock('../src/arcade/action/Teaching', () => ({ Demo: () => null, actionInstruction: () => 'Goal' }));
vi.mock('../src/arcade/action/Playfield', () => ({ BeachBoard: () => null, PalmBoard: () => null }));

/** Rail's lesson modules, by the path this file mocks them with, and a name for each. */
const LESSON_MODULES = [
  ['../src/arcade/games/rail-parade/play/ShowMe', 'ShowMe'],
  ['../src/arcade/games/rail-parade/play/lesson', 'lesson'],
  ['../src/arcade/games/rail-parade/play/scene', 'scene'],
  ['../src/components/motion', 'motion'],
] as const;

/** Fresh modules in which each of Rail's lesson modules records that it was loaded. */
function watchLessonModules(lesson?: (p: object) => null) {
  vi.resetModules();
  const loaded: string[] = [];
  for (const [path, name] of LESSON_MODULES) {
    vi.doMock(path, () => {
      loaded.push(name);
      return name === 'ShowMe' && lesson ? { ParadeLesson: lesson } : {};
    });
  }
  return loaded;
}

describe("Rail Parade's lesson and the game list", () => {
  it('lets plays.tsx load with the minimal react-native mock and no Rail lesson stand-ins', async () => {
    const { arcadePlays } = await import('../src/arcade/plays');
    expect(arcadePlays['rail-parade'].Teach).toBeTypeOf('function');
  });

  it('never loads the lesson, its script, the garden scene or the motion helpers with plays.tsx', async () => {
    const loaded = watchLessonModules();
    const { arcadePlays } = await import('../src/arcade/plays');
    expect(arcadePlays['rail-parade']).toBeDefined();
    expect(loaded).toEqual([]);
    for (const [path] of LESSON_MODULES) vi.doUnmock(path);
  });

  it('loads the lesson the first time the sheet draws it, with the outfit and active passed through', async () => {
    const seen: object[] = [];
    const loaded = watchLessonModules(p => { seen.push(p); return null; });
    const { LazyParadeLesson } = await import('../src/arcade/games/rail-parade/play/lazy');
    expect(loaded).toEqual([]);
    let tree!: TestRenderer.ReactTestRenderer;
    await act(async () => { tree = TestRenderer.create(<LazyParadeLesson outfit="starlight" active={false}/>); });
    expect(loaded).toEqual(['ShowMe']);
    expect(seen.at(-1)).toEqual({ outfit: 'starlight', active: false });
    act(() => tree.unmount());
    for (const [path] of LESSON_MODULES) vi.doUnmock(path);
  });
});
