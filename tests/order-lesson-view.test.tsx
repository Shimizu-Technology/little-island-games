/**
 * order p1.14 (issue #510): Tall Order's "Show me" picture, drawn.
 *
 * - **Layout.** The lesson lays out with the round's own view seam (`orderFraming`) in the "Show me" picture's box
 *   (`lessonBox`), on a phone upright, the iPad mini both ways and the web at 390 and 1280 pt, at text sizes 1 and 2:
 *   the envelope, Rio's card, the face and the finger at both ends of the tray's range all stay inside the picture, and
 *   the card never meets the envelope.
 * - **Drawn from the real round.** The beach is given the showing's own round state each frame, and the card the
 *   round's card; the finger shows while the round's finger is down. Under Reduce Motion it is one still frame.
 * - **Nothing kept.** The lesson's own modules load no save, store or progress module, and played through whole showings
 *   its round never ends (tests/order-lesson-save.test.tsx plays it on the real beach inside a store and checks the
 *   save itself).
 * - **The entry.** "Show me" on Tall Order's entry draws this lesson for the level it is shown for, with Free Play's
 *   own words.
 */
import React from 'react';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import TestRenderer, { act, type ReactTestInstance } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { lessonBox, TALL_LESSON } from '../src/arcade/lessonBox';
import { overlaps, type Box } from '../src/arcade/games/tall-order/play/framing';
import { FREE_PLAY_LESSON, lessonLength, WORLD_1_LESSON, type OrderLessonScript } from '../src/arcade/games/tall-order/play/lesson';
import { lessonThumb, orderLessonFraming } from '../src/arcade/games/tall-order/play/lessonLayout';
import { TRAY_RANGE } from '../src/arcade/games/tall-order/order/tuning';
import { orderLevels } from '../src/arcade/games/tall-order/order/levels';

const env = vi.hoisted(() => ({ width: 393, height: 852, fontScale: 1, top: 59, bottom: 34, reduced: false }));
vi.mock('react-native', () => ({
  View: 'View', Text: 'Text', Image: 'Image', Pressable: 'Pressable', ScrollView: 'ScrollView',
  StyleSheet: { create: (s: object) => s, absoluteFill: {}, flatten: (s: unknown) => (Array.isArray(s) ? Object.assign({}, ...s.flat(9).filter(Boolean)) : s) },
  Platform: { OS: 'ios', select: (o: Record<string, unknown>) => o.ios },
  useWindowDimensions: () => ({ width: env.width, height: env.height, fontScale: env.fontScale }),
  AppState: { addEventListener: () => ({ remove() {} }), currentState: 'active' },
  AccessibilityInfo: { addEventListener: () => ({ remove() {} }), isReduceMotionEnabled: async () => env.reduced },
}));
vi.mock('expo-router', () => ({ useFocusEffect: () => {} }));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: env.top, bottom: env.bottom, left: 0, right: 0 }) }));
vi.mock('../src/components/motion', () => ({ easeOut: 0, nativeDriver: true, useReducedMotion: () => env.reduced }));
vi.mock('../src/arcade/games/tall-order/play/Beach', () => ({ OrderBeach: 'OrderBeach' }));
vi.mock('../src/arcade/games/tall-order/play/Rio', () => ({ RioPicture: 'RioPicture', rioPose: () => ({ cheering: false, lift: 0 }) }));

const { OrderShowMe, showingStep, startShowing } = await import('../src/arcade/games/tall-order/play/ShowMe');

/** The views the issue names, as each is held, with their safe areas. */
const VIEWS = [
  { name: 'phone upright (iPhone 15)', width: 393, height: 852, top: 59, bottom: 34 },
  { name: 'iPad mini upright', width: 744, height: 1133, top: 24, bottom: 20 },
  { name: 'iPad mini sideways', width: 1133, height: 744, top: 24, bottom: 20 },
  { name: 'web 390', width: 390, height: 844, top: 0, bottom: 0 },
  { name: 'web 1280', width: 1280, height: 800, top: 0, bottom: 0 },
] as const;
const within = (b: Box, w: number, h: number) => b.x0 >= -1e-9 && b.y0 >= -1e-9 && b.x1 <= w + 1e-9 && b.y1 <= h + 1e-9;

