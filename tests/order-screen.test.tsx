/**
 * order p1.02 (issue #498): Tall Order switched on in this test only (the build keeps it in `arcadeOffIds`). The map
 * shows World 1 and Free Play only, W1-1 starts from its level card in one tap, a round's real result is saved as
 * stars and best under the usual level ids with nothing of the round itself saved, the result offers its usual
 * buttons (Play again and the map after W1-8, never a hidden level), and the map's Back returns to the shelf.
 * The screen, the store and the play table are the app's own; Tall Order's board is a stand-in this file finishes
 * with a result from the real engine. The board's own drags are tests/order-board.test.tsx.
 *
 * order p1.06 (issue #502): each level card shows its two proved star targets, in points, before a round draws its
 * seed, on a phone, the iPad in both orientations and the web at 390 and 1280 px, at text size 1 and the largest; and a
 * level's round plays only a seed the bot proved.
 *
 * order p1.07 (issue #503): a Free Play round played on the real engine and finished keeps its score on the family
 * board under the chosen player name, never awards level stars, and after Finish Back returns to the map, where the
 * family board shows the score (UX-05).
 *
 * order p1.05 (issue #501): the Helper switch on the start card and the Pause sheet, with Tall Order's own Helper line;
 * the choice reaches the round and survives closing and reopening the game.
 *
 * order p1.12 (issue #508): the tray chosen in the Trays closet is saved as the game's outfit, shows on the start card,
 * the Pause sheet and the result (and on the map: tests/order-map.test.tsx), reaches the round, and survives closing and
 * reopening the game (UX-05). Choosing it writes only the outfit id.
 */
import React, { createContext } from 'react';
import TestRenderer, { act, type ReactTestInstance } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { arenaHost, arenaOf } from './helpers/arena';
import { StoreProvider } from '../src/state/Store';
import { ArcadeGameScreen, ArcadeLobby } from '../src/arcade/ArcadeScreen';
import { arcadeGames, arcadeShelfGames } from '../src/arcade/registry';
import { emptySave } from '../src/state/validation';
import { emptyArcade, emptyArcadeLearner, emptyGameProgress, openedWorlds } from '../src/arcade/progress';
import { addLearner, selectLearner } from '../src/learn/learners';
import { createOrder, orderReduce, orderResult, orderStep } from '../src/arcade/games/tall-order/order/engine';
import { bottomAt } from '../src/arcade/games/tall-order/order/plan';
import { ORDER_HELPER, orderPlay } from '../src/arcade/games/tall-order/play/entry';
import { orderLevel, orderLevels } from '../src/arcade/games/tall-order/order/levels';
import { play as playRound } from './helpers/order-driver';
import type { ArcadeGame, ArcadeId } from '../src/arcade/types';

