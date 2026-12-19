/**
 * The shared screen around Fruit Bat's 3D flight (p1.04), with the real play table: the screen knows no game,
 * and Fruit Bat opts in through its own entry (plays.tsx). A switched-on level draws edge to edge (`edgeToEdge`)
 * behind the see-through header in portrait and behind only Back and Pause in landscape (`headerMode`), with
 * its own Helper text (`helperDetail`) and finish title (`clearedTitle`). With the switch empty, as it ships,
 * the screen shows Fruit Bat exactly as on program/4.0, and Lagoon Run keeps its own edge-to-edge screen.
 */
import React, { createContext } from 'react';
import TestRenderer, { act, type ReactTestInstance } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StoreProvider } from '../src/state/Store';
import { ARCADE_CONTROLS_BAR, ArcadeGameScreen } from '../src/arcade/ArcadeScreen';
import { arcadeGames } from '../src/arcade/registry';
import { emptySave } from '../src/state/validation';
import { addLearner, selectLearner } from '../src/learn/learners';
import { FLIGHT_3D } from '../src/arcade/games/fruit-bat-flight/play/choose';
import type { ArcadeGame, WorldId } from '../src/arcade/types';

const screen = vi.hoisted(() => ({ width: 390, height: 844, fontScale: 2, insets: { top: 0, bottom: 0, left: 0, right: 0 } }));
const db = vi.hoisted(() => ({ raw: null as string | null }));
vi.mock('../src/state/storage', () => ({ storage: { get: async () => db.raw, set: async (raw: string) => { db.raw = raw; }, preserve: async () => {} } }));
vi.mock('../src/ui/fonts', () => ({ useNunitoLoaded: () => false }));
vi.mock('react-native', () => ({ View: 'View', TextInput: 'TextInput', ScrollView: 'ScrollView', useWindowDimensions: () => ({ width: screen.width, height: screen.height, fontScale: screen.fontScale }), AppState: { addEventListener: () => ({ remove() {} }) } }));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => screen.insets }));
vi.mock('react-native-svg', () => ({ default: 'Svg', Rect: 'Rect' }));
vi.mock('expo-router', () => { const navigation = { setOptions() {} }; return { router: { replace() {} }, useNavigation: () => navigation }; });
vi.mock('../src/atmosphere/GlobalWeatherLayer', () => ({ GlobalWeatherLayer: () => null }));
vi.mock('../src/atmosphere/AtmosphereHeader', () => ({ AtmosphereHeader: () => null }));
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
vi.mock('../src/arcade/LevelMap', () => ({ LevelMap: ({ onLevel }: { onLevel: (id: string) => void }) => <>
  <button onClick={() => onLevel('w1-1')}>Choose w1-1</button>
  <button onClick={() => onLevel('w2-1')}>Choose w2-1</button>
  <button onClick={() => onLevel('endless')}>Choose endless</button>
</> }));
// The real play table, with its boards, pictures and lessons stubbed so Node never loads a renderer.
vi.mock('../src/arcade/games/reef-builder/View', () => ({ ReefBoard: () => null }));
vi.mock('../src/arcade/games/shell-song/View', () => ({ SongBoard: () => null }));
vi.mock('../src/arcade/games/canoe-cargo/Art', () => ({ CargoScene: () => null }));
vi.mock('../src/arcade/games/canoe-cargo/View', () => ({ CargoBoard: () => null }));
vi.mock('../src/arcade/games/scrolling/Art', () => ({ Scenery: () => null }));
vi.mock('../src/arcade/games/scrolling/Teaching', () => ({ Rehearsal: () => null }));
vi.mock('../src/arcade/games/scrolling/Board', () => ({ ScrollBoard: () => null }));
vi.mock('../src/arcade/games/rail-parade/View', () => ({ RailBoard: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/Board', () => ({ CrossingBoard: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseMeter', () => ({ CrossingPauseMeter: () => null }));
vi.mock('../src/arcade/games/rail-parade/play/Board', () => ({ ParadeBoard: () => null }));
vi.mock('../src/arcade/games/rail-parade/play/PauseMeter', () => ({ RailPauseMeter: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/ShowMe', () => ({ CrossingLesson: () => null }));
vi.mock('../src/arcade/games/grid/Art', () => ({ GridBackdrop: () => null }));
vi.mock('../src/arcade/games/grid/Teaching', () => ({ GridTeaching: () => null }));
vi.mock('../src/arcade/action/Art', () => ({ Scene: () => null }));
vi.mock('../src/arcade/action/Teaching', () => ({ Demo: () => null, actionInstruction: () => 'Goal' }));
vi.mock('../src/arcade/action/Playfield', () => ({ BeachBoard: () => null, PalmBoard: () => null }));
vi.mock('../src/arcade/plays', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/arcade/plays')>();
  // Every real entry as it is, except that its board is a stand-in that records what the screen gives it.
  const board = (props: object) => React.createElement('audit-board', props);
  return { ...actual, arcadePlays: Object.fromEntries(Object.entries(actual.arcadePlays).map(([id, play]) => [id, { ...play, Board: board, Scene: undefined, PauseExtra: undefined }])) };
});

const flight = arcadeGames.find(g => g.id === 'fruit-bat-flight')! as ArcadeGame;
const lagoon = arcadeGames.find(g => g.id === 'lagoon-run')! as ArcadeGame;
const served = FLIGHT_3D as Set<WorldId | 'endless'>;
const flat = (style: unknown): Record<string, unknown> => Object.assign({}, ...[style].flat(9).filter(Boolean) as object[]);
const press = (root: TestRenderer.ReactTestRenderer, label: string) => root.root.findAllByType('button').find(n => n.children.includes(label))!.props.onClick();

let root: TestRenderer.ReactTestRenderer | undefined;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); vi.stubGlobal('__DEV__', false);
  db.raw = JSON.stringify({ ...emptySave(), learning: selectLearner(addLearner(undefined, 'Wren', 'wren'), 'wren') });
});
afterEach(async () => {
  if (root) await act(async () => { root!.unmount(); });
  root = undefined; served.clear(); vi.unstubAllGlobals();
});

type Size = { width: number; height: number; insets: typeof screen.insets };
/** Opens a level at the given screen and the largest text, reads its card, and starts the round. */
async function play(game: ArcadeGame, stage: 'w1-1' | 'w2-1' | 'endless', size: Size) {
  Object.assign(screen, size, { fontScale: 2 });
  await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeGameScreen game={game}/></StoreProvider>); });
  const r = root!;
  await act(async () => { press(r, `Choose ${stage}`); });
  const toggle = (label: string) => r.root.findAll(n => String(n.type) === 'ToggleRow' && n.props.label === label)[0];
  const cardHelper = toggle('Helper')?.props.detail as string | undefined;
  await act(async () => { r.root.findAll(n => String(n.type) === 'Button' && (n.props.children === 'Show me & play' || n.props.children === 'Let’s play'))[0].props.onPress(); });
  await act(async () => { press(r, 'Teach play'); });
  const header = () => r.root.find(n => n.props.testID === 'arcade-header' && String(n.type) === 'View');
  const board = () => r.root.findAll(n => String(n.type) === 'audit-board')[0] as ReactTestInstance;
  const under = () => r.root.find(n => n.props.testID === 'arcade-under-sheets' && String(n.type) === 'View');
  const pauseHelper = async () => {
    await act(async () => { r.root.findAll(n => String(n.type) === 'PressableScale' && n.props.accessibilityLabel === 'Pause')[0].props.onPress(); });
    const detail = toggle('Helper').props.detail as string;
    await act(async () => { r.root.findAll(n => String(n.type) === 'Button' && n.props.children === 'Resume play')[0].props.onPress(); });
    return detail;
  };
  /** The board reports a cleared round; the result card's title. */
  const clearedTitle = async () => {
    const b = board();
    await act(async () => { b.props.onResult({ cleared: true, outcome: 'cleared', stars: 3, score: 12, detail: '12 palms passed' }, false); });
    return r.root.findAll(n => String(n.type) === 'Heading' && n.props.style?.fontSize === 28)[0]?.props.children as string;
  };
  return { header, board, under, cardHelper, pauseHelper, clearedTitle };
}

