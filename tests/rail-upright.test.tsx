/**
 * p1.11 (issue #220): Rail Parade holds phones upright (spec: Phone orientation). While any world plays
 * the 3D parade, opening Rail Parade on a phone locks it to upright portrait for the whole screen, and
 * leaving the screen, however the player leaves, gives back the app's default rotation. iPads and the web
 * never lock, no other game locks, and with the switch empty no orientation code runs. A refused lock or
 * unlock is ignored. The orientation module is a stand-in for this file only; the screen, the play table
 * and Rail Parade's lock are the app's own.
 */
import React, { createContext } from 'react';
import TestRenderer, { act, type ReactTestInstance } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StoreProvider } from '../src/state/Store';
import { ArcadeGameScreen } from '../src/arcade/ArcadeScreen';
import { arcadePlays } from '../src/arcade/plays';
import { arcadeGames } from '../src/arcade/registry';
import { RAIL_3D } from '../src/arcade/games/rail-parade/play/choose';
import { emptySave } from '../src/state/validation';
import { addLearner, selectLearner } from '../src/learn/learners';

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
vi.mock('../src/arcade/games/canoe-cargo/Art', () => ({ CargoScene: () => null }));
vi.mock('../src/arcade/games/canoe-cargo/View', () => ({ CargoBoard: () => null }));
vi.mock('../src/arcade/games/scrolling/Art', () => ({ Scenery: () => null }));
vi.mock('../src/arcade/games/scrolling/Teaching', () => ({ Rehearsal: () => null }));
vi.mock('../src/arcade/games/scrolling/Board', () => ({ ScrollBoard: () => null }));
vi.mock('../src/arcade/games/rail-parade/View', () => ({ RailBoard: () => React.createElement('rail-board') }));
vi.mock('../src/arcade/games/rail-parade/play/Board', () => ({ ParadeBoard: () => React.createElement('parade-board') }));
vi.mock('../src/arcade/games/rail-parade/play/PauseMeter', () => ({ RailPauseMeter: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/Board', () => ({ CrossingBoard: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseMeter', () => ({ CrossingPauseMeter: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseExtra', () => ({ CrossingPauseExtra: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/ShowMe', () => ({ CrossingLesson: () => null }));
vi.mock('../src/arcade/games/grid/Art', () => ({ GridBackdrop: () => null }));
vi.mock('../src/arcade/games/grid/Teaching', () => ({ GridTeaching: () => null }));
vi.mock('../src/arcade/action/Art', () => ({ Scene: () => null }));
vi.mock('../src/arcade/action/Teaching', () => ({ Demo: () => null, actionInstruction: () => 'Goal' }));
vi.mock('../src/arcade/action/Playfield', () => ({ BeachBoard: () => null, PalmBoard: () => null }));

const PORTRAIT_UP = 'lock 3';
const rail = arcadeGames.find((g) => g.id === 'rail-parade')!;
const served = RAIL_3D as Set<string>, shipped = [...served];
const settle = () => act(async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); });

let root: TestRenderer.ReactTestRenderer | undefined;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); vi.stubGlobal('__DEV__', false);
  db.raw = JSON.stringify({ ...emptySave(), learning: selectLearner(addLearner(undefined, 'Tester', 'tester'), 'tester') });
  Object.assign(device, { os: 'ios', isPad: false, screen: { width: 390, height: 844 } });
  Object.assign(viewport, { width: 390, height: 844, fontScale: 1 });
  Object.assign(orient, { calls: [], rejectLock: false, rejectUnlock: false });
});
afterEach(async () => {
  if (root) await act(async () => { root!.unmount(); });
  root = undefined;
  served.clear(); for (const w of shipped) served.add(w);
  vi.unstubAllGlobals();
});

const press = (label: string) => root!.root.findAllByType('button').find((n) => n.children.includes(label))!.props.onClick();
const labelled = (label: string) => root!.root.findAll((n) => String(n.type) === 'PressableScale' && n.props.accessibilityLabel === label)[0] as ReactTestInstance | undefined;
const buttonText = (text: string) => root!.root.findAll((n) => String(n.type) === 'Button' && n.props.children === text)[0] as ReactTestInstance | undefined;
const boards = () => root!.root.findAll((n) => String(n.type) === 'rail-board' || String(n.type) === 'parade-board');

