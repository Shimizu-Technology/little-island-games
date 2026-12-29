/**
 * splash p1.08 (issue #476): Fruit Splash switched on in this test only (the build keeps it in `arcadeOffIds`). The
 * map's level buttons start W1-1 from its level card in one tap, a round's real result is saved as stars and best
 * under the usual level ids with nothing of the round itself saved, the result offers its usual buttons (Play again
 * and the map after W1-8, never a hidden level), Free Play keeps a score and no stars, and the map's Back returns to
 * the shelf. splash p1.12 (issue #480): a real Free Play round with puffer fish, finished, keeps its score on the
 * family board under the chosen player name, with no level stars, and Back returns to the map showing it (UX-05). The screen, the store and the play table are the app's own; Fruit Splash's board is a stand-in this file
 * finishes with a result from the real engine. The board itself is tests/splash-board.test.tsx.
 */
import React, { createContext } from 'react';
import TestRenderer, { act, type ReactTestInstance } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { arenaHost, arenaOf } from './helpers/arena';
import { StoreProvider } from '../src/state/Store';
import { ArcadeGameScreen, ArcadeLobby } from '../src/arcade/ArcadeScreen';
import { arcadeGames, arcadeShelfGames } from '../src/arcade/registry';
import { emptySave } from '../src/state/validation';
import { addLearner, selectLearner } from '../src/learn/learners';
import { createSplash, splashResult } from '../src/arcade/games/fruit-splash/splash/engine';
import { splashLevel } from '../src/arcade/games/fruit-splash/splash/levels';
import { SPLASH_HELPER } from '../src/arcade/games/fruit-splash/play/words';
import { fixed, play as playRound, sweepScript } from './fixtures/splash';
import { playFrom } from '../src/arcade/games/fruit-splash/splash/bot';
import type { ArcadeGame, ArcadeId } from '../src/arcade/types';

// Fruit Splash switched on, as a local dev setup may: deleted from the off list. Tall Order stays off.
// The arcade screen reads Reduce Motion and the screen reader for its result card's entrance.
vi.mock('../src/components/motion', () => ({ easeOut: 0, nativeDriver: false, useReducedMotion: () => false }));
vi.mock('../src/components/screenReader', () => ({ useScreenReader: () => false, announce() {} }));
vi.mock('../src/arcade/types', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/arcade/types')>();
  const off = ['tall-order'];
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
vi.mock('../src/arcade/games/fruit-splash/play/PauseMeter', () => ({ SplashPauseMeter: () => null }));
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

const splash = () => arcadeGames.find(g => (g.id as ArcadeId) === 'fruit-splash') as ArcadeGame;
const press = (label: string) => root!.root.findAllByType('button').find(n => n.children.includes(label))!.props.onClick();
const labelled = (label: string) => root!.root.findAll(n => String(n.type) === 'PressableScale' && n.props.accessibilityLabel === label)[0] as ReactTestInstance | undefined;
const buttons = () => root!.root.findAll(n => String(n.type) === 'Button').map(textOf).filter(b => b !== 'Settings');
const buttonText = (text: string) => root!.root.findAll(n => String(n.type) === 'Button' && textOf(n) === text)[0] as ReactTestInstance | undefined;
const boards = () => root!.root.findAll(n => String(n.type) === 'audit-board');
const saved = () => JSON.parse(db.raw!);
const tester = () => saved().arcade.people.tester;

async function open() {
  await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeGameScreen game={splash()}/></StoreProvider>, { createNodeMock: arenaHost(() => arenaOf(viewport, { top: 47, bottom: 34, left: 0, right: 0 })) }); });
  await settle();
}
/** From the level map to the level card, then one tap on its start button (through "Show me" on a first round). */
async function start(id: 'w1-1' | 'w1-8' | 'endless') {
  await act(async () => { press(`Choose ${id}`); });
  const go = buttonText('Show me & play') ?? buttonText('Let’s play');
  await act(async () => { go!.props.onPress(); });
  if (root!.root.findAllByType('button').some(n => n.children.includes('Teach play'))) await act(async () => { press('Teach play'); });
  await settle();
  expect(boards(), id).toHaveLength(1);
}
/** Plays the round on the real engine, every fruit sliced, and reports its result as the board does. */
async function finish(id: 'w1-1' | 'w1-8' | 'endless') {
  const board = boards()[0];
  const s0 = createSplash(id === 'endless' ? 'endless' : splashLevel(id), board.props.seed, false);
  const result = id === 'endless' ? splashResult(playRound(s0, [...sweepScript(s0).filter(c => c.tick < 4800), { tick: 4800, input: { type: 'finish' } }], fixed(1 / 60)))! : splashResult(playRound(s0, sweepScript(s0), fixed(1 / 60)))!;
  expect(result.outcome, id).toBe(id === 'endless' ? 'stopped' : 'cleared');
  await act(async () => { board.props.onEnd?.({ result, helped: result.helped }); board.props.onResult(result, result.helped); });
  await settle();
  return result;
}

