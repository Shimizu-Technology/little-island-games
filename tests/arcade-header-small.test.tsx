/**
 * The round header on a phone at large text, and the screen under an open sheet on the web.
 *
 * 1. While a round plays, ArcadeScreen's usual header (Back, the game's name over the round line, Pause) is at most
 *    120 pt tall in portrait and 80 pt in landscape on every phone at the largest text, safe areas not counted. Both
 *    lines grow together, by one multiplier. Its
 *    text never breaks a word and never draws below its size at text size 1; nothing changes at text size 1, on a
 *    tablet, or before a round starts. The height is laid out here from the app's own Nunito files, as the header lays
 *    it out: 8 pt above and below, Back and Pause 44 pt, the title at Nunito's natural line height, the round line at 16 pt.
 * 2. On the web the hiding props a phone uses do nothing, so the screen under an open sheet is made inert and hidden
 *    there, for every sheet this screen opens. iOS and Android keep exactly what they had.
 */
import React, { createContext } from 'react';
import TestRenderer, { act, type ReactTestInstance } from 'react-test-renderer';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StoreProvider } from '../src/state/Store';
import { ArcadeGameScreen, ArcadeLobby } from '../src/arcade/ArcadeScreen';
import { arcadeGames } from '../src/arcade/registry';
import { daresFor } from '../src/arcade/dares';
import { emptySave } from '../src/state/validation';
import { addLearner, selectLearner } from '../src/learn/learners';
import type { ArcadeGame, LevelId } from '../src/arcade/types';
import { restoreCargoSwitch } from './helpers/cargo-switch';
import { nunitoWidth } from './helpers/nunito';