describe('the lesson lays out with the round\'s view seam on every view', () => {
  for (const view of VIEWS) for (const fontScale of [1, 2]) for (const script of [WORLD_1_LESSON, FREE_PLAY_LESSON]) {
    it(`${view.name}, text ${fontScale}, ${script.name}`, () => {
      const box = lessonBox({ width: view.width, height: view.height, insets: { top: view.top, bottom: view.bottom }, fontScale }, TALL_LESSON);
      const f = orderLessonFraming(box.width, box.height, fontScale, script);
      expect(within(f.envelope, box.width, box.height), 'envelope').toBe(true);
      expect(within(f.card, box.width, box.height), 'card').toBe(true);
      expect(overlaps(f.card, f.envelope), 'card meets the envelope').toBe(false);
      for (const face of f.faces) expect(within(face.box, box.width, box.height), `face at ${face.tray}`).toBe(true);
      for (const x of [-TRAY_RANGE, 0, TRAY_RANGE]) {
        const t = lessonThumb(f, x);
        expect(within(t, box.width, box.height), `finger at ${x}`).toBe(true);
        // The finger stands on the sand under the tray's line, never up among the falling fruit or on the card.
        expect(t.y0, `finger at ${x}`).toBeGreaterThan(f.fieldTop + 0.9 * f.H);
        expect(overlaps(t, f.card)).toBe(false);
      }
      // Planted fault: laying the lesson out with the whole screen's framing puts the tray's line outside the picture.
      const screen = orderLessonFraming(view.width, view.height, fontScale, script);
      expect(screen.line > box.height || screen.envelope.x1 > box.width).toBe(true);
    });
  }
});

let root: TestRenderer.ReactTestRenderer | undefined;
const frames: FrameRequestCallback[] = [];
let now = 0;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { frames.push(cb); return frames.length; });
  vi.stubGlobal('cancelAnimationFrame', () => {});
  Object.assign(env, { width: 393, height: 852, fontScale: 1, top: 59, bottom: 34, reduced: false });
  frames.length = 0; now = 0;
});
afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = undefined;
  vi.unstubAllGlobals();
});
/** Runs `seconds` of animation frames at 60 a second. */
async function play(seconds: number) {
  for (let i = 0; i < seconds * 60; i++) {
    const next = frames.splice(0);
    now += 1000 / 60;
    await act(async () => { for (const cb of next) cb(now); });
  }
}
const hosts = (t: ReactTestInstance, id: string) => t.findAll(n => typeof n.type === 'string' && n.props.testID === id);
async function draw(node: React.ReactElement) {
  await act(async () => { root = TestRenderer.create(node); });
  return root!.root;
}

