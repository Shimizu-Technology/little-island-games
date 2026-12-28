/**
 * SS1.13 (issue #612): VoiceOver focus moves to Pause when a sheet closes in a 3D Shell Song round ("controls" bar;
 * spec: Screen layout line 241, VoiceOver line 927).
 *
 * Uses the real `ArcadeGameScreen`, real `Sheet` (with open/close timers), real `sendReaderTo`, real `Song3DBoard`,
 * and real `src/components/screenReader.ts` (`announce` / `useScreenReader`). Because `SONG_3D` stays empty until
 * SS1.16, this test wires a stand-in `shell-song` play row (only inside the test mock) that mounts `Song3DBoard`
 * under `headerMode: () => 'controls'`, proving `ArcadeScreen.tsx` already sends reader focus to Pause with zero
 * edits to any shared file.
 */
import React, { createContext, useEffect } from 'react';
import TestRenderer, { act, type ReactTestInstance } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';
import type { ArcadePlay } from '../src/arcade/plays';

type Node = { type: string; label: unknown; testID?: string };
type TimelineEvent = { t: number; kind: 'focus' | 'say'; label: string };
const reader = vi.hoisted(() => ({
  sent: [] as { node: unknown; event: string; t: number }[],
  announced: [] as { words: string; t: number }[],
  timeline: [] as TimelineEvent[],
}));
const resultDriver = vi.hoisted(() => ({
  onResult: null as null | ((r: { cleared: boolean; outcome: 'cleared' | 'game-over' | 'stopped'; stars: 0 | 1 | 2 | 3; score: number; detail: string }) => void),
}));
const gl = vi.hoisted(() => ({ stage: null as null | { onFrame: GLFrame; active: boolean } }));
const viewport = vi.hoisted(() => ({ width: 390, height: 844, fontScale: 1 }));
const db = vi.hoisted(() => ({ raw: null as string | null }));

