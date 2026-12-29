/**
 * The hub's two round transitions (hub/transitions).
 *
 * 1. A round's first picture (shared.first-gl-frame): from the start card, or the Show me sheet over it, the round
 *    opened on one frame of its own controls over an empty scene before its 3D picture came. A board may now ask the
 *    screen to keep the view it started from up until its first frame is drawn (`firstFrame`, plays.tsx), and every
 *    GLStage inside a board asks by itself (kit3d/firstFrame.ts). The wait is bounded (ARCADE_FIRST_FRAME_LIMIT), and a
 *    board that never asks shows at once, exactly as before. Only what is drawn on top changes: the board mounts,
 *    plays and saves from the same moment as before.
 * 2. The result card's entrance: a short fade with a small rise, a plain fade under Reduce Motion, and no entrance
 *    while a screen reader runs. The card is mounted, and found, at once.
 *
 * The screen, the store, the real play table and the real GLStage are the app's. Crab Crossing's board is replaced by
 * test boards: one drawn on the real GLStage (its context and display frames are the test's), one that asks through
 * the prop, and one that draws no 3D picture at all.
 */
import React, { createContext } from 'react';
import TestRenderer, { act, type ReactTestInstance } from 'react-test-renderer';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ArcadeBoardProps } from '../src/arcade/plays';
import type { ArcadeResult } from '../src/arcade/types';

const rt = vi.hoisted(() => ({
  os: 'ios' as 'ios' | 'web',
  /** What the test board draws: on the real GLStage, a first frame asked for through the prop, or no 3D picture. */
  kind: '2d' as 'gl' | 'prop' | 'prop-kept' | '2d' | 'lazy' | 'lazy-bare',
  /** For 'lazy' and 'lazy-bare': the board's 3D part, loaded with React.lazy behind a Suspense whose fallback holds the
   * first frame (FirstFrameWait) or does not, as Fruit Splash's and Tall Order's do today. */
  Lazy: null as unknown,
  /** Each GL view's context handler, in mount order. */
  creates: [] as ((gl: unknown) => void)[],
  /** Display frames waiting (requestAnimationFrame). */
  raf: [] as ((t: number) => void)[],
  /** Frames the board's stage drew. */
  drawn: 0,
  /** What the prop board's ask returned. */
  done: null as null | (() => void),
  /** Each render of the board: whether it was active. */
  active: [] as boolean[],
  /** Keys the board heard on the window. */
  keys: 0,
  /** The result entrance's timings, and the Reduce Motion and screen reader answers. */
  timings: [] as { toValue: number; duration: number }[],
  /** How drawn the result was when each entrance started (hub/card-entrance). */
  froms: [] as number[],
  /** The result entrance's opacity as each render draws it, before any effect runs: [0] is its first committed frame. */
  drawnOpacity: [] as number[],
  /** How many times an entrance made its rise from its fade (the rise is made once for each entrance). */
  interpolations: 0,
  /** While set, the store turns a round's finish away, as a full or failing device would; and every finish it took. */
  refuseFinish: false,
  finishes: 0,
  reduced: false,
  reader: false,
  /** Where the screen sent the screen reader. */
  sent: [] as unknown[],
  /** Whether the app is in the foreground, the lines spoken, the result entrances stopped, and the lesson's `active`. */
  foreground: true,
  said: 0,
  /** Narration on (the app's Sound), and the lines the arcade audio's voice really played (only while its gate is open). */
  narration: true,
  spoken: [] as string[],
  stopped: 0,
  lesson: [] as boolean[],
  /** The tones heard (through the arcade audio's gate), the keys that reached the lesson, and the tones the lesson and board were handed. */
  tones: [] as string[],
  lessonKeys: 0,
  /** The lesson's `held` on each draw: its value, or 'absent' when the screen left the key out. */
  lessonHeld: [] as (boolean | 'absent')[],
  /** Key releases that reached the round's board. */
  keyups: 0,
  lessonTone: null as null | ((key: string) => void),
  boardTone: null as null | ((key: string) => void),
  /** On the web: the page elements of the screen's views, by test ID, and the browser's modal they sit in. */
  dom: false,
  nodes: {} as Record<string, FakeNode>,
  /** Whether a break is due when a result opens (the break reminder shows), and where the screen scrolled its scroll view. */
  breakDue: false,
  scrolledTo: [] as { y: number }[],
  /** The arcade audio's voice gate (`active`) on each draw. */
  voice: [] as boolean[],
  /** A second learner in the save, the store (handed over by the screen's save banner, to switch learners as the app's
   * learner chooser does), and whether the device refuses to save. */
  twoLearners: false,
  store: null as null | { selectLearner(id: string): void },
  failWrites: false,
  /** While set, each save waits; `refuseWrite` then fails the one waiting. */
  holdWrites: false,
  refuseWrite: null as null | (() => void),
}));
type FakeNode = { attrs: Map<string, string>; setAttribute(name: string, value: string): void; removeAttribute(name: string): void; focus(): void; scrollTo(to?: { y: number }): void; offsetTop?: number; offsetParent?: { clientTop: number }; getBoundingClientRect?: () => { top: number; bottom: number }; contains?: (node: unknown) => boolean };
const fakeNode = (): FakeNode => {
  const attrs = new Map<string, string>();
  return { attrs, setAttribute: (name, value) => { attrs.set(name, value); }, removeAttribute: name => { attrs.delete(name); }, focus() {}, scrollTo(to?: { y: number }) { if (to) rt.scrolledTo.push(to); } };
};
const dialog = fakeNode();
const viewport = vi.hoisted(() => ({ width: 390, height: 844, fontScale: 1 }));
const db = vi.hoisted(() => ({ raw: null as string | null }));

