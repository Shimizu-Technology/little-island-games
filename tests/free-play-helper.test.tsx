/**
 * p1.04b: the Free Play Helper line on the level card and the Pause sheet, with the real play table. The screen
 * names no game: a game gives its own Free Play line only when its entry sets `helperDetailInFreePlay` (and
 * `helperDetail` is a function), and every other game keeps the screen's own line. Fruit Bat opts in, and with
 * the switch empty every game's Free Play line is word for word what program/4.0 showed.
 * PP1.16 ships Palm Patrol's switch with every world, Number Grove and Endless, so this file empties it as it loads
 * (today's 2D entry is what the Palm Patrol tests below switch) and checks the shipped worlds' Free Play line on
 * their own. CC1.17 ships Canoe Cargo's switch with every world, Number Voyage and Endless, so it is emptied and
 * checked the same way. p1.17 ships Fruit Bat's switch with World 1 and Endless (its checkpoint), so it is emptied
 * and checked the same way too (tests/helpers/flight-switch.ts). BB1.19 ships Beach Ball's switch with World 1 and
 * Free Play (its checkpoint), so it is emptied and checked the same way as well.
 */
import React, { createContext } from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StoreProvider } from '../src/state/Store';
import { ArcadeGameScreen } from '../src/arcade/ArcadeScreen';
import { arcadeGames } from '../src/arcade/registry';
import { arcadePlays, type ArcadePlay } from '../src/arcade/plays';
import { emptySave } from '../src/state/validation';
import { addLearner, selectLearner } from '../src/learn/learners';
import { FLIGHT_3D } from '../src/arcade/games/fruit-bat-flight/play/choose';
import { FLIGHT_ENDLESS_HELPER } from '../src/arcade/games/fruit-bat-flight/play/words';
import { withPalm3D } from '../src/arcade/games/palm-patrol/play/entry';
import { PALM_3D } from '../src/arcade/games/palm-patrol/play/switch';
import { PATROL_FREE_PLAY_HELPER } from '../src/arcade/games/palm-patrol/play/words';
import { withCargo3D } from '../src/arcade/games/canoe-cargo/play/entry';
import { CARGO_FREE_PLAY_HELPER } from '../src/arcade/games/canoe-cargo/play/words';
import type { ArcadeGame, ArcadeId, WorldId } from '../src/arcade/types';
import { cargoShipped, restoreCargoSwitch } from './helpers/cargo-switch';
import { BEACH_3D } from '../src/arcade/games/beach-ball/play/choose';
import { BEACH_FREE_PLAY_HELPER, beachFreePlayHelper, beachHelper } from '../src/arcade/games/beach-ball/play/cardWords';
import { flightShipped, restoreFlightSwitch } from './helpers/flight-switch';

