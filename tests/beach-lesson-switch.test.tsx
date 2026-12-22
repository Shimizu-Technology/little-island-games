/**
 * BB1.17 (issue #285): Beach Ball's "Show me" follows the 3D switch. A level the switch plays in 3D gets the
 * real-engine lesson (play/ShowMe.tsx), solo or two-player as the sheet is, with the chosen paddle design and the
 * sheet's `active`; every other level, and no level, keeps today's 2D `Demo` exactly. The exported BEACH_3D holds
 * `{ "w1", "endless" }`, the Stage 2 checkpoint (BB1.19), and this file also passes its own switches. The lesson, its script,
 * the beach and its effects, the GL surface and three.js load only the first time the sheet draws the lesson, never
 * with the game list.
 *
 * BB1.23 (issue #291): with all eight entries every level gets the 3D lesson, and Counting Coast gets its own, by twos
 * on levels 1 to 4 and by fives on levels 5 to 8. A mixed set leaves the levels it doesn't hold on the 2D `Demo`.
 */
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { describe, expect, it, vi } from 'vitest';
import { worldIds, type WorldId } from '../src/arcade/types';

// The same mocks tests/rail-lesson-lazy.test.tsx uses for the other games, and nothing for Beach Ball's lesson.
vi.mock('react-native', () => ({ View: 'View' }));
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
vi.mock('../src/arcade/action/Art', () => ({ Scene: () => null }));
vi.mock('../src/arcade/action/Teaching', () => ({ Demo: function Demo() { return null; }, actionInstruction: () => 'Goal' }));
vi.mock('../src/arcade/action/Playfield', () => ({ BeachBoard: () => null, PalmBoard: () => null }));

type El = { type: unknown; props: Record<string, unknown> };
const STAGE_2 = new Set(['w1', 'endless'] as const);

/** Beach Ball's lesson modules, the GL surface and three.js, by the path this file mocks them with, and a name for each. */
const LESSON_MODULES = [
  ['../src/arcade/games/beach-ball/play/ShowMe', 'ShowMe'],
  ['../src/arcade/games/beach-ball/play/lesson', 'lesson'],
  ['../src/arcade/games/beach-ball/play/effects', 'effects'],
  ['../src/arcade/games/beach-ball/play/scene', 'scene'],
  ['../src/arcade/games/beach-ball/three/BeachWorld', 'BeachWorld'],
  ['../src/arcade/kit3d/GLStage', 'GLStage'],
  ['three', 'three'],
] as const;

/** Fresh modules in which each of Beach Ball's lesson modules records that it was loaded. */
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

describe("Beach Ball's lesson under the Stage 2 switch", () => {
  it('draws the real-engine lesson for World 1 and Free Play, solo and together, with the design and active passed through', async () => {
    const { beach3DLesson, BeachLessonLazy } = await import('../src/arcade/games/beach-ball/play/entry');
    const { beachLevels } = await import('../src/arcade/games/beach-ball/engine');
    const on = [...beachLevels.filter(l => l.world === 'w1'), 'endless' as const];
    expect(on).toHaveLength(9);
    for (const level of on) for (const together of [false, true]) for (const active of [true, false]) {
      const el = beach3DLesson(teach(level, { together, active, outfit: 'starlight' }) as never, STAGE_2) as unknown as El;
      const name = `${level === 'endless' ? level : level.id} ${together} ${active}`;
      expect(el, name).not.toBeNull();
      expect(el.type, name).toBe(React.Suspense);
      const lesson = el.props.children as El;
      expect(lesson.type, name).toBe(BeachLessonLazy);
      expect(lesson.props, name).toEqual({ together, countBy: 1, outfit: 'starlight', active });
    }
  });

  it("keeps today's lesson for Worlds 2 to 6, Counting Coast and no level", async () => {
    const { beach3DLesson } = await import('../src/arcade/games/beach-ball/play/entry');
    const { beachLevels } = await import('../src/arcade/games/beach-ball/engine');
    const off = beachLevels.filter(l => l.world !== 'w1');
    expect(off).toHaveLength(48);
    for (const level of off) for (const together of [false, true]) expect(beach3DLesson(teach(level, { together }) as never, STAGE_2), level.id).toBeNull();
    expect(beach3DLesson(teach(undefined) as never, STAGE_2)).toBeNull();
  });
});

