/**
 * splash p1.03 (issue #471): what the shared arcade screen reads from a play entry for a game that ships World 1
 * first (spec: Room for new arcade games, Shared checks), and that every game today keeps exactly what it had.
 * - Own weather: an entry may say it draws its own weather for a level; the shared 2D weather layer is then not drawn
 *   over that level's board. Every other game still has it, and Fruit Bat Flight's screen is as it was.
 * - Next level: it comes from the game's own level list, so after W1-8 a World-1-first game offers Play again and the
 *   map. Today's games still offer W2-1.
 * - Shelf card: it counts only the worlds the game's map shows ("0/1 worlds explored"); today's cards count seven.
 * The screen, the store and the play table are the app's own; the boards are stand-ins a test finishes, and the test
 * entry is tests/helpers/world-one-first.ts. The map itself is tests/arcade-world-one-first-map.test.tsx.
 */
import React, { createContext } from 'react';
import TestRenderer, { act, type ReactTestInstance } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StoreProvider } from '../src/state/Store';
import { ArcadeGameScreen, ArcadeLobby } from '../src/arcade/ArcadeScreen';
import { arcadePlays } from '../src/arcade/plays';
import { arcadeGames, arcadeShelfGames } from '../src/arcade/registry';
import { emptySave } from '../src/state/validation';
import { addLearner, selectLearner } from '../src/learn/learners';
import type { ArcadeGame, ArcadeLevel } from '../src/arcade/types';
import { dressWorldOneFirst, WORLD_ONE_FIRST_BOARD, WORLD_ONE_FIRST_ID } from './helpers/world-one-first';
import { isWorldOneFirst } from './helpers/game-marks';
import { REEF_3D } from '../src/arcade/games/reef-builder/play/choose';
import { orderOwnWeather } from '../src/arcade/games/tall-order/play/entry';

