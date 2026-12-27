import React from 'react';
import { readFileSync, readdirSync } from 'node:fs';
import { Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg from 'react-native-svg';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import Arcade from '../src/app/arcade';
import { ArcadeLobby } from '../src/arcade/ArcadeScreen';
import { emptyArcade, emptyArcadeLearner, emptyGameProgress } from '../src/arcade/progress';
import { arcadeShelfGames } from '../src/arcade/registry';
import { arcadeOffIds, type ArcadeId } from '../src/arcade/types';
import { hasArcadeArt } from '../src/art/illustrated';
import { GameIcon } from '../src/components/GameIcon';
import { arcadeShelfArt } from '../src/arcade/shelfArt';
import { PalmShelfArt } from '../src/arcade/games/palm-patrol/play/pictures';
import { styles } from '../src/components/ui';
import { addLearner } from '../src/learn/learners';
import { emptySave } from '../src/state/validation';
import { theme } from '../src/ui/theme';
vi.mock('../src/atmosphere/AtmosphereHeader', () => ({ AtmosphereHeader: () => null }));
vi.mock('../src/atmosphere/GlobalWeatherLayer', () => ({ GlobalWeatherLayer: () => null, AtmosphereSky: () => null }));


const viewport = vi.hoisted(() => ({ width: 393, height: 852, fontScale: 1 }));
const routing = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
const fixture = vi.hoisted(() => ({
  ready: true,
  nunitoLoaded: false,
  save: {} as ReturnType<typeof import('../src/state/validation').emptySave>,
  toggleGameFavorite: vi.fn(),
}));

vi.mock('react-native', () => {
  class Value { constructor(public value: number) {} setValue(value: number) { this.value = value; } }
  return {
    View: 'View', Image: 'Image', Text: 'Text', Pressable: 'Pressable', ScrollView: 'ScrollView', Modal: 'Modal', KeyboardAvoidingView: 'KeyboardAvoidingView',
    StyleSheet: { create: (styles: object) => styles, absoluteFill: {}, flatten: (style: unknown) => Array.isArray(style) ? Object.assign({}, ...style.flat(5).filter(Boolean)) : style },
    PanResponder: { create: () => ({ panHandlers: {} }) }, Platform: { OS: 'ios' }, useWindowDimensions: () => viewport,
    Animated: { createAnimatedComponent: (component: unknown) => component, View: 'AnimatedView', Value,
      timing: () => ({ start: (callback?: (result: { finished: boolean }) => void) => callback?.({ finished: true }) }) },
  };
});
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
  useSafeAreaInsets: () => ({ top: 59, bottom: 34, left: 0, right: 0 }),
}));
vi.mock('react-native-svg', () => ({ default: 'Svg', Circle: 'Circle', Ellipse: 'Ellipse', G: 'G', Path: 'Path', Rect: 'Rect', Text: 'SvgText' }));
vi.mock('expo-router', () => ({ router: routing, useLocalSearchParams: () => ({}) }));
vi.mock('../src/ui/fonts', () => ({ useNunitoLoaded: () => fixture.nunitoLoaded }));
vi.mock('../src/components/motion', () => ({ easeOut: 0, nativeDriver: true, useReducedMotion: () => true }));
vi.mock('../src/components/SaveStatus', () => ({ SaveStatus: 'SaveStatus' }));
vi.mock('../src/components/Settings', async () => {
  const { Sheet } = await import('../src/components/ui');
  return { Settings: (props: { visible: boolean; onClose: () => void }) => <Sheet {...props} title="Settings">{null}</Sheet> };
});
vi.mock('../src/state/Store', () => ({ useStore: () => fixture }));
vi.mock('../src/components/Recovery', () => ({ Recovery: () => null }));
vi.mock('../src/arcade/RenderSpike', () => ({ RenderSpike: () => null }));
vi.mock('../src/arcade/Scene', () => ({ ArcadeScene: () => null }));
vi.mock('../src/arcade/Art', () => ({ ArcadeIsland: () => null }));
vi.mock('../src/arcade/Collection', () => ({ StickerBook: 'StickerBook' }));
vi.mock('../src/arcade/PlayScene', () => ({}));
vi.mock('../src/arcade/PlayTeaching', () => ({}));
vi.mock('../src/arcade/Teaching', () => ({}));
vi.mock('../src/arcade/LevelMap', () => ({}));
vi.mock('../src/arcade/Juice', () => ({}));
vi.mock('../src/arcade/TreasureArt', () => ({}));
vi.mock('../src/arcade/Chest', () => ({}));
vi.mock('../src/arcade/plays', () => ({ arcadePlays: {} }));
vi.mock('../src/arcade/audio', () => ({}));
vi.mock('../src/arcade/loop', () => ({}));
vi.mock('../src/arcade/games/fruit-bat-flight/Art', () => ({}));
vi.mock('../src/islander/Companion', () => ({}));
vi.mock('../src/personalization/LearnerChip', () => ({}));
vi.mock('../src/badges/ResultCard', () => ({}));