const viewport = vi.hoisted(() => ({ width: 390, height: 844, fontScale: 1 }));
const safe = vi.hoisted(() => ({ top: 47, bottom: 34, left: 0, right: 0 }));
const platform = vi.hoisted(() => ({ OS: 'ios' as string }));
// The page's focus, for the web: whether it is inside an open sheet (the browser modal, aria-modal), and who listens.
const page = vi.hoisted(() => ({ inSheet: true, listeners: [] as (() => void)[] }));
const db = vi.hoisted(() => ({ raw: null as string | null }));
const choice = vi.hoisted(() => ({ level: 'w1-1' as string }));
vi.mock('../src/components/readerFocus', () => ({ sendReaderTo() {} }));
// Metro takes underSheet.web.ts for the web and underSheet.ts for iOS and Android; this file picks one per test.
vi.mock('../src/arcade/underSheet', async () => { const web = await import('../src/arcade/underSheet.web'), native = await vi.importActual<typeof import('../src/arcade/underSheet')>('../src/arcade/underSheet'); return { useUnderSheet: (open: boolean) => (platform.OS === 'web' ? web : native).useUnderSheet(open) }; });
vi.mock('../src/state/storage', () => ({ storage: { get: async () => db.raw, set: async (raw: string) => { db.raw = raw; }, preserve: async () => {} } }));
vi.mock('../src/ui/fonts', () => ({ useNunitoLoaded: () => false }));
vi.mock('react-native', () => ({ View: 'View', TextInput: 'TextInput', ScrollView: 'ScrollView', useWindowDimensions: () => viewport, AppState: { addEventListener: () => ({ remove() {} }) } }));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => safe }));
vi.mock('react-native-svg', () => ({ default: 'Svg', Rect: 'Rect' }));
vi.mock('expo-router', () => { const navigation = { setOptions() {} }; return { router: { replace() {} }, useNavigation: () => navigation }; });
vi.mock('../src/atmosphere/GlobalWeatherLayer', () => ({ GlobalWeatherLayer: () => null }));
vi.mock('../src/atmosphere/AtmosphereHeader', () => ({ AtmosphereHeader: () => null }));
vi.mock('../src/components/Audio', () => ({ AudioPreferences: createContext({}) }));
vi.mock('../src/components/ui', () => ({ Button: 'Button', Chip: 'Chip', Copy: 'Copy', Heading: 'Heading', IconButton: 'IconButton', PressableScale: 'PressableScale', ToggleRow: 'ToggleRow', styles: {}, Sheet: ({ visible, title, children }: { visible: boolean; title: string; children: React.ReactNode }) => visible ? React.createElement('Sheet', { title }, children) : null }));
vi.mock('../src/badges/ResultCard', () => ({ BadgeResultCard: () => null }));
vi.mock('../src/islander/Companion', () => ({ Companion: () => null }));
vi.mock('../src/personalization/LearnerChip', () => ({ LearnerChip: () => null }));
vi.mock('../src/arcade/games/fruit-bat-flight/Art', () => ({ ShellMedal: () => null }));
vi.mock('../src/arcade/FamilySetup', () => ({ FamilySetup: () => null }));
vi.mock('../src/arcade/PlayScene', () => ({ PlayScene: () => null }));
vi.mock('../src/arcade/PlayTeaching', () => ({ PlayTeaching: ({ onPlay }: { onPlay: () => void }) => <button onClick={onPlay}>Teach play</button> }));
vi.mock('../src/arcade/DareCard', () => ({ DareChoice: 'DareChoice', DareResult: () => null }));
vi.mock('../src/components/Settings', () => ({ Settings: ({ visible }: { visible: boolean }) => visible ? React.createElement('Sheet', { title: 'Settings' }) : null }));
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
vi.mock('../src/arcade/LevelMap', () => ({ LevelMap: ({ onLevel, onOutfits }: { onLevel: (id: string) => void; onOutfits: () => void }) => <>
  <button onClick={() => onLevel(choice.level)}>Choose level</button>
  <button onClick={() => onLevel('endless')}>Choose endless</button>
  <button onClick={onOutfits}>Closet</button>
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
vi.mock('../src/arcade/games/canoe-cargo/play/switch', async importOriginal => (await import('./helpers/cargo-switch')).emptyCargoSwitch(await importOriginal()));
// Every game's real play entry, its header mode included, with boards and pictures stubbed so Node never loads a renderer.
vi.mock('../src/arcade/plays', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/arcade/plays')>();
  const board = (props: object) => React.createElement('audit-board', props);
  return { ...actual, arcadePlays: Object.fromEntries(Object.entries(actual.arcadePlays).map(([id, play]) => [id, { ...play, Board: board, Scene: undefined, PauseExtra: undefined, Teach: undefined }])) };
});

const LARGEST = 3.12;
type Insets = { top: number; bottom: number; left: number; right: number };
type Screen = { label: string; width: number; height: number; insets: Insets };
/** The phones the brief names: 320x568 is also a 375x667 iPhone with Display Zoom. */
const PHONES: Screen[] = [
  { label: '320x568', width: 320, height: 568, insets: { top: 20, bottom: 0, left: 0, right: 0 } },
  { label: '375x667', width: 375, height: 667, insets: { top: 20, bottom: 0, left: 0, right: 0 } },
  { label: '402x874', width: 402, height: 874, insets: { top: 62, bottom: 34, left: 0, right: 0 } },
  { label: '667x375', width: 667, height: 375, insets: { top: 0, bottom: 0, left: 0, right: 0 } },
  { label: '874x402', width: 874, height: 402, insets: { top: 0, bottom: 21, left: 62, right: 62 } },
  { label: '390x844', width: 390, height: 844, insets: { top: 59, bottom: 34, left: 0, right: 0 } },
  { label: '844x390', width: 844, height: 390, insets: { top: 0, bottom: 21, left: 59, right: 59 } },
];
const TABLETS: Screen[] = [
  { label: '820x1180', width: 820, height: 1180, insets: { top: 24, bottom: 20, left: 0, right: 0 } },
  { label: '1180x820', width: 1180, height: 820, insets: { top: 24, bottom: 20, left: 0, right: 0 } },
];

const press = (root: TestRenderer.ReactTestRenderer, label: string) => root.root.findAllByType('button').find(n => n.children.includes(label))!.props.onClick();
const board = (root: TestRenderer.ReactTestRenderer) => root.root.findAll(n => String(n.type) === 'audit-board')[0] as ReactTestInstance | undefined;
const headerOf = (r: TestRenderer.ReactTestRenderer) => r.root.findAll(n => n.props.testID === 'arcade-header' && String(n.type) === 'View')[0] as ReactTestInstance | undefined;
const hosts = (node: ReactTestInstance, type: string) => node.findAll(n => String(n.type) === type);
const textOf = (node: ReactTestInstance): string => node.children.map(c => typeof c === 'string' ? c : textOf(c)).join('');
const flat = (style: unknown) => Object.assign({}, ...[style].flat(9).filter(Boolean)) as Record<string, unknown>;
const under = (r: TestRenderer.ReactTestRenderer) => r.root.findAll(n => n.props.testID === 'arcade-under-sheets' && String(n.type) === 'View')[0];
const button = (r: TestRenderer.ReactTestRenderer, text: string) => r.root.findAll(n => String(n.type) === 'Button' && textOf(n) === text)[0];
const labelled = (r: TestRenderer.ReactTestRenderer, label: string) => r.root.findAll(n => String(n.type) === 'PressableScale' && n.props.accessibilityLabel === label)[0];
const sheets = (r: TestRenderer.ReactTestRenderer) => r.root.findAll(n => String(n.type) === 'Sheet').map(n => n.props.title as string);

let root: TestRenderer.ReactTestRenderer | undefined;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); vi.stubGlobal('__DEV__', false);
  vi.stubGlobal('document', {
    get activeElement() { return { closest: (selector: string) => selector === '[aria-modal="true"]' && page.inSheet ? {} : null }; },
    addEventListener: (type: string, fn: () => void) => { if (type === 'focusin') page.listeners.push(fn); },
    removeEventListener: (type: string, fn: () => void) => { page.listeners = page.listeners.filter(l => l !== fn); },
  });
  db.raw = JSON.stringify({ ...emptySave(), learning: selectLearner(addLearner(undefined, 'Tester', 'tester'), 'tester') });
});
afterEach(async () => {
  if (root) await act(async () => { root!.unmount(); });
  root = undefined; platform.OS = 'ios'; choice.level = 'w1-1'; page.inSheet = true; page.listeners = [];
  Object.assign(viewport, { width: 390, height: 844, fontScale: 1 }); Object.assign(safe, { top: 47, bottom: 34, left: 0, right: 0 });
  vi.unstubAllGlobals();
});
afterAll(restoreCargoSwitch);

