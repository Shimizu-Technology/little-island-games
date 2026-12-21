/**
 * CC1.14 (#261): where VoiceOver goes when the Pause sheet closes over a timed 3D Canoe Cargo round.
 * The shared screen sends the reader to the game's name, or in the "controls" bar to its Pause button,
 * whenever a sheet closes; the 3D board must then move it to Continue, which names the 3, 2, 1 count,
 * and Continue must keep it.
 *
 * Everything the child touches is the app's own: the arcade screen, its real Pause sheet (drawn in the
 * screen, with its own open and close animations on timers, which the test moves), its header, the level map, the play
 * table with Canoe Cargo's 3D entry, the board, and the round on a proved seed. Only the GL surface, the
 * 3D stage and the native touch surface are stand-ins. The reader-focus call is the real one; only the
 * native accessibility event under it is recorded. World 1 and Free Play play in 3D through a switch
 * set of this test's own; the app ships every world, Number Voyage and Free Play on (CC1.17).
 */
import React, { createContext, useEffect } from 'react';
import TestRenderer, { act, type ReactTestInstance } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CargoRun } from '../src/arcade/games/canoe-cargo/play/controller';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';

/** What a native node stands for in this test: its host type, its label and its testID. */
type Node = { type: string; label: unknown; testID?: string };
const reader = vi.hoisted(() => ({ sent: [] as { node: unknown; event: string }[] }));
const gl = vi.hoisted(() => ({ stage: null as null | { onFrame: GLFrame; active: boolean }, run: null as null | CargoRun, surface: null as null | { active: boolean; begin(): void; flick(): void; lift(): void } }));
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
    // The native call under the app's real sendReaderTo: each one is recorded, in order.
    AccessibilityInfo: { sendAccessibilityEvent: (node: unknown, event: string) => { reader.sent.push({ node, event }); } },
    StyleSheet: {
      create: (s: object) => s,
      absoluteFill: {},
      flatten: (s: unknown) => Array.isArray(s) ? Object.assign({}, ...s.flat(9).filter(Boolean)) : s,
    },
    PanResponder: { create: () => ({ panHandlers: {} }) },
    Platform: { OS: 'ios', select: (o: Record<string, unknown>) => o.ios },
    // Animations take their time on the test's timers and arrive at the end; a new one, or setValue, stops the one before.
    Animated: {
      createAnimatedComponent: (c: unknown) => c,
      View: 'AnimatedView',
      Value,
      timing: (value: Value, to: { toValue: number; duration: number }) => ({ start: (done?: (end: { finished: boolean }) => void) => {
        value.stop();
        const timer = setTimeout(() => { value.stop = () => {}; value.value = to.toValue; done?.({ finished: true }); }, to.duration);
        value.stop = () => { clearTimeout(timer); value.stop = () => {}; done?.({ finished: false }); };
      } }),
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
vi.mock('../src/islander/active', () => ({ useActiveIslanderLook: () => 'look' }));
vi.mock('../src/personalization/LearnerChip', () => ({ LearnerChip: () => null }));
vi.mock('../src/badges/ResultCard', () => ({ BadgeResultCard: () => null }));
vi.mock('../src/arcade/PlayScene', () => ({ PlayScene: 'PlayScene' }));
// Canoe Cargo uses the shared lesson; its stand-in starts the round as the lesson's own Play button does.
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
vi.mock('../src/arcade/games/canoe-cargo/Art', () => ({ CargoScene: () => null }));
vi.mock('../src/arcade/games/canoe-cargo/View', () => ({ CargoBoard: () => null }));
vi.mock('../src/arcade/games/scrolling/Art', () => ({ Scenery: () => null }));
vi.mock('../src/arcade/games/scrolling/Teaching', () => ({ Rehearsal: () => null }));
vi.mock('../src/arcade/games/scrolling/Board', () => ({ ScrollBoard: () => null }));
vi.mock('../src/arcade/games/grid/Art', () => ({ GridBackdrop: () => null }));
vi.mock('../src/arcade/action/Art', () => ({ Scene: () => null }));
vi.mock('../src/arcade/action/Teaching', () => ({ Demo: () => null, actionInstruction: () => '' }));
vi.mock('../src/arcade/action/Playfield', () => ({ BeachBoard: () => null, PalmBoard: () => null }));

// This test's own switch: World 1 and Free Play play in 3D. Every reader of CARGO_3D (the play entry, the
// lazy board and the Pause sheet's controls) reads it through this module.
vi.mock('../src/arcade/games/canoe-cargo/play/switch', () => ({ CARGO_3D: new Set(['w1', 'endless']) }));
vi.mock('../src/arcade/kit3d/GLStage', () => ({
  GLStage: (p: { onFrame: GLFrame; active: boolean }) => {
    gl.stage = p;
    useEffect(() => () => { gl.stage = null; }, []);
    return null;
  },
}));
vi.mock('../src/arcade/games/canoe-cargo/play/scene', () => ({
  CargoStage: class {
    update(run: CargoRun) { gl.run = run; }
    render() {}
    dispose() {}
  },
}));
vi.mock('../src/arcade/games/canoe-cargo/play/Surface', () => ({
  CargoSurface: (p: NonNullable<typeof gl.surface>) => {
    gl.surface = p;
    return null;
  },
}));
vi.mock('../src/arcade/games/canoe-cargo/play/PauseMeter', () => ({ CargoPauseMeter: () => null }));
// A 3D level's "Show me" is the game's own lesson (CC1.16), drawn here by a stand-in with no GL surface of its own.
vi.mock('../src/arcade/games/canoe-cargo/play/ShowMe', () => ({ CargoLesson: () => null }));

const { ArcadeGameScreen } = await import('../src/arcade/ArcadeScreen');
const { arcadeGames } = await import('../src/arcade/registry');
const { arcadePlays } = await import('../src/arcade/plays');
const { StoreProvider } = await import('../src/state/Store');
const { emptySave } = await import('../src/state/validation');
const { addLearner, selectLearner } = await import('../src/learn/learners');

const cargo = arcadeGames.find(g => g.id === 'canoe-cargo')!;
const FRAME = 1 / 60;
/** The Pause sheet's open animation is 260 ms and its close 180 ms; this waits past either. */
const SHEET_MS = 320;
let root: ReturnType<typeof TestRenderer.create> | undefined;

// Each native node names its host type, label and testID, so the test can see where the reader was sent.
const createNodeMock = (element: React.ReactElement<{ accessibilityLabel?: string; children?: unknown; testID?: string }>): Node & { scrollTo(): void } =>
  ({ type: String(element.type), label: element.props.accessibilityLabel ?? element.props.children, testID: element.props.testID, scrollTo() {} });
const textOf = (n: ReactTestInstance): string => n.children.map(c => (typeof c === 'string' ? c : textOf(c))).join('');
/** The test moves the clock itself, so a busy machine can't finish an animation early or late. */
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const tap = (node: ReactTestInstance) => act(async () => { node.props.onPress(); });
const sent = () => reader.sent.map(s => s.node as Node);
const byTestID = (id: string) => root!.root.findAll(n => n.props.testID === id && typeof n.type === 'string');
/** The real button with these words, enabled, wherever it is drawn. */
function button(words: RegExp) {
  const found = root!.root.findAll(n => typeof n.type === 'string' && typeof n.props.onPress === 'function' && !n.props.disabled && words.test(textOf(n)));
  expect(found.length, String(words)).toBeGreaterThan(0);
  return found[0];
}
const labelled = (label: string) => root!.root.findAll(n => typeof n.type === 'string' && n.props.accessibilityLabel === label)[0];
async function frames(n: number) {
  for (let i = 0; i < n; i++) await act(async () => { gl.stage!.onFrame({} as never, viewport.width, viewport.height, FRAME); });
}

/** Opens Canoe Cargo on a level, through "Show me & play" and the lesson, to a 3D round that is moving. */
async function playing(level: string) {
  await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeGameScreen game={cargo}/></StoreProvider>, { createNodeMock }); });
  if (level === 'endless') {
    const card = root!.root.findAll(n => n.props.testID === 'arcade-free-play-card')[0];
    await tap(card.findAll(n => typeof n.type === 'string' && typeof n.props.onPress === 'function')[0]);
  } else await tap(root!.root.findAll(n => n.props.testID === `level-${level}` && typeof n.props.onPress === 'function')[0]);
  await tap(button(/Show me & play/));
  // A 3D level's lesson sits in the shared frame, whose button starts the round.
  await tap(button(/I’m ready · let’s play/));
  // The board loads lazily, the first time a 3D round needs it.
  // Loading is real work, not a timer, so a busy machine gets long enough, inside the test's own limit.
  const giveUp = Date.now() + 90_000;
  while (!gl.stage) {
    if (Date.now() > giveUp) throw new Error('The 3D board never loaded: no GLStage was drawn.');
    await act(async () => { await new Promise(r => setImmediate(r)); });
  }
  expect(byTestID('cargo3d-board')).toHaveLength(1);
  await wait(SHEET_MS);
  // The round moves: a bundle falls, and one is sent down to land.
  await frames(10);
  await act(async () => { gl.surface!.begin(); gl.surface!.flick(); gl.surface!.lift(); });
  await frames(20);
  expect(gl.run!.state.tick).toBeGreaterThan(0);
  expect(gl.run!.state.pause).toBe('none');
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  vi.stubGlobal('__DEV__', false);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(gl, { stage: null, run: null, surface: null });
  reader.sent = [];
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

