/**
 * p1.20: on the web, closing the Pause sheet back into play gives the keyboard to the round's play surface, so the
 * next Space plays the game instead of pressing Pause again.
 *
 * The arcade screen, its Pause sheet, the header's Pause button, the play table and each game's own web play surface
 * are the app's own. Each board is a stand-in that draws only its game's real surface; Space is read by the game's
 * real key rule (its keys.ts) with the focused element as the target, as the real boards do.
 *
 * The page is a small stand-in, as in web-modal-cover.test.ts. Each element is a drawn host node, and its attributes
 * are the ones react-native-web writes for its props. A sheet is react-native-web's Modal as this app sees it: opening
 * one takes the focus, and closing it leaves the page, calls `onDismiss`, and then the page cover
 * (webModalCover.ts) gives the focus back to the control that opened it, in a microtask. Space on a focused button
 * presses that button, as the browser and react-native-web do, unless the game takes the key.
 */
import React, { createContext } from 'react';
import TestRenderer, { act, type ReactTestInstance } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { arenaHost, arenaOf } from './helpers/arena';

const page = vi.hoisted(() => ({
  os: 'web' as 'web' | 'ios',
  active: null as unknown,
  /** Open sheets: while any is open the page under them is inert (webModalCover.ts) and takes no focus. */
  covered: 0,
  /** Every focus the page saw, in order, as each element's description. */
  focused: [] as string[],
  /** Attributes set on the arena's element itself, as playSurface.ts sets its name. */
  arena: new Map<string, string>(),
}));
const viewport = vi.hoisted(() => ({ width: 390, height: 844, fontScale: 1 }));
const db = vi.hoisted(() => ({ raw: null as string | null }));