const element = (game: ArcadeGame) => <StoreProvider><ArcadeGameScreen game={game}/></StoreProvider>;
/** The game's level card for `level`, with `dare` chosen on it when one is given. */
async function card(game: ArcadeGame, level: string, dare?: number) {
  choice.level = level;
  await act(async () => { root = TestRenderer.create(element(game)); });
  await act(async () => { press(root!, level === 'endless' ? 'Choose endless' : 'Choose level'); });
  if (dare !== undefined) {
    const pick = root!.root.findAll(n => String(n.type) === 'DareChoice')[0];
    expect(pick, `${game.id} ${level}: its dare is offered`).toBeDefined();
    await act(async () => { pick.props.onSelect(dare); });
  }
  return root!;
}
async function play(game: ArcadeGame, level: string, dare?: number) {
  const r = await card(game, level, dare);
  const start = r.root.findAll(n => String(n.type) === 'Button' && (n.props.children === 'Show me & play' || n.props.children === 'Let’s play'))[0];
  await act(async () => { start.props.onPress(); });
  // The first round shows "Show me" first; once coached, a round starts at once.
  if (r.root.findAllByType('button').some(n => n.children.includes('Teach play'))) await act(async () => { press(r, 'Teach play'); });
  expect(board(r)).toBeDefined();
  return r;
}
async function show(r: TestRenderer.ReactTestRenderer, game: ArcadeGame, screen: Screen, fontScale: number) {
  Object.assign(viewport, { width: screen.width, height: screen.height, fontScale }); Object.assign(safe, screen.insets);
  await act(async () => { r.update(element(game)); });
}