// Tall Order switched on, as a local dev setup may: deleted from the off list. Fruit Splash stays off.
// The arcade screen reads Reduce Motion and the screen reader for its result card's entrance.
vi.mock('../src/components/motion', () => ({ easeOut: 0, nativeDriver: false, useReducedMotion: () => false }));
vi.mock('../src/components/screenReader', () => ({ useScreenReader: () => false, announce() {} }));
vi.mock('../src/arcade/types', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/arcade/types')>();
  const off = ['fruit-splash'];
  const playableArcade = (id: unknown) => actual.arcadeIds.includes(id as ArcadeId) && !off.includes(id as string);
  return { ...actual, arcadeOffIds: off, playableArcade, playableArcadeIds: actual.arcadeIds.filter(playableArcade), keptArcadeId: (id: unknown) => actual.keptArcadeId(id) && !playableArcade(id) };
});
const viewport = vi.hoisted(() => ({ width: 390, height: 844, fontScale: 1 }));
const db = vi.hoisted(() => ({ raw: null as string | null }));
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
const nav = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock('expo-router', () => { const navigation = { setOptions() {} }; return { router: { replace: nav.replace }, useNavigation: () => navigation }; });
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
// The medallion is drawn as a marker, so a test reads which tray and picture each screen asks it for.
vi.mock('../src/arcade/Juice', () => ({ Hero: (p: object) => React.createElement('hero', p), StarReveal: () => null }));
vi.mock('../src/arcade/TreasureArt', () => ({ ChestArt: () => null }));
vi.mock('../src/arcade/Art', () => ({ ArcadeIsland: () => null, StarDisplay: () => null }));
vi.mock('../src/arcade/Chest', () => ({ TreasureChest: () => null }));
vi.mock('../src/arcade/Collection', () => ({ OutfitCloset: (p: object) => React.createElement('closet', p), StickerBook: () => null }));
vi.mock('../src/arcade/Teaching', () => ({ Teaching: ({ onPlay }: { onPlay: () => void }) => <button onClick={onPlay}>Teach play</button> }));
vi.mock('../src/arcade/audio', () => ({ useArcadeAudio: () => ({ say() {}, tone() {} }) }));
vi.mock('../src/arcade/breakClock', () => ({ markArcadePlaying() {}, arcadeBreakDue: () => false, acknowledgeArcadeBreak() {} }));
vi.mock('../src/arcade/loop', () => ({ useArcadeForeground: () => true }));
// The map is a button per level this test plays; tests/arcade-world-one-first-map.test.tsx draws the real one.
vi.mock('../src/arcade/LevelMap', () => ({ LevelMap: ({ onLevel, onOutfits }: { onLevel: (id: string) => void; onOutfits: () => void }) => <>
  {['w1-1', 'w1-2', 'w1-8', 'w2-1', 'endless'].map(id => <button key={id} onClick={() => onLevel(id)}>{`Choose ${id}`}</button>)}
  <button onClick={onOutfits}>Open closet</button>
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
// Tall Order's own frame meter on the Pause sheet (Little Island Dev only) is tests/order-board-3d.test.tsx's.
vi.mock('../src/arcade/games/tall-order/play/PauseMeter', () => ({ OrderPauseMeter: () => null }));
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
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); vi.stubGlobal('__DEV__', false);
  db.raw = JSON.stringify({ ...emptySave(), learning: selectLearner(addLearner(undefined, 'Tester', 'tester'), 'tester') });
  nav.replace.mockReset();
});
afterEach(async () => {
  if (root) await act(async () => { root!.unmount(); });
  root = undefined;
  vi.unstubAllGlobals();
});

const order = () => arcadeGames.find(g => (g.id as ArcadeId) === 'tall-order') as ArcadeGame;
const press = (label: string) => root!.root.findAllByType('button').find(n => n.children.includes(label))!.props.onClick();
const labelled = (label: string) => root!.root.findAll(n => String(n.type) === 'PressableScale' && n.props.accessibilityLabel === label)[0] as ReactTestInstance | undefined;
const buttons = () => root!.root.findAll(n => String(n.type) === 'Button').map(textOf).filter(b => b !== 'Settings');
const buttonText = (text: string) => root!.root.findAll(n => String(n.type) === 'Button' && textOf(n) === text)[0] as ReactTestInstance | undefined;
const boards = () => root!.root.findAll(n => String(n.type) === 'audit-board');
const saved = () => JSON.parse(db.raw!);
const tester = () => saved().arcade.people.tester;