const phone = { width: 390, height: 844, insets: { top: 59, bottom: 34, left: 0, right: 0 } };
const phoneSide = { width: 844, height: 390, insets: { top: 0, bottom: 21, left: 59, right: 59 } };
// An iPad on its side keeps a top safe area, so the bar's own top padding shows.
const padSide = { width: 1180, height: 820, insets: { top: 24, bottom: 20, left: 0, right: 0 } };
const TODAY_HELPER = 'Slower play. Five hearts. Same stars.';
const TODAY_ENDLESS_HELPER = 'Slower flight. One heart in free play. No level stars.';

describe('a level the switch plays', () => {
  for (const [label, size] of [['phone on its side', phoneSide], ['iPad on its side', padSide]] as const) {
    it(`in landscape shows only Back and Pause, 48 pt below the top safe area, over a full-bleed board (${label})`, async () => {
      served.add('w1');
      const s = await play(flight, 'w1-1', size);
      const bar = flat(s.header().props.style);
      expect(bar).toMatchObject({ position: 'absolute', top: 0, paddingTop: size.insets.top, height: size.insets.top + ARCADE_CONTROLS_BAR, paddingLeft: 14 + size.insets.left, paddingRight: 14 + size.insets.right });
      expect(bar.paddingTop).toBe(size.insets.top);
      expect(flat(s.under().props.style)).toMatchObject({ marginTop: -size.insets.top, marginBottom: -size.insets.bottom, marginLeft: -size.insets.left, marginRight: -size.insets.right });
      expect(s.board().props.overlayInsets).toEqual(size.insets);
      expect(s.board().props.overlayTop).toBe(size.insets.top + ARCADE_CONTROLS_BAR);
    });
  }

  it('in portrait draws under the see-through header, edge to edge, and gives the board the header\'s measured height', async () => {
    served.add('w1');
    const s = await play(flight, 'w1-1', phone);
    expect(flat(s.header().props.style)).toMatchObject({ position: 'absolute', paddingTop: 8 + 59 });
    expect(flat(s.under().props.style)).toMatchObject({ marginTop: -59, marginBottom: -34 });
    expect(s.board().props.overlayInsets).toEqual(phone.insets);
    await act(async () => s.header().props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 150 } } }));
    expect(s.board().props.overlayTop).toBe(150);
  });

  it('shows its own Helper text on the card and the Pause sheet, and its own finish title', async () => {
    served.add('w1');
    const s = await play(flight, 'w1-1', phone);
    const own = 'Wider openings, a gentler fall and a slower flight. Five hearts. Same stars.';
    expect(s.cardHelper).toBe(own);
    expect(await s.pauseHelper()).toBe(own);
    expect(await s.clearedTitle()).toBe('What a glide!');
  });

  it('leaves a world still off in the same build exactly as today', async () => {
    served.add('w1'); served.add('endless');
    const s = await play(flight, 'w2-1', phoneSide);
    expect(flat(s.header().props.style).position).toBeUndefined();
    expect(flat(s.under().props.style).marginLeft).toBeUndefined();
    expect(s.board().props.overlayInsets).toBeUndefined();
    expect(s.cardHelper).toBe(TODAY_HELPER);
    expect(await s.clearedTitle()).toBe('Golden wings!');
  });
});