const viewport = vi.hoisted(() => ({ width: 390, height: 844, fontScale: 1 }));
const db = vi.hoisted(() => ({ raw: null as string | null }));
// The arcade screen reads Reduce Motion and the screen reader for its result card's entrance.
vi.mock('../src/components/motion', () => ({ easeOut: 0, nativeDriver: false, useReducedMotion: () => false }));
vi.mock('../src/components/screenReader', () => ({ useScreenReader: () => false, announce() {} }));
vi.mock('../src/arcade/games/canoe-cargo/play/Backdrop', () => ({ CargoScene: () => null }));
vi.mock('react-native', () => ({
  View: 'View', Animated: { View: 'AnimatedView', Value: class { value: number; constructor(value: number) { this.value = value; } setValue(value: number) { this.value = value; } interpolate() { return this; } }, timing: (value: { setValue(next: number): void }, config: { toValue: number }) => ({ start: () => value.setValue(config.toValue), stop: () => {} }) }, TextInput: 'TextInput', ScrollView: 'ScrollView',
  useWindowDimensions: () => viewport,
  AppState: { addEventListener: () => ({ remove() {} }) },
  Platform: { OS: 'ios', isPad: false, select: (o: Record<string, unknown>) => o.ios ?? o.default },
  Dimensions: { get: () => ({ width: 390, height: 844 }) },
}));
vi.mock('../src/state/storage', () => ({ storage: { get: async () => db.raw, set: async (raw: string) => { db.raw = raw; }, preserve: async () => {} } }));
vi.mock('../src/ui/fonts', () => ({ useNunitoLoaded: () => false }));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }) }));
vi.mock('react-native-svg', () => ({ default: 'Svg', Rect: 'Rect' }));
vi.mock('expo-router', () => { const navigation = { setOptions() {} }; return { router: { replace() {} }, useNavigation: () => navigation }; });
vi.mock('../src/components/readerFocus', () => ({ sendReaderTo() {} }));
// The shared 2D weather layer and the scene behind a round are drawn as markers, so a test sees where each is drawn.
vi.mock('../src/atmosphere/GlobalWeatherLayer', () => ({ GlobalWeatherLayer: () => React.createElement('weather-layer') }));
vi.mock('../src/atmosphere/AtmosphereHeader', () => ({ AtmosphereHeader: () => null }));
vi.mock('../src/components/Audio', () => ({ AudioPreferences: createContext({}) }));
vi.mock('../src/components/ui', () => ({ Button: 'Button', Chip: 'Chip', Copy: 'Copy', Heading: 'Heading', IconButton: 'IconButton', PressableScale: 'PressableScale', ToggleRow: 'ToggleRow', styles: {}, Sheet: ({ visible, title, children }: { visible: boolean; title?: string; children: React.ReactNode }) => visible ? React.createElement('sheet', { title }, children) : null }));
// W1-8 has dares in several games; their cards are not what this file reads.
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
// The map is a button per level this test plays; tests/arcade-world-one-first-map.test.tsx draws the real one.
vi.mock('../src/arcade/LevelMap', () => ({ LevelMap: ({ onLevel }: { onLevel: (id: string) => void }) => <>
  {['w1-1', 'w1-2', 'w1-8', 'w2-1', 'endless'].map(id => <button key={id} onClick={() => onLevel(id)}>{`Choose ${id}`}</button>)}
</> }));
// The real play table, with its boards and pictures stubbed so Node never loads a renderer.
vi.mock('../src/arcade/games/reef-builder/View', () => ({ ReefBoard: () => null }));
vi.mock('../src/arcade/games/shell-song/View', () => ({ SongBoard: () => null }));
vi.mock('../src/arcade/games/scrolling/Art', () => ({ Scenery: () => null }));
vi.mock('../src/arcade/games/scrolling/Teaching', () => ({ Rehearsal: () => null }));
vi.mock('../src/arcade/games/scrolling/Board', () => ({ ScrollBoard: () => null }));
vi.mock('../src/arcade/games/rail-parade/play/Board', () => ({ ParadeBoard: () => React.createElement('parade-board') }));
vi.mock('../src/arcade/games/rail-parade/play/PauseMeter', () => ({ RailPauseMeter: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/Board', () => ({ CrossingBoard: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseMeter', () => ({ CrossingPauseMeter: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseExtra', () => ({ CrossingPauseExtra: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/ShowMe', () => ({ CrossingLesson: () => null }));
vi.mock('../src/arcade/games/grid/Art', () => ({ GridBackdrop: () => null }));
vi.mock('../src/arcade/action/Art', () => ({ Scene: () => null }));

// Every real entry keeps all its own fields; only its board is a stand-in this file finishes.
vi.mock('../src/arcade/plays', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/arcade/plays')>();
  const board = (props: object) => React.createElement('audit-board', props);
  return { ...actual, arcadePlays: Object.fromEntries(Object.entries(actual.arcadePlays).map(([id, play]) => [id, { ...play, Board: board }])) };
});

const settle = () => act(async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); });
const textOf = (n: ReactTestInstance): string => n.children.map(c => typeof c === 'string' ? c : textOf(c)).join('');

let root: TestRenderer.ReactTestRenderer | undefined;
let undress: (() => void) | undefined;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); vi.stubGlobal('__DEV__', false);
  db.raw = JSON.stringify({ ...emptySave(), learning: selectLearner(addLearner(undefined, 'Tester', 'tester'), 'tester') });
  Object.assign(viewport, { width: 390, height: 844, fontScale: 1 });
});
afterEach(async () => {
  if (root) await act(async () => { root!.unmount(); });
  root = undefined;
  undress?.();
  undress = undefined;
  vi.unstubAllGlobals();
});

const game = (id: ArcadeGame['id']) => arcadeGames.find(g => g.id === id)!;
const press = (label: string) => root!.root.findAllByType('button').find(n => n.children.includes(label))!.props.onClick();
const labelled = (label: string) => root!.root.findAll(n => String(n.type) === 'PressableScale' && n.props.accessibilityLabel === label)[0] as ReactTestInstance | undefined;
const buttons = () => root!.root.findAll(n => String(n.type) === 'Button').map(textOf);
const buttonText = (text: string) => root!.root.findAll(n => String(n.type) === 'Button' && textOf(n) === text)[0] as ReactTestInstance | undefined;
const boards = () => root!.root.findAll(n => String(n.type) === 'audit-board' || String(n.type) === WORLD_ONE_FIRST_BOARD);
const arena = () => root!.root.findByProps({ testID: 'arcade-arena' });
const weatherInArena = () => arena().findAll(n => String(n.type) === 'weather-layer').length;
const scenes = () => root!.root.findAll(n => String(n.type) === 'play-scene').length;

async function open(g: ArcadeGame) {
  await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeGameScreen game={g}/></StoreProvider>); });
  await settle();
}
/** From the level map into a round of this level. */
async function play(id: 'w1-1' | 'w1-2' | 'w1-8' | 'w2-1' | 'endless') {
  await act(async () => { press(`Choose ${id}`); });
  const start = buttonText('Show me & play') ?? buttonText('Let’s play');
  await act(async () => { start!.props.onPress(); });
  // The first round goes through "Show me"; once coached, "Let’s play" starts the round at once.
  if (root!.root.findAllByType('button').some(n => n.children.includes('Teach play'))) await act(async () => { press('Teach play'); });
  await settle();
  expect(boards(), id).toHaveLength(1);
}
/** Finishes the round with three stars, as a cleared level. */
async function clear() {
  await act(async () => { boards()[0].props.onResult({ cleared: true, stars: 3, score: 420, detail: 'Cleared' }); });
  await settle();
}
async function backToMap() {
  await act(async () => { buttonText('Map')!.props.onPress(); });
  await settle();
}