/** Lines `text` takes at `size` in a column `width` wide, broken only at ordinary spaces; Infinity if a piece breaks. */
function lines(text: string, size: number, width: number, weight: '600SemiBold' | '800ExtraBold', tracking: number) {
  const w = (s: string) => nunitoWidth(s, size, weight) + tracking * [...s].length;
  let count = 0, line = '';
  for (const piece of text.split(' ')) {
    if (w(piece) > width) return Infinity;
    const next = line ? `${line} ${piece}` : piece;
    if (line && w(next) > width) { count++; line = piece; } else line = next;
  }
  return count + 1;
}
/** The usual round header's height from what is rendered: its title and round line at their own multipliers. */
function measure(header: ReactTestInstance, screen: Screen, fontScale: number) {
  const [name] = hosts(header, 'Heading'), [line] = hosts(header, 'Copy');
  const mName = Math.min(fontScale, name.props.maxFontSizeMultiplier ?? Infinity), mLine = Math.min(fontScale, line.props.maxFontSizeMultiplier ?? Infinity);
  const column = screen.width - screen.insets.left - screen.insets.right - 14 * 2 - 44 * 2 - 8 * 2;
  const nameLines = lines(textOf(name), 17 * mName, column, '800ExtraBold', -0.6), lineLines = lines(textOf(line), 12 * mLine, column, '600SemiBold', 0);
  return { height: 16 + Number(flat(header.props.style).borderBottomWidth ?? 0) + Math.max(44, nameLines * 17 * mName * 1.364 + lineLines * 16 * mLine), nameLines, lineLines, mName, mLine, text: `${textOf(name)} / ${textOf(line)}` };
}
const usual = (header: ReactTestInstance | undefined) => !!header && hosts(header, 'Heading').length === 1 && !header.findAll(n => n.props.testID === 'arcade-header-side').length;

/** Each game's round lines: its first level, Free Play, its longest-named world's first level, and its longest dare chosen. */
function rounds(game: ArcadeGame) {
  const dared = game.worlds.flatMap(w => [1, 2, 3, 4, 5, 6, 7, 8].flatMap(i => daresFor(game.id, `${w.id}-${i}` as LevelId)));
  const longest = dared.sort((a, b) => b.title.length - a.title.length)[0];
  const widest = [...game.worlds].sort((a, b) => b.name.length - a.name.length)[0];
  return [{ level: 'w1-1' }, { level: 'endless' }, ...widest.id !== 'w1' ? [{ level: `${widest.id}-1` }] : [], ...longest ? [{ level: longest.level, dare: longest.slot }] : []];
}

