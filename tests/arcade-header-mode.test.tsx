/**
 * Issue #308: the arcade header mode seam. Each game chooses its in-round header from its own play entry
 * (`headerMode`), and the shared screen reads only that. The first block records today's header for every
 * real game and fails on any change to it, so moving Crab Crossing, Lagoon Run and Rail Parade onto the
 * seam is proven to change nothing they show.
 */
import React, { createContext } from 'react';
import TestRenderer, { act, type ReactTestInstance, type ReactTestRendererJSON } from 'react-test-renderer';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StoreProvider } from '../src/state/Store';
import { ARCADE_CONTROLS_BAR, ArcadeGameScreen, arcadeOverlayTop } from '../src/arcade/ArcadeScreen';
import { arcadeGames } from '../src/arcade/registry';
import { emptySave } from '../src/state/validation';
import { addLearner, selectLearner } from '../src/learn/learners';
import type { ArcadeGame } from '../src/arcade/types';
import { restoreCargoSwitch } from './helpers/cargo-switch';

const viewport = vi.hoisted(() => ({ width: 390, height: 844, fontScale: 1 }));
const safe = vi.hoisted(() => ({ top: 47, bottom: 34, left: 0, right: 0 }));
const rail = vi.hoisted(() => ({ on: false }));
const db = vi.hoisted(() => ({ raw: null as string | null }));
// The test game's choices: its header mode, whether its board draws its own Pause, and what its board's
// control in the middle of the top bar has been tapped.
const testGame = vi.hoisted(() => ({ mode: undefined as string | undefined, boardPause: false, views: [] as { level: unknown; view: unknown }[], finishTaps: 0, lagoonMode: undefined as string | undefined, family: false }));
// Where the screen sends VoiceOver or TalkBack when a sheet closes.
const reader = vi.hoisted(() => ({ sent: [] as unknown[] }));
vi.mock('../src/components/readerFocus', () => ({ sendReaderTo: (node: unknown) => { reader.sent.push(node); } }));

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
vi.mock('../src/arcade/FamilySetup', () => ({ FamilySetup: ({ onMode }: { onMode: (mode: string) => void }) => <button onClick={() => onMode('together')}>Play together</button> }));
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
// These headers were recorded with Rail Parade's 3D off switch empty, so this file empties it before the game
// list loads and puts its worlds back at the end. The flag turns its first world and Free Play on, so the
// overlaid 3D parade header is recorded too.
const railPrior = vi.hoisted(() => ({ worlds: [] as string[] }));
vi.mock('../src/arcade/games/rail-parade/play/choose', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/arcade/games/rail-parade/play/choose')>();
  const served = actual.RAIL_3D as Set<string>;
  railPrior.worlds = [...served]; served.clear();
  return { ...actual, playsRail3D: (level: Parameters<typeof actual.playsRail3D>[0]) => rail.on ? level === 'endless' || level.world === 'w1' : actual.playsRail3D(level) };
});
// These headers were recorded with Palm Patrol's 3D off switch empty too, so this file empties it the same way
// before the game list loads and puts its worlds back at the end (PP1.11 ships World 1 and Endless on). Palm
// Patrol's 3D header is held by tests/patrol-switch.test.ts.
const palmPrior = vi.hoisted(() => ({ worlds: [] as string[] }));
vi.mock('../src/arcade/games/palm-patrol/play/switch', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/arcade/games/palm-patrol/play/switch')>();
  const served = actual.PALM_3D as Set<string>;
  palmPrior.worlds = [...served]; served.clear();
  return actual;
});
// Canoe Cargo's switch is emptied the same way (tests/helpers/cargo-switch.ts). Its 3D header is held by
// tests/cargo-play-switch.test.ts.
vi.mock('../src/arcade/games/canoe-cargo/play/switch', async importOriginal => (await import('./helpers/cargo-switch')).emptyCargoSwitch(await importOriginal()));
vi.mock('../src/arcade/plays', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/arcade/plays')>();
  const { reefLevel, reefLevels } = await import('../src/arcade/games/reef-builder/engine');
  const board = (props: object) => React.createElement('audit-board', props);
  // A test game, not a real game's code: its board draws a control in the middle of the top bar, and its own
  // Pause when the test asks for one.
  const testBoard = (props: { onPause?: () => void }) => React.createElement('audit-board', props,
    React.createElement('PressableScale', { testID: 'board-finish', accessibilityRole: 'button', accessibilityLabel: 'Finish', onPress: () => { testGame.finishTaps++; }, style: { position: 'absolute', top: 2, left: 150, width: 90, height: 44 } }),
    testGame.boardPause ? React.createElement('PressableScale', { testID: 'board-pause', accessibilityRole: 'button', accessibilityLabel: 'Pause', onPress: props.onPause }) : null);
  const testPlay = {
    level: reefLevel, levels: reefLevels, speech: () => '', goal: () => 'Goal', clearedTitle: 'Done', learningSkill: () => null, Board: testBoard,
    headerMode: (level: unknown, view: unknown) => { testGame.views.push({ level, view }); return testGame.mode; },
    get familyMatch() { return testGame.family; },
  };
  return { ...actual, arcadePlays: { ...Object.fromEntries(Object.entries(actual.arcadePlays).map(([id, play]) => [id, { ...play, Board: board, Scene: undefined, PauseExtra: undefined, goal: () => 'Goal', ...(play.headerMode && { headerMode: (level: never, view: never) => (id === 'lagoon-run' && testGame.lagoonMode) || play.headerMode!(level, view) }) }])), 'header-test': testPlay } };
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
  Object.assign(testGame, { mode: undefined, boardPause: false, views: [], finishTaps: 0, lagoonMode: undefined, family: false }); reader.sent = [];
  Object.assign(viewport, { width: 390, height: 844, fontScale: 1 }); Object.assign(safe, { top: 47, bottom: 34, left: 0, right: 0 });
  vi.unstubAllGlobals();
});

