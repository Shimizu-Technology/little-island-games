/**
 * SS1.16 (issue #615): World 1 and Free Play 3D Shell Song board wired into the real `ArcadeGameScreen` and `Store`,
 * with the Phase 1 switch. The mixed-world dare row supplies its own switch.
 *
 * Uses the production entry, real `song3DRound`, real `SongRoundBoard`,
 * real `Song3DBoard`, real `SongPauseExtra`, real `SongPauseMeter`, real `Surface.web`, real `ArcadeGameScreen` and
 * real `StoreProvider`. Only the GL stage renderer stands in (`GLStage`), forwarding `onFrame(renderer, w, h, dt, shown)`
 * so the real frame meter and real board choreography run.
 *
 * Covers:
 * - World 1 proved seeds via `songScoredSeed` (verified against played Song 1 notes), Free Play raw entropy,
 *   `headerMode: "controls"`, `ownWeather: true`, World 1 star goals, 3D Helper copy, untouched `#222958` safe-area
 *   background, and the board filling #666's measured arena;
 * - SF-1 (`ArcadeBoardProps.dare`): undefined with no dare, Free Play, two-player match, young-child mode and other
 *   games; preserved on resume (Shell Pause/background resume and saved Reef `s.dare` restore); never remounts on
 *   mid-round re-render; suppresses 10 s idle Replay glow on `w1-6` and `w3-6` listen-only dares while keeping it
 *   without the dare;
 * - `SongPauseExtra` + `SongPauseMeter` on Pause (shown and fed only when `lagoonMeasurement === true`), reset via
 *   `onMap`, and live mid-round Helper toggle from Pause (including deferred Free Play ending after Pause closes);
 * - `onEnd` saves exactly once when leaving or backgrounding during the 1.2 s win ending, Free Play's 1.2 s
 *   out-of-hearts ending, or Free Play Finish; win sweep finishes inside 1.2 s before shared `"clear"` tone;
 *   `"Try again"` / `"Play again"` mounts a fresh board synchronously in the same act with no timer delay and Song 1 at 2.4 s;
 * - The two real-board Phase 1 save scenarios on SS1.09's fixtures (`tests/fixtures/song-saves/`):
 *   (a) full-board Free Play round (sixth name Tide displaces lowest row; lower score changes none; every learner's
 *       progress equal or higher; zero record reshaping);
 *   (b) `w1-6` with `"Listen-only song"` dare chosen and two slips (1 star, `helped: true`, dare mark earned);
 * - Build-38 and retired-2D saves load unchanged under the checkpoint switch with zero rescoring.
 */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactTestInstance, ReactTestRenderer } from 'react-test-renderer';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';
import type { ArcadeAction } from '../src/arcade/progress';
import type { ArcadeBoardProps } from '../src/arcade/plays';
import type { ArcadeTeachProps } from '../src/arcade/PlayTeaching';
import type { WorldId } from '../src/arcade/types';
import type { Save } from '../src/state/validation';
import type { Song3DStageFrame } from '../src/arcade/games/shell-song/scene/shore';
import type { SongView } from './helpers/song-saves-view';
import { UNRECORDED } from '../src/arcade/unrecorded';

const app = vi.hoisted(() => ({
  game: 'shell-song' as string,
  foreground: null as null | ((value: boolean) => void),
  actions: [] as unknown[],
  tones: [] as { key: string; at: number }[],
  gl: null as null | { onFrame: GLFrame; active: boolean },
  holdGL: false,
  releaseGL: null as null | (() => void),
  lastFrame: null as null | Song3DStageFrame,
  meter: true,
  weatherDraws: 0,
  nowMs: 0,
  reduced: false,
  reader: false,
  nativeSheetExit: false,
  announcements: [] as { text: string; at: number }[],
  window: { width: 393, height: 852, fontScale: 1 },
  speech: [] as { key: string; played: boolean }[],
  lessonPlayers: 0,
  lessonPlays: 0,
  lessonPlaying: 0,
  lessonDisposed: 0,
  shoresDisposed: 0,
  lessonSpeech: [] as { key: string; at: number }[],
  lessonToneTimes: [] as number[],
  lessonStopCalls: 0,
  lessonSpeaking: false,
  protectHubSpeech: false,
  hubSpeaking: false,
  refuseHubSpeech: false,
  refuseLessonSpeech: false,
}));

await vi.hoisted(async () => {
  const { default: Module } = await import('node:module');
  (Module as unknown as { _extensions: Record<string, (m: { exports: unknown }, path: string) => void> })._extensions['.wav'] = (m, path) => { m.exports = path; };
});
vi.mock('expo-audio', () => ({
  createAudioPlayer: () => {
    app.lessonPlayers++;
    let playing = false;
    const stop = () => { if (playing) app.lessonPlaying--; playing = false; };
    return {
      play() { app.lessonPlays++; app.lessonToneTimes.push(Date.now()); if (!playing) app.lessonPlaying++; playing = true; },
      pause: stop,
      remove() { stop(); app.lessonDisposed++; },
      seekTo: async () => {},
      addListener: () => ({ remove() {} }),
    };
  },
}));

