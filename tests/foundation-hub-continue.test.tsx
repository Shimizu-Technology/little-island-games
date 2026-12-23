/**
 * splash p1.05 (issue #473): the hub with a recent mark naming a switched-off game. Continue is empty, the dock offers
 * no game for it, and nothing looks up a game that isn't on the shelf. A playable recent mark still shows.
 */
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { arcadeOffIds } from '../src/arcade/types';
import { emptyArcade } from '../src/arcade/progress';
import { homeContinue } from '../src/learn/home';
import { emptySave } from '../src/state/validation';
vi.mock('../src/ui/Sheet', () => ({ Sheet: () => null }));

vi.mock('../src/hub/foreground', () => ({ useAppForeground: () => fixture.foreground }));

const viewport = vi.hoisted(() => ({ width: 390, height: 844, fontScale: 1 }));
const fixture = vi.hoisted(() => ({
  foreground: true,
  push: vi.fn(),
  openGame: vi.fn(),
  save: {} as ReturnType<typeof emptySave>,
  ready: true,
  recovery: null as string | null,
}));

vi.mock('react-native', () => ({
  View: 'div',
  ScrollView: 'section',
  Pressable: 'button',
  Image: 'img',
  Platform: { OS: 'ios' },
  StyleSheet: {
    create: (s: object) => s,
    flatten: (s: unknown) => Array.isArray(s) ? Object.assign({}, ...s.flat(9).filter(Boolean)) : s,
  },
  useWindowDimensions: () => viewport,
}));
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'main',
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
vi.mock('react-native-svg', () => ({
  default: 'svg',
  G: 'g',
  Circle: 'circle',
  Path: 'path',
  Rect: 'rect',
  Ellipse: 'ellipse',
}));
vi.mock('react-native-reanimated', async () => {
  const { useRef } = await import('react');
  return {
    default: { View: 'div', createAnimatedComponent: (c: unknown) => c },
    cancelAnimation: vi.fn(),
    Easing: { out: () => null, cubic: null, inOut: () => null, sin: null },
    useSharedValue: (initial: number) => {
      const ref = useRef<{ value: number; get: () => number; set: (v: number) => void } | null>(null);
      if (!ref.current) {
        const shared = { value: initial, get: () => shared.value, set: (v: number) => { shared.value = v; } };
        ref.current = shared;
      }
      return ref.current;
    },
    useAnimatedStyle: () => ({}),
    withTiming: (v: number) => v,
    withSequence: (...v: number[]) => v.at(-1),
    withDelay: (_: number, v: number) => v,
    withRepeat: (v: number) => v,
  };
});
vi.mock('expo-router', () => ({
  router: { push: fixture.push },
  useIsFocused: () => true,
}));
vi.mock('../src/components/ui', () => ({
  C: { cream: '#FCFAF4', soft: '#E8F0EB', ink: '#183F39', blue: '#386C9A', teal: '#1E6B66', line: '#D5E0D8' },
  Copy: 'span',
  Heading: 'h2',
  PressableScale: 'button',
  Sheet: ({ visible, children }: { visible: boolean; children?: React.ReactNode }) =>
    visible ? <aside data-testid="learner-sheet">{children}</aside> : null,
}));
vi.mock('../src/components/Text', () => ({ Text: 'span' }));
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => true }));
vi.mock('../src/components/sheetPresence', () => ({ useSheetsClear: () => true }));
vi.mock('../src/components/Settings', () => ({
  Settings: ({ visible, onClose }: { visible: boolean; onClose: () => void }) =>
    visible ? <aside data-testid="settings-sheet"><button onClick={onClose}>Close settings</button></aside> : null,
}));
vi.mock('../src/components/Recovery', () => ({ Recovery: () => <div data-testid="recovery"/> }));
vi.mock('../src/components/SaveStatus', () => ({ SaveStatus: () => null }));
vi.mock('../src/personalization/Creator', () => ({ Creator: () => null }));
vi.mock('../src/islander', () => ({ Islander: () => null }));
vi.mock('../src/hub/IslandLife', () => ({ IslandLife: () => null }));
vi.mock('../src/cove/HubCove', async () => {
  const actual = await vi.importActual<typeof import('../src/cove/HubCove')>('../src/cove/HubCove');
  return { ...actual, CovePersonResume: () => null };
});
vi.mock('../src/hub/navigation', async () => {
  const actual = await vi.importActual<typeof import('../src/hub/navigation')>('../src/hub/navigation');
  return { ...actual, openGame: fixture.openGame };
});
vi.mock('../src/ui/icons', async () => (await import('./helpers/cove-ui')).icons());
vi.mock('../src/ui/fonts', () => ({ useNunitoLoaded: () => false }));
vi.mock('../src/state/Store', () => ({
  useStore: () => ({ ready: fixture.ready, recovery: fixture.recovery, epoch: 1, save: fixture.save, selectLearner: vi.fn() }),
}));

const { default: HubScreen } = await import('../src/hub/HubScreen');

let screen: ReactTestRenderer | undefined;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  fixture.push.mockReset();
  fixture.openGame.mockReset();
  fixture.save = emptySave();
});
afterEach(async () => {
  if (screen) await act(async () => screen!.unmount());
  screen = undefined;
  vi.unstubAllGlobals();
});
const withRecent = (game: string) => ({ ...emptySave(), arcade: { ...emptyArcade(), recent: game as never } });
const dock = () => screen!.root.findAll(n => n.props.testID === 'hub-dock-school' && typeof n.type === 'string');

describe('the hub with a switched-off game as the recent mark', () => {
  for (const id of arcadeOffIds) it(`${id}: no Continue, and the hub renders without a missing game`, async () => {
    fixture.save = withRecent(id);
    expect(homeContinue(fixture.save)).toBeNull();
    await act(async () => { screen = create(<HubScreen/>); });
    expect(dock()).toEqual([]);
    expect(JSON.stringify(screen!.toJSON())).not.toMatch(/Play game|fruit-splash|tall-order/);
  });
  it('a playable recent mark still shows in the dock', async () => {
    fixture.save = withRecent('reef-builder');
    await act(async () => { screen = create(<HubScreen/>); });
    expect(dock().map(n => n.props.accessibilityLabel)).toEqual(['Play Reef Builder']);
  });
});
