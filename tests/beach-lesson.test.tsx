/**
 * BB1.17 (issue #285): Beach Ball's "Show me" is the real-engine lesson (play/ShowMe.tsx), solo or two-player as the
 * sheet is, with the chosen paddle design and the sheet's `active`. The lesson, its script, the beach and its effects,
 * the GL surface and three.js load only the first time the sheet draws the lesson, never with the game list.
 *
 * BB1.23 (issue #291): every level gets the 3D lesson, and Counting Coast gets its own, by twos on levels 1 to 4 and
 * by fives on levels 5 to 8.
 *
 * BB1.25 (issue #293): the 2D lesson and the switch that kept it were retired, so no level, and no level named,
 * ever shows it. With no level named the sheet shows World 1's lesson.
 */
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { describe, expect, it, vi } from 'vitest';

// These are the same mocks tests/rail-lesson-lazy.test.tsx uses for the other games, and Beach Ball's lesson is not mocked.
vi.mock('../src/arcade/games/canoe-cargo/play/Backdrop', () => ({ CargoScene: () => null }));
vi.mock('react-native', () => ({ View: 'View' }));
vi.mock('../src/arcade/games/reef-builder/View', () => ({ ReefBoard: () => null }));
vi.mock('../src/arcade/games/shell-song/View', () => ({ SongBoard: () => null }));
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
vi.mock('../src/arcade/action/Art', () => ({ Scene: () => null }));

type El = { type: unknown; props: Record<string, unknown> };

/** This lists Beach Ball's lesson modules, the GL surface and three.js, each by the path this file mocks it with and a name. */
const LESSON_MODULES = [
  ['../src/arcade/games/beach-ball/play/ShowMe', 'ShowMe'],
  ['../src/arcade/games/beach-ball/play/lesson', 'lesson'],
  ['../src/arcade/games/beach-ball/play/effects', 'effects'],
  ['../src/arcade/games/beach-ball/play/scene', 'scene'],
  ['../src/arcade/games/beach-ball/three/BeachWorld', 'BeachWorld'],
  ['../src/arcade/kit3d/GLStage', 'GLStage'],
  ['three', 'three'],
] as const;

/** This loads fresh modules in which each of Beach Ball's lesson modules records that it was loaded. */
function watchLessonModules(lesson?: (p: object) => null) {
  vi.resetModules();
  const loaded: string[] = [];
  for (const [path, name] of LESSON_MODULES) {
    vi.doMock(path, () => {
      loaded.push(name);
      return name === 'ShowMe' && lesson ? { BeachLesson: lesson } : {};
    });
  }
  return loaded;
}
const unwatch = () => { for (const [path] of LESSON_MODULES) vi.doUnmock(path); };
const teach = (level: unknown, over: Record<string, unknown> = {}) => ({ learning: false, together: false, goal: 'Goal', onTone: () => {}, outfit: 'sunhat', active: true, level, ...over });

/** Counting Coast's first four levels count by twos and its last four by fives, and everything else counts by ones. */
const countOf = (level: string) => (/^learn-[1-4]$/.test(level) ? 2 : /^learn-[5-8]$/.test(level) ? 5 : 1);

describe("Beach Ball's lesson", () => {
  it('draws the 3D lesson for every level and Free Play, with Counting Coast by twos on levels 1 to 4 and by fives on 5 to 8', async () => {
    const { beach3DLesson, BeachLessonLazy } = await import('../src/arcade/games/beach-ball/play/entry');
    const { beachLevels } = await import('../src/arcade/games/beach-ball/play/levels');
    let drawn = 0;
    for (const level of [...beachLevels, 'endless' as const]) for (const together of [false, true]) {
      const world = level === 'endless' ? level : level.world, name = `${level === 'endless' ? level : level.id} ${together}`;
      const el = beach3DLesson(teach(level, { together, learning: world === 'learn' }) as never) as unknown as El;
      drawn++;
      const lesson = el.props.children as El;
      expect(lesson.type, name).toBe(BeachLessonLazy);
      expect(lesson.props, name).toEqual({ together, countBy: countOf(level === 'endless' ? level : level.id), outfit: 'sunhat', active: true });
    }
    expect(drawn).toBe(57 * 2);
  });

  it("is the 3D lesson through the game's own Teach for every level, Free Play and no level, solo and together", async () => {
    const { arcadePlays } = await import('../src/arcade/plays');
    const { BeachLessonLazy } = await import('../src/arcade/games/beach-ball/play/entry');
    const { beachLevels } = await import('../src/arcade/games/beach-ball/play/levels');
    const Teach = arcadePlays['beach-ball'].Teach as (p: object) => El;
    for (const level of [...beachLevels, 'endless' as const, undefined]) for (const together of [false, true]) {
      const world = level === 'endless' ? level : level?.world, learning = world === 'learn', el = Teach(teach(level, { together, learning }));
      const name = `${level === undefined ? 'none' : level === 'endless' ? level : level.id} ${together}`;
      expect(el.type, name).toBe(React.Suspense);
      expect((el.props.children as El).type, name).toBe(BeachLessonLazy);
      // With no level named, the lesson is World 1's, which counts by ones.
      if (level === undefined) expect((el.props.children as El).props, name).toEqual({ together, countBy: 1, outfit: 'sunhat', active: true });
    }
  });
});

describe("Beach Ball's lesson and the game list", () => {
  it('never loads the lesson, its script, the effects, the scene, the beach, the GL surface or three.js with plays.tsx', async () => {
    const loaded = watchLessonModules();
    const { arcadePlays } = await import('../src/arcade/plays');
    expect(arcadePlays['beach-ball'].Teach).toBeTypeOf('function');
    expect(loaded).toEqual([]);
    unwatch();
  });

  it('loads the lesson the first time the sheet draws it, and not before', async () => {
    const seen: object[] = [];
    const loaded = watchLessonModules(p => { seen.push(p); return null; });
    const { beach3DLesson } = await import('../src/arcade/games/beach-ball/play/entry');
    const { beachLevel } = await import('../src/arcade/games/beach-ball/play/levels');
    const el = beach3DLesson(teach(beachLevel('w1-3'), { together: true, outfit: 'explorer', active: false }) as never);
    expect(loaded).toEqual([]);
    let tree!: TestRenderer.ReactTestRenderer;
    await act(async () => { tree = TestRenderer.create(el); });
    expect(loaded).toEqual(['ShowMe']);
    expect(seen.at(-1)).toEqual({ together: true, countBy: 1, outfit: 'explorer', active: false });
    act(() => tree.unmount());
    unwatch();
  });
});
