/**
 * Issue #279 (BB1.11): 3D Beach Ball on the real arcade screen. Beach Ball's own play entry picks its header from
 * the shared header modes: "controls" (only Back and Pause in a 48 pt bar) for solo play in portrait and on an
 * iPad, and "hidden" for two players and short landscape phones, where the board's Pause opens the real Pause
 * sheet. The screen also gives Beach Ball's lesson and Helper words the level, and holds Player 2's saved learner
 * through Play again. Beach Ball's 3D switch ships empty, so a test switch turns worlds on here, the way
 * `tests/arcade-family-setup.test.tsx` does. All names here are made up.
 */
import React, { createContext } from 'react';
import TestRenderer, { act, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ARCADE_CONTROLS_BAR, ArcadeGameScreen } from '../src/arcade/ArcadeScreen';
import { coralIslander } from '../src/arcade/familyLearners';
import { arcadePlays } from '../src/arcade/plays';
import { arcadeGames } from '../src/arcade/registry';
import { beachFraming, TOP_BAR_PT } from '../src/arcade/games/beach-ball/play/framing';
import { BEACH_3D } from '../src/arcade/games/beach-ball/play/choose';
import { BEACH_TEACHING } from '../src/arcade/games/beach-ball/play/cardWords';
import { defaultLook } from '../src/islander/look';
import type { Learner } from '../src/learn/learners';
import { starterPerson } from '../src/personalization/model';
import { StoreProvider, useStore } from '../src/state/Store';
import { emptySave, parseSave } from '../src/state/validation';
import { emptyArcade } from '../src/arcade/progress';
import { beachPlayResult } from '../src/arcade/games/beach-ball/play/engine';
import { dareMarked } from '../src/arcade/saveAction';
import { progressFor } from '../src/state/challengeDrafts';
import { ALL_3D, MIXED_3D, MODES, ROUNDS } from './helpers/beach-rounds';
import { DARE_SEEDS, ONE_SEED, dareRecord, handed, playDare, playTogether } from './helpers/beach-dares';

const viewport = vi.hoisted(() => ({ width: 390, height: 844, fontScale: 1 }));
const beach = vi.hoisted(() => ({ on: false, worlds: ['w1', 'endless'] as string[] }));
const db = vi.hoisted(() => ({ raw: null as string | null }));
// The level each of Beach Ball's lesson pieces was given, as the screen asked for them.
const asked = vi.hoisted(() => ({ teach: [] as unknown[], detail: [] as unknown[], helper: [] as unknown[] }));
// Where the screen sends VoiceOver or TalkBack when a sheet closes.
const reader = vi.hoisted(() => ({ sent: [] as unknown[] }));
vi.mock('../src/components/readerFocus', () => ({ sendReaderTo: (node: unknown) => { reader.sent.push(node); } }));
vi.mock('../src/state/storage', () => ({ storage: { get: async () => db.raw, set: async (raw: string) => { db.raw = raw; }, preserve: async () => {} } }));
vi.mock('../src/ui/fonts', () => ({ useNunitoLoaded: () => false }));
vi.mock('react-native', () => ({ View: 'View', TextInput: 'TextInput', ScrollView: 'ScrollView', useWindowDimensions: () => viewport, AppState: { addEventListener: () => ({ remove() {} }) } }));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }) }));
vi.mock('react-native-svg', () => ({ default: 'Svg', Rect: 'Rect', Circle: 'Circle', Path: 'Path' }));
vi.mock('expo-router', () => { const navigation = { setOptions() {} }; return { router: { replace() {} }, useNavigation: () => navigation }; });
vi.mock('../src/atmosphere/GlobalWeatherLayer', () => ({ GlobalWeatherLayer: () => null }));
vi.mock('../src/atmosphere/AtmosphereHeader', () => ({ AtmosphereHeader: () => null }));
vi.mock('../src/components/Audio', () => ({ AudioPreferences: createContext({}) }));
vi.mock('../src/components/ui', () => ({ Button: 'Button', Chip: 'Chip', Copy: 'Copy', Heading: 'Heading', IconButton: 'IconButton', PressableScale: 'PressableScale', ToggleRow: 'ToggleRow', styles: { input: { borderWidth: 1 } }, Sheet: ({ visible, children }: { visible: boolean; children: React.ReactNode }) => visible ? children : null }));
vi.mock('../src/badges/ResultCard', () => ({ BadgeResultCard: () => null }));
vi.mock('../src/islander/Companion', () => ({ Companion: () => null }));
vi.mock('../src/personalization/LearnerChip', () => ({ LearnerChip: () => null }));
vi.mock('../src/arcade/games/fruit-bat-flight/Art', () => ({ ShellMedal: () => null }));
vi.mock('../src/arcade/PlayScene', () => ({ PlayScene: () => null }));
// The dare picker draws a native switch, so the test picks the first dare with a plain button instead.
vi.mock('../src/arcade/DareCard', async importOriginal => ({ ...await importOriginal<typeof import('../src/arcade/DareCard')>(),
  DareChoice: ({ dares, onSelect }: { dares: readonly { slot: number }[]; onSelect: (slot: number) => void }) => <button onClick={() => onSelect(dares[0].slot)}>Choose dare</button> }));
