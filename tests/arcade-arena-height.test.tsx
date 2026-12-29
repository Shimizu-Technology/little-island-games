/**
 * The arena's height when a round starts (the #664 review): every board is drawn at the arena's measured size, not at
 * the screen's first guess at it (the window less the safe areas and a 62 pt header).
 *
 * The round's arena and the start area are drawn in the same place, one or the other. Unless each has its own key,
 * React keeps the start area's view and only changes its props when a round starts. On the web that view then never
 * measures itself: react-native-web's `useElementLayout` starts watching a view's size (a ResizeObserver) only when
 * the view mounts, and the start area mounted with no `onLayout`. The arena's `onLayout` never runs, and every board
 * keeps the first guess, 62 pt short on a phone, with the scene behind the board showing beneath it.
 *
 * The page here is a stand-in for react-native-web's View as far as layout goes, as its useElementLayout does it:
 * the latest `onLayout` is kept on the view, the view is watched only if it had one when it mounted, and a watched
 * view reports its size once just after it mounts and again whenever the test resizes it. As there, a report takes the
 * view's handler when the observer fires and measures the view a task later (UIManager.measure's setTimeout), so the
 * handler can be older than the page it measures. vitest has no layout engine
 * or ResizeObserver, so the sizes are the test's own. A view can instead be given its content box (`contents`), as
 * the ResizeObserver react-native-web starts watches it: its size is then reported with the padding and border its
 * style has at that moment, and a change to its padding alone is never reported. With `native` set, the stand-in is
 * Yoga instead (React Native's Fabric renderer, with `Platform.OS` "ios"): any view with an `onLayout` reports
 * whenever its laid-out size changes, its padding included, to its latest handler. The screen, the store and the real play table are the app's;
 * each board is a stand-in that keeps the size it was drawn at.
 */
import React, { createContext } from 'react';
import TestRenderer, { act, type ReactTestInstance } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ArcadeGame, ArcadeLevel, LevelId } from '../src/arcade/types';

type Layout = { x: number; y: number; width: number; height: number };
type Handler = ((event: { nativeEvent: { layout: Layout } }) => void) | undefined;
const page = vi.hoisted(() => ({
  /** Each mount of a view with a test ID, in order. */
  mounts: [] as string[],
  /** The views that are watched for their size, by test ID, each with its latest `onLayout`. */
  watched: new Map<string, { current: Handler }>(),
  /** The size each view with a test ID has on the page. */
  sizes: new Map<string, Layout>(),
  /** The content box (inside its padding and border) of a view measured that way instead, by test ID. */
  contents: new Map<string, { width: number; height: number }>(),
  /** Each mounted view's latest style, by test ID. */
  styles: new Map<string, { current: unknown }>(),
  /** Each size report, as the test ID and the height reported, in order. */
  reports: [] as { id: string; height: number }[],
  /** Yoga rather than react-native-web: a view reports any change to its laid-out size, padding included. */
  native: false,
  /** A view's size on the page: from its content box and its style's padding and border, or as the test set it. */
  layoutOf(id: string): Layout | undefined {
    const content = this.contents.get(id);
    if (!content) return this.sizes.get(id);
    const flat = (style: unknown): Record<string, number> => Array.isArray(style) ? Object.assign({}, ...style.map(flat)) : style && typeof style === 'object' ? style as Record<string, number> : {};
    const f = flat(this.styles.get(id)?.current);
    const pad = (side: 'Top' | 'Bottom') => f[`padding${side}`] ?? f.paddingVertical ?? f.padding ?? 0;
    const border = (side: 'Top' | 'Bottom') => f[`border${side}Width`] ?? f.borderWidth ?? 0;
    return { x: 0, y: 0, width: content.width, height: content.height + pad('Top') + pad('Bottom') + border('Top') + border('Bottom') };
  },
  /** Gives a view's handler its size, as the page reports it. */
  report(id: string, handler: Handler) {
    const layout = this.layoutOf(id);
    if (!layout || typeof handler !== 'function') return;
    this.reports.push({ id, height: layout.height });
    handler({ nativeEvent: { layout } });
  },
  /** Measures waiting for their task, each with the handler its observer took. */
  measures: [] as (() => void)[],
  /** Measures wait until the test runs them (`measure`), not for their task. */
  hold: false,
  /** Runs the measures waiting inside the next commit of the safe areas, after its layout effects and before its passive ones. */
  measureInCommit: false,
  /** Each Yoga view's last laid-out height, by test ID, which it reports a change from. */
  laid: new Map<string, number | undefined>(),
  /**
   * react-native-web's ResizeObserver callback for a watched view: it takes the view's handler now and measures the view
   * a task later (UIManager.measure), giving that handler the size the page has then.
   */
  observe(id: string) {
    const view = this.watched.get(id), handler = view?.current;
    if (!view || typeof handler !== 'function') return;
    // As there, a view that has left the page by its measure's task (no longer connected) is not measured. A view
    // leaves the watched views as it unmounts.
    this.measures.push(() => { if (this.watched.get(id) === view) this.report(id, handler); });
    if (!this.hold) setTimeout(() => this.measure(), 0);
  },
  /** Runs the measures waiting now, inside a commit (`measureInCommit`). */
  measureNow() { this.measureInCommit = false; this.measure(); },
  /** Runs the measures waiting. */
  measure() { for (const run of this.measures.splice(0)) run(); },
  /** Yoga's views with an `onLayout`, by test ID, each with its latest one. */
  yoga: new Map<string, { current: Handler }>(),
  /** A view's content changes size: on the web its observer fires (`observe`); Yoga reports it to the latest handler. */
  resizeContent(id: string, content: { width: number; height: number }) {
    this.contents.set(id, content);
    if (!this.native) { this.observe(id); return; }
    // Yoga reports the new size once: the view's next commit finds it already laid out at it.
    this.laid.set(id, this.layoutOf(id)?.height);
    this.report(id, this.yoga.get(id)?.current);
  },
}));
const safe = vi.hoisted(() => ({ insets: { top: 47, bottom: 34, left: 0, right: 0 }, listeners: new Set<() => void>() }));
const viewport = vi.hoisted(() => ({ width: 390, height: 844, fontScale: 1 }));
const db = vi.hoisted(() => ({ raw: null as string | null }));

