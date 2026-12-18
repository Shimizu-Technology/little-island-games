/**
 * Issue #278 (BB1.10): Family Setup's saved-learner choices for Player 2, behind the play entry's optional
 * `familyLearners` field. With the field unset or false, Family Setup and the family each two-player round gets
 * stay exactly as today: that is checked for Beach Ball as it ships and for a stand-in two-player game. With it on,
 * Player 2 gets saved-learner chips and a 24-code-point name, and the round's family carries Player 2's learner and
 * look. All names here are made up.
 */
import React, { createContext, useEffect, useState } from 'react';
import TestRenderer, { act, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FamilySetup, type FamilySetupLearners } from '../src/arcade/FamilySetup';
import { coralIslander, type PartnerChoice } from '../src/arcade/familyLearners';
import { ArcadeGameScreen } from '../src/arcade/ArcadeScreen';
import { arcadePlays } from '../src/arcade/plays';
import { arcadeGames } from '../src/arcade/registry';
import { beachLevel } from '../src/arcade/games/beach-ball/engine';
import { newMatch, type Match } from '../src/games/match';
import { defaultLook } from '../src/islander/look';
import type { Learner } from '../src/learn/learners';
import { starterPerson } from '../src/personalization/model';
import { StoreProvider } from '../src/state/Store';
import { emptySave } from '../src/state/validation';
import type { ArcadeGame } from '../src/arcade/types';

const beach = vi.hoisted(() => ({ on: false }));
const db = vi.hoisted(() => ({ raw: null as string | null }));
vi.mock('../src/state/storage', () => ({ storage: { get: async () => db.raw, set: async (raw: string) => { db.raw = raw; }, preserve: async () => {} } }));
vi.mock('../src/ui/fonts', () => ({ useNunitoLoaded: () => false }));
vi.mock('react-native', () => ({ View: 'View', TextInput: 'TextInput', ScrollView: 'ScrollView', useWindowDimensions: () => ({ width: 390, height: 844, fontScale: 1 }), AppState: { addEventListener: () => ({ remove() {} }) } }));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }) }));
vi.mock('react-native-svg', () => ({ default: 'Svg', Rect: 'Rect' }));
vi.mock('expo-router', () => { const navigation = { setOptions() {} }; return { router: { replace() {} }, useNavigation: () => navigation }; });
vi.mock('../src/components/readerFocus', () => ({ sendReaderTo() {} }));
vi.mock('../src/atmosphere/GlobalWeatherLayer', () => ({ GlobalWeatherLayer: () => null }));
vi.mock('../src/atmosphere/AtmosphereHeader', () => ({ AtmosphereHeader: () => null }));
vi.mock('../src/components/Audio', () => ({ AudioPreferences: createContext({}) }));
vi.mock('../src/components/ui', () => ({ Button: 'Button', Chip: 'Chip', Copy: 'Copy', Heading: 'Heading', IconButton: 'IconButton', PressableScale: 'PressableScale', ToggleRow: 'ToggleRow', styles: { input: { borderWidth: 1 } }, Sheet: ({ visible, children }: { visible: boolean; children: React.ReactNode }) => visible ? children : null }));
vi.mock('../src/badges/ResultCard', () => ({ BadgeResultCard: () => null }));
vi.mock('../src/islander/Companion', () => ({ Companion: () => null }));
vi.mock('../src/personalization/LearnerChip', () => ({ LearnerChip: () => null }));
vi.mock('../src/arcade/games/fruit-bat-flight/Art', () => ({ ShellMedal: () => null }));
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
// Beach Ball's 3D switch is empty on this branch. The flag turns on its first world, so the opt-in can be seen on.
vi.mock('../src/arcade/games/beach-ball/play/choose', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/arcade/games/beach-ball/play/choose')>();
  return { ...actual, playsBeach3D: (level: Parameters<typeof actual.playsBeach3D>[0]) => beach.on ? level !== 'endless' && level.world === 'w1' : actual.playsBeach3D(level) };
});
// The real play table with every board drawn as a host element that keeps its props, plus a stand-in two-player
// game, not a real game's code, whose play entry leaves `familyLearners` out.
vi.mock('../src/arcade/plays', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/arcade/plays')>();
  const { reefLevel, reefLevels } = await import('../src/arcade/games/reef-builder/engine');
  const board = (props: object) => React.createElement('audit-board', props);
  const pairPlay = { level: reefLevel, levels: reefLevels, speech: () => '', goal: () => 'Goal', clearedTitle: 'Done', learningSkill: () => null, Board: board, familyMatch: true };
  return { ...actual, arcadePlays: { ...Object.fromEntries(Object.entries(actual.arcadePlays).map(([id, play]) => [id, { ...play, Board: board, Scene: undefined, PauseExtra: undefined, goal: () => 'Goal' }])), 'pair-test': pairPlay } };
});