const screen = vi.hoisted(() => ({ width: 390, height: 844, fontScale: 1, insets: { top: 0, bottom: 0, left: 0, right: 0 } }));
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
vi.mock('../src/arcade/games/crab-crossing/play/Board', () => ({ CrossingBoard: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseMeter', () => ({ CrossingPauseMeter: () => null }));
vi.mock('../src/arcade/games/rail-parade/play/Board', () => ({ ParadeBoard: () => null }));
vi.mock('../src/arcade/games/rail-parade/play/PauseMeter', () => ({ RailPauseMeter: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/ShowMe', () => ({ CrossingLesson: () => null }));
vi.mock('../src/arcade/games/grid/Art', () => ({ GridBackdrop: () => null }));
vi.mock('../src/arcade/action/Art', () => ({ Scene: () => null }));
vi.mock('../src/arcade/action/Teaching', () => ({ Demo: () => null, actionInstruction: () => 'Goal' }));
vi.mock('../src/arcade/action/Playfield', () => ({ BeachBoard: () => null, PalmBoard: () => null }));
// Palm Patrol's switch is emptied before the play entries are built, and the worlds it shipped with are kept.
const palmShipped = vi.hoisted(() => ({ worlds: [] as string[] }));
vi.mock('../src/arcade/games/palm-patrol/play/switch', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/arcade/games/palm-patrol/play/switch')>();
  const served = actual.PALM_3D as Set<string>;
  palmShipped.worlds = [...served]; served.clear();
  return actual;
});
// Beach Ball's switch is emptied the same way before the play table reads it, and its shipped modes go back afterwards.
const beachShipped = vi.hoisted(() => ({ worlds: [] as string[] }));
vi.mock('../src/arcade/games/beach-ball/play/choose', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/arcade/games/beach-ball/play/choose')>();
  const served = actual.BEACH_3D as Set<string>;
  beachShipped.worlds = [...served]; served.clear();
  return actual;
});
// Canoe Cargo's switch is emptied the same way, so the tests below switch today's 2D entry.
vi.mock('../src/arcade/games/canoe-cargo/play/switch', async importOriginal => (await import('./helpers/cargo-switch')).emptyCargoSwitch(await importOriginal()));
// And Fruit Bat Flight's, so its Free Play line below is today's until a test switches Endless on.
vi.mock('../src/arcade/games/fruit-bat-flight/play/switch', async importOriginal => (await import('./helpers/flight-switch')).emptyFlightSwitch(await importOriginal()));
vi.mock('../src/arcade/plays', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/arcade/plays')>();
  // Every real entry as it is, except that its board is a stand-in that records what the screen gives it.
  const board = (props: object) => React.createElement('audit-board', props);
  return { ...actual, arcadePlays: Object.fromEntries(Object.entries(actual.arcadePlays).map(([id, play]) => [id, { ...play, Board: board, Scene: undefined, PauseExtra: undefined }])) };
});

const served = FLIGHT_3D as Set<WorldId | 'endless'>;
const press = (root: TestRenderer.ReactTestRenderer, label: string) => root.root.findAllByType('button').find(n => n.children.includes(label))!.props.onClick();

let root: TestRenderer.ReactTestRenderer | undefined;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); vi.stubGlobal('__DEV__', false);
  db.raw = JSON.stringify({ ...emptySave(), learning: selectLearner(addLearner(undefined, 'Wren', 'wren'), 'wren') });
});
// The worlds this file emptied go back once it is done.
afterAll(restoreCargoSwitch);
afterAll(restoreFlightSwitch);
afterAll(() => { const palm = PALM_3D as Set<string>; palm.clear(); for (const w of palmShipped.worlds) palm.add(w); });
afterAll(() => { const beach = BEACH_3D as Set<string>; beach.clear(); for (const w of beachShipped.worlds) beach.add(w); });
afterEach(async () => {
  if (root) await act(async () => { root!.unmount(); });
  root = undefined; served.clear(); vi.unstubAllGlobals();
});

/** Opens Free Play, reads Helper's words on the level card, starts the round, and reads them in the Pause sheet. */
async function freePlayHelper(game: ArcadeGame) {
  if (root) await act(async () => { root!.unmount(); });
  await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeGameScreen game={game}/></StoreProvider>); });
  const r = root!;
  await act(async () => { press(r, 'Choose endless'); });
  const helper = () => r.root.findAll(n => String(n.type) === 'ToggleRow' && n.props.label === 'Helper').map(n => n.props.detail as string);
  const card = helper();
  await act(async () => { r.root.findAll(n => String(n.type) === 'Button' && (n.props.children === 'Show me & play' || n.props.children === 'Let’s play'))[0].props.onPress(); });
  await act(async () => { press(r, 'Teach play'); });
  await act(async () => { r.root.findAll(n => String(n.type) === 'PressableScale' && n.props.accessibilityLabel === 'Pause')[0].props.onPress(); });
  return { card, pause: helper() };
}

/** Each game's Free Play Helper line on program/4.0 (01896b46), by value. */
const SCREEN_LINE = 'Slower play. No level stars in free play.';
const TODAY: Record<ArcadeId, string> = {
  'reef-builder': SCREEN_LINE,
  'shell-song': SCREEN_LINE,
  'canoe-cargo': SCREEN_LINE,
  'fruit-bat-flight': 'Slower flight. One heart in free play. No level stars.',
  'lagoon-run': SCREEN_LINE,
  'rail-parade': 'Slower play. No level stars in free play.',
  'crab-crossing': 'Slower play. No level stars in free play.',
  'palm-patrol': SCREEN_LINE,
  'beach-ball': SCREEN_LINE,
};
const game = (id: ArcadeId) => arcadeGames.find(g => g.id === id)! as ArcadeGame;

