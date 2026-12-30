/**
 * The screen covers a game's own Show me lesson, and holds its intro, only where the lesson draws in 3D (`lesson3D` on
 * the entry, else the hub's `LESSON_3D_BY_GAME`, lessonTables.ts). That answer is the screen's, so it must match what each
 * real lesson draws: here every real play entry's own lesson is drawn on every level it is shown for (`ownLesson`), and
 * Free Play, with the 3D stage replaced by a counter. A lesson that draws a GLStage must be coverable on that level, and
 * one that draws none (Lagoon Run's 2D rehearsal) must not be.
 *
 * Each lesson is drawn alone and together (two players), its views are laid out (their onLayout fires) and a few
 * display frames run before its stages are counted, so a stage that waits for its box's size or a frame is seen.
 * What this cannot see: a stage gated on something later than that (an effect after a timer, a sound finishing, a
 * press, the app's real layout pass or a GL context), or one only a real device's layout would bring up. Those would
 * read as "no GLStage" here; a game's own screen tests and the on-screen checks cover them.
 */
import React, { createContext, Suspense } from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const stage = vi.hoisted(() => ({ mounts: 0, loading: 0, frames: [] as ((t: number) => void)[] }));
// Shell Song's lesson plays recorded notes: a sound file resolves to its path, as an illustration does.
await vi.hoisted(async () => {
  const { default: Module } = await import('node:module');
  (Module as unknown as { _extensions: Record<string, (m: { exports: unknown }, path: string) => void> })._extensions['.wav'] = (m, path) => { m.exports = path; };
});

// Every lazily loaded lesson counts its load while it is in flight, so a draw waits for its code, not for a guess.
vi.mock('react', async importOriginal => {
  const real = await importOriginal<typeof import('react')>();
  const lazy: typeof real.lazy = load => real.lazy(() => { stage.loading++; return Promise.resolve(load()).finally(() => { stage.loading--; }); });
  return { ...real, lazy, default: { ...real, lazy } };
});