vi.mock('../src/state/storage', () => ({
  storage: { get: async () => db.raw, set: async (raw: string) => { db.raw = raw; }, preserve: async () => {} },
}));
vi.mock('../src/ui/fonts', () => ({ useNunitoLoaded: () => true }));
vi.mock('react-native', async () => {
  const { useEffect, useRef, createElement } = await import('react');
  class Value {
    stop = () => {};
    constructor(public value: number) {}
    setValue(value: number) { this.stop(); this.value = value; }
    stopAnimation() {}
    interpolate() { return this; }
  }
  /**
   * react-native-web's Modal, as far as focus goes. Opening takes the focus into the sheet and makes the page under it
   * inert. Closing leaves the page (the focus falls to the body) and calls `onDismiss`; then, in a microtask, the page
   * cover lifts and gives the focus back to the opener if nothing else has it.
   */
  function Modal({ visible, onDismiss, onRequestClose, children }: { visible: boolean; onDismiss?: () => void; onRequestClose?: () => void; children?: React.ReactNode }) {
    const was = useRef(false), opener = useRef<unknown>(null);
    useEffect(() => {
      if (visible && !was.current) {
        opener.current = page.active;
        page.covered += 1;
        page.active = { describe: () => 'the sheet', closest: () => null, isConnected: true };
      } else if (!visible && was.current) {
        page.active = null;
        onDismiss?.();
        const back = opener.current as { focus?: () => void } | null;
        queueMicrotask(() => { page.covered -= 1; if (!page.covered && page.active === null) back?.focus?.(); });
      }
      was.current = visible;
    }, [visible, onDismiss]);
    return visible ? createElement('Modal', { onRequestClose }, children) : null;
  }
  return {
    View: 'View', Image: 'Image', Text: 'Text', TextInput: 'TextInput', ScrollView: 'ScrollView', Switch: 'Switch', Pressable: 'Pressable',
    Modal,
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
    Platform: { get OS() { return page.os; }, select: (o: Record<string, unknown>) => o[page.os] ?? o.default },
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
// Canoe Cargo's surface is drawn under a gesture detector, which plays no part in focus.
vi.mock('react-native-gesture-handler', () => {
  const chain: object = new Proxy({}, { get: () => () => chain });
  return { Gesture: chain, GestureDetector: ({ children }: { children: React.ReactNode }) => children };
});
vi.mock('react-native-worklets', () => ({ scheduleOnRN: () => {} }));
vi.mock('expo-router', () => { const navigation = { setOptions() {} }; return { router: { replace: vi.fn(), push: vi.fn() }, useNavigation: () => navigation }; });
// Settings' links and backups play no part in focus.
vi.mock('expo-linking', () => ({ openURL: async () => {} }));
vi.mock('../src/state/backup', () => ({ exportBackup: async () => {}, importBackup: async () => {} }));
vi.mock('expo-constants', () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock('../src/components/Audio', () => ({ AudioPreferences: createContext({}), useSoundControls: () => ({ play() {}, stop() {} }) }));
vi.mock('../src/components/motion', () => ({ easeOut: 0, nativeDriver: true, useReducedMotion: () => false }));
vi.mock('../src/components/SaveStatus', () => ({ SaveStatus: () => null }));
vi.mock('../src/islander/Companion', () => ({ Companion: 'Companion' }));
vi.mock('../src/islander/active', () => ({ useActiveIslanderLook: () => 'look' }));
vi.mock('../src/personalization/LearnerChip', () => ({ LearnerChip: () => null }));
vi.mock('../src/badges/ResultCard', () => ({ BadgeResultCard: () => null }));
vi.mock('../src/arcade/PlayScene', () => ({ PlayScene: 'PlayScene' }));
// The shared lesson's stand-in starts the round as the lesson's own Play button does.
vi.mock('../src/arcade/Teaching', () => ({ Teaching: ({ onPlay }: { onPlay: () => void }) => React.createElement('LessonStandIn', { onPlay }) }));
vi.mock('../src/arcade/TreasureArt', () => ({ ChestArt: () => null }));
vi.mock('../src/arcade/audio', () => ({ useArcadeAudio: () => ({ say() {}, tone() {} }) }));
vi.mock('../src/arcade/breakClock', () => ({ markArcadePlaying() {}, arcadeBreakDue: () => false, acknowledgeArcadeBreak() {} }));
vi.mock('../src/arcade/loop', () => ({ useArcadeForeground: () => true }));
vi.mock('../src/arcade/games/fruit-bat-flight/Art', () => ({ ShellMedal: () => null }));
vi.mock('../src/islander/rig/Islander', () => ({ Islander: 'Islander', IslanderDesk: 'IslanderDesk' }));
vi.mock('../src/arcade/games/reef-builder/View', () => ({ ReefBoard: () => null }));
vi.mock('../src/arcade/games/shell-song/View', () => ({ SongBoard: () => null }));
vi.mock('../src/arcade/games/scrolling/Art', () => ({ Scenery: () => null }));
vi.mock('../src/arcade/games/scrolling/Teaching', () => ({ Rehearsal: () => null }));
vi.mock('../src/arcade/games/scrolling/Board', () => ({ ScrollBoard: () => null }));
vi.mock('../src/arcade/games/grid/Art', () => ({ GridBackdrop: () => null }));
vi.mock('../src/arcade/action/Art', () => ({ Scene: () => null }));
vi.mock('../src/arcade/kit3d/GLStage', () => ({ GLStage: () => null }));

const { ArcadeGameScreen } = await import('../src/arcade/ArcadeScreen');
const { arcadeGames } = await import('../src/arcade/registry');
const { arcadePlays } = await import('../src/arcade/plays');
const { StoreProvider } = await import('../src/state/Store');
const { emptySave } = await import('../src/state/validation');
const { addLearner, selectLearner } = await import('../src/learn/learners');
const { PatrolSurface } = await import('../src/arcade/games/palm-patrol/play/Surface.web');
const { BeachSurface } = await import('../src/arcade/games/beach-ball/play/Surface.web');
const { FlightSurface } = await import('../src/arcade/games/fruit-bat-flight/play/Surface.web');
const { CargoSurface } = await import('../src/arcade/games/canoe-cargo/play/Surface');
const patrolKeys = await import('../src/arcade/games/palm-patrol/play/keys');
const beachKeys = await import('../src/arcade/games/beach-ball/play/keys');
const flightKeys = await import('../src/arcade/games/fruit-bat-flight/play/keys');
const cargoKeys = await import('../src/arcade/games/canoe-cargo/play/keys');

type Id = 'palm-patrol' | 'beach-ball' | 'fruit-bat-flight' | 'canoe-cargo';
const SHEET_MS = 320;
let root: ReturnType<typeof TestRenderer.create> | undefined;

// ---- The page: drawn host nodes, with the attributes react-native-web writes for their props. ----

const kebab = (s: string) => s.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`);
function attributes(node: ReactTestInstance): Map<string, string> {
  const p = node.props as Record<string, unknown>, a = new Map<string, string>();
  for (const [k, v] of Object.entries(p)) if (v != null && v !== false && (k.startsWith('data-') || k.startsWith('aria-') || k === 'role')) a.set(k, String(v));
  if (typeof p.testID === 'string') a.set('data-testid', p.testID);
  const role = p.role ?? p.accessibilityRole;
  if (typeof role === 'string') a.set('role', role);
  if (typeof p.accessibilityLabel === 'string') a.set('aria-label', p.accessibilityLabel);
  if (p.dataSet) for (const [k, v] of Object.entries(p.dataSet as object)) a.set(`data-${kebab(k)}`, String(v));
  if (p.testID === 'arcade-arena') for (const [k, v] of page.arena) a.set(k, v);
  return a;
}
/** A CSS selector list of the kinds the games' keys use: a tag, `[name]`, `[name="value"]` and `:not([...])`. */
function matches(node: ReactTestInstance, selectors: string): boolean {
  // A web surface's own element keeps its tag; react-native-web draws a View with the button role as a <button>, and
  // every other one as a <div>.
  const a = attributes(node), own = /^[a-z]+$/.test(String(node.type));
  const tag = own ? String(node.type) : a.get('role') === 'button' ? 'button' : 'div';
  const test = (part: string) => {
    const m = /^\[([\w-]+)(?:="([^"]*)")?\]$/.exec(part);
    if (!m) throw new Error(`Unread selector part ${part}`);
    return a.has(m[1]) && (m[2] === undefined || a.get(m[1]) === m[2]);
  };
  return selectors.split(',').map(s => s.trim()).some(sel => {
    const m = /^([a-z]+)?(.*)$/.exec(sel)!;
    if (m[1] && m[1] !== tag) return false;
    const parts = m[2].match(/:not\(\[[^\]]+\]\)|\[[^\]]+\]/g) ?? [];
    return parts.every(part => part.startsWith(':not(') ? !test(part.slice(5, -1)) : test(part));
  });
}
const inSheet = (node: ReactTestInstance) => { for (let n: ReactTestInstance | null = node; n; n = n.parent) if (String(n.type) === 'Modal') return true; return false; };
const drawn = (node: ReactTestInstance) => { try { return !!node.props; } catch { return false; } };
type El = { node: ReactTestInstance; readonly isConnected: boolean; describe(): string; closest(selector: string): El | null; focus(): void; querySelector(selector: string): El | null };
function el(node: ReactTestInstance): El {
  return {
    node,
    get isConnected() { return drawn(node); },
    describe: () => { const a = attributes(node); return a.get('data-testid') ?? a.get('aria-label') ?? String(node.type); },
    closest(selector) {
      for (let n: ReactTestInstance | null = node; n; n = n.parent) if (typeof n.type === 'string' && matches(n, selector)) return el(n);
      return null;
    },
    // An element that has left the page takes no focus.
    focus() { if (!drawn(node) || (page.covered && !inSheet(node))) return; page.active = this; page.focused.push(this.describe()); },
    querySelector(selector) {
      const found = node.findAll(n => n !== node && typeof n.type === 'string' && matches(n, selector));
      return found[0] ? el(found[0]) : null;
    },
  };
}
const active = () => page.active as El | null;
/** The arena's ref is its drawn node: react-native-web's View ref is the element itself. */
const createNodeMock = (element: React.ReactElement<{ testID?: string }>) => {
  if (element.props.testID !== 'arcade-arena') return { scrollTo() {} };
  const arena = () => el(root!.root.findAll(n => n.props.testID === 'arcade-arena' && typeof n.type === 'string')[0]);
  return {
    focus: () => arena().focus(),
    querySelector: (s: string) => arena().querySelector(s),
    setAttribute: (name: string, value: string) => { page.arena.set(name, value); },
    removeAttribute: (name: string) => { page.arena.delete(name); },
  };
};
/** The page's focus as the browser reports it: the focused element, or the body when none has it. */
const body = { describe: () => 'body', closest: () => null, isConnected: true };
const documentStandIn = { get activeElement() { return page.active ?? body; }, body };

// ---- The screen and the round. ----

const textOf = (n: ReactTestInstance): string => n.children.map(c => (typeof c === 'string' ? c : textOf(c))).join('');
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const host = (test: (n: ReactTestInstance) => boolean) => root!.root.findAll(n => typeof n.type === 'string' && test(n));
function button(words: RegExp) {
  const found = host(n => typeof n.props.onPress === 'function' && !n.props.disabled && words.test(textOf(n)));
  expect(found.length, String(words)).toBeGreaterThan(0);
  return found[0];
}
/**
 * The page's tab stops in order, as react-native-web draws them: a host with a role a key presses, or a pressable,
 * is one (a <button> or a tabIndex 0 element), and so is anything with tabIndex 0; tabIndex -1 never is.
 */
const TAB_ROLES = new Set(['button', 'link', 'switch', 'checkbox', 'tab', 'menuitem']);
function tabStops() {
  return host(n => {
    const p = n.props as Record<string, unknown>;
    if (p.tabIndex === -1 || p.disabled) return false;
    return p.tabIndex === 0 || String(n.type) === 'Pressable' || TAB_ROLES.has(String(p.role ?? p.accessibilityRole));
  });
}
/** Shift+Tab: the tab stop before the focused element. */
function shiftTab() {
  const stops = tabStops(), at = stops.indexOf(active()!.node);
  expect(at, 'the focused element is a tab stop').toBeGreaterThan(0);
  return stops[at - 1];
}
/** Every name a screen reader hears from the element up to and including the arena. */
function namesUpToArena(node: ReactTestInstance) {
  const names: string[] = [];
  for (let n: ReactTestInstance | null = node; n; n = n.parent) {
    if (typeof n.type !== 'string') continue;
    const label = attributes(n).get('aria-label');
    if (label) names.push(label);
    if (n.props.testID === 'arcade-arena') break;
  }
  return names;
}
const labelled = (label: string) => host(n => n.props.accessibilityLabel === label)[0];
const pauseShown = () => host(n => String(n.type) === 'Modal').some(n => textOf(n).includes('Your game is paused'));
/** A mouse press on a control: the browser focuses it first, unless a mousedown listener prevents that. */
async function click(node: ReactTestInstance, keepFocus?: (e: { target: El; preventDefault(): void }) => void) {
  let prevented = false;
  keepFocus?.({ target: el(node), preventDefault: () => { prevented = true; } });
  if (!prevented) el(node).focus();
  await act(async () => { node.props.onPress(); });
}

/** What Space does on the focused element: the game's, by its own key rule, or else a press of a focused button. */
const takesSpace: Record<Id, (target: El | null) => boolean> = {
  'palm-patrol': t => patrolKeys.patrolKey('Space', t)?.kind === 'toss',
  'beach-ball': t => beachKeys.beachKey('Space', t, 'solo')?.kind === 'resume',
  'fruit-bat-flight': t => flightKeys.liftKey('Space', t),
  // Canoe's board reads every key through handleCargoKey, here in a falling round.
  'canoe-cargo': t => cargoKeys.handleCargoKey(
    { state: { pause: 'none', phase: 'fall' }, wake() {} } as never,
    { down() {}, up() {}, holding: () => false, releaseAll() {}, escape: false } as never,
    undefined,
    { type: 'keydown', key: ' ', code: 'Space', repeat: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault() {}, target: t ?? undefined },
  ),
};
async function space(id: Id) {
  const target = active(), ours = takesSpace[id](target);
  const pressable = target?.closest('[role="button"]')?.node;
  if (!ours && typeof pressable?.props.onPress === 'function') await act(async () => { pressable.props.onPress(); });
  return ours;
}

const noop = () => {};
/** Each game's own web play surface, the one its real board draws; a 2D board draws none. */
const surfaces: Record<Id, () => React.ReactElement> = {
  'palm-patrol': () => <PatrolSurface active label="Palm Patrol play area" down={noop} move={noop} up={noop} cancel={noop} tap={noop} slide={noop}/>,
  'beach-ball': () => <BeachSurface active label="Beach Ball play area" down={noop} move={noop} up={noop} cancel={noop} tap={noop} slide={noop}/>,
  'fruit-bat-flight': () => <FlightSurface active label="Fruit Bat Flight. Double-tap to lift." tap={noop}/>,
  'canoe-cargo': () => <CargoSurface active cell={10} label="Canoe Cargo play area" top={0} begin={noop} slide={noop} pull={noop} flick={noop} tap={noop} lift={noop}/>,
};
type Swapped = { Board: unknown; Teach?: unknown; PauseExtra?: unknown };
const real = new Map<Id, Swapped>();
for (const id of Object.keys(surfaces) as Id[]) { const { Board, Teach, PauseExtra } = arcadePlays[id]; real.set(id, { Board, Teach, PauseExtra }); }
function standIn(id: Id, withSurface: boolean) {
  // The board draws only its surface; "Show me" is the shared lesson's stand-in, whose Play starts the round; and the
  // Pause sheet leaves out the test builds' frame meter.
  Object.assign(arcadePlays[id], { Board: () => <div data-testid={`${id}-board`}>{withSurface ? surfaces[id]() : null}</div>, Teach: undefined, PauseExtra: undefined });
}

async function playing(id: Id, level = 'w1-1', withSurface = true) {
  standIn(id, withSurface);
  const game = arcadeGames.find(g => g.id === id)!;
  await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeGameScreen game={game}/></StoreProvider>, { createNodeMock: arenaHost(() => arenaOf(viewport, { top: 47, bottom: 34, left: 0, right: 0 }), createNodeMock) }); });
  const world = level.split('-')[0];
  if (world !== 'w1') await act(async () => { button(new RegExp(`^World ${world.slice(1)}$`)).props.onPress(); });
  await act(async () => { host(n => n.props.testID === `level-${level}` && typeof n.props.onPress === 'function')[0].props.onPress(); });
  await act(async () => { button(/Show me & play/).props.onPress(); });
  await act(async () => { root!.root.findByType('LessonStandIn' as never).props.onPlay(); });
  await wait(SHEET_MS);
  expect(host(n => n.props['data-testid'] === `${id}-board`)).toHaveLength(1);
}
async function pause(id: Id) {
  await click(labelled('Pause'), id === 'canoe-cargo' ? e => { cargoKeys.keepKeysOnGame(e, active()); } : undefined);
  await wait(SHEET_MS);
  expect(pauseShown()).toBe(true);
}
const closings = {
  Resume: async () => { await click(button(/^Resume play$/)); },
  Close: async () => { await click(labelled('Close Your game is paused')); },
  // The Modal's own Escape (react-native-web closes it on Escape's keyup), which is the sheet's onClose.
  Escape: async () => { await act(async () => { host(n => String(n.type) === 'Modal' && textOf(n).includes('Your game is paused'))[0].props.onRequestClose(); }); },
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  vi.stubGlobal('__DEV__', false);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(page, { os: 'web', active: null, covered: 0, focused: [], arena: new Map() });
  vi.stubGlobal('document', documentStandIn);
  db.raw = JSON.stringify({ ...emptySave(), learning: selectLearner(addLearner(undefined, 'Tester', 'tester'), 'tester') });
});
afterEach(async () => {
  try {
    if (root) await act(async () => { root!.unmount(); });
  } finally {
    root = undefined;
    for (const [id, own] of real) Object.assign(arcadePlays[id], own);
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});

describe('on the web, Space after Pause closes back into play plays the game', () => {
  const surfaceIds: Record<Id, string> = { 'palm-patrol': 'patrol-touch', 'beach-ball': 'beach-touch', 'fruit-bat-flight': 'flight3d-touch', 'canoe-cargo': 'cargo3d-touch' };
  for (const id of ['palm-patrol', 'beach-ball', 'fruit-bat-flight'] as const) for (const [how, close] of Object.entries(closings)) {
    it(`${id}: after ${how}, Space is the game's and Pause stays shut`, async () => {
      await playing(id);
      await pause(id);
      // Before: the Pause button had the focus, as a mouse press leaves it.
      expect(page.focused[0]).toBe('Pause');
      await close();
      await wait(SHEET_MS);
      expect(pauseShown()).toBe(false);
      // The sheet and the page cover give the focus back to Pause first; the sheet's return target then moves it on.
      expect(active()?.describe()).toBe(surfaceIds[id]);
      expect(page.focused.slice(-2)).toEqual(['Pause', surfaceIds[id]]);
      // The surface is the game's own, labelled, and no game's keys treat it as a button.
      expect(active()?.closest('[data-play-surface]')).not.toBeNull();
      expect(attributes(active()!.node).get('aria-label')).toBeTruthy();
      // Named once: the arena around the surface stays unnamed.
      expect(namesUpToArena(active()!.node)).toEqual([attributes(active()!.node).get('aria-label')]);
      // It is a tab stop, and Shift+Tab from it reaches Pause.
      expect(shiftTab().props.accessibilityLabel).toBe('Pause');
      expect(await space(id)).toBe(true);
      await wait(SHEET_MS);
      expect(pauseShown()).toBe(false);
      // Twice, as a held game would see it: nothing moved the focus since.
      expect(await space(id)).toBe(true);
      expect(pauseShown()).toBe(false);
    });
  }

  it('canoe-cargo is unchanged: its mousedown guard keeps the focus off Pause, and Space after Resume is the game\'s', async () => {
    await playing('canoe-cargo');
    await pause('canoe-cargo');
    // The guard stopped the press from focusing Pause, so the sheet had no opener to give the focus back to.
    expect(page.focused).toEqual([]);
    await closings.Resume();
    await wait(SHEET_MS);
    expect(active()?.describe()).toBe('cargo3d-touch');
    expect(await space('canoe-cargo')).toBe(true);
    expect(pauseShown()).toBe(false);
  });

  it('a level its 3D switch leaves in 2D: the board has no surface, so the arena takes the focus, labelled, and Space is the game\'s', async () => {
    for (const id of ['fruit-bat-flight', 'beach-ball'] as const) {
      Object.assign(page, { active: null, covered: 0, focused: [] });
      page.arena.clear();
      await playing(id, 'w2-1', false);
      // Unnamed until it takes the focus.
      expect(attributes(host(n => n.props.testID === 'arcade-arena')[0])).toEqual(new Map([['data-testid', 'arcade-arena']]));
      await pause(id);
      await closings.Escape();
      await wait(SHEET_MS);
      expect(active()?.describe()).toBe('arcade-arena');
      expect(attributes(active()!.node)).toEqual(new Map([['data-testid', 'arcade-arena'], ['role', 'group'], ['aria-label', arcadeGames.find(g => g.id === id)!.name]]));
      expect(active()!.node.props.tabIndex).toBe(-1);
      expect(await space(id)).toBe(true);
      expect(pauseShown()).toBe(false);
      await act(async () => { root!.unmount(); });
      root = undefined;
    }
  });
});

