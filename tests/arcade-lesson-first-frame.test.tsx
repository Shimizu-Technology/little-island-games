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

const rt = vi.hoisted(() => ({
  /** The round's board: a GL stage that holds the round, or no 3D picture. */
  board: '2d' as 'gl' | '2d' | 'lazy',
  /** For a 'lazy' board: its 3D part, behind a fallback that holds the round (FirstFrameWait), and the board's draws. */
  LazyBoard: null as unknown,
  boardRenders: 0,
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
// A sheet over the game keeps what it draws while it fades out, as the app's does, until the test ends the fade.
vi.mock('../src/components/ui', async () => {
  const { createElement, useEffect, useState } = await import('react');
  const Sheet = ({ visible, title, onClose, children }: { visible: boolean; title?: string; onClose: () => void; children: React.ReactNode }) => {
    const [shown, setShown] = useState(visible);
    useEffect(() => { if (visible) setShown(true); else rt.fades.push(() => setShown(false)); }, [visible]);
    return visible || shown ? createElement('sheet', { title, onClose, closing: !visible }, children) : null;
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
vi.mock('../src/arcade/PlayTeaching', () => ({ PlayTeaching: ({ onPlay, onHear, children }: { onPlay: () => void; onHear: () => void; children: React.ReactNode }) => <>{children}<button onClick={onHear}>Teach hear</button><button onClick={onPlay}>Teach play</button></> }));
vi.mock('../src/arcade/Teaching', () => ({ Teaching: ({ onPlay, onHear }: { onPlay: () => void; onHear: () => void }) => <><button onClick={onHear}>Teach hear</button><button onClick={onPlay}>Teach play</button></> }));
vi.mock('../src/components/Settings', () => ({ Settings: () => null }));
vi.mock('../src/components/SaveStatus', () => ({ SaveStatus: () => null }));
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
  const { createElement, Suspense } = await import('react');
  const { GLStage } = await import('../src/arcade/kit3d/GLStage');
  const { Which } = await import('expo-gl') as unknown as { Which: React.Context<'board' | 'lesson'> };
  const { FirstFrameWait } = await import('../src/arcade/kit3d/firstFrame');
  function TestBoard(props: ArcadeBoardProps) {
    rt.boardRenders++;
    return createElement('test-board', { active: props.active }, createElement(Which.Provider, { value: 'board' },
      rt.board === 'gl' ? createElement(GLStage, { testID: 'board-gl', active: props.active, onFrame: () => {} })
        : rt.board === 'lazy' ? createElement(Suspense, { fallback: createElement(FirstFrameWait) }, createElement(rt.LazyBoard as React.ComponentType)) : null));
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
  return { ...actual, arcadePlays: { ...actual.arcadePlays, 'crab-crossing': { ...crossing, Board: TestBoard, Teach: TestLesson, ownLesson: undefined, PauseExtra: undefined, Scene: undefined, onMap: undefined } } };
});

const { ArcadeGameScreen } = await import('../src/arcade/ArcadeScreen');
const { LESSON_FIRST_FRAME_LIMIT, LESSON_HINT_DELAY } = await import('../src/arcade/lessonGate');
const { LESSON_HINT } = await import('../src/arcade/LessonFirstFrame');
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
const createNodeMock = (element: React.ReactElement) => (element.props as { testID?: string }).testID === 'arcade-lesson-box'
  ? { get childElementCount() { return all('test-lesson').length + lessonCover().length + blank().length; } }
  : { scrollTo() {}, focus() {}, measure() {} };

async function openCard(coached: boolean) {
  const one = addLearner(undefined, 'Tester', 'tester'), learning = selectLearner(one, 'tester');
  const arcade = { ...emptyArcade(), people: { tester: { ...emptyArcadeLearner(), games: { 'crab-crossing': { ...emptyGameProgress(), coached } } } } };
  db.raw = JSON.stringify({ ...emptySave(), learning, arcade });
  await act(async () => { root = TestRenderer.create(screen(), { createNodeMock }); });
  await act(async () => { pressButton('Choose w1-1'); });
  expect(all('arcade-start-card')).toHaveLength(1);
}
/** "How to play · show me" on the start card (a coached learner), or "Show me & play" (a new one). */
async function showMe(andPlay = false) {
  await openCard(!andPlay);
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
  Object.assign(rt, { board: '2d', LazyBoard: null, boardRenders: 0, lesson: 'gl', Lazy: null, creates: [], boardCreates: [], raf: [], lessonDrawn: 0, foreground: true, narration: true, spoken: [], announced: [], fades: [] });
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
