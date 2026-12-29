/**
 * Show me lessons never open on an empty box (hub/lesson-first-frame).
 *
 * A 3D lesson's code loads lazily, and its GL context and first frame take time: on a family build a young player saw
 * an empty demo box for about two seconds before the lesson drew. The lesson's frame (LessonFirstFrame) now gives the
 * lesson's GL stages a `FirstFrame` of its own (lessonGate.ts), as a round's board has one from the screen: the box is
 * covered from the commit that draws the stage until its first frame has reached the screen, or until
 * LESSON_FIRST_FRAME_LIMIT, and the lesson's intro waits for that moment. A lesson with no GL stage is never covered and
 * speaks as before. While a 3D lesson is not active (the sheet closing) its box shows the frame's own paper, never an
 * empty sky.
 *
 * The screen, the store, the real play table, the real GLStage and the real lesson frame are the app's. Crab Crossing's
 * lesson is replaced by test lessons: one drawn at once with no GL stage, one with a GL stage, and lazily loaded ones.
 */
import React, { createContext } from 'react';
import TestRenderer, { act, type ReactTestInstance } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ArcadeBoardProps } from '../src/arcade/plays';

const View = 'View' as unknown as React.ComponentType<{ testID?: string }>;

const rt = vi.hoisted(() => ({
  /** The round's board: a GL stage that holds the round, or no 3D picture. */
  board: '2d' as 'gl' | '2d' | 'lazy' | 'preloaded',
  /** For a 'lazy' board: its 3D part, behind a fallback that holds the round (FirstFrameWait), and the board's draws. */
  LazyBoard: null as unknown,
  boardRenders: 0,
  /** Mounts of a lazy board's Suspense fallback. */
  fallbacks: 0,
  /** The Show me lesson: drawn at once with no GL stage, drawn with one, or loaded lazily (behind a fallback of null, as every game's is today). */
  lesson: 'gl' as 'gl' | '2d' | 'lazy-gl' | 'lazy-2d',
  Lazy: null as unknown,
  /** Each draw's context handler of the lesson's GL view, and of the board's, in order. */
  creates: [] as ((gl: unknown) => void)[],
  boardCreates: [] as ((gl: unknown) => void)[],
  raf: [] as ((t: number) => void)[],
  lessonDrawn: 0,
  foreground: true,
  narration: true,
  spoken: [] as string[],
  announced: [] as string[],
  /** Sheets still fading out: calling one ends its fade. */
  fades: [] as (() => void)[],
  /** Draws of a sheet asked to open but not yet shown (the commit before its content), and the lines said then. */
  sheetFirstCommits: 0,
  /** Whether the test entry draws its own lesson only for a chosen level (`ownLesson`, as Reef and Song do). */
  ownLesson: false,
  /** A second learner in the save, and the store (from the save banner) to switch learners as the app's chooser does. */
  twoLearners: false,
  store: null as null | { selectLearner(id: string): void },
  /** Calls of the entry's preloads, by what they load. */
  preloads: [] as string[],
  /** The lesson never mounts in the sheet (it failed to): no frame attaches to the gate. */
  noLesson: false,
  /** The test entry's `lesson3D`: whether its own lesson draws in 3D (covered, its intro waiting for the picture). */
  lesson3D: true,
  /** What had been said when the Show me sheet first drew, before its content (and so the lesson's frame) was there. */
  spokenAtSheetOpen: null as null | string[],
  /** The arena's laid-out size, as its host reads (undefined: a host that can't be read, so the screen waits for onLayout). */
  arena: undefined as undefined | { width: number; height: number },
  /** The scale the Show me sheet is drawn at as it is read (its wide-screen entrance starts at 0.96): rects include it. */
  sheetScale: 1,
  /** The size each draw of the round's board got. */
  boardSizes: [] as [number, number][],
  /** Where the lesson's own box sits in its frame, as the host reads it (undefined: the host can't say). */
  lessonRect: undefined as undefined | { left: number; top: number; width: number; height: number },
  /** The entry's preloads reject (an offline load), to show the screen ignores it and tries again next time. */
  preloadFails: false,
  /** For a 'preloaded' board: its loader's gate. */
  boardLoad: null as null | (() => void),
}));
const viewport = vi.hoisted(() => ({ width: 390, height: 844, fontScale: 1 }));
const db = vi.hoisted(() => ({ raw: null as string | null }));