vi.mock('react-native', async () => {
  const { createElement } = await import('react');
  class Value {
    value: number;
    constructor(value: number) { this.value = value; }
    setValue(value: number) { this.value = value; }
    interpolate(config: { inputRange: number[]; outputRange: number[] }) { rt.interpolations++; return { interpolated: config }; }
  }
  // The result's entrance reports its opacity as it renders: what the frame committed from that render draws.
  const AnimatedView = (props: { testID?: string; style?: unknown }) => {
    if (props.testID === 'arcade-result-entrance') {
      const opacity = [props.style].flat(9).find(s => s && typeof s === 'object' && 'opacity' in s) as { opacity: Value } | undefined;
      if (opacity) rt.drawnOpacity.push(opacity.opacity.value);
    }
    return createElement('AnimatedView', props);
  };
  return {
    View: 'View', TextInput: 'TextInput', ScrollView: 'ScrollView',
    Animated: {
      View: AnimatedView, Value,
      // Lands at once; the test reads what it was asked for.
      timing: (value: Value, config: { toValue: number; duration: number }) => ({ start: () => { rt.froms.push(value.value); rt.timings.push({ toValue: config.toValue, duration: config.duration }); value.setValue(config.toValue); }, stop: () => { rt.stopped++; } }),
    },
    Platform: { get OS() { return rt.os; }, select: (o: Record<string, unknown>) => o[rt.os] ?? o.default },
    PixelRatio: { getPixelSizeForLayoutSize: (n: number) => n * 2 },
    useWindowDimensions: () => viewport,
    AppState: { addEventListener: () => ({ remove() {} }) },
    Dimensions: { get: () => ({ width: 390, height: 844 }) },
  };
});
vi.mock('expo-gl', () => ({ GLView: (p: { onContextCreate: (gl: unknown) => void }) => { rt.creates.push(p.onContextCreate); return null; } }));
vi.mock('three', () => ({ WebGLRenderer: class { setPixelRatio() {} setSize() {} dispose() {} } }));
vi.mock('../src/components/motion', () => ({ easeOut: 0, nativeDriver: false, useReducedMotion: () => rt.reduced }));
vi.mock('../src/components/screenReader', () => ({ useScreenReader: () => rt.reader, announce() {} }));
vi.mock('../src/components/readerFocus', () => ({ sendReaderTo: (node: unknown) => { rt.sent.push(node); } }));
vi.mock('../src/state/storage', () => ({ storage: { get: async () => db.raw, set: async (raw: string) => {
  if (rt.holdWrites) await new Promise<void>((_, refuse) => { rt.refuseWrite = () => refuse(new Error('The device refused the save.')); });
  if (rt.failWrites) throw new Error('The device refused the save.');
  db.raw = raw;
}, preserve: async () => {} } }));
vi.mock('../src/ui/fonts', () => ({ useNunitoLoaded: () => false }));
vi.mock('../src/arcade/saveAction', async importOriginal => {
  const real = await importOriginal<typeof import('../src/arcade/saveAction')>();
  return { ...real, applyArcadeAction: (...args: Parameters<typeof real.applyArcadeAction>) => {
    if (args[1].type !== 'finish') return real.applyArcadeAction(...args);
    if (rt.refuseFinish) return args[0];
    rt.finishes++;
    return real.applyArcadeAction(...args);
  } };
});
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }) }));
vi.mock('react-native-svg', () => ({ default: 'Svg', Rect: 'Rect' }));
vi.mock('expo-router', () => { const navigation = { setOptions() {} }; return { router: { replace() {} }, useNavigation: () => navigation }; });
vi.mock('../src/atmosphere/GlobalWeatherLayer', () => ({ GlobalWeatherLayer: () => null }));
vi.mock('../src/atmosphere/AtmosphereHeader', () => ({ AtmosphereHeader: () => null }));
vi.mock('../src/components/Audio', () => ({ AudioPreferences: createContext({}) }));
vi.mock('../src/components/ui', async () => {
  const { createElement } = await import('react');
  const Sheet = ({ visible, title, onClose, children, focusOnOpen }: { visible: boolean; title?: string; onClose: () => void; children: React.ReactNode; focusOnOpen?: () => unknown }) => visible ? createElement('sheet', { title, onClose, focusOnOpen }, children) : null;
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
vi.mock('../src/components/SaveStatus', async () => {
  const { useStore } = await import('../src/state/Store');
  return { SaveStatus: () => { const store = useStore(); rt.store = store; return null; } };
});
vi.mock('../src/components/Icon', () => ({ Icon: () => null }));
vi.mock('../src/components/GameIcon', () => ({ GameIcon: () => null }));
vi.mock('../src/arcade/Scene', () => ({ ArcadeScene: () => null }));
vi.mock('../src/arcade/Juice', () => ({ Hero: () => null, StarReveal: () => null }));
vi.mock('../src/arcade/TreasureArt', () => ({ ChestArt: () => null }));
vi.mock('../src/arcade/Art', () => ({ ArcadeIsland: () => null, StarDisplay: () => null }));
vi.mock('../src/arcade/Chest', () => ({ TreasureChest: () => null }));
vi.mock('../src/arcade/Collection', () => ({ OutfitCloset: () => null, StickerBook: () => null }));
// The arcade audio's gate (audio.ts): no tone while the screen is paused or in the background, or while a sheet is open.
// Its voice plays only while the screen's voice gate (`active`) is open and narration is on, and says whether it did.
vi.mock('../src/arcade/audio', () => ({ useArcadeAudio: (_game: unknown, _settings: unknown, _music: unknown, active: boolean, sheetOpen = false) => (rt.voice.push(active), { say(key: string) { rt.said++; if (!active || !rt.narration) return false; rt.spoken.push(key); return true; }, tone(key: string) { if (active && !sheetOpen) rt.tones.push(key); } }) }));
vi.mock('../src/arcade/breakClock', () => ({ markArcadePlaying() {}, arcadeBreakDue: () => rt.breakDue, acknowledgeArcadeBreak() {} }));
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
// Crab Crossing's real entry, with a test board, the built-in lesson and no Pause extras.
vi.mock('../src/arcade/plays', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/arcade/plays')>();
  const { createElement, Suspense, useEffect, useLayoutEffect } = await import('react');
  const { GLStage } = await import('../src/arcade/kit3d/GLStage');
  const { FirstFrameWait } = await import('../src/arcade/kit3d/firstFrame');
  function TestBoard(props: ArcadeBoardProps) {
    rt.boardTone = props.onTone;
    rt.active.push(props.active);
    const ask = props.firstFrame;
    useLayoutEffect(() => {
      // 'prop-kept': a board that asks and never answers, not even as it goes (it ends before its first picture).
      if ((rt.kind !== 'prop' && rt.kind !== 'prop-kept') || !ask) return;
      const done = ask();
      rt.done = done;
      return rt.kind === 'prop' ? done : undefined;
    }, [ask]);
    // Every 3D board takes its keys on the window.
    useEffect(() => {
      if (rt.os !== 'web') return;
      const key = () => { rt.keys++; }, release = () => { rt.keyups++; };
      window.addEventListener('keydown', key);
      window.addEventListener('keyup', release);
      return () => { window.removeEventListener('keydown', key); window.removeEventListener('keyup', release); };
    }, []);
    return createElement('test-board', { active: props.active },
      rt.kind === 'gl' ? createElement(GLStage, { testID: 'test-gl', active: props.active, onFrame: () => { rt.drawn++; } }) : null,
      rt.kind === 'lazy' || rt.kind === 'lazy-bare'
        ? createElement(Suspense, { fallback: rt.kind === 'lazy' ? createElement(FirstFrameWait) : null }, createElement(rt.Lazy as React.ComponentType)) : null,
      createElement('PressableScale', { testID: 'board-control', accessibilityLabel: 'Board control', onPress: () => {} }));
  }
  // The Show me lesson: draws nothing, says whether it plays, and takes its keys on the window as the 3D lessons do.
  function TestLesson(props: { active: boolean; onTone: (key: string) => void; held?: boolean }) {
    const { active, onTone } = props;
    rt.lesson.push(active); rt.lessonTone = onTone; rt.lessonHeld.push(typeof props.held === 'boolean' ? props.held : 'absent');
    useEffect(() => {
      if (rt.os !== 'web' || !active) return;
      const key = () => { rt.lessonKeys++; };
      window.addEventListener('keydown', key);
      return () => window.removeEventListener('keydown', key);
    }, [active]);
    return null;
  }
  const crossing = actual.arcadePlays['crab-crossing'];
  return { ...actual, arcadePlays: { ...actual.arcadePlays, 'crab-crossing': { ...crossing, Board: TestBoard, Teach: TestLesson, ownLesson: undefined, PauseExtra: undefined, Scene: undefined, onMap: undefined } } };
});

const { ARCADE_FIRST_FRAME_LIMIT, ArcadeGameScreen, RESULT_ENTRANCE_FROM, RESULT_ENTRANCE_MS, RESULT_FADE_MS, RESULT_RISE, RESULT_PIN_MARGIN: ARCADE_RESULT_PIN_MARGIN, RESULT_PIN_ABOVE: ARCADE_RESULT_PIN_ABOVE, RESULT_PIN_MAX_SHARE: ARCADE_RESULT_PIN_MAX_SHARE, resultLift, uncoverBy } = await import('../src/arcade/ArcadeScreen');
const { arcadeGames } = await import('../src/arcade/registry');
const { GLStage } = await import('../src/arcade/kit3d/GLStage');
const { StoreProvider } = await import('../src/state/Store');
const { emptySave } = await import('../src/state/validation');
const { addLearner, selectLearner } = await import('../src/learn/learners');
const { emptyArcade, emptyArcadeLearner, emptyGameProgress } = await import('../src/arcade/progress');
const { Hero } = await import('../src/arcade/Juice');
const { PlayTeaching } = await import('../src/arcade/PlayTeaching');
const { CoverGesture } = await import('../src/arcade/kit3d/coverGesture');
const { arcadePlays: arcadePlaysNow } = await import('../src/arcade/plays');

const crab = arcadeGames.find(g => g.id === 'crab-crossing')!;
const textOf = (n: ReactTestInstance): string => n.children.map(c => typeof c === 'string' ? c : textOf(c)).join('');
const flat = (style: unknown): Record<string, unknown> => Array.isArray(style) ? Object.assign({}, ...style.flat(9).filter(Boolean)) : (style ?? {}) as Record<string, unknown>;
let root: TestRenderer.ReactTestRenderer | undefined, cardText = '';
const all = (testID: string) => root!.root.findAll(n => typeof n.type === 'string' && n.props.testID === testID);
const cover = () => all('arcade-round-cover');
const sheets = () => root!.root.findAll(n => String(n.type) === 'sheet');
const boards = () => root!.root.findAll(n => String(n.type) === 'test-board');
const underSheets = () => all('arcade-under-sheets')[0];
const buttonText = (text: string) => root!.root.findAll(n => String(n.type) === 'Button' && textOf(n) === text)[0] as ReactTestInstance | undefined;
const pressButton = (label: string) => root!.root.findAllByType('button').find(n => n.children.includes(label))!.props.onClick();
/** One display frame, for every stage waiting on one. */
const frame = () => act(async () => { for (const run of rt.raf.splice(0)) run(performance.now()); });
const screen = () => <StoreProvider><ArcadeGameScreen game={crab}/></StoreProvider>;
/** Another learner takes over the device mid-round. */
const switchLearner = () => act(async () => { rt.store!.selectLearner('other'); });
/** The app goes to the background (or comes back): the screen draws again with the new answer. */
const toForeground = (on: boolean) => act(async () => { rt.foreground = on; root!.update(screen()); });
/** Whether no screen reader reaches a view: it, or a view holding it, is hidden. */
const hiddenFromReader = (node: ReactTestInstance | null): boolean => !!node && (node.props.accessibilityElementsHidden === true || hiddenFromReader(node.parent));
const context = { drawingBufferWidth: 780, drawingBufferHeight: 1280, contextId: 1, endFrameEXP() {} };

function saveWith(coached: boolean) {
  const one = addLearner(undefined, 'Tester', 'tester'), learning = selectLearner(rt.twoLearners ? addLearner(one, 'Other', 'other') : one, 'tester');
  const arcade = { ...emptyArcade(), people: { tester: { ...emptyArcadeLearner(), games: { 'crab-crossing': { ...emptyGameProgress(), coached } } } } };
  return JSON.stringify({ ...emptySave(), learning, arcade });
}
async function openCard(coached: boolean) {
  db.raw = saveWith(coached);
  // On the web the screen's views are page elements, and an open Show me sheet is the page's one modal.
  const createNodeMock = (element: React.ReactElement) => { const node = fakeNode(), { testID } = element.props as { testID?: string }; if (testID) rt.nodes[testID] = node; if (String(element.type) === 'ScrollView') rt.nodes.ScrollView = node; return node; };
  if (rt.dom) vi.stubGlobal('document', { querySelectorAll: (selector: string) => selector === '[role="dialog"]' && root?.root.findAll(n => n.props.title === 'Show me' && n.props.visible === true).length ? [dialog] : [] });
  await act(async () => { root = TestRenderer.create(screen(), rt.dom ? { createNodeMock } : undefined); });
  await act(async () => { pressButton('Choose w1-1'); });
  expect(all('arcade-start-card')).toHaveLength(1);
  cardText = textOf(all('arcade-start-card')[0]);
}
/** "Let’s play" on the start card. */
async function playFromCard() {
  await openCard(true);
  await act(async () => { buttonText('Let’s play')!.props.onPress(); });
}
/** "Show me & play", then "I'm ready · let's play" in the Show me sheet. */
async function playFromSheet() {
  await openCard(false);
  await act(async () => { buttonText('Show me & play')!.props.onPress(); });
  expect(sheets().map(s => s.props.title)).toEqual(['Show me']);
  rt.sent.length = 0;
  await act(async () => { pressButton('Teach play'); });
}

/**
 * The window as a browser runs it for a key pressed on the page (the event's target is the page, below the window):
 * the window's capturing listeners first, then its bubbling ones, unless one stops the event.
 */
function pageWindow() {
  const listeners: { type: string; run: (event: Event) => void; capture: boolean }[] = [];
  return {
    addEventListener: (type: string, run: (event: Event) => void, capture?: boolean) => { listeners.push({ type, run, capture: !!capture }); },
    removeEventListener: (type: string, run: (event: Event) => void, capture?: boolean) => {
      const at = listeners.findIndex(l => l.type === type && l.run === run && l.capture === !!capture);
      if (at >= 0) listeners.splice(at, 1);
    },
    /** Returns whether the browser's own action (Tab moving the focus) was kept from happening. */
    press(type: string, key = 'ArrowLeft') {
      let stopped = false, prevented = false;
      const event = { type, key, preventDefault: () => { prevented = true; }, stopPropagation: () => { stopped = true; }, stopImmediatePropagation: () => { stopped = true; } } as unknown as Event;
      for (const capture of [true, false]) for (const l of listeners.filter(l => l.type === type && l.capture === capture)) { if (stopped) return prevented; l.run(event); }
      return prevented;
    },
  };
}

beforeEach(() => {
  // The 400 ms limit, and every other timeout, runs only when a test moves the clock: a busy machine's late real timer
  // must never end a hold a test is still looking at.
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); vi.stubGlobal('__DEV__', false);
  vi.stubGlobal('requestAnimationFrame', (run: (t: number) => void) => rt.raf.push(run));
  vi.stubGlobal('cancelAnimationFrame', () => {});
  Object.assign(rt, { os: 'ios', kind: '2d', Lazy: null, creates: [], raf: [], drawn: 0, done: null, active: [], keys: 0, timings: [], froms: [], drawnOpacity: [], interpolations: 0, refuseFinish: false, finishes: 0, reduced: false, reader: false, sent: [], foreground: true, said: 0, narration: true, spoken: [], stopped: 0, lesson: [], lessonHeld: [], tones: [], lessonKeys: 0, keyups: 0, lessonTone: null, boardTone: null, dom: false, nodes: {}, breakDue: false, scrolledTo: [], voice: [], twoLearners: false, store: null, failWrites: false, holdWrites: false, refuseWrite: null });
  dialog.attrs.clear();
});
afterEach(async () => {
  if (root) await act(async () => { root!.unmount(); });
  root = undefined;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('a round drawn on the shared GLStage keeps the start card up until its first frame', () => {
  it('from the start card: the card stays drawn over the round, which has started under it, until a display frame after its first frame', async () => {
    rt.kind = 'gl';
    await playFromCard();
    // The round started as it always has: its board is mounted and active from this commit, and the start card is gone.
    expect(boards()).toHaveLength(1);
    expect(rt.active.at(-1)).toBe(true);
    expect(all('arcade-start-card')).toHaveLength(0);
    expect(all('arcade-start-dock')).toHaveLength(0);
    // Over it, a still copy of what the child last saw: the header with Settings, the level's card and Let's play.
    expect(cover()).toHaveLength(1);
    const copy = cover()[0];
    expect(textOf(copy)).toContain('Settings');
    expect(textOf(copy)).toContain('Let’s play');
    expect(textOf(copy)).toContain(crab.name);
    // The level's card word for word, its level pill included.
    expect(cardText).toContain('Level\u00a01');
    expect(textOf(copy)).toContain(cardText);
    // Only drawn: hidden from screen readers, its controls untouchable, and over everything, header included, so no
    // touch reaches the round below it.
    expect(copy.props.accessibilityElementsHidden).toBe(true);
    expect(copy.props.importantForAccessibility).toBe('no-hide-descendants');
    expect(copy.props.pointerEvents).toBeUndefined();
    expect(copy.findAll(n => typeof n.type === 'string' && n.props.pointerEvents === 'none').length).toBeGreaterThan(0);
    expect(flat(copy.props.style)).toMatchObject({ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, zIndex: 30 });
    // The round under it is hidden from screen readers until it shows.
    expect(underSheets().props.accessibilityElementsHidden).toBe(true);
    // The copy is never measured: none of its pieces reports a layout or its lines (hub/card-entrance), so the card the
    // start area draws next is measured from its own pieces.
    expect(copy.findAll(n => typeof n.type === 'string' && (!!n.props.onLayout || !!n.props.onTextLayout))).toEqual([]);
    // …and none of its parts is handed the measures: Helper's row (ui is mocked here, so ToggleRow is a stand-in element
    // whose props are its own), a dare and the family setup (components).
    expect(copy.findAll(n => n.props.measure !== undefined).map(n => String(typeof n.type === 'string' ? n.type : (n.type as { name?: string }).name))).toEqual([]);
    // The GL context comes, and the stage draws its first frame: the cover stays for that frame to reach the screen.
    await act(async () => { rt.creates.at(-1)!(context); });
    await frame();
    expect(rt.drawn).toBe(1);
    expect(cover()).toHaveLength(1);
    // The next display frame: the round shows.
    await frame();
    expect(cover()).toHaveLength(0);
    expect(boards()).toHaveLength(1);
    expect(underSheets().props.accessibilityElementsHidden).toBe(false);
  });

  it('from the Show me sheet: the sheet stays up, over the start card, until the first frame, and only then sends the screen reader on', async () => {
    rt.kind = 'gl';
    await playFromSheet();
    expect(boards()).toHaveLength(1);
    expect(rt.active.at(-1)).toBe(true);
    // The sheet never closed: it is the same sheet, over the card's copy, and the round below is hidden from the reader.
    expect(sheets().map(s => s.props.title)).toEqual(['Show me']);
    expect(cover()).toHaveLength(1);
    expect(underSheets().props.accessibilityElementsHidden).toBe(true);
    expect(rt.sent).toHaveLength(0);
    await act(async () => { rt.creates.at(-1)!(context); });
    await frame();
    expect(sheets()).toHaveLength(1);
    await frame();
    // Shown: the sheet closes, as it did at the start before, and the reader goes where it always went then.
    expect(sheets()).toHaveLength(0);
    expect(cover()).toHaveLength(0);
    expect(underSheets().props.accessibilityElementsHidden).toBe(false);
    expect(rt.sent).toHaveLength(1);
  });

  it('a board whose 3D part loads lazily, with FirstFrameWait as its fallback: the card stays through the load and the first frame', async () => {
    let load = () => {};
    const loaded = new Promise<void>(done => { load = done; });
    rt.kind = 'lazy';
    rt.Lazy = React.lazy(() => loaded.then(() => ({ default: () => <GLStage testID="test-gl" active onFrame={() => { rt.drawn++; }}/> })));
    await playFromCard();
    // The round's first commit is the fallback's: no stage yet, and the card is held.
    expect(boards()).toHaveLength(1);
    expect(rt.creates).toHaveLength(0);
    expect(cover()).toHaveLength(1);
    // The code arrives: the fallback goes and the stage asks in that same commit, so the card stays.
    await act(async () => { load(); await loaded; });
    expect(rt.creates).toHaveLength(1);
    expect(cover()).toHaveLength(1);
    await act(async () => { rt.creates.at(-1)!(context); });
    await frame();
    expect(rt.drawn).toBe(1);
    expect(cover()).toHaveLength(1);
    await frame();
    expect(cover()).toHaveLength(0);
  });

  it('a lazily loaded 3D part behind a fallback that asks nothing (Fruit Splash and Tall Order today) shows at once', async () => {
    let load = () => {};
    const loaded = new Promise<void>(done => { load = done; });
    rt.kind = 'lazy-bare';
    rt.Lazy = React.lazy(() => loaded.then(() => ({ default: () => <GLStage testID="test-gl" active onFrame={() => { rt.drawn++; }}/> })));
    await playFromCard();
    expect(cover()).toHaveLength(0);
    // Its stage asks a commit too late, and asks for nothing: the round is not covered again.
    await act(async () => { load(); await loaded; });
    expect(rt.creates).toHaveLength(1);
    expect(cover()).toHaveLength(0);
  });

  it(`a stage whose context never comes: the round shows at the limit (${ARCADE_FIRST_FRAME_LIMIT} ms), never a frozen screen`, async () => {
    rt.kind = 'gl';
    await openCard(true);
    await act(async () => { buttonText('Let’s play')!.props.onPress(); });
    expect(cover()).toHaveLength(1);
    await act(async () => { vi.advanceTimersByTime(ARCADE_FIRST_FRAME_LIMIT - 1); });
    expect(cover()).toHaveLength(1);
    await act(async () => { vi.advanceTimersByTime(1); });
    expect(cover()).toHaveLength(0);
    expect(boards()).toHaveLength(1);
  });

  it('a sheet held by a stage that never draws closes at the limit too', async () => {
    rt.kind = 'gl';
    await openCard(false);
    await act(async () => { buttonText('Show me & play')!.props.onPress(); });
    await act(async () => { pressButton('Teach play'); });
    expect(sheets()).toHaveLength(1);
    await act(async () => { vi.advanceTimersByTime(ARCADE_FIRST_FRAME_LIMIT); });
    expect(sheets()).toHaveLength(0);
    expect(cover()).toHaveLength(0);
  });
});

describe('a board that asks through the prop', () => {
  it('keeps the card up until it says its picture is drawn; an ask after the round has shown does nothing', async () => {
    rt.kind = 'prop';
    await playFromCard();
    expect(rt.done).not.toBeNull();
    expect(cover()).toHaveLength(1);
    await frame();
    expect(cover()).toHaveLength(1);
    await act(async () => { rt.done!(); });
    expect(cover()).toHaveLength(0);
    // A board's later ask (a stage remounted mid-round) never brings the cover back.
    const board = boards()[0];
    const late = root!.root.findAll(n => typeof n.props.firstFrame === 'function')[0].props.firstFrame as () => () => void;
    let release: () => void = () => {};
    await act(async () => { release = late(); });
    expect(cover()).toHaveLength(0);
    await act(async () => { release(); });
    expect(cover()).toHaveLength(0);
    expect(boards()[0]).toBe(board);
  });

  // A full collection, from Node's own V8 (the test runner's process starts without `--expose-gc`).
  const collect = () => { setFlagsFromString('--expose-gc'); (runInNewContext('gc') as () => void)(); };
  /** The cover's frozen copy, held weakly: the test keeps nothing of it. */
  const coverCopy = () => new WeakRef(cover()[0].props.children as object);
  const settle = async () => { for (let i = 0; i < 3; i++) await act(async () => { root!.update(screen()); }); };

  it('lets go of the card\'s frozen copy once the round shows (review 1 on #691)', async () => {
    rt.kind = 'prop';
    await playFromCard();
    const copy = coverCopy();
    await act(async () => { rt.done!(); });
    expect(cover()).toHaveLength(0);
    await settle();
    collect();
    expect(copy.deref()).toBeUndefined();
  });

  it('a late first frame from the old round\'s board, after a change of learner, never closes the new learner\'s Show me (review 3 on #691)', async () => {
    rt.kind = 'prop-kept'; rt.twoLearners = true;
    // Started from the Show me sheet, which is held over the round until its first frame: that frame never comes.
    await playFromSheet();
    expect(sheets().map(s => s.props.title)).toEqual(['Show me']);
    const late = rt.done!;
    await switchLearner();
    expect(boards()).toHaveLength(0);
    // The new learner opens Show me from their own card.
    await act(async () => { pressButton('Choose w1-1'); });
    await act(async () => { buttonText('Show me & play')!.props.onPress(); });
    expect(sheets().map(s => s.props.title)).toEqual(['Show me']);
    // The old board's frame arrives after all.
    await act(async () => { late(); });
    await act(async () => { await Promise.resolve(); });
    expect(sheets().map(s => s.props.title)).toEqual(['Show me']);
  });

  it('lets go of it when the learner changes before the round shows, with no reveal on the way (review 2 on #691)', async () => {
    rt.kind = 'prop-kept'; rt.twoLearners = true;
    await playFromCard();
    expect(cover()).toHaveLength(1);
    const copy = coverCopy();
    // The board never says it drew, and the 400 ms limit is not reached: the round goes with its cover still up.
    await switchLearner();
    expect(boards()).toHaveLength(0);
    expect(cover()).toHaveLength(0);
    await settle();
    collect();
    expect(copy.deref()).toBeUndefined();
  });
});

describe('a board that never asks (every 2D board) shows at once, as before', () => {
  it('from the start card', async () => {
    rt.kind = '2d';
    await playFromCard();
    expect(boards()).toHaveLength(1);
    expect(cover()).toHaveLength(0);
    expect(all('arcade-start-card')).toHaveLength(0);
  });
  it('from the Show me sheet', async () => {
    rt.kind = '2d';
    await playFromSheet();
    expect(boards()).toHaveLength(1);
    expect(sheets()).toHaveLength(0);
    expect(cover()).toHaveLength(0);
    expect(rt.sent).toHaveLength(1);
  });
});

describe('on the web, while the cover is up', () => {
  it('no key reaches the round (every board listens on the window), and every key does once it shows', async () => {
    rt.os = 'web';
    const page = pageWindow();
    vi.stubGlobal('window', page);
    rt.kind = 'prop';
    await playFromCard();
    expect(cover()).toHaveLength(1);
    page.press('keydown');
    // A key let go while the round is held (Escape, say, that the boards take on its release) is held too.
    expect(page.press('keyup', 'Escape')).toBe(true);
    expect([rt.keys, rt.keyups]).toEqual([0, 0]);
    await act(async () => { rt.done!(); });
    expect(cover()).toHaveLength(0);
    page.press('keydown');
    expect(page.press('keyup', 'Escape')).toBe(false);
    expect([rt.keys, rt.keyups]).toEqual([1, 1]);
  });

  it('Tab reaches nothing: the round (header and arena) is inert and hidden, and the key moves no focus, until it shows', async () => {
    rt.os = 'web'; rt.dom = true;
    const page = pageWindow();
    vi.stubGlobal('window', page);
    rt.kind = 'prop';
    await playFromCard();
    const round = rt.nodes['arcade-under-sheets'];
    expect(all('arcade-under-sheets')[0].findAll(n => n.props.testID === 'arcade-header').length).toBeGreaterThan(0);
    expect(all('arcade-under-sheets')[0].findAll(n => n.props.testID === 'board-control').length).toBeGreaterThan(0);
    expect([round.attrs.get('inert'), round.attrs.get('aria-hidden')]).toEqual(['', 'true']);
    expect(page.press('keydown', 'Tab')).toBe(true);
    expect(rt.keys).toBe(0);
    await act(async () => { rt.done!(); });
    expect([round.attrs.has('inert'), round.attrs.has('aria-hidden')]).toEqual([false, false]);
    expect(page.press('keydown', 'Tab')).toBe(false);
    expect(rt.keys).toBe(1);
  });

  it('the held Show me sheet\'s page (the browser\'s modal) is inert and hidden too, until the round shows', async () => {
    rt.os = 'web'; rt.dom = true;
    vi.stubGlobal('window', pageWindow());
    rt.kind = 'prop';
    await playFromSheet();
    expect(sheets().map(s => s.props.title)).toEqual(['Show me']);
    expect([dialog.attrs.get('inert'), dialog.attrs.get('aria-hidden')]).toEqual(['', 'true']);
    expect(rt.nodes['arcade-under-sheets'].attrs.get('inert')).toBe('');
    await act(async () => { rt.done!(); });
    expect(sheets()).toHaveLength(0);
    expect(dialog.attrs.size).toBe(0);
  });
});

describe('nothing reaches a round while it is held', () => {
  it('under the cover: a touch stays with the cover, and screen readers reach neither the round nor its header', async () => {
    rt.kind = 'gl';
    await playFromCard();
    const copy = cover()[0];
    // The gesture handler's do-nothing tap and pan sit on the cover itself (kit3d/coverGesture), not beside it.
    expect(copy.parent!.type).toBe(CoverGesture);
    // Every touch that comes down on the cover is the cover's, and it never lets one go to the round below.
    expect(copy.props.onStartShouldSetResponder()).toBe(true);
    expect(copy.props.onMoveShouldSetResponder()).toBe(true);
    expect(copy.props.onResponderTerminationRequest()).toBe(false);
    // An accessibility tap needs a control a screen reader can reach: the board's and the header's are hidden.
    const control = all('board-control')[0], pauseButton = root!.root.findAll(n => n.props.accessibilityLabel === 'Pause' && typeof n.type === 'string')[0];
    expect(hiddenFromReader(control)).toBe(true);
    expect(pauseButton ? hiddenFromReader(pauseButton) : true).toBe(true);
    expect(underSheets().props.importantForAccessibility).toBe('no-hide-descendants');
    // The card's picture in the copy stands still: only the real card's plays.
    const heroes = copy.findAll(n => n.type === Hero);
    expect(heroes.length).toBeGreaterThan(0);
    expect(heroes.every(n => n.props.active === false)).toBe(true);
    await act(async () => { rt.creates.at(-1)!(context); });
    await frame();
    await frame();
    expect(cover()).toHaveLength(0);
    expect(hiddenFromReader(all('board-control')[0])).toBe(false);
  });

  it('the held Show me sheet: its lesson keeps moving, and its Close, backdrop, "Hear how to play" and "I\'m ready" do nothing', async () => {
    rt.kind = 'gl';
    await openCard(false);
    await act(async () => { buttonText('Show me & play')!.props.onPress(); });
    // Before the round starts the sheet is the child's: the lesson plays, is not told it is held (the key is left out,
    // so the lesson's props are as they always were), and "Hear how to play" speaks.
    expect(rt.lesson.at(-1)).toBe(true);
    expect(rt.lessonHeld.length).toBeGreaterThan(0);
    expect(rt.lessonHeld.every(held => held === 'absent')).toBe(true);
    await act(async () => { pressButton('Teach hear'); });
    expect(rt.said).toBeGreaterThan(0);
    await act(async () => { pressButton('Teach play'); });
    const board = boards()[0], contexts = rt.creates.length, said = rt.said;
    expect(sheets().map(s => s.props.title)).toEqual(['Show me']);
    // Held: the lesson keeps moving (its picture never goes) and is told it is held, so a lesson with its own voices or
    // announcements keeps quiet; the sheet is still handed the lesson itself, and a cover over the whole sheet takes
    // every touch.
    expect(rt.lesson.at(-1)).toBe(true);
    expect(rt.lessonHeld.at(-1)).toBe(true);
    expect(sheets()[0].props.children.type).toBe(PlayTeaching);
    const hold = all('arcade-show-me-hold')[0];
    expect([hold.props.onStartShouldSetResponder(), hold.props.onResponderTerminationRequest(), hold.props.accessibilityElementsHidden]).toEqual([true, false, true]);
    // A drag too: the hold carries the cover's do-nothing gesture as well as its responder.
    expect(hold.parent!.type).toBe(CoverGesture);
    expect(flat(hold.props.style)).toMatchObject({ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, zIndex: 101 });
    // Close (its button, the backdrop, the swipe, Android's Back and a screen reader's escape all call it), Hear and
    // Ready: nothing happens, not even a second round.
    await act(async () => { sheets()[0].props.onClose(); });
    await act(async () => { pressButton('Teach hear'); });
    await act(async () => { pressButton('Teach play'); });
    expect(sheets().map(s => s.props.title)).toEqual(['Show me']);
    expect(rt.said).toBe(said);
    expect(boards()).toEqual([board]);
    expect(rt.creates).toHaveLength(contexts);
    expect(cover()).toHaveLength(1);
    // The round shows: the sheet closes, and the hold with it.
    await act(async () => { rt.creates.at(-1)!(context); });
    await frame();
    await frame();
    expect(sheets()).toHaveLength(0);
    expect(all('arcade-show-me-hold')).toHaveLength(0);
    // Show me opened again in the same round, from Pause, after the reveal: the lesson is the child's again, never held.
    await toForeground(false); await toForeground(true);
    expect(sheets().map(s => s.props.title)).toEqual(['Your game is paused']);
    const drawsBefore = rt.lessonHeld.length;
    await act(async () => { buttonText('How to play')!.props.onPress(); });
    expect(sheets().map(s => s.props.title)).toEqual(['Show me']);
    expect(rt.lessonHeld.length).toBeGreaterThan(drawsBefore);
    expect(rt.lessonHeld.slice(drawsBefore).every(held => held === 'absent')).toBe(true);
    expect(all('arcade-show-me-hold')).toHaveLength(0);
  });

  it('the held lesson is heard by no one: its tones, and the board\'s, wait until the round shows', async () => {
    rt.kind = 'gl';
    await playFromSheet();
    expect(sheets().map(s => s.props.title)).toEqual(['Show me']);
    expect(rt.lesson.at(-1)).toBe(true);
    // The lesson still moves, and a moving lesson sounds: while it is held, no tone of its own nor of the board plays.
    await act(async () => { rt.lessonTone!('lesson-tone'); rt.boardTone!('board-tone'); });
    expect(rt.tones).toEqual([]);
    // The round shows and the sheet closes: the board's tones play again.
    await act(async () => { rt.creates.at(-1)!(context); });
    await frame();
    await frame();
    expect(sheets()).toHaveLength(0);
    await act(async () => { rt.boardTone!('board-tone'); });
    expect(rt.tones).toEqual(['board-tone']);
  });

  it('nothing a child does over the held lesson reaches it: touches stay with the cover over the sheet, and on the web keys too', async () => {
    rt.os = 'web'; rt.dom = true;
    const page = pageWindow();
    vi.stubGlobal('window', page);
    rt.kind = 'prop';
    await openCard(false);
    await act(async () => { buttonText('Show me & play')!.props.onPress(); });
    // Before the round starts the lesson is the child's: a key reaches it.
    page.press('keydown');
    expect(rt.lessonKeys).toBe(1);
    await act(async () => { pressButton('Teach play'); });
    // Held: the lesson still moves, but a touch anywhere on the sheet is the cover's, and it never lets one go.
    expect(rt.lesson.at(-1)).toBe(true);
    const hold = all('arcade-show-me-hold')[0];
    expect([hold.props.onStartShouldSetResponder(), hold.props.onMoveShouldSetResponder(), hold.props.onResponderTerminationRequest()]).toEqual([true, true, false]);
    expect(flat(hold.props.style)).toMatchObject({ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, zIndex: 101 });
    // On the web its modal takes no pointer, and a key reaches neither the lesson nor the round.
    expect([dialog.attrs.get('inert'), dialog.attrs.get('aria-hidden')]).toEqual(['', 'true']);
    expect(page.press('keydown')).toBe(true);
    expect([rt.lessonKeys, rt.keys]).toEqual([1, 0]);
    await act(async () => { rt.done!(); });
    expect(sheets()).toHaveLength(0);
    page.press('keydown');
    expect(rt.keys).toBe(1);
  });

  it('going to the background under the held Show me sheet: only that sheet is up, and Pause opens once the round shows', async () => {
    rt.kind = 'gl';
    await playFromSheet();
    expect(cover()).toHaveLength(1);
    await toForeground(false);
    expect(sheets().map(s => s.props.title)).toEqual(['Show me']);
    // The card's cover stays under the held sheet, whose backdrop is see-through: the round is not drawn yet.
    expect(cover()).toHaveLength(1);
    // The board is paused (inactive) and its stage still draws its first, still picture.
    expect(rt.active.at(-1)).toBe(false);
    await act(async () => { rt.creates.at(-1)!(context); });
    await frame();
    await frame();
    expect(sheets().map(s => s.props.title)).toEqual(['Your game is paused']);
    expect(cover()).toHaveLength(0);
  });

  it('going to the background under the cover: the cover goes for good, with its limit, and only Pause is up', async () => {
    rt.kind = 'gl';
    await openCard(true);
    await act(async () => { buttonText('Let’s play')!.props.onPress(); });
    expect(cover()).toHaveLength(1);
    const waiting = vi.getTimerCount();
    await toForeground(false);
    expect(cover()).toHaveLength(0);
    expect(sheets().map(s => s.props.title)).toEqual(['Your game is paused']);
    // The cover's 400 ms limit went with it.
    expect(vi.getTimerCount()).toBe(waiting - 1);
    // Back, and Pause closed: the round is there, never the card's cover again.
    await toForeground(true);
    await act(async () => { root!.root.findAll(n => String(n.type) === 'Button' && textOf(n).includes('Resume play'))[0].props.onPress(); });
    expect(sheets()).toHaveLength(0);
    expect(cover()).toHaveLength(0);
  });

  it('a round that ends while the Show me sheet is held shows its result card alone: the sheet and the cover go first', async () => {
    // A board that ends before its first picture, and never says it drew: nothing else would end the hold before the limit.
    rt.kind = 'prop-kept';
    await playFromSheet();
    expect(sheets().map(s => s.props.title)).toEqual(['Show me']);
    expect(cover()).toHaveLength(1);
    await act(async () => { root!.root.findAll(n => typeof n.props.onResult === 'function')[0].props.onResult({ cleared: true, stars: 3, score: 420, detail: 'Cleared' }); });
    expect(all('arcade-result-card')).toHaveLength(1);
    expect(sheets()).toHaveLength(0);
    expect(cover()).toHaveLength(0);
  });

  it('the cover is the card as the child left it: its picture still, and Start in the words that were pressed', async () => {
    rt.kind = 'gl';
    await openCard(false);
    expect(root!.root.findAll(n => n.type === Hero).map(n => n.props.active)).toContain(true);
    await act(async () => { buttonText('Show me & play')!.props.onPress(); });
    await act(async () => { pressButton('Teach play'); });
    // Show me has marked the game shown (the real Start would now say "Let's play"), but the copy keeps its words.
    const copy = cover()[0];
    expect(textOf(copy)).toContain('Show me & play');
    expect(textOf(copy)).not.toContain('Let’s play');
    const heroes = copy.findAll(n => n.type === Hero);
    expect(heroes.length).toBeGreaterThan(0);
    expect(heroes.every(n => n.props.active === false)).toBe(true);
  });

  it('a round shown before the limit lets go of the limit\'s timer', async () => {
    rt.kind = 'gl';
    await openCard(true);
    await act(async () => { buttonText('Let’s play')!.props.onPress(); });
    const waiting = vi.getTimerCount();
    expect(waiting).toBeGreaterThan(0);
    await act(async () => { rt.creates.at(-1)!(context); });
    await frame();
    await frame();
    expect(cover()).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(waiting - 1);
  });
});

describe('the result card\'s entrance', () => {
  async function finish() {
    rt.kind = '2d';
    await playFromCard();
    rt.timings.length = 0; rt.froms.length = 0;
    await act(async () => { root!.root.findAll(n => typeof n.props.onResult === 'function')[0].props.onResult({ cleared: true, stars: 3, score: 420, detail: 'Cleared' }); });
  }
  const entrance = () => root!.root.findAll(n => String(n.type) === 'AnimatedView' && n.props.testID === 'arcade-result-entrance');

  it(`mounts with the card in it at once, fading in with an ${RESULT_RISE} pt rise over ${RESULT_ENTRANCE_MS} ms`, async () => {
    await finish();
    expect(all('arcade-result-card')).toHaveLength(1);
    expect(entrance()).toHaveLength(1);
    expect(entrance()[0].findAll(n => n.props.testID === 'arcade-result-card').length).toBeGreaterThan(0);
    const style = flat(entrance()[0].props.style);
    expect(style.opacity).toBeDefined();
    expect(style.transform).toEqual([{ translateY: { interpolated: { inputRange: [RESULT_ENTRANCE_FROM, 1], outputRange: [RESULT_RISE, 0] } } }]);
    expect(rt.timings).toEqual([{ toValue: 1, duration: RESULT_ENTRANCE_MS }]);
  });

  // hub/card-entrance: the round's scene goes in the frame the result comes. A fade from nothing drew that frame as the
  // bare page and its header, a blank flash between the game and the card; the card is now there on that frame.
  for (const [motion, reduced, ms] of [['normal motion', false, RESULT_ENTRANCE_MS], ['Reduce Motion', true, RESULT_FADE_MS]] as const) {
    for (const [how, result] of [
      ['a cleared round', { cleared: true, stars: 3, score: 420, detail: 'Cleared' }],
      ['a round that runs out', { cleared: false, stars: 0, score: 40, detail: 'Out of time' }],
      ['a round ended with Finish', { cleared: false, stars: 0, score: 76, detail: 'Finished', outcome: 'stopped' }],
    ] as const) {
      it(`${how}, ${motion}: the frame the scene goes in already shows the card, half drawn, which settles over ${ms} ms`, async () => {
        rt.reduced = reduced;
        rt.kind = '2d';
        await playFromCard();
        rt.timings.length = 0; rt.froms.length = 0;
        await act(async () => { root!.root.findAll(n => typeof n.props.onResult === 'function')[0].props.onResult(result); });
        // The board is gone and the card is in the entrance in the same frame…
        expect(root!.root.findAll(n => typeof n.props.onResult === 'function')).toHaveLength(0);
        expect(entrance()[0].findAll(n => n.props.testID === 'arcade-result-card').length).toBeGreaterThan(0);
        // …and that frame draws it half drawn, never from nothing over the empty page.
        expect(RESULT_ENTRANCE_FROM).toBeGreaterThanOrEqual(0.5);
        expect(rt.froms).toEqual([RESULT_ENTRANCE_FROM]);
        expect(rt.timings).toEqual([{ toValue: 1, duration: ms }]);
        const style = flat(entrance()[0].props.style);
        expect(style.transform).toEqual(reduced ? undefined : [{ translateY: { interpolated: { inputRange: [RESULT_ENTRANCE_FROM, 1], outputRange: [RESULT_RISE, 0] } } }]);
      });
    }
  }

  it(`under Reduce Motion: a plain ${RESULT_FADE_MS} ms fade, with no movement`, async () => {
    rt.reduced = true;
    await finish();
    expect(all('arcade-result-card')).toHaveLength(1);
    const style = flat(entrance()[0].props.style);
    expect(style.transform).toBeUndefined();
    expect(rt.timings).toEqual([{ toValue: 1, duration: RESULT_FADE_MS }]);
  });

  it('a card that goes before its entrance ends takes the animation with it', async () => {
    await finish();
    expect(rt.stopped).toBe(0);
    await act(async () => { root!.unmount(); });
    root = undefined;
    expect(rt.stopped).toBe(1);
  });

  it('with a screen reader running: shown at once, as before, so nothing is read before it can be seen', async () => {
    rt.reader = true;
    await finish();
    expect(all('arcade-result-card')).toHaveLength(1);
    const style = flat(entrance()[0].props.style);
    expect(style.transform).toBeUndefined();
    expect((style.opacity as { value: number }).value).toBe(1);
    expect(rt.drawnOpacity[0]).toBe(1);
    expect(rt.timings).toHaveLength(0);
  });

  /** End the round on the board (after the round's own frames, where it has them) and keep what the entrance drew. */
  async function endRound(result: ArcadeResult = { cleared: true, stars: 3, score: 420, detail: 'Cleared' }) {
    rt.timings.length = 0; rt.froms.length = 0; rt.drawnOpacity.length = 0;
    await act(async () => { root!.root.findAll(n => typeof n.props.onResult === 'function')[0].props.onResult(result); });
  }
  // hub/card-entrance, review 1: what the first committed frame draws, read as it renders, before the entrance's effect
  // starts its timing.
  for (const [motion, reduced] of [['normal motion', false], ['Reduce Motion', true]] as const) {
    it(`${motion}: the entrance's first committed frame draws the card at ${RESULT_ENTRANCE_FROM}, before any effect runs`, async () => {
      rt.reduced = reduced;
      rt.kind = '2d';
      await playFromCard();
      await endRound();
      expect(rt.drawnOpacity[0]).toBe(RESULT_ENTRANCE_FROM);
      expect(rt.froms).toEqual([RESULT_ENTRANCE_FROM]);
    });
  }

  it('the round is saved once, and its card makes one entrance: the board reporting its result twice, and a redraw, add neither', async () => {
    rt.kind = '2d';
    await playFromCard();
    rt.finishes = 0; rt.tones.length = 0; rt.timings.length = 0; rt.froms.length = 0; rt.drawnOpacity.length = 0;
    // The board's own onResult, called twice before the screen draws again (a board that reports its end twice).
    const onResult = root!.root.findAll(n => typeof n.props.onResult === 'function')[0].props.onResult as (r: ArcadeResult) => void;
    const result: ArcadeResult = { cleared: true, stars: 3, score: 420, detail: 'Cleared' };
    await act(async () => { onResult(result); onResult(result); });
    expect(rt.finishes).toBe(1);
    expect(rt.tones.filter(t => t === 'clear'), 'the clear tone, once').toHaveLength(1);
    expect(rt.froms).toEqual([RESULT_ENTRANCE_FROM]);
    expect(root!.root.findAll(n => typeof n.props.onResult === 'function')).toHaveLength(0);
    await act(async () => { onResult(result); });
    expect(rt.finishes).toBe(1);
    await act(async () => { root!.update(screen()); });
    await act(async () => { root!.update(screen()); });
    expect(rt.finishes).toBe(1);
    expect(entrance()).toHaveLength(1);
    expect(rt.froms).toEqual([RESULT_ENTRANCE_FROM]);
    // The rise is made from the fade once, not on every draw.
    expect(rt.interpolations).toBe(1);
  });

  it('a round whose fixed result was saved as the app went to the background is not saved again when its result comes', async () => {
    rt.kind = '2d';
    await playFromCard();
    rt.finishes = 0;
    const board = () => root!.root.findAll(n => typeof n.props.onResult === 'function')[0];
    const result: ArcadeResult = { cleared: true, stars: 2, score: 300, detail: 'Cleared' };
    // The board fixes its result at its end, and the app goes to the background during the ending's beat: it is saved.
    await act(async () => { board().props.onEnd({ result, helped: false }); });
    await toForeground(false);
    expect(rt.finishes).toBe(1);
    await toForeground(true);
    // The board's result then comes: the card opens, and nothing is saved twice.
    await endRound(result);
    expect(rt.finishes).toBe(1);
    expect(entrance()).toHaveLength(1);
  });

  it('a save the device refuses keeps the round open; "Try saving again" saves it, and the card enters from half drawn then', async () => {
    rt.kind = '2d';
    await playFromCard();
    rt.refuseFinish = true; rt.finishes = 0;
    await endRound();
    expect(rt.finishes).toBe(0);
    expect(entrance()).toHaveLength(0);
    expect(rt.drawnOpacity).toEqual([]);
    expect(sheets().map(s => s.props.title)).toContain('Keep your result');
    rt.refuseFinish = false;
    await act(async () => { buttonText('Try saving again')!.props.onPress(); });
    expect(rt.finishes).toBe(1);
    expect(entrance()).toHaveLength(1);
    expect(entrance()[0].findAll(n => n.props.testID === 'arcade-result-card').length).toBeGreaterThan(0);
    expect(rt.drawnOpacity[0]).toBe(RESULT_ENTRANCE_FROM);
    expect(rt.froms).toEqual([RESULT_ENTRANCE_FROM]);
  });

  it('a round on the shared GLStage (a 3D board) that ends: the card is there, half drawn, on the frame the board goes', async () => {
    rt.kind = 'gl';
    await playFromCard();
    await act(async () => { rt.creates.at(-1)!(context); });
    await frame();
    await frame();
    expect(cover()).toHaveLength(0);
    await endRound();
    expect(boards()).toHaveLength(0);
    expect(entrance()[0].findAll(n => n.props.testID === 'arcade-result-card').length).toBeGreaterThan(0);
    expect(rt.drawnOpacity[0]).toBe(RESULT_ENTRANCE_FROM);
    expect(rt.froms).toEqual([RESULT_ENTRANCE_FROM]);
  });
});

describe('the result\'s next step is always on screen (hub/small-screens)', () => {
  async function finish() {
    rt.kind = '2d';
    await playFromCard();
    await act(async () => { root!.root.findAll(n => typeof n.props.onResult === 'function')[0].props.onResult({ cleared: true, stars: 3, score: 420, detail: 'Cleared' }); });
  }
  const resultScroll = () => root!.root.findAll(n => String(n.type) === 'ScrollView' && n.findAll(k => k.props.testID === 'arcade-result-card').length > 0)[0];
  const actions = () => all('arcade-result-actions')[0];
  const lift = () => ((flat(actions().props.style).transform as { translateY: { value: number } }[])[0].translateY.value);
  /** What a device reports: the scroll view's height, the entrance in the content, the screen in it, and the buttons' box. */
  async function lay({ view, entrance, actionsY, actionsH = 110 }: { view: number; entrance: { y: number; height: number }; actionsY: number; actionsH?: number }) {
    await act(async () => {
      resultScroll().props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 320, height: view } } });
      all('arcade-result-entrance')[0].props.onLayout({ nativeEvent: { layout: { x: 0, y: entrance.y, width: 320, height: entrance.height } } });
      all('arcade-result-screen')[0].props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 320, height: entrance.height } } });
      actions().props.onLayout({ nativeEvent: { layout: { x: 0, y: actionsY, width: 288, height: actionsH } } });
    });
  }
  const scrollTo = (y: number) => act(async () => { resultScroll().props.onScroll({ nativeEvent: { contentOffset: { x: 0, y } } }); });

  it('at 320 x 568 the buttons would sit below the fold: they ride up to the scroll view\'s edge, the same buttons in the same order, until scrolled to', async () => {
    await finish();
    // 320 x 568: a 487 pt scroll view; the buttons' natural place ends at 10 + 590 + 110 = 710.
    await lay({ view: 487, entrance: { y: 10, height: 960 }, actionsY: 590 });
    expect(lift()).toBe(487 - ARCADE_RESULT_PIN_MARGIN - 710);
    expect(all('arcade-result-pin')).toHaveLength(1);
    const pin = all('arcade-result-pin')[0];
    // The strip takes the touches on it (nothing it covers is pressed through it), and a screen reader skips it.
    expect([pin.props.pointerEvents ?? 'auto', pin.props.accessibilityElementsHidden]).toEqual(['auto', true]);
    // The pinned box is the one in the result, holding Next level by its own name, before the rewards in the reading order.
    const next = buttonText('Next level')!;
    expect(next).toBeDefined();
    expect(actions().findAll(n => n === next)).toHaveLength(1);
    // "More below" says the result goes on, under the scroll view.
    expect(all('arcade-result-more')).toHaveLength(1);
    // Scrolled part of the way the buttons stay on screen; once their own place is in view they ride with the card.
    await scrollTo(100);
    expect(lift()).toBe(100 + 487 - ARCADE_RESULT_PIN_MARGIN - 710);
    await scrollTo(300);
    expect(lift()).toBe(0);
    expect(all('arcade-result-pin')).toHaveLength(0);
    // At the content's end "More below" goes.
    await scrollTo(10 + 960 - 487);
    expect(all('arcade-result-more')).toHaveLength(0);
  });

  afterEach(() => { Object.assign(viewport, { width: 390, height: 844, fontScale: 1 }); });

  it('at font scale 2, buttons taller than half the view are never pinned: the card can always be read, and Next level is reached by scrolling (review 2 on #691)', async () => {
    Object.assign(viewport, { fontScale: 2 });
    await finish();
    // A 300 pt scroll view; the buttons' 420 pt box starts at 10 + 590 = 600 and ends at 1020.
    await lay({ view: 300, entrance: { y: 10, height: 1200 }, actionsY: 590, actionsH: 420 });
    // At the top nothing covers the card's summary; the result goes on below the edge.
    expect(lift()).toBe(0);
    expect(all('arcade-result-pin')).toHaveLength(0);
    expect(all('arcade-result-more')).toHaveLength(1);
    for (const y of [150, 450, 600, 900]) {
      await scrollTo(y);
      // Never covered, at any offset: the buttons are always in their own place.
      expect(lift()).toBe(0);
      expect(all('arcade-result-pin')).toHaveLength(0);
    }
    // Scrolled to their place (600, in their own place at rest), Next level, the first button there, is in view.
    await scrollTo(600);
    expect(lift()).toBe(0);
    expect(actions().findAll(n => n === buttonText('Next level'))).toHaveLength(1);
  });

  it('pins buttons that take up to half the view, and only those (RESULT_PIN_MAX_SHARE)', async () => {
    expect(ARCADE_RESULT_PIN_MAX_SHARE).toBe(0.5);
    expect(resultLift(0, 300, 1020, 150)).toBe(300 - ARCADE_RESULT_PIN_MARGIN - 1020);
    expect(resultLift(0, 300, 1020, 151)).toBe(0);
    await finish();
    await lay({ view: 300, entrance: { y: 10, height: 1200 }, actionsY: 590, actionsH: 150 });
    expect(lift()).toBe(300 - ARCADE_RESULT_PIN_MARGIN - 750);
    expect(all('arcade-result-pin')).toHaveLength(1);
  });

  it('a tablet turned on the result (no change between one and two columns) starts again at the top, and its buttons, which report nothing new, still pin (review 3 on #691)', async () => {
    Object.assign(viewport, { width: 768, height: 1024 });
    await finish();
    await lay({ view: 400, entrance: { y: 10, height: 960 }, actionsY: 590 });
    await scrollTo(100);
    expect(lift()).toBe(100 + 400 - ARCADE_RESULT_PIN_MARGIN - 710);
    // Turned: the same column, the buttons neither remount nor resize, so no onLayout comes.
    await act(async () => { Object.assign(viewport, { width: 1024, height: 768 }); root!.update(screen()); });
    expect(all('arcade-result-next')).toHaveLength(0);
    // From the top, not from the 100 pt it was scrolled before, and Next level still rides up.
    expect(lift()).toBe(400 - ARCADE_RESULT_PIN_MARGIN - 710);
    expect(all('arcade-result-pin')).toHaveLength(1);
    expect(actions().findAll(n => n === buttonText('Next level'))).toHaveLength(1);
  });

  it('turned sideways on the result: back at the top, the buttons at rest until they are measured in their new column', async () => {
    await finish();
    await lay({ view: 487, entrance: { y: 10, height: 960 }, actionsY: 590 });
    await scrollTo(100);
    expect(lift()).toBeLessThan(0);
    await act(async () => { Object.assign(viewport, { width: 568, height: 320 }); root!.update(screen()); });
    expect(all('arcade-result-next')).toHaveLength(1);
    expect(lift()).toBe(0);
    expect(all('arcade-result-pin')).toHaveLength(0);
    // Sideways: a 220 pt scroll view, the buttons' column 16 pt down the screen, a 200 pt box at its top.
    await act(async () => {
      resultScroll().props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 568, height: 220 } } });
      all('arcade-result-next')[0].props.onLayout({ nativeEvent: { layout: { x: 290, y: 16, width: 262, height: 400 } } });
      actions().props.onLayout({ nativeEvent: { layout: { x: 0, y: 100, width: 262, height: 100 } } });
    });
    // From the top (not the 100 pt the upright card was scrolled): they end at 10 + 16 + 100 + 100 = 226.
    expect(lift()).toBe(220 - ARCADE_RESULT_PIN_MARGIN - 226);
    // And back upright, the column goes from the sum.
    await act(async () => { Object.assign(viewport, { width: 390, height: 844 }); root!.update(screen()); });
    expect(all('arcade-result-next')).toHaveLength(0);
    await act(async () => { actions().props.onLayout({ nativeEvent: { layout: { x: 0, y: 590, width: 288, height: 110 } } }); });
    expect(lift()).toBe(220 - ARCADE_RESULT_PIN_MARGIN - 710);
  });

  it('on the web the buttons are measured again from the page when the break reminder above them goes (their size, all react-native-web reports, is the same)', async () => {
    Object.assign(rt, { os: 'web', dom: true, breakDue: true });
    vi.stubGlobal('window', pageWindow());
    await finish();
    const thanks = () => buttonText('Thanks · I’m comfortable');
    expect(thanks()).toBeDefined();
    await lay({ view: 487, entrance: { y: 10, height: 960 }, actionsY: 590 });
    expect(lift()).toBe(487 - ARCADE_RESULT_PIN_MARGIN - 710);
    // On the page, once the reminder has gone, the buttons sit 120 pt higher.
    Object.assign(rt.nodes['arcade-result-entrance'], { offsetTop: 10, offsetParent: { clientTop: 0 } });
    Object.assign(rt.nodes['arcade-result-screen'], { offsetTop: 0, offsetParent: { clientTop: 0 } });
    Object.assign(rt.nodes['arcade-result-actions'], { offsetTop: 470, offsetParent: { clientTop: 0 } });
    await act(async () => { thanks()!.props.onPress(); });
    expect(thanks()).toBeUndefined();
    expect(lift()).toBe(487 - ARCADE_RESULT_PIN_MARGIN - 590);
  });

  /** On the page: the result's entrance, screen and buttons where the browser now has them. */
  const pageAt = (actionsTop: number) => {
    Object.assign(rt.nodes['arcade-result-entrance'], { offsetTop: 10, offsetParent: { clientTop: 0 } });
    Object.assign(rt.nodes['arcade-result-screen'], { offsetTop: 0, offsetParent: { clientTop: 0 } });
    Object.assign(rt.nodes['arcade-result-actions'], { offsetTop: actionsTop, offsetParent: { clientTop: 0 } });
  };

  it('on the web a resized window measures the buttons again from the page (review 2 on #691)', async () => {
    Object.assign(rt, { os: 'web', dom: true });
    vi.stubGlobal('window', pageWindow());
    await finish();
    await lay({ view: 487, entrance: { y: 10, height: 960 }, actionsY: 590 });
    expect(lift()).toBe(487 - ARCADE_RESULT_PIN_MARGIN - 710);
    // Wider, the card's lines wrap less and the buttons sit 60 pt higher; react-native-web reports no place.
    pageAt(530);
    await act(async () => { Object.assign(viewport, { width: 414 }); root!.update(screen()); });
    expect(lift()).toBe(487 - ARCADE_RESULT_PIN_MARGIN - 650);
    // Taller, the same.
    pageAt(500);
    await act(async () => { Object.assign(viewport, { height: 896 }); root!.update(screen()); });
    expect(lift()).toBe(487 - ARCADE_RESULT_PIN_MARGIN - 620);
  });

  it('on the web the save banner coming into the scroll view measures the buttons again from the page (review 2 on #691)', async () => {
    Object.assign(rt, { os: 'web', dom: true });
    vi.stubGlobal('window', pageWindow());
    // The round's save waits on the device, which then refuses it: the store's banner ("could not be saved") comes up
    // above the result, and the page has the buttons 50 pt lower.
    rt.kind = '2d';
    await playFromCard();
    rt.holdWrites = true;
    await act(async () => { root!.root.findAll(n => typeof n.props.onResult === 'function')[0].props.onResult({ cleared: true, stars: 3, score: 420, detail: 'Cleared' }); });
    await lay({ view: 487, entrance: { y: 10, height: 960 }, actionsY: 590 });
    expect(rt.refuseWrite).not.toBeNull();
    pageAt(640);
    await act(async () => { rt.holdWrites = false; rt.refuseWrite!(); });
    expect(lift()).toBe(487 - ARCADE_RESULT_PIN_MARGIN - 760);
  });

  /** On the web: the scroll view's page element, as the browser has it (its offset may be ahead of `onScroll`). */
  const scrollPage = (scrollTop: number) => {
    const page = rt.nodes.ScrollView as FakeNode & { scrollTop?: number; getScrollableNode?: () => unknown };
    Object.assign(page, { scrollTop, getScrollableNode: () => page, getBoundingClientRect: () => ({ top: 60, bottom: 60 + 487 }) });
  };
  /** Where the strip behind the pinned buttons is on screen at scroll offset `y`, or null where they are not pinned. */
  const stripAt = (y: number) => resultLift(y, 487, 710, 110) < 0 ? { top: 60 + 487 - ARCADE_RESULT_PIN_MARGIN - 110 - ARCADE_RESULT_PIN_ABOVE, bottom: 60 + 487 } : null;
  async function tabbing() {
    Object.assign(rt, { os: 'web', dom: true, breakDue: true });
    vi.stubGlobal('window', pageWindow());
    await finish();
    // 320 x 568: a 487 pt scroll view 60 pt down the page; the buttons' natural box ends at 710.
    await lay({ view: 487, entrance: { y: 10, height: 960 }, actionsY: 590 });
    // One of the buttons' own, under the strip as it is: it is theirs, so nothing scrolls for it.
    const inside = { getBoundingClientRect: () => ({ top: 465, bottom: 520 }) };
    // The buttons' box as last drawn (at offset 0), which the browser's scroll has since moved: never read for this.
    Object.assign(rt.nodes['arcade-result-actions'], { getBoundingClientRect: () => ({ top: 465, bottom: 575 }), contains: (node: unknown) => node === inside });
    rt.scrolledTo.length = 0;
    return { inside, focus: (target: unknown) => act(async () => { all('arcade-result-screen')[0].props.onFocus({ target }); }) };
  }

  it('on the web, Tab to a control under the pinned buttons: the browser has scrolled (61) before the scroll view says so, and the screen scrolls on from there until the strip clears it (review 2 on #691)', async () => {
    const { focus } = await tabbing();
    scrollPage(61);
    // The reminder's "Thanks", brought by the browser to just above the scroll view's bottom edge.
    const thanks = { top: 490, bottom: 540 };
    await focus({ getBoundingClientRect: () => thanks });
    expect(rt.scrolledTo).toHaveLength(1);
    const to = rt.scrolledTo[0].y;
    // Forward from the browser's own offset, never back.
    expect(to).toBeGreaterThan(61);
    expect(to).toBe(61 + uncoverBy(thanks, stripAt(61)!));
    // Where that leaves it: the control moved up by the scroll, the strip where it is at that offset, and no overlap.
    const moved = { top: thanks.top - (to - 61), bottom: thanks.bottom - (to - 61) }, strip = stripAt(to);
    expect(strip === null || moved.bottom <= strip.top).toBe(true);
    expect(lift()).toBe(resultLift(to, 487, 710, 110));
  });

  it('on the web, Tab to a control past the buttons\' own place: the browser\'s scroll (300) leaves them at rest, and nothing scrolls back', async () => {
    const { focus } = await tabbing();
    scrollPage(300);
    await focus({ getBoundingClientRect: () => ({ top: 470, bottom: 520 }) });
    expect(rt.scrolledTo).toEqual([]);
    expect(lift()).toBe(0);
    expect(all('arcade-result-pin')).toHaveLength(0);
  });

  it('on the web, a control clear of the strip, and the buttons\' own, stay put', async () => {
    const { focus, inside } = await tabbing();
    scrollPage(0);
    await focus({ getBoundingClientRect: () => ({ top: 100, bottom: 150 }) });
    await focus(inside);
    expect(rt.scrolledTo).toEqual([]);
  });

  it('how far a focused control is scrolled to clear the strip', () => {
    expect(uncoverBy({ top: 440, bottom: 490 }, { top: 455, bottom: 587 })).toBe(43);
    expect(uncoverBy({ top: 100, bottom: 150 }, { top: 455, bottom: 587 })).toBe(0);
    expect(uncoverBy({ top: 600, bottom: 640 }, { top: 455, bottom: 587 })).toBe(0);
  });

  it('where everything fits (390 x 844, 1280 x 800, iPad) nothing moves and no cue shows', async () => {
    await finish();
    await lay({ view: 763, entrance: { y: 10, height: 640 }, actionsY: 480 });
    expect(lift()).toBe(0);
    expect(all('arcade-result-pin')).toHaveLength(0);
    expect(all('arcade-result-more')).toHaveLength(0);
  });
});