const games = arcadeShelfGames();
const artDir = 'assets/art/arcade';
const artPath = (id: string) => `${artDir}/${id}.webp`;
let screen: ReactTestRenderer;
async function mount(element: React.ReactElement) {
  await act(async () => { screen = create(element); });
}
const button = (label: string) => screen.root.find(node => node.type === Pressable &&
  (node.props.accessibilityLabel ?? node.findAllByType(Text)[0]?.children.join('')) === label);

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.clearAllMocks();
  viewport.fontScale = 1;
  fixture.nunitoLoaded = false;
  fixture.save = emptySave();
});
afterEach(async () => { if (screen) await act(async () => screen.unmount()); vi.unstubAllGlobals(); });

/**
 * Switched-off games whose illustration is already bundled for the day they are turned on: none today. Tall Order's
 * was here from order p1.14 until its switch-on, and Fruit Splash's until its own (splash p1.19). A stray illustration
 * still fails the folder check below.
 */
const OFF_WITH_ART = [] as const satisfies readonly ArcadeId[];
/** The folder holds exactly the shelf games' illustrations and the switched-off games' listed above, nothing else. */
const expectArtFiles = (files: readonly string[]) =>
  expect([...files].sort()).toEqual([...games.map(game => game.id), ...OFF_WITH_ART].map(id => `${id}.webp`).sort());

it('bundles exactly the eleven shelf illustrations, and the switched-off games\' own, as 512×512 WebPs with alpha', () => {
  expect(games).toHaveLength(11);
  expectArtFiles(readdirSync(artDir));
  // An illustration with no game behind it still fails the folder check.
  expect(() => expectArtFiles([...readdirSync(artDir), 'coconut-drop.webp'])).toThrow();
  for (const id of OFF_WITH_ART) {
    expect(arcadeOffIds, id).toContain(id);
    // While the game is off, nothing finds its picture.
    expect(hasArcadeArt(id), id).toBe(false);
    const bytes = readFileSync(artPath(id)), header = bytes.subarray(0, 30);
    expect(header.toString('ascii', 8, 16), id).toBe('WEBPVP8X');
    expect(header[20] & 0x10, id).toBe(0x10);
    expect([header.readUIntLE(24, 3) + 1, header.readUIntLE(27, 3) + 1], id).toEqual([512, 512]);
    // No larger than the largest shelf illustration (Crab Crossing's, 52,860 bytes).
    expect(bytes.length, id).toBeLessThanOrEqual(52_860);
  }
  for (const { id } of games) {
    expect(hasArcadeArt(id), id).toBe(true);
    const header = readFileSync(artPath(id)).subarray(0, 30);
    expect(header.toString('ascii', 8, 16), id).toBe('WEBPVP8X');
    expect(header[20] & 0x10, id).toBe(0x10);
    expect([header.readUIntLE(24, 3) + 1, header.readUIntLE(27, 3) + 1], id).toEqual([512, 512]);
  }
  expect(hasArcadeArt('coconut-drop')).toBe(false);
  expect(hasArcadeArt('constructor')).toBe(false);
});