async function open(game = rail) {
  await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeGameScreen game={game}/></StoreProvider>); });
  await settle();
}
/** From the level map into a round of this level. */
async function play(id: 'w1-1' | 'w2-1') {
  await act(async () => { press(`Choose ${id}`); });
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

describe('Rail Parade on an iPhone, as it ships with every mode on', () => {
  it('locks upright as soon as the screen opens, before any round, and holds it through the map, the card, the rounds and Pause', async () => {
    expect([...RAIL_3D]).toEqual(['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless']);
    await open();
    expect(orient.calls).toEqual([PORTRAIT_UP]);
    // World 2 stays upright too, so the phone never flips between levels.
    await play('w2-1');
    await act(async () => { labelled('Pause')!.props.onPress(); });
    expect(root!.root.findAll((n) => String(n.type) === 'sheet').length).toBeGreaterThan(0);
    await act(async () => { buttonText('Back to level map')!.props.onPress(); });
    await settle();
    expect(boards()).toHaveLength(0);
    await play('w1-1');
    expect(orient.calls).toEqual([PORTRAIT_UP]);
  });

  it('gives back the app\'s default rotation when the player leaves mid-round', async () => {
    await open();
    await play('w1-1');
    await leave();
    expect(orient.calls).toEqual([PORTRAIT_UP, 'unlock']);
  });

  it('gives back the app\'s default rotation when the player leaves from the Pause sheet', async () => {
    await open();
    await play('w2-1');
    await act(async () => { labelled('Pause')!.props.onPress(); });
    expect(root!.root.findAll((n) => String(n.type) === 'sheet').length).toBeGreaterThan(0);
    await leave();
    expect(orient.calls).toEqual([PORTRAIT_UP, 'unlock']);
  });

  it('keeps the round as it is when the screen turns: no new lock, no unlock and no new board', async () => {
    await open();
    await play('w1-1');
    const board = boards()[0];
    const turn = async () => {
      for (const [width, height] of [[844, 390], [390, 844]]) {
        Object.assign(viewport, { width, height });
        await act(async () => { root!.update(<StoreProvider><ArcadeGameScreen game={rail}/></StoreProvider>); });
        await settle();
      }
    };
    // Turned while the round waits for the first swipe, then again while it is paused.
    await turn();
    expect(boards()[0]).toBe(board);
    await act(async () => { labelled('Pause')!.props.onPress(); });
    await turn();
    expect(boards()[0]).toBe(board);
    expect(orient.calls).toEqual([PORTRAIT_UP]);
  });

  it('ignores a refused lock and a refused unlock, and shows nothing', async () => {
    Object.assign(orient, { rejectLock: true, rejectUnlock: true });
    await open();
    await play('w1-1');
    await leave();
    // Both were asked for and both refused; the rejections were swallowed, so the test run sees no error.
    expect(orient.calls).toEqual([PORTRAIT_UP, 'unlock']);
  });
});

describe('where Rail Parade never locks', () => {
  it('never locks an iPad', async () => {
    device.isPad = true;
    await open();
    await play('w1-1');
    await leave();
    expect(orient.calls).toEqual([]);
  });

  it('never locks on the web', async () => {
    device.os = 'web';
    await open();
    await play('w1-1');
    await leave();
    expect(orient.calls).toEqual([]);
  });

  it('runs no orientation code with the switch empty', async () => {
    served.clear();
    await open();
    await play('w1-1');
    await leave();
    expect(orient.calls).toEqual([]);
    expect(arcadePlays['rail-parade'].lockUpright!()).toBeUndefined();
    // Whether the module loads at all is proved on a fresh module graph below ("loads nothing with the switch empty").
  });

  it('makes no lock or unlock for any other game, and no other game asks for one', async () => {
    for (const game of arcadeGames.filter((g) => g.id !== 'rail-parade')) {
      expect(arcadePlays[game.id].lockUpright, game.id).toBeUndefined();
      await open(game);
      await leave();
    }
    expect(orient.calls).toEqual([]);
  });
});

describe('Rail Parade\'s lock on its own', () => {
  async function fresh() {
    vi.resetModules();
    const choose = await import('../src/arcade/games/rail-parade/play/choose');
    const upright = await import('../src/arcade/games/rail-parade/play/upright');
    return { set: choose.RAIL_3D as Set<string>, upright };
  }

  it('locks an Android phone and leaves an Android tablet alone', async () => {
    const { upright } = await fresh();
    device.os = 'android';
    // A phone held either way round is a phone; Android's tablet line is a shortest side of 600 dp.
    for (const screen of [{ width: 393, height: 852 }, { width: 852, height: 393 }, { width: 599, height: 960 }]) {
      device.screen = screen;
      expect(upright.holdsUpright(), JSON.stringify(screen)).toBe(true);
    }
    device.screen = { width: 393, height: 852 };
    const unlock = upright.lockRailUpright()!;
    await settle();
    unlock();
    await settle();
    expect(orient.calls).toEqual([PORTRAIT_UP, 'unlock']);
    for (const screen of [{ width: 600, height: 960 }, { width: 1280, height: 800 }]) {
      device.screen = screen;
      expect(upright.holdsUpright(), JSON.stringify(screen)).toBe(false);
      expect(upright.lockRailUpright()).toBeUndefined();
    }
  });

  it('loads nothing with the switch empty, even on a phone', async () => {
    const { set, upright } = await fresh();
    set.clear();
    const before = orient.loaded;
    expect(upright.holdsUpright()).toBe(false);
    expect(upright.lockRailUpright()).toBeUndefined();
    await settle();
    expect(orient.loaded).toBe(before);
    expect(orient.calls).toEqual([]);
  });

  it('does not lock when the screen closes before the module is ready, and still restores rotation', async () => {
    const { upright } = await fresh();
    const unlock = upright.lockRailUpright()!;
    unlock();
    await settle();
    expect(orient.calls).toEqual(['unlock']);
  });

  it('keeps rotating where the module cannot load at all', async () => {
    vi.doMock('expo-screen-orientation', () => { throw new Error("Cannot find native module 'ExpoScreenOrientation'"); });
    try {
      const { upright } = await fresh();
      const unlock = upright.lockRailUpright()!;
      await settle();
      unlock();
      await settle();
      expect(orient.calls).toEqual([]);
    } finally {
      vi.doMock('expo-screen-orientation', orientationModule);
    }
  });

  it('never fails the screen when the platform cannot be read', async () => {
    const { upright } = await fresh();
    Object.defineProperty(device, 'os', { configurable: true, get() { throw new Error('no platform'); } });
    try {
      expect(upright.lockRailUpright()).toBeUndefined();
    } finally {
      Object.defineProperty(device, 'os', { configurable: true, writable: true, enumerable: true, value: 'ios' });
    }
  });
});
