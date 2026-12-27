/**
 * splash p1.03 (issue #471): the level map shows only the worlds that have levels in the game's own list, each
 * numbered by the world's own number (spec: Room for new arcade games, Shared checks: "later worlds hidden from its
 * map"). The World-1-first test entry (tests/helpers/world-one-first.ts) shows World 1 and Free Play only, and every
 * game's map today shows its six worlds and Discover exactly as before. The map is the app's own, drawn on its own;
 * the screen around it is tests/arcade-world-one-first.test.tsx.
 */
import React, { createContext } from 'react';
import TestRenderer, { act, type ReactTestInstance } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LevelMap } from '../src/arcade/LevelMap';
import { arcadePlays } from '../src/arcade/plays';
import { arcadeGames } from '../src/arcade/registry';
import { emptyArcadeLearner, emptyGameProgress, type ArcadeLearner } from '../src/arcade/progress';
import { shownWorlds } from '../src/arcade/presentation';
import type { ArcadeGame, ArcadeLevel } from '../src/arcade/types';
import { worldOneFirst, worldOneLevels, WORLD_ONE_FIRST_ID } from './helpers/world-one-first';
import { isWorldOneFirst } from './helpers/game-marks';

const viewport = vi.hoisted(() => ({ width: 390, height: 844, fontScale: 1 }));
vi.mock('react-native', () => ({
  View: 'View', Text: 'NativeText', ScrollView: 'ScrollView', TextInput: 'TextInput', Switch: 'Switch',
  StyleSheet: { create: (s: object) => s, absoluteFill: {}, flatten: (s: unknown) => s },
  Platform: { OS: 'ios', select: (o: Record<string, unknown>) => o.ios ?? o.default },
  AccessibilityInfo: { isReduceMotionEnabled: async () => true, addEventListener: () => ({ remove() {} }) },
  Easing: {}, useWindowDimensions: () => viewport,
  AppState: { addEventListener: () => ({ remove() {} }) },
  Dimensions: { get: () => ({ width: 390, height: 844 }) },
}));
vi.mock('react-native-reanimated', () => ({
  default: { View: 'AnimatedView' },
  useSharedValue: (v: unknown) => ({ value: v }), useAnimatedStyle: () => ({}), cancelAnimation: () => {},
  Easing: { inOut: () => {}, out: () => {}, sin: {}, quad: {} },
  withDelay: () => 0, withRepeat: () => 0, withSequence: () => 0, withSpring: () => 0, withTiming: () => 0,
}));
vi.mock('react-native-svg', () => ({ default: 'Svg', Path: 'Path', Rect: 'Rect', Circle: 'Circle' }));
vi.mock('../src/ui/fonts', () => ({ useNunitoLoaded: () => false }));
vi.mock('../src/components/motion', () => ({ easeOut: 0, nativeDriver: true, useReducedMotion: () => true }));
vi.mock('../src/components/Audio', () => ({ AudioPreferences: createContext({}) }));
vi.mock('../src/components/ui', () => ({ Button: 'Button', Copy: 'Copy', Heading: 'Heading', PressableScale: 'PressableScale', Chip: 'Chip', IconButton: 'IconButton', styles: {} }));
vi.mock('../src/arcade/Art', () => ({ ArcadeArt: () => null, StarDisplay: () => null }));
vi.mock('../src/arcade/Juice', () => ({ Hero: () => null, HudPill: () => null }));
vi.mock('../src/arcade/PlayScene', () => ({ PlayScene: () => null }));
vi.mock('../src/arcade/TreasureArt', () => ({ ChestArt: () => null }));
vi.mock('../src/arcade/DareCard', () => ({ DareMark: () => null }));
vi.mock('../src/arcade/games/canoe-cargo/play/Backdrop', () => ({ CargoScene: () => null }));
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


const textOf = (n: ReactTestInstance): string => n.children.map(c => typeof c === 'string' ? c : textOf(c)).join('');
let root: TestRenderer.ReactTestRenderer | undefined;
beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); vi.stubGlobal('__DEV__', false); });
afterEach(async () => {
  if (root) await act(async () => { root!.unmount(); });
  root = undefined;
  vi.unstubAllGlobals();
});

const game = (id: ArcadeGame['id']) => arcadeGames.find(g => g.id === id)!;
async function map(g: ArcadeGame, levels: readonly ArcadeLevel[], person: ArcadeLearner = emptyArcadeLearner()) {
  await act(async () => {
    root = TestRenderer.create(<LevelMap game={g} person={person} levels={levels} onLevel={() => {}} onOutfits={() => {}} onChest={() => {}}/>);
  });
}
/** A learner with three stars on each of these levels of one game. */
function starred(g: ArcadeGame, levels: readonly ArcadeLevel[]): ArcadeLearner {
  const person = emptyArcadeLearner();
  person.games[g.id] = { ...emptyGameProgress(), stars: Object.fromEntries(levels.map(l => [l.id, 3])) };
  return person;
}
/** The map's "Play next" button, as it reads ("Play · W1-1"), or nothing. */
const playNext = () => root!.root.findAll(n => String(n.type) === 'Button' && textOf(n).startsWith('Play ·')).map(textOf);
/** The world tabs' labels, in order. */
const tabs = () => root!.root.findByProps({ testID: 'arcade-world-tabs' }).findAll(n => String(n.type) === 'Button').map(textOf);
/** The world section shown, by its id and the label on its plaque. */
const section = () => {
  const shown = root!.root.findAll(n => typeof n.props.testID === 'string' && /^world-(w[1-6]|learn)$/.test(n.props.testID) && String(n.type) === 'View');
  expect(shown).toHaveLength(1);
  const plaque = shown[0].findByProps({ testID: 'world-header-plaque' }).findAll(n => String(n.type) === 'Copy')[0];
  return { id: shown[0].props.testID as string, label: textOf(plaque) };
};
const choose = async (label: string) => {
  await act(async () => { root!.root.findByProps({ testID: 'arcade-world-tabs' }).findAll(n => String(n.type) === 'Button' && textOf(n) === label)[0].props.onPress(); });
};
const levelButtons = () => root!.root.findAll(n => typeof n.props.testID === 'string' && /^level-/.test(n.props.testID) && String(n.type) === 'PressableScale').map(n => n.props.testID as string);
const freePlay = () => root!.root.findAll(n => String(n.type) === 'Heading' && textOf(n) === 'Free play').length;