describe('the switch', () => {
  it('ships with every world, Number Voyage and Endless on', async () => {
    const actual = await vi.importActual<typeof import('../src/arcade/games/canoe-cargo/play/switch')>('../src/arcade/games/canoe-cargo/play/switch');
    expect([...actual.CARGO_3D]).toEqual(['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless']);
  });

  it('is this test\'s own, and W1-1 plays the 3D board under the "controls" bar', () => {
    const play = arcadePlays['canoe-cargo'];
    expect(play.headerMode?.(play.level('w1-1'), { width: 390, height: 844, players: 1 } as never)).toBe('controls');
  });
});

describe('VoiceOver when the real Pause sheet closes over a timed 3D round', () => {
  for (const level of ['w1-1', 'endless']) it(`lands on Continue after the shared screen's call, and stays there (${level})`, async () => {
    await playing(level);
    await tap(labelled('Pause'));
    // The sheet opens, and once it can be seen the reader goes to its title.
    await wait(SHEET_MS);
    expect(sent().at(-1)).toMatchObject({ type: 'Text', label: 'Your game is paused' });
    expect(byTestID('cargo3d-continue')).toEqual([]);
    reader.sent = [];

    await tap(button(/^Resume play$/));
    // The shared screen's own call, as the sheet closes: the "controls" bar has no title, so it goes to Pause.
    expect(sent()[0]).toMatchObject({ type: 'Pressable', label: 'Pause' });
    // The hold waits behind Continue, which names the count.
    const go = byTestID('cargo3d-continue');
    expect(go).toHaveLength(1);
    expect(go[0].props.accessibilityLabel).toBe('Continue. Then 3, 2, 1.');
    expect(byTestID('cargo3d-continue-pause')).toHaveLength(1);

    // Then the board moves the reader to Continue, after the shared call, as a focus event.
    await wait(0);
    expect(sent()).toEqual([
      expect.objectContaining({ type: 'Pressable', label: 'Pause' }),
      expect.objectContaining({ type: 'Pressable', label: 'Continue. Then 3, 2, 1.', testID: 'cargo3d-continue' }),
    ]);
    expect(reader.sent.map(s => s.event)).toEqual(['focus', 'focus']);

    // And it stays: the sheet finishes closing and frames go by, and nothing moves the reader again.
    await wait(SHEET_MS);
    await frames(30);
    expect(root!.root.findAll(n => n.props.testID === 'sheet-over-game')).toHaveLength(0);
    expect(sent()).toHaveLength(2);
    expect(sent().at(-1)).toMatchObject({ testID: 'cargo3d-continue' });
    expect(gl.run!.state.pause).toBe('continue');

    // Activating Continue starts the 3, 2, 1 count.
    await tap(byTestID('cargo3d-continue')[0]);
    await frames(1);
    expect(byTestID('cargo3d-count')).toHaveLength(1);
    expect(gl.run!.state.pause).toBe('count');
    expect(sent()).toHaveLength(2);
  });

  it('closed before it finished opening, it still leaves the reader on Continue', async () => {
    await playing('w1-1');
    await tap(labelled('Pause'));
    await wait(50);
    reader.sent = [];
    await tap(button(/^Resume play$/));
    await wait(SHEET_MS);
    expect(sent().map(n => n.label)).toEqual(['Pause', 'Continue. Then 3, 2, 1.']);
  });

  it('after a Big Wave Rescue and then Pause, lands on the rescue\'s Continue after the shared call, and a quick re-pause leaves nothing behind', async () => {
    await playing('w1-1');
    // Bundles are dropped straight down until the hold fills and a Big Wave Rescue waits on Continue.
    for (let i = 0; i < 400 && !gl.run!.state.rescues; i++) {
      await act(async () => { gl.run!.press('drop'); });
      await frames(12);
    }
    expect(gl.run!.state.rescues).toBe(1);
    for (let i = 0; i < 600 && gl.run!.currentHud.waiting !== 'rescue'; i++) await frames(1);
    const rescue = 'Continue. Big Wave Rescue! The top rows washed away. 2 hearts left.';
    expect(byTestID('cargo3d-continue')[0].props.accessibilityLabel).toBe(rescue);
    expect(sent().at(-1)).toMatchObject({ testID: 'cargo3d-continue', label: rescue });

    // Paused during the rescue wait, and resumed: the round goes back to the same wait, with no count.
    await tap(labelled('Pause'));
    await wait(SHEET_MS);
    expect(byTestID('cargo3d-continue')).toEqual([]);
    reader.sent = [];
    await tap(button(/^Resume play$/));
    await wait(0);
    expect(sent().map(n => n.label)).toEqual(['Pause', rescue]);
    await wait(SHEET_MS);
    await frames(30);
    expect(sent()).toHaveLength(2);
    expect(gl.run!.currentHud.waiting).toBe('rescue');

    // Paused again and resumed, then paused again at once. The rescue's move is made as the wait comes back, with no
    // timer to outlive the second Pause, and the reopened sheet then takes the reader to its title.
    await tap(labelled('Pause'));
    await wait(SHEET_MS);
    reader.sent = [];
    await act(async () => { button(/^Resume play$/).props.onPress(); });
    await tap(labelled('Pause'));
    await wait(SHEET_MS);
    await frames(10);
    expect(sent().map(n => n.label)).toEqual(['Pause', rescue, 'Your game is paused']);
    expect(sent().at(-1)).toMatchObject({ type: 'Text' });
  });

  it('paused again before the board moved the reader, it leaves the reader on the open sheet', async () => {
    await playing('w1-1');
    await tap(labelled('Pause'));
    await wait(SHEET_MS);
    reader.sent = [];
    // Resume, then Pause again in the same moment: the board's move is called off with the round it was for.
    // "The same moment" is held still: timers wait for the test, so a slow host cannot run the board's move
    // between the two taps. Advancing past the sheet afterwards runs every timer still pending. A move that was not called off would find Continue already
    // gone and send the reader nowhere, so this checks where the reader ends up, not the call-off itself.
    await act(async () => { button(/^Resume play$/).props.onPress(); });
    // The moment under test: Continue is back and only the shared call has gone; the board's move still waits.
    expect(byTestID('cargo3d-continue')).toHaveLength(1);
    expect(sent().map(n => n.label)).toEqual(['Pause']);
    await tap(labelled('Pause'));
    await wait(SHEET_MS);
    expect(sent().map(n => n.label)).not.toContain('Continue. Then 3, 2, 1.');
    expect(sent().at(-1)).toMatchObject({ type: 'Text', label: 'Your game is paused' });
  });
});