afterAll(restoreCargoSwitch);
afterAll(async () => {
  const served = (await import('../src/arcade/games/rail-parade/play/choose')).RAIL_3D as Set<string>;
  served.clear(); for (const w of railPrior.worlds) served.add(w);
  const palm = (await import('../src/arcade/games/palm-patrol/play/switch')).PALM_3D as Set<string>;
  palm.clear(); for (const w of palmPrior.worlds) palm.add(w);
});

// A ref to a drawn element names its type and label, so a test can see where the screen reader was sent.
const createNodeMock = (element: React.ReactElement<{ accessibilityLabel?: string; children?: unknown }>) => ({ type: String(element.type), label: element.props.accessibilityLabel ?? element.props.children, scrollTo() {} });
// The before/after baseline records refs as the renderer leaves them, so only the reader tests fill them in.
const nodes = vi.hoisted(() => ({ mock: false }));
async function mount(game: ArcadeGame, stage: Stage, together = false) {
  await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeGameScreen game={game}/></StoreProvider>, nodes.mock ? { createNodeMock } : undefined); });
  if (stage === 'map') return root!;
  await act(async () => { press(root!, `Choose ${stage}`); });
  if (together) await act(async () => { press(root!, 'Play together'); });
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

const testCove = { ...arcadeGames.find(g => g.id === 'reef-builder')!, id: 'header-test', name: 'Test Cove' } as unknown as ArcadeGame;
const flat = (style: unknown) => Object.assign({}, ...[style].flat(9).filter(Boolean)) as Record<string, unknown>;
const headerOf = (r: TestRenderer.ReactTestRenderer) => r.root.findAll(n => n.props.testID === 'arcade-header' && String(n.type) === 'View')[0] as ReactTestInstance | undefined;
const hosts = (node: ReactTestInstance, ...types: string[]) => node.findAll(n => types.includes(String(n.type)));
const labelled = (node: ReactTestInstance, label: string) => node.findAll(n => String(n.type) === 'PressableScale' && n.props.accessibilityLabel === label)[0];
const buttonText = (r: TestRenderer.ReactTestRenderer, text: string) => r.root.findAll(n => String(n.type) === 'Button' && n.props.children === text)[0] as ReactTestInstance | undefined;
const scales = [['default text', 1], ['largest text', LARGEST]] as const;

async function playTestGame(mode: string | undefined, fontScale = 1) {
  testGame.mode = mode; viewport.fontScale = fontScale;
  return mount(testCove, 'w1-1');
}