it('shows decorative arcade images in fixed-size tiles and keeps the other shelf icons as SVGs', async () => {
  const vectorIds = ['beep-bot', 'pattern-path', 'food-web', 'weather-watch'] as const;
  await mount(<>{[...games.map(game => game.id), ...vectorIds].map(id => <GameIcon key={id} id={id} size={120}/>)}</>);
  for (const icon of screen.root.findAllByType(GameIcon)) {
    const { id } = icon.props;
    // A game that draws its own still (Rail Parade since p1.12, Palm Patrol since PP1.16) shows it in the same tile, with no illustrated image.
    if (hasArcadeArt(id) && arcadeShelfArt(id, 120)) {
      expect(icon.findAllByType(Image), id).toHaveLength(0);
      expect(icon.findByType(View).props.style).toMatchObject({ width: 120, height: 120, borderWidth: 1 });
    } else if (hasArcadeArt(id)) {
      const art = icon.findByType(Image);
      expect(art.props).toMatchObject({ source: artPath(id), resizeMode: 'contain', fadeDuration: 0, accessible: false });
      expect(icon.findByType(View).props.style).toMatchObject({ width: 120, height: 120, borderWidth: 1 });
      expect(icon.findAllByType(Svg)).toHaveLength(0);
    } else {
      expect(icon.findAllByType(Image)).toHaveLength(0);
      expect(icon.findByType(Svg).props.width).toBe(120);
    }
  }
});

it('shows Palm Patrol\'s own shelf picture, and every other game\'s as before', async () => {
  await mount(<>{games.map(game => <GameIcon key={game.id} id={game.id} size={120}/>)}</>);
  for (const icon of screen.root.findAllByType(GameIcon)) {
    const { id } = icon.props;
    if (id === 'palm-patrol') {
      expect(icon.findAllByType(PalmShelfArt)).toHaveLength(1);
      expect(icon.findAllByType(Image)).toHaveLength(0);
    } else if (id === 'fruit-bat-flight') {
      // Fruit Bat ships its step 2 (every mode on and riding Tavi), so it draws its own picture, the Islander riding Tavi.
      expect(icon.findAllByType(PalmShelfArt), id).toHaveLength(0);
      expect(icon.findAll(n => n.props.testID === 'flight-shelf-ride' && typeof n.type === 'string'), id).toHaveLength(1);
      expect(icon.findAllByType(Image), id).toHaveLength(0);
    } else if (id === 'tall-order') {
      // Tall Order draws its own picture, not its painted one.
      expect(icon.findAllByType(PalmShelfArt), id).toHaveLength(0);
      expect(icon.findAll(n => n.props.testID === 'order-shelf-art' && typeof n.type === 'string'), id).toHaveLength(1);
      expect(icon.findAllByType(Image), id).toHaveLength(0);
    } else if (id === 'fruit-splash') {
      // Fruit Splash draws its own picture, the Islander with the basket, not its painted one.
      expect(icon.findAllByType(PalmShelfArt), id).toHaveLength(0);
      expect(icon.findAll(n => n.props.testID === 'splash-shelf-art' && typeof n.type === 'string'), id).toHaveLength(1);
      expect(icon.findAllByType(Image), id).toHaveLength(0);
    } else if (id === 'rail-parade') {
      // Rail Parade ships with every mode on (p1.12, issue #221), so it draws its own picture, not a painted one.
      expect(icon.findAllByType(PalmShelfArt), id).toHaveLength(0);
      expect(icon.findAll(n => n.props.testID === 'rail-shelf-art' && typeof n.type === 'string'), id).toHaveLength(1);
      expect(icon.findAllByType(Image), id).toHaveLength(0);
    } else {
      expect(icon.findAllByType(PalmShelfArt), id).toHaveLength(0);
      expect(icon.findByType(Image).props.source, id).toBe(artPath(id));
    }
  }
});

it('matches the lobby canvas at the route safe area when no game is selected', async () => {
  await mount(<Arcade/>);
  expect(screen.root.findByType(ArcadeLobby)).toBeDefined();
  expect(StyleSheet.flatten(screen.root.findByType(SafeAreaView).props.style).backgroundColor).toBe('#FFF4DE');
});

it.each([false, true])('styles the lobby heading and all eleven tile titles when Nunito loaded is %s', async (loaded) => {
  fixture.nunitoLoaded = loaded;
  await mount(<Arcade/>);

  const lobby = screen.root.findByType(ArcadeLobby);
  for (const title of ['Island Arcade', ...games.map(game => game.name)]) {
    const heading = lobby.find(node => node.type === Text && node.props.accessibilityRole === 'header' && node.children.join('') === title);
    const style = StyleSheet.flatten(heading.props.style);
    expect(style.fontWeight).toBe(loaded ? 'normal' : '800');
    expect(style.fontFamily).toBe(loaded ? theme.fontFamily['800'] : styles.heading.fontFamily);
  }
});