// The lesson sheet draws the game's lesson and its words, and a button that starts the round.
vi.mock('../src/arcade/PlayTeaching', () => ({ PlayTeaching: ({ onPlay, detail, children }: { onPlay: () => void; detail: string; children: React.ReactNode }) =>
  React.createElement('teach-sheet', { detail }, children, <button onClick={onPlay}>Teach play</button>) }));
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
  <button onClick={() => onLevel('w1-2')}>Choose w1-2</button>
  <button onClick={() => onLevel('w2-1')}>Choose w2-1</button>
  <button onClick={() => onLevel('endless')}>Choose endless</button>
  {['w1-4', 'w2-3', 'w3-5', 'w4-2', 'w5-6', 'w6-8', 'learn-3', 'learn-6'].map(id => <button key={id} onClick={() => onLevel(id)}>{`Choose ${id}`}</button>)}
</> }));
vi.mock('../src/arcade/games/reef-builder/View', () => ({ ReefBoard: () => null }));
vi.mock('../src/arcade/games/shell-song/View', () => ({ SongBoard: () => null }));
vi.mock('../src/arcade/games/canoe-cargo/Art', () => ({ CargoScene: () => null }));
vi.mock('../src/arcade/games/canoe-cargo/View', () => ({ CargoBoard: () => null }));
vi.mock('../src/arcade/games/scrolling/Art', () => ({ Scenery: () => null }));
vi.mock('../src/arcade/games/scrolling/Teaching', () => ({ Rehearsal: () => null }));
vi.mock('../src/arcade/games/scrolling/Board', () => ({ ScrollBoard: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/Board', () => ({ CrossingBoard: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseMeter', () => ({ CrossingPauseMeter: () => null }));
vi.mock('../src/arcade/games/rail-parade/play/Board', () => ({ ParadeBoard: () => null }));
vi.mock('../src/arcade/games/rail-parade/play/PauseMeter', () => ({ RailPauseMeter: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/ShowMe', () => ({ CrossingLesson: () => null }));
// Beach Ball's 3D lesson draws a GL surface; here it is a stand-in, so a 3D level's "Show me" still opens its sheet.
vi.mock('../src/arcade/games/beach-ball/play/ShowMe', () => ({ BeachLesson: () => null }));
vi.mock('../src/arcade/games/grid/Art', () => ({ GridBackdrop: () => null }));
vi.mock('../src/arcade/action/Art', () => ({ Scene: () => null }));
vi.mock('../src/arcade/action/Teaching', () => ({ Demo: () => null, actionInstruction: () => 'Goal' }));
vi.mock('../src/arcade/action/Playfield', () => ({ BeachBoard: () => null, PalmBoard: () => null }));
// The flag turns on the worlds a test names, Free Play included; otherwise an empty switch decides. The app ships World 1
// and Free Play on for the family checkpoint (BB1.19), so this file reads an empty set in place of the shipped one.
vi.mock('../src/arcade/games/beach-ball/play/choose', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/arcade/games/beach-ball/play/choose')>();
  const empty = new Set<Parameters<typeof actual.BEACH_3D.has>[0]>();
  return { ...actual, BEACH_3D: empty, playsBeach3D: (level: Parameters<typeof actual.playsBeach3D>[0]) => beach.on ? beach.worlds.includes(level === 'endless' ? 'endless' : level.world) : actual.playsBeach3D(level, empty) };
});
// The real play table with every board drawn as a host element that keeps its props. Beach Ball's own lesson,
// lesson words and Helper words are the real ones, wrapped so the test sees the level the screen gave each.
vi.mock('../src/arcade/plays', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/arcade/plays')>();
  const board = (props: { onPause?: () => void }) => React.createElement('audit-board', props,
    React.createElement('PressableScale', { testID: 'board-pause', accessibilityRole: 'button', accessibilityLabel: 'Pause', onPress: props.onPause }));
  const plays = Object.fromEntries(Object.entries(actual.arcadePlays).map(([id, play]) => [id, { ...play, Board: board, Scene: undefined, PauseExtra: undefined, goal: () => 'Goal' }]));
  const real = actual.arcadePlays['beach-ball'];
  const RealTeach = real.Teach!;
  plays['beach-ball'] = {
    ...plays['beach-ball'],
    Teach: p => { asked.teach.push(p.level); return <RealTeach {...p}/>; },
    teachingDetail: (learning, together, level) => { asked.detail.push(level); return real.teachingDetail!(learning, together, level); },
    // Helper's words are read through the real entry each time, so they follow the switch like the shipped entry does.
    helperDetail: (learning, level) => { asked.helper.push(level); const own = real.helperDetail; return typeof own === 'function' ? own(learning, level) : own ?? ''; },
    get helperDetailInFreePlay() { return real.helperDetailInFreePlay; },
  };
  return { ...actual, arcadePlays: plays };
});

const beachGame = arcadeGames.find(g => g.id === 'beach-ball')!;
const LARGEST = 3.12;
const learner = (id: string, name: string): Learner => ({ id, name, skills: {}, notes: {}, choices: {} });
// Two valid names: the shorter has 22 code points and 24 UTF-16 units, and the longer adds "XY".
const SHORTER = 'Reef Kid 🌺🐠 of the Bay';
const LONGER = `${SHORTER}XY`;
const kidLook = { ...defaultLook, hairColor: 'lagoon', accessory: 'glasses' } as const;
const people = [learner('family', 'Family practice'), learner('tester', 'Tester'), learner('short-kid', SHORTER), learner('long-kid', LONGER), learner('bay-kid', 'Coral Bay')];
function store(players?: string[]) {
  db.raw = JSON.stringify({ ...emptySave(), ...(players && { players }), arcade: { ...emptyArcade(), unlockAll: true }, learning: { active: 'tester', people },
    personalization: { version: 1, catalogVersion: 1, people: Object.fromEntries(people.map(p => [p.id, { ...starterPerson(p.id === 'family'), look: p.id === 'long-kid' ? kidLook : defaultLook }])) } });
}

const flat = (style: unknown) => Object.assign({}, ...[style].flat(9).filter(Boolean)) as Record<string, unknown>;
const hosts = (node: ReactTestInstance, ...types: string[]) => node.findAll(n => types.includes(String(n.type)));
const headerOf = (r: ReactTestRenderer) => r.root.findAll(n => n.props.testID === 'arcade-header' && String(n.type) === 'View')[0] as ReactTestInstance | undefined;
const labelled = (node: ReactTestInstance, label: string) => node.findAll(n => String(n.type) === 'PressableScale' && n.props.accessibilityLabel === label)[0];
const buttonText = (r: ReactTestRenderer, text: string) => r.root.findAll(n => String(n.type) === 'Button' && n.props.children === text)[0] as ReactTestInstance | undefined;
const board = (r: ReactTestRenderer) => r.root.findAll(n => String(n.type) === 'audit-board')[0] as ReactTestInstance | undefined;
const press = (r: ReactTestRenderer, label: string) => r.root.findAllByType('button').find(n => n.children.includes(label))!.props.onClick();
const chip = (r: ReactTestRenderer, text: string) => hosts(r.root, 'Chip').find(n => n.props.children === text)!;
const input = (r: ReactTestRenderer, label: string) => hosts(r.root, 'TextInput').find(n => n.props.accessibilityLabel === label)!;
const title = (r: ReactTestRenderer) => r.root.findAll(n => String(n.type) === 'Heading' && n.props.children === 'Beach Ball');
// A ref to a drawn element names its type and label, so a test can see where the screen reader was sent.
const createNodeMock = (element: React.ReactElement<{ accessibilityLabel?: string; children?: unknown }>) => ({ type: String(element.type), label: element.props.accessibilityLabel ?? element.props.children, scrollTo() {}, scrollToEnd() {} });

let root: ReactTestRenderer | undefined;
// The test reaches the store the way the screen's own Settings sheet would, to rename a learner between rounds.
const live: { store?: ReturnType<typeof useStore> } = {};
// The real arcade route mounts the screen only once the save has loaded, so the screen's first state reads it.
function Ready() { const s = useStore(); return s.ready ? <ArcadeGameScreen game={beachGame}/> : null; }
function Probe() { const s = useStore(); React.useEffect(() => { live.store = s; }); return null; }
beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); vi.stubGlobal('__DEV__', false); store(); });
afterEach(async () => {
  if (root) await act(async () => { root!.unmount(); });
  root = undefined; db.raw = null; reader.sent = []; live.store = undefined;
  Object.assign(beach, { on: false, worlds: ['w1', 'endless'] }); Object.assign(viewport, { width: 390, height: 844, fontScale: 1 });
  Object.assign(asked, { teach: [], detail: [], helper: [] });
  vi.unstubAllGlobals();
});

