/**
 * splash p1.04 (issue #472): a favourite naming a game this build doesn't know is kept and shows nowhere, so
 * Everything's Favourites list, with nothing else, shows its usual empty state. The save is the kept-places save
 * (tests/helpers/kept-saves.ts) as this build's own parseSave reads it, at a phone's, an iPad's (both ways) and a
 * desktop browser's width.
 */
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { describe, expect, it, vi } from 'vitest';
import { KEPT, keptPlaces } from './helpers/kept-saves';
import { parseSave, type Save } from '../src/state/validation';
import Everything from '../src/hub/EverythingScreen';
vi.mock('../src/atmosphere/AtmosphereHeader', () => ({ AtmosphereHeader: () => null }));

const fixture = vi.hoisted(() => ({ params: {} as { section?: string }, width: 390, store: { ready: true, recovery: false, save: {} as Save, toggleGameFavorite: () => {} } }));
vi.mock('expo-router', () => ({ router: { push: () => {}, back: () => {}, setParams: () => {} }, useLocalSearchParams: () => fixture.params }));
vi.mock('react-native', () => ({ View: 'div', ScrollView: 'section', Image: 'img', useWindowDimensions: () => ({ width: fixture.width, fontScale: 1 }) }));
vi.mock('react-native-safe-area-context', () => ({ SafeAreaView: 'main' }));
vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Circle: 'circle', Path: 'path', Rect: 'rect', Ellipse: 'ellipse' }));
vi.mock('../src/components/ui', () => ({ C: {}, Heading: 'h2', Copy: 'p', PressableScale: 'button', IconButton: 'button', Button: 'button' }));
vi.mock('../src/components/SaveStatus', () => ({ SaveStatus: () => null }));
vi.mock('../src/components/Recovery', () => ({ Recovery: () => null }));
vi.mock('../src/components/Settings', () => ({ Settings: () => null }));
vi.mock('../src/components/GameIcon', () => ({ GameIcon: () => null, IslandIcon: () => null }));
vi.mock('../src/ui/fonts', () => ({ useNunitoLoaded: () => false }));
vi.mock('../src/components/GameShelf', () => ({ openShelfGame: () => {} }));
vi.mock('../src/state/Store', () => ({ useStore: () => fixture.store }));
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const EMPTY = 'Tap a star beside a game to keep it here.';
/** nova's view of the kept-places save, with these favourites. */
function saveWith(favoriteGames: string[]) {
  const s = keptPlaces();
  s.profiles.people.nova.favoriteGames = favoriteGames;
  return parseSave(JSON.stringify(s));
}
/** The Favourites part of Everything: the section after its heading, up to the next heading. */
async function favorites(save: Save, section?: string) {
  fixture.store.save = save; fixture.params = section ? { section } : {};
  let screen!: ReactTestRenderer;
  await act(() => { screen = create(<Everything/>); });
  const heading = screen.root.findAll(n => n.type === 'h2' && n.props.children === 'Favorites')[0];
  let list = heading.parent!;
  while (list.type !== 'div') list = list.parent!;
  const shown = list.findAll(n => n.type === 'button' && typeof n.props.accessibilityLabel === 'string' && n.props.accessibilityLabel.startsWith('Play ')).map(n => n.props.accessibilityLabel as string);
  const empty = list.findAll(n => n.type === 'p' && n.props.children === EMPTY).length > 0;
  await act(() => screen.unmount());
  return { shown, empty };
}

describe('Everything with only a kept favourite', () => {
  // A phone, the iPad in portrait and landscape (1133 × 744), and the desktop browser.
  for (const width of [390, 744, 1133, 1280]) for (const section of [undefined, 'favorites']) {
    it(`shows the empty state at ${width} px${section ? ', opened at Favorites' : ''}`, async () => {
      fixture.width = width;
      const save = saveWith([KEPT]);
      expect(save.favoriteGames).toEqual([KEPT]);
      expect(await favorites(save, section)).toEqual({ shown: [], empty: true });
      // With a known game beside it, that game is listed and the kept one still isn't.
      expect(await favorites(saveWith([KEPT, 'memory']), section)).toEqual({ shown: ['Play Memory Pairs'], empty: false });
    });
  }
});