vi.mock('react-native', () => {
  class Value {
    value: number;
    constructor(value: number) { this.value = value; }
    setValue(value: number) { this.value = value; }
    interpolate(config: { inputRange: number[]; outputRange: number[] }) { return { interpolated: config }; }
  }
  return {
    View: 'View', Text: 'Text', TextInput: 'TextInput', ScrollView: 'ScrollView',
    Animated: { View: 'AnimatedView', Value, timing: (value: Value, config: { toValue: number }) => ({ start: () => { value.setValue(config.toValue); }, stop: () => {} }) },
    Platform: { OS: 'ios', select: (o: Record<string, unknown>) => o.ios ?? o.default },
    PixelRatio: { getPixelSizeForLayoutSize: (n: number) => n * 2 },
    useWindowDimensions: () => viewport,
    AppState: { addEventListener: () => ({ remove() {} }) },
    Dimensions: { get: () => ({ width: 390, height: 844 }) },
  };
});
// Each GL view says whose it is (the round's board or the lesson) through `Which`.
vi.mock('expo-gl', async () => {
  const { createContext, useContext } = await import('react');
  const Which = createContext<'board' | 'lesson'>('lesson');
  return { Which, GLView: (p: { onContextCreate: (gl: unknown) => void }) => { (useContext(Which) === 'board' ? rt.boardCreates : rt.creates).push(p.onContextCreate); return null; } };
});
vi.mock('three', () => ({ WebGLRenderer: class { setPixelRatio() {} setSize() {} dispose() {} } }));
vi.mock('../src/components/motion', () => ({ easeOut: 0, nativeDriver: false, useReducedMotion: () => false }));
vi.mock('../src/components/screenReader', () => ({ useScreenReader: () => false, announce: (words: string) => { rt.announced.push(words); } }));
vi.mock('../src/components/readerFocus', () => ({ sendReaderTo: () => {} }));
vi.mock('../src/state/storage', () => ({ storage: { get: async () => db.raw, set: async (raw: string) => { db.raw = raw; }, preserve: async () => {} } }));
vi.mock('../src/ui/fonts', () => ({ useNunitoLoaded: () => false }));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }) }));
vi.mock('react-native-svg', () => ({ default: 'Svg', Rect: 'Rect' }));
vi.mock('expo-router', () => { const navigation = { setOptions() {} }; return { router: { replace() {} }, useNavigation: () => navigation }; });
vi.mock('../src/atmosphere/GlobalWeatherLayer', () => ({ GlobalWeatherLayer: () => null }));
vi.mock('../src/atmosphere/AtmosphereHeader', () => ({ AtmosphereHeader: () => null }));
vi.mock('../src/components/Audio', () => ({ AudioPreferences: createContext({}) }));
// A sheet over the game draws as the app's does (components/ui.tsx): its content only once its own effect has marked it
// shown, a commit after it is asked to open, and kept while it fades out, until the test ends the fade.
vi.mock('../src/components/ui', async () => {
  const { createElement, useEffect, useState } = await import('react');
  const Sheet = ({ visible, title, onClose, children }: { visible: boolean; title?: string; onClose: () => void; children: React.ReactNode }) => {
    const [shown, setShown] = useState(visible);
    useEffect(() => { if (visible) setShown(true); else rt.fades.push(() => setShown(false)); }, [visible]);
    if (visible && !shown) { rt.sheetFirstCommits++; rt.spokenAtSheetOpen ??= [...rt.spoken]; }
    return shown ? createElement('sheet', { title, onClose, closing: !visible }, children) : null;
  };
  return { Button: 'Button', Chip: 'Chip', Copy: 'Copy', Heading: 'Heading', IconButton: 'IconButton', PressableScale: 'PressableScale', ToggleRow: 'ToggleRow', styles: {}, Sheet };
});
vi.mock('../src/arcade/DareCard', () => ({ DareChoice: () => null, DareResult: () => null }));
vi.mock('../src/badges/ResultCard', () => ({ BadgeResultCard: () => null }));
vi.mock('../src/islander/Companion', () => ({ Companion: () => null }));
vi.mock('../src/personalization/LearnerChip', () => ({ LearnerChip: () => null }));
vi.mock('../src/arcade/games/fruit-bat-flight/Art', () => ({ ShellMedal: () => null }));
vi.mock('../src/arcade/FamilySetup', () => ({ FamilySetup: () => null }));
vi.mock('../src/arcade/PlayScene', () => ({ PlayScene: () => null }));
vi.mock('../src/arcade/PlayTeaching', () => ({ PlayTeaching: ({ onPlay, onHear, children }: { onPlay: () => void; onHear: () => void; children: React.ReactNode }) => <>{rt.noLesson ? null : children}<button onClick={onHear}>Teach hear</button><button onClick={onPlay}>Teach play</button></> }));
vi.mock('../src/arcade/Teaching', () => ({ Teaching: ({ onPlay, onHear }: { onPlay: () => void; onHear: () => void }) => <><button onClick={onHear}>Teach hear</button><button onClick={onPlay}>Teach play</button></> }));
vi.mock('../src/components/Settings', () => ({ Settings: () => null }));
vi.mock('../src/components/SaveStatus', async () => {
  const { useStore } = await import('../src/state/Store');
  return { SaveStatus: () => { rt.store = useStore(); return null; } };
});
vi.mock('../src/components/Icon', () => ({ Icon: () => null }));
vi.mock('../src/components/GameIcon', () => ({ GameIcon: () => null }));
vi.mock('../src/arcade/Scene', () => ({ ArcadeScene: () => null }));
vi.mock('../src/arcade/Juice', () => ({ Hero: () => null, StarReveal: () => null }));
vi.mock('../src/arcade/TreasureArt', () => ({ ChestArt: () => null }));
vi.mock('../src/arcade/Art', () => ({ ArcadeIsland: () => null, StarDisplay: () => null }));
vi.mock('../src/arcade/Chest', () => ({ TreasureChest: () => null }));
vi.mock('../src/arcade/Collection', () => ({ OutfitCloset: () => null, StickerBook: () => null }));
// The arcade audio's voice plays only while the screen's voice gate (`active`) is open and narration is on.
vi.mock('../src/arcade/audio', () => ({ useArcadeAudio: (_game: unknown, _settings: unknown, _music: unknown, active: boolean) => ({ say(key: string) { if (!active || !rt.narration) return false; rt.spoken.push(key); return true; }, tone() {} }) }));
vi.mock('../src/arcade/breakClock', () => ({ markArcadePlaying() {}, arcadeBreakDue: () => false, acknowledgeArcadeBreak() {} }));
vi.mock('../src/arcade/loop', () => ({ useArcadeForeground: () => rt.foreground }));
vi.mock('../src/arcade/LevelMap', () => ({ LevelMap: ({ onLevel }: { onLevel: (id: string) => void }) => <button onClick={() => onLevel('w1-1')}>Choose w1-1</button> }));
vi.mock('../src/arcade/games/canoe-cargo/play/Backdrop', () => ({ CargoScene: () => null }));
vi.mock('../src/arcade/games/reef-builder/View', () => ({ ReefBoard: () => null }));
vi.mock('../src/arcade/games/shell-song/View', () => ({ SongBoard: () => null }));
vi.mock('../src/arcade/games/scrolling/Art', () => ({ Scenery: () => null }));
vi.mock('../src/arcade/games/scrolling/Teaching', () => ({ Rehearsal: () => null }));
vi.mock('../src/arcade/games/scrolling/Board', () => ({ ScrollBoard: () => null }));
vi.mock('../src/arcade/games/rail-parade/play/Board', () => ({ ParadeBoard: () => null }));
vi.mock('../src/arcade/games/rail-parade/play/PauseMeter', () => ({ RailPauseMeter: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/Board', () => ({ CrossingBoard: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseMeter', () => ({ CrossingPauseMeter: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseExtra', () => ({ CrossingPauseExtra: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/ShowMe', () => ({ CrossingLesson: () => null }));
vi.mock('../src/arcade/games/grid/Art', () => ({ GridBackdrop: () => null }));
vi.mock('../src/arcade/action/Art', () => ({ Scene: () => null }));
// Crab Crossing's real entry, with a test board, a test lesson and no Pause extras.
vi.mock('../src/arcade/plays', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/arcade/plays')>();
  const { createElement, Suspense, useLayoutEffect } = await import('react');
  const { GLStage } = await import('../src/arcade/kit3d/GLStage');
  const { Which } = await import('expo-gl') as unknown as { Which: React.Context<'board' | 'lesson'> };
  const { FirstFrameWait } = await import('../src/arcade/kit3d/firstFrame');
  function Fallback() {
    useLayoutEffect(() => { rt.fallbacks++; }, []);
    return createElement(FirstFrameWait);
  }
  function TestBoard(props: ArcadeBoardProps) {
    rt.boardRenders++;
    rt.boardSizes.push([props.width, props.height]);
    return createElement('test-board', { active: props.active }, createElement(Which.Provider, { value: 'board' },
      rt.board === 'gl' ? createElement(GLStage, { testID: 'board-gl', active: props.active, onFrame: () => {} })
        : rt.board === 'lazy' || rt.board === 'preloaded' ? createElement(Suspense, { fallback: createElement(Fallback) }, createElement(rt.LazyBoard as React.ComponentType)) : null));
  }
  /** A lesson's box, as the 3D lessons draw it: the GL stage only while active. */
  function Drawn({ active, gl }: { active: boolean; gl: boolean }) {
    return createElement('View', { testID: 'test-lesson' }, gl && active ? createElement(GLStage, { testID: 'lesson-gl', active: true, onFrame: () => { rt.lessonDrawn++; } }) : null);
  }
  function TestLesson(props: { active: boolean }) {
    if (rt.lesson === 'gl' || rt.lesson === '2d') return createElement(Drawn, { active: props.active, gl: rt.lesson === 'gl' });
    return createElement(Suspense, { fallback: null }, createElement(rt.Lazy as React.ComponentType<{ active: boolean }>, { active: props.active }));
  }
  (globalThis as { __lessonDrawn?: unknown }).__lessonDrawn = Drawn;
  const crossing = actual.arcadePlays['crab-crossing'];
  const preloadBoard = () => {
    rt.preloads.push('board');
    if (rt.preloadFails) return Promise.reject(new Error('offline'));
    const lazy = rt.LazyBoard as { preload?: () => Promise<void> } | null;
    return lazy?.preload?.();
  };
  return { ...actual, arcadePlays: { ...actual.arcadePlays, 'crab-crossing': { ...crossing, Board: TestBoard, Teach: TestLesson, ownLesson: (level: unknown) => !rt.ownLesson || !!level, lesson3D: () => rt.lesson3D, preloadBoard, preloadLesson: () => { rt.preloads.push('lesson'); return (rt.Lazy as { preload?: () => Promise<void> } | null)?.preload?.(); }, PauseExtra: undefined, Scene: undefined, onMap: undefined } } };
});

const { ARCADE_FIRST_FRAME_LIMIT, ArcadeGameScreen } = await import('../src/arcade/ArcadeScreen');
const { LESSON_FIRST_FRAME_LIMIT, LESSON_HINT_DELAY } = await import('../src/arcade/lessonGate');
const { LESSON_BACKDROPS, LESSON_HINT, LESSON_RADII, LESSON_RADIUS, LESSON_SKY } = await import('../src/arcade/lessonTables');
const { preloadableLazy } = await import('../src/arcade/kit3d/preload');
const { Profiler } = React;
const { arcadeGames } = await import('../src/arcade/registry');
const { StoreProvider } = await import('../src/state/Store');
const { emptySave } = await import('../src/state/validation');
const { addLearner, selectLearner } = await import('../src/learn/learners');
const { emptyArcade, emptyArcadeLearner, emptyGameProgress } = await import('../src/arcade/progress');
const { arcadePlays } = await import('../src/arcade/plays');
const { GLStage } = await import('../src/arcade/kit3d/GLStage');
const { FIRST_FRAME_RETRY_MS } = await import('../src/arcade/kit3d/firstFrame');

const crab = arcadeGames.find(g => g.id === 'crab-crossing')!;
const Drawn = (globalThis as { __lessonDrawn?: unknown }).__lessonDrawn as React.ComponentType<{ active: boolean; gl: boolean }>;
const textOf = (n: ReactTestInstance): string => n.children.map(c => typeof c === 'string' ? c : textOf(c)).join('');
let root: TestRenderer.ReactTestRenderer | undefined;
const all = (testID: string) => root!.root.findAll(n => typeof n.type === 'string' && n.props.testID === testID);
const lessonCover = () => all('arcade-lesson-cover');
const blank = () => all('arcade-lesson-blank');
const hint = () => all('arcade-lesson-hint');
const sheets = () => root!.root.findAll(n => String(n.type) === 'sheet');
const buttonText = (text: string) => root!.root.findAll(n => String(n.type) === 'Button' && textOf(n) === text)[0] as ReactTestInstance | undefined;
const pressButton = (label: string) => root!.root.findAllByType('button').find(n => n.children.includes(label))!.props.onClick();
/** The arena's own layout arrives (its onLayout), as it always does on a device a moment after it mounts. */
const arenaLaidOut = (width: number, height: number) => act(async () => { all('arcade-arena')[0].props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width, height } } }); });
/** One display frame, for every stage waiting on one. */
const frame = () => act(async () => { for (const run of rt.raf.splice(0)) run(performance.now()); });
const screen = () => <StoreProvider><ArcadeGameScreen game={crab}/></StoreProvider>;
const toForeground = (on: boolean) => act(async () => { rt.foreground = on; root!.update(screen()); });
const context = { drawingBufferWidth: 780, drawingBufferHeight: 1280, contextId: 1, endFrameEXP() {} };
const introKey = () => arcadePlays['crab-crossing'].speech(false, false, undefined);
/** The lesson's GL stage gets its context and draws its first frame; a display frame later it has reached the screen. */
async function lessonDraws(create = rt.creates[0]) {
  await act(async () => { create!(context); });
  await frame();
  expect(rt.lessonDrawn).toBe(1);
}