describe('header modes, with a test game entry', () => {
  it('asks the entry only during a round, with the round\'s level, the window size and the number of players', async () => {
    await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeGameScreen game={testCove}/></StoreProvider>); });
    await act(async () => { press(root!, 'Choose w1-1'); });
    // On the map and the level card the header always sits above, so the entry is not asked.
    expect(testGame.views).toEqual([]);
    await act(async () => { root!.unmount(); }); root = undefined;
    await playTestGame(undefined);
    expect(testGame.views.length).toBeGreaterThan(0);
    for (const { level, view } of testGame.views) { expect((level as { id: string }).id).toBe('w1-1'); expect(view).toEqual({ width: 390, height: 844, players: 1 }); }
  });

  it('asks with "endless" in Free Play', async () => {
    await mount(testCove, 'endless');
    expect(testGame.views.length).toBeGreaterThan(0);
    for (const { level } of testGame.views) expect(level).toBe('endless');
  });

  it('asks with two players when a family plays together', async () => {
    testGame.family = true;
    await mount(testCove, 'w1-1', true);
    expect(testGame.views.length).toBeGreaterThan(0);
    for (const { view } of testGame.views) expect(view).toEqual({ width: 390, height: 844, players: 2 });
  });

  it('no mode keeps the header above the board, as for every game without one', async () => {
    const r = await playTestGame(undefined), header = headerOf(r)!;
    expect(flat(header.props.style).position).toBeUndefined();
    expect(header.props.onLayout).toBeUndefined();
    expect(board(r)!.props.overlayTop).toBe(0);
  });

  for (const [label, scale] of scales) it(`"overlay": the see-through header over the board, title included, at its measured height (${label})`, async () => {
    const r = await playTestGame('overlay', scale), header = headerOf(r)!;
    expect(flat(header.props.style)).toMatchObject({ position: 'absolute', top: 0, left: 0, right: 0, zIndex: 10, backgroundColor: '#173D4AAA', paddingVertical: 8 });
    expect(hosts(header, 'Heading').map(h => h.props.children)).toEqual(['Test Cove']);
    expect(hosts(header, 'Copy').map(h => h.props.children)).toEqual(['Little Lagoon · Level\u00a01']);
    // Largest text: every line in the header stops growing at 2x.
    for (const text of hosts(header, 'Heading', 'Copy', 'Button')) expect(text.props.maxFontSizeMultiplier).toBe(2);
    for (const height of [171.2, 60]) {
      await act(async () => { header.props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 390, height } } }); });
      expect(board(r)!.props.overlayTop).toBe(Math.ceil(height));
    }
  });

  for (const [label, scale] of scales) it(`"controls": only Back and Pause, exactly 48 pt below the top safe area (${label})`, async () => {
    const r = await playTestGame('controls', scale), header = headerOf(r)!;
    const style = flat(header.props.style);
    // The route keeps this screen below the top safe area, so the bar's top is the safe area's edge.
    expect(style).toMatchObject({ position: 'absolute', top: 0, left: 0, right: 0, zIndex: 10, height: ARCADE_CONTROLS_BAR, paddingTop: 0 });
    expect(ARCADE_CONTROLS_BAR).toBe(48);
    expect(style.backgroundColor).toBeUndefined();
    expect(header.props.onLayout).toBeUndefined();
    // No title, no subtitle and no other text: nothing in the bar grows with the text size.
    expect(hosts(header, 'Heading', 'Copy', 'Button')).toHaveLength(0);
    const buttons = hosts(header, 'PressableScale');
    expect(buttons.map(b => b.props.accessibilityLabel)).toEqual(['Map', 'Pause']);
    // No dark bar sits behind them, so they keep the shell's border rather than the overlay's light one.
    for (const b of buttons) expect(flat(b.props.style)).toMatchObject({ width: 44, height: 44, minWidth: 44, minHeight: 44, borderColor: '#E8D8BE' });
    expect(board(r)!.props.overlayTop).toBe(48);
  });

  it('"controls": a control the board draws in the middle of the bar still gets taps', async () => {
    const r = await playTestGame('controls'), header = headerOf(r)!;
    // Only Back and Pause catch touches. The bar and its middle let touches through to the board below.
    expect(header.props.pointerEvents).toBe('box-none');
    const middle = header.findAll(n => n.props.testID === 'arcade-header-middle' && String(n.type) === 'View')[0];
    expect(middle.props.pointerEvents).toBe('box-none');
    expect(flat(middle.props.style).flex).toBe(1);
    const inButton = (n: ReactTestInstance) => { for (let p: ReactTestInstance | null = n.parent; p && p !== header; p = p.parent) if (String(p.type) === 'PressableScale') return true; return false; };
    for (const view of hosts(header, 'View').filter(v => !inButton(v))) expect(view.props.pointerEvents, view.props.testID).toBe('box-none');
    // The board's control sits between Back (14 to 58 pt) and Pause (332 to 376 pt), inside the bar's 48 pt.
    const finish = r.root.findAll(n => n.props.testID === 'board-finish')[0];
    const at = flat(finish.props.style) as { top: number; left: number; width: number; height: number };
    expect(at.left).toBeGreaterThanOrEqual(58); expect(at.left + at.width).toBeLessThanOrEqual(332); expect(at.top + at.height).toBeLessThanOrEqual(48);
    await act(async () => { finish.props.onPress(); });
    expect(testGame.finishTaps).toBe(1);
  });

  it('"controls": where the route draws edge to edge, the bar adds the top safe area itself', async () => {
    testGame.lagoonMode = 'controls';
    const r = await mount(arcadeGames.find(g => g.id === 'lagoon-run')!, 'w1-1'), header = headerOf(r)!;
    expect(flat(header.props.style)).toMatchObject({ height: 47 + 48, paddingTop: 47 });
    expect(board(r)!.props.overlayTop).toBe(47 + 48);
  });

  for (const [label, scale] of scales) it(`"side": the header moves into the side margins and the board keeps the full height (${label})`, async () => {
    Object.assign(viewport, { width: 844, height: 390 });
    const r = await playTestGame('side', scale), header = headerOf(r)!;
    expect(flat(header.props.style)).toMatchObject({ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, zIndex: 10, flexDirection: 'row', justifyContent: 'space-between' });
    expect(header.props.pointerEvents).toBe('box-none');
    expect(header.props.onLayout).toBeUndefined();
    const side = header.findAll(n => n.props.testID === 'arcade-header-side' && String(n.type) === 'View')[0];
    expect(flat(side.props.style).maxWidth).toBe(200);
    expect(labelled(side, 'Map')).toBeDefined();
    expect(hosts(side, 'Heading').map(h => h.props.children)).toEqual(['Test Cove']);
    expect(hosts(side, 'Copy').map(h => h.props.children)).toEqual(['Little Lagoon · Level\u00a01']);
    // Largest text: every line in the header stops growing at 2x.
    for (const text of hosts(header, 'Heading', 'Copy', 'Button')) expect(text.props.maxFontSizeMultiplier).toBe(2);
    expect(labelled(header, 'Pause')).toBeDefined();
    // Pause sits over the scene with no dark bar behind it, so Back and Pause keep the shell's border.
    for (const label of ['Map', 'Pause']) expect(flat(labelled(header, label).props.style).borderColor).toBe('#E8D8BE');
    // The title and subtitle sit on the column's dark fill, so they use the light ink.
    expect(flat(side.props.style).backgroundColor).toBe('#173D4AAA');
    expect(hosts(side, 'Heading')[0].props.style.color).toBe('#FFFDF8');
    expect(board(r)!.props.overlayTop).toBe(0);
    expect(testGame.views.map(call => call.view)).toContainEqual({ width: 844, height: 390, players: 1 });
  });

  it('"hidden": no header, and the board keeps the full height', async () => {
    testGame.boardPause = true;
    const r = await playTestGame('hidden');
    expect(headerOf(r)).toBeUndefined();
    expect(board(r)!.props.overlayTop).toBe(0);
    expect(r.root.findAll(n => String(n.type) === 'Heading' && n.props.children === 'Test Cove')).toHaveLength(0);
  });

  for (const mode of [undefined, 'overlay', 'controls', 'side', 'hidden']) it(`Pause, How to play and the map stay reachable in ${mode ? `"${mode}"` : 'no mode'}`, async () => {
    testGame.boardPause = mode === 'hidden';
    const r = await playTestGame(mode);
    // In "hidden" the board's own Pause is the way in; otherwise the header's.
    const pause = mode === 'hidden' ? r.root.findAll(n => n.props.testID === 'board-pause')[0] : labelled(headerOf(r)!, 'Pause');
    expect(pause.props.accessibilityRole).toBe('button');
    expect(pause.props.accessibilityLabel).toBe('Pause');
    expect(buttonText(r, 'Resume play')).toBeUndefined();
    await act(async () => { pause.props.onPress(); });
    expect(buttonText(r, 'Resume play')).toBeDefined();
    expect(buttonText(r, 'Back to level map')).toBeDefined();
    await act(async () => { buttonText(r, 'How to play')!.props.onPress(); });
    expect(r.root.findAllByType('button').some(n => n.children.includes('Teach play'))).toBe(true);
  });

  for (const mode of [undefined, 'overlay', 'controls', 'side', 'hidden']) it(`the board's onPause opens the same Pause sheet as the header's Pause in ${mode ? `"${mode}"` : 'no mode'}`, async () => {
    const r = await playTestGame(mode);
    const onPause = board(r)!.props.onPause as () => void;
    if (mode !== 'hidden') expect(labelled(headerOf(r)!, 'Pause').props.onPress).toBe(onPause);
    await act(async () => { onPause(); });
    expect(buttonText(r, 'Resume play')).toBeDefined();
  });

  it('writes the height contract down: where the board frames from in each mode', () => {
    for (const topSafe of [0, 47]) {
      expect(arcadeOverlayTop('overlay', 172, topSafe)).toBe(172);
      expect(arcadeOverlayTop('controls', 172, topSafe)).toBe(topSafe + 48);
      expect(arcadeOverlayTop('side', 172, topSafe)).toBe(0);
      expect(arcadeOverlayTop('hidden', 172, topSafe)).toBe(0);
      expect(arcadeOverlayTop(undefined, 172, topSafe)).toBe(0);
    }
  });
});

