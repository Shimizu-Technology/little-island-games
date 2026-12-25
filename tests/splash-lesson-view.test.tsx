/**
 * splash p1.18 (issue #486): Fruit Splash's "Show me" picture, drawn.
 *
 * - **Layout.** The lesson lays out with the round's own view (`splashView`) in the "Show me" picture's box
 *   (`lessonBox`, the wide picture), on a phone held sideways (both ways round: the sheet's picture takes only the top and bottom safe areas, so both give the same picture), the iPad mini
 *   both ways and the web at 390 and 1280 pt, at text sizes 1 and 2: the band, the Islander with the basket, the basket
 *   point and every point the scripted finger touches all stay inside the picture, and the finger never covers the
 *   Islander.
 * - **Drawn from the real round.** The lagoon is given the showing's own round state each frame; the finger shows while
 *   the round's finger is down. Under Reduce Motion it is one still frame, with no frame ticking, and Reduce Motion is
 *   followed live. A new level or basket starts a new showing; while not active there is no lagoon. It is one picture
 *   for VoiceOver, with its own words for each lesson (splash p2.01 adds World 2's: one fruit sliced and the puffer fish
 *   beside it left alone).
 * - **Nothing kept.** The lesson's own modules load no save, store, progress, meter or board module, and played through
 *   whole showings its round never ends (tests/splash-lesson-save.test.tsx plays it on the real lagoon inside a store and
 *   checks the save itself).
 * - **The entry.** "Show me" on Fruit Splash's entry draws this lesson for the level it is shown for, with Free Play's
 *   own words.
 */
import React from 'react';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import TestRenderer, { act, type ReactTestInstance } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { lessonBox, WIDE_LESSON } from '../src/arcade/lessonBox';
import { FREE_PLAY_LESSON, lessonInputs, lessonLength, SplashLessonRound, WORLD_1_LESSON, WORLD_2_LESSON, type SplashLessonScript } from '../src/arcade/games/fruit-splash/play/lesson';
import { lessonThumb, splashLessonView } from '../src/arcade/games/fruit-splash/play/lessonLayout';
import { lagoonToScreen, splashView } from '../src/arcade/games/fruit-splash/play/view';
import { REACH_TOP } from '../src/arcade/games/fruit-splash/splash/tuning';
import { splashLevels, worldTwoLevels } from '../src/arcade/games/fruit-splash/splash/levels';

const env = vi.hoisted(() => ({ width: 852, height: 393, fontScale: 1, top: 0, bottom: 21, reduced: false }));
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
vi.mock('../src/arcade/games/fruit-splash/play/LessonLagoon', () => ({ LessonLagoon: 'LessonLagoon' }));

const { SplashShowMe, splashLessonLabel, showingChanged, showingStep, startShowing } = await import('../src/arcade/games/fruit-splash/play/ShowMe');
/** The system's Reduce Motion setting changes after the lesson is drawn, as it arrives on a device. */
async function setReduced(on: boolean) {
  env.reduced = on;
  await act(async () => { for (const l of [...motion.listeners]) l(); });
}

/** The views the issue names, as each is held, with their safe areas. A phone plays Fruit Splash sideways, either way round. */
const VIEWS = [
  { name: 'phone sideways, notch left (iPhone 15)', width: 852, height: 393, top: 0, bottom: 21 },
  { name: 'phone sideways, notch right (iPhone 15)', width: 852, height: 393, top: 0, bottom: 21 },
  { name: 'iPad mini upright', width: 744, height: 1133, top: 24, bottom: 20 },
  { name: 'iPad mini sideways', width: 1133, height: 744, top: 24, bottom: 20 },
  { name: 'web 390', width: 390, height: 844, top: 0, bottom: 0 },
  { name: 'web 1280', width: 1280, height: 800, top: 0, bottom: 0 },
] as const;
/** The lagoon's least share of the picture's height (a round fills 82% of a sideways screen). */
const LESSON_FILL = 0.8;
type Box = { x0: number; y0: number; x1: number; y1: number };
const within = (b: Box, w: number, h: number) => b.x0 >= -1e-9 && b.y0 >= -1e-9 && b.x1 <= w + 1e-9 && b.y1 <= h + 1e-9;
const meets = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
const rect = (r: { x: number; y: number; width: number; height: number }): Box => ({ x0: r.x, y0: r.y, x1: r.x + r.width, y1: r.y + r.height });