describe('with the switches empty', () => {
  it('lists every game in the arcade', () => {
    expect(Object.keys(TODAY).sort()).toEqual(arcadeGames.map(g => g.id).sort());
    expect(Object.keys(arcadePlays).sort()).toEqual(arcadeGames.map(g => g.id).sort());
  });

  for (const id of Object.keys(TODAY) as ArcadeId[]) {
    it(`${id}: Free Play shows today's Helper line on the card and the Pause sheet`, async () => {
      const s = await freePlayHelper(game(id));
      expect(s.card, 'card').toEqual([TODAY[id]]);
      expect(s.pause, 'Pause sheet').toEqual([TODAY[id]]);
    });
  }

  it('only Fruit Bat gives its own Free Play line, and the line comes from its entry', () => {
    expect(Object.entries(arcadePlays).filter(([, p]) => p.helperDetailInFreePlay).map(([id]) => id)).toEqual(['fruit-bat-flight']);
    const flight = arcadePlays['fruit-bat-flight'].helperDetail as (learning: boolean, level?: 'endless') => string;
    for (const learning of [false, true]) expect(flight(learning, 'endless')).toBe(TODAY['fruit-bat-flight']);
  });
});

describe('Fruit Bat with Endless switched on', () => {
  it('shows the new Endless Helper words as it ships at the checkpoint (World 1 and Endless, p1.17)', async () => {
    expect(flightShipped.modes).toEqual(['w1', 'endless']);
    for (const mode of flightShipped.modes!) served.add(mode as WorldId | 'endless');
    const s = await freePlayHelper(game('fruit-bat-flight'));
    expect(s.card).toEqual([FLIGHT_ENDLESS_HELPER]);
    expect(s.pause).toEqual([FLIGHT_ENDLESS_HELPER]);
  });

  it('shows the new Endless Helper words on the card and the Pause sheet', async () => {
    served.add('endless');
    const s = await freePlayHelper(game('fruit-bat-flight'));
    expect(s.card).toEqual([FLIGHT_ENDLESS_HELPER]);
    expect(s.pause).toEqual([FLIGHT_ENDLESS_HELPER]);
  });
});

describe('Beach Ball as it ships for the checkpoint (BB1.19; the set this file emptied stays empty)', () => {
  const id: ArcadeId = 'beach-ball';
  const original: ArcadePlay = arcadePlays[id];
  afterEach(() => { arcadePlays[id] = original; });

  it('shows the 3D beach\'s own Free Play Helper line on the card and the Pause sheet, with no stars promised', async () => {
    expect(beachShipped.worlds).toEqual(['w1', 'endless']);
    expect(BEACH_3D.size).toBe(0);
    const on = new Set(beachShipped.worlds) as ReadonlySet<WorldId | 'endless'>;
    arcadePlays[id] = { ...original, helperDetail: beachHelper(original.helperDetail as string, on), helperDetailInFreePlay: beachFreePlayHelper(on) };
    const s = await freePlayHelper(game(id));
    expect(s.card, 'card').toEqual([BEACH_FREE_PLAY_HELPER]);
    expect(s.pause, 'Pause sheet').toEqual([BEACH_FREE_PLAY_HELPER]);
    expect(BEACH_FREE_PLAY_HELPER).toMatch(/no level stars/i);
  });
});

describe('a game that opts in, and one that does not', () => {
  const id: ArcadeId = 'shell-song';
  const original: ArcadePlay = arcadePlays[id];
  afterEach(() => { arcadePlays[id] = original; });
  const own = (_learning: boolean, level?: unknown) => `Own Helper words for ${level === 'endless' ? 'free play' : 'a level'}.`;

  it('shows the entry\'s own Free Play line when it opts in with a function', async () => {
    arcadePlays[id] = { ...original, helperDetail: own, helperDetailInFreePlay: true };
    const s = await freePlayHelper(game(id));
    expect(s.card).toEqual(['Own Helper words for free play.']);
    expect(s.pause).toEqual(['Own Helper words for free play.']);
  });

  for (const [label, entry] of [
    ['a function that has not opted in', { helperDetail: own }],
    ['a string that has opted in', { helperDetail: 'Own Helper words.', helperDetailInFreePlay: true as const }],
  ] as const) {
    it(`keeps the screen's own line for ${label}`, async () => {
      arcadePlays[id] = { ...original, ...entry };
      const s = await freePlayHelper(game(id));
      expect(s.card).toEqual([SCREEN_LINE]);
      expect(s.pause).toEqual([SCREEN_LINE]);
    });
  }
});