// Reef Builder and Shell Song ship with their 3D switches empty (no own lesson yet). Here every world is switched on,
// so the lessons those games will show are held to the table too, before they ship. Each mock hands every importer a
// new Set, and the real module's own Set is never changed.
const allWorlds = ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless'] as const;
vi.mock('../src/arcade/games/reef-builder/play/choose', async importOriginal => {
  const real = await importOriginal<typeof import('../src/arcade/games/reef-builder/play/choose')>();
  return { ...real, REEF_3D: new Set<string>(allWorlds) };
});
vi.mock('../src/arcade/games/shell-song/play/choose', async importOriginal => {
  const real = await importOriginal<typeof import('../src/arcade/games/shell-song/play/choose')>();
  return { ...real, SONG_3D: new Set<string>(allWorlds) };
});
vi.mock('../src/arcade/kit3d/GLStage', () => ({
  FIRST_PRESENT_FRAMES: 3,
  GLStage: () => { stage.mounts++; return null; },
}));
vi.mock('react-native', () => {
  class Value {
    value: number;
    constructor(value: number) { this.value = value; }
    setValue(value: number) { this.value = value; }
    stopAnimation() {}
    addListener() { return ''; }
    removeListener() {}
    interpolate() { return this; }
  }
  const animation = () => ({ start: (done?: (r: { finished: boolean }) => void) => done?.({ finished: true }), stop() {}, reset() {} });
  return {
    View: 'View', Image: 'Image', Text: 'Text', TextInput: 'TextInput', ScrollView: 'ScrollView', Pressable: 'Pressable',
    Modal: 'Modal', Switch: 'Switch', KeyboardAvoidingView: 'KeyboardAvoidingView',
    StyleSheet: { create: (s: object) => s, absoluteFill: {}, absoluteFillObject: {}, hairlineWidth: 1, flatten: (s: unknown) => Array.isArray(s) ? Object.assign({}, ...s.flat(9).filter(Boolean)) : s },
    Platform: { OS: 'ios', select: (o: Record<string, unknown>) => o.ios ?? o.native ?? o.default },
    PixelRatio: { get: () => 2, getPixelSizeForLayoutSize: (n: number) => n * 2, roundToNearestPixel: (n: number) => n },
    Dimensions: { get: () => ({ width: 390, height: 844, scale: 2, fontScale: 1 }), addEventListener: () => ({ remove() {} }) },
    useWindowDimensions: () => ({ width: 390, height: 844, scale: 2, fontScale: 1 }),
    AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) },
    AccessibilityInfo: { announceForAccessibility() {}, isReduceMotionEnabled: async () => false, isScreenReaderEnabled: async () => false, addEventListener: () => ({ remove() {} }) },
    PanResponder: { create: () => ({ panHandlers: {} }) },
    Keyboard: { dismiss() {} },
    BackHandler: { addEventListener: () => ({ remove() {} }) },
    Vibration: { vibrate() {} },
    Easing: { linear: (t: number) => t, ease: (t: number) => t, quad: (t: number) => t, cubic: (t: number) => t, out: (f: unknown) => f, in: (f: unknown) => f, inOut: (f: unknown) => f, bezier: () => (t: number) => t },
    Animated: {
      View: 'AnimatedView', Text: 'AnimatedText', Image: 'AnimatedImage', Value,
      createAnimatedComponent: (c: unknown) => c,
      timing: animation, spring: animation, sequence: animation, parallel: animation, loop: animation, delay: animation,
      event: () => () => {},
    },
  };
});
vi.mock('react-native-gesture-handler', () => {
  const builder: object = new Proxy({}, { get: () => () => builder });
  return { Gesture: new Proxy({}, { get: () => () => builder }), GestureDetector: ({ children }: { children: React.ReactNode }) => <>{children}</> };
});
vi.mock('react-native-reanimated', () => {
  const shared = (initial: unknown) => { const box = { value: initial, get: () => box.value, set: (v: unknown) => { box.value = v; } }; return box; };
  const pass = (v: unknown) => v;
  return {
    default: { View: 'AnimatedView', Text: 'AnimatedText', createAnimatedComponent: (c: unknown) => c },
    ReduceMotion: { System: 'system', Never: 'never' },
    Easing: { linear: pass, ease: pass, quad: pass, cubic: pass, sin: pass, out: pass, in: pass, inOut: pass, bezier: () => pass },
    useSharedValue: shared, useDerivedValue: (fn: () => unknown) => shared(fn()),
    useAnimatedStyle: (fn: () => object) => fn(), useAnimatedProps: (fn: () => object) => fn(), useAnimatedReaction: () => {},
    useFrameCallback: () => ({ setActive() {} }), cancelAnimation: () => {}, runOnJS: (fn: unknown) => fn, runOnUI: (fn: unknown) => fn,
    withTiming: pass, withSpring: pass, withDelay: (_d: number, v: unknown) => v, withRepeat: pass, withSequence: (...v: unknown[]) => v[v.length - 1],
    interpolate: () => 0, Extrapolation: { CLAMP: 'clamp' },
  };
});
vi.mock('expo-haptics', () => ({ impactAsync: () => Promise.resolve(), notificationAsync: () => Promise.resolve(), selectionAsync: () => Promise.resolve(), ImpactFeedbackStyle: { Light: 'light', Medium: 'medium' }, NotificationFeedbackType: { Success: 'success' } }));
vi.mock('expo-router', () => ({ useIsFocused: () => true, router: {}, useNavigation: () => ({ setOptions() {} }) }));
vi.mock('expo-constants', () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock('../src/islander/active', () => ({ useActiveIslanderLook: () => ({ skinTone: 'honey', hairStyle: 'ponytail', hairColor: 'espresso', outfit: 'island' }) }));
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
vi.mock('../src/components/ui', () => ({ Button: 'Button', Chip: 'Chip', Copy: 'Copy', Heading: 'Heading', PressableScale: 'PressableScale', ToggleRow: 'ToggleRow', C: {}, styles: {}, font: (s: object) => s }));
vi.mock('../src/components/readerFocus', () => ({ sendReaderTo() {} }));
vi.mock('react-native-svg', () => ({ default: 'Svg', G: 'G', Path: 'Path', Rect: 'Rect', Circle: 'Circle', Line: 'Line', Text: 'SvgText', Polygon: 'Polygon', Polyline: 'Polyline', Ellipse: 'Ellipse', Defs: 'Defs', LinearGradient: 'LinearGradient', RadialGradient: 'RadialGradient', Stop: 'Stop', ClipPath: 'ClipPath', Mask: 'Mask', Use: 'Use', Symbol: 'Symbol', TSpan: 'TSpan' }));
vi.mock('react-native-safe-area-context', async () => {
  const { createContext } = await import('react');
  const insets = { top: 47, bottom: 34, left: 0, right: 0 };
  return { useSafeAreaInsets: () => insets, SafeAreaInsetsContext: createContext(insets) };
});
vi.mock('../src/state/Store', async () => {
  const { emptySave } = await import('../src/state/validation');
  const store = { save: emptySave(), ready: true, epoch: 0, sound: true };
  return { useStore: () => store };
});
vi.mock('expo-audio', () => ({ createAudioPlayer: () => ({ play() {}, pause() {}, remove() {}, seekTo: async () => {}, replace() {}, addListener: () => ({ remove() {} }) }), setAudioModeAsync: async () => {} }));
vi.mock('../src/components/motion', () => ({ easeOut: 0, nativeDriver: false, useReducedMotion: () => false }));
vi.mock('../src/components/screenReader', () => ({ useScreenReader: () => false, announce: () => {} }));
vi.mock('../src/ui/fonts', () => ({ useNunitoLoaded: () => false }));
vi.mock('../src/components/Audio', () => ({ AudioPreferences: createContext({}), useSoundControls: () => ({ play() {}, stop() {} }), hasSpeech: () => false, useSounds: () => () => {} }));

const { arcadePlays } = await import('../src/arcade/plays');
const { LESSON_3D_BY_GAME } = await import('../src/arcade/lessonTables');

type Play = import('../src/arcade/plays').ArcadePlay;
type Level = import('../src/arcade/types').ArcadeLevel | 'endless';
let root: TestRenderer.ReactTestRenderer | undefined;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  stage.frames = [];
  vi.stubGlobal('requestAnimationFrame', (run: (t: number) => void) => stage.frames.push(run));
  vi.stubGlobal('cancelAnimationFrame', () => {});
});
afterEach(async () => {
  if (root) await act(async () => { root!.unmount(); });
  root = undefined;
  vi.unstubAllGlobals();
});