const learner = (id: string, name: string): Learner => ({ id, name, skills: {}, notes: {}, choices: {} });
// A 24-code-point name with accents and emoji, and two learners who share a name.
const LONG = 'Zoë Ångström 🌺🐠 Reef Kid';
const people = [learner('family', 'Family practice'), learner('tester', 'Tester'), learner('long-name', LONG), learner('kid-a', 'Coral Bay'), learner('kid-b', 'Coral Bay')];
const testerLook = { ...defaultLook, skinTone: 'cocoa', hat: 'cap' } as const;
const kidALook = { ...defaultLook, hairColor: 'lagoon', accessory: 'glasses' } as const;

const hosts = (node: ReactTestInstance, type: string) => node.findAll(n => String(n.type) === type);
const input = (node: ReactTestInstance, label: string) => hosts(node, 'TextInput').find(n => n.props.accessibilityLabel === label)!;
const chip = (node: ReactTestInstance, text: string) => hosts(node, 'Chip').find(n => n.props.children === text)!;
// Every control Family Setup draws, in order, with what a child sees and what the screen reader hears.
const controls = (node: ReactTestInstance) => node.findAll(n => ['Chip', 'TextInput'].includes(String(n.type))).map(n => String(n.type) === 'Chip'
  ? { chip: n.props.children, selected: n.props.selected, label: n.props.label }
  : { input: n.props.accessibilityLabel, value: n.props.value, maxLength: n.props.maxLength });

/** Family Setup with its own match and Player 2 choice, the way the arcade screen holds them. */
function Harness({ learners, initial, seen }: { learners?: Omit<FamilySetupLearners, 'choice' | 'onChoice'>; initial: Match; seen: { match?: Match; choice?: PartnerChoice } }) {
  const [match, setMatch] = useState(initial), [choice, setChoice] = useState<PartnerChoice>({});
  useEffect(() => { Object.assign(seen, { match, choice }); });
  return <FamilySetup mode="together" strength="gentle" match={match} onMode={() => {}} onStrength={() => {}} onMatch={setMatch}
    learners={learners && { ...learners, choice, onChoice: setChoice }}/>;
}
let root: ReactTestRenderer | undefined;
async function render(element: React.ReactElement) {
  await act(async () => { root = TestRenderer.create(element); });
  return root!;
}

beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); vi.stubGlobal('__DEV__', false); });
afterEach(async () => {
  if (root) await act(async () => { root!.unmount(); });
  root = undefined; beach.on = false; db.raw = null;
  vi.unstubAllGlobals();
});

// Today's two-player controls, recorded from Family Setup before this change.
const TODAY = (p1: string, p2: string) => [
  { chip: 'With Bibi', selected: false, label: undefined },
  { chip: '2 players', selected: true, label: undefined },
  { input: 'Player 1 name', value: p1, maxLength: 16 },
  { input: 'Player 2 name', value: p2, maxLength: 16 },
];

describe('Family Setup with no saved-learner choices', () => {
  it("draws today's controls and today's words", async () => {
    const r = await render(<Harness initial={newMatch(['Reef Kid', 'Coral Bay'])} seen={{}}/>);
    expect(controls(r.root)).toEqual(TODAY('Reef Kid', 'Coral Bay'));
    expect(hosts(r.root, 'Copy').map(n => [n.props.children].flat().join(''))).toEqual(['Sit at opposite ends. Both paddles move at once.', 'Family match · 0 : 0']);
  });

  it("names players as today: typed text stays as typed, and finishing tidies it to 16 characters", async () => {
    const seen: { match?: Match } = {};
    const r = await render(<Harness initial={newMatch(['Reef Kid', 'Coral Bay'])} seen={seen}/>);
    await act(async () => { input(r.root, 'Player 2 name').props.onChangeText('  Sandy   Shore Waves Rolling '); });
    expect(seen.match!.names).toEqual(['Reef Kid', '  Sandy   Shore Waves Rolling ']);
    await act(async () => { input(r.root, 'Player 2 name').props.onEndEditing(); });
    expect(seen.match!.names).toEqual(['Reef Kid', 'Sandy Shore Wave']);
  });
});