describe('Palm Patrol with a test\'s own switch (PP1.14; the set this file emptied stays empty)', () => {
  const id: ArcadeId = 'palm-patrol';
  const original: ArcadePlay = arcadePlays[id];
  afterEach(() => { arcadePlays[id] = original; });
  // The switched entry, keeping this file's stand-in board and no Pause meter, so no 3D board loads in Node.
  const switched = (set: (WorldId | 'endless')[]) => ({ ...withPalm3D(original, new Set(set)), Board: original.Board, PauseExtra: undefined });

  it('shows the 3D grove\'s Free Play Helper line as it ships for the gate build (every world, Number Grove and Endless)', async () => {
    expect(palmShipped.worlds).toEqual(['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless']);
    arcadePlays[id] = switched(palmShipped.worlds as (WorldId | 'endless')[]);
    const s = await freePlayHelper(game(id));
    expect(s.card, 'card').toEqual([PATROL_FREE_PLAY_HELPER]);
    expect(s.pause, 'Pause sheet').toEqual([PATROL_FREE_PLAY_HELPER]);
  });

  for (const set of [['endless'], ['w1', 'endless'], ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless']] as (WorldId | 'endless')[][]) {
    it(`shows the 3D grove's Free Play Helper line, with no stars promised, while Endless plays in 3D (${set.join(' ')})`, async () => {
      arcadePlays[id] = switched(set);
      const s = await freePlayHelper(game(id));
      expect(s.card, 'card').toEqual([PATROL_FREE_PLAY_HELPER]);
      expect(s.pause, 'Pause sheet').toEqual([PATROL_FREE_PLAY_HELPER]);
      expect(PATROL_FREE_PLAY_HELPER).toMatch(/no level stars/i);
      expect(PATROL_FREE_PLAY_HELPER).not.toMatch(/same stars/i);
    });
  }

  for (const set of [[], ['w1'], ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn']] as (WorldId | 'endless')[][]) {
    it(`keeps the screen's own Free Play line when the switch leaves Endless on today's board (${set.join(' ') || 'empty'})`, async () => {
      arcadePlays[id] = set.length ? switched(set) : withPalm3D(original, new Set());
      if (!set.length) expect(arcadePlays[id]).toBe(original);
      const s = await freePlayHelper(game(id));
      expect(s.card, 'card').toEqual([SCREEN_LINE]);
      expect(s.pause, 'Pause sheet').toEqual([SCREEN_LINE]);
    });
  }
});

describe('Canoe Cargo with a test\'s own switch (CC1.15; the set this file emptied stays empty)', () => {
  const id: ArcadeId = 'canoe-cargo';
  const original: ArcadePlay = arcadePlays[id];
  afterEach(() => { arcadePlays[id] = original; });
  // The switched entry, keeping this file's stand-in board and no Pause meter, so no 3D board loads in Node.
  const switched = (set: (WorldId | 'endless')[]) => ({ ...withCargo3D(original, new Set(set)), Board: original.Board, PauseExtra: undefined });

  it('shows the 3D hold\'s Free Play Helper line as it ships (every world, Number Voyage and Endless)', async () => {
    expect(cargoShipped.worlds).toEqual(['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless']);
    arcadePlays[id] = switched(cargoShipped.worlds as (WorldId | 'endless')[]);
    const s = await freePlayHelper(game(id));
    expect(s.card, 'card').toEqual([CARGO_FREE_PLAY_HELPER]);
    expect(s.pause, 'Pause sheet').toEqual([CARGO_FREE_PLAY_HELPER]);
  });

  for (const set of [['endless'], ['w1', 'endless'], ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless']] as (WorldId | 'endless')[][]) {
    it(`shows the 3D hold's Free Play Helper line, with no stars promised, while Endless plays in 3D (${set.join(' ')})`, async () => {
      arcadePlays[id] = switched(set);
      const s = await freePlayHelper(game(id));
      expect(s.card, 'card').toEqual([CARGO_FREE_PLAY_HELPER]);
      expect(s.pause, 'Pause sheet').toEqual([CARGO_FREE_PLAY_HELPER]);
      expect(CARGO_FREE_PLAY_HELPER).toMatch(/no level stars/i);
      expect(CARGO_FREE_PLAY_HELPER).not.toMatch(/same stars/i);
    });
  }

  for (const set of [[], ['w1'], ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn']] as (WorldId | 'endless')[][]) {
    it(`keeps the screen's own Free Play line when the switch leaves Endless on today's board (${set.join(' ') || 'empty'})`, async () => {
      arcadePlays[id] = set.length ? switched(set) : withCargo3D(original, new Set());
      if (!set.length) expect(arcadePlays[id]).toBe(original);
      const s = await freePlayHelper(game(id));
      expect(s.card, 'card').toEqual([SCREEN_LINE]);
      expect(s.pause, 'Pause sheet').toEqual([SCREEN_LINE]);
    });
  }
});