vi.mock('../src/state/storage', async () => ({ storage: (await import('./helpers/reef-family-disk')).familyStorage }));
vi.mock('../src/arcade/saveAction', async importOriginal => {
  const real = await importOriginal<typeof import('../src/arcade/saveAction')>();
  return { ...real, applyArcadeAction: (...args: Parameters<typeof real.applyArcadeAction>) => { app.actions.push(args[1]); return real.applyArcadeAction(...args); } };
});
vi.mock('../src/arcade/kit3d/GLStage', async () => {
  const { useContext, useLayoutEffect } = await import('react');
  const { FirstFrame } = await import('../src/arcade/kit3d/firstFrame');
  return {
    GLStage: (p: { onFrame: GLFrame; active: boolean }) => {
      app.gl = p;
      const hold = useContext(FirstFrame);
      useLayoutEffect(() => {
        if (!app.holdGL || !hold) return;
        const release = hold();
        app.releaseGL = release;
        return release;
      }, [hold]);
      return null;
    },
  };
});
vi.mock('../src/arcade/games/shell-song/scene/shore', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/arcade/games/shell-song/scene/shore')>();
  class FakeShore {
    update(frame: Song3DStageFrame) { app.lastFrame = frame; }
    render() {}
    dispose() { app.shoresDisposed++; }
    setIslanderLook() {}
    setOutfit() {}
  }
  return { ...actual, ShoreWorld: FakeShore };
});
vi.mock('../src/arcade/games/shell-song/play/Surface', () => import('../src/arcade/games/shell-song/play/Surface.web'));
vi.mock('../src/atmosphere/GlobalWeatherLayer', () => ({ GlobalWeatherLayer: () => { app.weatherDraws++; return null; } }));
vi.mock('../src/islander/active', async () => { const { defaultLook } = await import('../src/islander/look'); return { useActiveIslanderLook: () => defaultLook }; });
vi.mock('../src/arcade/games/canoe-cargo/play/Backdrop', () => ({ CargoScene: () => null }));
vi.mock('../src/ui/fonts', () => ({ useNunitoLoaded: () => true }));
vi.mock('react-native', () => {
  class Value {
    timer?: ReturnType<typeof setTimeout>;
    constructor(public value: number) {}
    setValue(v: number) { this.value = v; }
    stopAnimation() { clearTimeout(this.timer); }
    interpolate() { return this; }
  }
  return {
    View: 'View', Image: 'Image', Text: 'Text', TextInput: 'TextInput', ScrollView: 'ScrollView', Switch: 'Switch',
    Pressable: 'Pressable', Modal: 'Modal', KeyboardAvoidingView: 'KeyboardAvoidingView',
    Keyboard: { dismiss: () => {} },
    BackHandler: { addEventListener: () => ({ remove: () => {} }) },
    AccessibilityInfo: { isScreenReaderEnabled: () => Promise.resolve(app.reader), addEventListener: () => ({ remove() {} }), sendAccessibilityEvent: () => {}, announceForAccessibility: (text: string) => app.announcements.push({ text, at: Date.now() }) },
    StyleSheet: { create: (s: object) => s, absoluteFill: {}, flatten: (s: unknown) => (Array.isArray(s) ? Object.assign({}, ...s.flat(9).filter(Boolean)) : s) },
    PanResponder: { create: () => ({ panHandlers: {} }) },
    Platform: { get OS() { return app.reader || app.nativeSheetExit ? 'ios' : 'web'; }, select: (o: Record<string, unknown>) => o.web ?? o.ios ?? o.default },
    Animated: {
      createAnimatedComponent: (c: unknown) => c, View: 'AnimatedView', Value,
      timing: (value: Value, { toValue, duration }: { toValue: number; duration: number }) => ({
        start(cb?: (r: { finished: boolean }) => void) {
          value.stopAnimation();
          if (app.nativeSheetExit && toValue === 0 && duration === 180) {
            value.timer = setTimeout(() => cb?.({ finished: true }), duration);
          } else cb?.({ finished: true });
        },
      }),
      spring: () => ({ start: () => {} }),
    },
    useWindowDimensions: () => app.window,
    AppState: { addEventListener: () => ({ remove() {} }) },
  };
});
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: 'SafeAreaView' }));
vi.mock('react-native-svg', () => ({ default: 'Svg', Circle: 'Circle', Defs: 'Defs', Ellipse: 'Ellipse', G: 'G', LinearGradient: 'LinearGradient', Path: 'Path', Rect: 'Rect', Stop: 'Stop', Text: 'SvgText' }));
vi.mock('react-native-reanimated', async () => {
  const { useRef } = await import('react');
  return {
    default: { View: 'AnimatedView', createAnimatedComponent: (c: unknown) => c },
    createAnimatedComponent: (c: unknown) => c,
    useSharedValue: (value: unknown) => useRef({ value, set(next: unknown) { this.value = next; } }).current,
    useAnimatedRef: () => useRef(null), useAnimatedReaction: () => {}, useAnimatedStyle: () => ({}), useDerivedValue: (f: () => unknown) => ({ value: f() }),
    measure: () => null, runOnJS: (f: (...args: unknown[]) => unknown) => f, cancelAnimation: () => {},
    Easing: { linear: 'linear', quad: 'quad', cubic: 'cubic', sin: 'sin', out: (f: unknown) => f, in: (f: unknown) => f, inOut: (f: unknown) => f },
    withDelay: (_: number, a: unknown) => a, withRepeat: (a: unknown) => a, withSequence: (...a: unknown[]) => a[0], withSpring: (v: number) => v, withTiming: (v: number) => v,
  };
});
vi.mock('react-native-gesture-handler', () => {
  const chain: Record<string, unknown> = new Proxy({}, { get: () => () => chain });
  return { GestureDetector: ({ children }: { children: unknown }) => children, Gesture: new Proxy({}, { get: () => () => chain }) };
});
vi.mock('expo-router', () => {
  const navigation = { setOptions() {} };
  return { router: { replace: () => {}, push: () => {} }, useNavigation: () => navigation, useLocalSearchParams: () => ({ game: app.game }), useIsFocused: () => true };
});
vi.mock('expo-constants', () => ({ default: { get expoConfig() { return { extra: { lagoonMeasurement: app.meter } }; } } }));
vi.mock('expo-haptics', () => ({ selectionAsync: async () => {}, impactAsync: async () => {}, notificationAsync: async () => {}, ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
vi.mock('../src/components/Audio', async () => ({ AudioPreferences: (await import('react')).createContext({}) }));
vi.mock('../src/components/motion', () => ({ easeOut: 0, nativeDriver: true, useReducedMotion: () => app.reduced }));
vi.mock('../src/components/Settings', () => ({ Settings: () => null }));
vi.mock('../src/components/SaveStatus', () => ({ SaveStatus: () => null }));
vi.mock('../src/components/Recovery', () => ({ Recovery: () => null }));
vi.mock('../src/arcade/RenderSpike', () => ({ RenderSpike: () => null }));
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
vi.mock('../src/arcade/audio', () => {
  const sayLesson = Object.assign((key: string) => {
    app.lessonSpeech.push({ key, at: Date.now() });
    if (app.hubSpeaking || app.refuseLessonSpeech) return false;
    app.lessonSpeaking = true;
    return true;
  }, { stop: () => { app.lessonStopCalls++; app.lessonSpeaking = false; } });
  return { useArcadeAudio: (_game: unknown, settings: Save['settings'], _music: boolean, active: boolean) => {
    const tone = Object.assign(
      (key: string) => { app.tones.push({ key, at: Date.now() }); },
      { hold: (key: string) => { app.tones.push({ key, at: Date.now() }); return { release() {} }; } },
    );
    return { say: (key: string) => {
      const played = active && settings.sound && settings.narration !== false && !UNRECORDED.has(key) && !app.refuseHubSpeech;
      app.speech.push({ key, played });
      if (played && app.protectHubSpeech) app.hubSpeaking = true;
      return played;
    }, sayLesson, tone };
  } };
});
vi.mock('../src/arcade/breakClock', () => ({ markArcadePlaying() {}, arcadeBreakDue: () => false, acknowledgeArcadeBreak() {} }));
vi.mock('../src/arcade/loop', async importOriginal => {
  const { useState } = await import('react');
  return { ...await importOriginal<typeof import('../src/arcade/loop')>(), useArcadeForeground: () => { const [front, set] = useState(true); app.foreground = set; return front; } };
});
vi.mock('../src/arcade/games/fruit-bat-flight/Art', () => ({ ShellMedal: () => null }));
vi.mock('../src/arcade/games/lagoon-run/three/Board3D', () => ({ Board3D: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/Board', () => ({ CrossingBoard: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseMeter', () => ({ CrossingPauseMeter: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/ShowMe', () => ({ CrossingLesson: () => null }));
vi.mock('../src/arcade/games/reef-builder/View', () => ({ ReefBoard: () => null }));
vi.mock('../src/arcade/games/shell-song/View', () => ({ SongBoard: (p: Record<string, unknown>) => React.createElement('mock-song-2d', p) }));
vi.mock('../src/arcade/games/scrolling/Art', () => ({ Scenery: () => null }));
vi.mock('../src/arcade/games/scrolling/Teaching', () => ({ Rehearsal: () => null }));
vi.mock('../src/arcade/games/grid/Art', () => ({ GridBackdrop: () => null }));
vi.mock('../src/arcade/action/Art', () => ({ Scene: () => null }));

const React = await import('react');
const h = React.createElement;
const { act, create } = await import('react-test-renderer');
const { family } = await import('./helpers/reef-family-disk');
const { songView, learnerId, expectOnlyRises, SONG_DARES } = await import('./helpers/song-saves-view');
const { measureArena, measureText, rectOf } = await import('./helpers/song-3d-mounted');
const Arcade = (await import('../src/app/arcade')).default;
const { arcadeDare, daresFor } = await import('../src/arcade/dares');
const { arcadePlays } = await import('../src/arcade/plays');
const { withSong3D } = await import('../src/arcade/games/shell-song/play/entry');
const { Song3DBoard } = await import('../src/arcade/games/shell-song/play/Board3D');
const { SongRoundBoard } = await import('../src/arcade/games/shell-song/play/RoundBoard');
// Warm the lazily loaded Show me module, as the board is above, so the sheet's React.lazy resolves from the module cache
// and the fake-timer waits below never race a cold import on a slow CI runner.
const { SongLesson } = await import('../src/arcade/games/shell-song/play/ShowMe');
const { resetSong3DTally, song3DTally } = await import('../src/arcade/games/shell-song/play/meter');
const { SONG3D_SWEEP_MS } = await import('../src/arcade/games/shell-song/play/tones');
const { SONG3D_HELPER_FREE_PLAY, SONG3D_HELPER_WORLDS, SONG3D_WORD_SPEECH, SONG3D_WORD_START_SPEECH } = await import('../src/arcade/games/shell-song/play/words');
const { SONG3D_WORD_PACE, song3DBaseStep } = await import('../src/arcade/games/shell-song/song/timing');
const { song3DLevel, song3DRules } = await import('../src/arcade/games/shell-song/song/levels3d');
const { provedSong, songScoredSeed } = await import('../src/arcade/games/shell-song/song/proved');
const { createSong3DState } = await import('../src/arcade/games/shell-song/song/state');
const { createReef, reefLevel } = await import('../src/arcade/games/reef-builder/engine');
const { StoreProvider, useStore } = await import('../src/state/Store');
const { personFor } = await import('../src/personalization/model');
const validation = await import('../src/state/validation');
const previous = await import('./fixtures/song-saves/previous-rules.mjs');

const fixture = (name: string) => readFileSync(new URL(`./fixtures/song-saves/${name}`, import.meta.url), 'utf8');
const OLD = 'family-3.0.0-28.json', NOW = 'program-4.0-d07ed6d0.json';
const BEFORE = () => JSON.parse(fixture('read-before-song.json')) as Record<string, { view: SongView; stored: string; encoded: string; storedUnchanged: boolean; writes: number }>;
const PRODUCTION = arcadePlays['shell-song'];

// Preload the lazy modules once after checking initial light mount, or let Suspense resolve under fake timers.
let root: ReactTestRenderer | undefined;
const seen: { store?: ReturnType<typeof useStore> } = {};
function Probe() { const s = useStore(); React.useLayoutEffect(() => { seen.store = s; }, [s]); return null; }
const store = () => seen.store!;
const storeReady = () => Boolean(seen.store?.ready);
const tick = (ms = 20) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const flush = () => act(async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); });

async function launch(worlds?: readonly (WorldId | 'endless')[], Board3D?: (props: ArcadeBoardProps) => React.ReactElement, Teach?: React.ComponentType<ArcadeTeachProps>) {
  const entry = worlds ? withSong3D(PRODUCTION, { on: new Set(worlds), Board3D }) : PRODUCTION;
  arcadePlays['shell-song'] = Teach ? { ...entry, Teach } : entry;
  seen.store = undefined;
  await act(async () => { root = create(h(StoreProvider, null, h(Arcade), h(Probe))); });
  for (let i = 0; i < 40 && !storeReady(); i++) { await flush(); await tick(10); }
  expect(storeReady(), 'store ready').toBe(true);
  await tick(30);
}
async function close() {
  if (root) { const r = root; root = undefined; await act(async () => { r.unmount(); }); }
  app.gl = null; app.lastFrame = null;
}

const textOf = (n: ReactTestInstance): string => n.children.map(c => (typeof c === 'string' ? c : textOf(c))).join('');
const screenText = () => textOf(root!.root);
const hosts = (id: string) => root!.root.findAll(n => typeof n.type === 'string' && (n.props.testID === id || n.props['data-testid'] === id));
const isHidden = (n: ReactTestInstance) => {
  for (let p: ReactTestInstance | null = n; p; p = p.parent) {
    if (p.props.visible === false || p.props.pointerEvents === 'none') return true;
    if (p.props.accessibilityElementsHidden) return true;
  }
  return false;
};
const pressables = (label: RegExp) => root!.root.findAll(n => typeof n.props.onPress === 'function' && !n.props.disabled && !isHidden(n) && (label.test(textOf(n)) || label.test(String(n.props.accessibilityLabel ?? ''))));
async function press(label: RegExp) {
  const found = pressables(label);
  expect(found.length, String(label)).toBeGreaterThan(0);
  await act(async () => { found[0].props.onPress(); });
  await tick(20);
}
async function flip(label: RegExp, value: boolean) {
  const found = root!.root.findAll(n => !isHidden(n) && (String(n.type) === 'Switch' || (typeof n.type === 'string' && n.props.accessibilityRole === 'switch')) && label.test(String(n.props.accessibilityLabel)));
  expect(found, String(label)).toHaveLength(1);
  await act(async () => { const props = found[0].props; if (props.onValueChange) props.onValueChange(value); else if (props.accessibilityState?.checked !== value) props.onPress(); });
  await tick(20);
}
async function pickLevel(id: string) {
  const find = () => root!.root.findAll(n => n.props.testID === `level-${id}` && typeof n.props.onPress === 'function');
  if (!find().length) {
    const world = id.split('-')[0], tab = world === 'learn' ? /^Discover$/ : new RegExp(`^World ${world.slice(1)}$`);
    const tabs = root!.root.findByProps({ testID: 'arcade-world-tabs' }).findAll(n => typeof n.props.onPress === 'function' && tab.test(textOf(n)));
    await act(async () => { tabs[0].props.onPress(); });
    await tick(20);
  }
  const level = find();
  expect(level.length, id).toBeGreaterThan(0);
  await act(async () => { level[0].props.onPress(); });
  await tick(20);
}
async function pickFreePlay() {
  const card = root!.root.findByProps({ testID: 'arcade-free-play-card' });
  await act(async () => { card.findAll(n => typeof n.props.onPress === 'function' && !n.props.disabled)[0].props.onPress(); });
  await tick(20);
}
async function selectLearner(id: string) { await act(async () => { store().selectLearner(id); }); await tick(20); }
const onDisk = () => JSON.parse(family.raw!) as Save;
const finishes = () => app.actions.filter(a => (a as ArcadeAction).type === 'finish') as Extract<ArcadeAction, { type: 'finish' }>[];

const board3D = () => root!.root.findAllByType(Song3DBoard);
async function frames(n: number, dt = 1 / 60, shown?: () => number[] | undefined) {
  await act(async () => { for (let i = 0; i < n; i++) app.gl!.onFrame({} as never, 393, 852, app.gl!.active ? dt : 0, shown); });
}
async function boardUp(size?: { width: number; height: number }) {
  for (let i = 0; i < 40 && board3D().length !== 1; i++) { await flush(); await tick(10); }
  expect(board3D(), 'real Song3DBoard mounted').toHaveLength(1);
  if (size) measureArena(root!, size);
  measureText(root!, false, 1, !size);
  expect(app.gl, 'GLStage mounted').not.toBeNull();
  await frames(2);
}
async function startRound(size?: { width: number; height: number }) {
  await press(/Let.s play|Show me & play/);
  if (pressables(/I.m ready/).length) await press(/I.m ready/);
  await boardUp(size);
}

/** Reads the live stage frame from the mounted Stage3D (just as the real GL loop does). */
function stageFrame(): Song3DStageFrame {
  const s = root!.root.findAll(n => typeof n.props.read === 'function' && n.props.layout)[0];
  return s.props.read();
}
let pointerId = 1;
async function tapShell(slot: number, hold = 190, gap = 60) {
  const f = stageFrame(), area = f.layout.shells[slot].area;
  const x = area.x + area.width / 2, y = area.y + area.height / 2;
  const field = rectOf(hosts('song3d-field')[0]), surface = hosts('song3d-touch')[0];
  const id = pointerId++;
  const ev = {
    pointerId: id, clientX: x, clientY: y, button: 0, preventDefault() {},
    currentTarget: { getBoundingClientRect: () => ({ left: field.x, top: field.y }), setPointerCapture() {} },
  };
  await act(async () => { surface.props.onPointerDown(ev); });
  await tick(hold);
  await act(async () => { surface.props.onPointerUp(ev); });
  await tick(gap);
}
async function watchSong(): Promise<number[]> {
  const seen: number[] = [];
  let last = -1;
  for (let ms = 0; ms < 25_000; ms += 20) {
    const f = stageFrame();
    if (f.phase === 'turn') return seen;
    const lit = f.shells?.findIndex(s => s?.light === 'lit') ?? -1;
    if (f.phase === 'playback' && lit >= 0 && lit !== last) seen.push(lit);
    last = lit;
    await tick(20);
  }
  throw new Error(`song never reached child's turn (phase=${stageFrame().phase})`);
}
async function tapFinishButton() {
  const btn = hosts('song3d-button-finish')[0];
  expect(btn, 'Finish button').toBeDefined();
  await act(async () => { btn.props.onPress(); });
  await tick(20);
}
const resultCard = () => pressables(/^(Try again|Play again|Next level)$/).length > 0;
const WORLDS_ON = ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'endless'] as const;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date', 'performance'], now: new Date('2026-12-28T10:00:00Z') });
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('__DEV__', false);
  Object.assign(app, { game: 'shell-song', foreground: null, actions: [], tones: [], gl: null, holdGL: false, releaseGL: null, lastFrame: null, meter: true, weatherDraws: 0, reduced: false, reader: false, nativeSheetExit: false, announcements: [], window: { width: 393, height: 852, fontScale: 1 }, speech: [], lessonPlayers: 0, lessonPlays: 0, lessonPlaying: 0, lessonDisposed: 0, shoresDisposed: 0 });
  app.lessonSpeech = [];
  app.lessonToneTimes = [];
  app.lessonStopCalls = 0;
  app.lessonSpeaking = false;
  app.protectHubSpeech = false;
  app.hubSpeaking = false;
  app.refuseHubSpeech = false;
  app.refuseLessonSpeech = false;
  resetSong3DTally();
  family.reset(fixture(NOW));
});
afterEach(async () => {
  try { await close(); } finally {
    arcadePlays['shell-song'] = PRODUCTION;
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});

// ---------------------------------------------------------------------------------------------------------------------

function lessonBoxStyle() {
  const boxes = hosts('song3d-lesson');
  expect(boxes, 'the lesson box stays mounted while the sheet leaves').toHaveLength(1);
  return boxes[0].props.style;
}

async function expectFullHeightExit(openStyle: ReturnType<typeof lessonBoxStyle>, size = { width: 317, height: 216 }) {
  expect(openStyle).toMatchObject({ ...size, borderRadius: 16, backgroundColor: '#9FDCEA' });
  expect(lessonBoxStyle()).toEqual(openStyle);
  expect(hosts('song3d-lesson-stage-box')).toHaveLength(0);
  expect(hosts('sheet-over-game')).toHaveLength(1);
  await tick(159);
  expect(lessonBoxStyle()).toEqual(openStyle);
  await tick(1);
  expect(hosts('song3d-lesson')).toHaveLength(0);
  expect(hosts('sheet-over-game')).toHaveLength(0);
}

describe('Sound a Word lesson narration at the screen boundary', () => {
  let reveal: (() => void) | undefined;
  function WaitingBoard({ firstFrame }: ArcadeBoardProps) {
    React.useLayoutEffect(() => { reveal = firstFrame?.(); return reveal; }, [firstFrame]);
    return h('View');
  }

  function setLessonSettings(narration = true) {
    const save = JSON.parse(fixture(NOW)) as Save;
    family.reset(JSON.stringify({ ...save, settings: { ...save.settings, sound: true, effects: true, narration } }));
  }

  async function openDemo(level: 'learn-1' | 'w1-1') {
    await pickLevel(level);
    await press(/Show me & play|How to play · show me/);
    for (let i = 0; i < 40 && !hosts('song3d-lesson').length; i++) { await flush(); await tick(10); }
    expect(hosts('song3d-lesson')).toHaveLength(1);
  }

  async function waitForPhoneme() {
    for (let elapsed = 0; elapsed < 12_000 && !app.lessonSpeech.length; elapsed += 100) await tick(100);
    expect(app.lessonSpeech[0]?.key).toMatch(/^arcade-phoneme-/);
  }

  it('keeps narration stable and releases the stage and voices as the full-height Word lesson closes', async () => {
    app.nativeSheetExit = true;
    setLessonSettings();
    await launch(['learn']);
    await openDemo('learn-1');
    await waitForPhoneme();
    const original = root!.root.findByType(SongLesson).props.onSay;
    app.window = { ...app.window, width: 392 };
    await act(async () => { root!.update(h(StoreProvider, null, h(Arcade), h(Probe))); });
    expect(root!.root.findByType(SongLesson).props.onSay).toBe(original);
    const openStyle = lessonBoxStyle();
    expect(hosts('song3d-lesson-stage-box')).toHaveLength(1);
    expect(app.lessonSpeaking).toBe(true);
    expect(app.lessonPlayers).toBeGreaterThan(0);
    await press(/^Close Show me$/i);
    expect(app.lessonSpeaking).toBe(false);
    expect(app.shoresDisposed).toBe(1);
    expect(app.lessonDisposed).toBe(app.lessonPlayers);
    await expectFullHeightExit(openStyle, { width: 316, height: 215 });
    const spoken = app.lessonSpeech.length;
    await tick(4_000);
    expect(app.lessonSpeech).toHaveLength(spoken);
  });

  it('stops screen narration on Close even when the lesson has no cleanup', async () => {
    function LessonWithoutCleanup({ active, onSay }: ArcadeTeachProps) {
      React.useLayoutEffect(() => { if (active) onSay?.('arcade-phoneme-s'); }, [active, onSay]);
      return null;
    }
    setLessonSettings();
    await launch(['learn'], undefined, LessonWithoutCleanup);
    await pickLevel('learn-1');
    await press(/Show me & play|How to play · show me/);
    expect(app.lessonSpeaking).toBe(true);
    await press(/^Close Show me$/i);
    expect(app.lessonSpeaking).toBe(false);
    expect(app.lessonStopCalls).toBe(1);
  });

  it('drops a phoneme silently when Hear how to play owns the narration player', async () => {
    setLessonSettings();
    await launch(['learn']);
    await openDemo('learn-1');
    app.protectHubSpeech = true;
    await press(/^Hear how to play$/);
    expect(app.hubSpeaking).toBe(true);
    await waitForPhoneme();
    expect(app.lessonSpeaking).toBe(false);
    expect(app.lessonPlays).toBe(0);
  });

  it('keeps the tone fallback with voices off', async () => {
    setLessonSettings(false);
    app.refuseLessonSpeech = true;
    await launch(['learn']);
    await openDemo('learn-1');
    await waitForPhoneme();
    expect(app.lessonPlays).toBeGreaterThan(0);
  });

  async function pauseOnCard() {
    await press(/^Let.s play$|Show me & play/);
    if (pressables(/I.m ready/i).length) await press(/I.m ready/i);
    await press(/^Pause$/);
    app.speech = [];
  }

  it.each([true, false])('from Pause starts the intro once and waits only if it played (%s)', async played => {
    setLessonSettings();
    await launch(['learn'], () => h('View'));
    await pickLevel('learn-1');
    await pauseOnCard();
    app.refuseHubSpeech = !played;
    await press(/^How to play$/);
    for (let i = 0; i < 40 && !hosts('song3d-lesson').length; i++) { await flush(); await tick(10); }
    expect(hosts('song3d-lesson')).toHaveLength(1);
    expect(app.speech).toEqual([{ key: SONG3D_WORD_SPEECH, played }]);
    expect(root!.root.findByType(SongLesson).props.introStarted).toBe(played ? true : undefined);
    await act(async () => { root!.update(h(StoreProvider, null, h(Arcade), h(Probe))); });
    await tick(4_000);
    expect(app.lessonSpeech.length > 0).toBe(!played);
    if (played) await waitForPhoneme();
    expect(app.speech).toEqual([{ key: SONG3D_WORD_SPEECH, played }]);
  });

  it('narrates another game’s How to play when opened from Pause and when replayed', async () => {
    app.game = 'beach-ball';
    const original = arcadePlays['beach-ball'];
    arcadePlays['beach-ball'] = { ...original, Board: () => h('View') };
    try {
      setLessonSettings();
      await launch();
      await pickLevel('w1-1');
      const key = original.speech(false, false, original.level('w1-1'));
      expect(UNRECORDED.has(key)).toBe(false);
      await pauseOnCard();
      await press(/^How to play$/);
      await tick(500);
      expect(app.speech).toEqual([{ key, played: true }]);
      await press(/^Hear how to play$/);
      expect(app.speech).toEqual([{ key, played: true }, { key, played: true }]);
    } finally { arcadePlays['beach-ball'] = original; }
  });

  it('cuts the lesson voice before start and skips both speech and stop at a held onset', async () => {
    app.reader = true;
    app.nativeSheetExit = true;
    setLessonSettings();
    await launch(['learn'], props => h(WaitingBoard, props));
    await openDemo('learn-1');
    await waitForPhoneme();
    const openStyle = lessonBoxStyle();
    const nextOnset = app.lessonSpeech[0].at + SONG3D_WORD_PACE.step;
    await tick(nextOnset - Date.now() - 150);
    expect(app.lessonSpeaking).toBe(true);
    await press(/ready · let.s play/i);
    expect(root!.root.findByType(SongLesson).props.held).toBe(true);
    expect(app.lessonSpeaking).toBe(false);
    expect(app.speech.at(-1)).toEqual({ key: SONG3D_WORD_START_SPEECH, played: true });
    const stops = app.lessonStopCalls;
    const announcements = app.announcements.length;
    await tick(160);
    expect(Date.now()).toBeGreaterThan(nextOnset);
    expect(root!.root.findByType(SongLesson).props.held).toBe(true);
    expect(app.lessonSpeech).toHaveLength(1);
    expect(app.lessonStopCalls).toBe(stops);
    expect(app.lessonPlays).toBe(0);
    expect(app.announcements).toHaveLength(announcements);
    await act(async () => reveal!());
    await tick(20);
    expect(app.shoresDisposed).toBe(1);
    expect(app.lessonDisposed).toBe(app.lessonPlayers);
    await expectFullHeightExit(openStyle);
    expect(app.lessonSpeech).toHaveLength(1);
  });

  it('keeps the w1 lesson quiet when the held sheet crosses the opening announcement', async () => {
    app.reader = true;
    setLessonSettings();
    await launch(['w1'], props => h(WaitingBoard, props));
    await openDemo('w1-1');
    await tick(300);
    expect(app.announcements.some(({ text }) => text === 'Listen, 2 notes')).toBe(false);
    await press(/ready · let.s play/i);
    const announced = app.announcements.length;
    await tick(180);
    expect(root!.root.findByType(SongLesson).props.held).toBe(true);
    expect(app.announcements).toHaveLength(announced);
    expect(app.lessonPlays).toBe(0);
  });

  it('keeps the w1 lesson quiet when the held sheet crosses a shell tone onset', async () => {
    app.reader = true;
    setLessonSettings();
    await launch(['w1'], props => h(WaitingBoard, props));
    await openDemo('w1-1');
    for (let elapsed = 0; elapsed < 5_000 && !app.lessonToneTimes.length; elapsed += 40) await tick(40);
    expect(app.lessonToneTimes).toHaveLength(1);
    const nextOnset = app.lessonToneTimes[0] + song3DBaseStep('level', 2);
    await tick(nextOnset - Date.now() - 150);
    await press(/ready · let.s play/i);
    const announced = app.announcements.length;
    await tick(160);
    expect(Date.now()).toBeGreaterThan(nextOnset);
    expect(root!.root.findByType(SongLesson).props.held).toBe(true);
    expect(app.lessonToneTimes).toHaveLength(1);
    expect(app.announcements).toHaveLength(announced);
  });
});

describe('SS1.17 the shared screen chooses the right Show me sheet', () => {
  async function openShoreLesson() {
    await launch();
    await pickLevel('w1-1');
    await press(/Show me & play|How to play · show me/);
    for (let i = 0; i < 40 && !hosts('song3d-lesson').length; i++) { await flush(); await tick(10); }
    expect(hosts('song3d-lesson')).toHaveLength(1);
  }

  async function showLesson(held: boolean) {
    const lesson = h(SongLesson, { learning: false, together: false, goal: 'Echo the song.', onTone: () => {}, held });
    await act(async () => { root!.update(h(StoreProvider, null, lesson, h(Probe))); });
  }

  async function startLessonWithSound(held: boolean) {
    const save = JSON.parse(fixture(NOW)) as Save;
    family.reset(JSON.stringify({ ...save, settings: { ...save.settings, sound: true, effects: true } }));
    app.reader = true;
    await launch();
    await showLesson(held);
  }

  it('keeps drawing a held lesson and drops its voices and reader lines', async () => {
    await startLessonWithSound(true);
    expect(app.gl!.active).toBe(true);
    await frames(1);
    const opening = app.lastFrame!;
    for (let i = 0; i < 100 && !hosts('song3d-lesson-dot-lit').length; i++) await tick(40);
    expect(hosts('song3d-lesson-dot-lit')).toHaveLength(1);
    expect(app.gl!.active).toBe(true);
    await frames(1);
    expect(app.lastFrame!.clock).toBeGreaterThan(opening.clock);
    expect(app.lastFrame!.shells?.some(shell => shell?.light === 'lit')).toBe(true);
    expect(app.lessonPlays).toBe(0);
    expect(app.announcements).toEqual([]);
    await showLesson(false);
    // The first note is still lit. Releasing the hold must not replay it or its reader line.
    await tick(100);
    expect(hosts('song3d-lesson-dot-lit')).toHaveLength(1);
    expect(app.lessonPlays).toBe(0);
    expect(app.announcements).toEqual([]);
    // A later note can play at its own scheduled time.
    for (let i = 0; i < 25 && !app.lessonPlays; i++) await tick(40);
    expect(app.lessonPlays).toBe(1);
    expect(app.announcements).toEqual([]);
  });

  it('cuts a voice already playing as soon as the lesson becomes held', async () => {
    await startLessonWithSound(false);
    for (let i = 0; i < 100 && !app.lessonPlaying; i++) await tick(40);
    expect(app.lessonPlaying).toBe(1);
    expect(app.announcements.some(({ text }) => /^Listen/.test(text))).toBe(true);
    await showLesson(true);
    expect(app.lessonPlaying).toBe(0);
    const plays = app.lessonPlays, lines = [...app.announcements];
    await tick(2500);
    expect(app.lessonPlays).toBe(plays);
    expect(app.announcements).toEqual(lines);
  });

  it('keeps the starting lesson drawing through the hold without affecting the round or its save', async () => {
    app.holdGL = true;
    app.nativeSheetExit = true;
    await openShoreLesson();
    const openStyle = lessonBoxStyle();
    for (let i = 0; i < 100 && !hosts('song3d-lesson-dot-lit').length; i++) await tick(40);
    expect(hosts('song3d-lesson-dot-lit')).toHaveLength(1);
    const lessonFrame = (): Song3DStageFrame => root!.root.findByType(SongLesson)
      .find(n => n.props.testID === 'song3d-lesson-stage' && typeof n.props.read === 'function').props.read();
    const lessonClock = lessonFrame().clock;

    await press(/I.m ready/);
    const saveAtHold = store().save, diskAtHold = family.raw;
    const writesAtHold = family.writes.length, actionsAtHold = app.actions.length;
    for (let i = 0; i < 20 && !board3D().length; i++) { await flush(); await tick(5); }
    expect(board3D()).toHaveLength(1);
    expect(root!.root.findByType(SongLesson).props.held).toBe(true);
    expect(app.releaseGL).toBeNull();

    measureText(root!);
    await flush();
    expect(app.releaseGL).toBeTypeOf('function');
    expect(root!.root.findByType(SongLesson).props.held).toBe(true);
    await tick(80);
    expect(root!.root.findByType(SongLesson).props.held).toBe(true);
    expect(lessonFrame().clock).toBeGreaterThan(lessonClock);
    const roundStage = board3D()[0].find(n => typeof n.props.read === 'function' && n.props.layout);
    expect(roundStage.props.read()).toMatchObject({ clock: 0, phase: 'rest' });
    expect(hosts('song3d-hud')).toHaveLength(0);

    await act(async () => { app.releaseGL!(); });
    await tick(20);
    expect(app.shoresDisposed).toBe(1);
    await expectFullHeightExit(openStyle);
    expect(app.actions).toHaveLength(actionsAtHold);
    expect(store().save).toEqual(saveAtHold);
    expect(family.writes).toHaveLength(writesAtHold);
    expect(family.raw).toBe(diskAtHold);
  });

  it('shows its own shore lesson, then frees the stage and all lesson voices on close', async () => {
    app.nativeSheetExit = true;
    const save = JSON.parse(fixture(NOW)) as Save;
    family.reset(JSON.stringify({ ...save, settings: { ...save.settings, sound: true, effects: true } }));
    await openShoreLesson();
    const openStyle = lessonBoxStyle();
    const intro = 'On the beach, Mina sings first. Watch the shells light up, then tap them in order. Miss one? Listen again.';
    expect(screenText()).toContain(intro);
    app.speech = [];
    await press(/^Hear how to play$/);
    expect(app.speech).toEqual([{ key: 'arcade-song-intro-3d', played: true }]);
    expect(screenText()).toContain(intro);
    expect(hosts('song3d-lesson-dot')).toHaveLength(2);
    for (let i = 0; i < 90 && !hosts('song3d-lesson-dot-lit').length; i++) await tick(40);
    expect(hosts('song3d-lesson-dot-lit')).toHaveLength(1);
    expect(stageFrame().phase).toBe('playback');
    expect(stageFrame().shells?.filter(shell => shell?.light === 'lit')).toHaveLength(1);
    for (let i = 0; i < 90 && !hosts('song3d-lesson-dot-filled').length; i++) await tick(40);
    const hand = hosts('song3d-lesson-hand');
    expect(hand).toHaveLength(1);
    expect(hosts('song3d-lesson-dot-filled')).toHaveLength(1);
    const { layout, shells } = stageFrame();
    const tapped = layout.shells[shells!.findIndex(shell => shell?.light === 'lit')].area;
    const { left, top } = hand[0].props.style;
    expect(left + 10).toBeCloseTo(tapped.x + tapped.width / 2);
    expect(top + 2).toBeCloseTo(tapped.y + tapped.height / 2 + 0.3 * layout.size);
    for (let i = 0; i < 90 && !hosts('song3d-lesson-rest').length; i++) await tick(40);
    expect(hosts('song3d-lesson-rest')).toHaveLength(1);
    expect(app.lessonPlayers).toBeGreaterThan(0);
    await press(/^Close Show me$/i);
    expect(app.shoresDisposed).toBe(1);
    expect(app.lessonDisposed).toBe(app.lessonPlayers);
    await expectFullHeightExit(openStyle);
    const players = app.lessonPlayers;
    const plays = app.lessonPlays;
    await tick(6500);
    expect(app.lessonPlayers).toBe(players);
    expect(app.lessonPlays).toBe(plays);
  });

  it('uses a taller, narrower lesson on a sideways phone', async () => {
    app.window = { width: 852, height: 393, fontScale: 1 };
    await openShoreLesson();
    expect(stageFrame().layout.arena).toEqual({ x: 0, y: 0, width: 342, height: 180 });
    expect(stageFrame().layout.tableScene).toBe(92);
  });

  it('keeps the lights and tap-back under Reduce Motion without drawing the moving hand', async () => {
    app.reduced = true;
    await openShoreLesson();
    await tick(2850);
    expect(stageFrame().reducedMotion).toBe(true);
    expect(hosts('song3d-lesson-dot-lit')).toHaveLength(1);
    for (let i = 0; i < 90 && !hosts('song3d-lesson-dot-filled').length; i++) await tick(40);
    expect(hosts('song3d-lesson-dot-filled')).toHaveLength(1);
    expect(hosts('song3d-lesson-hand')).toHaveLength(0);
    await tick(2000);
    expect(hosts('song3d-lesson-dot-filled')).toHaveLength(2);
    expect(hosts('song3d-lesson-rest')).toHaveLength(1);
    await tick(2000);
    expect(hosts('song3d-lesson-dot')).toHaveLength(2);
    for (let i = 0; i < 75 && !hosts('song3d-lesson-dot-lit').length; i++) await tick(40);
    expect(hosts('song3d-lesson-dot-lit')).toHaveLength(1);
    expect(hosts('song3d-lesson-hand')).toHaveLength(0);
  });
});

describe('SS1.16 World 1 and Free Play on the real screen and real 3D board', () => {
  it.each(['w1-1', 'endless'] as const)('routes the reader to the shell buttons and spaces out played notes on %s', async level => {
    app.reader = true;
    await launch();
    if (level === 'endless') await pickFreePlay();
    else await pickLevel(level);
    await startRound();
    expect(hosts('song3d-field')).toHaveLength(0);
    const count = level === 'endless' ? 4 : 3;
    const shells = Array.from({ length: count }, (_, slot) => hosts(`song3d-reader-shell-${slot}`)[0]);
    expect(shells.map(shell => shell.props.accessibilityRole)).toEqual(Array.from({ length: count }, () => 'button'));
    const notes = await watchSong();
    const listen = app.announcements.find(line => /^Listen/.test(line.text));
    const firstNote = app.tones.find(tone => tone.key.startsWith('song3d-voice-'));
    expect(listen).toBeDefined();
    expect(firstNote).toBeDefined();
    expect(firstNote!.at - listen!.at).toBeGreaterThanOrEqual(1800);
    expect(app.announcements.filter(line => line.text === 'Your turn')).toHaveLength(1);
    await act(async () => { shells[notes[0]].props.onPress(); });
    expect(hosts('song3d-dot-0')[0].props.style).toContainEqual({ backgroundColor: '#FFF8E8' });
  });

  it('serves only proved World 1 seeds (verified on played notes), raw entropy in Free Play, uses controls bar + ownWeather + 3D copy + #222958 background, fills #666\'s measured arena, and leaves W2 on 2D', async () => {
    await launch();
    // Safe-area gutter background in src/app/arcade.tsx stays #222958 untouched.
    const safeArea = root!.root.findByType('SafeAreaView' as never);
    const flatBg = [safeArea.props.style].flat(4).filter(Boolean).reduce((a, s) => ({ ...a, ...s }), {} as Record<string, unknown>);
    expect(flatBg.backgroundColor).toBe('#222958');

    // Pick a deterministic entropy value whose raw Song 1 pattern differs from the proved seed's Song 1 pattern.
    const w1Rules = song3DRules(song3DLevel('w1-1'));
    let chosenRand = 0.123456;
    for (let k = 1; k < 200; k++) {
      const r = k / 257;
      const raw = Math.floor(r * 0x100000000);
      const proved = songScoredSeed({ seeds: provedSong.levels['w1-1'] }, raw);
      const rawPat = createSong3DState(w1Rules, raw >>> 0, false).pattern.join(',');
      const provedPat = createSong3DState(w1Rules, proved, false).pattern.join(',');
      if (rawPat !== provedPat) { chosenRand = r; break; }
    }
    const randSpy = vi.spyOn(Math, 'random').mockReturnValue(chosenRand);

    await pickLevel('w1-1');
    for (const g of song3DLevel('w1-1').goals) expect(screenText()).toContain(g);
    expect(screenText()).toContain(SONG3D_HELPER_WORLDS);
    app.weatherDraws = 0;
    await startRound({ width: 393, height: 852 });
    randSpy.mockRestore();

    // Header mode "controls": Back and Pause only, no title bar; ownWeather skips GlobalWeatherLayer.
    expect(hosts('arcade-header-middle')).toHaveLength(1);
    expect(app.weatherDraws).toBe(0);

    // The board already fills its measured root. A later report from the shared arena does not replay the song.
    const arenaView = hosts('arcade-arena')[0];
    await act(async () => { arenaView.props.onLayout({ nativeEvent: { layout: { width: 393, height: 852 } } }); });
    expect(stageFrame().layout.arena).toEqual({ x: 0, y: 0, width: 393, height: 852 });
    // Still in opening rest before 2.4 s, then Song 1 starts at 2.4 s.
    await tick(1500);
    expect(stageFrame().phase).toBe('rest');
    await tick(1000);
    expect(stageFrame().phase).toBe('playback');

    // SF-2: prove the wired board actually plays the proved seed's Song 1, not raw entropy.
    const rawSeed = board3D()[0].props.seed;
    const servedW1 = songScoredSeed({ seeds: provedSong.levels['w1-1'] }, rawSeed);
    const rawPatternW1 = createSong3DState(w1Rules, rawSeed >>> 0, false).pattern;
    const expectedW1 = createSong3DState(w1Rules, servedW1, false).pattern;
    expect(rawPatternW1).not.toEqual(expectedW1);
    const playedW1 = await watchSong();
    expect(playedW1).toEqual([...expectedW1]);

    // Leave to map and check Free Play: 3D Helper copy and raw entropy (verified on played Song 1).
    await press(/^Map$/);
    await press(/Leave round/);
    await pickFreePlay();
    expect(screenText()).toContain(SONG3D_HELPER_FREE_PLAY);
    await startRound();
    expect(hosts('arcade-header-middle')).toHaveLength(1);
    expect(board3D()[0].props.level).toBe('endless');
    const fpRaw = board3D()[0].props.seed;
    const fpServed = songScoredSeed('endless', fpRaw);
    expect(fpServed).toBe(fpRaw >>> 0);
    const expectedFp = createSong3DState(song3DRules('endless'), fpServed, false).pattern;
    const playedFp = await watchSong();
    expect(playedFp).toEqual([...expectedFp]);

    // Leave and check W2-1: still 2D, no controls bar, 2D SongBoard mounted.
    await press(/^Map$/);
    await press(/Leave round/);
    await pickLevel('w2-1');
    expect(screenText()).not.toContain(SONG3D_HELPER_WORLDS);
    await press(/Let.s play|Show me & play/);
    if (pressables(/I.m ready/).length) await press(/I.m ready/);
    expect(board3D()).toHaveLength(0);
    expect(root!.root.findAll(n => String(n.type) === 'mock-song-2d')).toHaveLength(1);
    expect(hosts('arcade-header-middle')).toHaveLength(0);
  });

  it('Pause shows SongPauseExtra + SongPauseMeter only in test builds, onMap resets the tally, and Free Play Helper-off with 3 slips defers the ending until Pause closes', async () => {
    // Family build (lagoonMeasurement: false): frame meter never shown and shown() never called.
    app.meter = false;
    await launch();
    await pickLevel('w1-1');
    await startRound();
    expect(board3D()[0].props.measureFrames).toBe(false);
    let shownReads = 0;
    await frames(5, 1 / 60, () => { shownReads++; return undefined; });
    expect(shownReads).toBe(0);
    await press(/^Pause$/);
    await flush(); await tick(20);
    expect(hosts('song3d-pause-place')).toHaveLength(1);
    expect(hosts('song3d-frame-meter')).toHaveLength(0);
    await close();

    // Test build (lagoonMeasurement: true): frame meter counts frames, shows on Pause, resets onMap.
    app.meter = true;
    await launch();
    await pickFreePlay();
    await flip(/^Helper$/, true);
    await startRound();
    expect(board3D()[0].props.measureFrames).toBe(true);
    await frames(4, 1 / 60);
    await frames(1, 0.05); // 50 ms > 33 ms slow frame
    expect(song3DTally().frames).toBeGreaterThanOrEqual(4);
    expect(song3DTally().slow).toBeGreaterThanOrEqual(1);

    // Spend 3 hearts in Free Play with Helper ON (5 -> 2 hearts left).
    for (let slip = 0; slip < 3; slip++) {
      const notes = await watchSong();
      const wrong = (notes[0] + 1) % 4;
      await tapShell(wrong);
      // Wait past the slip show (2.58 s with Helper) so the slower replay begins.
      await tick(2500);
    }
    await watchSong();

    // Open Pause: place line + frame meter visible, then turn Helper OFF -> round ends, but ending waits for Pause to close!
    await press(/^Pause$/);
    await flush(); await tick(20);
    expect(hosts('song3d-pause-place')).toHaveLength(1);
    expect(textOf(hosts('song3d-pause-place')[0])).toBe('Free Play');
    expect(hosts('song3d-frame-meter')).toHaveLength(1);
    expect(textOf(hosts('song3d-frame-meter')[0])).toMatch(/Frame meter \(test build\).*% of frames slower than 33 ms/);

    const beforeFinish = finishes().length;
    await flip(/^Helper$/, false);
    await tick(2000);
    expect(resultCard(), 'ending never runs under Pause').toBe(false);
    expect(finishes().length - beforeFinish).toBe(0);

    // Close Pause: 1.2 s out-of-hearts ending plays now -> result card ("So close!") opens and saves once.
    await press(/^Resume play$/);
    await tick(600);
    expect(resultCard()).toBe(false);
    await tick(700);
    expect(resultCard()).toBe(true);
    expect(screenText()).toContain('So close!');
    expect(finishes().length - beforeFinish).toBe(1);
    expect(finishes().at(-1)).toMatchObject({ level: 'endless', stars: 0 });

    // Back to Map resets the frame tally via onMap.
    await press(/^Map$/);
    expect(song3DTally().frames).toBe(0);
  });
});

describe('SS1.16 onEnd save-once, win sweep inside 1.2 s, and fast Try again', () => {
  async function startAndReachWinEnding() {
    await pickLevel('w1-1');
    await startRound();
    // w1-1 has 2 songs (2 notes, then 3 notes).
    const s1 = await watchSong();
    for (const n of s1) await tapShell(n);
    const s2 = await watchSong();
    for (const n of s2) await tapShell(n);
    // Now inside the 1.2 s win ending!
    expect(stageFrame().phase).toBe('cheer');
  }

  it('leaving during the 1.2 s win ending saves exactly once', async () => {
    await launch();
    await startAndReachWinEnding();
    await tick(400);
    expect(resultCard()).toBe(false);
    await press(/^Pause$/);
    await press(/^Back to level map$/);
    expect(finishes()).toHaveLength(1);
    expect(finishes()[0]).toMatchObject({ level: 'w1-1', stars: 3 });
    await tick(2000);
    expect(finishes()).toHaveLength(1);
  });

  it('backgrounding during the 1.2 s win ending saves once, and finishing after resume saves nothing more', async () => {
    await launch();
    await startAndReachWinEnding();
    await tick(400);
    await act(async () => { app.foreground!(false); });
    await tick(50);
    expect(finishes()).toHaveLength(1);
    await act(async () => { app.foreground!(true); });
    await tick(50);
    if (pressables(/^Resume play$/).length) await press(/^Resume play$/);
    await tick(1400);
    expect(resultCard()).toBe(true);
    expect(screenText()).toContain('A song worth sharing');
    expect(finishes()).toHaveLength(1);
  });

  it('win sweep finishes inside 1.2 s before the shared "clear" result tone, and Play again mounts a fresh board synchronously in the same act with Song 1 at 2.4 s', async () => {
    await launch();
    await pickLevel('w1-1');
    await startRound();
    app.tones = [];
    const s1 = await watchSong();
    for (const n of s1) await tapShell(n);
    const s2 = await watchSong();
    for (const n of s2) await tapShell(n);
    await tick(1400);
    expect(resultCard()).toBe(true);
    const sweep = app.tones.find(t => t.key === 'song3d-sweep');
    const clear = app.tones.find(t => t.key === 'clear');
    expect(sweep, 'win sweep played').toBeDefined();
    expect(clear, 'shared clear result tone played').toBeDefined();
    // Sweep duration (1050 ms) fits inside the 1200 ms ending before the shared "clear" tone opens.
    expect(clear!.at - sweep!.at).toBeGreaterThanOrEqual(SONG3D_SWEEP_MS);
    expect(clear!.at - sweep!.at).toBeGreaterThanOrEqual(1200);

    // NIT-7: "Play again" mounts a fresh 3D board in the exact same act as the press (no timer delay), with Song 1 at 2.4 s.
    const playAgainBtn = pressables(/^Play again$/)[0];
    expect(playAgainBtn).toBeDefined();
    await act(async () => { playAgainBtn.props.onPress(); });
    expect(board3D(), 'fresh 3D board mounted synchronously in the same act as Play again').toHaveLength(1);
    await boardUp();
    // Song 1 starts at 2.4 s from measurement.
    await tick(2300);
    expect(stageFrame().phase).toBe('rest');
    await tick(150);
    expect(stageFrame().phase).toBe('playback');
  });

  it('leaving or backgrounding during Free Play\'s 1.2 s out-of-hearts ending saves once, and Try again mounts synchronously in the same act', async () => {
    await launch();
    for (const away of ['leave', 'background'] as const) {
      const before = finishes().length;
      await pickFreePlay();
      await startRound();
      // 3 slips in Free Play (Helper off -> 3 hearts -> out of hearts).
      for (let slip = 0; slip < 3; slip++) {
        const notes = await watchSong();
        await tapShell((notes[0] + 1) % 4);
        if (slip < 2) await tick(1950);
      }
      // Wait past the 3rd slip's timeline (2.08 s) so we are squarely inside the 1.2 s out-of-hearts ending.
      await tick(2000);
      expect(resultCard()).toBe(false);
      if (away === 'leave') {
        await press(/^Map$/);
        expect(screenText()).toContain('Your finished round will be saved.');
        await press(/Leave round/);
        expect(finishes().length - before, away).toBe(1);
      } else {
        await act(async () => { app.foreground!(false); });
        await tick(50);
        expect(finishes().length - before, away).toBe(1);
        await act(async () => { app.foreground!(true); });
        await tick(50);
        if (pressables(/^Resume play$/).length) await press(/^Resume play$/);
        await tick(1400);
        expect(resultCard()).toBe(true);
        expect(screenText()).toContain('So close!');
        expect(finishes().length - before, away).toBe(1);
        // NIT-7: "Try again" mounts a fresh board in the exact same act as the press (zero timer delay).
        const tryAgainBtn = pressables(/^Try again$/)[0];
        expect(tryAgainBtn).toBeDefined();
        await act(async () => { tryAgainBtn.props.onPress(); });
        expect(board3D(), 'fresh 3D board mounted synchronously in the same act as Try again').toHaveLength(1);
      }
    }
  });

  it('Free Play Finish saves exactly once', async () => {
    await launch();
    await pickFreePlay();
    await startRound();
    const s1 = await watchSong();
    for (const n of s1) await tapShell(n);
    await watchSong();
    await tapFinishButton();
    await tick(100);
    expect(resultCard()).toBe(true);
    expect(screenText()).toContain('A lovely place to stop');
    expect(finishes()).toHaveLength(1);
    expect(finishes()[0]).toMatchObject({ level: 'endless', stars: 0, score: 20 });
  });
});

describe('SS1.16 real-board Phase 1 save scenarios (on SS1.09 fixtures, zero reshaping)', () => {
  it('writes the same result as the previous rules after a real 3D round on the 3.0.0 save', async () => {
    family.reset(fixture(OLD));
    await launch();
    await selectLearner('family');
    const before = onDisk();
    await pickLevel('w1-8');
    await startRound();
    for (let song = 0; song < 3; song++) {
      const notes = await watchSong();
      for (const note of notes) await tapShell(note);
    }
    await tick(1400);
    expect(resultCard()).toBe(true);
    expect(finishes()).toHaveLength(1);
    const [finish] = finishes();
    expect(finish).toMatchObject({ level: 'w1-8', stars: 3, score: 90, facts: { replays: 0 } });
    const saved = onDisk();
    expect(previous.validArcade(saved.arcade)).toBe(true);
    expect(previous.migrateArcade(saved.arcade!)).toBe(saved.arcade);
    expect(saved.arcade).toEqual(previous.arcadeTransition(before.arcade, 'family', finish));
    expect(Object.keys(saved).sort()).toEqual(Object.keys(before).sort());
  });

  it('(a) full-board Free Play round on the real 3D board: sixth name displaces lowest, lower score changes none, every learner equal or higher', async () => {
    const before = BEFORE()[NOW];
    const tide = learnerId(validation.parseSave(fixture(NOW)), 'Tide');
    const songRows = (s: SongView['scores']) => s.filter(r => r.game === 'shell-song');
    const otherRows = (s: SongView['scores']) => s.filter(r => r.game !== 'shell-song');
    const lowest = songRows(before.view.scores).at(-1)!;

    await launch();
    await selectLearner(tide);
    await pickFreePlay();
    await startRound();
    // Play 6 real songs on the real 3D board: 2 + 3 + 4 + 5 + 6 + 7 = 27 taps -> 270 points (> lowest row).
    for (let song = 0; song < 6; song++) {
      const notes = await watchSong();
      for (const n of notes) await tapShell(n);
    }
    await watchSong();
    await tapFinishButton();
    await tick(100);
    expect(resultCard()).toBe(true);
    expect(finishes()).toHaveLength(1);
    expect(finishes()[0]).toMatchObject({ level: 'endless', stars: 0, score: 270, name: 'Tide' });
    expect(finishes()[0].score).toBeGreaterThan(lowest.score);

    let saved = onDisk();
    expect(previous.validArcade(saved.arcade)).toBe(true);
    expect(previous.migrateArcade(saved.arcade!)).toBe(saved.arcade);
    let after = songView(saved);
    expect(songRows(after.scores)).toHaveLength(5);
    expect(songRows(after.scores).map(r => r.name)).toContain('Tide');
    expect(songRows(after.scores).map(r => r.name)).not.toContain(lowest.name);
    expect(otherRows(after.scores)).toEqual(otherRows(before.view.scores));
    expect(after.people[tide].song.best).toBe(270);
    expectOnlyRises(before.view, after, 'real 3D Free Play first');

    const boardAfterFirst = after.scores;
    // Second Free Play round scoring below every row (1 song = 20 points): board unchanged, Tide's best stays 270.
    await press(/^Play again$/);
    await boardUp();
    const s1 = await watchSong();
    for (const n of s1) await tapShell(n);
    await watchSong();
    await tapFinishButton();
    await tick(100);
    expect(finishes()).toHaveLength(2);
    expect(finishes()[1]).toMatchObject({ level: 'endless', stars: 0, score: 20 });
    saved = onDisk();
    expect(previous.validArcade(saved.arcade)).toBe(true);
    after = songView(saved);
    expect(after.scores).toEqual(boardAfterFirst);
    expect(after.people[tide].song.best).toBe(270);
    expectOnlyRises(before.view, after, 'real 3D Free Play second');
  });

  it('(b) w1-6 with "Listen-only song" dare and two slips on the real 3D board: 1 star, helped: true, dare mark earned', async () => {
    const before = BEFORE()[NOW], fam = before.view.people.family;
    expect(fam.dares[0]).toBe(false);
    expect(fam.song.stars['w1-6']).toBeUndefined();

    await launch();
    await selectLearner('family');
    await pickLevel('w1-6');
    expect(screenText()).toContain('Listen-only song');
    await flip(/^Dare: Listen-only song/, true);
    await startRound();

    // Song 1 (2 notes): make 2 slips so the guide activates (`helped: true`), then finish Song 1 guided.
    for (let slip = 0; slip < 2; slip++) {
      const notes = await watchSong();
      await tapShell((notes[0] + 1) % 3);
      await tick(1800);
    }
    const guidedSong1 = await watchSong();
    for (const n of guidedSong1) await tapShell(n);
    // Songs 2 and 3 (3 and 4 notes): play cleanly with 0 Replays.
    for (let song = 1; song < 3; song++) {
      const notes = await watchSong();
      for (const n of notes) await tapShell(n);
    }
    await tick(1400);
    expect(resultCard()).toBe(true);
    expect(screenText()).toContain('A song worth sharing');
    expect(screenText()).toContain('Listen-only song');
    expect(finishes()).toHaveLength(1);
    expect(finishes()[0]).toMatchObject({ level: 'w1-6', stars: 1, dare: SONG_DARES[0].slot, helped: true, facts: { replays: 0 } });

    const saved = onDisk();
    expect(previous.validArcade(saved.arcade)).toBe(true);
    expect(previous.migrateArcade(saved.arcade!)).toBe(saved.arcade);
    const after = songView(saved);
    expect(after.people.family.dares).toEqual([true, false]);
    expect(after.people.family.song.stars).toEqual({ ...fam.song.stars, 'w1-6': 1 });
    expectOnlyRises(before.view, after, 'real 3D w1-6 dare');
  });

  it('build-38 and retired-2D Shell saves load unchanged through the mounted Arcade map and w1-1 card with zero progress writes and no rescoring', async () => {
    const before = BEFORE();
    for (const name of [OLD, NOW]) {
      const raw = fixture(name), pinned = before[name];
      family.reset(raw);
      app.actions = [];
      await launch();
      // Open the Shell map and a W1 level card under the checkpoint switch (NIT-2).
      expect(hosts('arcade-hero-banner')).toHaveLength(1);
      const writesBeforeCard = family.writes.length;
      await pickLevel('w1-1');
      for (const g of song3DLevel('w1-1').goals) expect(screenText()).toContain(g);
      expect(family.writes.length, `${name} opening w1-1 card writes nothing`).toBe(writesBeforeCard);
      const save = store().save;
      expect(store().recovery, name).toBeNull();
      expect(songView(save), name).toEqual(pinned.view);
      expect(songView(onDisk()), name).toEqual(pinned.view);
      // Opening the map dispatches only the standard visit mark, never a finish or rescore.
      expect(app.actions.every(a => (a as ArcadeAction).type === 'visit'), name).toBe(true);
      expect(finishes(), name).toHaveLength(0);
      expect(previous.validArcade(save.arcade), name).toBe(true);
      expect(previous.migrateArcade(save.arcade!), name).toBe(save.arcade);
      // Re-opening Arcade on the visited save writes zero bytes (map + w1-1 card).
      const visitedRaw = family.raw!;
      await close();
      family.reset(visitedRaw);
      await launch();
      await pickLevel('w1-1');
      expect(family.writes.length, `${name} re-open writes zero bytes`).toBe(0);
      expect(family.raw === visitedRaw, `${name} stored bytes untouched`).toBe(true);
      await close();
    }
  });
});

describe('SS1.19 real-screen world twists and saves with the test switch', () => {
  it('keeps the W3 card and board in 2D at the checkpoint', async () => {
    await launch();
    await pickLevel('w3-1');
    expect(screenText()).not.toContain('Repeat 4 growing songs');
    expect(screenText()).not.toContain('Shorter, slower songs and a longer look at the right shell. Same stars.');
    await press(/Let.s play|Show me & play/);
    if (pressables(/I.m ready/).length) await press(/I.m ready/);
    expect(board3D()).toHaveLength(0);
    expect(root!.root.findAll(n => String(n.type) === 'mock-song-2d')).toHaveLength(1);
  });

  it.each([
    { id: 'w2-1', shells: 4, goal: 'Repeat 3 growing songs', lengths: [2, 3, 4] },
    { id: 'w3-1', shells: 5, goal: 'Repeat 4 growing songs', lengths: [2, 3, 4, 5] },
    { id: 'w3-6', shells: 6, goal: 'Repeat 4 growing songs', lengths: [2, 2, 3, 4], helper: true, dare: 'Listen-only chorus' },
    { id: 'w4-8', shells: 6, goal: 'Echo 4 new songs', lengths: [2, 3, 4, 4], helper: true },
    { id: 'w5-8', shells: 6, goal: 'Echo 4 songs that repeat', lengths: [4, 6, 8, 10] },
    { id: 'w6-8', shells: 6, goal: 'Repeat 5 growing songs', lengths: [2, 3, 4, 5, 6] },
  ] as const)('$id plays its twist and saves through the existing Store', async row => {
    const { id, shells, goal, lengths } = row;
    const helper = 'helper' in row && row.helper === true;
    const dare = 'dare' in row ? row.dare : undefined;
    await launch(WORLDS_ON);
    await selectLearner('family');
    const before = songView(onDisk());
    await pickLevel(id);
    for (const line of [goal, 'Finish with 1 slip or fewer', 'Finish with no slips', 'Shorter, slower songs and a longer look at the right shell. Same stars.']) {
      expect(screenText(), id).toContain(line);
    }
    if (id === 'w5-8') expect(screenText()).toContain('Songs that repeat\u00a0·\u00a08');
    await flip(/^Helper$/, helper);
    if (dare) await flip(new RegExp(`^Dare: ${dare}`), true);
    app.weatherDraws = 0;
    await startRound();
    expect(hosts('arcade-header-middle')).toHaveLength(1);
    const { save, epoch } = store();
    const { home } = personFor(save);
    if (home.version !== 4) throw new Error('Expected a migrated Home save');
    const atmosphere = { timeOfDay: 'night', weather: 'rain' } as const;
    await act(async () => { store().personalize({ home: { ...home, atmosphere } }, { learner: 'family', epoch }); });
    await tick(20);
    expect(app.weatherDraws).toBe(0);
    expect(stageFrame().atmosphere).toEqual(atmosphere);
    expect(stageFrame().layout.shells).toHaveLength(shells);

    let lastSong: number[] = [];
    for (const length of lengths) {
      const song = await watchSong();
      expect(song, id).toHaveLength(length);
      if (id === 'w4-8') expect(song.slice(0, 2)).not.toEqual(lastSong.slice(0, 2));
      else if (id === 'w5-8') expect(song.slice(0, length / 2)).toEqual(song.slice(length / 2));
      else expect(song.slice(0, lastSong.length)).toEqual(lastSong);
      for (const note of song) await tapShell(note);
      lastSong = song;
    }
    if (id === 'w2-1' || id === 'w3-1' || id === 'w6-8') expect(new Set(lastSong).size).toBe(shells);
    await tick(1400);
    expect(resultCard()).toBe(true);
    const score = lengths.reduce<number>((sum, length) => sum + 10 * length, 0);
    expect(finishes()).toHaveLength(1);
    expect(finishes()[0]).toMatchObject({ level: id, stars: 3, score, facts: { replays: 0 } });
    expect(finishes()[0].helped).toBe(dare ? helper : undefined);
    expect(finishes()[0].dare).toBe(dare ? SONG_DARES[1].slot : undefined);

    const saved = onDisk(), after = songView(saved);
    expect(previous.validArcade(saved.arcade)).toBe(true);
    expect(previous.migrateArcade(saved.arcade!)).toBe(saved.arcade);
    expectOnlyRises(before, after, id);
    expect(after.people.family.song.stars).toEqual({ ...before.people.family.song.stars, [id]: 3 });
    expect(after.people.family.song.best).toBe(Math.max(before.people.family.song.best, score));
    expect(after.people.family.helper).toBe(helper);
    expect(after.people.family.dares).toEqual(dare ? [before.people.family.dares[0], true] : before.people.family.dares);
    expect(after.people.family.session).toBeNull();
    expect(after.scores).toEqual(before.scores);
  });
});

describe('SF-1: ArcadeBoardProps.dare and listen-only idle Replay glow', () => {
  it('suppresses 10 s idle Replay glow on w1-6 and w3-6 with the listen-only dare, keeps it without the dare, never remounts mid-round, and preserves the dare on Shell resume', async () => {
    // Unlock all worlds so w3-6 is open alongside w1-6.
    const saved = JSON.parse(fixture(NOW)) as Save;
    saved.arcade = { ...saved.arcade!, unlockAll: true };
    family.reset(JSON.stringify(saved));
    await launch(['w1', 'w3', 'endless']);
    await selectLearner('family');

    for (const [id, title] of [['w1-6', 'Listen-only song'], ['w3-6', 'Listen-only chorus']] as const) {
      const dareEntry = daresFor('shell-song', id)[0];
      expect(dareEntry.title).toBe(title);

      // 1) Dare ON: board receives `dare`, `listenOnly === true`, and 10 s idle on child's turn shows NO Replay glow.
      await pickLevel(id);
      await flip(new RegExp(`^Dare: ${title}`), true);
      await startRound();
      const roundBoard = root!.root.findAllByType(SongRoundBoard)[0];
      expect(roundBoard.props.dare, `${id} dare prop`).toEqual(dareEntry);
      expect(board3D()[0].props.listenOnly, `${id} listenOnly`).toBe(true);
      await watchSong();
      await tick(11_000);
      expect(hosts('song3d-replay-glow'), `${id} no glow with dare`).toHaveLength(0);

      // Condition 3 & resumed Shell round: mid-round re-renders (Pause + Helper toggle + background/foreground + Resume)
      // keep the exact same board instance (`Stage3D.props.read` identity unchanged), preserve `dare`, and keep glow off.
      const beforeInstance = board3D()[0];
      await press(/^Pause$/);
      await flush(); await tick(20);
      await act(async () => { app.foreground!(false); });
      await tick(20);
      await act(async () => { app.foreground!(true); });
      await tick(20);
      await press(/^Resume play$/);
      expect(board3D()[0], `${id} same board instance after resume`).toBe(beforeInstance);
      expect(root!.root.findAllByType(SongRoundBoard)[0].props.dare, `${id} dare preserved on resume`).toEqual(dareEntry);
      await watchSong();
      await tick(11_000);
      expect(hosts('song3d-replay-glow'), `${id} still no glow after Shell resume`).toHaveLength(0);

      // Leave back to map and replay same level WITHOUT dare: `dare === undefined`, glow shows after 10 s idle.
      await press(/^Map$/);
      await press(/Leave round/);
      await pickLevel(id);
      await flip(new RegExp(`^Dare: ${title}`), false);
      await startRound();
      expect(root!.root.findAllByType(SongRoundBoard)[0].props.dare, `${id} no dare`).toBeUndefined();
      expect(board3D()[0].props.listenOnly, `${id} listenOnly false`).toBe(false);
      await watchSong();
      await tick(11_000);
      expect(hosts('song3d-replay-glow'), `${id} glow shows without dare`).toHaveLength(1);

      await press(/^Map$/);
      await press(/Leave round/);
    }
  });

  it('passes dare as undefined for Free Play, young-child mode, two-player match, and other games\' no-dare rounds; restores dare on a resumed saved round (s.dare)', async () => {
    const reefOrig = arcadePlays['reef-builder'];
    const beachOrig = arcadePlays['beach-ball'];
    const seenDares: { tag: string; dare: unknown }[] = [];
    const spyBoard = (tag: string) => (p: { dare?: unknown }) => { seenDares.push({ tag, dare: p.dare }); return null as unknown as React.ReactElement; };
    try {
      // 1) Shell Song Free Play -> dare === undefined. Choosing Free Play clears any chosen dare (`choose()`), so this checks
      // that no dare can be chosen there, not the screen's round gate.
      await launch();
      await pickFreePlay();
      await startRound();
      expect(root!.root.findAllByType(SongRoundBoard)[0].props.dare).toBeUndefined();
      expect(board3D()[0].props.listenOnly).toBe(false);
      await close();

      // 2) Shell Song young-child mode -> dare === undefined even on w1-6. Young-child mode hides the dare choice, and the
      // Arcade screen has no young-child toggle, so this checks that no dare can be chosen, not the screen's round gate.
      const youngSave = JSON.parse(fixture(NOW)) as Save;
      youngSave.settings = { ...youngSave.settings, learningComfort: { ...(youngSave.settings.learningComfort ?? {}), family: { offers: true, opening: 1, youngChild: true } } };
      family.reset(JSON.stringify(youngSave));
      await launch();
      await selectLearner('family');
      await pickLevel('w1-6');
      expect(screenText()).not.toContain('Listen-only song');
      await startRound();
      expect(root!.root.findAllByType(SongRoundBoard)[0].props.dare).toBeUndefined();
      expect(board3D()[0].props.listenOnly).toBe(false);
      await close();

      // 3) Two-player match -> dare === undefined, even when a dare was chosen solo first (review 2 SF-A): choosing
      // 2 players hides the dare choice but keeps its state, so only the screen's `!together` launch rule keeps it off.
      app.game = 'beach-ball';
      arcadePlays['beach-ball'] = { ...beachOrig, Board: spyBoard('beach-2p') };
      const beachSave = JSON.parse(fixture(NOW)) as Save;
      beachSave.arcade = { ...beachSave.arcade!, unlockAll: true };
      family.reset(JSON.stringify(beachSave));
      await launch();
      await pickLevel('w2-1');
      await flip(/^Dare: Rally of 6/, true);
      await press(/^2 players$/i);
      await press(/Let.s play|Show me & play/);
      if (pressables(/I.m ready/).length) await press(/I.m ready/);
      expect(seenDares.filter(x => x.tag === 'beach-2p').at(-1)).toEqual({ tag: 'beach-2p', dare: undefined });
      await close();

      // 4) Other game (reef-builder w1-4) with no dare -> dare === undefined.
      app.game = 'reef-builder';
      arcadePlays['reef-builder'] = { ...reefOrig, Board: spyBoard('reef-no-dare') };
      family.reset(fixture(NOW));
      await launch();
      await pickLevel('w1-4');
      await press(/Let.s play|Show me & play/);
      if (pressables(/I.m ready/).length) await press(/I.m ready/);
      expect(seenDares.filter(x => x.tag === 'reef-no-dare').at(-1)).toEqual({ tag: 'reef-no-dare', dare: undefined });
      await close();

      // 5) Resumed saved round via existing s.dare restore path -> board gets its dare back.
      const reefDare = daresFor('reef-builder', 'w1-4')[0];
      const resumedSave = JSON.parse(fixture(NOW)) as Save;
      const reefState = createReef(reefLevel('w1-4'), 42, false);
      resumedSave.arcade = {
        ...resumedSave.arcade!,
        people: {
          ...resumedSave.arcade!.people,
          family: {
            ...resumedSave.arcade!.people.family,
            session: { version: 1, game: 'reef-builder', round: 'resumed-reef-dare', state: reefState, dare: reefDare.slot },
          },
        },
      };
      family.reset(JSON.stringify(resumedSave));
      arcadePlays['reef-builder'] = { ...reefOrig, Board: spyBoard('reef-resumed') };
      await launch();
      await selectLearner('family');
      await press(/Continue/i);
      expect(seenDares.filter(x => x.tag === 'reef-resumed').at(-1)).toEqual({ tag: 'reef-resumed', dare: arcadeDare(reefDare.slot) });
    } finally {
      arcadePlays['reef-builder'] = reefOrig;
      arcadePlays['beach-ball'] = beachOrig;
    }
  });
});
