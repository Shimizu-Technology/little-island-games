/**
 * BB1.17 (issue #285) on the real screen, with World 1 and Free Play switched on, as the app shipped them at the
 * checkpoint (BB1.19): the Stage 2 checkpoint, where World 1 and Free Play play the 3D beach and Worlds 2 to 6 and
 * Counting Coast play today's 2D game. The app ships every world, Counting Coast and Free Play on for the gate build
 * (BB1.24), and World 1 plays the same either way; this file keeps the mixed set so a 2D level's "Show me" stays held.
 *
 * Journey 1, "First solo rally": a child on a profile that has never played Beach Ball opens it and plays W1-1. From
 * the open game, the fourth tap at most starts the first match, with no adult help. The path is the level, "Show me
 * & play", "I'm ready", and the match is running; the fourth touch is the child's first drag of their paddle in it.
 * The count is of every tap and drag the child makes after the game opens; waiting for a lazily loaded module or for
 * drawn frames is no tap.
 *
 * On the same screen, a 3D level's "Show me" is the shared frame (PlayTeaching) around Beach Ball's own real-engine
 * lesson, solo or two-player as the card is, and a 2D level's is today's 2D Demo. The screen, the sheet, the lesson,
 * the board and the match are the app's own; only the GL surfaces, the 3D beach, the native touch surface and the 2D
 * game's pictures are stand-ins that record what they are given. All names here are made up.
 */
import React, { createContext, useEffect } from 'react';
import TestRenderer, { act, type ReactTestInstance } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';
import type { BeachPlayState } from '../src/arcade/games/beach-ball/play/engine';
import type { BeachSurfaceProps } from '../src/arcade/games/beach-ball/play/touch';

const gl = vi.hoisted(() => ({
  stages: [] as { testID?: string; onFrame: GLFrame; active: boolean }[],
  worlds: [] as { looks: unknown[]; designs: unknown; updates: number; disposed: number }[],
  states: [] as BeachPlayState[],
  surface: null as null | BeachSurfaceProps,
}));
const sound = vi.hoisted(() => ({ tones: [] as string[], said: [] as string[] }));
const viewport = vi.hoisted(() => ({ width: 390, height: 844, fontScale: 1 }));
const db = vi.hoisted(() => ({ raw: null as string | null }));