describe('with the switch empty, as it ships', () => {
  for (const stage of ['w1-1', 'endless'] as const) for (const [label, size] of [['portrait', phone], ['landscape', phoneSide]] as const) {
    it(`${stage}, ${label}: the header above today's board, inside the safe areas, with today's Helper text and finish title`, async () => {
      const s = await play(flight, stage, size);
      const header = s.header();
      expect(header.props.onLayout).toBeUndefined();
      expect(flat(header.props.style).position).toBeUndefined();
      expect(flat(header.props.style).paddingTop).toBeUndefined();
      expect(header.findAll(n => String(n.type) === 'Heading').map(h => h.props.maxFontSizeMultiplier)).toEqual([(await import('../src/arcade/roundHeaderFit')).roundHeaderText({ width: size.width, height: size.height, fontScale: 2, name: flight.name, line: header.findAll(n => String(n.type) === 'Copy')[0].props.children, cap: 2, headerWidth: size.width - size.insets.left - size.insets.right }).name]);
      const under = flat(s.under().props.style);
      for (const side of ['marginTop', 'marginBottom', 'marginLeft', 'marginRight']) expect(under[side], side).toBeUndefined();
      expect(s.board().props.overlayTop).toBe(0);
      expect(s.board().props.overlayInsets).toBeUndefined();
      const helper = stage === 'endless' ? TODAY_ENDLESS_HELPER : TODAY_HELPER;
      expect(s.cardHelper).toBe(helper);
      expect(await s.pauseHelper()).toBe(helper);
      expect(await s.clearedTitle()).toBe('Golden wings!');
    });
  }
});

describe('Lagoon Run, which draws edge to edge from its own route', () => {
  it('keeps its header padding and board insets, and the screen adds no margins of its own', async () => {
    const s = await play(lagoon, 'w1-1', phoneSide);
    expect(flat(s.header().props.style)).toMatchObject({ position: 'absolute', paddingTop: 8, paddingLeft: 14 + 59, paddingRight: 14 + 59 });
    const under = flat(s.under().props.style);
    for (const side of ['marginTop', 'marginBottom', 'marginLeft', 'marginRight']) expect(under[side], side).toBeUndefined();
    expect(s.board().props.overlayInsets).toEqual(phoneSide.insets);
  });
});
