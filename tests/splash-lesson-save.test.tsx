/**
 * splash p1.18 (issue #486): Fruit Splash's "Show me" lesson never changes the child's save, stars or basket choice.
 *
 * The lesson plays on the real 3D lagoon (LessonLagoon.tsx and LagoonWorld, with only the GL surface stood in for),
 * inside a store whose every action is counted. Through whole showings of both lessons, with the lagoon drawing each
 * frame, the lesson asks the store only for the saved Islander look, calls no store action, and the save it was given
 * (stars, best and the chosen basket included) is the same, value for value, afterwards. Nothing of the round's Little
 * Island Dev frame meter is made or counted into. Under Reduce Motion the real lagoon's GL surface is told to stop after
 * its still, and the shared loop asks for no frame.
 */
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { emptySave, type Save } from '../src/state/validation';
import { emptyArcade, emptyArcadeLearner, emptyGameProgress } from '../src/arcade/progress';
import { addLearner, selectLearner } from '../src/learn/learners';
import { FREE_PLAY_LESSON, lessonLength, WORLD_1_LESSON } from '../src/arcade/games/fruit-splash/play/lesson';
import { splashLevels } from '../src/arcade/games/fruit-splash/splash/levels';

type GLFrame = (renderer: unknown, w: number, h: number, dt: number) => void;
const runtime = vi.hoisted(() => ({ gl: null as null | { onFrame: GLFrame; active: boolean }, save: null as unknown, reads: 0, actions: [] as string[], meter: 0, renders: 0, reduced: false }));
vi.mock('react-native', () => ({
  View: 'View', Text: 'Text', useWindowDimensions: () => ({ width: 852, height: 393, fontScale: 1 }),
  AppState: { addEventListener: () => ({ remove() {} }) }, Platform: { OS: 'ios', select: (o: Record<string, unknown>) => o.ios },
}));
vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle', Ellipse: 'ellipse', Rect: 'rect' }));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 21, left: 59, right: 59 }) }));
vi.mock('expo-router', () => ({ useFocusEffect: () => {} }));
vi.mock('expo-constants', () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => runtime.reduced }));
// Little Island Dev's frame meter is on: any clock made, frame counted or tally read is recorded.
vi.mock('../src/arcade/games/fruit-splash/play/meter', () => ({
  showFrameMeter: () => { runtime.meter++; return true; },
  FrameClock: class { constructor() { runtime.meter++; } frame() { runtime.meter++; } },
  splashTally: () => { runtime.meter++; return {}; },
  resetSplashTally: () => { runtime.meter++; },
}));
vi.mock('../src/arcade/kit3d/GLStage', () => ({ GLStage: (p: { onFrame: GLFrame; active: boolean }) => { runtime.gl = p; return null; } }));
// The store: its save is read through a counter, and every other member is an action that is recorded if called.
vi.mock('../src/state/Store', () => ({
  useStore: () => new Proxy({}, {
    get: (_t, key) => {
      if (key === 'save') { runtime.reads++; return runtime.save; }
      return (..._args: unknown[]) => { runtime.actions.push(String(key)); };
    },
  }),
}));

const { SplashShowMe } = await import('../src/arcade/games/fruit-splash/play/ShowMe');

/** A save with a child who has Fruit Splash stars, a best and the Coral weave basket chosen. */
function savedWithFruitSplash(): Save {
  const learning = selectLearner(addLearner(undefined, 'Tester', 'tester'), 'tester');
  const arcade = { ...emptyArcade(), people: { tester: { ...emptyArcadeLearner(), games: { 'fruit-splash': { ...emptyGameProgress(), stars: { 'w1-1': 3, 'w1-2': 2 }, best: 41, outfit: 'sunhat', unlockedOutfits: ['island', 'sunhat'] } } } } };
  return JSON.parse(JSON.stringify({ ...emptySave(), learning, arcade }));
}

let root: TestRenderer.ReactTestRenderer | undefined;
const frames: FrameRequestCallback[] = [];
let now = 0;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { frames.push(cb); return frames.length; });
  vi.stubGlobal('cancelAnimationFrame', () => {});
  frames.length = 0; now = 0;
  Object.assign(runtime, { gl: null, save: savedWithFruitSplash(), reads: 0, actions: [], meter: 0, renders: 0, reduced: false });
});
afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = undefined;
  vi.unstubAllGlobals();
});

it.each([['World 1', splashLevels[0], WORLD_1_LESSON], ['Free Play', 'endless', FREE_PLAY_LESSON]] as const)('%s: whole showings on the real lagoon call no store action, meter nothing and leave the save as it was', async (_name, level, script) => {
  const before = JSON.stringify(runtime.save);
  await act(async () => { root = TestRenderer.create(<SplashShowMe level={level} outfit="sunhat"/>); });
  const renderer = { render: () => { runtime.renders++; }, info: { render: { calls: 0, triangles: 0 } }, localClippingEnabled: false, autoClear: true, clearDepth: () => {} };
  const seconds = 2 * (lessonLength(script) / 240 + 1.2);
  for (let i = 0; i < seconds * 60; i++) {
    const next = frames.splice(0);
    now += 1000 / 60;
    await act(async () => { for (const cb of next) cb(now); });
    // The lagoon draws the lesson's round each frame, as in play.
    runtime.gl!.onFrame(renderer, 484, 194, 1 / 60);
  }
  expect(runtime.renders).toBeGreaterThan(seconds * 60);
  expect(runtime.actions).toEqual([]);
  // Nothing of the round's frame meter on the Pause sheet is made, read or counted into.
  expect(runtime.meter).toBe(0);
  // The store was asked only for the save, to read the child's look.
  expect(runtime.reads).toBeGreaterThan(0);
  expect(JSON.stringify(runtime.save)).toBe(before);
  expect((runtime.save as { arcade: { people: Record<string, { games: Record<string, { stars: object; outfit: string; best: number }> }> } }).arcade.people.tester.games['fruit-splash']).toMatchObject({ stars: { 'w1-1': 3, 'w1-2': 2 }, best: 41, outfit: 'sunhat' });
});

it('planted fault: a lesson that metered its frames as the board does would be counted here', async () => {
  const meter = await import('../src/arcade/games/fruit-splash/play/meter');
  new meter.FrameClock().frame(0, true, meter.splashTally());
  expect(runtime.meter).toBe(3);
});

it('under Reduce Motion the real lagoon\'s GL surface draws its still and stops, and the shared loop asks for no frame', async () => {
  runtime.reduced = true;
  await act(async () => { root = TestRenderer.create(<SplashShowMe level={splashLevels[0]} outfit="sunhat"/>); });
  expect(runtime.gl!.active).toBe(false);
  expect(frames).toHaveLength(0);
  // Planted fault's mirror: the same lesson moving keeps its surface drawing.
  await act(async () => root!.unmount());
  runtime.reduced = false;
  await act(async () => { root = TestRenderer.create(<SplashShowMe level={splashLevels[0]} outfit="sunhat"/>); });
  expect(runtime.gl!.active).toBe(true);
});
