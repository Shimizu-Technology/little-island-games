/**
 * splash p1.03 (issue #471): a play entry can ask the shared screen to hold a phone sideways (spec: Room for new
 * arcade games, "a shared way to hold a phone sideways"). Copied from tests/rail-upright.test.tsx, which stays as it
 * is. On a phone the screen locks sideways, either way round, while the game is open; nothing locks on an iPad or
 * the web; closing the game gives back the app's own rotation; a refused lock is ignored. An entry asks for at most
 * one hold, upright or sideways. The orientation module is a stand-in for this file only; the screen, the play table
 * and the hold are the app's own, with a World-1-first test entry (tests/helpers/world-one-first.ts) asking for it.
 */
import React, { createContext } from 'react';
import TestRenderer, { act, type ReactTestInstance } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StoreProvider } from '../src/state/Store';
import { ArcadeGameScreen } from '../src/arcade/ArcadeScreen';
import { arcadePlays, type ArcadePlay } from '../src/arcade/plays';
import { arcadeGames } from '../src/arcade/registry';
import { lockSideways } from '../src/arcade/hold';
import { lockRailUpright } from '../src/arcade/games/rail-parade/play/upright';
import { lockOrderUpright } from '../src/arcade/games/tall-order/play/upright';
import { emptySave } from '../src/state/validation';
import { addLearner, selectLearner } from '../src/learn/learners';
import { dressWorldOneFirst, WORLD_ONE_FIRST_BOARD, WORLD_ONE_FIRST_ID } from './helpers/world-one-first';

/** The device the app runs on: its platform, whether an iPhone is an iPad, and the screen in points. */
const device = vi.hoisted(() => ({ os: 'ios' as 'ios' | 'android' | 'web', isPad: false, screen: { width: 390, height: 844 } }));
const viewport = vi.hoisted(() => ({ width: 390, height: 844, fontScale: 1 }));
/** What reached the orientation module: whether it loaded at all, and every lock and unlock, in order. */
const orient = vi.hoisted(() => ({ loaded: 0, calls: [] as string[], rejectLock: false, rejectUnlock: false }));
const db = vi.hoisted(() => ({ raw: null as string | null }));