describe('the round header on a phone at the largest text', () => {
  for (const game of arcadeGames) it(`${game.id}: at most 120 pt in portrait and 80 pt in landscape, no word broken, nothing below text size 1`, async () => {
    const fails: string[] = [];
    let measured = 0;
    for (const round of rounds(game)) {
      const r = await play(game, round.level, round.dare);
      for (const screen of PHONES) {
        await show(r, game, screen, LARGEST);
        const header = headerOf(r);
        if (!usual(header)) continue;
        measured++;
        const m = measure(header!, screen, LARGEST), max = screen.width > screen.height ? 80 : 120, label = `${screen.label} ${round.level}${round.dare ? ' dare' : ''} (${m.text})`;
        if (m.height > max) fails.push(`${label}: ${m.height.toFixed(1)} pt, past ${max}`);
        if (!Number.isFinite(m.nameLines) || !Number.isFinite(m.lineLines)) fails.push(`${label}: a word breaks`);
        if (m.mName < 1 || m.mLine < 1) fails.push(`${label}: text below its size at text size 1`);
        // The name and the round line grow together: in landscape, where both keep one line, each reaches about 1.6x.
        // In portrait a long dare line on the smallest phone stops them at about 1.4x.
        if (Math.min(m.mName, m.mLine) < (screen.width > screen.height ? 1.5 : 1.35)) fails.push(`${label}: name ${m.mName}x, round line ${m.mLine}x, not grown together`);
        for (const b of ['Map', 'Pause']) expect(flat(labelled(r, b).props.style)).toMatchObject({ width: 44, height: 44, minWidth: 44, minHeight: 44 });
      }
      await act(async () => { r.unmount(); }); root = undefined;
    }
    expect(fails).toEqual([]);
    expect(measured, `${game.id} draws the usual header in a round on some phone`).toBeGreaterThan(0);
  });
});

describe('what does not change', () => {
  for (const game of arcadeGames) it(`${game.id}: at text size 1 on every screen, and on tablets at the largest text, the header keeps its 2x cap`, async () => {
    for (const round of rounds(game)) {
      const r = await play(game, round.level, round.dare);
      for (const [screens, fontScale] of [[[...PHONES, ...TABLETS], 1], [TABLETS, LARGEST]] as const) for (const screen of screens) {
        await show(r, game, screen, fontScale);
        const header = headerOf(r);
        if (!header) continue;
        for (const text of [...hosts(header, 'Heading'), ...hosts(header, 'Copy')]) expect(text.props.maxFontSizeMultiplier, `${screen.label} ${fontScale}`).toBe(2);
      }
      await act(async () => { r.unmount(); }); root = undefined;
    }
  });

  it('before a round starts, the header keeps its 2x cap on the smallest phone at the largest text', async () => {
    const game = arcadeGames.find(g => g.id === 'fruit-bat-flight')!;
    const r = await card(game, 'w1-1');
    await show(r, game, PHONES[0], LARGEST);
    for (const text of [...hosts(headerOf(r)!, 'Heading'), ...hosts(headerOf(r)!, 'Copy'), ...hosts(headerOf(r)!, 'Button')]) expect(text.props.maxFontSizeMultiplier).toBe(2);
  });
});

