/**
 * The shared header over Fruit Bat's 3D flight (p1.04): drawn over the run, measured for the board, edge to edge,
 * and in landscape one slim line whose text stays at 1x even at the largest text sizes, so it never covers the
 * highest openings (the board then keeps the playfield below it: three/view.ts clearTop). With the switch empty,
 * the header sits above today's board exactly as before.
 */
import React, { createContext } from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StoreProvider } from '../src/state/Store';
import { ArcadeGameScreen } from '../src/arcade/ArcadeScreen';
import { emptySave } from '../src/state/validation';
import { addLearner, selectLearner } from '../src/learn/learners';
import { FLIGHT_3D } from '../src/arcade/games/fruit-bat-flight/play/choose';
import type { ArcadeGame, WorldId } from '../src/arcade/types';

const screen = vi.hoisted(() => ({ width: 390, height: 844, fontScale: 2, insets: { top: 0, bottom: 0, left: 0, right: 0 } }));
const db = vi.hoisted(() => ({ raw: null as string | null }));
vi.mock('../src/atmosphere/GlobalWeatherLayer', () => ({ GlobalWeatherLayer: () => null }));
vi.mock('../src/atmosphere/AtmosphereHeader', () => ({ AtmosphereHeader: () => null }));
vi.mock('../src/ui/fonts', () => ({ useNunitoLoaded: () => false }));
vi.mock('../src/state/storage', () => ({ storage: { get: async () => db.raw, set: async (raw: string) => { db.raw = raw; }, preserve: async () => {} } }));
vi.mock('react-native', () => ({ View: 'View', TextInput: 'TextInput', ScrollView: 'ScrollView', useWindowDimensions: () => ({ width: screen.width, height: screen.height, fontScale: screen.fontScale }), AppState: { addEventListener: () => ({ remove() {} }) } }));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => screen.insets }));
vi.mock('react-native-svg', () => ({ default: 'Svg', Rect: 'Rect' }));
vi.mock('expo-router', () => { const navigation = { setOptions() {} }; return { router: { replace() {} }, useNavigation: () => navigation }; });
vi.mock('../src/components/Audio', () => ({ AudioPreferences: createContext({}) }));
vi.mock('../src/components/ui', () => ({ Button: 'Button', Chip: 'Chip', Copy: 'Copy', Heading: 'Heading', IconButton: 'IconButton', PressableScale: 'PressableScale', ToggleRow: 'ToggleRow', styles: {}, Sheet: ({ visible, children }: { visible: boolean; children: React.ReactNode }) => visible ? children : null }));
vi.mock('../src/badges/ResultCard', () => ({ BadgeResultCard: () => null }));
vi.mock('../src/islander/Companion', () => ({ Companion: () => null }));
vi.mock('../src/personalization/LearnerChip', () => ({ LearnerChip: () => null }));
vi.mock('../src/arcade/games/fruit-bat-flight/Art', () => ({ ShellMedal: () => null }));
vi.mock('../src/arcade/FamilySetup', () => ({ FamilySetup: () => null }));
vi.mock('../src/arcade/PlayScene', () => ({ PlayScene: () => null }));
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
vi.mock('../src/arcade/LevelMap', () => ({ LevelMap: ({ onLevel }: { onLevel: (id: string) => void }) => <button onClick={() => onLevel('w1-1')}>Choose w1-1</button> }));
vi.mock('../src/arcade/registry', () => ({ arcadeShelfGames: () => [], arcadeGames: [] }));
vi.mock('../src/arcade/plays', async () => {
  const { flightLevel } = await import('../src/arcade/games/fruit-bat-flight/flight/levels');
  const level = (id: string) => { const l = flightLevel(id as 'w1-1'); return l ? { ...l, goals: [...l.goals] } : undefined; };
  const play = { level, levels: [level('w1-1')], speech: () => '', goal: () => '', Board: (props: unknown) => React.createElement('flight-board', props as Record<string, unknown>), Scene: () => null };
  return { arcadePlays: { 'fruit-bat-flight': play } };
});

const game: ArcadeGame = { id: 'fruit-bat-flight', name: 'Fruit Bat Flight', color: '#123', hero: 'Pip', tagline: 'Audit', surface: '#fff', subject: 'math', twoPlayer: false, worlds: [{ id: 'w1', name: 'Sunset Forest', detail: '', stars: 0 }] as ArcadeGame['worlds'] };
const served = FLIGHT_3D as Set<WorldId | 'endless'>;
afterEach(() => { served.clear(); vi.unstubAllGlobals(); });