describe('the lesson, drawn', () => {
  it('gives the beach the showing\'s own round each frame, with the chosen tray, and draws the round\'s card', async () => {
    const tree = await draw(<OrderShowMe level={orderLevels[0]} outfit="explorer"/>);
    const beach = tree.findByType('OrderBeach' as never);
    expect(beach.props.design).toBe('explorer');
    expect(beach.props.state.current.level).toBe('w1-1');
    expect(beach.props.state.current.seed).toBe(WORLD_1_LESSON.seed);
    await play(3);
    // The beach reads the live round: 3 s along, the finger is sliding the tray.
    expect(beach.props.state.current.tick).toBeGreaterThan(600);
    expect(hosts(tree, 'order-lesson-thumb')).toHaveLength(1);
    expect(hosts(tree, 'order-card')).toHaveLength(1);
  });

  it('shows Free Play\'s lesson for Free Play, and its still under Reduce Motion is the bounce with the finger down', async () => {
    env.reduced = true;
    const tree = await draw(<OrderShowMe level="endless"/>);
    const s = tree.findByType('OrderBeach' as never).props.state.current;
    expect([s.level, s.tick]).toEqual(['endless', FREE_PLAY_LESSON.still]);
    expect(hosts(tree, 'order-lesson-bounce')).toHaveLength(1);
    expect(hosts(tree, 'order-lesson-thumb')).toHaveLength(1);
    await play(1);
    // A still stands still.
    expect(tree.findByType('OrderBeach' as never).props.state.current.tick).toBe(FREE_PLAY_LESSON.still);
  });

  it('starts again with a new round once a showing and its rest are over', () => {
    const script: OrderLessonScript = WORLD_1_LESSON;
    let sh = startShowing(script);
    const first = sh.round;
    for (let i = 0; i < (lessonLength(script) / 240 + 1.3) * 60; i++) sh = showingStep(sh, 1 / 60);
    expect(sh.round).not.toBe(first);
    expect(sh.round.tick).toBeLessThan(60);
  });

  it('never ends its round, and its own modules load no save, store or progress module', async () => {
    for (const own of ['lesson.ts', 'lessonLayout.ts', 'lessonEntry.tsx', 'ShowMe.tsx'].map(f => `src/arcade/games/tall-order/play/${f}`)) {
      expect(directImports(own).filter(f => /^src\/state\/|^src\/arcade\/progress\.ts$|play\/Round\.tsx$/.test(f)), own).toEqual([]);
    }
    // Planted fault: the round's own board loads the store, and would be caught.
    expect(directImports('src/arcade/games/tall-order/play/Round.tsx')).toContain('src/state/Store.tsx');
    // Played through two whole showings, the lesson's round never ends, so nothing could report a result.
    const tree = await draw(<OrderShowMe level="endless" outfit="sunhat"/>);
    const ticks: number[] = [];
    for (let i = 0; i < 2 * Math.ceil(lessonLength(FREE_PLAY_LESSON) / 240 + 1.2); i++) {
      await play(1);
      const s = tree.findByType('OrderBeach' as never).props.state.current;
      expect(s.phase).toBe('play');
      ticks.push(s.tick);
    }
    // It started again: a later showing is back near the start.
    expect(ticks.some((t, i) => i > 0 && t < ticks[i - 1])).toBe(true);
  });
});

/** The repository files one module imports at run time. */
function directImports(file: string): string[] {
  const text = readFileSync(file, 'utf8'), out: string[] = [];
  const specifiers = [...text.matchAll(/^\s*import\s+(?!type\s)(?:[^'";]*?from\s+)?['"](\.[^'"]+)['"]/gm), ...text.matchAll(/(?<!typeof )\bimport\(\s*['"](\.[^'"]+)['"]\s*\)/g)].map(m => m[1]);
  for (const spec of specifiers) {
    const base = path.posix.normalize(path.posix.join(path.posix.dirname(file), spec));
    const found = ['', '.ts', '.tsx', '/index.ts', '/index.tsx'].map(e => base + e).find(f => existsSync(f) && statSync(f).isFile());
    if (found) out.push(found);
  }
  return out;
}

describe('Tall Order\'s entry', () => {
  it('draws this lesson in "Show me" for the level it is shown for, with Free Play\'s own words', async () => {
    const { orderPlay, ORDER_TEACHING, ORDER_FREE_TEACHING } = await import('../src/arcade/games/tall-order/play/entry');
    const { LazyOrderLesson } = await import('../src/arcade/games/tall-order/play/lessonEntry');
    const el = (orderPlay.Teach as (p: object) => unknown)({ learning: false, together: false, goal: 'Goal', onTone: () => {}, outfit: 'sunhat', active: true, level: 'endless' }) as React.ReactElement<Record<string, unknown>>;
    expect(el.type).toBe(LazyOrderLesson);
    expect(el.props).toEqual({ level: 'endless', outfit: 'sunhat', active: true });
    expect(orderPlay.teachingDetail!(false, false, 'endless')).toBe(ORDER_FREE_TEACHING);
    expect(orderPlay.teachingDetail!(false, false, orderLevels[0])).toBe(ORDER_TEACHING);
    expect(ORDER_FREE_TEACHING.startsWith(ORDER_TEACHING)).toBe(true);
    expect(orderPlay.ownLesson).toBeUndefined();
  });
});