// World 1 and Free Play are switched on, matching the set the app shipped for the checkpoint, held as this file's own copy.
// The app ships all eight for the gate build (BB1.24), which "the switch" below checks.
vi.mock('../src/arcade/games/canoe-cargo/play/Backdrop', () => ({ CargoScene: () => null }));
vi.mock('../src/arcade/games/beach-ball/play/choose', () => {
  const BEACH_3D = new Set(['w1', 'endless']);
  return { BEACH_3D, playsBeach3D: (level: 'endless' | { world: string }, set: ReadonlySet<string> = BEACH_3D) => set.has(level === 'endless' ? 'endless' : level.world) };
});
vi.mock('../src/arcade/kit3d/GLStage', () => ({
  GLStage: (p: { testID?: string; onFrame: GLFrame; active: boolean }) => {
    gl.stages = [...gl.stages.filter((s) => s.testID !== p.testID), p];
    // An unmounted surface draws nothing more, so it leaves the list.
    useEffect(() => () => { gl.stages = gl.stages.filter((s) => s.testID !== p.testID); }, [p.testID]);
    return null;
  },
}));
vi.mock('../src/arcade/games/beach-ball/three/BeachWorld', () => ({
  BeachWorld: class {
    me: { looks: unknown[]; designs: unknown; updates: number; disposed: number };
    constructor(seat0: unknown, seat1: unknown, options: { designs?: unknown } = {}) {
      this.me = { looks: [seat0, seat1], designs: options.designs, updates: 0, disposed: 0 };
      gl.worlds.push(this.me);
    }
    setAtmosphere() {}
    update() { this.me.updates++; }
    render() {}
    dispose() { this.me.disposed++; }
  },
}));
// The scene builder is real; the test only keeps each state it was given, the lesson's and the match's alike.
vi.mock('../src/arcade/games/beach-ball/play/scene', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/arcade/games/beach-ball/play/scene')>();
  return { ...actual, beachScene: (s: BeachPlayState, o: Parameters<typeof actual.beachScene>[1]) => { gl.states.push(s); return actual.beachScene(s, o); } };
});
vi.mock('../src/arcade/games/beach-ball/play/Surface', () => ({
  BeachSurface: (p: BeachSurfaceProps) => {
    gl.surface = p;
    return null;
  },
}));
vi.mock('../src/arcade/games/beach-ball/play/PauseMeter', () => ({ BeachPauseMeter: () => null }));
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
    AccessibilityInfo: { sendAccessibilityEvent: () => {}, announceForAccessibility: () => {}, isScreenReaderEnabled: async () => false, addEventListener: () => ({ remove() {} }) },
    StyleSheet: {
      create: (s: object) => s,
      absoluteFill: {},
      flatten: (s: unknown) => Array.isArray(s) ? Object.assign({}, ...s.flat(9).filter(Boolean)) : s,
    },
    PanResponder: { create: () => ({ panHandlers: {} }) },
    PixelRatio: { get: () => 1 },
    Platform: { OS: 'ios', select: (o: Record<string, unknown>) => o.ios },
    // Animations take their real time on real timers and arrive at the end; a new one, or setValue, stops the one before.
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
        stop: () => value.stop(),
      }),
      spring: () => ({ start: () => {}, stop() {} }),
    },
    useWindowDimensions: () => viewport,
    AppState: { addEventListener: () => ({ remove() {} }) },
  };
});
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
vi.mock('react-native-svg', () => ({
  default: 'Svg', Circle: 'Circle', Defs: 'Defs', Ellipse: 'Ellipse', G: 'G', LinearGradient: 'LinearGradient', Path: 'Path', Rect: 'Rect', Stop: 'Stop',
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
vi.mock('../src/arcade/TreasureArt', () => ({ ChestArt: () => null }));
vi.mock('../src/arcade/audio', () => ({ useArcadeAudio: () => ({ say(key: string) { sound.said.push(key); }, tone(key: string) { sound.tones.push(key); } }) }));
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
// Today's 2D pictures, lesson and board, drawn by stand-ins that keep their props.
vi.mock('../src/arcade/action/Art', () => ({ Scene: () => null }));
vi.mock('../src/arcade/action/Teaching', () => ({ Demo: function Demo() { return null; }, actionInstruction: () => '' }));
vi.mock('../src/arcade/action/Playfield', () => ({ BeachBoard: function BeachBoard() { return null; } }));

const { ArcadeGameScreen } = await import('../src/arcade/ArcadeScreen');
const { arcadeGames } = await import('../src/arcade/registry');
const { StoreProvider } = await import('../src/state/Store');
const { emptySave } = await import('../src/state/validation');
const { addLearner, selectLearner } = await import('../src/learn/learners');
const { PlayTeaching } = await import('../src/arcade/PlayTeaching');
const { Demo } = await import('../src/arcade/action/Teaching');
const { BeachBoard } = await import('../src/arcade/action/Playfield');
const { BeachLesson } = await import('../src/arcade/games/beach-ball/play/ShowMe');
const { SOLO_LESSON, SOLO_PRESS } = await import('../src/arcade/games/beach-ball/play/lesson');
const { BEACH_3D } = await import('../src/arcade/games/beach-ball/play/choose');
const { coralIslander } = await import('../src/arcade/familyLearners');

const beach = arcadeGames.find((g) => g.id === 'beach-ball')!;
const FRAME = 1 / 60;
/** The sheets open in 260 ms and close in 180 ms; this waits past either. */
const SHEET_MS = 320;
let root: ReturnType<typeof TestRenderer.create> | undefined;

const createNodeMock = () => ({ scrollTo() {}, scrollToEnd() {} });
const textOf = (n: ReactTestInstance): string => n.children.map((c) => (typeof c === 'string' ? c : textOf(c))).join('');
const wait = (ms: number) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
/** One tap by the child: the real button's own press. */
const press = (node: ReactTestInstance) => act(async () => { node.props.onPress(); });
const byTestID = (id: string) => root!.root.findAll((n) => n.props.testID === id && typeof n.type === 'string');
/** The real, enabled button with these words, inside the given node. */
function button(words: RegExp, within: ReactTestInstance = root!.root) {
  const found = within.findAll((n) => typeof n.type === 'string' && typeof n.props.onPress === 'function' && !n.props.disabled && words.test(textOf(n)));
  expect(found.length, String(words)).toBeGreaterThan(0);
  return found[0];
}
const level = (id: string) => root!.root.findAll((n) => n.props.testID === `level-${id}` && typeof n.props.onPress === 'function')[0];
const openSheet = () => root!.root.findAll((n) => n.props.testID === 'sheet-over-game' && n.props.pointerEvents !== 'none');
const surfaces = () => gl.stages.map((s) => s.testID).sort();
/** Modules that load lazily the first time they are drawn arrive; waiting for them is no tap. */
async function settle(until: () => boolean) {
  for (let i = 0; i < 300 && !until(); i++) await wait(10);
  expect(until()).toBe(true);
}
/** Draws frames on one surface, keeping the states that surface's frames gave the beach. */
async function draw(id: string, frames: number) {
  const from = gl.states.length;
  for (let i = 0; i < frames; i++) await act(async () => { gl.stages.find((s) => s.testID === id)!.onFrame({} as never, 390, 600, FRAME); });
  return gl.states.slice(from);
}

/** A profile that has never opened Beach Ball. Every world and level is open from the start (the family decision D1). */
function profile() {
  db.raw = JSON.stringify({ ...emptySave(), learning: selectLearner(addLearner(undefined, 'Tester', 'tester'), 'tester') });
}
async function open() {
  await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeGameScreen game={beach}/></StoreProvider>, { createNodeMock }); });
  await settle(() => !!level('w1-1'));
  // Beach Ball is open on its map, with nothing over it.
  expect(openSheet()).toHaveLength(0);
}
/** The level's "Show me": the level, then the start dock's "Show me & play". Two taps, after the world's tab when one is named. */
async function showMe(id: string, tab?: string, together = false) {
  if (tab) await press(byTestID('arcade-world-tabs')[0].findAll((n) => textOf(n) === tab && typeof n.props.onPress === 'function')[0]);
  await press(level(id));
  if (together) await press(button(/^2 players$/));
  await press(button(/Show me & play/, byTestID('arcade-start-dock')[0]));
  await settle(() => openSheet().length === 1);
  await wait(SHEET_MS);
  const sheet = openSheet()[0];
  return { sheet, frames: sheet.findAllByType(PlayTeaching), demo: sheet.findAllByType(Demo), lesson: sheet.findAllByType(BeachLesson) };
}