async function open(level = 'w1-1', together = false) {
  await act(async () => { root = TestRenderer.create(<StoreProvider><Probe/><Ready/></StoreProvider>, { createNodeMock }); });
  await act(async () => { press(root!, `Choose ${level}`); });
  // A level with dares asks for one first.
  if (root!.root.findAllByType('button').some(n => n.children.includes('Choose dare'))) await act(async () => { press(root!, 'Choose dare'); });
  if (together) await act(async () => { chip(root!, '2 players').props.onPress(); });
  return root!;
}
async function start(r: ReactTestRenderer) {
  const go = r.root.findAll(n => String(n.type) === 'Button' && (n.props.children === 'Show me & play' || n.props.children === 'Let’s play'))[0];
  await act(async () => { go.props.onPress(); });
  // A level the child has already been shown starts at once, with no lesson first.
  if (r.root.findAllByType('button').some(n => n.children.includes('Teach play'))) await act(async () => { press(r, 'Teach play'); });
  expect(board(r)).toBeDefined();
  return r;
}
const play = async (level = 'w1-1', together = false) => start(await open(level, together));
const finish = async (r: ReactTestRenderer, winner: 0 | 1 = 0) => {
  await act(async () => { board(r)!.props.onResult({ cleared: true, outcome: 'cleared', stars: 3, score: 610, detail: 'Won 5 to 0', facts: { rally: 9 } }, false, winner); });
  expect(board(r)).toBeUndefined();
};

