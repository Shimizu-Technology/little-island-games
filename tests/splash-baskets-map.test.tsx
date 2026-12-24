/**
 * splash p1.16 (issue #484): Fruit Splash's level map pictures the child's Islander holding the basket chosen in the
 * Baskets closet (the entry's `heroWithIslander`), and its closet button says Baskets, never "Dress Flip". The map is
 * the real one; Fruit Splash stays switched off, and the map is handed its descriptor directly.
 */
import React, { createContext } from 'react';
import TestRenderer, { act, type ReactTestInstance } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LevelMap } from '../src/arcade/LevelMap';
import { splashPlay } from '../src/arcade/games/fruit-splash/play/entry';
import { allArcadeGames } from '../src/arcade/registry';
import { emptyArcadeLearner, emptyGameProgress, type ArcadeLearner } from '../src/arcade/progress';
import type { ArcadeGame } from '../src/arcade/types';
import type { ArcadeBoardProps } from '../src/arcade/plays';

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

/** Fruit Splash's descriptor as the map takes a game; it is switched off, so no shelf list holds it. */
const game = allArcadeGames.find(g => g.id === 'fruit-splash')! as ArcadeGame;
const play = splashPlay();
async function map(person: ArcadeLearner = emptyArcadeLearner()) {
  await act(async () => {
    root = TestRenderer.create(<LevelMap game={game} person={person} levels={play.levels} onLevel={() => {}} onOutfits={() => {}} onChest={() => {}} heroWithIslander={play.heroWithIslander}/>);
  });
}

describe('Fruit Splash\'s level map with the Baskets closet', () => {
  it('the entry hands the round the chosen basket, the saved outfit id', () => {
    const props = { level: play.levels[0], seed: 1, helper: false, active: true, onResult() {}, onEnd() {}, width: 844, height: 390, outfit: 'sunhat' } as unknown as ArcadeBoardProps;
    const board = play.Board(props) as React.ReactElement<{ outfit?: string }>;
    expect(board.props.outfit).toBe('sunhat');
    // Planted fault: an entry that drops `outfit={p.outfit}` fails here.
  });

  it('pictures the Islander holding the chosen basket, and its closet button says Baskets', async () => {
    expect(play.heroWithIslander?.('w1')).toBe(true);
    for (const outfit of ['island', 'sunhat'] as const) {
      const person = emptyArcadeLearner();
      const stars = { 'w1-1': 3, 'w1-2': 3, 'w1-3': 3, 'w1-4': 3 } as const;
      person.games['fruit-splash'] = { ...emptyGameProgress(), stars, outfit, unlockedOutfits: ['island', 'sunhat'] };
      await map(person);
      expect(root!.root.findAll(n => String(n.type) === 'hero').map(n => ({ outfit: n.props.outfit, companion: n.props.companion }))).toEqual([{ outfit, companion: 'pair' }]);
      expect(textOf(root!.root)).toContain('Baskets');
      expect(textOf(root!.root)).not.toMatch(/Dress Flip|Flip the/);
      await act(async () => { root!.unmount(); });
      root = undefined;
    }
    // Planted fault: an entry without heroWithIslander gives the map's picture no companion, which fails here.
  });
});