it.each([[1, 'row'], [2, 'column']] as const)('keeps all eleven cards and lobby actions at %s× text', async (fontScale, direction) => {
  viewport.fontScale = fontScale;
  const learner = emptyArcadeLearner();
  learner.stickers = ['flying-fox'];
  learner.games['fruit-bat-flight'] = { ...emptyGameProgress(), stars: { 'w1-1': 2, 'w1-2': 1, 'learn-1': 3 } };
  fixture.save = { ...emptySave(), learning: addLearner(undefined, 'Mina', 'mina'),
    arcade: { ...emptyArcade(), people: { mina: learner } } };
  fixture.toggleGameFavorite.mockImplementation((id: 'fruit-bat-flight') => {
    const favorites = fixture.save.favoriteGames ?? [];
    fixture.save = { ...fixture.save, favoriteGames: favorites.includes(id) ? favorites.filter(game => game !== id) : [...favorites, id] };
  });
  await mount(<ArcadeLobby/>);

  const sentence = screen.root.find(node => node.type === View && node.props.testID === 'arcade-learner');
  expect(sentence.props.accessibilityLabel).toBe('Mina · 1 island sticker');
  expect(screen.root.findAll(node => String(node.type) === 'SaveStatus')).toHaveLength(1);
  // A game that draws its own still (Rail Parade since p1.12, Palm Patrol since PP1.16, Fruit Bat at its step 2, Tall
  // Order, and Fruit Splash from its switch-on) shows no illustrated image.
  const own = (id: string) => !!arcadeShelfArt(id as never, 120);
  expect(games.filter(game => own(game.id)).map(game => game.id)).toEqual(['fruit-bat-flight', 'rail-parade', 'palm-patrol', 'fruit-splash', 'tall-order']);
  expect(screen.root.findAllByType(Image).map(art => art.props.source)).toEqual(games.filter(game => !own(game.id)).map(game => artPath(game.id)));
  for (const game of games) {
    const play = button(`Play ${game.name}, open level map`);
    expect(StyleSheet.flatten(play.props.style).flexDirection).toBe(direction);
    if (own(game.id)) expect(play.findAllByType(Image)).toHaveLength(0);
    else expect(play.findByType(Image).props.source).toBe(artPath(game.id));
    expect(button(`Favorite ${game.name}`).props.accessibilityState.selected).toBe(false);
  }
  const bat = button('Play Fruit Bat Flight, open level map');
  expect(bat.findAll(node => node.children.includes('6 stars · 2/7 worlds explored')).length).toBeGreaterThan(0);
  await act(async () => bat.props.onPress());
  expect(routing.push).toHaveBeenCalledWith({ pathname: '/arcade', params: { game: 'fruit-bat-flight' } });
  await act(async () => { button('Favorite Fruit Bat Flight').props.onPress(); screen.update(<ArcadeLobby/>); });
  expect(fixture.toggleGameFavorite).toHaveBeenCalledWith('fruit-bat-flight');
  expect(button('Remove favorite Fruit Bat Flight').props.accessibilityState.selected).toBe(true);
  await act(async () => { button('Remove favorite Fruit Bat Flight').props.onPress(); screen.update(<ArcadeLobby/>); });
  expect(button('Favorite Fruit Bat Flight').props.accessibilityState.selected).toBe(false);

  for (const [open, title] of [['Settings', 'Settings'], ['Open my sticker book', 'Sticker book']] as const) {
    await act(async () => button(open).props.onPress());
    expect(screen.root.findAllByType(Modal).filter(modal => modal.props.visible)).toHaveLength(1);
    await act(async () => button(`Close ${title}`).props.onPress());
    expect(screen.root.findAllByType(Modal).filter(modal => modal.props.visible)).toHaveLength(0);
  }
  await act(async () => button('Home').props.onPress());
  expect(routing.replace).toHaveBeenCalledWith('/');
});