/** Opens World 1 Level 1 at the given screen and largest-text scale, and starts the round. */
async function playW11(size: { width: number; height: number; insets: typeof screen.insets }) {
  Object.assign(screen, size, { fontScale: 2 });
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); vi.stubGlobal('__DEV__', false);
  db.raw = JSON.stringify({ ...emptySave(), learning: selectLearner(addLearner(undefined, 'Wren', 'wren'), 'wren') });
  let root!: ReturnType<typeof TestRenderer.create>;
  await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeGameScreen game={game}/></StoreProvider>); });
  await act(async () => { root.root.findAllByType('button').find(n => n.children.includes('Choose w1-1'))!.props.onClick(); });
  await act(async () => { root.root.findAll(n => String(n.type) === 'Button' && n.props.children === 'Show me & play')[0].props.onPress(); });
  await act(async () => { root.root.findAllByType('button').find(n => n.children.includes('Teach play'))!.props.onClick(); });
  const header = () => root.root.find(n => n.props.testID === 'arcade-header' && String(n.type) === 'View');
  const board = () => root.root.findAll(n => String(n.type) === 'flight-board')[0];
  const title = () => root.root.find(n => String(n.type) === 'Heading' && n.props.children === 'Fruit Bat Flight');
  const subtitle = () => root.root.find(n => String(n.type) === 'Copy' && String(n.props.children).startsWith('Sunset Forest'));
  const under = () => root.root.find(n => n.props.testID === 'arcade-under-sheets' && String(n.type) === 'View');
  return { root, header, board, title, subtitle, under };
}
const flat = (style: unknown): Record<string, unknown> => Object.assign({}, ...[style].flat(3).filter(Boolean) as object[]);

const phone = { width: 390, height: 844, insets: { top: 59, bottom: 34, left: 0, right: 0 } };
const landscape = { width: 844, height: 390, insets: { top: 0, bottom: 21, left: 59, right: 59 } };

describe('the header over the 3D flight, at the largest text', () => {
  it('in landscape stays one slim line at 1x, draws edge to edge, and gives the board its measured height', async () => {
    served.add('w1');
    const s = await playW11(landscape);
    try {
      expect(s.title().props.maxFontSizeMultiplier).toBe(1);
      expect(s.subtitle().props.maxFontSizeMultiplier).toBe(1);
      expect(flat(s.header().props.style)).toMatchObject({ position: 'absolute', top: 0, paddingLeft: 14 + 59, paddingRight: 14 + 59 });
      expect(flat(s.under().props.style)).toMatchObject({ marginLeft: -59, marginRight: -59, marginBottom: -21 });
      expect(s.board().props.overlayInsets).toEqual(landscape.insets);
      await act(async () => s.header().props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 844, height: 60.4 } } }));
      expect(s.board().props.overlayTop).toBe(61);
    } finally { await act(async () => { s.root.unmount(); }); }
  });

  it('in portrait keeps the 2x cap every overlaid game has, and the board still gets the measured height', async () => {
    served.add('w1');
    const s = await playW11(phone);
    try {
      expect(s.title().props.maxFontSizeMultiplier).toBe(2);
      expect(s.subtitle().props.maxFontSizeMultiplier).toBe(2);
      expect(flat(s.header().props.style)).toMatchObject({ position: 'absolute', paddingTop: 8 + 59 });
      await act(async () => s.header().props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 150 } } }));
      expect(s.board().props.overlayTop).toBe(150);
    } finally { await act(async () => { s.root.unmount(); }); }
  });

  it('with the switch empty, sits above today\'s board as before: not overlaid, no edge-to-edge, 2x cap', async () => {
    for (const size of [phone, landscape]) {
      const s = await playW11(size);
      try {
        expect(s.title().props.maxFontSizeMultiplier).toBe(2);
        expect(s.header().props.onLayout).toBeUndefined();
        expect(flat(s.header().props.style).position).toBeUndefined();
        expect(flat(s.under().props.style).marginLeft).toBeUndefined();
        expect(s.board().props.overlayTop).toBe(0);
        expect(s.board().props.overlayInsets).toBeUndefined();
      } finally { await act(async () => { s.root.unmount(); }); }
    }
  });
});