describe('the lesson lays out with the round\'s own view on every view', () => {
  for (const view of VIEWS) for (const fontScale of [1, 2]) for (const script of [WORLD_1_LESSON, WORLD_2_LESSON, FREE_PLAY_LESSON]) {
    it(`${view.name}, text ${fontScale}, ${script.name}`, () => {
      const box = lessonBox({ width: view.width, height: view.height, insets: { top: view.top, bottom: view.bottom }, fontScale }, WIDE_LESSON);
      const v = splashLessonView(box.width, box.height, fontScale);
      // The round's own view for a screen the picture's size, held the way the picture is: sideways, like the phone,
      // with no HUD, since the picture draws no score, Finish or Pause.
      expect(v).toEqual(splashView(box.width, box.height, { top: 0, bottom: 0, left: 0, right: 0 }, 0, fontScale, false));
      expect(v.layout).toBe('side');
      // The lagoon fills the picture as a round's fills its screen: at least 80% of its height (#566 review, web 390).
      expect(v.H, `lagoon ${v.H.toFixed(0)} of ${box.height.toFixed(0)} pt`).toBeGreaterThanOrEqual(LESSON_FILL * box.height - 1e-9);
      // Planted fault: the HUD's margins kept, as before, leave the web 390 lagoon at about half the picture.
      if (view.name === 'web 390' && fontScale === 1) expect(splashView(box.width, box.height, { top: 0, bottom: 0, left: 0, right: 0 }, 0, fontScale).H).toBeLessThan(0.55 * box.height);
      expect(within(rect(v.band), box.width, box.height), 'band').toBe(true);
      expect(within(rect(v.islander), box.width, box.height), 'Islander').toBe(true);
      const basket = lagoonToScreen(v, v.basket.x, v.basket.y);
      expect(within({ x0: basket.x, y0: basket.y, x1: basket.x, y1: basket.y }, box.width, box.height), 'basket').toBe(true);
      // Every point the scripted finger touches, drawn as the thumb, stays inside the picture and off the Islander.
      for (const [, input] of lessonInputs(script)) {
        if (input.type !== 'down' && input.type !== 'move') continue;
        const t = lessonThumb(v, input.x, input.y);
        expect(within(t, box.width, box.height), `finger at ${input.x.toFixed(2)}, ${input.y.toFixed(2)}`).toBe(true);
        expect(meets(t, rect(v.islander)), 'finger on the Islander').toBe(false);
      }
      // The reach top (the highest fruit) is inside the picture.
      expect(lagoonToScreen(v, 0, REACH_TOP).y).toBeGreaterThanOrEqual(0);
      // Planted fault: laying the lesson out with the whole screen's view puts the band outside the picture.
      const screen = splashView(view.width, view.height, { top: view.top, bottom: view.bottom, left: 0, right: 0 }, 0, fontScale);
      expect(within(rect(screen.band), box.width, box.height)).toBe(false);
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
  Object.assign(env, { width: 852, height: 393, fontScale: 1, top: 0, bottom: 21, reduced: false });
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
const lagoon = (t: ReactTestInstance) => t.findByType('LessonLagoon' as never);
async function draw(node: React.ReactElement) {
  await act(async () => { root = TestRenderer.create(node); });
  return root!.root;
}

describe('the lesson, drawn', () => {
  it('gives the lagoon the showing\'s own round each frame, with the chosen basket, and draws the finger while it is down', async () => {
    const tree = await draw(<SplashShowMe level={splashLevels[0]} outfit="explorer"/>);
    const l = lagoon(tree);
    expect(l.props.outfit).toBe('explorer');
    expect([l.props.state.current.level, l.props.state.current.seed]).toEqual(['w1-4', WORLD_1_LESSON.seed]);
    expect(l.props.reduced).toBe(false);
    await play(2.4);
    // The lagoon reads the live round: 2.4 s along, the finger is swiping across the first fruit.
    expect(l.props.state.current.tick).toBeGreaterThan(540);
    expect(hosts(tree, 'splash-lesson-thumb')).toHaveLength(1);
    await play(0.6);
    // Lifted: no finger drawn.
    expect(hosts(tree, 'splash-lesson-thumb')).toHaveLength(0);
    expect(l.props.state.current.sliced).toBe(1);
  });

  it('shows Free Play\'s lesson for Free Play, and its still under Reduce Motion is the puffer fish left alone beside fresh halves', async () => {
    env.reduced = true;
    const tree = await draw(<SplashShowMe level="endless"/>);
    const s = lagoon(tree).props.state.current;
    expect([s.level, s.tick]).toEqual(['endless', FREE_PLAY_LESSON.still]);
    expect(s.objects.some((o: { kind: string }) => o.kind === 'puffer')).toBe(true);
    expect(lagoon(tree).props.reduced).toBe(true);
    await play(1);
    // A still stands still.
    expect(lagoon(tree).props.state.current.tick).toBe(FREE_PLAY_LESSON.still);
  });

  it('starts again with a new round once a showing and its rest are over', () => {
    const script: SplashLessonScript = WORLD_1_LESSON;
    let sh = startShowing(script);
    const first = sh.round;
    for (let i = 0; i < (lessonLength(script) / 240 + 1.3) * 60; i++) sh = showingStep(sh, 1 / 60);
    expect(sh.round).not.toBe(first);
    expect(sh.round.tick).toBeLessThan(60);
  });

  it('draws again only for a new showing or a finger that moved, lifted or came down, not every frame (#566 review)', () => {
    const script: SplashLessonScript = WORLD_1_LESSON;
    let current = startShowing(script), published = current, frames = 0, draws = 0, lifted = 0;
    const first = current.round;
    for (let i = 0; i < (lessonLength(script) / 240 + 1.3) * 60; i++) {
      current = showingStep(current, 1 / 60);
      frames++;
      if (current.finger === null && published.finger === null && current.round === published.round) lifted++;
      if (showingChanged(published, current)) { draws++; published = current; }
      // What is drawn is always where the finger is now.
      expect(published.finger, `frame ${i}`).toEqual(current.round.finger);
    }
    expect(current.round).not.toBe(first);
    // Frames with the finger lifted draw nothing new, so a showing draws fewer times than it has frames.
    expect(lifted).toBeGreaterThan(60);
    expect(draws).toBeGreaterThan(0);
    expect(draws).toBeLessThanOrEqual(frames - lifted + 2);
    // Planted fault: publishing every new snapshot, as `a !== b` did, draws on every frame.
    let sh = startShowing(script), every = 0;
    for (let i = 0; i < 5; i++) { const next = showingStep(sh, 1 / 60); if (sh !== next) every++; sh = next; }
    expect(every).toBe(5);
    // And Show me hands the loop this rule, not one that publishes every frame.
    const source = readFileSync('src/arcade/games/fruit-splash/play/ShowMe.tsx', 'utf8');
    expect(source.match(/shouldPublish: ([^,})\s]+)/g)).toEqual(['shouldPublish: showingChanged']);
  });

  it('never ends its round, and its own modules load no save, store, progress, meter or board module', async () => {
    const own = ['lesson.ts', 'lessonLayout.ts', 'lessonEntry.tsx', 'ShowMe.tsx', 'LessonLagoon.tsx'].map(f => `src/arcade/games/fruit-splash/play/${f}`);
    const forbidden = /^src\/state\/|^src\/arcade\/progress\.ts$|play\/(Board|meter|lazy|PauseMeter|run)\.tsx?$/;
    for (const file of own) expect(directImports(file).filter(f => forbidden.test(f)), file).toEqual([]);
    // Planted fault: the round's own board loads the meter and the run, and would be caught.
    expect(directImports('src/arcade/games/fruit-splash/play/Board.tsx').filter(f => forbidden.test(f)).length).toBeGreaterThan(0);
    // Played through two whole showings, the lesson's round never ends, so nothing could report a result.
    const tree = await draw(<SplashShowMe level="endless" outfit="sunhat"/>);
    const ticks: number[] = [];
    for (let i = 0; i < 2 * Math.ceil(lessonLength(FREE_PLAY_LESSON) / 240 + 1.2); i++) {
      await play(1);
      const s = lagoon(tree).props.state.current;
      expect(s.phase).toBe('play');
      ticks.push(s.tick);
    }
    // It skipped ahead in its round, and later started again near the start.
    expect(Math.max(...ticks)).toBeGreaterThan(14_000);
    expect(ticks.some((t, i) => i > 0 && t < ticks[i - 1])).toBe(true);
  });
});

describe('Reduce Motion, followed live', () => {
  it('goes to the still when Reduce Motion turns on after the lesson is drawn, and plays the real run again when it turns off', async () => {
    const tree = await draw(<SplashShowMe level={splashLevels[0]}/>);
    await play(1);
    expect(lagoon(tree).props.state.current.tick).toBeGreaterThan(0);
    await setReduced(true);
    const l = lagoon(tree);
    expect(l.props.state.current.tick).toBe(WORLD_1_LESSON.still);
    // The lagoon draws the still and stops: its GL loop is not running.
    expect(l.props.reduced).toBe(true);
    // World 1's still is the big splash.
    expect(l.props.state.current.bigSplashes).toBe(1);
    expect(tree.findByProps({ testID: 'splash-lesson' }).props.accessibilityLabel).toBe(splashLessonLabel(WORLD_1_LESSON, true));
    await setReduced(false);
    const again = lagoon(tree);
    expect(again.props.reduced).toBe(false);
    expect(again.props.state.current.tick).toBe(0);
    await play(1);
    expect(again.props.state.current.tick).toBeGreaterThan(0);
  });

  it('ticks no frame of the lesson under Reduce Motion', async () => {
    env.reduced = true;
    const tree = await draw(<SplashShowMe level={splashLevels[0]}/>);
    // The shared loop never asks for a frame, so nothing steps the still.
    expect(frames).toHaveLength(0);
    await play(2);
    expect(frames).toHaveLength(0);
    expect(lagoon(tree).props.state.current.tick).toBe(WORLD_1_LESSON.still);
  });
});

describe('a new level or basket, and an inactive sheet', () => {
  it('starts a new showing when the level or the basket changes', async () => {
    const tree = await draw(<SplashShowMe level="endless" outfit="sunhat"/>);
    await play(2);
    const before = lagoon(tree).props.state.current;
    expect(before.level).toBe('endless');
    expect(before.tick).toBeGreaterThan(300);
    await act(async () => root!.update(<SplashShowMe level={splashLevels[0]} outfit="sunhat"/>));
    let l = lagoon(tree);
    expect([l.props.state.current.level, l.props.state.current.tick, l.props.outfit]).toEqual(['w1-4', 0, 'sunhat']);
    expect(tree.findByProps({ testID: 'splash-lesson' }).props.accessibilityLabel).toBe(splashLessonLabel(WORLD_1_LESSON, false));
    await play(2);
    const round = l.props.state.current;
    expect(round.tick).toBeGreaterThan(300);
    await act(async () => root!.update(<SplashShowMe level={splashLevels[0]} outfit="explorer"/>));
    l = lagoon(tree);
    expect(l.props.outfit).toBe('explorer');
    expect(l.props.state.current).not.toBe(round);
    expect(l.props.state.current.tick).toBe(0);
  });

  it('has no lagoon while not active, and holds the showing where it was until it is active again', async () => {
    const tree = await draw(<SplashShowMe level={splashLevels[0]}/>);
    await play(2.4);
    const tick = lagoon(tree).props.state.current.tick;
    await act(async () => root!.update(<SplashShowMe level={splashLevels[0]} active={false}/>));
    expect(tree.findAllByType('LessonLagoon' as never)).toHaveLength(0);
    expect(hosts(tree, 'splash-lesson-thumb')).toHaveLength(0);
    await play(1);
    await act(async () => root!.update(<SplashShowMe level={splashLevels[0]}/>));
    const l = lagoon(tree);
    expect(l.props.state.current.tick).toBe(tick);
    await play(1);
    expect(l.props.state.current.tick).toBeGreaterThan(tick);
  });
});

describe('VoiceOver', () => {
  it('is one picture for VoiceOver, described for each lesson, moving or still', async () => {
    for (const [level, script] of [[splashLevels[0], WORLD_1_LESSON], [worldTwoLevels[0], WORLD_2_LESSON], ['endless', FREE_PLAY_LESSON]] as const) for (const reduced of [false, true]) {
      env.reduced = reduced;
      const tree = await draw(<SplashShowMe level={level}/>);
      const view = tree.findByProps({ testID: 'splash-lesson' });
      expect(view.props.accessible).toBe(true);
      expect(view.props.accessibilityRole).toBe('image');
      expect(view.props.accessibilityLabel).toBe(splashLessonLabel(script, reduced));
      await act(async () => root!.unmount());
      root = undefined;
    }
    const labels = [WORLD_1_LESSON, WORLD_2_LESSON, FREE_PLAY_LESSON].flatMap(s => [splashLessonLabel(s, false), splashLessonLabel(s, true)]);
    expect(new Set(labels).size).toBe(6);
    for (const label of labels) {
      expect(label).not.toMatch(/'/);
      expect(label).toMatch(/basket/);
    }
    // Free Play's labels speak of the puffer fish, and World 1's never do.
    expect(splashLessonLabel(FREE_PLAY_LESSON, false)).toMatch(/puffer fish is left alone/);
    expect(splashLessonLabel(FREE_PLAY_LESSON, true)).toMatch(/puffer fish/);
    for (const reduced of [false, true]) expect(splashLessonLabel(WORLD_1_LESSON, reduced)).not.toMatch(/puffer/);
    expect(splashLessonLabel(WORLD_1_LESSON, false)).toMatch(/big splash/);
    // World 2's speak of the puffer fish left alone. Its still is one fruit sliced beside it, never a big splash; its
    // moving words name the big splash its first clip shows too (the beats test below).
    for (const reduced of [false, true]) expect(splashLessonLabel(WORLD_2_LESSON, reduced)).toMatch(/puffer fish (next to it )?is left alone/);
    expect(splashLessonLabel(WORLD_2_LESSON, true)).toMatch(/One fruit has just been sliced/);
    expect(splashLessonLabel(WORLD_2_LESSON, true)).not.toMatch(/big splash|[Tt]wo fruit/);
    expect(splashLessonLabel(WORLD_2_LESSON, false)).toMatch(/big splash/);
    // World 1's lesson plays W1-4's seed, so its big splash is what comes when two fruit fly up together, never a
    // promise for the level the child opened (W1-1 and W1-2 toss one at a time).
    const named = labels.filter(label => /big splash/.test(label));
    expect(named).toHaveLength(4);
    for (const label of named) expect(label).toMatch(/[Tt]wo fruit (fly|flew) up together/);
  });

  it.each([WORLD_1_LESSON, WORLD_2_LESSON, FREE_PLAY_LESSON])('$name: the moving words name every beat its clips show, in the order they show them', script => {
    const beats = lessonBeats(script), label = splashLessonLabel(script, false);
    const at = beats.map(b => label.search(BEAT_WORDS[b]));
    expect(at.every(i => i >= 0), `${beats.join(', ')} in: ${label}`).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    // No beat is named that the clips do not show.
    for (const b of Object.keys(BEAT_WORDS) as Beat[]) if (!beats.includes(b)) expect(label).not.toMatch(BEAT_WORDS[b]);
  });
  it('World 2\'s clips show one fruit sliced, then a big splash, then a fruit sliced beside a puffer fish', () => {
    expect(lessonBeats(WORLD_2_LESSON)).toEqual(['one fruit', 'big splash', 'beside a puffer fish']);
    // Planted fault: words that leave the big splash out fail the beats check.
    const left = 'Flip tosses a fruit, and one swipe slices it into the basket your Islander holds. Then a fruit flies up with a sleepy puffer fish. One swipe slices the fruit, and the puffer fish is left alone.';
    expect(left.search(BEAT_WORDS['big splash'])).toBe(-1);
    // Planted fault: World 2's last swipe carried on through the puffer fish is refused, never read as a beat.
    const last = WORLD_2_LESSON.swipes[2];
    const through: SplashLessonScript = { ...WORLD_2_LESSON, swipes: [...WORLD_2_LESSON.swipes.slice(0, 2), { ...last, reach: last.reach + 60, to: [0.42, 0.66], up: last.up + 60 }] };
    expect(() => lessonBeats(through)).toThrow(/sliced a puffer fish/);
  });
});

type Beat = 'one fruit' | 'big splash' | 'beside a puffer fish';
/** How each beat is named in a lesson's moving words. */
const BEAT_WORDS: Record<Beat, RegExp> = {
  'one fruit': /one swipe slices it\b/,
  'big splash': /[Tt]wo fruit fly up together, and one swipe slices both: a big splash/,
  'beside a puffer fish': /puffer fish is left alone/,
};
/**
 * What each swipe that slices something inside a lesson's clips shows, in order, from its real round: a big splash when
 * the engine counts one for it (its `bigSplashes`), else one fruit with a puffer fish in the air beside it, or one
 * alone. No swipe ever slices a puffer fish (the engine's `puffed` stays 0), so a fruit beside one was left alone.
 */
function lessonBeats(script: SplashLessonScript): Beat[] {
  const round = new SplashLessonRound(script), end = script.clips[script.clips.length - 1][1];
  const shown = (t: number) => script.clips.some(([from, to]) => t >= from && t < to);
  const bySwipe = new Map<number, { fruit: number; big: boolean; puffer: boolean }>();
  while (round.tick < end) {
    const before = round.state;
    round.seek(round.tick + 1);
    const s = round.state;
    if (s.puffed !== 0) throw new Error(`${script.name}: a swipe sliced a puffer fish on tick ${s.tick}`);
    const sliced = s.sliced - before.sliced, big = s.bigSplashes > before.bigSplashes;
    if ((!sliced && !big) || !shown(s.tick)) continue;
    const b = bySwipe.get(round.swipes) ?? { fruit: 0, big: false, puffer: false };
    bySwipe.set(round.swipes, { fruit: b.fruit + sliced, big: b.big || big, puffer: b.puffer || (sliced > 0 && s.objects.some(o => o.kind === 'puffer')) });
  }
  return [...bySwipe.values()].map((b): Beat => (b.big ? 'big splash' : b.puffer ? 'beside a puffer fish' : 'one fruit'));
}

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

describe('Fruit Splash\'s entry', () => {
  it('draws this lesson in "Show me" for the level it is shown for, with Free Play\'s own words', async () => {
    const { splashPlay } = await import('../src/arcade/games/fruit-splash/play/entry');
    const { SPLASH_TEACHING, SPLASH_FREE_TEACHING } = await import('../src/arcade/games/fruit-splash/play/words');
    const { LazySplashLesson } = await import('../src/arcade/games/fruit-splash/play/lessonEntry');
    const play = splashPlay();
    const el = (play.Teach as (p: object) => unknown)({ learning: false, together: false, goal: 'Goal', onTone: () => {}, outfit: 'sunhat', active: true, level: 'endless' }) as React.ReactElement<Record<string, unknown>>;
    expect(el.type).toBe(LazySplashLesson);
    expect(el.props).toEqual({ level: 'endless', outfit: 'sunhat', active: true });
    expect(play.teachingDetail!(false, false, 'endless')).toBe(SPLASH_FREE_TEACHING);
    expect(play.teachingDetail!(false, false, splashLevels[0])).toBe(SPLASH_TEACHING);
    expect(SPLASH_FREE_TEACHING.startsWith(SPLASH_TEACHING)).toBe(true);
    expect(play.ownLesson).toBeUndefined();
  });
});