/**
 * Draws the entry's own lesson for a level, alone or together, its lazy code included, lays its views out and runs a
 * few display frames, and says how many GL stages it mounted.
 */
async function stagesDrawn(Teach: NonNullable<Play['Teach']>, level: Level, together: boolean) {
  stage.mounts = 0;
  const learning = level !== 'endless' && level.world === 'learn';
  const lesson = <Suspense fallback={null}><Teach learning={learning} together={together} goal="" onTone={() => {}} active level={level}/></Suspense>;
  await act(async () => { root = TestRenderer.create(lesson, { createNodeMock: () => ({}) }); });
  const layout = { nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 480 } } };
  for (let pass = 0; pass < 3; pass++) {
    // A lesson whose code loads lazily (perhaps in steps) mounts its stage once its code is in: wait until no load is left.
    for (let quiet = 0, i = 0; quiet < 3 && i < 2000; i++) {
      await act(async () => { await new Promise(done => setTimeout(done, 5)); });
      quiet = stage.loading === 0 ? quiet + 1 : 0;
    }
    // Its views are laid out, as a device lays them out, and a few display frames run.
    await act(async () => { for (const view of root!.root.findAll(n => typeof n.props.onLayout === 'function')) view.props.onLayout(layout); });
    for (let frame = 0; frame < 4; frame++) await act(async () => { for (const run of stage.frames.splice(0)) run(performance.now()); });
  }
  expect(stage.loading).toBe(0);
  await act(async () => { root!.unmount(); });
  root = undefined;
  return stage.mounts;
}

describe('which own lessons the screen covers', () => {
  const games = (Object.entries(arcadePlays) as [string, Play][]).filter(([, play]) => !!play.Teach);

  it('covers the games it must: every game with its own lesson is checked', () => {
    expect(games.map(([id]) => id).sort()).toEqual(expect.arrayContaining(['lagoon-run', 'tall-order', 'reef-builder', 'shell-song']));
  });

  it.each(games)('%s: coverable on exactly the levels whose own lesson draws a GLStage', async (id, play) => {
    const levels: Level[] = [...play.levels, 'endless'];
    const own = levels.filter(level => !play.ownLesson || play.ownLesson(level));
    expect(own.length).toBeGreaterThan(0);
    const wrong: string[] = [];
    for (const level of own) for (const together of [false, true]) {
      const drawn = await stagesDrawn(play.Teach!, level, together) > 0;
      const coverable = !!(play.lesson3D ?? LESSON_3D_BY_GAME[id])?.(level);
      if (drawn !== coverable) wrong.push(`${level === 'endless' ? level : level.id}${together ? ' (together)' : ''}: draws 3D ${drawn}, coverable ${coverable}`);
    }
    expect(wrong.join('\n')).toBe('');
  }, 400_000);
});