describe('a World-1-first game\'s map', () => {
  it('shows World 1 and Free Play only', async () => {
    const entry = worldOneFirst(arcadePlays[WORLD_ONE_FIRST_ID]);
    await map(game(WORLD_ONE_FIRST_ID), entry.levels);
    expect(tabs()).toEqual(['World 1']);
    expect(section()).toEqual({ id: 'world-w1', label: 'WORLD 1' });
    expect(levelButtons()).toEqual(worldOneLevels(arcadePlays[WORLD_ONE_FIRST_ID].levels).map(l => `level-${l.id}`));
    expect(freePlay()).toBe(1);
  });

  it('numbers a shown world by its own number, never by its place among the shown worlds', async () => {
    const own = arcadePlays[WORLD_ONE_FIRST_ID].levels;
    await map(game(WORLD_ONE_FIRST_ID), own.filter(l => l.world === 'w1' || l.world === 'w3'));
    expect(tabs()).toEqual(['World 1', 'World 3']);
    await choose('World 3');
    expect(section()).toEqual({ id: 'world-w3', label: 'WORLD 3' });
  });

  it('opens on a shown world when no level is left to play, never on a hidden one', async () => {
    // Every level of the list starred, so the map has no next level and falls back to the first shown world, which here
    // is World 2: the game's first world, World 1, is hidden.
    const g = game(WORLD_ONE_FIRST_ID), shown = arcadePlays[WORLD_ONE_FIRST_ID].levels.filter(l => l.world === 'w2');
    await map(g, shown, starred(g, shown));
    expect(playNext()).toEqual([]);
    expect(tabs()).toEqual(['World 2']);
    expect(section()).toEqual({ id: 'world-w2', label: 'WORLD 2' });
  });

  it('a World-1-first game with all of World 1 starred offers no next level, so never W2-1', async () => {
    const g = game(WORLD_ONE_FIRST_ID), entry = worldOneFirst(arcadePlays[WORLD_ONE_FIRST_ID]);
    // The same learner on the game's full list would be sent on to W2-1.
    await map(g, arcadePlays[WORLD_ONE_FIRST_ID].levels, starred(g, entry.levels));
    expect(playNext()).toEqual(['Play · W2-1']);
    await act(async () => { root!.unmount(); });
    root = undefined;
    await map(g, entry.levels, starred(g, entry.levels));
    expect(playNext()).toEqual([]);
    expect(tabs()).toEqual(['World 1']);
    expect(section()).toEqual({ id: 'world-w1', label: 'WORLD 1' });
    expect(freePlay()).toBe(1);
  });
});

describe('today\'s maps', () => {
  it('Tall Order and Fruit Splash each show World 1 alone, with Free Play', async () => {
    for (const id of ['tall-order', 'fruit-splash'] as const) {
      const g = arcadeGames.find(g => g.id === id)!, levels = arcadePlays[g.id].levels;
      expect(shownWorlds(g, levels).map(w => w.id), id).toEqual(['w1']);
      await map(g, levels);
      expect(tabs(), id).toEqual(['World 1']);
      expect(section(), id).toEqual({ id: 'world-w1', label: 'WORLD 1' });
      expect(freePlay(), id).toBe(1);
      await act(async () => { root!.unmount(); });
      root = undefined;
    }
  });

  it('every game still shows its six worlds and Discover, each labelled as before, with Free Play', async () => {
    // A World-1-first game shows World 1 alone: Tall Order and Fruit Splash are checked above.
    for (const g of arcadeGames.filter(g => !isWorldOneFirst(g.id))) {
      const levels = arcadePlays[g.id].levels;
      expect(shownWorlds(g, levels), g.id).toEqual(g.worlds);
      await map(g, levels);
      expect(tabs(), g.id).toEqual(['World 1', 'World 2', 'World 3', 'World 4', 'World 5', 'World 6', 'Discover']);
      expect(section(), g.id).toEqual({ id: 'world-w1', label: 'WORLD 1' });
      for (const [i, label] of ['World 2', 'World 3', 'World 4', 'World 5', 'World 6', 'Discover'].entries()) {
        await choose(label);
        expect(section(), `${g.id} ${label}`).toEqual(label === 'Discover' ? { id: 'world-learn', label: 'PLAY & DISCOVER' } : { id: `world-w${i + 2}`, label: `WORLD ${i + 2}` });
      }
      expect(freePlay(), g.id).toBe(1);
      await act(async () => { root!.unmount(); });
      root = undefined;
    }
  });
});