describe('the screen reader after a sheet closes', () => {
  beforeEach(() => { nodes.mock = true; });
  afterEach(() => { nodes.mock = false; });
  it('goes to the title in "overlay" and with no mode', async () => {
    for (const mode of ['overlay', undefined]) {
      const r = await playTestGame(mode);
      await act(async () => { labelled(headerOf(r)!, 'Pause').props.onPress(); });
      await act(async () => { buttonText(r, 'Resume play')!.props.onPress(); });
      expect(reader.sent.at(-1)).toMatchObject({ type: 'Heading', label: 'Test Cove' });
      await act(async () => { r.unmount(); }); root = undefined; reader.sent = [];
    }
  });

  it('goes to Pause in "controls", which has no title, after Pause, Leave and Show me close', async () => {
    const r = await playTestGame('controls'), header = headerOf(r)!;
    // Show me closing as the round starts already sent the reader to Pause.
    expect(reader.sent.at(-1)).toMatchObject({ type: 'PressableScale', label: 'Pause' });
    reader.sent = [];
    await act(async () => { labelled(header, 'Pause').props.onPress(); });
    expect(reader.sent).toEqual([]);
    await act(async () => { buttonText(r, 'Resume play')!.props.onPress(); });
    expect(reader.sent).toHaveLength(1);
    expect(reader.sent[0]).toMatchObject({ type: 'PressableScale', label: 'Pause' });
    await act(async () => { labelled(headerOf(r)!, 'Map').props.onPress(); });
    await act(async () => { buttonText(r, 'Keep playing')!.props.onPress(); });
    expect(reader.sent.at(-1)).toMatchObject({ type: 'PressableScale', label: 'Pause' });
    await act(async () => { labelled(headerOf(r)!, 'Pause').props.onPress(); });
    await act(async () => { buttonText(r, 'How to play')!.props.onPress(); });
    await act(async () => { press(r, 'Teach play'); });
    // Show me returns to the Pause sheet, so the reader moves only when play resumes.
    expect(reader.sent).toHaveLength(2);
    await act(async () => { buttonText(r, 'Resume play')!.props.onPress(); });
    expect(reader.sent).toHaveLength(3);
    expect(reader.sent.at(-1)).toMatchObject({ type: 'PressableScale', label: 'Pause' });
  });
});

