/**
 * SS1.16 (issue #615), binding condition: with `SONG_3D` empty, a played 2D Shell Song round stores exactly the bytes
 * it stores today. Runs on the real `ArcadeGameScreen`, real `StoreProvider`, real `arcadePlays['shell-song']`, real
 * `withSong3D` (no stubs on `withSong3D` or `SongBoard`), on a fixed clock and fixed entropy.
 *
 * Plays two real 2D rounds with real shell taps: W1-1 cleared end to end, then a Free Play round finished via Finish.
 * Every write to `storage.set` is recorded in order and hashed. A 1-byte change to what the 2D entry or board writes
 * fails this test.
 */
import { createHash } from 'node:crypto';
import React, { createContext, useRef } from 'react';
import TestRenderer, { act, type ReactTestInstance } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { arenaHost, arenaOf } from './helpers/arena';

const disk = vi.hoisted(() => ({ raw: null as string | null, writes: [] as string[] }));

vi.mock('../src/state/storage', () => ({
  storage: {
    get: async () => disk.raw,
    set: async (raw: string) => { disk.raw = raw; disk.writes.push(raw); },
    preserve: async () => {},
  },
}));
vi.mock('../src/arcade/games/canoe-cargo/play/Backdrop', () => ({ CargoScene: () => null }));
vi.mock('../src/ui/fonts', () => ({ useNunitoLoaded: () => false }));
vi.mock('react-native', () => {
  class Value { constructor(public value: number) {} setValue(v: number) { this.value = v; } stopAnimation() {} interpolate() { return this; } }
  return {
    View: 'View', Image: 'Image', Text: 'Text', TextInput: 'TextInput', ScrollView: 'ScrollView', Switch: 'Switch',
    Pressable: 'Pressable', Modal: 'Modal', KeyboardAvoidingView: 'KeyboardAvoidingView',
    Keyboard: { dismiss: () => {} },
    BackHandler: { addEventListener: () => ({ remove: () => {} }) },
    AccessibilityInfo: { sendAccessibilityEvent: () => {}, announceForAccessibility: () => {} },
    StyleSheet: { create: (s: object) => s, absoluteFill: {}, flatten: (s: unknown) => (Array.isArray(s) ? Object.assign({}, ...s.flat(9).filter(Boolean)) : s) },
    PanResponder: { create: () => ({ panHandlers: {} }) },
    Platform: { OS: 'ios', select: (o: Record<string, unknown>) => o.ios },
    Animated: {
      createAnimatedComponent: (c: unknown) => c, View: 'AnimatedView', Value,
      timing: () => ({ start: (cb?: (r: { finished: boolean }) => void) => cb?.({ finished: true }) }),
      spring: () => ({ start: () => {} }),
    },
    useWindowDimensions: () => ({ width: 390, height: 844, fontScale: 1 }),
    AppState: { addEventListener: () => ({ remove() {} }) },
  };
});
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
vi.mock('react-native-svg', () => ({ default: 'Svg', Circle: 'Circle', Defs: 'Defs', Ellipse: 'Ellipse', G: 'G', LinearGradient: 'LinearGradient', Path: 'Path', Rect: 'Rect', Stop: 'Stop', Text: 'SvgText' }));
vi.mock('react-native-reanimated', () => ({
  default: { View: 'AnimatedView', createAnimatedComponent: (c: unknown) => c },
  createAnimatedComponent: (c: unknown) => c,
  useSharedValue: (value: unknown) => useRef({ value, set(next: unknown) { this.value = next; } }).current,
  useAnimatedRef: () => useRef(null), useAnimatedReaction: () => {}, useAnimatedStyle: () => ({}),
  useDerivedValue: (f: () => unknown) => ({ value: f() }), measure: () => null,
  runOnJS: (f: (...args: unknown[]) => unknown) => f, cancelAnimation: () => {},
  Easing: { linear: 'linear', quad: 'quad', cubic: 'cubic', sin: 'sin', out: (f: unknown) => f, in: (f: unknown) => f, inOut: (f: unknown) => f },
  withDelay: (_: number, a: unknown) => a, withRepeat: (a: unknown) => a, withSequence: (...a: unknown[]) => a[0], withSpring: (v: number) => v, withTiming: (v: number) => v,
}));
vi.mock('react-native-gesture-handler', () => {
  const chain: Record<string, unknown> = new Proxy({}, { get: () => () => chain });
  return { GestureDetector: ({ children }: { children: React.ReactNode }) => children, Gesture: new Proxy({}, { get: () => () => chain }) };
});
vi.mock('expo-router', () => { const navigation = { setOptions() {} }; return { router: { replace: vi.fn(), push: vi.fn() }, useNavigation: () => navigation }; });
vi.mock('expo-constants', () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock('expo-haptics', () => ({ selectionAsync: async () => {}, impactAsync: async () => {}, notificationAsync: async () => {}, ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
vi.mock('../src/components/Audio', () => ({ AudioPreferences: createContext({}) }));
vi.mock('../src/components/motion', () => ({ easeOut: 0, nativeDriver: true, useReducedMotion: () => true }));
vi.mock('../src/components/Settings', () => ({ Settings: () => null }));
vi.mock('../src/components/SaveStatus', () => ({ SaveStatus: () => null }));
vi.mock('../src/islander/Companion', () => ({ Companion: 'Companion' }));
vi.mock('../src/islander/rig/Islander', () => ({ Islander: 'Islander', IslanderDesk: 'IslanderDesk' }));
vi.mock('../src/personalization/LearnerChip', () => ({ LearnerChip: () => null }));
vi.mock('../src/badges/ResultCard', () => ({ BadgeResultCard: () => null }));
vi.mock('../src/arcade/PlayScene', () => ({ PlayScene: 'PlayScene' }));
vi.mock('../src/arcade/Teaching', async () => {
  const { createElement } = await import('react');
  return { Teaching: ({ onPlay }: { onPlay: () => void }) => createElement('Pressable', { onPress: onPlay, accessibilityLabel: 'I’m ready' }) };
});
vi.mock('../src/arcade/TreasureArt', () => ({ ChestArt: () => null }));
vi.mock('../src/arcade/audio', () => ({ useArcadeAudio: () => ({ say() {}, tone() {} }) }));
vi.mock('../src/arcade/breakClock', () => ({ markArcadePlaying() {}, arcadeBreakDue: () => false, acknowledgeArcadeBreak() {} }));
vi.mock('../src/arcade/loop', async importOriginal => ({ ...await importOriginal<typeof import('../src/arcade/loop')>(), useArcadeForeground: () => true }));
vi.mock('../src/arcade/games/fruit-bat-flight/Art', () => ({ ShellMedal: () => null }));
vi.mock('../src/arcade/games/lagoon-run/three/Board3D', () => ({ Board3D: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/Board', () => ({ CrossingBoard: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseMeter', () => ({ CrossingPauseMeter: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/ShowMe', () => ({ CrossingLesson: () => null }));
vi.mock('../src/arcade/games/reef-builder/View', () => ({ ReefBoard: () => null }));
vi.mock('../src/arcade/games/scrolling/Art', () => ({ Scenery: () => null }));
vi.mock('../src/arcade/games/scrolling/Teaching', () => ({ Rehearsal: () => null }));
vi.mock('../src/arcade/games/grid/Art', () => ({ GridBackdrop: () => null }));
vi.mock('../src/arcade/action/Art', () => ({ Scene: () => null }));

const { ArcadeGameScreen } = await import('../src/arcade/ArcadeScreen');
const { arcadeGames } = await import('../src/arcade/registry');
const { StoreProvider } = await import('../src/state/Store');
const { emptySave } = await import('../src/state/validation');
const { addLearner, selectLearner } = await import('../src/learn/learners');
const { SongBoard } = await import('../src/arcade/games/shell-song/View');
const { SONG_3D } = await import('../src/arcade/games/shell-song/play/choose');

/** Exact SHA-256 of the 6 deterministic 2D storage writes on `program/4.0` at f3fa34e3 (recorded once, pinned). */
const PINNED = 'ec079eea828a7fdeb68378924f6e619eb2b9028e15e86a7a14e928e9c1f1125e';
const textOf = (n: ReactTestInstance): string => n.children.map(c => (typeof c === 'string' ? c : textOf(c))).join('');
let root: ReturnType<typeof TestRenderer.create> | undefined;
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date', 'performance'], now: new Date('2026-12-01T10:00:00Z') });
  vi.stubGlobal('requestAnimationFrame', (cb: (t: number) => void) => setTimeout(() => cb(Date.now()), 16));
  vi.stubGlobal('cancelAnimationFrame', (id: ReturnType<typeof setTimeout>) => clearTimeout(id));
  vi.stubGlobal('__DEV__', false);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.spyOn(Math, 'random').mockReturnValue(0.25);
  disk.writes = [];
  disk.raw = JSON.stringify({ ...emptySave(), learning: selectLearner(addLearner(undefined, 'Tester', 'tester'), 'tester') });
});
afterEach(async () => {
  try { if (root) await act(async () => { root!.unmount(); }); } finally {
    root = undefined;
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});

const pressables = (label: RegExp) => root!.root.findAll(n => typeof n.props.onPress === 'function' && !n.props.disabled && (label.test(textOf(n)) || label.test(String(n.props.accessibilityLabel ?? ''))));
async function press(label: RegExp) {
  const found = pressables(label);
  expect(found.length, String(label)).toBeGreaterThan(0);
  await act(async () => { found[0].props.onPress(); });
  await wait(20);
}
const shellButtons = () => root!.root.findAll(n => typeof n.type === 'string' && typeof n.props.onPressIn === 'function' && /^Shell \d+$/.test(String(n.props.accessibilityLabel ?? '')));
const shellEnabled = () => shellButtons().some(b => !b.props.disabled);

/** Watches the 2D SongBoard play one song by reading each shell's selected state across animation frames, then taps it back. */
async function play2DSong() {
  const seen: number[] = [];
  let last = -1;
  for (let ms = 0; ms < 15_000 && !shellEnabled(); ms += 20) {
    await wait(20);
    const buttons = shellButtons();
    const lit = buttons.findIndex(b => b.props.accessibilityState?.selected);
    if (lit >= 0 && lit !== last) seen.push(lit);
    last = lit;
  }
  expect(shellEnabled(), '2D shell buttons became enabled').toBe(true);
  expect(seen.length, 'watched at least 2 notes').toBeGreaterThanOrEqual(2);
  for (const idx of seen) {
    const btn = shellButtons()[idx];
    expect(btn.props.disabled, `shell ${idx + 1} enabled`).toBe(false);
    await act(async () => { btn.props.onPressIn({}); btn.props.onPressOut?.({}); });
    await wait(60);
  }
  await wait(400);
  return seen;
}

const digest = () => createHash('sha256').update(JSON.stringify(disk.writes)).digest('hex');

it('with SONG_3D empty, a played 2D W1-1 round and 2D Free Play round write the exact same bytes as today', async () => {
  expect(SONG_3D.size).toBe(0);
  const game = arcadeGames.find(g => g.id === 'shell-song')!;
  await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeGameScreen game={game}/></StoreProvider>, { createNodeMock: arenaHost(() => arenaOf({ width: 390, height: 844 }, { top: 0, bottom: 0, left: 0, right: 0 })) }); });
  await wait(60);

  // Real 2D W1-1 round: 3 growing phrases (2, 3, 4 notes).
  await act(async () => { root!.root.findAll(n => n.props.testID === 'level-w1-1' && typeof n.props.onPress === 'function')[0].props.onPress(); });
  await wait(20);
  await press(/Show me & play/);
  await press(/I.m ready/);
  expect(root!.root.findAllByType(SongBoard)).toHaveLength(1);
  for (let phrase = 0; phrase < 3; phrase++) await play2DSong();
  await wait(1500);
  expect(pressables(/^Map$|Play again|Next level/i).length).toBeGreaterThan(0);

  // Real 2D Free Play round: 1 song + Finish.
  await press(/^Map$/);
  await wait(40);
  const free = root!.root.findByProps({ testID: 'arcade-free-play-card' }).findAll(n => typeof n.props.onPress === 'function' && !n.props.disabled)[0];
  await act(async () => { free.props.onPress(); });
  await wait(20);
  await press(/Let.s play/);
  expect(root!.root.findAllByType(SongBoard)).toHaveLength(1);
  await play2DSong();
  // Wait for the next phrase's watch to finish so Finish is active, then tap Finish.
  for (let ms = 0; ms < 10_000 && !shellEnabled(); ms += 20) await wait(20);
  await press(/Finish my free-play song/);
  await wait(1500);

  const saved = JSON.parse(disk.raw!);
  const tester = saved.arcade.people.tester;
  expect(tester.games['shell-song'].stars['w1-1']).toBe(3);
  expect(tester.games['shell-song'].best).toBeGreaterThanOrEqual(90);
  expect(disk.writes.length).toBeGreaterThanOrEqual(4);
  if (process.env.SONG_PIN) console.log('PINNED', digest(), disk.writes.length);
  expect(digest()).toBe(PINNED);
});