beforeEach(() => {
  vi.stubGlobal('__DEV__', false);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(gl, { stages: [], worlds: [], states: [], surface: null });
  sound.tones = [];
  sound.said = [];
  Object.assign(viewport, { width: 390, height: 844, fontScale: 1 });
});
afterEach(async () => {
  if (root) await act(async () => { root!.unmount(); });
  root = undefined;
  vi.unstubAllGlobals();
});

describe('the switch', () => {
  it("is the checkpoint's own copy here (BB1.19), while the app ships every world, Counting Coast and Free Play (BB1.24)", async () => {
    const actual = await vi.importActual<typeof import('../src/arcade/games/beach-ball/play/choose')>('../src/arcade/games/beach-ball/play/choose');
    expect([...actual.BEACH_3D]).toEqual(['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless']);
    expect([...BEACH_3D]).toEqual(['w1', 'endless']);
  });
});

describe('Journey 1: from opening Beach Ball on a fresh profile, the fourth tap at most starts the first match', () => {
  it("counts W1-1, Show me & play and I'm ready, and the match is running for the child's first drag", async () => {
    profile();
    await open();
    let taps = 0;

    // Taps 1 and 2: the level, then "Show me & play". The sheet shows the shared frame around Beach Ball's real-engine lesson.
    const shown = await showMe('w1-1');
    taps += 2;
    expect(shown.lesson).toHaveLength(1);
    expect(shown.demo).toHaveLength(0);
    expect(shown.lesson[0].props).toEqual({ together: false, countBy: 1, outfit: 'island', active: true });
    expect(byTestID('beach-lesson')).toHaveLength(1);
    expect(surfaces()).toEqual(['beach-lesson-gl']);
    // The lesson plays on the real rules: by 2 s the thumb has slid the child's paddle across and flicked the ball back.
    const lesson = await draw('beach-lesson-gl', 120);
    expect(gl.worlds[0].looks).toEqual(['look', null]);
    expect(lesson.at(-1)!.tick).toBeGreaterThan(SOLO_PRESS);
    expect(lesson.at(-1)!.level).toBe(SOLO_LESSON.level);
    expect(lesson.at(-1)!.hits).toBe(1);
    expect(lesson.at(-1)!.balls[0].vy).toBeLessThan(0);
    expect(byTestID('beach-lesson-thumb-1')).toHaveLength(1);

    // Tap 3: "I'm ready · let's play". The lesson lets go of its surface and its beach as the sheet closes, and the 3D board opens.
    await press(button(/I’m ready · let’s play/, shown.sheet));
    taps++;
    expect(surfaces()).not.toContain('beach-lesson-gl');
    expect(gl.worlds[0].disposed).toBe(1);
    await settle(() => surfaces().includes('beach-gl'));
    await wait(SHEET_MS);
    expect(openSheet()).toHaveLength(0);
    expect(byTestID('beach-board')).toHaveLength(1);
    expect(root!.root.findAllByType(BeachBoard)).toHaveLength(0);
    const opening = await draw('beach-gl', 3);
    const match = opening.at(-1)!;
    expect(match).toMatchObject({ level: 'w1-1', mode: 'solo', phase: 'play', hold: 'none', points: [0, 0] });
    expect(match.tick).toBeGreaterThan(0);
    expect(match.tick).toBeLessThan(40);
    expect(match.paddles[0].finger).toBeNull();

    // Touch 4: the child's thumb on the sand, dragged to the left. The paddle follows it in the running match.
    expect(gl.surface!.active).toBe(true);
    await act(async () => {
      gl.surface!.down(1, 195, 560);
      gl.surface!.move(1, 120, 560);
    });
    taps++;
    expect(taps).toBe(4);
    const played = await draw('beach-gl', 6);
    const now = played.at(-1)!;
    expect(now.paddles[0].finger?.id).toBe(1);
    expect(now.paddles[0].x).toBeLessThan(match.paddles[0].x - 20);
    expect(now.phase).toBe('play');
    expect(now.tick).toBeGreaterThan(match.tick);
  });
});