/** The lesson's frame is a page or native element that can count its children, as React Native's DOM-like elements do. */
const createNodeMock = (element: React.ReactElement) => {
  const testID = (element.props as { testID?: string }).testID;
  if (testID === 'arcade-lesson-box') return {
    get childElementCount() { return all('test-lesson').length + lessonCover().length + blank().length; },
    // Only when the test lays the lesson box out. A React Native element's rect includes its ancestors' transforms (the
    // sheet scaling in); its layout, as measureLayout gives it, never does.
    ...rt.lessonRect && {
      getBoundingClientRect: () => ({ left: 0, top: 100 * rt.sheetScale, width: 390 * rt.sheetScale, height: 480 * rt.sheetScale }),
      get firstElementChild() {
        const at = rt.lessonRect!, k = rt.sheetScale;
        return {
          getBoundingClientRect: () => ({ left: at.left * k, top: (at.top + 100) * k, width: at.width * k, height: at.height * k }),
          measureLayout: (_frame: unknown, done: (left: number, top: number, width: number, height: number) => void) => done(at.left, at.top, at.width, at.height),
        };
      },
    },
  };
  if (testID === 'arcade-arena' && rt.arena) { const size = rt.arena; return { getBoundingClientRect: () => ({ left: 0, top: 0, ...size }) }; }
  return { scrollTo() {}, focus() {}, measure() {} };
};