describe('own weather', () => {
  it('a level whose board draws its own weather gets no shared 2D weather layer; its other levels keep it', async () => {
    undress = dressWorldOneFirst(arcadePlays, WORLD_ONE_FIRST_ID, { ownWeather: (level: ArcadeLevel | 'endless') => level === 'endless' || level.index === 1 });
    await open(game(WORLD_ONE_FIRST_ID));
    await play('w1-1');
    expect(weatherInArena()).toBe(0);
    // The scene behind the board is not weather: it stays.
    expect(scenes()).toBe(1);
    await clear(); await backToMap();
    await play('w1-2');
    expect(weatherInArena()).toBe(1);
    await clear(); await backToMap();
    await play('endless');
    expect(weatherInArena()).toBe(0);
  });

  it('every game today that is not Fruit Bat Flight or Tall Order still has the layer over its board, in a level and in Free Play', async () => {
    for (const g of arcadeGames.filter(g => g.id !== 'fruit-bat-flight' && g.id !== 'tall-order')) {
      if (g.id === 'reef-builder') continue;
      expect(arcadePlays[g.id].ownWeather, g.id).toBeUndefined();
      await open(g);
      await play('w1-1');
      expect(weatherInArena(), g.id).toBe(1);
      await clear(); await backToMap();
      await play('endless');
      expect(weatherInArena(), `${g.id} endless`).toBe(1);
      await act(async () => { root!.unmount(); });
      root = undefined;
    }
  });

  it('Reef with the switch empty has one shared weather layer in World 1 and Free Play', async () => {
    const worlds = REEF_3D as Set<string>;
    const saved = [...worlds];
    worlds.clear();
    vi.resetModules();
    vi.doMock('../src/arcade/games/reef-builder/play/choose', async importOriginal => ({
      ...await importOriginal<typeof import('../src/arcade/games/reef-builder/play/choose')>(), REEF_3D: worlds,
    }));
    const checkpoint = arcadePlays['reef-builder'];
    try {
      const { arcadePlays: empty } = await vi.importActual<typeof import('../src/arcade/plays')>('../src/arcade/plays');
      const reef = empty['reef-builder'];
      expect(reef.ownWeather).toBeUndefined();
      arcadePlays['reef-builder'] = { ...reef, Board: checkpoint.Board };
      await open(game('reef-builder'));
      for (const level of ['w1-1', 'endless'] as const) {
        await play(level);
        expect(weatherInArena(), level).toBe(1);
        await clear(); await backToMap();
      }
    } finally {
      arcadePlays['reef-builder'] = checkpoint;
      for (const world of saved) worlds.add(world);
      vi.doUnmock('../src/arcade/games/reef-builder/play/choose');
      vi.resetModules();
    }
  });

  it('Reef draws its weather in World 1 and Free Play and keeps shared weather in World 2', async () => {
    await open(game('reef-builder'));
    for (const [level, layers] of [['w1-1', 0], ['endless', 0], ['w2-1', 1]] as const) {
      await play(level);
      expect(weatherInArena(), level).toBe(layers);
      await clear(); await backToMap();
    }
  });
});

describe('Tall Order\'s weather', () => {
  it('draws its own weather on the 3D beach, in World 1 and Free Play, and no 2D layer over its board', async () => {
    expect(arcadePlays['tall-order'].ownWeather).toBe(orderOwnWeather);
    for (const level of [...arcadePlays['tall-order'].levels, 'endless' as const]) expect(orderOwnWeather(level), level === 'endless' ? level : level.id).toBe(true);
    await open(game('tall-order'));
    for (const id of ['w1-1', 'endless'] as const) {
      await play(id);
      expect(weatherInArena(), id).toBe(0);
      await clear(); await backToMap();
    }
  });
});