vi.mock('../src/state/storage', () => ({
  storage: {
    get: async () => db.raw,
    set: async (raw: string) => { db.raw = raw; },
    preserve: async () => {},
  },
}));
vi.mock('../src/ui/fonts', () => ({ useNunitoLoaded: () => true }));
vi.mock('react-native', () => {
  class Value {
    stop = () => {};
    constructor(public value: number) {}
    setValue(value: number) { this.stop(); this.value = value; }
    stopAnimation() {}
    interpolate() { return this; }
  }
  return {
    View: 'View',
    Image: 'Image',
    Text: 'Text',
    TextInput: 'TextInput',
    ScrollView: 'ScrollView',
    Switch: 'Switch',
    Pressable: 'Pressable',
    Modal: 'Modal',
    KeyboardAvoidingView: 'KeyboardAvoidingView',
    Keyboard: { dismiss: () => {} },
    BackHandler: { addEventListener: () => ({ remove: () => {} }) },
    AccessibilityInfo: {
      isScreenReaderEnabled: () => Promise.resolve(true),
      addEventListener: () => ({ remove: () => {} }),
      announceForAccessibility: (words: string) => {
        const t = Date.now();
        reader.announced.push({ words, t });
        reader.timeline.push({ t, kind: 'say', label: words });
      },
      sendAccessibilityEvent: (node: unknown, event: string) => {
        const t = Date.now();
        reader.sent.push({ node, event, t });
        reader.timeline.push({ t, kind: 'focus', label: String((node as Node)?.label ?? '') });
      },
    },
    StyleSheet: {
      create: (s: object) => s,
      absoluteFill: {},
      flatten: (s: unknown) => (Array.isArray(s) ? Object.assign({}, ...s.flat(9).filter(Boolean)) : s),
    },
    PanResponder: { create: () => ({ panHandlers: {} }) },
    Platform: { OS: 'ios', select: (o: Record<string, unknown>) => o.ios },
    Animated: {
      createAnimatedComponent: (c: unknown) => c,
      View: 'AnimatedView',
      Value,
      timing: (value: Value, to: { toValue: number; duration: number }) => ({
        start: (done?: (end: { finished: boolean }) => void) => {
          value.stop();
          const timer = setTimeout(() => { value.stop = () => {}; value.value = to.toValue; done?.({ finished: true }); }, to.duration);
          value.stop = () => { clearTimeout(timer); value.stop = () => {}; done?.({ finished: false }); };
        },
      }),
      spring: () => ({ start: () => {} }),
    },
    useWindowDimensions: () => viewport,
    AppState: { addEventListener: () => ({ remove() {} }) },
  };
});
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }) }));
vi.mock('react-native-svg', () => ({
  default: 'Svg', Circle: 'Circle', Defs: 'Defs', Ellipse: 'Ellipse', G: 'G', LinearGradient: 'LinearGradient', Path: 'Path', Rect: 'Rect', Stop: 'Stop', Text: 'SvgText',
}));
vi.mock('react-native-reanimated', () => ({
  default: { View: 'AnimatedView' },
  useSharedValue: (v: unknown) => ({ value: v }),
  useAnimatedStyle: () => ({}),
  cancelAnimation: () => {},
  Easing: { inOut: () => {}, out: () => {}, sin: {}, quad: {} },
  withDelay: () => 0, withRepeat: () => 0, withSequence: () => 0, withSpring: () => 0, withTiming: () => 0,
}));
vi.mock('expo-router', () => { const navigation = { setOptions() {} }; return { router: { replace: vi.fn(), push: vi.fn() }, useNavigation: () => navigation }; });
vi.mock('expo-constants', () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock('../src/components/Audio', () => ({ AudioPreferences: createContext({}) }));
vi.mock('../src/components/motion', () => ({ easeOut: 0, nativeDriver: true, useReducedMotion: () => false }));
vi.mock('../src/components/Settings', () => ({ Settings: () => null }));
vi.mock('../src/components/SaveStatus', () => ({ SaveStatus: () => null }));
vi.mock('../src/islander/Companion', () => ({ Companion: 'Companion' }));
vi.mock('../src/islander/active', () => ({ useActiveIslanderLook: () => ({ skinTone: 'earth', hairStyle: 'curls', hairColor: 'auburn', outfit: 'sundress', hat: 'none', accessory: 'none' }) }));
vi.mock('../src/personalization/LearnerChip', () => ({ LearnerChip: () => null }));
vi.mock('../src/badges/ResultCard', () => ({ BadgeResultCard: () => null }));
vi.mock('../src/arcade/PlayScene', () => ({ PlayScene: 'PlayScene' }));
vi.mock('../src/arcade/Teaching', () => ({ Teaching: ({ onPlay }: { onPlay: () => void }) => React.createElement('LessonStandIn', { onPlay }) }));
vi.mock('../src/arcade/TreasureArt', () => ({ ChestArt: () => null }));
vi.mock('../src/arcade/audio', () => ({ useArcadeAudio: () => ({ say() {}, tone() {} }) }));
vi.mock('../src/arcade/breakClock', () => ({ markArcadePlaying() {}, arcadeBreakDue: () => false, acknowledgeArcadeBreak() {} }));
vi.mock('../src/arcade/loop', () => ({ useArcadeForeground: () => true }));
vi.mock('../src/arcade/games/fruit-bat-flight/Art', () => ({ ShellMedal: () => null }));
vi.mock('../src/islander/rig/Islander', () => ({ Islander: 'Islander', IslanderDesk: 'IslanderDesk' }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseMeter', () => ({ CrossingPauseMeter: () => null }));
vi.mock('../src/arcade/games/reef-builder/View', () => ({ ReefBoard: () => null }));
vi.mock('../src/arcade/games/shell-song/View', () => ({ SongBoard: () => null }));
vi.mock('../src/arcade/games/scrolling/Art', () => ({ Scenery: () => null }));
vi.mock('../src/arcade/games/scrolling/Teaching', () => ({ Rehearsal: () => null }));
vi.mock('../src/arcade/games/scrolling/Board', () => ({ ScrollBoard: () => null }));
vi.mock('../src/arcade/games/grid/Art', () => ({ GridBackdrop: () => null }));
vi.mock('../src/arcade/action/Art', () => ({ Scene: () => null }));
vi.mock('../src/arcade/games/canoe-cargo/play/Backdrop', () => ({ CargoScene: () => null }));
vi.mock('../src/arcade/games/shell-song/play/Surface', () => import('../src/arcade/games/shell-song/play/Surface.web'));
vi.mock('../src/arcade/kit3d/GLStage', () => ({
  GLStage: (p: { onFrame: GLFrame; active: boolean }) => {
    gl.stage = p;
    useEffect(() => () => { gl.stage = null; }, []);
    return null;
  },
}));

// Keep the stand-in's shared lesson so these rows can drive sheet focus without loading the shore lesson.
vi.mock('../src/arcade/games/shell-song/play/choose', () => ({ SONG_3D: new Set() }));
// Stand-in play row using the real 3D Shell Song board and the "controls" bar.
vi.mock('../src/arcade/plays', async importOriginal => {
  const real = await importOriginal<typeof import('../src/arcade/plays')>();
  const { Song3DBoard } = await import('../src/arcade/games/shell-song/play/Board3D');
  const { song3DLevel, song3DLevels } = await import('../src/arcade/games/shell-song/song/levels3d');
  const { fakeClock } = await import('./helpers/song-3d-audio');
  const standIn: ArcadePlay = {
    ...real.arcadePlays['shell-song'],
    levels: song3DLevels,
    level: song3DLevel,
    headerMode: () => 'controls',
    Board: p => {
      resultDriver.onResult = r => p.onResult(r);
      return (
        <Song3DBoard
          level={p.level}
          seed={p.seed}
          helper={p.helper}
          active={p.active}
          outfit={p.outfit}
          atmosphere={p.atmosphere}
          onResult={p.onResult}
          onEnd={p.onEnd}
          onTone={p.onTone}
          onPause={p.onPause}
          width={p.width || 390}
          height={p.height || 763}
          clock={fakeClock}
        />
      );
    },
  };
  return { ...real, arcadePlays: { ...real.arcadePlays, 'shell-song': standIn } };
});

const { ArcadeGameScreen } = await import('../src/arcade/ArcadeScreen');
const { arcadeGames } = await import('../src/arcade/registry');
const { arcadePlays } = await import('../src/arcade/plays');
const { StoreProvider } = await import('../src/state/Store');
const { emptySave } = await import('../src/state/validation');
const { addLearner, selectLearner } = await import('../src/learn/learners');
const { SONG3D_CLEARED_TITLE, SONG3D_GAME_OVER_TITLE, SONG3D_STOPPED_TITLE } = await import('../src/arcade/games/shell-song/play/a11y');
const { SONG3D_RESUME_LEAD_MS } = await import('../src/arcade/games/shell-song/play/Board3D');
const { drawOpeningShore, measureText } = await import('./helpers/song-3d-mounted');

const songGame = arcadeGames.find(g => g.id === 'shell-song')!;
const SHEET_MS = 320;
let root: ReturnType<typeof TestRenderer.create> | undefined;

const createNodeMock = (element: React.ReactElement<{ accessibilityLabel?: string; children?: unknown; testID?: string }>): Node & { scrollTo(): void } =>
  ({ type: String(element.type), label: element.props.accessibilityLabel ?? element.props.children, testID: element.props.testID, scrollTo() {} });
const textOf = (n: ReactTestInstance): string => n.children.map(c => (typeof c === 'string' ? c : textOf(c))).join('');
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const tap = (node: ReactTestInstance) => act(async () => { node.props.onPress(); });
const sent = () => reader.sent.map(s => s.node as Node);
const byTestID = (id: string) => root!.root.findAll(n => n.props.testID === id && typeof n.type === 'string');
function button(words: RegExp) {
  const found = root!.root.findAll(n => typeof n.type === 'string' && typeof n.props.onPress === 'function' && !n.props.disabled && words.test(textOf(n)));
  expect(found.length, String(words)).toBeGreaterThan(0);
  return found[0];
}
const labelled = (label: string) => root!.root.findAll(n => typeof n.type === 'string' && n.props.accessibilityLabel === label)[0];

async function startRound(level: 'w1-1' | 'endless') {
  await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeGameScreen game={songGame}/></StoreProvider>, { createNodeMock }); });
  if (level === 'endless') {
    const card = root!.root.findAll(n => n.props.testID === 'arcade-free-play-card')[0];
    await tap(card.findAll(n => typeof n.type === 'string' && typeof n.props.onPress === 'function')[0]);
  } else {
    await tap(root!.root.findAll(n => n.props.testID === `level-${level}` && typeof n.props.onPress === 'function')[0]);
  }
  await tap(button(/Show me & play/));
  const lesson = root!.root.findAll(n => String(n.type) === 'LessonStandIn')[0];
  await act(async () => { lesson.props.onPlay(); });
  await wait(SHEET_MS);
  expect(byTestID('song3d-board')).toHaveLength(1);
  measureText(root!);
  // The hub releases the cover on a microtask after the board hands it off.
  await act(async () => { drawOpeningShore(gl.stage!.onFrame); });
  // The "controls" bar has no title and shows Map + Pause.
  expect(byTestID('arcade-header-middle')).toHaveLength(1);
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  vi.stubGlobal('__DEV__', false);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  gl.stage = null;
  resultDriver.onResult = null;
  reader.sent = [];
  reader.announced = [];
  reader.timeline = [];
  Object.assign(viewport, { width: 390, height: 844, fontScale: 1 });
  db.raw = JSON.stringify({ ...emptySave(), learning: selectLearner(addLearner(undefined, 'Tester', 'tester'), 'tester') });
});
afterEach(async () => {
  try {
    if (root) await act(async () => { root!.unmount(); });
  } finally {
    root = undefined;
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});

describe('VoiceOver focus moves to Pause when a sheet closes in a 3D Shell Song round ("controls" bar)', () => {
  for (const level of ['w1-1', 'endless'] as const) {
    it(`sends focus to Pause before the resume announcement (>= 300 ms gap, S1) when the Pause sheet closes (${level})`, async () => {
      await startRound(level);
      // Advance into Song 1 playback (2,400 ms opening rest + 100 ms into note 0).
      await wait(2500);
      await tap(labelled('Pause'));
      await wait(SHEET_MS);
      expect(sent().at(-1)).toMatchObject({ type: 'Text', label: 'Your game is paused' });

      reader.sent = [];
      reader.announced = [];
      reader.timeline = [];
      await tap(button(/^Resume play$/));
      // Immediately after Resume: focus has already gone to Pause, and the announcement has NOT fired yet.
      expect(reader.timeline).toEqual([expect.objectContaining({ kind: 'focus', label: 'Pause' })]);
      await wait(SONG3D_RESUME_LEAD_MS - 1);
      expect(reader.announced).toEqual([]);
      // At 300 ms, "Listen, 2 notes" follows Pause focus.
      await wait(20);
      expect(sent()).toEqual([expect.objectContaining({ type: 'Pressable', label: 'Pause' })]);
      expect(reader.sent.map(s => s.event)).toEqual(['focus']);
      expect(reader.announced.map(a => a.words)).toEqual(['Listen, 2 notes']);
      expect(reader.timeline.map(e => `${e.kind}:${e.label}`)).toEqual(['focus:Pause', 'say:Listen, 2 notes']);
      expect(reader.timeline[1].t - reader.timeline[0].t).toBeGreaterThanOrEqual(300);
    });
  }

  it('re-pausing within the 300 ms resume lead cancels the pending announcement so nothing speaks under the sheet', async () => {
    await startRound('w1-1');
    await wait(2500);
    await tap(labelled('Pause'));
    await wait(SHEET_MS);

    reader.sent = [];
    reader.announced = [];
    reader.timeline = [];
    await tap(button(/^Resume play$/));
    await wait(100);
    await tap(labelled('Pause'));
    await wait(SHEET_MS + 300);
    expect(reader.announced).toEqual([]);
    expect(sent().at(-1)).toMatchObject({ type: 'Text', label: 'Your game is paused' });
  });

  it('sends focus to Pause when the Leave sheet closes back into the round', async () => {
    await startRound('w1-1');
    await tap(labelled('Map'));
    await wait(SHEET_MS);
    expect(sent().at(-1)).toMatchObject({ type: 'Text', label: 'Back to the map?' });

    reader.sent = [];
    await tap(button(/^Keep playing$/));
    await wait(SHEET_MS);
    expect(sent()).toEqual([expect.objectContaining({ type: 'Pressable', label: 'Pause' })]);
    expect(reader.sent.map(s => s.event)).toEqual(['focus']);
  });

  it('sends focus to Pause when the "Show me" sheet opened from Pause closes back into the round', async () => {
    await startRound('w1-1');
    await tap(labelled('Pause'));
    await wait(SHEET_MS);
    await tap(button(/^How to play$/));
    await wait(SHEET_MS);
    const lesson = root!.root.findAll(n => String(n.type) === 'LessonStandIn')[0];

    await act(async () => { lesson.props.onPlay(); });
    await wait(SHEET_MS);
    // Closing Teach returns to the still-open Pause sheet; Resume then closes Pause into play -> exact focus to Pause.
    reader.sent = [];
    await tap(button(/^Resume play$/));
    await wait(SHEET_MS);
    expect(sent()).toEqual([expect.objectContaining({ type: 'Pressable', label: 'Pause' })]);
    expect(reader.sent.map(s => s.event)).toEqual(['focus']);
  });
});

describe('N2: VoiceOver result titles match the shared result card titles rendered by ArcadeScreen', () => {
  it('matches arcadePlays clearedTitle and the rendered result card heading for cleared, game-over, and stopped outcomes', async () => {
    const ct = arcadePlays['shell-song'].clearedTitle;
    expect(SONG3D_CLEARED_TITLE).toBe(typeof ct === 'function' ? ct(arcadePlays['shell-song'].level('w1-1')) : ct);

    const cases: { level: 'w1-1' | 'endless'; result: { cleared: boolean; outcome: 'cleared' | 'game-over' | 'stopped'; stars: 0 | 1 | 2 | 3; score: number; detail: string }; expected: string }[] = [
      { level: 'w1-1', result: { cleared: true, outcome: 'cleared', stars: 3, score: 50, detail: '2 songs · 0 slips' }, expected: SONG3D_CLEARED_TITLE },
      { level: 'endless', result: { cleared: false, outcome: 'game-over', stars: 0, score: 20, detail: '1 song · 3 slips' }, expected: SONG3D_GAME_OVER_TITLE },
      { level: 'endless', result: { cleared: false, outcome: 'stopped', stars: 0, score: 20, detail: '1 song · 0 slips' }, expected: SONG3D_STOPPED_TITLE },
    ];
    for (const c of cases) {
      db.raw = JSON.stringify({ ...emptySave(), learning: selectLearner(addLearner(undefined, 'Tester', 'tester'), 'tester') });
      await startRound(c.level);
      await act(async () => { resultDriver.onResult!(c.result); });
      const card = byTestID('arcade-result-card')[0];
      expect(textOf(card)).toContain(c.expected);
      await act(async () => { root!.unmount(); });
      root = undefined;
    }
  });
});