// The arcade screen reads Reduce Motion and the screen reader for its result card's entrance.
vi.mock('../src/components/motion', () => ({ easeOut: 0, nativeDriver: false, useReducedMotion: () => false }));
vi.mock('../src/components/screenReader', () => ({ useScreenReader: () => false, announce() {} }));
vi.mock('react-native', async () => {
  const { createElement, useLayoutEffect, useRef } = await import('react');
  /** react-native-web's View, as far as `onLayout` goes (react-native-web 0.21 modules/useElementLayout). */
  function View(props: Record<string, unknown> & { children?: React.ReactNode }) {
    const handler = useRef<Handler>(undefined), style = useRef<unknown>(undefined), id = props.testID as string | undefined;
    // The latest handler is kept on the view whenever it changes, and so is its style, for its size.
    useLayoutEffect(() => { handler.current = props.onLayout as Handler; }, [props.onLayout]);
    useLayoutEffect(() => { style.current = props.style; });
    // Watching starts only on mount, and only for a view that had a handler then.
    useLayoutEffect(() => {
      if (id) { page.mounts.push(id); page.styles.set(id, style); }
      if (id && page.native) { page.yoga.set(id, handler); page.laid.delete(id); }
      if (!id || typeof handler.current !== 'function' || page.native) return;
      page.watched.set(id, handler);
      // A ResizeObserver reports a view's size once just after it starts watching it.
      void Promise.resolve().then(() => { if (page.watched.get(id) === handler) page.observe(id); });
      return () => { if (page.watched.get(id) === handler) page.watched.delete(id); };
      // eslint-disable-next-line react-hooks/exhaustive-deps -- mount only, as react-native-web observes: a later test ID or handler is never watched.
    }, []);
    // Yoga: after each commit, a view with an `onLayout` whose laid-out size changed reports it, its padding included.
    useLayoutEffect(() => {
      if (!page.native || !id || !page.contents.has(id) || typeof handler.current !== 'function') return;
      const height = page.layoutOf(id)?.height;
      if (page.laid.has(id) && height === page.laid.get(id)) return;
      page.laid.set(id, height);
      void Promise.resolve().then(() => page.report(id, handler.current));
    });
    return createElement('View', props, props.children);
  }
  return {
    View, TextInput: 'TextInput', ScrollView: 'ScrollView',
    // The result card's entrance (ArcadeScreen's ResultEntrance) lands at once.
    Animated: { View: 'AnimatedView', Value: class { value: number; constructor(value: number) { this.value = value; } setValue(value: number) { this.value = value; } interpolate() { return this; } }, timing: (value: { setValue(next: number): void }, config: { toValue: number }) => ({ start: () => value.setValue(config.toValue), stop: () => {} }) },
    useWindowDimensions: () => viewport,
    AppState: { addEventListener: () => ({ remove() {} }) },
    Platform: { get OS() { return page.native ? 'ios' : 'web'; }, select: (o: Record<string, unknown>) => (page.native ? o.ios ?? o.native : o.web) ?? o.default },
    Dimensions: { get: () => ({ width: 390, height: 844 }) },
  };
});
vi.mock('../src/state/storage', () => ({ storage: { get: async () => db.raw, set: async (raw: string) => { db.raw = raw; }, preserve: async () => {} } }));
vi.mock('../src/ui/fonts', () => ({ useNunitoLoaded: () => false }));
// The safe areas, which a test may change while the screen is up (Safari's or an installed web app's, iPad Split View).
vi.mock('react-native-safe-area-context', async () => {
  const { useLayoutEffect, useSyncExternalStore } = await import('react');
  const subscribe = (listener: () => void) => { safe.listeners.add(listener); return () => { safe.listeners.delete(listener); }; };
  /**
   * Not the library's: drawn beside the screen, after it. It renders in the same commit as the screen when the safe
   * areas change, so its layout effect runs after the screen's layout effects and before any passive effect of that
   * commit. There it runs the measures waiting when the test asks (`measureInCommit`), which tells a value the screen
   * keeps in a layout effect from one it would keep in a passive effect.
   */
  function CommitProbe() {
    useSyncExternalStore(subscribe, () => safe.insets);
    useLayoutEffect(() => { if (page.measureInCommit) page.measureNow(); });
    return null;
  }
  return { useSafeAreaInsets: () => useSyncExternalStore(subscribe, () => safe.insets), CommitProbe };
});
vi.mock('react-native-svg', () => ({ default: 'Svg', Rect: 'Rect' }));
vi.mock('expo-router', () => { const navigation = { setOptions() {} }; return { router: { replace() {} }, useNavigation: () => navigation }; });
vi.mock('../src/components/readerFocus', () => ({ sendReaderTo() {} }));
// The shared 2D weather layer is drawn as a marker that keeps the size it was given.
vi.mock('../src/atmosphere/GlobalWeatherLayer', () => ({ GlobalWeatherLayer: (props: object) => React.createElement('weather-layer', props) }));
vi.mock('../src/atmosphere/AtmosphereHeader', () => ({ AtmosphereHeader: () => null }));
vi.mock('../src/components/Audio', () => ({ AudioPreferences: createContext({}) }));
/**
 * The keyboard focus, as far as a sheet goes: a sheet takes it as it opens and, as it closes, gives it back to the
 * control that had it then, if that control is still on the page (webModalCover.ts). Pressable controls are the
 * page's focusable elements, each its own mount.
 */
