/**
 * order p1.02 (issue #498): Tall Order's own level map, drawn by the app's real LevelMap with Tall Order's descriptor and
 * its own level list: World 1 and Free Play only, World 1's eight levels, and no next level past W1-8, never W2-1.
 *
 * order p1.12 (issue #508): the map pictures the child's Islander holding the tray chosen in the Trays closet, and its
 * closet button says "Trays".
 */
import React, { createContext } from 'react';
import TestRenderer, { act, type ReactTestInstance } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LevelMap } from '../src/arcade/LevelMap';
import { orderPlay } from '../src/arcade/games/tall-order/play/entry';
import { tallOrderGame } from '../src/arcade/games/tall-order/play/game';
import { emptyArcadeLearner, emptyGameProgress, type ArcadeLearner } from '../src/arcade/progress';
import type { ArcadeGame } from '../src/arcade/types';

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
vi.mock('../src/arcade/Juice', () => ({ Hero: (p: object) => React.createElement('hero', p), HudPill: () => null }));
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

/** Tall Order's descriptor as the map takes a game; it is switched off, so no shelf list holds it. */
const game = tallOrderGame as ArcadeGame;
async function map(person: ArcadeLearner = emptyArcadeLearner()) {
  await act(async () => {
    root = TestRenderer.create(<LevelMap game={game} person={person} levels={orderPlay.levels} onLevel={() => {}} onOutfits={() => {}} onChest={() => {}} heroWithIslander={orderPlay.heroWithIslander}/>);
  });
}
const tabs = () => root!.root.findByProps({ testID: 'arcade-world-tabs' }).findAll(n => String(n.type) === 'Button').map(textOf);
const levelButtons = () => root!.root.findAll(n => typeof n.props.testID === 'string' && /^level-/.test(n.props.testID) && String(n.type) === 'PressableScale').map(n => n.props.testID as string);
const freePlay = () => root!.root.findAll(n => String(n.type) === 'Heading' && textOf(n) === 'Free play').length;
const playNext = () => root!.root.findAll(n => String(n.type) === 'Button' && textOf(n).startsWith('Play ·')).map(textOf);

describe('Tall Order\'s level map', () => {
  it('shows World 1 and Free Play only, with World 1\'s eight levels', async () => {
    await map();
    expect(tabs()).toEqual(['World 1']);
    expect(levelButtons()).toEqual(Array.from({ length: 8 }, (_, i) => `level-w1-${i + 1}`));
    expect(freePlay()).toBe(1);
    expect(playNext()).toEqual(['Play · W1-1']);
  });

  it('offers no next level once all of World 1 is starred, so never W2-1', async () => {
    const person = emptyArcadeLearner();
    person.games['tall-order'] = { ...emptyGameProgress(), stars: Object.fromEntries(orderPlay.levels.map(l => [l.id, 3])) };
    await map(person);
    expect(playNext()).toEqual([]);
    expect(tabs()).toEqual(['World 1']);
  });

  it('pictures the Islander holding the chosen tray, and its closet button says Trays', async () => {
    for (const outfit of ['island', 'sunhat'] as const) {
      const person = emptyArcadeLearner();
      const stars = { 'w1-1': 3, 'w1-2': 3, 'w1-3': 3, 'w1-4': 3 } as const;
      person.games['tall-order'] = { ...emptyGameProgress(), stars, outfit, unlockedOutfits: ['island', 'sunhat'] };
      await map(person);
      expect(root!.root.findAll(n => String(n.type) === 'hero').map(n => ({ outfit: n.props.outfit, companion: n.props.companion }))).toEqual([{ outfit, companion: 'pair' }]);
      expect(textOf(root!.root)).toContain('Trays');
      expect(textOf(root!.root)).not.toMatch(/Dress Rio/);
      await act(async () => { root!.unmount(); });
      root = undefined;
    }
  });
});