describe("Beach Ball's lesson with every world on, and with a mixed set", () => {
  const ALL: ReadonlySet<WorldId | 'endless'> = new Set([...worldIds, 'endless' as const]);
  const MIXED: ReadonlySet<WorldId | 'endless'> = new Set(['w3', 'learn'] as const);

  /** Counting Coast's first four levels count by twos and its last four by fives, and everything else counts by ones. */
  const countOf = (level: string) => (/^learn-[1-4]$/.test(level) ? 2 : /^learn-[5-8]$/.test(level) ? 5 : 1);

  it('draws the 3D lesson for exactly the levels the set holds, with Counting Coast by twos on levels 1 to 4 and by fives on 5 to 8', async () => {
    const { beach3DLesson, BeachLessonLazy } = await import('../src/arcade/games/beach-ball/play/entry');
    const { beachLevels } = await import('../src/arcade/games/beach-ball/engine');
    expect(ALL.size).toBe(8);
    for (const [on, want] of [[ALL, 57], [MIXED, 16]] as const) {
      let drawn = 0;
      for (const level of [...beachLevels, 'endless' as const]) for (const together of [false, true]) {
        const world = level === 'endless' ? level : level.world, name = `${level === 'endless' ? level : level.id} ${together}`;
        const el = beach3DLesson(teach(level, { together, learning: world === 'learn' }) as never, on) as unknown as El | null;
        if (!on.has(world)) { expect(el, name).toBeNull(); continue; }
        drawn++;
        const lesson = el!.props.children as El;
        expect(lesson.type, name).toBe(BeachLessonLazy);
        expect(lesson.props, name).toEqual({ together, countBy: countOf(level === 'endless' ? level : level.id), outfit: 'sunhat', active: true });
      }
      expect(drawn).toBe(want * 2);
      expect(beach3DLesson(teach(undefined) as never, on)).toBeNull();
    }
  });

  it("keeps the 2D Demo, through the game's own Teach, for the levels a mixed set leaves off", async () => {
    vi.resetModules();
    const { BEACH_3D } = await import('../src/arcade/games/beach-ball/play/choose');
    const { arcadePlays } = await import('../src/arcade/plays');
    const { Demo } = await import('../src/arcade/action/Teaching');
    const { beachLevels } = await import('../src/arcade/games/beach-ball/engine');
    const served = BEACH_3D as Set<string>, shipped = [...served], Teach = arcadePlays['beach-ball'].Teach as (p: object) => El;
    served.clear();
    for (const world of MIXED) served.add(world);
    try {
      for (const level of [...beachLevels, 'endless' as const, undefined]) {
        const world = level === 'endless' ? level : level?.world, learning = world === 'learn', el = Teach(teach(level, { learning }));
        if (world && MIXED.has(world)) expect(el.type, world).toBe(React.Suspense);
        else {
          expect(el.type, world).toBe(Demo);
          expect(el.props, world).toEqual({ palm: false, learning });
        }
      }
    } finally {
      // The shipped switch is put back exactly as it was, so later tests read what the app ships.
      served.clear();
      for (const mode of shipped) served.add(mode);
    }
  });
});

describe("Beach Ball's lesson with an empty switch", () => {
  it("is today's 2D Demo, with today's props, for every level, Free Play and no level, solo and together", async () => {
    const { BEACH_3D } = await import('../src/arcade/games/beach-ball/play/choose');
    const { beach3DLesson } = await import('../src/arcade/games/beach-ball/play/entry');
    const { arcadePlays } = await import('../src/arcade/plays');
    const { Demo } = await import('../src/arcade/action/Teaching');
    const { beachLevels } = await import('../src/arcade/games/beach-ball/engine');
    const served = BEACH_3D as Set<string>, shipped = [...served];
    expect(shipped).toEqual(['w1', 'endless']);
    served.clear();
    try {
      const Teach = arcadePlays['beach-ball'].Teach as (p: object) => El;
      for (const level of [...beachLevels, 'endless' as const, undefined]) for (const together of [false, true]) for (const learning of [false, true]) {
        const name = `${level === undefined ? 'none' : level === 'endless' ? level : level.id} ${together} ${learning}`;
        expect(beach3DLesson(teach(level, { together, learning }) as never), name).toBeNull();
        const el = Teach(teach(level, { together, learning }));
        expect(el.type, name).toBe(Demo);
        expect(el.props, name).toEqual({ palm: false, learning });
      }
    } finally {
      // The shipped switch is put back exactly as it was, so later tests read what the app ships.
      for (const mode of shipped) served.add(mode);
    }
  });

  it("is the 3D lesson for World 1 and Free Play with the shipped checkpoint switch, and today's Demo everywhere else", async () => {
    const { BEACH_3D } = await import('../src/arcade/games/beach-ball/play/choose');
    const { arcadePlays } = await import('../src/arcade/plays');
    const { Demo } = await import('../src/arcade/action/Teaching');
    const { beachLevels } = await import('../src/arcade/games/beach-ball/engine');
    expect([...BEACH_3D]).toEqual(['w1', 'endless']);
    const Teach = arcadePlays['beach-ball'].Teach as (p: object) => El;
    for (const level of [...beachLevels, 'endless' as const, undefined]) for (const together of [false, true]) {
      const world = level === 'endless' ? level : level?.world, learning = world === 'learn', el = Teach(teach(level, { together, learning }));
      const name = `${level === undefined ? 'none' : level === 'endless' ? level : level.id} ${together}`;
      if (world === 'w1' || world === 'endless') expect(el.type, name).toBe(React.Suspense);
      else {
        expect(el.type, name).toBe(Demo);
        expect(el.props, name).toEqual({ palm: false, learning });
      }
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
    const { beachLevel } = await import('../src/arcade/games/beach-ball/engine');
    const el = beach3DLesson(teach(beachLevel('w1-3'), { together: true, outfit: 'explorer', active: false }) as never, STAGE_2)!;
    expect(loaded).toEqual([]);
    let tree!: TestRenderer.ReactTestRenderer;
    await act(async () => { tree = TestRenderer.create(el); });
    expect(loaded).toEqual(['ShowMe']);
    expect(seen.at(-1)).toEqual({ together: true, countBy: 1, outfit: 'explorer', active: false });
    act(() => tree.unmount());
    unwatch();
  });
});