const focus = vi.hoisted(() => ({ active: null as null | { label: string; connected: boolean } }));
vi.mock('../src/components/ui', async () => {
  const { createElement, useEffect, useRef } = await import('react');
  function PressableScale(props: Record<string, unknown> & { children?: React.ReactNode }) {
    const element = useRef({ label: String(props.accessibilityLabel), connected: true });
    useEffect(() => { const self = element.current; self.connected = true; return () => { self.connected = false; }; }, []);
    return createElement('PressableScale', { ...props, focusTarget: element.current }, props.children);
  }
  function Sheet({ visible, title, children }: { visible: boolean; title?: string; children: React.ReactNode }) {
    const opener = useRef<typeof focus.active>(null), was = useRef(false);
    useEffect(() => {
      if (visible && !was.current) { opener.current = focus.active; focus.active = null; }
      else if (!visible && was.current) focus.active = opener.current?.connected ? opener.current : null;
      was.current = visible;
    }, [visible]);
    return visible ? createElement('sheet', { title }, children) : null;
  }
  return { Button: 'Button', Chip: 'Chip', Copy: 'Copy', Heading: 'Heading', IconButton: 'IconButton', PressableScale, ToggleRow: 'ToggleRow', styles: {}, Sheet };
});
vi.mock('../src/arcade/DareCard', () => ({ DareChoice: () => null, DareResult: () => null }));
vi.mock('../src/badges/ResultCard', () => ({ BadgeResultCard: () => null }));
vi.mock('../src/islander/Companion', () => ({ Companion: () => null }));
vi.mock('../src/personalization/LearnerChip', () => ({ LearnerChip: () => null }));
vi.mock('../src/arcade/games/fruit-bat-flight/Art', () => ({ ShellMedal: () => null }));
vi.mock('../src/arcade/FamilySetup', () => ({ FamilySetup: () => null }));
vi.mock('../src/arcade/PlayScene', () => ({ PlayScene: () => React.createElement('play-scene') }));
vi.mock('../src/arcade/PlayTeaching', () => ({ PlayTeaching: ({ onPlay }: { onPlay: () => void }) => <button onClick={onPlay}>Teach play</button> }));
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
vi.mock('../src/arcade/Teaching', () => ({ Teaching: ({ onPlay }: { onPlay: () => void }) => <button onClick={onPlay}>Teach play</button> }));
vi.mock('../src/arcade/audio', () => ({ useArcadeAudio: () => ({ say() {}, tone() {} }) }));
vi.mock('../src/arcade/breakClock', () => ({ markArcadePlaying() {}, arcadeBreakDue: () => false, acknowledgeArcadeBreak() {} }));
vi.mock('../src/arcade/loop', () => ({ useArcadeForeground: () => true }));
vi.mock('../src/arcade/LevelMap', () => ({ LevelMap: ({ game, levels, onLevel }: { game: ArcadeGame; levels: readonly ArcadeLevel[]; onLevel: (id: string) => void }) => <>
  {(game.id === 'shell-song' ? [...levels.map(level => level.id), 'endless'] : ['w1-1', 'endless']).map(id => <button key={id} onClick={() => onLevel(id)}>{`Choose ${id}`}</button>)}
</> }));
// The real play table, with its boards and pictures stubbed so Node never loads a renderer.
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