describe('Family Setup with saved-learner choices', () => {
  const mount = (seen: { match?: Match; choice?: PartnerChoice }, names = ['Reef Kid', 'Coral Bay']) => render(<Harness learners={{ people }} initial={newMatch(names)} seen={seen}/>);

  it('adds a chip for every saved learner, a 24-character Player 2 name, and keeps Player 1 as today', async () => {
    const r = await mount({});
    expect(controls(r.root)).toEqual([
      ...TODAY('Reef Kid', 'Coral Bay').slice(0, 3),
      { input: 'Player 2 name', value: 'Coral Bay', maxLength: undefined },
      ...people.map(p => ({ chip: p.name, selected: false, label: `Player 2 is ${p.name}` })),
    ]);
    // Chips are real buttons with a spoken label, and a long name ends on one line in its chip.
    for (const c of hosts(r.root, 'Chip').slice(2)) expect(c.props).toMatchObject({ numberOfLines: 1, onPress: expect.any(Function) });
    expect('maxLength' in input(r.root, 'Player 2 name').props).toBe(false);
  });

  it('picks a chip by learner ID, filling in the full 24-character name', async () => {
    const seen: { match?: Match; choice?: PartnerChoice } = {};
    const r = await mount(seen);
    await act(async () => { chip(r.root, LONG).props.onPress(); });
    expect(seen.choice).toEqual({ text: LONG, learner: 'long-name' });
    expect(input(r.root, 'Player 2 name').props.value).toBe(LONG);
    expect(chip(r.root, LONG).props.selected).toBe(true);
    // The match keeps its own 16-character name; the lookup never reads it.
    expect(seen.match!.names).toEqual(['Reef Kid', [...LONG].slice(0, 16).join('')]);
    expect(input(r.root, 'Player 1 name').props.value).toBe('Reef Kid');
  });

  it('tells two learners with the same name apart by chip', async () => {
    const seen: { choice?: PartnerChoice } = {};
    const r = await mount(seen);
    const [first, second] = hosts(r.root, 'Chip').filter(n => n.props.children === 'Coral Bay');
    await act(async () => { second.props.onPress(); });
    expect(seen.choice).toEqual({ text: 'Coral Bay', learner: 'kid-b' });
    expect([first.props.selected, hosts(r.root, 'Chip').filter(n => n.props.children === 'Coral Bay')[1].props.selected]).toEqual([false, true]);
  });

  it('takes up to 24 code points typed, and typing clears a picked chip', async () => {
    const seen: { match?: Match; choice?: PartnerChoice } = {};
    const r = await mount(seen);
    await act(async () => { chip(r.root, 'Tester').props.onPress(); });
    expect(seen.choice!.learner).toBe('tester');
    await act(async () => { input(r.root, 'Player 2 name').props.onChangeText(`${LONG}🌴`); });
    expect(seen.choice).toEqual({ text: LONG });
    expect(input(r.root, 'Player 2 name').props.value).toBe(LONG);
    expect(hosts(r.root, 'Chip').filter(n => n.props.selected).map(n => n.props.children)).toEqual(['2 players']);
    // Finishing the name tidies the match's name as today, and Player 2's full text stays in the input.
    await act(async () => { input(r.root, 'Player 2 name').props.onEndEditing(); });
    expect(input(r.root, 'Player 2 name').props.value).toBe(LONG);
    expect(seen.match!.names[1]).toBe([...LONG].slice(0, 16).join(''));
  });

  it('shows a remembered name in the input without choosing anyone', async () => {
    const seen: { choice?: PartnerChoice } = {};
    const r = await mount(seen, ['Reef Kid', 'Tester']);
    expect(input(r.root, 'Player 2 name').props.value).toBe('Tester');
    expect(seen.choice).toEqual({});
    expect(hosts(r.root, 'Chip').filter(n => n.props.selected).map(n => n.props.children)).toEqual(['2 players']);
  });
});