/** This is every screen in the spec's list, with the short landscape phones last. */
const EVERY_SCREEN = [[375, 667], [390, 844], [430, 932], [744, 1133], [820, 1180], [1133, 744], [667, 375], [844, 390], [932, 430]] as const;

/** Phone and iPad windows, plus the short-landscape edge at exactly 450 and 451 points high and a square window. */
const windows = [...[[375, 667], [390, 844], [430, 932], [744, 1133], [820, 1180]].flatMap(([w, h]) => [[w, h], [h, w]]), [844, 450], [844, 451], [450, 450]];
const shortLandscape = (w: number, h: number) => w > h && h <= 450;
const beachBallLevels = [...arcadePlays['beach-ball'].levels, 'endless' as const];

describe("Beach Ball's header mode", () => {
  const entry = arcadePlays['beach-ball'];
  const beachLevels = beachBallLevels;

  it('is left out on every level, Free Play, window and player count while the 3D switch is empty', () => {
    expect([...BEACH_3D]).toEqual([]);
    for (const level of beachLevels) for (const [width, height] of windows) for (const players of [1, 2] as const) {
      expect(entry.headerMode!(level, { width, height, players }), `${level === 'endless' ? level : level.id} ${width}x${height} ${players}P`).toBeUndefined();
    }
  });

  it('gives a 3D level "controls" for solo portrait and iPad, and "hidden" for two players and short landscape phones', () => {
    beach.on = true; beach.worlds = ['w1', 'endless'];
    for (const level of beachLevels) for (const [width, height] of windows) for (const players of [1, 2] as const) {
      const where = `${level === 'endless' ? level : level.id} ${width}x${height} ${players}P`;
      const on = level === 'endless' || level.world === 'w1';
      const expected = !on ? undefined : players === 2 || shortLandscape(width, height) ? 'hidden' : 'controls';
      expect(entry.headerMode!(level, { width, height, players }), where).toBe(expected);
    }
  });

  it("agrees with the court's own framing: the 48 pt bar exactly where the court reserves it", () => {
    beach.on = true;
    for (const [width, height] of windows) for (const players of [1, 2] as const) {
      const layout = beachFraming(width, height, { top: 47, bottom: 34 }, players === 2 ? 'together' : 'solo').layout;
      expect(entry.headerMode!('endless', { width, height, players }), `${width}x${height} ${players}P`).toBe(layout === 'top-bar' ? 'controls' : 'hidden');
    }
  });
});

// BB1.22 (issue #290) checks the same header, at twice the text size, in every world, Counting Coast and Free Play.
describe('every way to play, at 2x text', () => {
  it('gives every round its header mode with all eight worlds on, and leaves a world that is off with today\'s header', () => {
    beach.on = true;
    for (const on of [ALL_3D, MIXED_3D]) {
      beach.worlds = [...on];
      for (const level of beachBallLevels) for (const [width, height] of EVERY_SCREEN) for (const players of [1, 2] as const) {
        const name = level === 'endless' ? level : level.id, world = level === 'endless' ? level : level.world;
        const expected = !on.has(world) ? undefined : players === 2 || shortLandscape(width, height) ? 'hidden' : 'controls';
        expect(arcadePlays['beach-ball'].headerMode!(level, { width, height, players }), `${name} ${width}x${height} ${players}P`).toBe(expected);
      }
    }
  });

  for (const round of ROUNDS) it(`${round.tag}: the header never covers the court and Pause is always there, one player and two`, async () => {
    beach.on = true; beach.worlds = [...ALL_3D];
    for (const mode of MODES) for (const [width, height] of EVERY_SCREEN) {
      const tag = `${mode} ${width}x${height}`;
      Object.assign(viewport, { width, height, fontScale: 2 });
      const r = await play(round.id, mode === 'together'), header = headerOf(r), given = board(r)!.props as { overlayTop: number; width: number; height: number; level: unknown };
      expect(given.level === 'endless' ? given.level : (given.level as { id: string }).id, tag).toBe(round.id);
      const f = beachFraming(given.width, given.height, { top: Math.max(0, given.overlayTop - TOP_BAR_PT), bottom: 0 }, mode);
      if (mode === 'together' || shortLandscape(width, height)) {
        // There is no header at all, so the board has the whole safe screen and draws its own Pause.
        expect([header, given.overlayTop], tag).toEqual([undefined, 0]);
        await act(async () => { r.root.findAll(n => n.props.testID === 'board-pause')[0].props.onPress(); });
      } else {
        expect(flat(header!.props.style), tag).toMatchObject({ position: 'absolute', top: 0, height: 48 });
        expect(hosts(header!, 'Heading', 'Copy', 'Button', 'Text'), tag).toHaveLength(0);
        expect([given.overlayTop, f.topReserved], tag).toEqual([48, 48]);
        expect(f.court.y, tag).toBeGreaterThanOrEqual(48);
        expect(flat(labelled(header!, 'Pause').props.style), tag).toMatchObject({ width: 44, height: 44 });
        await act(async () => { labelled(header!, 'Pause').props.onPress(); });
      }
      expect(buttonText(r, 'Resume play'), tag).toBeDefined();
      expect(board(r)!.props.active, tag).toBe(false);
      await act(async () => { r.unmount(); }); root = undefined;
    }
  });
});