/** Each board mount, and the size each board was last drawn at. */
const boards = vi.hoisted(() => ({ mounts: 0, sizes: [] as { width: number; height: number }[], overlayTops: [] as number[] }));
vi.mock('../src/arcade/plays', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/arcade/plays')>();
  const { useEffect } = await import('react');
  function Board(props: { width: number; height: number; overlayTop: number }) {
    useEffect(() => { boards.mounts += 1; }, []);
    boards.sizes.push({ width: props.width, height: props.height });
    boards.overlayTops.push(props.overlayTop);
    return React.createElement('audit-board', props);
  }
  return { ...actual, arcadePlays: Object.fromEntries(Object.entries(actual.arcadePlays).map(([id, play]) => [id, { ...play, Board }])) };
});

const { ArcadeGameScreen } = await import('../src/arcade/ArcadeScreen');
const { CommitProbe } = await import('react-native-safe-area-context') as unknown as { CommitProbe: () => null };
const { arcadeGames } = await import('../src/arcade/registry');
const { arcadePlays } = await import('../src/arcade/plays');
const { StoreProvider } = await import('../src/state/Store');
const { emptySave } = await import('../src/state/validation');
const { addLearner, selectLearner } = await import('../src/learn/learners');

// Waits out the page's measures too, which take a task (UIManager.measure's setTimeout).
const settle = () => act(async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
  await new Promise(done => setTimeout(done, 0));
  for (let i = 0; i < 5; i++) await Promise.resolve();
});
const textOf = (n: ReactTestInstance): string => n.children.map(c => typeof c === 'string' ? c : textOf(c)).join('');

/** The screen's first guess at the arena on this phone: 844 less the safe areas (47 and 34) and a 62 pt header. */
const GUESS = { width: 390, height: 844 - 47 - 34 - 62 };
/** The arena as the page lays it out under the round's header: not the guess. */
const MEASURED = { width: 390, height: 640 };