describe('the move into play gives way to the child and to the screen', () => {
  it('focus moved on purpose before the move stays where the child put it', async () => {
    await playing('palm-patrol');
    await pause('palm-patrol');
    await closings.Resume();
    // The sheet and the cover have given the focus back to Pause; before the next task, Tab moves it to Map.
    expect(active()?.describe()).toBe('Pause');
    el(labelled('Map')).focus();
    await wait(SHEET_MS);
    expect(active()?.describe()).toBe('Map');
    expect(page.focused).not.toContain('patrol-touch');
  });

  it('Pause opened again before the move gets no stray focus, and closing it another way sends none either', async () => {
    await playing('fruit-bat-flight');
    await pause('fruit-bat-flight');
    await closings.Resume();
    await click(labelled('Pause'));
    await wait(SHEET_MS);
    expect(pauseShown()).toBe(true);
    expect(active()?.describe()).toBe('the sheet');
    expect(page.focused).not.toContain('flight3d-touch');
    await click(button(/^How to play$/));
    await wait(SHEET_MS);
    expect(page.focused).not.toContain('flight3d-touch');
    expect(active()?.describe()).toBe('the sheet');
  });

  it('the screen leaving before the move is harmless: nothing is focused and nothing throws', async () => {
    await playing('beach-ball');
    await pause('beach-ball');
    await closings.Close();
    await act(async () => { root!.unmount(); });
    root = undefined;
    const before = [...page.focused];
    await wait(SHEET_MS);
    expect(page.focused).toEqual(before);
    expect(page.focused).not.toContain('beach-touch');
  });
});