describe('the screen under an open sheet', () => {
  const reef = () => arcadeGames.find(g => g.id === 'reef-builder')!;
  const hidden = (r: TestRenderer.ReactTestRenderer) => { const p = under(r).props; return { ariaHidden: p['aria-hidden'], inert: p.inert }; };
  const atMap = async () => { await act(async () => { root = TestRenderer.create(element(reef())); }); return root!; };
  /** Every sheet the screen opens, each opened as a child would. */
  const OPENERS: [string, () => Promise<TestRenderer.ReactTestRenderer>][] = [
    ['Settings', async () => { const r = await card(reef(), 'w1-1'); await act(async () => { button(r, 'Settings').props.onPress(); }); return r; }],
    ['the sticker book', async () => { const r = await atMap(); await act(async () => { button(r, 'My sticker book').props.onPress(); }); return r; }],
    ['the closet', async () => { const r = await atMap(); await act(async () => { press(r, 'Closet'); }); return r; }],
    ['Show me', async () => { const r = await card(reef(), 'w1-1'); await act(async () => { button(r, 'How to play · show me').props.onPress(); }); return r; }],
    ['Pause', async () => { const r = await play(reef(), 'w1-1'); await act(async () => { labelled(r, 'Pause').props.onPress(); }); return r; }],
    ['leave', async () => { const r = await play(reef(), 'w1-1'); await act(async () => { labelled(r, 'Map').props.onPress(); }); return r; }],
  ];

  for (const [sheet, open] of OPENERS) it(`web: under ${sheet} nothing can be read or reached with Tab`, async () => {
    platform.OS = 'web';
    const r = await open();
    expect(sheets(r), `only ${sheet} is open`).toHaveLength(1);
    expect(hidden(r)).toEqual({ ariaHidden: true, inert: true });
    // The view keeps its native shape: never collapsed.
    expect(under(r).props.collapsable).toBe(false);
  });

  for (const [opener, title] of [['Settings', 'Settings'], ['Open my sticker book', 'Sticker book']]) it(`web: the lobby is covered under ${title}, and the sheet itself is not`, async () => {
    platform.OS = 'web';
    await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeLobby/></StoreProvider>); });
    const r = root!, lobby = () => r.root.findAll(n => n.props.testID === 'lobby-under-sheets' && String(n.type) === 'View')[0];
    expect(lobby().props.inert).toBeUndefined();
    await act(async () => { button(r, opener).props.onPress(); });
    expect(lobby().props).toMatchObject({ 'aria-hidden': true, inert: true });
    const open = (from: ReactTestInstance) => from.findAll(n => String(n.type) === 'Sheet' && n.props.title === title && n.props.visible !== false);
    expect(open(r.root)).toHaveLength(1);
    expect(open(lobby())).toHaveLength(0);
  });

  it('web: waits for the sheet to hold the focus, so the button that opened it keeps its focus to be given back', async () => {
    platform.OS = 'web'; page.inSheet = false;
    const r = await play(reef(), 'w1-1');
    await act(async () => { labelled(r, 'Pause').props.onPress(); });
    expect(sheets(r)).toEqual(['Your game is paused']);
    expect(hidden(r)).toEqual({ ariaHidden: undefined, inert: undefined });
    page.inSheet = true;
    await act(async () => { for (const l of page.listeners) l(); });
    expect(hidden(r)).toEqual({ ariaHidden: true, inert: true });
    await act(async () => { button(r, 'Resume play').props.onPress(); });
    expect(hidden(r)).toEqual({ ariaHidden: undefined, inert: undefined });
    expect(page.listeners).toEqual([]);
  });

  it('web: closing each sheet gives everything back', async () => {
    platform.OS = 'web';
    const r = await play(reef(), 'w1-1');
    expect(hidden(r)).toEqual({ ariaHidden: undefined, inert: undefined });
    await act(async () => { labelled(r, 'Pause').props.onPress(); });
    expect(hidden(r)).toEqual({ ariaHidden: true, inert: true });
    await act(async () => { button(r, 'Resume play').props.onPress(); });
    expect(hidden(r)).toEqual({ ariaHidden: undefined, inert: undefined });
    await act(async () => { labelled(r, 'Map').props.onPress(); });
    expect(hidden(r)).toEqual({ ariaHidden: true, inert: true });
    await act(async () => { button(r, 'Keep playing').props.onPress(); });
    expect(hidden(r)).toEqual({ ariaHidden: undefined, inert: undefined });
  });

  for (const os of ['ios', 'android']) it(`${os}: the screen under a sheet keeps exactly the props it had, and no web ones`, async () => {
    platform.OS = os;
    const r = await play(reef(), 'w1-1');
    const props = () => { const p = under(r).props; return { collapsable: p.collapsable, accessibilityElementsHidden: p.accessibilityElementsHidden, importantForAccessibility: p.importantForAccessibility, ariaHidden: p['aria-hidden'], inert: p.inert }; };
    expect(props()).toEqual({ collapsable: false, accessibilityElementsHidden: false, importantForAccessibility: 'auto', ariaHidden: undefined, inert: undefined });
    await act(async () => { labelled(r, 'Pause').props.onPress(); });
    expect(props()).toEqual({ collapsable: false, accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants', ariaHidden: undefined, inert: undefined });
  });
});