let root: TestRenderer.ReactTestRenderer | undefined;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); vi.stubGlobal('__DEV__', false);
  db.raw = JSON.stringify({ ...emptySave(), learning: selectLearner(addLearner(undefined, 'Tester', 'tester'), 'tester') });
  page.mounts.length = 0; page.watched.clear(); page.sizes.clear(); page.contents.clear(); page.styles.clear(); page.reports.length = 0; page.native = false;
  page.measures.length = 0; page.hold = false; page.measureInCommit = false; page.laid.clear(); page.yoga.clear();
  safe.insets = { top: 47, bottom: 34, left: 0, right: 0 }; focus.active = null;
  page.sizes.set('arcade-arena', { x: 0, y: 0, ...MEASURED });
  Object.assign(viewport, { width: 390, height: 844, fontScale: 1 });
  boards.mounts = 0; boards.sizes.length = 0; boards.overlayTops.length = 0;
});
afterEach(async () => {
  if (root) await act(async () => { root!.unmount(); });
  root = undefined;
  vi.unstubAllGlobals();
});

const press = (label: string) => root!.root.findAllByType('button').find(n => n.children.includes(label))!.props.onClick();
const buttonText = (text: string) => root!.root.findAll(n => String(n.type) === 'Button' && textOf(n) === text)[0] as ReactTestInstance | undefined;
const host = (testID: string) => root!.root.findAll(n => String(n.type) === 'View' && n.props.testID === testID);
const board = () => root!.root.findAll(n => String(n.type) === 'audit-board');
const weather = () => root!.root.findAll(n => String(n.type) === 'weather-layer');
const lastBoardSize = () => boards.sizes[boards.sizes.length - 1];
const lastOverlayTop = () => boards.overlayTops[boards.overlayTops.length - 1];

async function open(id: string) {
  const game = arcadeGames.find(g => g.id === id)!;
  await act(async () => { root = TestRenderer.create(<><StoreProvider><ArcadeGameScreen game={game}/></StoreProvider><CommitProbe/></>); });
  await settle();
}
/** From the level map through the start card into a round. */
async function startRound(level: LevelId | 'endless') {
  await act(async () => { press(`Choose ${level}`); });
  await settle();
  expect(host('arcade-start-area')).toHaveLength(1);
  const start = buttonText('Show me & play') ?? buttonText('Let’s play');
  await act(async () => { start!.props.onPress(); });
  if (root!.root.findAllByType('button').some(n => n.children.includes('Teach play'))) await act(async () => { press('Teach play'); });
  await settle();
  expect(board(), level).toHaveLength(1);
}
/** Resizes a watched view, as a ResizeObserver reports it. */
async function resize(testID: string, size: { width: number; height: number }) {
  page.sizes.set(testID, { x: 0, y: 0, ...size });
  await act(async () => { page.observe(testID); });
  await settle();
}