/** The orientation module's stand-in: it records each lock and unlock, and refuses them when a test asks. */
const orientationModule = vi.hoisted(() => () => {
  orient.loaded++;
  const OrientationLock = { DEFAULT: 0, ALL: 1, PORTRAIT: 2, PORTRAIT_UP: 3, PORTRAIT_DOWN: 4, LANDSCAPE: 5, LANDSCAPE_LEFT: 6, LANDSCAPE_RIGHT: 7, OTHER: 8, UNKNOWN: 9 };
  return {
    OrientationLock,
    lockAsync: async (lock: number) => { orient.calls.push(`lock ${lock}`); if (orient.rejectLock) throw new Error('lock refused'); },
    unlockAsync: async () => { orient.calls.push('unlock'); if (orient.rejectUnlock) throw new Error('unlock refused'); },
  };
});
// The arcade screen reads Reduce Motion and the screen reader for its result card's entrance.
vi.mock('../src/components/motion', () => ({ easeOut: 0, nativeDriver: false, useReducedMotion: () => false }));
vi.mock('../src/components/screenReader', () => ({ useScreenReader: () => false, announce() {} }));
vi.mock('../src/arcade/games/canoe-cargo/play/Backdrop', () => ({ CargoScene: () => null }));
vi.mock('expo-screen-orientation', orientationModule);
vi.mock('react-native', () => ({
  View: 'View', TextInput: 'TextInput', ScrollView: 'ScrollView',
  useWindowDimensions: () => viewport,
  AppState: { addEventListener: () => ({ remove() {} }) },
  Platform: { get OS() { return device.os; }, get isPad() { return device.os === 'ios' && device.isPad; }, select: (o: Record<string, unknown>) => o[device.os] ?? o.default },
  Dimensions: { get: () => device.screen },
}));
vi.mock('../src/state/storage', () => ({ storage: { get: async () => db.raw, set: async (raw: string) => { db.raw = raw; }, preserve: async () => {} } }));
vi.mock('../src/ui/fonts', () => ({ useNunitoLoaded: () => false }));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }) }));
vi.mock('react-native-svg', () => ({ default: 'Svg', Rect: 'Rect' }));
vi.mock('expo-router', () => { const navigation = { setOptions() {} }; return { router: { replace() {} }, useNavigation: () => navigation }; });
vi.mock('../src/components/readerFocus', () => ({ sendReaderTo() {} }));
vi.mock('../src/atmosphere/GlobalWeatherLayer', () => ({ GlobalWeatherLayer: () => null }));
vi.mock('../src/atmosphere/AtmosphereHeader', () => ({ AtmosphereHeader: () => null }));
vi.mock('../src/components/Audio', () => ({ AudioPreferences: createContext({}) }));
vi.mock('../src/components/ui', () => ({ Button: 'Button', Chip: 'Chip', Copy: 'Copy', Heading: 'Heading', IconButton: 'IconButton', PressableScale: 'PressableScale', ToggleRow: 'ToggleRow', styles: {}, Sheet: ({ visible, title, children }: { visible: boolean; title?: string; children: React.ReactNode }) => visible ? React.createElement('sheet', { title }, children) : null }));
vi.mock('../src/badges/ResultCard', () => ({ BadgeResultCard: () => null }));
vi.mock('../src/islander/Companion', () => ({ Companion: () => null }));
vi.mock('../src/personalization/LearnerChip', () => ({ LearnerChip: () => null }));
vi.mock('../src/arcade/games/fruit-bat-flight/Art', () => ({ ShellMedal: () => null }));
vi.mock('../src/arcade/FamilySetup', () => ({ FamilySetup: () => null }));
vi.mock('../src/arcade/PlayScene', () => ({ PlayScene: () => null }));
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
vi.mock('../src/arcade/LevelMap', () => ({ LevelMap: ({ onLevel }: { onLevel: (id: string) => void }) => <>
  <button onClick={() => onLevel('w1-1')}>Choose w1-1</button>
  <button onClick={() => onLevel('w2-1')}>Choose w2-1</button>
</> }));
// The real play table, with its boards and pictures stubbed so Node never loads a renderer.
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

const SIDEWAYS = 'lock 5', PORTRAIT_UP = 'lock 3';
const held = arcadeGames.find((g) => g.id === WORLD_ONE_FIRST_ID)!;
const rail = arcadeGames.find((g) => g.id === 'rail-parade')!;
const settle = () => act(async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); });

let root: TestRenderer.ReactTestRenderer | undefined;
let undress: (() => void) | undefined;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); vi.stubGlobal('__DEV__', false);
  db.raw = JSON.stringify({ ...emptySave(), learning: selectLearner(addLearner(undefined, 'Tester', 'tester'), 'tester') });
  Object.assign(device, { os: 'ios', isPad: false, screen: { width: 390, height: 844 } });
  Object.assign(viewport, { width: 390, height: 844, fontScale: 1 });
  Object.assign(orient, { calls: [], rejectLock: false, rejectUnlock: false });
  // The test entry: a World-1-first game that asks for the sideways hold.
  undress = dressWorldOneFirst(arcadePlays, WORLD_ONE_FIRST_ID, { lockSideways });
});
afterEach(async () => {
  if (root) await act(async () => { root!.unmount(); });
  root = undefined;
  undress?.();
  undress = undefined;
  vi.unstubAllGlobals();
});

const press = (label: string) => root!.root.findAllByType('button').find((n) => n.children.includes(label))!.props.onClick();
const labelled = (label: string) => root!.root.findAll((n) => String(n.type) === 'PressableScale' && n.props.accessibilityLabel === label)[0] as ReactTestInstance | undefined;
const buttonText = (text: string) => root!.root.findAll((n) => String(n.type) === 'Button' && n.props.children === text)[0] as ReactTestInstance | undefined;
const boards = () => root!.root.findAll((n) => String(n.type) === WORLD_ONE_FIRST_BOARD);