describe('the arcade screen', () => {
  const beachGame = arcadeGames.find(g => g.id === 'beach-ball')!;
  const pairGame = { ...arcadeGames.find(g => g.id === 'reef-builder')!, id: 'pair-test', name: 'Pair Cove' } as unknown as ArcadeGame;
  // The match starts before the save loads, so it opens on the default names.
  function store() {
    db.raw = JSON.stringify({ ...emptySave(), learning: { active: 'tester', people },
      personalization: { version: 1, catalogVersion: 1, people: Object.fromEntries(people.map(p => [p.id, { ...starterPerson(p.id === 'family'), look: p.id === 'tester' ? testerLook : p.id === 'kid-a' ? kidALook : defaultLook }])) } });
  }
  async function levelCard(game: ArcadeGame) {
    const r = await render(<StoreProvider><ArcadeGameScreen game={game}/></StoreProvider>);
    await act(async () => { r.root.findAllByType('button').find(n => n.children.includes('Choose w1-1'))!.props.onClick(); });
    await act(async () => { chip(r.root, '2 players').props.onPress(); });
    return r;
  }
  async function start(r: ReactTestRenderer) {
    const go = r.root.findAll(n => String(n.type) === 'Button' && (n.props.children === 'Show me & play' || n.props.children === 'Let’s play'))[0];
    await act(async () => { go.props.onPress(); });
    const teach = r.root.findAllByType('button').find(n => n.children.includes('Teach play'));
    if (teach) await act(async () => { teach.props.onClick(); });
    return r.root.findAll(n => String(n.type) === 'audit-board')[0]!.props.family;
  }

  it('leaves the field out for every game but Beach Ball, and Beach Ball has no level turned on as it ships', () => {
    for (const [id, play] of Object.entries(arcadePlays)) if (id !== 'beach-ball') expect(play.familyLearners, id).toBeUndefined();
    const fn = arcadePlays['beach-ball'].familyLearners!;
    for (const level of arcadePlays['beach-ball'].levels) expect(fn(level), level.id).toBe(false);
    expect(fn('endless')).toBe(false);
    beach.on = true;
    expect(fn(beachLevel('w1-1'))).toBe(true);
    expect(fn(beachLevel('w2-1'))).toBe(false);
  });

  for (const [what, game] of [['another two-player game', pairGame], ['Beach Ball as it ships', beachGame]] as const) {
    it(`shows today's controls and today's family for ${what}`, async () => {
      store();
      const r = await levelCard(game);
      expect(controls(r.root).filter(c => 'input' in c || c.label)).toEqual(TODAY('Player 1', 'Player 2').slice(2));
      expect(hosts(r.root, 'Chip').some(n => n.props.children === 'Family practice')).toBe(false);
      const family = await start(r);
      expect(family).toEqual({ mode: 'together', strength: 'gentle', names: ['Player 1', 'Player 2'] });
      expect('partner' in family).toBe(false);
    });
  }

  it('gives a level with the opt-in on saved-learner chips, and the round Player 2’s learner and look', async () => {
    beach.on = true; store();
    const r = await levelCard(beachGame);
    expect(hosts(r.root, 'Chip').filter(n => n.props.label).map(n => n.props.children)).toEqual(people.map(p => p.name));
    const [kidA] = hosts(r.root, 'Chip').filter(n => n.props.children === 'Coral Bay');
    await act(async () => { kidA.props.onPress(); });
    const family = await start(r);
    expect(family.names).toEqual(['Player 1', 'Coral Bay']);
    expect(family.partner).toEqual({ learner: 'kid-a', look: kidALook });
  });

  it('keeps Player 2 coral for the default name, a duplicate name and an unmatched name', async () => {
    beach.on = true; store();
    const r = await levelCard(beachGame);
    const board = () => r.root.findAll(n => String(n.type) === 'audit-board')[0];
    expect(board()).toBeUndefined();
    for (const text of [undefined, 'Coral Bay', 'Sandy Shore']) {
      if (text !== undefined) await act(async () => { input(r.root, 'Player 2 name').props.onChangeText(text); });
      // Player 1's name is untouched by every Player 2 choice.
      expect(input(r.root, 'Player 1 name').props.value).toBe('Player 1');
    }
    const family = await start(r);
    expect(family.partner).toEqual({ learner: null, look: coralIslander });
  });

  it('finds a typed full 24-character name, and leaves solo rounds as today', async () => {
    beach.on = true; store();
    const r = await levelCard(beachGame);
    await act(async () => { input(r.root, 'Player 2 name').props.onChangeText(LONG); });
    const family = await start(r);
    expect(family.partner).toEqual({ learner: 'long-name', look: defaultLook });
    await act(async () => { root!.unmount(); });
    root = undefined;
    const solo = await render(<StoreProvider><ArcadeGameScreen game={beachGame}/></StoreProvider>);
    await act(async () => { solo.root.findAllByType('button').find(n => n.children.includes('Choose w1-1'))!.props.onClick(); });
    const soloFamily = await start(solo);
    expect(soloFamily.mode).toBe('solo');
    expect('partner' in soloFamily).toBe(false);
  });
});