async function openCard(coached: boolean, strict = false) {
  const one = addLearner(undefined, 'Tester', 'tester'), learning = selectLearner(rt.twoLearners ? addLearner(one, 'Other', 'other') : one, 'tester');
  const arcade = { ...emptyArcade(), people: { tester: { ...emptyArcadeLearner(), games: { 'crab-crossing': { ...emptyGameProgress(), coached } } } } };
  db.raw = JSON.stringify({ ...emptySave(), learning, arcade });
  await act(async () => { root = TestRenderer.create(strict ? <React.StrictMode>{screen()}</React.StrictMode> : screen(), { createNodeMock }); });
  await act(async () => { pressButton('Choose w1-1'); });
  expect(all('arcade-start-card')).toHaveLength(1);
}
/** "How to play · show me" on the start card (a coached learner), or "Show me & play" (a new one). */
async function showMe(andPlay = false, strict = false) {
  await openCard(!andPlay, strict);
  await act(async () => { buttonText(andPlay ? 'Show me & play' : 'How to play · show me')!.props.onPress(); });
  expect(sheets().map(s => s.props.title)).toEqual(['Show me']);
}
/** A lesson whose code loads when the sheet first draws it. */
function lazyLesson(gl: boolean) {
  let load = () => {};
  const loaded = new Promise<void>(done => { load = done; });
  rt.Lazy = React.lazy(() => loaded.then(() => ({ default: ({ active }: { active: boolean }) => <Drawn active={active} gl={gl}/> })));
  return async () => { await act(async () => { load(); await loaded; }); };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); vi.stubGlobal('__DEV__', false);
  vi.stubGlobal('requestAnimationFrame', (run: (t: number) => void) => rt.raf.push(run));
  vi.stubGlobal('cancelAnimationFrame', () => {});
  Object.assign(rt, { noLesson: false, lesson3D: true, spokenAtSheetOpen: null, arena: { width: 390, height: 701 }, sheetScale: 1, boardSizes: [], lessonRect: undefined, preloadFails: false, fallbacks: 0, sheetFirstCommits: 0, ownLesson: false, twoLearners: false, store: null, preloads: [], boardLoad: null, board: '2d', LazyBoard: null, boardRenders: 0, lesson: 'gl', Lazy: null, creates: [], boardCreates: [], raf: [], lessonDrawn: 0, foreground: true, narration: true, spoken: [], announced: [], fades: [] });
});
afterEach(async () => {
  if (root) await act(async () => { root!.unmount(); });
  root = undefined;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('a 3D lesson keeps its box covered until its first frame has reached the screen', () => {
  it('covers the box from the commit that draws its stage, and lets go a display frame after its first frame', async () => {
    await showMe();
    expect(all('test-lesson')).toHaveLength(1);
    expect(lessonCover()).toHaveLength(1);
    // The context comes and the first frame is sent: the cover stays for that frame to reach the screen.
    await lessonDraws();
    expect(lessonCover()).toHaveLength(1);
    await frame();
    expect(lessonCover()).toHaveLength(0);
    // Nothing else of the lesson changed: it is the same box, still drawing.
    expect(all('test-lesson')).toHaveLength(1);
    expect(all('lesson-gl')).toHaveLength(1);
  });

  it('shows "Getting ready" only once the wait passes the hint delay, and says it once to a screen reader', async () => {
    await showMe();
    expect(lessonCover()).toHaveLength(1);
    // A quick picture never flickers a hint.
    await act(async () => { vi.advanceTimersByTime(LESSON_HINT_DELAY - 1); });
    expect(hint()).toHaveLength(0);
    expect(rt.announced).toEqual([]);
    await act(async () => { vi.advanceTimersByTime(1); });
    expect(hint().map(textOf)).toEqual([LESSON_HINT]);
    expect(rt.announced).toEqual([LESSON_HINT]);
    // The cover is never a screen reader element of its own, and takes no touch: the reader's order is the lesson's.
    expect(lessonCover()[0].props).toMatchObject({ pointerEvents: 'none', accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' });
    await act(async () => { vi.advanceTimersByTime(500); });
    expect(rt.announced).toEqual([LESSON_HINT]);
    await lessonDraws();
    await frame();
    expect(hint()).toHaveLength(0);
    expect(lessonCover()).toHaveLength(0);
  });

  it('a lesson whose code loads lazily: no box and no cover while it loads, then covered from the commit its stage mounts in', async () => {
    rt.lesson = 'lazy-gl';
    const load = lazyLesson(true);
    await showMe();
    expect(all('test-lesson')).toHaveLength(0);
    expect(lessonCover()).toHaveLength(0);
    await load();
    // The box and its stage arrive in one commit, and the cover with them: the box is never drawn bare.
    expect(all('test-lesson')).toHaveLength(1);
    expect(lessonCover()).toHaveLength(1);
    await lessonDraws();
    expect(lessonCover()).toHaveLength(1);
    await frame();
    expect(lessonCover()).toHaveLength(0);
  });

  it(`drops at the limit (${LESSON_FIRST_FRAME_LIMIT} ms) when the stage never draws, so the sheet never waits for ever`, async () => {
    await showMe();
    expect(lessonCover()).toHaveLength(1);
    await act(async () => { vi.advanceTimersByTime(LESSON_FIRST_FRAME_LIMIT - 1); });
    expect(lessonCover()).toHaveLength(1);
    await act(async () => { vi.advanceTimersByTime(1); });
    expect(lessonCover()).toHaveLength(0);
    // A first frame after the limit changes nothing.
    await lessonDraws();
    await frame();
    expect(lessonCover()).toHaveLength(0);
  });

  it('drops as the lesson goes, and a late first frame from its stage covers nothing when Show me opens again', async () => {
    await showMe();
    expect(lessonCover()).toHaveLength(1);
    await act(async () => { sheets()[0].props.onClose(); });
    // Closing: the stage goes with `active`, and the cover with it.
    expect(lessonCover()).toHaveLength(0);
    await act(async () => { for (const end of rt.fades.splice(0)) end(); });
    expect(sheets()).toHaveLength(0);
    await act(async () => { vi.advanceTimersByTime(LESSON_FIRST_FRAME_LIMIT * 2); });
    // Opened again: a new showing, covered again until its own first frame.
    await act(async () => { buttonText('How to play · show me')!.props.onPress(); });
    expect(lessonCover()).toHaveLength(1);
    await lessonDraws(rt.creates.at(-1));
    await frame();
    expect(lessonCover()).toHaveLength(0);
  });

  it('coming back from the background with the sheet open: covered again until the new stage\'s first frame', async () => {
    await showMe();
    await lessonDraws();
    await frame();
    expect(lessonCover()).toHaveLength(0);
    await toForeground(false);
    expect(all('lesson-gl')).toHaveLength(0);
    await toForeground(true);
    expect(all('lesson-gl')).toHaveLength(1);
    expect(lessonCover()).toHaveLength(1);
    rt.lessonDrawn = 0;
    await lessonDraws(rt.creates.at(-1));
    await frame();
    expect(lessonCover()).toHaveLength(0);
  });
});

describe('the close fade', () => {
  it('a 3D lesson\'s box shows the frame\'s paper while the sheet fades out, never an empty sky', async () => {
    await showMe();
    await lessonDraws();
    await frame();
    await act(async () => { sheets()[0].props.onClose(); });
    // Fading: the sheet is still drawn, its lesson inactive and its stage gone, and the box is paper.
    expect(sheets().map(s => s.props.closing)).toEqual([true]);
    expect(all('lesson-gl')).toHaveLength(0);
    expect(blank()).toHaveLength(1);
    expect(blank()[0].props).toMatchObject({ pointerEvents: 'none', accessibilityElementsHidden: true });
    await act(async () => { for (const end of rt.fades.splice(0)) end(); });
    expect(sheets()).toHaveLength(0);
  });
});

describe('the lesson\'s intro waits until the lesson is visible', () => {
  it('a 3D lesson: nothing is said while its box is covered; the intro plays once, as the cover drops', async () => {
    await showMe();
    expect(rt.spoken).toEqual([]);
    await lessonDraws();
    expect(rt.spoken).toEqual([]);
    await frame();
    expect(rt.spoken).toEqual([introKey()]);
    await frame();
    expect(rt.spoken).toEqual([introKey()]);
  });

  it('a lazily loaded 3D lesson: nothing is said while it loads nor while it is covered', async () => {
    rt.lesson = 'lazy-gl';
    const load = lazyLesson(true);
    await showMe();
    expect(rt.spoken).toEqual([]);
    await load();
    expect(rt.spoken).toEqual([]);
    await lessonDraws();
    await frame();
    expect(rt.spoken).toEqual([introKey()]);
  });

  it('a lazily loaded lesson with no GL stage speaks as its box draws', async () => {
    rt.lesson = 'lazy-2d';
    const load = lazyLesson(false);
    await showMe();
    expect(rt.spoken).toEqual([]);
    await load();
    // Its frame is laid out with the box in it: the lesson is visible.
    await act(async () => { all('arcade-lesson-box')[0].props.onLayout(); });
    expect(rt.spoken).toEqual([introKey()]);
    expect(lessonCover()).toHaveLength(0);
  });

  it('at the limit, the intro plays with the lesson as it is', async () => {
    await showMe();
    await act(async () => { vi.advanceTimersByTime(LESSON_FIRST_FRAME_LIMIT - 1); });
    expect(rt.spoken).toEqual([]);
    await act(async () => { vi.advanceTimersByTime(1); });
    expect(rt.spoken).toEqual([introKey()]);
  });

  it('a lesson that goes before it is visible drops its intro: it is never said later', async () => {
    await showMe();
    await act(async () => { sheets()[0].props.onClose(); });
    await act(async () => { for (const end of rt.fades.splice(0)) end(); });
    await act(async () => { vi.advanceTimersByTime(LESSON_FIRST_FRAME_LIMIT * 2); });
    expect(rt.spoken).toEqual([]);
  });

  it('"Hear how to play" pressed while the box is covered plays once the lesson shows', async () => {
    await showMe();
    await act(async () => { pressButton('Teach hear'); });
    expect(rt.spoken).toEqual([]);
    await lessonDraws();
    await frame();
    // The intro waiting from the sheet's opening was replaced by the press, never said twice.
    expect(rt.spoken).toEqual([introKey()]);
    await act(async () => { pressButton('Teach hear'); });
    expect(rt.spoken).toEqual([introKey(), introKey()]);
  });

  it('How to play from Pause waits for the lesson too', async () => {
    rt.lesson = '2d';
    await openCard(true);
    await act(async () => { buttonText('Let’s play')!.props.onPress(); });
    await toForeground(false); await toForeground(true);
    expect(sheets().map(s => s.props.title)).toEqual(['Your game is paused']);
    rt.spoken.length = 0;
    rt.lesson = 'gl';
    await act(async () => { buttonText('How to play')!.props.onPress(); });
    expect(sheets().filter(s => !s.props.closing).map(s => s.props.title)).toEqual(['Show me']);
    expect(lessonCover()).toHaveLength(1);
    expect(rt.spoken).toEqual([]);
    await lessonDraws(rt.creates.at(-1));
    await frame();
    expect(rt.spoken).toEqual([introKey()]);
  });
});

describe('a lesson with no GL stage is untouched', () => {
  it('never covered, never paper while closing, and its intro is said in the commit the sheet opens', async () => {
    rt.lesson = '2d';
    await showMe();
    expect(rt.spoken).toEqual([introKey()]);
    expect(lessonCover()).toHaveLength(0);
    await act(async () => { vi.advanceTimersByTime(LESSON_FIRST_FRAME_LIMIT); });
    expect(hint()).toHaveLength(0);
    expect(rt.announced).toEqual([]);
    await act(async () => { sheets()[0].props.onClose(); });
    expect(sheets().map(s => s.props.closing)).toEqual([true]);
    expect(blank()).toHaveLength(0);
    // The lesson is drawn as it always was: inside a frame that only lays it out.
    expect(all('arcade-lesson-box')[0].props.style).toEqual({ alignSelf: 'stretch', alignItems: 'center' });
  });

  it('where the frame cannot count its children, the lesson is taken as drawn and speaks at once', async () => {
    rt.lesson = 'lazy-2d';
    lazyLesson(false);
    const one = addLearner(undefined, 'Tester', 'tester'), learning = selectLearner(one, 'tester');
    db.raw = JSON.stringify({ ...emptySave(), learning, arcade: { ...emptyArcade(), people: { tester: { ...emptyArcadeLearner(), games: { 'crab-crossing': { ...emptyGameProgress(), coached: true } } } } } });
    await act(async () => { root = TestRenderer.create(screen()); });
    await act(async () => { pressButton('Choose w1-1'); });
    await act(async () => { buttonText('How to play · show me')!.props.onPress(); });
    expect(rt.spoken).toEqual([introKey()]);
  });
});

describe('the held contract: a round started from the sheet plays under it, unheard', () => {
  it('"Show me & play" pressed before the lesson shows: its intro is dropped, never queued, and nothing is announced', async () => {
    rt.board = 'gl';
    await showMe(true);
    expect(lessonCover()).toHaveLength(1);
    expect(rt.spoken).toEqual([]);
    // "I'm ready": the round starts held under the sheet, its board waiting for its own first frame.
    await act(async () => { pressButton('Teach play'); });
    expect(sheets().map(s => s.props.title)).toEqual(['Show me']);
    // Start speaks the round's own start line, as it always has; from here on the lesson's intro must never follow it.
    const started = [...rt.spoken];
    expect(started).toHaveLength(1);
    // The hint shows on the covered box, but is said to no one while held.
    await act(async () => { vi.advanceTimersByTime(LESSON_HINT_DELAY); });
    expect(hint()).toHaveLength(1);
    expect(rt.announced).toEqual([]);
    // The lesson's picture comes while held: no intro.
    await lessonDraws();
    await frame();
    expect(lessonCover()).toHaveLength(0);
    expect(rt.spoken).toEqual(started);
    // The round's board draws, the round shows and the sheet closes: the dropped intro never plays.
    await act(async () => { rt.boardCreates.at(-1)!(context); });
    await frame();
    await frame();
    expect(sheets().map(s => s.props.closing)).toEqual([true]);
    await act(async () => { vi.advanceTimersByTime(LESSON_FIRST_FRAME_LIMIT * 2); });
    expect(rt.spoken).toEqual(started);
  });
});

describe('a held round whose board loads lazily', () => {
  it('is drawn again while it loads, so it mounts as soon as its code is in, and no more once its stage has asked', async () => {
    let load = () => {};
    const loaded = new Promise<void>(done => { load = done; });
    rt.board = 'lazy';
    rt.LazyBoard = React.lazy(() => loaded.then(() => ({ default: () => <GLStage testID="board-gl" active onFrame={() => {}}/> })));
    rt.lesson = '2d';
    await showMe(true);
    await act(async () => { pressButton('Teach play'); });
    // Held under the sheet while its code loads: every FIRST_FRAME_RETRY_MS the board is drawn again, as an ordinary
    // update that a moving lesson's own updates can't interrupt.
    const drawn = rt.boardRenders;
    await act(async () => { vi.advanceTimersByTime(FIRST_FRAME_RETRY_MS); });
    expect(rt.boardRenders).toBe(drawn + 1);
    await act(async () => { vi.advanceTimersByTime(FIRST_FRAME_RETRY_MS); });
    expect(rt.boardRenders).toBe(drawn + 2);
    // The code is in and its stage asks: the board is not drawn again for the retry.
    await act(async () => { load(); await loaded; });
    expect(rt.boardCreates.length).toBeGreaterThan(0);
    const mounted = rt.boardRenders;
    await act(async () => { vi.advanceTimersByTime(FIRST_FRAME_RETRY_MS * 4); });
    expect(rt.boardRenders).toBe(mounted);
    // Its first frame shows the round, before the limit.
    await act(async () => { rt.boardCreates.at(-1)!(context); });
    await frame();
    await frame();
    expect(sheets().map(s => s.props.closing)).toEqual([true]);
  });

  it('a round that is not held is never drawn again for it', async () => {
    rt.lesson = '2d';
    await openCard(true);
    await act(async () => { buttonText('Let’s play')!.props.onPress(); });
    const drawn = rt.boardRenders;
    await act(async () => { vi.advanceTimersByTime(FIRST_FRAME_RETRY_MS * 4); });
    expect(rt.boardRenders).toBe(drawn);
  });
});

describe('round 1 review (#694)', () => {
  const switchLearner = () => act(async () => { rt.store!.selectLearner('other'); });

  it('B1: the sheet draws its content a commit after it opens: the intro waits for the frame and the picture, not for that commit', async () => {
    await showMe();
    // The sheet's first commit drew no content: the lesson's frame was not there yet, and nothing was said then.
    expect(rt.sheetFirstCommits).toBeGreaterThan(0);
    expect(lessonCover()).toHaveLength(1);
    expect(rt.spoken).toEqual([]);
    await lessonDraws();
    await frame();
    expect(rt.spoken).toEqual([introKey()]);
  });

  it('B1: a 2D own lesson (its entry says it isn\'t 3D) speaks in the press, before its frame is there, as before', async () => {
    rt.lesson = '2d'; rt.lesson3D = false;
    await openCard(true);
    rt.raf.length = 0;
    await act(async () => { buttonText('How to play · show me')!.props.onPress(); });
    // Said by the press itself: already said when the sheet first drew, a commit before its lesson's frame.
    expect(rt.spokenAtSheetOpen).toEqual([introKey()]);
    expect(rt.spoken).toEqual([introKey()]);
    expect(rt.raf).toHaveLength(0);
  });

  it('B1: a 3D own lesson that shows at once still says its intro only once its frame shows it, not in the press', async () => {
    rt.lesson = '2d';
    await openCard(true);
    await act(async () => { buttonText('How to play · show me')!.props.onPress(); });
    expect(rt.spokenAtSheetOpen).toEqual([]);
    expect(rt.spoken).toEqual([introKey()]);
  });

  it('B1: the shared lesson (no own lesson for this level) speaks at once, as before, with no frame round it', async () => {
    // An entry that keeps the screen's built-in lesson for this level, from before the level is chosen.
    const play = arcadePlays['crab-crossing'] as { ownLesson?: (level: unknown) => boolean };
    const own = play.ownLesson;
    play.ownLesson = () => false;
    try {
      await openCard(true);
      await act(async () => { buttonText('How to play · show me')!.props.onPress(); });
      expect(all('arcade-lesson-box')).toHaveLength(0);
      expect(rt.spoken).toEqual([introKey()]);
    } finally { play.ownLesson = own; }
  });

  it('B1: going to the background while the intro waits drops it, with its hint and announcement', async () => {
    await showMe();
    await act(async () => { vi.advanceTimersByTime(LESSON_HINT_DELAY - 50); });
    await toForeground(false);
    await act(async () => { vi.advanceTimersByTime(LESSON_FIRST_FRAME_LIMIT * 2); });
    expect(hint()).toHaveLength(0);
    expect(rt.announced).toEqual([]);
    expect(rt.spoken).toEqual([]);
    await toForeground(true);
    // Back: covered again until the new stage's first frame; the dropped intro is not said then.
    expect(lessonCover()).toHaveLength(1);
    await lessonDraws(rt.creates.at(-1));
    await frame();
    expect(lessonCover()).toHaveLength(0);
    expect(rt.spoken).toEqual([]);
  });

  it('a lesson the screen knows can\'t be covered (its entry says it isn\'t 3D) speaks in the press, even with no frame', async () => {
    rt.lesson = '2d'; rt.noLesson = true; rt.lesson3D = false;
    await openCard(true);
    await act(async () => { buttonText('How to play · show me')!.props.onPress(); });
    expect(all('arcade-lesson-box')).toHaveLength(0);
    expect(rt.spoken).toEqual([introKey()]);
  });

  it('a 3D lesson that never mounts still says its intro, when the limit ends', async () => {
    rt.noLesson = true;
    await showMe();
    expect(all('arcade-lesson-box')).toHaveLength(0);
    await act(async () => { vi.advanceTimersByTime(LESSON_FIRST_FRAME_LIMIT - 1); });
    expect(rt.spoken).toEqual([]);
    await act(async () => { vi.advanceTimersByTime(1); });
    expect(rt.spoken).toEqual([introKey()]);
    await act(async () => { vi.advanceTimersByTime(LESSON_FIRST_FRAME_LIMIT * 2); });
    expect(rt.spoken).toEqual([introKey()]);
  });

  it('a 3D lesson that never mounts: no intro once the sheet closed, the round is held, or the app is away', async () => {
    rt.noLesson = true;
    await showMe();
    await act(async () => { sheets()[0].props.onClose(); });
    await act(async () => { for (const end of rt.fades.splice(0)) end(); });
    await act(async () => { vi.advanceTimersByTime(LESSON_FIRST_FRAME_LIMIT * 2); });
    expect(rt.spoken).toEqual([]);
    await act(async () => { root!.unmount(); });
    root = undefined;

    rt.board = 'gl';
    await showMe(true);
    await act(async () => { pressButton('Teach play'); });
    const started = [...rt.spoken];
    await act(async () => { vi.advanceTimersByTime(LESSON_FIRST_FRAME_LIMIT * 2); });
    expect(rt.spoken).toEqual(started);
    await act(async () => { root!.unmount(); });
    root = undefined;
    rt.spoken.length = 0; rt.board = '2d';

    await showMe();
    await toForeground(false);
    await act(async () => { vi.advanceTimersByTime(LESSON_FIRST_FRAME_LIMIT * 2); });
    expect(rt.spoken).toEqual([]);
  });

  it('B2: an eager 3D board held under the sheet is never drawn again for the retry', async () => {
    rt.board = 'gl';
    await showMe(true);
    await act(async () => { pressButton('Teach play'); });
    expect(sheets().map(s => s.props.title)).toEqual(['Show me']);
    const drawn = rt.boardRenders;
    await act(async () => { vi.advanceTimersByTime(FIRST_FRAME_RETRY_MS * 10); });
    expect(rt.boardRenders).toBe(drawn);
  });

  it('B2: under StrictMode, a lazily loaded held board is still drawn again until it mounts', async () => {
    let load = () => {};
    const loaded = new Promise<void>(done => { load = done; });
    rt.board = 'lazy'; rt.lesson = '2d';
    rt.LazyBoard = React.lazy(() => loaded.then(() => ({ default: () => <GLStage testID="board-gl" active onFrame={() => {}}/> })));
    await showMe(true, true);
    await act(async () => { pressButton('Teach play'); });
    const drawn = rt.boardRenders;
    await act(async () => { vi.advanceTimersByTime(FIRST_FRAME_RETRY_MS * 2); });
    expect(rt.boardRenders).toBeGreaterThan(drawn);
    await act(async () => { load(); await loaded; });
    expect(rt.boardCreates.length).toBeGreaterThan(0);
    const mounted = rt.boardRenders;
    await act(async () => { vi.advanceTimersByTime(FIRST_FRAME_RETRY_MS * 4); });
    expect(rt.boardRenders).toBe(mounted);
  });

  it('B2: the card starts loading the round\'s and the lesson\'s code, and a preloaded board never suspends', async () => {
    let release = () => {};
    const gate = new Promise<void>(done => { release = done; });
    const BoardGL: React.ComponentType<object> = () => <GLStage testID="board-gl" active onFrame={() => {}}/>;
    const loadBoard = async (): Promise<{ default: React.ComponentType<object> }> => { await gate; return { default: BoardGL }; };
    const Board = preloadableLazy<object>(loadBoard);
    rt.board = 'preloaded'; rt.LazyBoard = Board; rt.lesson = '2d';
    await openCard(true);
    expect(rt.preloads).toEqual(expect.arrayContaining(['board', 'lesson']));
    await act(async () => { release(); await gate; await Board.preload(); });
    expect(Board.loaded).toBe(true);
    await act(async () => { buttonText('Let’s play')!.props.onPress(); });
    // The board mounted in the round's first commit: its stage is there, with no fallback and no retry.
    expect(rt.boardCreates.length).toBeGreaterThan(0);
    expect(rt.fallbacks).toBe(0);
    const drawn = rt.boardRenders;
    await act(async () => { vi.advanceTimersByTime(FIRST_FRAME_RETRY_MS * 4); });
    expect(rt.boardRenders).toBe(drawn);
  });

  it('B2: preloadableLazy draws as React.lazy before its code is in, and tries a failed load again', async () => {
    let tries = 0;
    const Loaded: React.ComponentType<object> = () => <View testID="loaded"/>;
    const Comp = preloadableLazy(async () => { tries++; if (tries === 1) throw new Error('offline'); return { default: Loaded }; });
    await expect(Comp.preload()).rejects.toThrow('offline');
    expect(Comp.loaded).toBe(false);
    await Comp.preload();
    expect(Comp.loaded).toBe(true);
    await act(async () => { root = TestRenderer.create(<React.Suspense fallback={<View testID="fallback"/>}><Comp/></React.Suspense>); });
    expect(all('fallback')).toHaveLength(0);
    expect(all('loaded')).toHaveLength(1);
  });

  it('S4: preloadableLazy before its code is in: suspends as React.lazy, shows a failed load, then tries it again', async () => {
    let tries = 0, fail: (error: Error) => void = () => {}, arrive = () => {};
    const Loaded: React.ComponentType<object> = () => <View testID="loaded"/>;
    const Comp = preloadableLazy<object>(() => {
      tries++;
      return tries === 1
        ? new Promise<{ default: React.ComponentType<object> }>((_, no) => { fail = no; })
        : new Promise<{ default: React.ComponentType<object> }>(yes => { arrive = () => yes({ default: Loaded }); });
    });
    class Boundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
      state = { failed: false };
      static getDerivedStateFromError() { return { failed: true }; }
      render() { return this.state.failed ? <View testID="failed"/> : this.props.children; }
    }
    const tree = () => <Boundary><React.Suspense fallback={<View testID="fallback"/>}><Comp/></React.Suspense></Boundary>;
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      // Unloaded, it suspends under its fallback, as React.lazy does.
      await act(async () => { root = TestRenderer.create(tree()); });
      expect(all('fallback')).toHaveLength(1);
      expect(all('loaded')).toHaveLength(0);
      // The load fails while it draws: the boundary shows it, as it would React.lazy's.
      await act(async () => { fail(new Error('offline')); });
      expect(all('failed')).toHaveLength(1);
      expect(Comp.loaded).toBe(false);
      // A draw never loads again by itself (offline, that would loop): drawn again, it shows the same failure.
      await act(async () => { root!.unmount(); });
      await act(async () => { root = TestRenderer.create(tree()); });
      expect(tries).toBe(1);
      expect(all('failed')).toHaveLength(1);
      // The next preload (the next start card) tries again. A draw while that load is still out waits for it under its
      // fallback, as a fresh React.lazy would, never showing the old failure, and draws once the code is in.
      await act(async () => { root!.unmount(); });
      let retry: Promise<void> | undefined;
      await act(async () => { retry = Comp.preload(); });
      expect(tries).toBe(2);
      await act(async () => { root = TestRenderer.create(tree()); });
      expect(all('failed')).toHaveLength(0);
      expect(all('fallback')).toHaveLength(1);
      await act(async () => { arrive(); await retry; });
      expect(all('loaded')).toHaveLength(1);
      expect(Comp.loaded).toBe(true);
    } finally { quiet.mockRestore(); }
  });

  it('S2: a loader that throws at once rejects preload() as one that fails later, and never throws from it', async () => {
    let tries = 0;
    const Comp = preloadableLazy<object>(() => { tries++; if (tries === 1) throw new Error('offline'); return Promise.resolve({ default: () => null }); });
    let started: Promise<void> | undefined;
    expect(() => { started = Comp.preload(); }).not.toThrow();
    await expect(started).rejects.toThrow('offline');
    await Comp.preload();
    expect(Comp.loaded).toBe(true);
  });

  it('S2: a preload that rejects is ignored by the screen: no unhandled rejection', async () => {
    const unhandled: unknown[] = [], note = (reason: unknown) => { unhandled.push(reason); };
    process.on('unhandledRejection', note);
    try {
      rt.preloadFails = true;
      await openCard(true);
      await act(async () => { await new Promise(done => setImmediate(done)); });
      expect(rt.preloads.filter(p => p === 'board')).toHaveLength(1);
      expect(unhandled).toEqual([]);
    } finally { process.off('unhandledRejection', note); }
  });

  it('N1: the screen going drops an intro still waiting for a lesson that never mounted', async () => {
    rt.noLesson = true;
    await showMe();
    await act(async () => { root!.unmount(); });
    root = undefined;
    await act(async () => { vi.advanceTimersByTime(LESSON_FIRST_FRAME_LIMIT * 2); });
    expect(rt.spoken).toEqual([]);
  });

  it('N2: the cover is drawn in the lesson box\'s own bounds and corner, not the whole frame', async () => {
    rt.lessonRect = { left: 45, top: 10, width: 300, height: 380 };
    await showMe();
    const look = Object.assign({}, ...[lessonCover()[0].props.style].flat(9).filter(Boolean)) as Record<string, unknown>;
    expect(look).toMatchObject({ position: 'absolute', left: 45, top: 10, width: 300, height: 380, borderRadius: LESSON_RADII['crab-crossing'] ?? LESSON_RADIUS });
    expect(look.right).toBeUndefined();
    await act(async () => { root!.unmount(); });
    // A lesson that says its own corner gets it.
    const play = arcadePlays['crab-crossing'] as { lessonRadius?: number };
    play.lessonRadius = 16;
    try {
      await showMe();
      const own = Object.assign({}, ...[lessonCover()[0].props.style].flat(9).filter(Boolean)) as Record<string, unknown>;
      expect(own.borderRadius).toBe(16);
    } finally { delete play.lessonRadius; }
  });

  it('S1: no board mounts before the arena is measured: every draw of it gets the measured size', async () => {
    rt.arena = { width: 321, height: 654 }; rt.board = 'gl';
    await openCard(true);
    await act(async () => { buttonText('Let’s play')!.props.onPress(); });
    expect(rt.boardSizes.length).toBeGreaterThan(0);
    expect(new Set(rt.boardSizes.map(size => size.join('x')))).toEqual(new Set(['321x654']));
  });

  it('S1: the same for a round started under the Show me sheet, with the round still held until its first frame', async () => {
    rt.arena = { width: 321, height: 654 }; rt.board = 'gl';
    await showMe(true);
    await act(async () => { pressButton('Teach play'); });
    expect(sheets().map(s => s.props.title)).toEqual(['Show me']);
    expect(rt.boardSizes.length).toBeGreaterThan(0);
    expect(new Set(rt.boardSizes.map(size => size.join('x')))).toEqual(new Set(['321x654']));
    expect(rt.boardCreates.length).toBeGreaterThan(0);
  });

  it('B3: a learner switch while the round is held under an own lesson never silences the next learner\'s intro', async () => {
    rt.ownLesson = true; rt.twoLearners = true; rt.board = 'gl';
    await showMe(true);
    await act(async () => { pressButton('Teach play'); });
    expect(sheets().map(s => s.props.title)).toEqual(['Show me']);
    await switchLearner();
    await act(async () => { for (const end of rt.fades.splice(0)) end(); });
    rt.spoken.length = 0;
    rt.creates.length = 0; rt.lessonDrawn = 0;
    await act(async () => { pressButton('Choose w1-1'); });
    await act(async () => { buttonText('Show me & play')!.props.onPress(); });
    await lessonDraws(rt.creates.at(-1));
    await frame();
    expect(rt.spoken).toEqual([introKey()]);
  });

  it('B3: a learner switch while the intro waits drops it; the next learner\'s plays once their lesson shows', async () => {
    rt.twoLearners = true;
    await showMe();
    await switchLearner();
    await act(async () => { for (const end of rt.fades.splice(0)) end(); });
    await act(async () => { vi.advanceTimersByTime(LESSON_FIRST_FRAME_LIMIT * 2); });
    expect(rt.spoken).toEqual([]);
    rt.creates.length = 0; rt.lessonDrawn = 0;
    await act(async () => { pressButton('Choose w1-1'); });
    await act(async () => { buttonText('Show me & play')!.props.onPress(); });
    expect(rt.spoken).toEqual([]);
    await lessonDraws(rt.creates.at(-1));
    await frame();
    expect(rt.spoken).toEqual([introKey()]);
  });

  it('S1: the cover is opaque, in the game\'s lesson backdrop, over the whole box and everything the lesson draws on it', async () => {
    await showMe();
    const box = all('arcade-lesson-box')[0], cover = lessonCover()[0];
    const style = Object.assign({}, ...[cover.props.style].flat(9).filter(Boolean));
    expect(style).toMatchObject({ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: LESSON_BACKDROPS['crab-crossing'] });
    // Drawn after the lesson, so over its scene and the pictures it draws on top.
    expect(box.children.at(-1)).toBe(cover);
    expect(LESSON_SKY).toMatch(/^#[0-9A-F]{6}$/i);
  });

  it('S2: a lazy lesson whose code comes in after the limit still gets paper in the close fade', async () => {
    rt.lesson = 'lazy-gl';
    const load = lazyLesson(true);
    await showMe();
    await act(async () => { vi.advanceTimersByTime(LESSON_FIRST_FRAME_LIMIT); });
    await load();
    expect(lessonCover()).toHaveLength(0);
    await lessonDraws();
    await act(async () => { sheets()[0].props.onClose(); });
    expect(blank()).toHaveLength(1);
  });

  it('N1: the paper has no corners of its own', async () => {
    await showMe();
    await lessonDraws();
    await frame();
    await act(async () => { sheets()[0].props.onClose(); });
    const style = Object.assign({}, ...[blank()[0].props.style].flat(9).filter(Boolean));
    expect(style.borderRadius).toBeUndefined();
  });

  it('N2: a 2D own lesson opens in the same number of commits as the shared lesson: its frame is not drawn again for it', async () => {
    const commits = async (own: boolean) => {
      rt.lesson = '2d';
      const one = addLearner(undefined, 'Tester', 'tester'), learning = selectLearner(one, 'tester');
      db.raw = JSON.stringify({ ...emptySave(), learning, arcade: { ...emptyArcade(), people: { tester: { ...emptyArcadeLearner(), games: { 'crab-crossing': { ...emptyGameProgress(), coached: true } } } } } });
      let n = 0;
      const play = arcadePlays['crab-crossing'] as { ownLesson?: (level: unknown) => boolean };
      const was = play.ownLesson;
      if (!own) play.ownLesson = () => false;
      try {
        await act(async () => { root = TestRenderer.create(<Profiler id="screen" onRender={() => { n++; }}>{screen()}</Profiler>, { createNodeMock }); });
        await act(async () => { pressButton('Choose w1-1'); });
        n = 0;
        await act(async () => { buttonText('How to play · show me')!.props.onPress(); });
      } finally { play.ownLesson = was; }
      await act(async () => { root!.unmount(); });
      root = undefined;
      return n;
    };
    expect(await commits(true)).toBe(await commits(false));
  });
});

describe('round 3: the cover\'s bounds, failed warm loads, and the arena\'s size', () => {
  const roundCover = () => all('arcade-round-cover');
  const startCard = () => all('arcade-start-card');
  const BoardGL: React.ComponentType<object> = () => <GLStage testID="board-gl" active onFrame={() => {}}/>;
  /** A preloadable part whose first load fails (offline) and every later one comes in. */
  const offlineOnce = <P extends object>(Part: React.ComponentType<P>) => {
    const loads = { tries: 0 };
    const Comp = preloadableLazy<P>(async () => { loads.tries++; if (loads.tries === 1) throw new Error('offline'); return { default: Part }; });
    return Object.assign(Comp, { loads });
  };
  const settle = () => act(async () => { for (let i = 0; i < 5; i++) await new Promise(done => setImmediate(done)); });

  it('S1: the cover takes the lesson box\'s layout, never its rect, while the sheet is still scaling in (0.96)', async () => {
    rt.lessonRect = { left: 45, top: 10, width: 300, height: 380 };
    rt.sheetScale = 0.96;
    await showMe();
    const look = Object.assign({}, ...[lessonCover()[0].props.style].flat(9).filter(Boolean)) as Record<string, unknown>;
    expect(look).toMatchObject({ position: 'absolute', left: 45, top: 10, width: 300, height: 380 });
  });

  it('S1: a lesson box not laid out yet (0 x 0) is never taken for its bounds: the cover fills the frame', async () => {
    rt.lessonRect = { left: 0, top: 0, width: 0, height: 0 };
    await showMe();
    const look = Object.assign({}, ...[lessonCover()[0].props.style].flat(9).filter(Boolean)) as Record<string, unknown>;
    expect(look).toMatchObject({ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 });
  });

  it('S2: a warm load that failed is never what a draw sees: it loads afresh, suspending as React.lazy does', async () => {
    const Loaded: React.ComponentType<object> = () => <View testID="loaded"/>;
    let arrive = () => {}, tries = 0;
    const back = new Promise<void>(done => { arrive = done; });
    // Warmed offline; online again, but the code not in yet: drawn with no preload between, it waits under its fallback.
    const Slow = preloadableLazy<object>(async () => { if (++tries === 1) throw new Error('offline'); await back; return { default: Loaded }; });
    await expect(Slow.preload()).rejects.toThrow('offline');
    class Boundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
      state = { failed: false };
      static getDerivedStateFromError() { return { failed: true }; }
      render() { return this.state.failed ? <View testID="failed"/> : this.props.children; }
    }
    await act(async () => { root = TestRenderer.create(<Boundary><React.Suspense fallback={<View testID="fallback"/>}><Slow/></React.Suspense></Boundary>); });
    expect(all('failed')).toHaveLength(0);
    expect(all('fallback')).toHaveLength(1);
    expect(tries).toBe(2);
    await act(async () => { arrive(); await back; });
    await settle();
    expect(all('loaded')).toHaveLength(1);
    expect(all('failed')).toHaveLength(0);
  });

  it('S2: a draw that starts while a warm load is out, and that load then fails, loads afresh: never the warm failure', async () => {
    const Loaded: React.ComponentType<object> = () => <View testID="loaded"/>;
    let tries = 0, failWarm: (error: Error) => void = () => {}, arrive = () => {};
    const Comp = preloadableLazy<object>(() => {
      tries++;
      return tries === 1
        ? new Promise<{ default: React.ComponentType<object> }>((_, no) => { failWarm = no; })
        : new Promise<{ default: React.ComponentType<object> }>(yes => { arrive = () => yes({ default: Loaded }); });
    });
    class Boundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
      state = { failed: false };
      static getDerivedStateFromError() { return { failed: true }; }
      render() { return this.state.failed ? <View testID="failed"/> : this.props.children; }
    }
    const warm = Comp.preload().catch(() => 'offline');
    await act(async () => { root = TestRenderer.create(<Boundary><React.Suspense fallback={<View testID="fallback"/>}><Comp/></React.Suspense></Boundary>); });
    expect(all('fallback')).toHaveLength(1);
    // The warm load fails under the draw: the draw starts its own load and keeps waiting.
    await act(async () => { failWarm(new Error('offline')); await warm; });
    expect(tries).toBe(2);
    expect(all('failed')).toHaveLength(0);
    expect(all('fallback')).toHaveLength(1);
    await act(async () => { arrive(); });
    await settle();
    expect(all('loaded')).toHaveLength(1);
  });

  it('S2: the card warms the board offline; online again, Let\'s play loads it and the round plays', async () => {
    const Board = offlineOnce(BoardGL);
    rt.board = 'preloaded'; rt.LazyBoard = Board; rt.lesson = '2d';
    await openCard(true);
    await settle();
    expect(Board.loads.tries).toBe(1);
    expect(Board.loaded).toBe(false);
    await act(async () => { buttonText('Let’s play')!.props.onPress(); });
    await settle();
    expect(Board.loads.tries).toBe(2);
    expect(Board.loaded).toBe(true);
    expect(rt.boardCreates.length).toBeGreaterThan(0);
    expect(root!.root.findAll(n => String(n.type) === 'test-board')).toHaveLength(1);
  });

  it('S2: the card warms a lazy lesson offline; online again, Show me loads it and it draws', async () => {
    const Lesson = offlineOnce(({ active }: { active: boolean }) => <Drawn active={active} gl/>);
    rt.lesson = 'lazy-gl'; rt.Lazy = Lesson;
    await openCard(true);
    await settle();
    expect(Lesson.loads.tries).toBe(1);
    await act(async () => { buttonText('How to play · show me')!.props.onPress(); });
    await settle();
    expect(Lesson.loads.tries).toBe(2);
    expect(all('test-lesson')).toHaveLength(1);
    expect(all('lesson-gl')).toHaveLength(1);
    expect(lessonCover()).toHaveLength(1);
  });

  it('S2: the preloads run as the card opens, as Show me opens, and as each round starts', async () => {
    await openCard(true);
    const counted = () => rt.preloads.length;
    const atCard = counted();
    expect(rt.preloads).toEqual(['board', 'lesson']);
    await act(async () => { buttonText('How to play · show me')!.props.onPress(); });
    expect(counted()).toBeGreaterThan(atCard);
    await act(async () => { sheets()[0].props.onClose(); });
    await act(async () => { for (const end of rt.fades.splice(0)) end(); });
    const beforeRound = counted();
    await act(async () => { buttonText('Let’s play')!.props.onPress(); });
    expect(counted()).toBeGreaterThan(beforeRound);
    expect(rt.preloads.slice(beforeRound)).toEqual(expect.arrayContaining(['board', 'lesson']));
  });

  it('S3: an arena read at 0 x 0 waits: no board until its onLayout, which it mounts at', async () => {
    rt.arena = { width: 0, height: 0 }; rt.board = 'gl';
    await openCard(true);
    await act(async () => { buttonText('Let’s play')!.props.onPress(); });
    expect(rt.boardSizes).toEqual([]);
    expect(roundCover()).toHaveLength(1);
    // An onLayout at 0 x 0 is no size either.
    await arenaLaidOut(0, 0);
    expect(rt.boardSizes).toEqual([]);
    await arenaLaidOut(333, 600);
    expect(rt.boardSizes.length).toBeGreaterThan(0);
    expect(new Set(rt.boardSizes.map(size => size.join('x')))).toEqual(new Set(['333x600']));
  });

  it('S3: an arena with no rect to read waits for its onLayout, with the round cover up meanwhile', async () => {
    rt.arena = undefined; rt.board = 'gl';
    await openCard(true);
    await act(async () => { buttonText('Let’s play')!.props.onPress(); });
    expect(rt.boardSizes).toEqual([]);
    expect(roundCover()).toHaveLength(1);
    await act(async () => { vi.advanceTimersByTime(ARCADE_FIRST_FRAME_LIMIT - 1); });
    expect(rt.boardSizes).toEqual([]);
    await arenaLaidOut(350, 610);
    expect(new Set(rt.boardSizes.map(size => size.join('x')))).toEqual(new Set(['350x610']));
  });

  it(`S3: with neither a rect nor an onLayout by ${ARCADE_FIRST_FRAME_LIMIT} ms, the board mounts at the best size known`, async () => {
    rt.arena = undefined; rt.board = 'gl';
    await openCard(true);
    await act(async () => { buttonText('Let’s play')!.props.onPress(); });
    await act(async () => { vi.advanceTimersByTime(ARCADE_FIRST_FRAME_LIMIT - 1); });
    expect(rt.boardSizes).toEqual([]);
    await act(async () => { vi.advanceTimersByTime(1); });
    // The first guess: the window less the safe areas and the header.
    expect(new Set(rt.boardSizes.map(size => size.join('x')))).toEqual(new Set([`390x${844 - 47 - 34 - 62}`]));
  });

  it('N1: the round cover is up in the very commit that leaves the start card, while the board waits', async () => {
    rt.arena = undefined; rt.board = 'gl';
    const seen: { card: number; cover: number; arena: number }[] = [];
    const one = addLearner(undefined, 'Tester', 'tester'), learning = selectLearner(one, 'tester');
    db.raw = JSON.stringify({ ...emptySave(), learning, arcade: { ...emptyArcade(), people: { tester: { ...emptyArcadeLearner(), games: { 'crab-crossing': { ...emptyGameProgress(), coached: true } } } } } });
    const look = () => { if (root) seen.push({ card: startCard().length, cover: roundCover().length, arena: all('arcade-arena').length }); };
    await act(async () => { root = TestRenderer.create(<Profiler id="screen" onRender={look}>{screen()}</Profiler>, { createNodeMock }); });
    await act(async () => { pressButton('Choose w1-1'); });
    seen.length = 0;
    await act(async () => { buttonText('Let’s play')!.props.onPress(); });
    const left = seen.find(commit => commit.card === 0);
    expect(left).toBeDefined();
    expect(left).toMatchObject({ cover: 1, arena: 1 });
    // No commit shows the arena bare (no card, no cover) before the board is there.
    expect(seen.filter(commit => commit.arena === 1 && commit.card === 0 && commit.cover === 0)).toEqual([]);
    expect(rt.boardSizes).toEqual([]);
  });
});