describe('the arena when a round starts', () => {
  it('is a freshly mounted view, not the start area kept, so it measures itself and the board is drawn at its measured height', async () => {
    await open('crab-crossing');
    await startRound('w1-1');
    expect(host('arcade-start-area')).toHaveLength(0);
    expect(host('arcade-arena')).toHaveLength(1);
    // The board and the shared weather layer have the arena's measured size, not the first guess.
    expect(GUESS.height).not.toBe(MEASURED.height);
    expect(lastBoardSize()).toEqual(MEASURED);
    expect(weather()[0].props).toMatchObject(MEASURED);
    // It can, because the arena mounted on its own, after the start area, and is watched for its size.
    expect(page.mounts.filter(id => id === 'arcade-arena')).toHaveLength(1);
    expect(page.mounts.indexOf('arcade-arena')).toBeGreaterThan(page.mounts.indexOf('arcade-start-area'));
    expect(page.watched.has('arcade-arena')).toBe(true);
    // On the web the fresh arena is still focusable with no tab stop, for playSurface.ts.
    expect(host('arcade-arena')[0].props.tabIndex).toBe(-1);
  });

  it('keeps the round\'s board when the arena is measured, and again when it is resized mid-round', async () => {
    await open('crab-crossing');
    await startRound('endless');
    expect(boards.mounts).toBe(1);
    expect(lastBoardSize()).toEqual(MEASURED);
    await resize('arcade-arena', { width: 390, height: 600 });
    expect(lastBoardSize()).toEqual({ width: 390, height: 600 });
    expect(boards.mounts).toBe(1);
    expect(board()).toHaveLength(1);
  });

  it('measures again for the next round, after the result card', async () => {
    await open('crab-crossing');
    await startRound('w1-1');
    await act(async () => { board()[0].props.onResult({ cleared: true, stars: 3, score: 420, detail: 'Cleared' }); });
    await settle();
    expect(host('arcade-arena')).toHaveLength(0);
    // A new size while the arena is gone is the one the next round's arena measures.
    page.sizes.set('arcade-arena', { x: 0, y: 0, width: 390, height: 620 });
    await act(async () => { buttonText('Play again')!.props.onPress(); });
    if (root!.root.findAllByType('button').some(n => n.children.includes('Teach play'))) await act(async () => { press('Teach play'); });
    await settle();
    expect(board()).toHaveLength(1);
    expect(page.mounts.filter(id => id === 'arcade-arena')).toHaveLength(2);
    expect(lastBoardSize()).toEqual({ width: 390, height: 620 });
  });

  it('reports nothing for a measure still waiting when its view leaves the page, as react-native-web skips a node no longer connected', async () => {
    await open('crab-crossing');
    await startRound('w1-1');
    page.hold = true;
    // The arena's observer fires, and before its measure's task the round ends and the arena goes.
    await act(async () => { page.observe('arcade-arena'); });
    expect(page.measures).toHaveLength(1);
    await act(async () => { board()[0].props.onResult({ cleared: true, stars: 3, score: 420, detail: 'Cleared' }); });
    await settle();
    expect(host('arcade-arena')).toHaveLength(0);
    const arenaReports = () => page.reports.filter(r => r.id === 'arcade-arena').length;
    const before = arenaReports();
    await act(async () => { page.measure(); });
    expect(arenaReports()).toBe(before);
  });
});

/**
 * The shared header, one view up, the same way. The map and the start card draw the header view that an "overlay"
 * round would keep, and starting the round changes only its border and padding, which a ResizeObserver (content box)
 * never reports. So the header the map measured must not stand in for the round's: each "overlay" round mounts a fresh
 * header, which measures itself. Its height is the board's `overlayTop` in "overlay" only (arcadeOverlayTop); the
 * first guess is 62. Here the map's header is 61 tall, and the round's is set before the round starts, with no resize.
 */