async function open() {
  await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeGameScreen game={order()}/></StoreProvider>, { createNodeMock: arenaHost(() => arenaOf(viewport, { top: 47, bottom: 34, left: 0, right: 0 })) }); });
  await settle();
}
/** From the level map to the level card, then one tap on its start button (through "Show me" on a first round). */
async function start(id: 'w1-1' | 'w1-8' | 'endless') {
  // On the level card already, its start button is there; otherwise choose the level on the map first.
  if (!buttonText('Show me & play') && !buttonText('Let’s play')) await act(async () => { press(`Choose ${id}`); });
  const go = buttonText('Show me & play') ?? buttonText('Let’s play');
  await act(async () => { go!.props.onPress(); });
  if (root!.root.findAllByType('button').some(n => n.children.includes('Teach play'))) await act(async () => { press('Teach play'); });
  await settle();
  expect(boards(), id).toHaveLength(1);
}
/** Plays the round on the real engine, every fruit caught, and reports its result as the board does. */
async function finish(id: 'w1-1' | 'w1-8' | 'endless') {
  const board = boards()[0];
  const result = id === 'endless' ? { cleared: false, outcome: 'stopped' as const, stars: 0 as const, score: 9, detail: '1 order · 5 fruit tall', helped: false } : orderResult(playRound(id, board.props.seed).state)!;
  await act(async () => { board.props.onEnd?.({ result, helped: result.helped }); board.props.onResult(result, result.helped); });
  await settle();
  return result;
}