describe('the Sheet itself calls a pending move off', () => {
  // A standalone web sheet over a game, with focus left on the body, so the move would go ahead if its timer ran:
  // the target is asked, and focused, only from the timer the sheet sets as it closes.
  async function standalone() {
    const { Sheet } = await import('../src/components/ui');
    const focus = vi.fn(), target = { focus } as unknown as HTMLElement, asked = vi.fn(() => target);
    const draw = (visible: boolean) => <Sheet overGame visible={visible} onClose={noop} title="A sheet" returnFocusTo={asked}><></></Sheet>;
    await act(async () => { root = TestRenderer.create(draw(true)); });
    const show = (visible: boolean) => act(async () => { root!.update(draw(visible)); });
    return { asked, focus, show };
  }

  it('closed and opened again before its move: the move never runs', async () => {
    const { asked, focus, show } = await standalone();
    await show(false);
    expect(page.active).toBeNull();
    await show(true);
    page.active = null;
    await wait(SHEET_MS);
    expect(asked).not.toHaveBeenCalled();
    expect(focus).not.toHaveBeenCalled();
  });

  it('closed and unmounted before its move: the move never runs', async () => {
    const { asked, focus, show } = await standalone();
    await show(false);
    await act(async () => { root!.unmount(); });
    root = undefined;
    expect(page.active).toBeNull();
    await wait(SHEET_MS);
    expect(asked).not.toHaveBeenCalled();
    expect(focus).not.toHaveBeenCalled();
  });

  it('closed and left alone: the move runs once (so the two above see a real timer)', async () => {
    const { asked, focus, show } = await standalone();
    await show(false);
    await wait(SHEET_MS);
    expect(asked).toHaveBeenCalledTimes(1);
    expect(focus).toHaveBeenCalledTimes(1);
  });
});