describe('the header\'s height when a round starts', () => {
  const header = (height: number) => page.sizes.set('arcade-header', { x: 0, y: 0, width: 390, height });
  const headerMounts = () => page.mounts.filter(id => id === 'arcade-header').length;
  beforeEach(() => {
    Object.assign(viewport, { width: 390, height: 844, fontScale: 2 });
    header(61);
  });

  for (const [id, playing] of [['crab-crossing', 104], ['lagoon-run', 119]] as const) {
    it(`${id}: the round's own header mounts fresh and the board frames from its height (${playing}), not the map's`, async () => {
      await open(id);
      await act(async () => { press('Choose w1-1'); });
      await settle();
      const mapMounts = headerMounts();
      // The round's header at the largest text (Lagoon Run's also reaches over its 47 pt top inset).
      header(playing);
      const start = buttonText('Show me & play') ?? buttonText('Let’s play');
      await act(async () => { start!.props.onPress(); });
      if (root!.root.findAllByType('button').some(n => n.children.includes('Teach play'))) await act(async () => { press('Teach play'); });
      await settle();
      expect(board()).toHaveLength(1);
      expect(lastOverlayTop()).toBe(playing);
      // It can, because the round's header is a fresh view, watched from its mount.
      expect(headerMounts()).toBe(mapMounts + 1);
      expect(page.watched.has('arcade-header')).toBe(true);
      // A header that changes size mid-round (a turn changes its width) is read again, and is kept: focus on its
      // Back or Pause button stays where it is.
      await resize('arcade-header', { width: 844, height: 80 });
      expect(lastOverlayTop()).toBe(80);
      expect(headerMounts()).toBe(mapMounts + 1);
      expect(boards.mounts).toBe(1);
      // The round's end keeps the header too, so a closing sheet hands focus back to the same Back button.
      await act(async () => { board()[0].props.onResult({ cleared: true, stars: 3, score: 420, detail: 'Cleared' }); });
      await settle();
      expect(board()).toHaveLength(0);
      expect(headerMounts()).toBe(mapMounts + 1);
      // The next round gets a fresh header again.
      header(playing);
      await act(async () => { buttonText('Play again')!.props.onPress(); });
      if (root!.root.findAllByType('button').some(n => n.children.includes('Teach play'))) await act(async () => { press('Teach play'); });
      await settle();
      expect(headerMounts()).toBe(mapMounts + 2);
      expect(lastOverlayTop()).toBe(playing);
    });
  }

  it('in a game that is not "overlay", the board\'s overlayTop is as before, whatever the header measures', async () => {
    const shell = arcadePlays['shell-song'];
    const flat = shell.levels.find(level => shell.headerMode?.(level, { width: viewport.width, height: viewport.height, players: 1 }) === undefined);
    expect(flat, 'Shell Song needs a level with no header mode for this probe').toBeDefined();
    await open('shell-song');
    await startRound(flat!.id);
    expect(host('arcade-header')).toHaveLength(1);
    // Its header has no onLayout and is never watched.
    expect(host('arcade-header')[0].props.onLayout).toBeUndefined();
    expect(page.watched.has('arcade-header')).toBe(false);
    expect(lastOverlayTop()).toBe(0);
    await resize('arcade-header', { width: 390, height: 140 });
    expect(lastOverlayTop()).toBe(0);
    await act(async () => { root!.unmount(); });
    root = undefined;
    await open('shell-song');
    await startRound('w1-1');
    const topSafe = shell.edgeToEdge?.(shell.level('w1-1')) ? safe.insets.top : 0;
    expect(lastOverlayTop()).toBe(topSafe + 48);
    await act(async () => { root!.unmount(); });
    root = undefined;
    // Canoe Cargo upright has its "controls" bar: the top safe area (0 on this route) plus 48 pt.
    await open('canoe-cargo');
    await startRound('w1-1');
    expect(lastOverlayTop()).toBe(48);
  });
});

/**
 * The round's header when only the top safe area changes mid-round, the window's width the same (the #666 review):
 * an installed web app's or Safari's safe area, iPad Split View or Stage Manager. Lagoon Run's header reaches over the
 * top safe area in its padding, so the change is to its padding alone. On the web a ResizeObserver watches the content
 * box and never reports it; the board's `overlayTop` must follow all the same, so the HUD stays just below the header,
 * and the header and board are kept (a remount would drop the keyboard focus on Back or Pause). On native, Yoga
 * reports the padding change, and the inset must not be counted twice.
 *
 * The header's content box here is its row, 60 tall (a heading and a line beside two 44 pt buttons): 76 with no top
 * safe area (8 above and below) and 123 with 47.
 */
