/**
 * splash p1.16 (issue #484): Fruit Splash switched on in this test only (the build keeps it in `arcadeOffIds`). The
 * basket chosen in the Baskets closet is saved as the game's outfit id and nothing else, shows on the start card, the
 * Pause sheet and the result, reaches the round, and survives going back and reopening (UX-05). The screen, the store
 * and the play table are the app's own; the pictures and the closet are markers this file reads, and the board is a
 * stand-in this file finishes with a result from the real engine (as tests/splash-screen.test.tsx does).
 */
import React, { createContext } from 'react';
import TestRenderer, { act, type ReactTestInstance } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { arenaHost, arenaOf } from './helpers/arena';
import { StoreProvider } from '../src/state/Store';
import { ArcadeGameScreen } from '../src/arcade/ArcadeScreen';
import { arcadeGames } from '../src/arcade/registry';
import { emptySave } from '../src/state/validation';
import { emptyArcade, emptyArcadeLearner, emptyGameProgress, openedWorlds } from '../src/arcade/progress';
import { addLearner, selectLearner } from '../src/learn/learners';
import { createSplash, splashResult } from '../src/arcade/games/fruit-splash/splash/engine';
import { splashLevel } from '../src/arcade/games/fruit-splash/splash/levels';
import { fixed, play as playRound, sweepScript } from './fixtures/splash';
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

describe('the Baskets closet, with Fruit Splash switched on in this test', () => {
  it('the basket chosen in the Baskets closet shows on the start card, the Pause sheet and the result, reaches the round, and survives reopening (UX-05)', async () => {
    // Twelve stars in World 1: the first two baskets are open, the first one chosen.
    const stars = { 'w1-1': 3, 'w1-2': 3, 'w1-3': 3, 'w1-4': 3 } as const;
    const before = { ...emptyGameProgress(), stars, openWorlds: openedWorlds(stars), unlockedOutfits: ['island', 'sunhat'], coached: true };
    const raw = JSON.parse(db.raw!);
    db.raw = JSON.stringify({ ...raw, arcade: { ...emptyArcade(), people: { tester: { ...emptyArcadeLearner(), games: { 'fruit-splash': before } } } } });
    const heroes = () => root!.root.findAll(n => String(n.type) === 'hero').map(n => ({ outfit: n.props.outfit, companion: n.props.companion }));
    await open();
    await act(async () => { press('Open closet'); });
    expect(root!.root.findAll(n => String(n.type) === 'sheet' && n.props.title === 'Baskets')).toHaveLength(1);
    await act(async () => { root!.root.findAll(n => String(n.type) === 'closet')[0].props.onSelect('sunhat'); });
    await settle();
    // Only the outfit id changed.
    expect(tester().games['fruit-splash']).toEqual({ ...before, outfit: 'sunhat' });
    // Closed and opened again, the choice is kept (UX-05).
    await act(async () => { root!.unmount(); });
    root = undefined;
    await open();
    await act(async () => { press('Choose w1-1'); });
    // The start card: the Islander holding the chosen basket.
    expect(heroes()).toEqual([{ outfit: 'sunhat', companion: 'pair' }]);
    const go = buttonText('Show me & play') ?? buttonText('Let’s play');
    await act(async () => { go!.props.onPress(); });
    if (root!.root.findAllByType('button').some(n => n.children.includes('Teach play'))) await act(async () => { press('Teach play'); });
    await settle();
    expect(boards()).toHaveLength(1);
    // The round holds the chosen basket.
    expect(boards()[0].props.outfit).toBe('sunhat');
    // The Pause sheet: the board's own Pause (sideways) or the header's.
    const pause = labelled('Pause');
    await act(async () => { if (pause) pause.props.onPress(); else boards()[0].props.onPause(); });
    await settle();
    expect(heroes()).toContainEqual({ outfit: 'sunhat', companion: 'pair' });
    expect(heroes().every(h => h.outfit === 'sunhat')).toBe(true);
    await act(async () => { root!.unmount(); });
    root = undefined;
    await open();
    await start('w1-1');
    await finish('w1-1');
    // The result: the basket and Flip by themselves, beside the Islander already on the card.
    expect(heroes()).toContainEqual({ outfit: 'sunhat', companion: 'alone' });
    expect(heroes().every(h => h.outfit === 'sunhat')).toBe(true);
    expect(tester().games['fruit-splash'].outfit).toBe('sunhat');
    // Planted fault: an entry without heroWithIslander gives every picture no companion, which fails the card's check.
  });
});
