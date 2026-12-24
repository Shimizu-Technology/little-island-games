/**
 * order p1.14 (issue #510): Tall Order's "Show me" lesson never changes the child's save, stars or tray choice.
 *
 * The lesson plays on the real 3D beach (Beach.tsx and StandWorld, with only the GL surface stood in for), inside a
 * store whose every action is counted. Through whole showings of both lessons, with the beach drawing each frame, the
 * lesson asks the store only for the saved Islander look, calls no store action, and the save it was given (stars,
 * best and the chosen tray included) is the same, value for value, afterwards. Its frames never count into the round's
 * Little Island Dev frame meter, which a round's own beach does count into.
 */
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { emptySave, type Save } from '../src/state/validation';
import { emptyArcade, emptyArcadeLearner, emptyGameProgress } from '../src/arcade/progress';
import { addLearner, selectLearner } from '../src/learn/learners';
import { FREE_PLAY_LESSON, lessonLength, WORLD_1_LESSON } from '../src/arcade/games/tall-order/play/lesson';
import { orderLevels } from '../src/arcade/games/tall-order/order/levels';

type GLFrame = (renderer: unknown, w: number, h: number, dt: number) => void;
const runtime = vi.hoisted(() => ({ gl: null as null | { onFrame: GLFrame }, save: null as unknown, reads: 0, actions: [] as string[], metered: 0 }));
vi.mock('react-native', () => ({
  View: 'View', Text: 'Text', useWindowDimensions: () => ({ width: 393, height: 852, fontScale: 1 }),
  AppState: { addEventListener: () => ({ remove() {} }) }, Platform: { OS: 'ios', select: (o: Record<string, unknown>) => o.ios },
}));
vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle', Ellipse: 'ellipse', Rect: 'rect' }));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 59, bottom: 34, left: 0, right: 0 }) }));
vi.mock('expo-router', () => ({ useFocusEffect: () => {} }));
vi.mock('expo-constants', () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => false }));
// Little Island Dev's frame meter is on, and every frame counted into the round's tally is recorded.
vi.mock('../src/arcade/games/tall-order/play/meter', () => ({
  showFrameMeter: () => true,
  FrameClock: class { frame() { runtime.metered++; } },
  orderTally: () => ({}),
}));
vi.mock('../src/arcade/kit3d/GLStage', () => ({ GLStage: (p: { onFrame: GLFrame }) => { runtime.gl = p; return null; } }));
vi.mock('../src/arcade/games/tall-order/play/Rio', () => ({ RioPicture: 'RioPicture', rioPose: () => ({ cheering: false, lift: 0 }) }));
// The store: its save is read through a counter, and every other member is an action that is recorded if called.
vi.mock('../src/state/Store', () => ({
  useStore: () => new Proxy({}, {
    get: (_t, key) => {
      if (key === 'save') { runtime.reads++; return runtime.save; }
      return (..._args: unknown[]) => { runtime.actions.push(String(key)); };
    },
  }),
}));

const { OrderShowMe } = await import('../src/arcade/games/tall-order/play/ShowMe');
const { OrderBeach } = await import('../src/arcade/games/tall-order/play/Beach');
const { createOrder } = await import('../src/arcade/games/tall-order/order/engine');

/** A save with a child who has Tall Order stars, a best and the Berry weave tray chosen. */
function savedWithTallOrder(): Save {
  const learning = selectLearner(addLearner(undefined, 'Tester', 'tester'), 'tester');
  const arcade = { ...emptyArcade(), people: { tester: { ...emptyArcadeLearner(), games: { 'tall-order': { ...emptyGameProgress(), stars: { 'w1-1': 3, 'w1-2': 2 }, best: 120, outfit: 'sunhat', unlockedOutfits: ['island', 'sunhat'] } } } } };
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
  Object.assign(runtime, { gl: null, save: savedWithTallOrder(), reads: 0, actions: [], metered: 0 });
});
afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = undefined;
  vi.unstubAllGlobals();
});

it.each([['World 1', orderLevels[0], WORLD_1_LESSON], ['Free Play', 'endless', FREE_PLAY_LESSON]] as const)('%s: whole showings on the real beach call no store action and leave the save as it was', async (_name, level, script) => {
  const before = JSON.stringify(runtime.save);
  await act(async () => { root = TestRenderer.create(<OrderShowMe level={level} outfit="sunhat"/>); });
  const renderer = { render: () => {}, info: { render: { calls: 0, triangles: 0 } } };
  const seconds = 2 * (lessonLength(script) / 240 + 1.2);
  for (let i = 0; i < seconds * 60; i++) {
    const next = frames.splice(0);
    now += 1000 / 60;
    await act(async () => { for (const cb of next) cb(now); });
    // The beach draws the lesson's round each frame, as in play.
    runtime.gl!.onFrame(renderer, 314, 419, 1 / 60);
  }
  expect(runtime.actions).toEqual([]);
  // Its frames never count into the round's frame meter on the Pause sheet.
  expect(runtime.metered).toBe(0);
  // The store was asked only for the save, to read the child's look.
  expect(runtime.reads).toBeGreaterThan(0);
  expect(JSON.stringify(runtime.save)).toBe(before);
  expect((runtime.save as { arcade: { people: Record<string, { games: Record<string, { stars: object; outfit: string }> }> } }).arcade.people.tester.games['tall-order']).toMatchObject({ stars: { 'w1-1': 3, 'w1-2': 2 }, best: 120, outfit: 'sunhat' });
});

it('a round\'s own beach still counts its frames into the frame meter, so the lesson\'s zero is not the meter being off', async () => {
  const state = { current: createOrder(orderLevels[0], 1, false) };
  const framing = { width: 314, height: 419, H: 100, middle: 157, line: 380 } as never;
  await act(async () => { root = TestRenderer.create(<OrderBeach state={state} framing={framing} active/>); });
  runtime.gl!.onFrame({ render: () => {}, info: { render: { calls: 0, triangles: 0 } } }, 314, 419, 1 / 60);
  expect(runtime.metered).toBe(1);
});