describe('Fruit Splash, switched on in this test', () => {
  it('lists on the shelf only while switched on, counting only World 1', async () => {
    expect(arcadeShelfGames().map(g => g.id)).toContain('fruit-splash');
    await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeLobby/></StoreProvider>); });
    await settle();
    const cards = root!.root.findAll(n => String(n.type) === 'Copy' && /worlds explored$/.test(textOf(n))).map(textOf);
    expect(cards[arcadeShelfGames().findIndex(g => (g.id as ArcadeId) === 'fruit-splash')]).toBe('0 stars · 0/1 worlds explored');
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
    expect(tester().games['fruit-splash'].stars).toEqual({ 'w1-1': 3 });
    expect(tester().games['fruit-splash'].best).toBe(result.score);
    expect(buttons()).toEqual(['Next level', 'Play again', 'Map']);
  });

  // splash p1.15 (issue #483). Planted fault (fails here): `ownWeather: () => false` in play/entry.tsx.
  it('draws no shared 2D weather layer over a round, where the lagoon draws Home\'s weather itself, and hands the board Home\'s sky and the cue player', async () => {
    await open();
    for (const id of ['w1-1', 'endless'] as const) {
      await start(id);
      expect(root!.root.findAll(n => String(n.type) === 'weather-layer'), id).toHaveLength(0);
      const board = boards()[0];
      expect(board.props.atmosphere, id).toEqual(expect.objectContaining({ timeOfDay: expect.any(String), weather: expect.any(String) }));
      expect(typeof board.props.onTone, id).toBe('function');
      await finish(id);
      await act(async () => { buttonText('Map')!.props.onPress(); });
      await settle();
    }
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
    const result = await finish('endless');
    expect(saved().arcade.scores).toEqual([expect.objectContaining({ game: 'fruit-splash', score: result.score })]);
    expect(result.score).toBeGreaterThan(0);
    expect(tester().games['fruit-splash'].stars).toEqual({});
  });

  it('a real Free Play round with puffer fish, finished, keeps its score under the chosen player name; Back returns to the map, where the family board shows it (UX-05)', async () => {
    await open();
    await act(async () => { press('Choose endless'); });
    const name = root!.root.findAll(n => String(n.type) === 'TextInput' && n.props.accessibilityLabel === 'Free-play player name')[0];
    await act(async () => { name.props.onChangeText('Player Two'); });
    // The level card's start button, through "Show me" on a first round.
    const go = buttonText('Show me & play') ?? buttonText('Let’s play');
    await act(async () => { go!.props.onPress(); });
    if (root!.root.findAllByType('button').some(n => n.children.includes('Teach play'))) await act(async () => { press('Teach play'); });
    await settle();
    expect(boards()).toHaveLength(1);
    const board = boards()[0];
    expect(board.props.level).toBe('endless');
    // 60 s of Free Play on the real engine, played by the planning bot, which leaves every puffer fish alone, then Finish.
    const end = playFrom(createSplash('endless', board.props.seed, false), { until: 60 * 240 }).state;
    const result = splashResult(end)!;
    expect(end.puffed).toBe(0);
    expect(end.missed).toBeGreaterThan(0);
    expect(result).toMatchObject({ cleared: false, outcome: 'stopped', stars: 0 });
    expect(result.score).toBeGreaterThan(20);
    await act(async () => { board.props.onEnd?.({ result, helped: result.helped }); board.props.onResult(result, result.helped); });
    await settle();
    expect(saved().arcade.scores).toEqual([expect.objectContaining({ game: 'fruit-splash', name: 'Player Two', score: result.score })]);
    expect(tester().games['fruit-splash'].stars).toEqual({});
    // Back returns to the map, and the family board there shows the score under the name.
    await act(async () => { labelled('Map')!.props.onPress(); });
    await settle();
    expect(boards()).toHaveLength(0);
    expect(root!.root.findAllByType('button').some(n => n.children.includes('Choose w1-1'))).toBe(true);
    const lines = root!.root.findAll(n => String(n.type) === 'Copy').map(textOf);
    expect(lines).toContain(`Player Two · ${result.score} points`);
  });

  it("shows Fruit Splash's own Helper line by the Helper switch on the start card and on the Pause sheet, and the switch reaches the round", async () => {
    const line = 'Helper makes the fruit bigger and slower, and they float higher. No puffer fish. Same stars.';
    expect(SPLASH_HELPER).toBe(line);
    const helper = () => root!.root.findAll(n => String(n.type) === 'ToggleRow' && n.props.label === 'Helper');
    await open();
    await act(async () => { press('Choose w1-1'); });
    expect(helper().map(h => h.props.detail)).toEqual([line]);
    await act(async () => { helper()[0].props.onChange(true); });
    await settle();
    // Started from this card, as `start` does after choosing the level.
    await act(async () => { (buttonText('Show me & play') ?? buttonText('Let’s play'))!.props.onPress(); });
    if (root!.root.findAllByType('button').some(n => n.children.includes('Teach play'))) await act(async () => { press('Teach play'); });
    await settle();
    expect(boards()).toHaveLength(1);
    expect(boards()[0].props.helper).toBe(true);
    await act(async () => { labelled('Pause')!.props.onPress(); });
    await settle();
    expect(root!.root.findAll(n => String(n.type) === 'sheet' && n.props.title === 'Your game is paused')).toHaveLength(1);
    expect(helper().map(h => h.props.detail)).toEqual([line]);
    await act(async () => { helper()[0].props.onChange(false); });
    await settle();
    expect(boards()[0].props.helper).toBe(false);
  });

  it('draws the round edge to edge with the whole safe area, the top inset included, under a Back-and-Pause bar upright and no header sideways', async () => {
    await open();
    await start('w1-1');
    // Upright (390 × 844, insets 47/34): the 48 pt bar under the top inset.
    expect(boards()[0].props.overlayInsets).toEqual({ top: 47, bottom: 34, left: 0, right: 0 });
    expect(boards()[0].props.overlayTop).toBe(47 + 48);
    expect(root!.root.findAll(n => n.props.testID === 'arcade-header')).not.toHaveLength(0);
    await act(async () => { root!.unmount(); });
    root = undefined;
    Object.assign(viewport, { width: 844, height: 390 });
    try {
      await open();
      await start('w1-1');
      expect(boards()[0].props.overlayTop).toBe(0);
      expect(boards()[0].props.overlayInsets).toEqual(expect.objectContaining({ top: 47 }));
      expect(root!.root.findAll(n => n.props.testID === 'arcade-header')).toHaveLength(0);
    } finally { Object.assign(viewport, { width: 390, height: 844 }); }
  });

  it('shows the level card\'s two star targets in points before a seed is drawn, at 390 and 1280 wide and at the largest text', async () => {
    const LARGEST = 3.12;
    for (const size of [{ width: 390, height: 844, fontScale: 1 }, { width: 1280, height: 800, fontScale: 1 }, { width: 390, height: 844, fontScale: LARGEST }, { width: 1280, height: 800, fontScale: LARGEST }]) {
      Object.assign(viewport, size);
      try {
        await open();
        await act(async () => { press('Choose w1-8'); });
        const label = `${size.width} wide, text ${size.fontScale}`;
        // No round yet: the card shows the level's targets before any seed is drawn.
        expect(boards(), label).toHaveLength(0);
        const copy = root!.root.findAll(n => String(n.type) === 'Copy');
        const lines = copy.map(textOf);
        expect(lines, label).toEqual(expect.arrayContaining(['Finish the round', 'Reach 37 points', 'Reach 52 points']));
        // Each target line takes the card's width and wraps at any text size: nothing cuts it short.
        for (const n of copy.filter(c => /^Reach \d+ points$/.test(textOf(c)))) {
          expect(n.props.numberOfLines, label).toBeUndefined();
          expect(n.props.adjustsFontSizeToFit, label).toBeUndefined();
          expect(n.props.style.flex, label).toBe(1);
        }
        await act(async () => { root!.unmount(); });
        root = undefined;
      } finally { Object.assign(viewport, { width: 390, height: 844, fontScale: 1 }); }
    }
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