async function open(game = held) {
  await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeGameScreen game={game}/></StoreProvider>); });
  await settle();
}
/** From the level map into a round of World 1's first level. */
async function play() {
  await act(async () => { press('Choose w1-1'); });
  const start = buttonText('Show me & play') ?? buttonText('Let’s play');
  await act(async () => { start!.props.onPress(); });
  // The first round goes through "Show me"; once coached, "Let’s play" starts the round at once.
  if (root!.root.findAllByType('button').some((n) => n.children.includes('Teach play'))) await act(async () => { press('Teach play'); });
  await settle();
  expect(boards()).toHaveLength(1);
  expect(labelled('Pause')).toBeDefined();
}
async function leave() {
  await act(async () => { root!.unmount(); });
  root = undefined;
  await settle();
}

describe('a game held sideways on an iPhone', () => {
  it('locks sideways, either way round, as soon as the screen opens, and holds it through the map, the card, the round and Pause', async () => {
    await open();
    expect(orient.calls).toEqual([SIDEWAYS]);
    await play();
    await act(async () => { labelled('Pause')!.props.onPress(); });
    expect(root!.root.findAll((n) => String(n.type) === 'sheet').length).toBeGreaterThan(0);
    await act(async () => { buttonText('Back to level map')!.props.onPress(); });
    await settle();
    expect(boards()).toHaveLength(0);
    await play();
    expect(orient.calls).toEqual([SIDEWAYS]);
  });

  it('gives back the app\'s default rotation when the player leaves mid-round', async () => {
    await open();
    await play();
    await leave();
    expect(orient.calls).toEqual([SIDEWAYS, 'unlock']);
  });

  it('gives back the app\'s default rotation when the player leaves from the Pause sheet', async () => {
    await open();
    await play();
    await act(async () => { labelled('Pause')!.props.onPress(); });
    await leave();
    expect(orient.calls).toEqual([SIDEWAYS, 'unlock']);
  });

  it('keeps the round as it is when the screen turns: no new lock, no unlock and no new board', async () => {
    await open();
    await play();
    const board = boards()[0];
    for (const [width, height] of [[844, 390], [390, 844], [844, 390]]) {
      Object.assign(viewport, { width, height });
      await act(async () => { root!.update(<StoreProvider><ArcadeGameScreen game={held}/></StoreProvider>); });
      await settle();
    }
    expect(boards()[0]).toBe(board);
    expect(orient.calls).toEqual([SIDEWAYS]);
  });

  it('ignores a refused lock and a refused unlock, and shows nothing', async () => {
    Object.assign(orient, { rejectLock: true, rejectUnlock: true });
    await open();
    await play();
    await leave();
    // Both were asked for and both refused; the rejections were swallowed, so the test run sees no error.
    expect(orient.calls).toEqual([SIDEWAYS, 'unlock']);
  });
});

describe('where a sideways game never locks', () => {
  it('never locks an iPad', async () => {
    device.isPad = true;
    await open();
    await play();
    await leave();
    expect(orient.calls).toEqual([]);
  });

  it('never locks on the web', async () => {
    device.os = 'web';
    await open();
    await play();
    await leave();
    expect(orient.calls).toEqual([]);
  });
});

