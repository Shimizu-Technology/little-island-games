/**
 * CC1.16 (issue #264) on the real screen, with only World 1 switched on in this file (the app ships with
 * Free Play on too), so the switch is mixed: World 1 plays the 3D hold, and Worlds 2 to 6, Number Voyage and Free Play play
 * today's 2D game.
 *
 * Journey 1, "First voyage": a child on a profile that has never played Canoe Cargo opens it and plays W1-1. From
 * the open game, the fourth tap starts placing the first bundle, with no adult help. The path is the level, "Show me
 * & play", "I'm ready", then a touch on the play area. The count is of every tap and drag the child makes after the
 * game opens; waiting for a lazily loaded module or for drawn frames is no tap.
 *
 * The program lead's condition (c), Canoe's part: on the same screen, a 3D world's "Show me" is the shared frame
 * (PlayTeaching) around Canoe's own real-engine lesson, and a 2D world's is today's CargoTeaching, unchanged, drawn
 * by the screen's built-in Teaching with today's props.
 *
 * The screen, the sheet, the lessons, the board and the round are the app's own; only the GL surfaces, the 3D stage,
 * the native touch surface and the 2D game's pictures are stand-ins that record what they are given.
 */
import React, { createContext, useEffect } from 'react';
import TestRenderer, { act, type ReactTestInstance } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CargoRun } from '../src/arcade/games/canoe-cargo/play/controller';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';

type Surface = { active: boolean; begin(): void; slide(columns: number): void; tap(): void; flick(): void; lift(): void };
const gl = vi.hoisted(() => ({
  stages: [] as { testID?: string; onFrame: GLFrame; active: boolean }[],
  runs: [] as CargoRun[],
  surface: null as null | Surface,
}));
const sound = vi.hoisted(() => ({ tones: [] as string[], said: [] as string[] }));
const viewport = vi.hoisted(() => ({ width: 390, height: 844, fontScale: 1 }));
const db = vi.hoisted(() => ({ raw: null as string | null }));

// Only World 1 switched on, for this file: the app ships with Endless on too.
vi.mock('../src/arcade/games/canoe-cargo/play/switch', () => ({ CARGO_3D: new Set(['w1']) }));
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
    AccessibilityInfo: { sendAccessibilityEvent: () => {}, announceForAccessibility: () => {} },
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
// Today's 2D pictures, drawn by stand-ins; today's 2D lesson itself (Teaching.tsx, CargoTeaching) is the real one.
vi.mock('../src/arcade/games/canoe-cargo/Art', () => ({ CargoScene: () => null, CargoCaptain: 'CargoCaptain', CargoCanoe: 'CargoCanoe', CargoTile: 'CargoTile' }));
vi.mock('../src/arcade/games/canoe-cargo/View', () => ({ CargoBoard: () => null }));
vi.mock('../src/arcade/games/scrolling/Art', () => ({ Scenery: () => null }));
vi.mock('../src/arcade/games/scrolling/Teaching', () => ({ Rehearsal: () => null }));
vi.mock('../src/arcade/games/scrolling/Board', () => ({ ScrollBoard: () => null }));
vi.mock('../src/arcade/games/rail-parade/View', () => ({ RailBoard: () => null }));
vi.mock('../src/arcade/games/grid/Art', () => ({ GridBackdrop: () => null }));
vi.mock('../src/arcade/games/grid/Teaching', () => ({ GridTeaching: () => null }));
vi.mock('../src/arcade/action/Art', () => ({ Scene: () => null }));
vi.mock('../src/arcade/action/Teaching', () => ({ Demo: () => null, actionInstruction: () => '' }));
vi.mock('../src/arcade/action/Playfield', () => ({ BeachBoard: () => null, PalmBoard: () => null }));
vi.mock('../src/arcade/kit3d/GLStage', () => ({
  GLStage: (p: { testID?: string; onFrame: GLFrame; active: boolean }) => {
    gl.stages = [...gl.stages.filter((s) => s.testID !== p.testID), p];
    // An unmounted surface draws nothing more, so it leaves the list.
    useEffect(() => () => { gl.stages = gl.stages.filter((s) => s.testID !== p.testID); }, [p.testID]);
    return null;
  },
}));
vi.mock('../src/arcade/games/canoe-cargo/play/scene', () => ({
  CargoStage: class {
    update(run: CargoRun) { if (!gl.runs.includes(run)) gl.runs.push(run); }
    render() {}
    dispose() {}
  },
}));
vi.mock('../src/arcade/games/canoe-cargo/play/Surface', () => ({
  CargoSurface: (p: Surface) => {
    gl.surface = p;
    return null;
  },
}));
vi.mock('../src/arcade/games/canoe-cargo/play/PauseMeter', () => ({ CargoPauseMeter: () => null }));