describe('every other way out of Pause keeps the sheet\'s usual return', () => {
  it('How to play: its own sheet takes the focus, and nothing sends it into the round', async () => {
    await playing('fruit-bat-flight');
    await pause('fruit-bat-flight');
    await click(button(/^How to play$/));
    await wait(SHEET_MS);
    expect(host(n => String(n.type) === 'Modal').some(n => textOf(n).includes('Show me'))).toBe(true);
    expect(active()?.describe()).toBe('the sheet');
    expect(page.focused).not.toContain('flight3d-touch');
  });

  it('Back to level map: the round is gone, and nothing is sent anywhere', async () => {
    await playing('palm-patrol');
    await pause('palm-patrol');
    await click(button(/^Back to level map$/));
    await wait(SHEET_MS);
    expect(host(n => n.props['data-testid'] === 'palm-patrol-board')).toHaveLength(0);
    expect(page.focused).not.toContain('patrol-touch');
  });
});

describe('a sheet with no return target', () => {
  it('Settings, opened from the game\'s header, gives the focus back to the button that opened it', async () => {
    const game = arcadeGames.find(g => g.id === 'fruit-bat-flight')!;
    await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeGameScreen game={game}/></StoreProvider>, { createNodeMock: arenaHost(() => arenaOf(viewport, { top: 47, bottom: 34, left: 0, right: 0 }), createNodeMock) }); });
    const opener = button(/^Settings$/);
    await click(opener);
    await wait(SHEET_MS);
    expect(host(n => String(n.type) === 'Modal').some(n => textOf(n).includes('Your little island'))).toBe(true);
    expect(active()?.describe()).toBe('the sheet');
    await click(labelled('Close Your little island'));
    await wait(SHEET_MS);
    expect(active()?.node).toBe(opener);
    expect(page.focused.at(-1)).toBe(el(opener).describe());
  });

  it('every Sheet but the Pause sheet leaves `returnFocusTo` out', async () => {
    const { readFileSync, readdirSync } = await import('node:fs');
    const { join } = await import('node:path');
    const { fileURLToPath } = await import('node:url');
    const src = fileURLToPath(new URL('../src', import.meta.url)), uses: string[] = [];
    for (const entry of readdirSync(src, { recursive: true, withFileTypes: true })) {
      if (!entry.isFile() || !/\.[jt]sx?$/.test(entry.name)) continue;
      const path = join(entry.parentPath, entry.name), count = (readFileSync(path, 'utf8').match(/returnFocusTo=/g) ?? []).length;
      for (let i = 0; i < count; i++) uses.push(path.slice(src.length + 1));
    }
    expect(uses).toEqual(['arcade/ArcadeScreen.tsx']);
  });
});

describe('native is unchanged', () => {
  it('on iOS the Pause sheet has no return target and the arena is neither focusable nor labelled', async () => {
    page.os = 'ios';
    await playing('fruit-bat-flight');
    const { Sheet } = await import('../src/components/ui');
    await click(labelled('Pause'));
    await wait(SHEET_MS);
    const sheet = root!.root.findAllByType(Sheet).find(s => s.props.title === 'Your game is paused')!;
    expect(sheet.props.visible).toBe(true);
    expect(sheet.props.returnFocusTo).toBeUndefined();
    const arena = host(n => n.props.testID === 'arcade-arena')[0];
    expect(arena.props.tabIndex).toBeUndefined();
    expect(arena.props.role).toBeUndefined();
    expect(arena.props.accessibilityLabel).toBeUndefined();
    const before = page.focused.length;
    await act(async () => { button(/^Resume play$/).props.onPress(); });
    await wait(SHEET_MS);
    // Drawn in the screen on iOS, the sheet is no Modal: nothing on the page moves.
    expect(page.focused.length).toBe(before);
    expect(host(n => n.props.testID === 'sheet-over-game')).toHaveLength(0);
  });
});