describe('solo 3D Beach Ball: Back and Pause in a 48 pt bar above the court', () => {
  for (const [label, scale] of [['default text', 1], ['largest text', LARGEST]] as const) for (const [device, w, h] of [['phone portrait', 390, 844], ['iPad portrait', 820, 1180], ['iPad landscape', 1180, 820]] as const) {
    it(`pins the bar at 48 pt with no title or subtitle (${device}, ${label})`, async () => {
      beach.on = true; Object.assign(viewport, { width: w, height: h, fontScale: scale });
      const r = await play('w1-1'), header = headerOf(r)!;
      expect(ARCADE_CONTROLS_BAR).toBe(48);
      expect(flat(header.props.style)).toMatchObject({ position: 'absolute', top: 0, left: 0, right: 0, height: 48, paddingTop: 0 });
      expect(header.props.onLayout).toBeUndefined();
      // Only Back and Pause. No title, subtitle or other text, so nothing can grow the bar at any text size.
      expect(hosts(header, 'Heading', 'Copy', 'Button')).toHaveLength(0);
      expect(hosts(header, 'PressableScale').map(b => b.props.accessibilityLabel)).toEqual(['Map', 'Pause']);
      for (const b of hosts(header, 'PressableScale')) expect(flat(b.props.style)).toMatchObject({ width: 44, height: 44 });
      expect(title(r)).toHaveLength(0);
      // The middle lets touches through to the board, which draws the scores there.
      expect(header.props.pointerEvents).toBe('box-none');
      // The board frames from the bar's bottom, as the court's framing reserves it, so the bar sits above the court.
      const { overlayTop, width, height } = board(r)!.props as { overlayTop: number; width: number; height: number };
      expect(overlayTop).toBe(48);
      const f = beachFraming(width, height, { top: overlayTop - TOP_BAR_PT, bottom: 0 }, 'solo');
      expect(f.layout).toBe('top-bar');
      expect(f.topReserved).toBe(48);
      expect(f.court.y).toBeGreaterThanOrEqual(48);
    });
  }

  it("opens the real Pause sheet from the bar's Pause and sends the reader back to Pause when each sheet closes", async () => {
    beach.on = true;
    const r = await play('w1-1');
    // "Show me" closing as the round starts already sent the reader to Pause.
    expect(reader.sent.at(-1)).toMatchObject({ type: 'PressableScale', label: 'Pause' });
    await act(async () => { labelled(headerOf(r)!, 'Pause').props.onPress(); });
    expect(buttonText(r, 'Back to level map')).toBeDefined();
    reader.sent = [];
    await act(async () => { buttonText(r, 'Resume play')!.props.onPress(); });
    expect(reader.sent).toHaveLength(1);
    expect(reader.sent[0]).toMatchObject({ type: 'PressableScale', label: 'Pause' });
    await act(async () => { labelled(headerOf(r)!, 'Map').props.onPress(); });
    reader.sent = [];
    await act(async () => { buttonText(r, 'Keep playing')!.props.onPress(); });
    expect(reader.sent).toHaveLength(1);
    expect(reader.sent[0]).toMatchObject({ type: 'PressableScale', label: 'Pause' });
  });

  it('gives the result card today\'s header and title back once the round ends', async () => {
    beach.on = true;
    const r = await play('w1-1');
    await finish(r);
    const header = headerOf(r)!;
    expect(flat(header.props.style).height).toBeUndefined();
    expect(title(r)).toHaveLength(1);
    expect(buttonText(r, 'Play again')).toBeDefined();
  });
});

describe('two players and short landscape: no header, and the board\'s Pause opens the Pause sheet', () => {
  for (const [what, w, h, together] of [['two players on a phone', 390, 844, true], ['two players on an iPad', 820, 1180, true], ['solo on a short landscape phone', 844, 390, false], ['two players on a short landscape phone', 844, 390, true]] as const) {
    it(what, async () => {
      beach.on = true; Object.assign(viewport, { width: w, height: h });
      const r = await play('w1-1', together);
      expect(headerOf(r)).toBeUndefined();
      expect(title(r)).toHaveLength(0);
      expect(hosts(r.root, 'PressableScale').filter(b => b.props.accessibilityLabel === 'Map')).toHaveLength(0);
      expect(board(r)!.props.overlayTop).toBe(0);
      reader.sent = [];
      await act(async () => { r.root.findAll(n => n.props.testID === 'board-pause')[0].props.onPress(); });
      expect(buttonText(r, 'Resume play')).toBeDefined();
      // Back to the level map lives in the Pause sheet when there is no header.
      expect(buttonText(r, 'Back to level map')).toBeDefined();
      await act(async () => { buttonText(r, 'Resume play')!.props.onPress(); });
      // With no header the screen has nothing to send the reader to: the board moves focus itself as play resumes.
      expect(reader.sent).toEqual([null]);
      expect(board(r)!.props.active).toBe(true);
    });
  }

  it('keeps today\'s header for a 2D world and with the switch empty', async () => {
    for (const [on, level] of [[true, 'w2-1'], [false, 'w1-1']] as const) {
      beach.on = on;
      const r = await play(level, true);
      expect(title(r)).toHaveLength(1);
      expect(flat(headerOf(r)!.props.style).position).toBeUndefined();
      await act(async () => { r.unmount(); }); root = undefined;
    }
  });
});