const { ArcadeGameScreen } = await import('../src/arcade/ArcadeScreen');
const { arcadeGames } = await import('../src/arcade/registry');
const { StoreProvider } = await import('../src/state/Store');
const { emptySave } = await import('../src/state/validation');
const { addLearner, selectLearner } = await import('../src/learn/learners');
const { PlayTeaching } = await import('../src/arcade/PlayTeaching');
const { Teaching } = await import('../src/arcade/Teaching');
const { CargoTeaching } = await import('../src/arcade/games/canoe-cargo/Teaching');
const { CargoLesson } = await import('../src/arcade/games/canoe-cargo/play/ShowMe');
const { CARGO_TEACHING, VOYAGE_TEACHING } = await import('../src/arcade/games/canoe-cargo/play/words');
const { CARGO_3D } = await import('../src/arcade/games/canoe-cargo/play/choose');

const cargo = arcadeGames.find((g) => g.id === 'canoe-cargo')!;
const FRAME = 1 / 60;
/** The sheets open in 260 ms and close in 180 ms; this waits past either. */
const SHEET_MS = 320;
let root: ReturnType<typeof TestRenderer.create> | undefined;

const createNodeMock = () => ({ scrollTo() {} });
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
  for (let i = 0; i < 200 && !until(); i++) await wait(10);
  expect(until()).toBe(true);
}
async function draw(id: string, frames: number) {
  for (let i = 0; i < frames; i++) await act(async () => { gl.stages.find((s) => s.testID === id)!.onFrame({} as never, 390, 600, FRAME); });
}

/** A profile that has never opened Canoe Cargo. Every world and level is open from the start (the family decision D1). */
function profile() {
  db.raw = JSON.stringify({ ...emptySave(), learning: selectLearner(addLearner(undefined, 'Tester', 'tester'), 'tester') });
}
async function open() {
  await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeGameScreen game={cargo}/></StoreProvider>, { createNodeMock }); });
  // Canoe Cargo is open on its map, with nothing over it.
  expect(openSheet()).toHaveLength(0);
}
/** The level's "Show me": the level, then the start dock's "Show me & play". Two taps, after the world's tab when one is named. */
async function showMe(id: string, tab?: string) {
  if (tab) await press(byTestID('arcade-world-tabs')[0].findAll((n) => textOf(n) === tab && typeof n.props.onPress === 'function')[0]);
  await press(level(id));
  await press(button(/Show me & play/, byTestID('arcade-start-dock')[0]));
  await settle(() => openSheet().length === 1);
  await wait(SHEET_MS);
  const sheet = openSheet()[0];
  return { sheet, frames: sheet.findAllByType(PlayTeaching), builtIn: sheet.findAllByType(Teaching), cargo2D: sheet.findAllByType(CargoTeaching), cargo3D: sheet.findAllByType(CargoLesson) };
}

beforeEach(() => {
  vi.stubGlobal('__DEV__', false);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(gl, { stages: [], runs: [], surface: null });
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
  it('is this file\'s own, with World 1 on and nothing else', () => {
    expect([...CARGO_3D]).toEqual(['w1']);
  });

  it('ships with World 1 and Endless on', async () => {
    const actual = await vi.importActual<typeof import('../src/arcade/games/canoe-cargo/play/switch')>('../src/arcade/games/canoe-cargo/play/switch');
    expect([...actual.CARGO_3D]).toEqual(['w1', 'endless']);
  });
});