describe("a mixed switch on the real screen: each level's Show me", () => {
  it("is PlayTeaching around the two-player lesson for a World 1 level with two players, both Islanders on the beach", async () => {
    profile();
    await open();
    const shown = await showMe('w1-2', undefined, true);
    expect(shown.frames).toHaveLength(1);
    expect(shown.lesson).toHaveLength(1);
    expect(shown.lesson[0].props).toEqual({ together: true, countBy: 1, outfit: 'island', active: true });
    const states = await draw('beach-lesson-gl', 230);
    expect(gl.worlds[0].looks).toEqual(['look', coralIslander]);
    expect(states.at(-1)!.mode).toBe('together');
    expect(states.at(-1)!.hits).toBe(2);
    expect(byTestID('beach-lesson-thumb-1')).toHaveLength(1);
    expect(byTestID('beach-lesson-thumb-2')).toHaveLength(1);
  });

  for (const [tab, id] of [['World 2', 'w2-1'], ['Discover', 'learn-1']]) it(`is today's 2D Demo, with today's props, for a level still on the 2D game (${id})`, async () => {
    profile();
    await open();
    const shown = await showMe(id, tab);
    expect(shown.lesson).toHaveLength(0);
    expect(byTestID('beach-lesson')).toHaveLength(0);
    expect(surfaces()).toEqual([]);
    expect(shown.demo).toHaveLength(1);
    expect(shown.demo[0].props).toEqual({ palm: false, learning: id.startsWith('learn') });
    await press(button(/I’m ready · let’s play/, shown.sheet));
    await wait(SHEET_MS);
    expect(byTestID('beach-board')).toHaveLength(0);
    expect(root!.root.findAllByType(BeachBoard)).toHaveLength(1);
  });
});