describe("Beach Ball's lesson and Helper words get the level", () => {
  for (const [on, level] of [[true, 'w1-1'], [true, 'endless'], [false, 'w1-1'], [false, 'w2-1']] as const) it(`${level} with the 3D switch ${on ? 'on' : 'empty'}`, async () => {
    beach.on = on;
    const r = await open(level);
    // The map has no level, so only what the screen asks once a level is chosen counts.
    await act(async () => { r.update(<StoreProvider><Probe/><Ready/></StoreProvider>); });
    Object.assign(asked, { teach: [], detail: [], helper: [] });
    await act(async () => { r.update(<StoreProvider><Probe/><Ready/></StoreProvider>); });
    await act(async () => { r.root.findAll(n => String(n.type) === 'Button' && (n.props.children === 'Show me & play' || n.props.children === 'Let’s play'))[0].props.onPress(); });
    const id = (l: unknown) => l === 'endless' ? l : (l as { id: string }).id;
    for (const list of [asked.teach, asked.detail, asked.helper]) { expect(list.length).toBeGreaterThan(0); expect(new Set(list.map(id))).toEqual(new Set([level])); }
    // With the switch empty the words are today's; a level it plays in 3D has its own (tests/beach-paddle-words.test.ts).
    expect(r.root.findAll(n => String(n.type) === 'teach-sheet')[0].props.detail).toBe(on ? BEACH_TEACHING : 'You are ● at the bottom. Drag in your half to return the ball. Hit with the paddle’s edge to angle the ball.');
  });
});

describe("Player 2's saved learner", () => {
  it('holds a typed full name\'s learner through Play again, never the shorter learner its cut name could match', async () => {
    beach.on = true;
    const r = await open('w1-1', true);
    await act(async () => { input(r, 'Player 2 name').props.onChangeText(LONGER); });
    await act(async () => { input(r, 'Player 2 name').props.onEndEditing(); });
    await start(r);
    const first = board(r)!.props.family;
    expect(first.partner).toEqual({ learner: 'long-kid', look: kidLook });
    // The match's own name is cut to 16 characters and remembered; Player 2 keeps the full name's learner.
    expect([...first.names[1]].length).toBe(16);
    await finish(r, 1);
    await act(async () => { buttonText(r, 'Play again')!.props.onPress(); });
    expect(board(r)!.props.family.partner).toEqual({ learner: 'long-kid', look: kidLook });
    await finish(r, 0);
    await act(async () => { buttonText(r, 'Play again')!.props.onPress(); });
    expect(board(r)!.props.family.partner).toEqual({ learner: 'long-kid', look: kidLook });
  });

  it('holds a typed name\'s learner by id through Play again after that learner is renamed between rounds', async () => {
    beach.on = true;
    const r = await open('w1-1', true);
    await act(async () => { input(r, 'Player 2 name').props.onChangeText('Coral Bay'); });
    await act(async () => { input(r, 'Player 2 name').props.onEndEditing(); });
    await start(r);
    expect(board(r)!.props.family.partner).toEqual({ learner: 'bay-kid', look: defaultLook });
    await finish(r, 1);
    // A grown-up renames that learner between rounds, so the typed name no longer matches anyone.
    await act(async () => { expect(live.store!.renameLearner('bay-kid', 'Sandy Shore')).toBe(true); });
    await act(async () => { buttonText(r, 'Play again')!.props.onPress(); });
    expect(board(r)!.props.family.partner).toEqual({ learner: 'bay-kid', look: defaultLook });
  });

  it('lets typing after the pin clear it, as typing clears a picked chip today', async () => {
    beach.on = true;
    const r = await open('w1-1', true);
    await act(async () => { input(r, 'Player 2 name').props.onChangeText('Coral Bay'); });
    await start(r);
    expect(board(r)!.props.family.partner.learner).toBe('bay-kid');
    await finish(r, 1);
    // Next level opens the next 3D level's card with the pin still held, shown as that learner's picked chip.
    await act(async () => { buttonText(r, 'Next level')!.props.onPress(); });
    const picked = () => hosts(r.root, 'Chip').filter(n => n.props.label && n.props.selected).map(n => n.props.children);
    expect(picked()).toEqual(['Coral Bay']);
    await act(async () => { input(r, 'Player 2 name').props.onChangeText('Sunny Pal'); });
    expect(picked()).toEqual([]);
    await start(r);
    expect(board(r)!.props.family.partner).toEqual({ learner: null, look: coralIslander });
  });

  it('starts coral on a fresh start, even when a remembered Player 2 name belongs to one saved learner', async () => {
    beach.on = true; store(['Tester', 'Coral Bay']);
    const r = await play('w1-1', true);
    // The remembered names really reach the match, and still pick no saved learner.
    expect(board(r)!.props.family.names).toEqual(['Tester', 'Coral Bay']);
    expect(board(r)!.props.family.partner).toEqual({ learner: null, look: coralIslander });
    // Playing again with nobody picked stays coral.
    await finish(r);
    await act(async () => { buttonText(r, 'Play again')!.props.onPress(); });
    expect(board(r)!.props.family.partner).toEqual({ learner: null, look: coralIslander });
  });
});