describe('a board\'s onPause only pauses a live round with no other sheet open', () => {
  const reef = () => arcadeGames.find(g => g.id === 'reef-builder')!;

  it('does not open Pause over the result, in the same moment or later', async () => {
    const r = await mount(reef(), 'w1-1'), { onResult, onPause } = board(r)!.props as { onResult: (result: object) => void; onPause: () => void };
    await act(async () => { onResult({ cleared: true, stars: 3, score: 40, detail: '' }); onPause(); });
    expect(board(r)).toBeUndefined();
    expect(buttonText(r, 'Resume play')).toBeUndefined();
    await act(async () => { onPause(); });
    expect(buttonText(r, 'Resume play')).toBeUndefined();
  });

  it('does not wait behind "Back to the map?" and open when the child keeps playing', async () => {
    const r = await mount(reef(), 'w1-1'), held = board(r)!.props.onPause as () => void;
    await act(async () => { labelled(headerOf(r)!, 'Map').props.onPress(); });
    expect(buttonText(r, 'Keep playing')).toBeDefined();
    // Both the board's current onPause and a copy it took before the sheet opened.
    await act(async () => { (board(r)!.props.onPause as () => void)(); held(); });
    await act(async () => { buttonText(r, 'Keep playing')!.props.onPress(); });
    expect(buttonText(r, 'Resume play')).toBeUndefined();
    expect(board(r)).toBeDefined();
    await act(async () => { held(); });
    expect(buttonText(r, 'Resume play')).toBeDefined();
  });

  it('is one function for the whole screen, shared with the header\'s Pause', async () => {
    const r = await playTestGame('controls'), first = board(r)!.props.onPause;
    expect(labelled(headerOf(r)!, 'Pause').props.onPress).toBe(first);
    await act(async () => { labelled(headerOf(r)!, 'Map').props.onPress(); });
    await act(async () => { buttonText(r, 'Keep playing')!.props.onPress(); });
    expect(board(r)!.props.onPause).toBe(first);
  });
});