describe('Fruit Bat Flight\'s screen, as it is today', () => {
  it('draws no 2D weather layer and no scene behind its board, with its own paper buttons, in a level and in Free Play', async () => {
    const bat = game('fruit-bat-flight');
    expect(arcadePlays[bat.id].ownWeather).toBeUndefined();
    await open(bat);
    for (const id of ['w1-1', 'endless'] as const) {
      await play(id);
      expect(weatherInArena(), id).toBe(0);
      expect(scenes(), id).toBe(0);
      for (const label of ['Map', 'Pause']) expect(labelled(label)!.props.style.backgroundColor, `${id} ${label}`).toBe('#F2E6D6');
      await clear();
      // The result card's own buttons: Next level first in a level, then Fly again and the map.
      expect(buttons().filter(b => b !== 'Settings'), id).toEqual(id === 'w1-1' ? ['Next level', 'Fly again', 'Map'] : ['Fly again', 'Map']);
      await backToMap();
    }
  });

  it('keeps the shared layer for every other game while one plays, so the difference is Fruit Bat\'s alone', async () => {
    await open(game('lagoon-run'));
    await play('w1-1');
    expect(weatherInArena()).toBe(1);
    expect(scenes()).toBe(1);
    expect(labelled('Pause')!.props.style.backgroundColor).not.toBe('#F2E6D6');
  });
});

describe('next level', () => {
  it('a World-1-first game offers Play again and the map after W1-8, never a hidden level', async () => {
    undress = dressWorldOneFirst(arcadePlays);
    await open(game(WORLD_ONE_FIRST_ID));
    await play('w1-8');
    await clear();
    expect(buttonText('Next level')).toBeUndefined();
    expect(buttons()).toEqual(expect.arrayContaining(['Play again', 'Map']));
    // Play again plays W1-8 again.
    await act(async () => { buttonText('Play again')!.props.onPress(); });
    await settle();
    expect(boards()).toHaveLength(1);
    expect(boards()[0].props.level.id).toBe('w1-8');
  });

  it('a level missing from the game\'s list offers no next level, never the list\'s first', async () => {
    undress = dressWorldOneFirst(arcadePlays);
    await open(game(WORLD_ONE_FIRST_ID));
    // W2-1 is not in the World-1-first list, though the game's own lookup still finds it.
    await play('w2-1');
    expect(boards()[0].props.level.id).toBe('w2-1');
    await clear();
    expect(buttonText('Next level')).toBeUndefined();
    expect(buttons()).toEqual(expect.arrayContaining(['Play again', 'Map']));
  });

  it('a World-1-first game still offers the next World 1 level inside World 1', async () => {
    undress = dressWorldOneFirst(arcadePlays);
    await open(game(WORLD_ONE_FIRST_ID));
    await play('w1-1');
    await clear();
    await act(async () => { buttonText('Next level')!.props.onPress(); });
    await settle();
    expect(textOf(root!.root)).toContain('Level\u00a02');
  });

  it('Tall Order offers no W2-1 after W1-8: Play again and the map', async () => {
    await open(game('tall-order'));
    await play('w1-8');
    await clear();
    expect(buttonText('Next level')).toBeUndefined();
    expect(buttons()).toEqual(expect.arrayContaining(['Play again', 'Map']));
  });

  it('every game today still offers W2-1 after W1-8', async () => {
    // A World-1-first game has no World 2 yet: Tall Order's case is below.
    for (const g of arcadeGames.filter(g => !isWorldOneFirst(g.id))) {
      await open(g);
      await play('w1-8');
      await clear();
      await act(async () => { buttonText('Next level')!.props.onPress(); });
      await settle();
      const w2 = g.worlds.find(w => w.id === 'w2')!;
      expect(textOf(root!.root), g.id).toContain(`${w2.name} · Level\u00a01`);
      await act(async () => { root!.unmount(); });
      root = undefined;
    }
  });
});

describe('shelf card', () => {
  const cards = () => root!.root.findAll(n => String(n.type) === 'Copy' && /worlds explored$/.test(textOf(n))).map(textOf);
  async function lobby() {
    await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeLobby/></StoreProvider>); });
    await settle();
  }

  it('a World-1-first game\'s card counts only the world its map shows', async () => {
    undress = dressWorldOneFirst(arcadePlays);
    await lobby();
    const shelf = arcadeShelfGames();
    const shown = cards();
    expect(shown).toHaveLength(shelf.length);
    expect(shown[shelf.findIndex(g => g.id === WORLD_ONE_FIRST_ID)]).toBe('0 stars · 0/1 worlds explored');
  });

  it('today\'s cards still count seven worlds, and Tall Order\'s counts its one', async () => {
    await lobby();
    expect(cards()).toEqual(arcadeShelfGames().map(g => isWorldOneFirst(g.id) ? '0 stars · 0/1 worlds explored' : '0 stars · 0/7 worlds explored'));
    expect(arcadeShelfGames().filter(g => isWorldOneFirst(g.id)).map(g => g.id)).toEqual(['tall-order']);
  });
});