/**
 * Issue #334 (BB1.27): Player 2's pick is held for the session across the map. A level without saved-learner chips
 * keeps it unused, and the next level with chips shows it again. Only editing Player 2's name, turning 2 players off,
 * a change of learner or restore, or a picked learner who is no longer saved clears it. With the test switch, the
 * `w1` levels and Free Play are 3D, and `w2-1` is a 2D level.
 */
describe("Player 2's pick across the map", () => {
  const picked = (r: ReactTestRenderer) => hosts(r.root, 'Chip').filter(n => n.props.label && n.props.selected).map(n => n.props.children);
  const toMap = async (r: ReactTestRenderer) => { await act(async () => { labelled(headerOf(r)!, 'Map').props.onPress(); }); expect(buttonText(r, 'Show me & play') ?? buttonText(r, 'Let’s play')).toBeUndefined(); };
  const choose = async (r: ReactTestRenderer, level: string) => { await act(async () => { press(r, `Choose ${level}`); }); };
  const pick = async (r: ReactTestRenderer, name: string) => { await act(async () => { chip(r, name).props.onPress(); }); };
  const partner = (r: ReactTestRenderer) => board(r)!.props.family.partner;
  const bay = { learner: 'bay-kid', look: defaultLook }, coral = { learner: null, look: coralIslander };
  // The pick is still held after the map and shows on the next 3D level's card, which is where every clear test starts.
  async function held(name = 'Coral Bay') {
    const r = await open('w1-1', true);
    await pick(r, name);
    await toMap(r); await choose(r, 'w1-2');
    expect(picked(r)).toEqual([name]);
    return r;
  }

  it('keeps a picked chip through the map onto another 3D level', async () => {
    beach.on = true;
    const r = await held();
    await start(r);
    expect(partner(r)).toEqual(bay);
    await finish(r, 1);
    await toMap(r); await choose(r, 'endless');
    expect(picked(r)).toEqual(['Coral Bay']);
    await start(r);
    expect(partner(r)).toEqual(bay);
  });

  it("keeps a typed name's pinned learner through the map onto another 3D level, even after a rename", async () => {
    beach.on = true;
    const r = await open('w1-1', true);
    await act(async () => { input(r, 'Player 2 name').props.onChangeText('Coral Bay'); });
    await act(async () => { input(r, 'Player 2 name').props.onEndEditing(); });
    await start(r);
    expect(partner(r)).toEqual(bay);
    await finish(r, 1);
    await toMap(r);
    // The learner was pinned by id when the round started, so a rename on the map leaves the pick held.
    await act(async () => { expect(live.store!.renameLearner('bay-kid', 'Sandy Shore')).toBe(true); });
    await choose(r, 'w1-2');
    expect(picked(r)).toEqual(['Sandy Shore']);
    await start(r);
    expect(partner(r)).toEqual(bay);
  });

  it('keeps the pick unused on a 2D level in between, and shows it again on the next 3D level', async () => {
    beach.on = true;
    const r = await held(LONGER);
    await toMap(r); await choose(r, 'w2-1');
    // The 2D card has no chips, and its round gets no partner, as every round without `familyLearners` does today.
    expect(hosts(r.root, 'Chip').filter(n => n.props.label)).toHaveLength(0);
    await start(r);
    expect(board(r)!.props.family.partner).toBeUndefined();
    expect([...board(r)!.props.family.names[1]].length).toBe(16);
    await finish(r, 1);
    // Play again on the 2D level, whose Start tidies the names again, still leaves the pick held.
    await act(async () => { buttonText(r, 'Play again')!.props.onPress(); });
    expect(board(r)!.props.family.partner).toBeUndefined();
    await finish(r, 0);
    await toMap(r); await choose(r, 'w1-2');
    expect(picked(r)).toEqual([LONGER]);
    expect(input(r, 'Player 2 name').props.value).toBe(LONGER);
    await start(r);
    expect(partner(r)).toEqual({ learner: 'long-kid', look: kidLook });
  });

  it("clears when Player 2's name is edited on a 3D card", async () => {
    beach.on = true;
    const r = await held();
    await act(async () => { input(r, 'Player 2 name').props.onChangeText('Sunny Pal'); });
    await act(async () => { input(r, 'Player 2 name').props.onEndEditing(); });
    expect(picked(r)).toEqual([]);
    await start(r);
    expect(partner(r)).toEqual(coral);
    await finish(r, 1);
    await toMap(r); await choose(r, 'endless');
    expect(picked(r)).toEqual([]);
  });

  it("clears when Player 2's name is edited on a 2D card, and not for Player 1's name or a tidy", async () => {
    beach.on = true;
    const r = await held();
    await toMap(r); await choose(r, 'w2-1');
    // Player 1's name and closing Player 2's input without typing are not edits of Player 2's name.
    await act(async () => { input(r, 'Player 1 name').props.onChangeText('Tide Pal'); });
    await act(async () => { input(r, 'Player 1 name').props.onEndEditing(); });
    await act(async () => { input(r, 'Player 2 name').props.onEndEditing(); });
    await toMap(r); await choose(r, 'w1-2');
    expect(picked(r)).toEqual(['Coral Bay']);
    await toMap(r); await choose(r, 'w2-1');
    expect(input(r, 'Player 2 name').props.value).toBe('Coral Bay');
    await act(async () => { input(r, 'Player 2 name').props.onChangeText('Coral Ba'); });
    await act(async () => { input(r, 'Player 2 name').props.onEndEditing(); });
    await toMap(r); await choose(r, 'w1-2');
    expect(picked(r)).toEqual([]);
    expect(input(r, 'Player 2 name').props.value).toBe('Coral Ba');
    await start(r);
    expect(partner(r)).toEqual(coral);
  });

  it('clears when 2 players is turned off', async () => {
    beach.on = true;
    const r = await held();
    await act(async () => { chip(r, 'With Bibi').props.onPress(); });
    await act(async () => { chip(r, '2 players').props.onPress(); });
    expect(picked(r)).toEqual([]);
    await start(r);
    expect(partner(r)).toEqual(coral);
  });

  for (const [what, change] of [
    ['a switch to another learner', async () => { live.store!.selectLearner('short-kid'); }],
    ['a restore', async () => { const backup = await live.store!.backup(); await live.store!.restore(backup); }],
    ['a delete of the active learner', async () => { expect(await live.store!.removeLearner('tester')).toBe(true); }],
  ] as const) it(`clears on ${what}`, async () => {
    beach.on = true;
    const r = await held();
    await act(async () => { await change(); });
    // The identity change closes the card, as it does today; the next 3D card starts with nobody picked.
    await choose(r, 'w1-2');
    if (!hosts(r.root, 'Chip').some(n => n.props.children === '2 players' && n.props.selected)) await act(async () => { chip(r, '2 players').props.onPress(); });
    expect(chip(r, 'Coral Bay').props.selected).toBe(false);
    expect(picked(r)).toEqual([]);
    await start(r);
    expect(partner(r)).toEqual(coral);
  });

  it('clears when the picked learner is deleted, and a restore that brings them back never brings the pick back', async () => {
    beach.on = true;
    let backup = '';
    const r = await held();
    await act(async () => { backup = await live.store!.backup(); });
    await act(async () => { expect(await live.store!.removeLearner('bay-kid')).toBe(true); });
    await choose(r, 'w1-2');
    expect(hosts(r.root, 'Chip').some(n => n.props.children === 'Coral Bay')).toBe(false);
    await start(r);
    expect(partner(r)).toEqual(coral);
    await finish(r, 1);
    await act(async () => { await live.store!.restore(backup); });
    await choose(r, 'w1-2');
    expect(chip(r, 'Coral Bay').props.selected).toBe(false);
    await start(r);
    expect(partner(r)).toEqual(coral);
  });
});

