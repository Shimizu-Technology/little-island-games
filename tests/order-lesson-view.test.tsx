/**
 * order p1.14 (issue #510): Tall Order's "Show me" picture, drawn.
 *
 * - **Layout.** The lesson lays out with the round's own view seam (`orderFraming`) in the "Show me" picture's box
 *   (`lessonBox`), on a phone upright, the iPad mini both ways and the web at 390 and 1280 pt, at text sizes 1 and 2:
 *   the envelope, Rio's card, the face and the finger at both ends of the tray's range all stay inside the picture, and
 *   the card never meets the envelope.
 * - **Drawn from the real round.** The beach is given the showing's own round state each frame, and the card the
 *   round's card; the finger shows while the round's finger is down. Under Reduce Motion it is one still frame, with
 *   no frame ticking, and Reduce Motion is followed live. A new level or tray starts a new showing; while not active
 *   there is no GL surface. It is one picture for VoiceOver, and its frames stay out of the round's frame meter.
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
import { w1LandingX } from '../src/arcade/games/tall-order/order/plan';
import { cardParts } from '../src/arcade/games/tall-order/order/orders';

const env = vi.hoisted(() => ({ width: 393, height: 852, fontScale: 1, top: 59, bottom: 34, reduced: false }));
// Reduce Motion as the app's hook follows it: read on each render, and changed later by the system (`setReduced`).
const motion = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  return { listeners, subscribe: (l: () => void) => { listeners.add(l); return () => listeners.delete(l); } };
});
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
vi.mock('../src/components/motion', async () => {
  const { useSyncExternalStore } = await import('react');
  return { easeOut: 0, nativeDriver: true, useReducedMotion: () => useSyncExternalStore(motion.subscribe, () => env.reduced) };
});
vi.mock('../src/arcade/games/tall-order/play/Beach', () => ({ OrderBeach: 'OrderBeach' }));
vi.mock('../src/arcade/games/tall-order/play/Rio', () => ({ RioPicture: 'RioPicture', rioPose: () => ({ cheering: false, lift: 0 }) }));

const { OrderShowMe, orderLessonLabel, showingStep, startShowing } = await import('../src/arcade/games/tall-order/play/ShowMe');
/** The system's Reduce Motion setting changes after the lesson is drawn, as it arrives on a device. */
async function setReduced(on: boolean) {
  env.reduced = on;
  await act(async () => { for (const l of [...motion.listeners]) l(); });
}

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
    // The lesson's card draws each kind's own picture with its count under it, as the round's does (order p1.16).
    const kinds = cardParts(beach.props.state.current.card).map(p => p.kind);
    expect(kinds.map(k => hosts(tree, `order-card-fruit-${k}`).length)).toEqual(kinds.map(() => 1));
    expect(hosts(tree, 'order-card-count').map(n => n.children.join(''))).toEqual(cardParts(beach.props.state.current.card).map(p => `${p.got}/${p.need}`));
  });

  it('draws its "+1", card and finger above the beach: after it, and raised over every GL pixel (order p1.19, SF-3)', async () => {
    const tree = await draw(<OrderShowMe level={orderLevels[0]}/>);
    const overlay = tree.findByProps({ testID: 'order-lesson-overlay' }), beach = tree.findByType('OrderBeach' as never);
    expect(overlay.props.style.zIndex).toBeGreaterThanOrEqual(1);
    const siblings = (overlay.parent as ReactTestInstance).children as ReactTestInstance[];
    expect(siblings.indexOf(overlay)).toBeGreaterThan(siblings.indexOf(beach));
    // Planted fault: the overlay without zIndex (as before order p1.19) fails the first check.
  });

  it('World 1\'s lesson slides the tray right under each fruit it catches (order p1.19, SF-4)', () => {
    // World 1's drops land 0.10 to 0.12 H out (order/plan.ts, w1LandingX); each drag ends within a hundredth of an H of
    // its fruit, so the demo never catches a fruit off the edge of the tray or the tower.
    const drops = [0, 1].map(n => w1LandingX(WORLD_1_LESSON.seed, n));
    expect(drops[0]).toBeLessThan(-0.1);
    expect(drops[1]).toBeGreaterThan(0.1);
    WORLD_1_LESSON.drags.forEach((d, i) => expect(Math.abs(d.x1 - drops[i]), `drag ${i + 1}`).toBeLessThanOrEqual(0.01));
    expect(WORLD_1_LESSON.drags[1].x0).toBe(WORLD_1_LESSON.drags[0].x1);
    // Planted fault: drag 2 ending at 0.045 (before order p1.19) is 0.06 H off its fruit and fails.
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

describe('Reduce Motion, followed live', () => {
  it('goes to the still when Reduce Motion turns on after the lesson is drawn, and plays the real run again when it turns off', async () => {
    const tree = await draw(<OrderShowMe level={orderLevels[0]}/>);
    await play(1);
    expect(tree.findByType('OrderBeach' as never).props.state.current.tick).toBeGreaterThan(0);
    await setReduced(true);
    const beach = tree.findByType('OrderBeach' as never);
    expect(beach.props.state.current.tick).toBe(WORLD_1_LESSON.still);
    // The GL surface draws the still and stops: its loop is not running.
    expect(beach.props.active).toBe(false);
    // World 1's still has its ribbon and the finger still down on the tray.
    expect(beach.props.state.current.orders).toBe(1);
    expect(hosts(tree, 'order-lesson-thumb')).toHaveLength(1);
    expect(tree.findByProps({ testID: 'order-lesson' }).props.accessibilityLabel).toBe(orderLessonLabel(WORLD_1_LESSON, true));
    await setReduced(false);
    const again = tree.findByType('OrderBeach' as never);
    expect(again.props.active).toBe(true);
    expect(again.props.state.current.tick).toBe(0);
    await play(1);
    expect(again.props.state.current.tick).toBeGreaterThan(0);
  });

  it('ticks no frame of the lesson under Reduce Motion', async () => {
    env.reduced = true;
    const tree = await draw(<OrderShowMe level={orderLevels[0]}/>);
    // The shared loop never asks for a frame, so nothing steps the still.
    expect(frames).toHaveLength(0);
    await play(2);
    expect(frames).toHaveLength(0);
    expect(tree.findByType('OrderBeach' as never).props.state.current.tick).toBe(WORLD_1_LESSON.still);
    expect(tree.findByType('OrderBeach' as never).props.active).toBe(false);
  });
});

describe('a new level or tray, and an inactive sheet', () => {
  it('starts a new showing when the level or the tray changes', async () => {
    const tree = await draw(<OrderShowMe level="endless" outfit="sunhat"/>);
    await play(2);
    const before = tree.findByType('OrderBeach' as never).props.state.current;
    expect(before.level).toBe('endless');
    expect(before.tick).toBeGreaterThan(300);
    await act(async () => root!.update(<OrderShowMe level={orderLevels[0]} outfit="sunhat"/>));
    let beach = tree.findByType('OrderBeach' as never);
    expect([beach.props.state.current.level, beach.props.state.current.tick, beach.props.design]).toEqual(['w1-1', 0, 'sunhat']);
    expect(tree.findByProps({ testID: 'order-lesson' }).props.accessibilityLabel).toBe(orderLessonLabel(WORLD_1_LESSON, false));
    await play(2);
    expect(beach.props.state.current.tick).toBeGreaterThan(300);
    const round = beach.props.state.current;
    await act(async () => root!.update(<OrderShowMe level={orderLevels[0]} outfit="explorer"/>));
    beach = tree.findByType('OrderBeach' as never);
    expect(beach.props.design).toBe('explorer');
    expect(beach.props.state.current).not.toBe(round);
    expect(beach.props.state.current.tick).toBe(0);
  });

  it('has no GL surface while not active, and holds the showing where it was until it is active again', async () => {
    const tree = await draw(<OrderShowMe level={orderLevels[0]}/>);
    await play(2);
    const tick = tree.findByType('OrderBeach' as never).props.state.current.tick;
    await act(async () => root!.update(<OrderShowMe level={orderLevels[0]} active={false}/>));
    expect(tree.findAllByType('OrderBeach' as never)).toHaveLength(0);
    expect(hosts(tree, 'order-lesson-thumb')).toHaveLength(0);
    await play(1);
    await act(async () => root!.update(<OrderShowMe level={orderLevels[0]}/>));
    const beach = tree.findByType('OrderBeach' as never);
    expect(beach.props.state.current.tick).toBe(tick);
    await play(1);
    expect(beach.props.state.current.tick).toBeGreaterThan(tick);
  });
});

describe('VoiceOver and the frame meter', () => {
  it('is one picture for VoiceOver, described for each lesson, moving or still', async () => {
    for (const [level, script] of [[orderLevels[0], WORLD_1_LESSON], ['endless', FREE_PLAY_LESSON]] as const) for (const reduced of [false, true]) {
      env.reduced = reduced;
      const tree = await draw(<OrderShowMe level={level}/>);
      const view = tree.findByProps({ testID: 'order-lesson' });
      expect(view.props.accessible).toBe(true);
      expect(view.props.accessibilityRole).toBe('image');
      expect(view.props.accessibilityLabel).toBe(orderLessonLabel(script, reduced));
      await act(async () => root!.unmount());
      root = undefined;
    }
    const labels = [WORLD_1_LESSON, FREE_PLAY_LESSON].flatMap(s => [orderLessonLabel(s, false), orderLessonLabel(s, true)]);
    expect(new Set(labels).size).toBe(4);
    for (const label of labels) {
      expect(label).not.toMatch(/'/);
      expect(label).toMatch(/Rio’s card/);
    }
    // Free Play's labels speak of the bounce, and World 1's never do.
    expect(orderLessonLabel(FREE_PLAY_LESSON, false)).toMatch(/bounces/);
    expect(orderLessonLabel(WORLD_1_LESSON, false)).not.toMatch(/bounce/);
  });

  it('draws its beach without the round\'s frame meter', async () => {
    const tree = await draw(<OrderShowMe level="endless"/>);
    expect(tree.findByType('OrderBeach' as never).props.measure).toBe(false);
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