describe('Tall Order, switched on in this test', () => {
  it('lists on the shelf only while switched on, counting only World 1', async () => {
    expect(arcadeShelfGames().map(g => g.id)).toContain('tall-order');
    await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeLobby/></StoreProvider>); });
    await settle();
    const cards = root!.root.findAll(n => String(n.type) === 'Copy' && /worlds explored$/.test(textOf(n))).map(textOf);
    expect(cards[arcadeShelfGames().findIndex(g => (g.id as ArcadeId) === 'tall-order')]).toBe('0 stars · 0/1 worlds explored');
  });

  it('W1-1 starts from its level card in one tap, and its real result is saved as stars and best, with no round saved', async () => {
    await open();
    await start('w1-1');
    const board = boards()[0];
    expect(board.props.level.id).toBe('w1-1');
    // Nothing of the round in progress is in the save.
    expect(JSON.stringify(tester())).not.toContain('session');
    const result = await finish('w1-1');
    expect(result).toMatchObject({ cleared: true, stars: 3 });
    expect(tester().games['tall-order'].stars).toEqual({ 'w1-1': 3 });
    expect(tester().games['tall-order'].best).toBe(result.score);
    expect(buttons()).toEqual(['Next level', 'Play again', 'Map']);
  });

  it('after W1-8 offers Play again and the map, never a hidden level', async () => {
    await open();
    await start('w1-8');
    await finish('w1-8');
    expect(buttonText('Next level')).toBeUndefined();
    expect(buttons()).toEqual(['Play again', 'Map']);
    await act(async () => { buttonText('Play again')!.props.onPress(); });
    await settle();
    expect(boards()[0].props.level.id).toBe('w1-8');
  });

  it('Free Play keeps its score on the family board and gives no level stars', async () => {
    await open();
    await start('endless');
    await finish('endless');
    expect(saved().arcade.scores).toEqual([expect.objectContaining({ game: 'tall-order', score: 9 })]);
    expect(tester().games['tall-order'].stars).toEqual({});
  });

  it('a real Free Play round, finished, keeps its score under the chosen player name; Back returns to the map, where the family board shows it (UX-05)', async () => {
    await open();
    await act(async () => { press('Choose endless'); });
    const name = root!.root.findAll(n => String(n.type) === 'TextInput' && n.props.accessibilityLabel === 'Free-play player name')[0];
    await act(async () => { name.props.onChangeText('Player Two'); });
    await start('endless');
    const board = boards()[0];
    expect(board.props.level).toBe('endless');
    // 60 s of Free Play on the real engine, every needed fruit caught, then Finish.
    let s = orderStep(createOrder('endless', board.props.seed, false), { type: 'down', id: 1, x: 0 }, 0);
    while (s.tick < 60 * 240) {
      const f = s.fruit.filter(g => g.tag === 'needed').sort((a, b) => bottomAt(a.from, a.at, s.tick, a.fall) - bottomAt(b.from, b.at, s.tick, b.fall))[0];
      if (f) s = orderStep(s, { type: 'move', id: 1, x: f.x }, 0);
      s = orderStep(s, { type: 'tick' }, 1 / 60);
    }
    const result = orderResult(orderReduce(s, { type: 'finish' }))!;
    expect(result).toMatchObject({ cleared: false, outcome: 'stopped', stars: 0 });
    expect(result.score).toBeGreaterThan(20);
    await act(async () => { board.props.onEnd?.({ result, helped: result.helped }); board.props.onResult(result, result.helped); });
    await settle();
    expect(saved().arcade.scores).toEqual([expect.objectContaining({ game: 'tall-order', name: 'Player Two', score: result.score })]);
    expect(tester().games['tall-order'].stars).toEqual({});
    // Back returns to the map, and the family board there shows the score under the name.
    await act(async () => { labelled('Map')!.props.onPress(); });
    await settle();
    expect(boards()).toHaveLength(0);
    expect(root!.root.findAllByType('button').some(n => n.children.includes('Choose w1-1'))).toBe(true);
    const lines = root!.root.findAll(n => String(n.type) === 'Copy').map(textOf);
    expect(lines).toContain(`Player Two · ${result.score} points`);
  });

  it('the Helper switch, with Tall Order\'s own line, is on the start card and the Pause sheet, reaches the round and survives reopening', async () => {
    const helper = () => root!.root.findAll(n => String(n.type) === 'ToggleRow' && n.props.label === 'Helper');
    await open();
    await act(async () => { press('Choose w1-1'); });
    expect(helper()).toHaveLength(1);
    expect(helper()[0].props).toMatchObject({ detail: ORDER_HELPER, value: false });
    await act(async () => { helper()[0].props.onChange(true); });
    await settle();
    expect(helper()[0].props.value).toBe(true);
    await start('w1-1');
    expect(boards()[0].props.helper).toBe(true);
    // The Pause sheet has the same switch; switched off there, the round hears it.
    await act(async () => { labelled('Pause')!.props.onPress(); });
    await settle();
    expect(root!.root.findAll(n => String(n.type) === 'sheet' && n.props.title === 'Your game is paused')).toHaveLength(1);
    expect(helper().map(h => h.props.detail)).toEqual([ORDER_HELPER]);
    await act(async () => { helper()[0].props.onChange(false); });
    await settle();
    expect(boards()[0].props.helper).toBe(false);
    await act(async () => { helper()[0].props.onChange(true); });
    await settle();
    // Closed and opened again, the choice is kept.
    await act(async () => { root!.unmount(); });
    root = undefined;
    await open();
    await act(async () => { press('Choose w1-1'); });
    expect(helper()[0].props.value).toBe(true);
  });

  it('the tray chosen in the Trays closet shows on the start card, the Pause sheet and the result, reaches the round, and survives reopening (UX-05)', async () => {
    // Twelve stars in World 1: the first two trays are open, the first one chosen.
    const stars = { 'w1-1': 3, 'w1-2': 3, 'w1-3': 3, 'w1-4': 3 } as const;
    const before = { ...emptyGameProgress(), stars, openWorlds: openedWorlds(stars), unlockedOutfits: ['island', 'sunhat'], coached: true };
    const raw = JSON.parse(db.raw!);
    db.raw = JSON.stringify({ ...raw, arcade: { ...emptyArcade(), people: { tester: { ...emptyArcadeLearner(), games: { 'tall-order': before } } } } });
    const heroes = () => root!.root.findAll(n => String(n.type) === 'hero').map(n => ({ outfit: n.props.outfit, companion: n.props.companion }));
    await open();
    await act(async () => { press('Open closet'); });
    expect(root!.root.findAll(n => String(n.type) === 'sheet' && n.props.title === 'Trays')).toHaveLength(1);
    await act(async () => { root!.root.findAll(n => String(n.type) === 'closet')[0].props.onSelect('sunhat'); });
    await settle();
    // Only the outfit id changed.
    expect(tester().games['tall-order']).toEqual({ ...before, outfit: 'sunhat' });
    // Closed and opened again, the choice is kept (UX-05).
    await act(async () => { root!.unmount(); });
    root = undefined;
    await open();
    await act(async () => { press('Choose w1-1'); });
    // The start card: the Islander holding the chosen tray.
    expect(heroes()).toEqual([{ outfit: 'sunhat', companion: 'pair' }]);
    await start('w1-1');
    expect(boards()[0].props.outfit).toBe('sunhat');
    await act(async () => { labelled('Pause')!.props.onPress(); });
    await settle();
    expect(heroes()).toContainEqual({ outfit: 'sunhat', companion: 'pair' });
    expect(heroes().every(h => h.outfit === 'sunhat')).toBe(true);
    await act(async () => { root!.unmount(); });
    root = undefined;
    await open();
    await start('w1-1');
    await finish('w1-1');
    // The result: the tray by itself, beside the Islander already on the card.
    expect(heroes()).toContainEqual({ outfit: 'sunhat', companion: 'alone' });
    expect(heroes().every(h => h.outfit === 'sunhat')).toBe(true);
    expect(tester().games['tall-order'].outfit).toBe('sunhat');
    // Planted fault: an entry without heroWithIslander gives every picture no companion, which fails the card's check.
  });

  it('each level card shows its two star targets in points before a seed is drawn, on every screen and at the largest text size (UX-01)', async () => {
    // A phone, the iPad held upright and sideways, and the web at 390 and 1280 px; text size 1 and iOS's largest (AX5).
    const views = [{ width: 390, height: 844 }, { width: 744, height: 1133 }, { width: 1133, height: 744 }, { width: 390, height: 800 }, { width: 1280, height: 800 }];
    for (const view of views) for (const fontScale of [1, 3.12]) for (const id of ['w1-1', 'w1-8'] as const) {
      Object.assign(viewport, view, { fontScale });
      const level = orderLevel(id)!, where = `${id} ${view.width}x${view.height} at ${fontScale}x`;
      await open();
      await act(async () => { press(`Choose ${id}`); });
      // No round yet: no board, so no seed drawn.
      expect(boards(), where).toHaveLength(0);
      const lines = root!.root.findAll(n => String(n.type) === 'Copy' && /^Reach \d+ points$/.test(textOf(n)));
      expect(lines.map(textOf), where).toEqual([`Reach ${level.targets[0]} points`, `Reach ${level.targets[1]} points`]);
      // Each line wraps in its own row rather than being cut off, and stays short: at most "Reach 999 points".
      for (const line of lines) { expect(line.props.numberOfLines, where).toBeUndefined(); expect(line.props.style.flex, where).toBe(1); expect(textOf(line).length).toBeLessThanOrEqual(16); }
      await act(async () => { root!.unmount(); });
      root = undefined;
    }
    Object.assign(viewport, { width: 390, height: 844, fontScale: 1 });
  });

  it('a level\'s round plays only a seed the bot proved, whatever number the screen draws; Free Play keeps the drawn one', () => {
    const element = (level: unknown, seed: number) => (orderPlay.Board({ level, seed } as never) as React.ReactElement<{ children: React.ReactElement<{ seed: number }> }>).props.children.props.seed;
    for (const level of orderLevels) for (const drawn of [0, 1, 7, 123456789, 0xffffffff]) expect(level.seeds, level.id).toContain(element(level, drawn));
    expect(new Set(Array.from({ length: 64 }, (_, i) => element(orderLevels[0], i))).size).toBe(orderLevels[0].seeds.length);
    expect(element('endless', 4242)).toBe(4242);
  });

  it('Back returns to where the child came from: the card to the map, the map to the arcade', async () => {
    await open();
    await act(async () => { press('Choose w1-1'); });
    expect(buttonText('Show me & play') ?? buttonText('Let’s play')).toBeDefined();
    await act(async () => { labelled('Map')!.props.onPress(); });
    await settle();
    expect(root!.root.findAllByType('button').some(n => n.children.includes('Choose w1-1'))).toBe(true);
    await act(async () => { labelled('Arcade')!.props.onPress(); });
    expect(nav.replace).toHaveBeenCalledWith('/arcade');
  });
});