describe('Journey 1: from opening Canoe Cargo on a fresh profile, the fourth tap starts placing the first bundle', () => {
  for (const fourth of ['tap', 'drag', 'flick'] as const) it(`counts W1-1, Show me & play, I'm ready, then a ${fourth} on the hold that moves the first bundle`, async () => {
    profile();
    await open();
    let taps = 0;

    // Taps 1 and 2: the level, then "Show me & play". The sheet shows the shared frame around Canoe's real-engine lesson.
    const shown = await showMe('w1-1');
    taps += 2;
    expect(shown.cargo3D).toHaveLength(1);
    expect(shown.cargo2D).toHaveLength(0);
    expect(byTestID('cargo-lesson')).toHaveLength(1);
    expect(textOf(shown.sheet)).toContain(CARGO_TEACHING);
    expect(sound.said).toEqual(['arcade-cargo-intro-3d']);
    expect(surfaces()).toEqual(['cargo-lesson-gl']);
    // The lesson plays on the real rules: after about a second the plank is down in the gap.
    await draw('cargo-lesson-gl', 72);
    expect(gl.runs[0].state.loads).toBe(1);

    // Tap 3: "I'm ready · let's play". The lesson lets go of its surface as the sheet closes, and the 3D board opens.
    await press(button(/I’m ready · let’s play/, shown.sheet));
    taps++;
    expect(surfaces()).not.toContain('cargo-lesson-gl');
    // The round starts with the 3D game's own start line, chosen for this level.
    expect(sound.said).toEqual(['arcade-cargo-intro-3d', 'arcade-cargo-goal-3d']);
    await settle(() => surfaces().includes('cargo3d-gl'));
    await wait(SHEET_MS);
    expect(openSheet()).toHaveLength(0);
    expect(byTestID('cargo3d-board')).toHaveLength(1);
    await draw('cargo3d-gl', 3);
    const run = gl.runs.at(-1)!;
    expect(run).not.toBe(gl.runs[0]);
    expect(run.state.level).toBe('w1-1');
    expect(run.state.loads).toBe(0);
    const before = { turn: run.state.piece.turn, col: run.state.col, bundle: run.state.piece.bundle };

    // Touch 4: anywhere on the hold. A tap turns the first bundle, a drag slides it, and a flick sends it down to land.
    expect(gl.surface!.active).toBe(true);
    await act(async () => {
      gl.surface!.begin();
      if (fourth === 'tap') gl.surface!.tap();
      else if (fourth === 'drag') gl.surface!.slide(-1);
      else gl.surface!.flick();
      gl.surface!.lift();
    });
    taps++;
    expect(taps).toBe(4);
    if (fourth === 'tap') expect(run.state.piece).toMatchObject({ bundle: before.bundle, turn: (before.turn + 1) % 4 });
    else if (fourth === 'drag') expect(run.state).toMatchObject({ col: before.col - 1, piece: expect.objectContaining({ bundle: before.bundle }) });
    else {
      await draw('cargo3d-gl', 30);
      expect(run.state.loads).toBe(1);
    }
  });
});

describe('condition (c), Canoe\'s part: a mixed switch on the real screen', () => {
  it('a 3D world\'s Show me is PlayTeaching with Canoe\'s real-engine lesson', async () => {
    profile();
    await open();
    const shown = await showMe('w1-1');
    expect(shown.frames).toHaveLength(1);
    expect(shown.builtIn).toHaveLength(0);
    expect(shown.cargo2D).toHaveLength(0);
    expect(shown.cargo3D).toHaveLength(1);
    expect(shown.cargo3D[0].props).toEqual({ learning: false, outfit: 'island', active: true, goal: shown.frames[0].props.goal });
    expect(shown.frames[0].props.detail).toBe(CARGO_TEACHING);
    expect(byTestID('cargo-demo')).toHaveLength(0);
  });

  for (const [tab, id] of [['World 2', 'w2-1'], ['Discover', 'learn-1']]) it(`a 2D world's Show me is today's CargoTeaching, unchanged, through the screen's built-in Teaching (${id})`, async () => {
    profile();
    await open();
    const shown = await showMe(id, tab);
    const learning = id.startsWith('learn');
    expect(shown.frames).toHaveLength(0);
    expect(shown.cargo3D).toHaveLength(0);
    expect(byTestID('cargo-lesson')).toHaveLength(0);
    expect(surfaces()).toEqual([]);
    // The screen's own Teaching, with today's props, draws today's CargoTeaching with today's props.
    expect(shown.builtIn).toHaveLength(1);
    expect(Object.keys(shown.builtIn[0].props).sort()).toEqual(['game', 'learning', 'onHear', 'onPlay']);
    expect(shown.builtIn[0].props).toMatchObject({ game: cargo, learning });
    expect(shown.cargo2D).toHaveLength(1);
    expect(Object.keys(shown.cargo2D[0].props).sort()).toEqual(['learning', 'onHear', 'onPlay']);
    expect(shown.cargo2D[0].props.learning).toBe(learning);
    expect(byTestID('cargo-demo')).toHaveLength(1);
    const words = textOf(shown.sheet);
    expect(words).toContain(learning ? 'Make the sum. Sail twice!' : 'Pack it. Drop it. Sail!');
    expect(words).not.toContain(CARGO_TEACHING);
    expect(words).not.toContain(VOYAGE_TEACHING);
    // It speaks today's intro for this level, though World 1 plays in 3D: the screen passes the level (#360).
    expect(sound.said).toEqual([learning ? 'arcade-cargo-sum' : 'arcade-cargo-intro']);
    // Its "Play" still starts today's 2D round, with today's start line and no 3D board.
    await press(button(/play/i, shown.sheet));
    await wait(SHEET_MS);
    expect(byTestID('cargo3d-board')).toHaveLength(0);
    expect(sound.said).toEqual(learning ? ['arcade-cargo-sum', 'arcade-cargo-sum-goal'] : ['arcade-cargo-intro', 'arcade-cargo-goal']);
  });
});
