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
const reader = vi.hoisted(() => ({
  sent: [] as { node: unknown; event: string }[],
  announced: [] as string[],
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
      announceForAccessibility: (words: string) => { reader.announced.push(words); },
      sendAccessibilityEvent: (node: unknown, event: string) => { reader.sent.push({ node, event }); },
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

// Stand-in play row using the real 3D Shell Song board and the "controls" bar (SS1.16 will wire this for real).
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
    Board: p => (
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
    ),
  };
  return { ...real, arcadePlays: { ...real.arcadePlays, 'shell-song': standIn } };
});

const { ArcadeGameScreen } = await import('../src/arcade/ArcadeScreen');
const { arcadeGames } = await import('../src/arcade/registry');
const { StoreProvider } = await import('../src/state/Store');
const { emptySave } = await import('../src/state/validation');
const { addLearner, selectLearner } = await import('../src/learn/learners');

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
  // The "controls" bar has no title and shows Map + Pause.
  expect(byTestID('arcade-header-middle')).toHaveLength(1);
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  vi.stubGlobal('__DEV__', false);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  gl.stage = null;
  reader.sent = [];
  reader.announced = [];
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
    it(`sends focus to Pause when the Pause sheet closes (${level}), and the next announcement follows`, async () => {
      await startRound(level);
      // Advance into Song 1 playback (2,400 ms opening rest + 100 ms into note 0).
      await wait(2500);
      await tap(labelled('Pause'));
      await wait(SHEET_MS);
      expect(sent().at(-1)).toMatchObject({ type: 'Text', label: 'Your game is paused' });

      reader.sent = [];
      reader.announced = [];
      await tap(button(/^Resume play$/));
      await wait(SHEET_MS);

      // Focus goes directly to the "controls" bar's Pause button, and stays there.
      expect(sent()).toEqual([expect.objectContaining({ type: 'Pressable', label: 'Pause' })]);
      expect(reader.sent.map(s => s.event)).toEqual(['focus']);
      // Resuming mid-playback restarts the song after 1.0 s rest, so "Listen, 2 notes" follows Pause focus.
      expect(reader.announced).toEqual(['Listen, 2 notes']);
    });
  }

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

    reader.sent = [];
    await act(async () => { lesson.props.onPlay(); });
    await wait(SHEET_MS);
    // Closing Teach returns to the still-open Pause sheet first; then Resume closes Pause into play -> focus to Pause.
    await tap(button(/^Resume play$/));
    await wait(SHEET_MS);
    expect(sent().at(-1)).toMatchObject({ type: 'Pressable', label: 'Pause' });
  });
});