describe('How to play narrates from Pause as it does from the level card (hub/small-screens)', () => {
  /** The Pause sheet over a round started from the card. */
  async function paused() {
    rt.kind = '2d';
    await playFromCard();
    await toForeground(false); await toForeground(true);
    expect(sheets().map(s => s.props.title)).toEqual(['Your game is paused']);
    // Only what is said from here: Let's play spoke the round's own start line.
    rt.spoken.length = 0;
  }
  const introKey = () => (arcadePlaysNow['crab-crossing'].speech)(false, false, undefined);
  for (const narration of [true, false]) {
    it(`from the level card, narration ${narration ? 'on' : 'off'}: How to play ${narration ? 'speaks its intro' : 'stays quiet'}`, async () => {
      rt.narration = narration;
      await openCard(true);
      await act(async () => { buttonText('How to play · show me')!.props.onPress(); });
      expect(sheets().map(s => s.props.title)).toEqual(['Show me']);
      expect(rt.spoken).toEqual(narration ? [introKey()] : []);
    });
    it(`from Pause, narration ${narration ? 'on' : 'off'}: How to play ${narration ? 'speaks the same intro' : 'stays quiet'}, and the round stays paused`, async () => {
      rt.narration = narration;
      await paused();
      const activeBefore = rt.active.length;
      await act(async () => { buttonText('How to play')!.props.onPress(); });
      expect(sheets().map(s => s.props.title)).toEqual(['Show me']);
      expect(rt.spoken).toEqual(narration ? [introKey()] : []);
      // The lesson plays; the round is still paused: inactive on every draw since, and silent.
      expect(rt.lesson.at(-1)).toBe(true);
      expect(rt.active.slice(activeBefore).every(a => a === false)).toBe(true);
      await act(async () => { rt.boardTone!('board-tone'); rt.lessonTone!('lesson-tone'); });
      expect(rt.tones).toEqual([]);
      // "Hear how to play" speaks again from here too.
      await act(async () => { pressButton('Teach hear'); });
      expect(rt.spoken).toHaveLength(narration ? 2 : 0);
    });
  }
  it('closing How to play goes back to Pause, with the focus on its How to play button; a Pause opened any other way starts at its title', async () => {
    await paused();
    expect(sheets()[0].props.focusOnOpen()).toBeNull();
    const howTo = buttonText('How to play')!, target = { button: 'How to play' };
    (howTo.props.pressRef as { current: unknown }).current = target;
    await act(async () => { howTo.props.onPress(); });
    await act(async () => { sheets()[0].props.onClose(); });
    expect(sheets().map(s => s.props.title)).toEqual(['Your game is paused']);
    expect(sheets()[0].props.focusOnOpen()).toBe(target);
    // Asked once: the next Pause starts at its title again.
    expect(sheets()[0].props.focusOnOpen()).toBeNull();
  });
  it('the voice goes off when How to play closes back onto Pause, and when the app goes to the background mid-intro (the real audio\'s side: pause-lesson-real-audio)', async () => {
    await paused();
    expect(rt.voice.at(-1)).toBe(false);
    await act(async () => { buttonText('How to play')!.props.onPress(); });
    expect(rt.voice.at(-1)).toBe(true);
    await act(async () => { sheets()[0].props.onClose(); });
    expect(sheets().map(s => s.props.title)).toEqual(['Your game is paused']);
    expect(rt.voice.at(-1)).toBe(false);
    await act(async () => { buttonText('How to play')!.props.onPress(); });
    expect(rt.voice.at(-1)).toBe(true);
    await toForeground(false);
    expect(rt.voice.at(-1)).toBe(false);
  });
  /** How to play from Pause, then closed, before the Pause sheet asks where its focus goes (it asks once it is up). */
  async function backFromHowTo() {
    await paused();
    const howTo = buttonText('How to play')!;
    (howTo.props.pressRef as { current: unknown }).current = { button: 'How to play' };
    await act(async () => { howTo.props.onPress(); });
    await act(async () => { sheets()[0].props.onClose(); });
    expect(sheets().map(s => s.props.title)).toEqual(['Your game is paused']);
  }
  it('Resume lets go of the way back: the round\'s next Pause starts at its title (review 1 on #691)', async () => {
    await backFromHowTo();
    await act(async () => { buttonText('Resume play')!.props.onPress(); });
    await toForeground(false); await toForeground(true);
    expect(sheets().map(s => s.props.title)).toEqual(['Your game is paused']);
    expect(sheets()[0].props.focusOnOpen()).toBeNull();
  });
  it('so does a change of learner mid-lesson: the next round\'s Pause starts at its title (review 2 on #691)', async () => {
    rt.twoLearners = true;
    await paused();
    const howTo = buttonText('How to play')!;
    (howTo.props.pressRef as { current: unknown }).current = { button: 'How to play' };
    await act(async () => { howTo.props.onPress(); });
    expect(sheets().map(s => s.props.title)).toEqual(['Show me']);
    // Another learner takes the device while How to play is up, then hands it back.
    await switchLearner();
    await act(async () => { rt.store!.selectLearner('tester'); });
    await act(async () => { pressButton('Choose w1-1'); });
    await act(async () => { buttonText('Let’s play')!.props.onPress(); });
    await toForeground(false); await toForeground(true);
    expect(sheets().map(s => s.props.title)).toEqual(['Your game is paused']);
    expect(sheets()[0].props.focusOnOpen()).toBeNull();
  });
  it('so does Back to level map: the next round\'s Pause starts at its title', async () => {
    await backFromHowTo();
    await act(async () => { buttonText('Back to level map')!.props.onPress(); });
    await act(async () => { pressButton('Choose w1-1'); });
    await act(async () => { buttonText('Let’s play')!.props.onPress(); });
    await toForeground(false); await toForeground(true);
    expect(sheets().map(s => s.props.title)).toEqual(['Your game is paused']);
    expect(sheets()[0].props.focusOnOpen()).toBeNull();
  });
});