describe('the round\'s header when the top safe area changes mid-round', () => {
  const ROW = 60;
  const headerMounts = () => page.mounts.filter(id => id === 'arcade-header').length;
  const headerReports = () => page.reports.filter(r => r.id === 'arcade-header').length;
  /** The header's height on the page now, from its content box and its padding as drawn. */
  const onPage = () => page.layoutOf('arcade-header')!.height;
  const setInsets = async (top: number) => {
    safe.insets = { ...safe.insets, top };
    await act(async () => { for (const listener of safe.listeners) listener(); });
    await settle();
  };
  beforeEach(() => { page.contents.set('arcade-header', { width: 390, height: ROW }); });

  for (const native of [false, true]) for (const [from, to] of [[0, 47], [47, 0]] as const) {
    it(`${native ? 'native (Yoga)' : 'web (content box)'}: Lagoon Run's top safe area ${from} to ${to} and back: overlayTop is the header's height on the page each time, header and board kept`, async () => {
      page.native = native;
      safe.insets = { ...safe.insets, top: from };
      await open('lagoon-run');
      await startRound('w1-1');
      const mounts = headerMounts(), header = host('arcade-header')[0];
      expect(lastOverlayTop()).toBe(ROW + 16 + from);
      expect(lastOverlayTop()).toBe(onPage());
      for (const top of [to, from]) {
        const reports = headerReports();
        await setInsets(top);
        // The header's padding holds the new safe area, and the board frames from the header's height on the page.
        expect(onPage()).toBe(ROW + 16 + top);
        expect(lastOverlayTop(), `${from} to ${top}`).toBe(onPage());
        // On the web nothing reported the change; Yoga did, and the inset was counted once.
        expect(headerReports() - reports).toBe(native ? 1 : 0);
        expect(headerMounts()).toBe(mounts);
        expect(host('arcade-header')[0]).toBe(header);
        expect(boards.mounts).toBe(1);
      }
      // A header that then changes size (a taller line) is measured with its padding as it is now: on the web its
      // registered observer reports it, and Yoga lays it out again.
      await setInsets(to);
      if (!native) expect(page.watched.has('arcade-header')).toBe(true);
      const reportsBefore = headerReports();
      await act(async () => { page.resizeContent('arcade-header', { width: 390, height: ROW + 20 }); });
      await settle();
      // One report of the new size, on the web and on native alike.
      expect(headerReports() - reportsBefore).toBe(1);
      expect(lastOverlayTop()).toBe(ROW + 20 + 16 + to);
      expect(lastOverlayTop()).toBe(onPage());
    });
  }

  // react-native-web takes the header's handler as its observer fires (a turn changes the header's width) and measures
  // it a task later. Where the safe area's change lands in between (the window's resize before the safe area's), the
  // handler is the older render's but the height it is given is the new padding's: the inset it records must be the
  // one measured, or the HUD ends up behind the header (47 to 0) or far below it (0 to 47).
  for (const [from, to] of [[0, 47], [47, 0]] as const) {
    it(`web: the top safe area changes ${from} to ${to} between the observer firing and its measure: overlayTop is the header's height on the page`, async () => {
      safe.insets = { ...safe.insets, top: from };
      await open('lagoon-run');
      await startRound('w1-1');
      expect(lastOverlayTop()).toBe(ROW + 16 + from);
      const header = host('arcade-header')[0];
      page.hold = true;
      // The header's width changes, and its observer fires, taking the handler drawn with the old safe area.
      page.contents.set('arcade-header', { width: 389, height: ROW });
      await act(async () => { page.observe('arcade-header'); });
      expect(page.measures).toHaveLength(1);
      // The safe area changes, and the measure's task runs in that very commit: after its layout effects, before its
      // passive ones. The measure reads the header as it is now, its padding holding the new safe area, and the inset
      // it records must already be the new one (a `useEffect` would still hold the old).
      page.measureInCommit = true;
      await setInsets(to);
      expect(page.measureInCommit).toBe(false);
      expect(page.measures).toHaveLength(0);
      await settle();
      expect(onPage()).toBe(ROW + 16 + to);
      expect(lastOverlayTop(), `${from} to ${to}`).toBe(onPage());
      expect(host('arcade-header')[0]).toBe(header);
      expect(boards.mounts).toBe(1);
    });
  }

  it('the round left through "Back to the map?": the header is kept, and the focus goes back to Back', async () => {
    await open('lagoon-run');
    await startRound('w1-1');
    const mounts = headerMounts(), header = host('arcade-header')[0];
    // The keyboard is on the header's Back button ("Map" in a round), and Enter opens "Back to the map?".
    const back = header.findAll(n => String(n.type) === 'PressableScale' && n.props.accessibilityLabel === 'Map')[0];
    focus.active = back.props.focusTarget;
    await act(async () => { back.props.onPress(); });
    await settle();
    expect(root!.root.findAll(n => String(n.type) === 'sheet' && n.props.title === 'Back to the map?')).toHaveLength(1);
    expect(focus.active).toBeNull();
    await act(async () => { buttonText('Leave round · back to map')!.props.onPress(); });
    await settle();
    expect(board()).toHaveLength(0);
    expect(root!.root.findAll(n => String(n.type) === 'sheet')).toHaveLength(0);
    // The same header and the same Back button, which has the focus again.
    expect(headerMounts()).toBe(mounts);
    expect(host('arcade-header')[0]).toBe(header);
    expect(focus.active).toBe(back.props.focusTarget);
    expect(focus.active?.connected).toBe(true);
  });
});