/**
 * Issue #286 (BB1.18): dares are personal marks, so a two-player round writes none even when a dare was chosen before
 * "2 players". The rounds are real 3D engine matches on `w2-1`, each with a rally long enough for "Rally of 6".
 */
describe('the rally dare through the real screen', () => {
  const SIX = 4040;
  const launched = async (together: boolean) => { beach.on = true; beach.worlds = ['w2']; return play('w2-1', together); };
  const hand = async (r: ReactTestRenderer, result: ReturnType<typeof beachPlayResult>) => {
    const { winner, ...rest } = result!;
    expect(rest.cleared).toBe(true);
    expect(rest.facts!.rally).toBeGreaterThanOrEqual(6);
    await act(async () => { board(r)!.props.onResult(handed(result!), rest.helped, winner); });
    expect(board(r)).toBeUndefined();
    // The round really saved, so a missing mark is the dare's own rule and not a refused round.
    const saved = parseSave(db.raw!);
    expect(saved.arcade!.people.tester.games['beach-ball']!.stars['w2-1']).toBe(rest.stars);
    return saved;
  };

  it('writes no mark for a two-player round, and none for Play again', async () => {
    const r = await launched(true);
    const before = JSON.stringify(progressFor(live.store!.save, 'tester'));
    for (const seed of DARE_SEEDS.slice(2, 4)) {
      const saved = await hand(r, beachPlayResult(playTogether('w2-1', seed, false, 6)));
      expect(dareMarked(saved, 'tester', SIX)).toBe(false);
      expect(JSON.stringify(progressFor(saved, 'tester'))).toBe(before);
      await act(async () => { buttonText(r, 'Play again')!.props.onPress(); });
    }
  });

  for (const [what, helper, kept] of [['alone', false, 5], ['with Helper on', true, 2]] as const) it(`writes the mark for the same dare played solo, kept as earned ${what}`, async () => {
    const saved = await hand(await launched(false), playDare('w2-1', ONE_SEED, helper, { gentleUntil: 6 }).result);
    expect(dareRecord(saved, 'tester', SIX)).toEqual({ mark: true, kept });
  });
});
