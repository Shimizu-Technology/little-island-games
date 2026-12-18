/**
 * Issue #308: the arcade header mode seam. Each game chooses its in-round header from its own play entry
 * (`headerMode`), and the shared screen reads only that. The first block records today's header for every
 * real game and fails on any change to it, so moving Crab Crossing, Lagoon Run and Rail Parade onto the
 * seam is proven to change nothing they show.
 */
import React, { createContext } from 'react';
import TestRenderer, { act, type ReactTestInstance, type ReactTestRendererJSON } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StoreProvider } from '../src/state/Store';
import { ArcadeGameScreen } from '../src/arcade/ArcadeScreen';
import { arcadeGames } from '../src/arcade/registry';
import { emptySave } from '../src/state/validation';
import { addLearner, selectLearner } from '../src/learn/learners';
import type { ArcadeGame } from '../src/arcade/types';

const viewport = vi.hoisted(() => ({ width: 390, height: 844, fontScale: 1 }));
const safe = vi.hoisted(() => ({ top: 47, bottom: 34, left: 0, right: 0 }));
const rail = vi.hoisted(() => ({ on: false }));
const db = vi.hoisted(() => ({ raw: null as string | null }));

vi.mock('../src/state/storage', () => ({ storage: { get: async () => db.raw, set: async (raw: string) => { db.raw = raw; }, preserve: async () => {} } }));
vi.mock('../src/ui/fonts', () => ({ useNunitoLoaded: () => false }));
vi.mock('react-native', () => ({ View: 'View', TextInput: 'TextInput', ScrollView: 'ScrollView', useWindowDimensions: () => viewport, AppState: { addEventListener: () => ({ remove() {} }) } }));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => safe }));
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
  <button onClick={() => onLevel('endless')}>Choose endless</button>
</> }));
// The real play table, with its boards, pictures and goal lines stubbed so Node never loads a renderer.
vi.mock('../src/arcade/games/reef-builder/View', () => ({ ReefBoard: () => null }));
vi.mock('../src/arcade/games/shell-song/View', () => ({ SongBoard: () => null }));
vi.mock('../src/arcade/games/canoe-cargo/Art', () => ({ CargoScene: () => null }));
vi.mock('../src/arcade/games/canoe-cargo/View', () => ({ CargoBoard: () => null }));
vi.mock('../src/arcade/games/scrolling/Art', () => ({ Scenery: () => null }));
vi.mock('../src/arcade/games/scrolling/Teaching', () => ({ Rehearsal: () => null }));
vi.mock('../src/arcade/games/scrolling/Board', () => ({ ScrollBoard: () => null }));
vi.mock('../src/arcade/games/rail-parade/View', () => ({ RailBoard: () => null }));
vi.mock('../src/arcade/games/crab-crossing/View', () => ({ CrabBoard: () => null }));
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
// Rail Parade's 3D off switch is empty on this branch. The flag turns its first world and Free Play on, so the
// overlaid 3D parade header is recorded too.
vi.mock('../src/arcade/games/rail-parade/play/choose', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/arcade/games/rail-parade/play/choose')>();
  return { ...actual, playsRail3D: (level: Parameters<typeof actual.playsRail3D>[0]) => rail.on ? level === 'endless' || level.world === 'w1' : actual.playsRail3D(level) };
});
vi.mock('../src/arcade/plays', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/arcade/plays')>();
  const board = (props: object) => React.createElement('audit-board', props);
  return { ...actual, arcadePlays: Object.fromEntries(Object.entries(actual.arcadePlays).map(([id, play]) => [id, { ...play, Board: board, Scene: undefined, PauseExtra: undefined, goal: () => 'Goal' }])) };
});

const LARGEST = 3.12;
type Stage = 'map' | 'w1-1' | 'endless';
const fn = (_: string, value: unknown) => typeof value === 'function' ? '[function]' : value;
function findJSON(node: ReactTestRendererJSON | ReactTestRendererJSON[] | string | null, testID: string): ReactTestRendererJSON | null {
  if (!node || typeof node === 'string') return null;
  if (Array.isArray(node)) { for (const child of node) { const hit = findJSON(child, testID); if (hit) return hit; } return null; }
  if (node.props.testID === testID) return node;
  return findJSON(node.children as ReactTestRendererJSON[] | null, testID);
}
const press = (root: TestRenderer.ReactTestRenderer, label: string) => root.root.findAllByType('button').find(n => n.children.includes(label))!.props.onClick();
const board = (root: TestRenderer.ReactTestRenderer) => root.root.findAll(n => String(n.type) === 'audit-board')[0] as ReactTestInstance | undefined;

let root: TestRenderer.ReactTestRenderer | undefined;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); vi.stubGlobal('__DEV__', false);
  db.raw = JSON.stringify({ ...emptySave(), learning: selectLearner(addLearner(undefined, 'Tester', 'tester'), 'tester') });
});
afterEach(async () => {
  if (root) await act(async () => { root!.unmount(); });
  root = undefined; rail.on = false;
  vi.unstubAllGlobals();
});

async function mount(game: ArcadeGame, stage: Stage) {
  await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeGameScreen game={game}/></StoreProvider>); });
  if (stage === 'map') return root!;
  await act(async () => { press(root!, `Choose ${stage}`); });
  const start = root!.root.findAll(n => String(n.type) === 'Button' && (n.props.children === 'Show me & play' || n.props.children === 'Let’s play'))[0];
  await act(async () => { start.props.onPress(); });
  await act(async () => { press(root!, 'Teach play'); });
  expect(board(root!)).toBeDefined();
  return root!;
}

/** The header as rendered, and the frame it gives the board before and after the header reports its height. */
async function record(game: ArcadeGame, stage: Stage) {
  const r = await mount(game, stage);
  const header = () => JSON.stringify(findJSON(r.toJSON(), 'arcade-header'), fn);
  const frame = () => { const b = board(r); return b ? JSON.stringify({ overlayTop: b.props.overlayTop, overlayInsets: b.props.overlayInsets, width: b.props.width, height: b.props.height }) : 'no board'; };
  const lines = [header(), frame()];
  const node = r.root.findAll(n => n.props.testID === 'arcade-header' && String(n.type) === 'View')[0];
  for (const height of [60, 171.2]) {
    if (node?.props.onLayout) await act(async () => { node.props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: viewport.width, height } } }); });
    lines.push(header(), frame());
  }
  return lines.join('\n');
}

const views = [
  { label: 'portrait, default text', width: 390, height: 844, fontScale: 1, insets: { top: 47, bottom: 34, left: 0, right: 0 } },
  { label: 'landscape, largest text', width: 844, height: 390, fontScale: LARGEST, insets: { top: 0, bottom: 21, left: 59, right: 59 } },
];

describe('every 3D off switch as it is: each header renders exactly as before the seam', () => {
  for (const view of views) for (const game of arcadeGames) for (const stage of ['map', 'w1-1', 'endless'] as const) {
    it(`${game.id} · ${stage} · ${view.label}`, async () => {
      Object.assign(viewport, { width: view.width, height: view.height, fontScale: view.fontScale }); Object.assign(safe, view.insets);
      expect(await record(game, stage)).toMatchSnapshot();
    });
  }
  for (const view of views) for (const stage of ['w1-1', 'endless'] as const) {
    it(`rail-parade · 3D parade · ${stage} · ${view.label}`, async () => {
      Object.assign(viewport, { width: view.width, height: view.height, fontScale: view.fontScale }); Object.assign(safe, view.insets);
      rail.on = true;
      expect(await record(arcadeGames.find(g => g.id === 'rail-parade')!, stage)).toMatchSnapshot();
    });
  }
});