describe('one hold per entry', () => {
  /** The holds an entry asks for. */
  const holds = (play: ArcadePlay) => (['lockUpright', 'lockSideways'] as const).filter((k) => play[k] !== undefined);

  it('every entry in the play table asks for at most one hold; Rail Parade and Tall Order hold upright and Fruit Splash sideways', () => {
    undress?.();
    undress = undefined;
    for (const [id, play] of Object.entries(arcadePlays)) expect(holds(play).length, id).toBeLessThanOrEqual(1);
    expect(arcadeGames.filter((g) => holds(arcadePlays[g.id]).length).map((g) => [g.id, ...holds(arcadePlays[g.id])]).sort()).toEqual([['fruit-splash', 'lockSideways'], ['rail-parade', 'lockUpright'], ['tall-order', 'lockUpright']]);
    expect(arcadePlays['rail-parade'].lockUpright).toBe(lockRailUpright);
    // Tall Order keeps the phone upright with its own lock (tests/order-upright.test.ts).
    expect(arcadePlays['tall-order'].lockUpright).toBe(lockOrderUpright);
    // Fruit Splash, switched on (splash p1.19), holds the phone sideways with the shared hold.
    expect(arcadePlays['fruit-splash'].lockSideways).toBe(lockSideways);
  });

  it('the test entry asks for the sideways hold alone', () => {
    expect(holds(arcadePlays[WORLD_ONE_FIRST_ID])).toEqual(['lockSideways']);
  });

  it('Rail Parade still locks upright, and only upright', async () => {
    await open(rail);
    await leave();
    expect(orient.calls).toEqual([PORTRAIT_UP, 'unlock']);
  });

  it('makes no lock or unlock for any game that asks for no hold', async () => {
    for (const game of arcadeGames.filter((g) => g.id !== 'rail-parade' && g.id !== 'tall-order' && g.id !== 'fruit-splash' && g.id !== WORLD_ONE_FIRST_ID)) {
      await open(game);
      await leave();
    }
    expect(orient.calls).toEqual([]);
  });
});

describe('the sideways hold on its own', () => {
  async function fresh() {
    vi.resetModules();
    return import('../src/arcade/hold');
  }

  it('locks an Android phone held either way round and leaves an Android tablet alone', async () => {
    const hold = await fresh();
    device.os = 'android';
    for (const screen of [{ width: 393, height: 852 }, { width: 852, height: 393 }, { width: 599, height: 960 }]) {
      device.screen = screen;
      expect(hold.isPhone(), JSON.stringify(screen)).toBe(true);
    }
    device.screen = { width: 852, height: 393 };
    const unlock = hold.lockSideways()!;
    await settle();
    unlock();
    await settle();
    expect(orient.calls).toEqual([SIDEWAYS, 'unlock']);
    for (const screen of [{ width: 600, height: 960 }, { width: 1280, height: 800 }]) {
      device.screen = screen;
      expect(hold.isPhone(), JSON.stringify(screen)).toBe(false);
      expect(hold.lockSideways()).toBeUndefined();
    }
  });

  it('is the same phone test Rail Parade uses', async () => {
    const hold = await fresh();
    const upright = await import('../src/arcade/games/rail-parade/play/upright');
    expect(upright.isPhone).toBe(hold.isPhone);
  });

  it('does not lock when the screen closes before the module is ready, and still restores rotation', async () => {
    const hold = await fresh();
    const unlock = hold.lockSideways()!;
    unlock();
    await settle();
    expect(orient.calls).toEqual(['unlock']);
  });

  it('keeps rotating where the module cannot load at all', async () => {
    vi.doMock('expo-screen-orientation', () => { throw new Error("Cannot find native module 'ExpoScreenOrientation'"); });
    try {
      const hold = await fresh();
      const unlock = hold.lockSideways()!;
      await settle();
      unlock();
      await settle();
      expect(orient.calls).toEqual([]);
    } finally {
      vi.doMock('expo-screen-orientation', orientationModule);
    }
  });

  it('never fails the screen when the platform cannot be read', async () => {
    const hold = await fresh();
    Object.defineProperty(device, 'os', { configurable: true, get() { throw new Error('no platform'); } });
    try {
      expect(hold.lockSideways()).toBeUndefined();
    } finally {
      Object.defineProperty(device, 'os', { configurable: true, writable: true, enumerable: true, value: 'ios' });
    }
  });
});
