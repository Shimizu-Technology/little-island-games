/**
 * splash p1.19 (issue #487): Fruit Splash switched on in this test only, as its family trial will switch it on. The
 * build keeps it in `arcadeOffIds`; the switch-on change is prepared separately. With the switch on:
 * - the shared checks pass with Fruit Splash as a World-1-first game with no dares: World 1's eight levels and Free
 *   Play, a title, three goals and registered speech for each, World 1 alone on its map, no dare, and World 1's
 *   difficulty rows (read from beside the game, `splash/difficulty.ts`) added to the ten games' table with no issue;
 * - it is listed on the arcade shelf, Home, Everything (390 and 1280 wide), Favourites, Continue and the Library;
 * - its levels count toward the arcade badges;
 * - the QA matrix finds it and fails closed until it has a row (in a temp copy of the matrix's inputs, as
 *   tests/qa-matrix.test.ts builds one): growing the matrix is the switch-on change's own step;
 * - the Word Hunt word list is the frozen 4.0.0 (21) list, word for word.
 *
 * Every other game is as this build ships it: Tall Order is on since its switch-on. The numbers are the issue's and the spec's, written out. The last case reads the
 * real switch, so this file's mock can't leak out of it.
 */
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { describe, expect, it, vi } from 'vitest';
import speech from '../scripts/arcade-speech.json';
import type { ArcadeId } from '../src/arcade/types';
import { exportedTree } from './helpers/exported-tree';
import { crossingTestBuild } from './helpers/kept-saves';

// Fruit Splash switched on, as its trial will: deleted from the off list.
vi.mock('../src/arcade/types', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/arcade/types')>();
  // Every other game as this build ships it (Tall Order on since its switch-on).
  const off = actual.arcadeOffIds.filter(id => id !== 'fruit-splash') as string[];
  const playableArcade = (id: unknown) => actual.arcadeIds.includes(id as ArcadeId) && !off.includes(id as string);
  return { ...actual, arcadeOffIds: off, playableArcade, playableArcadeIds: actual.arcadeIds.filter(playableArcade), keptArcadeId: (id: unknown) => actual.keptArcadeId(id) && !playableArcade(id) };
});
// The Library's link check reads the off list from types.ts's source, so it reads the same switch as the mock.
const withoutSplash = vi.hoisted(() => (source: string) => source.replace(/export const arcadeOffIds = (\[[^\]]*\])/, (_, list: string) =>
  `export const arcadeOffIds = ${JSON.stringify((JSON.parse(list) as string[]).filter(id => id !== 'fruit-splash'))}`));
vi.mock('node:fs', async importOriginal => {
  const actual = await importOriginal<typeof import('node:fs')>();
  const readFileSync = ((path: unknown, ...rest: unknown[]) => {
    const text = (actual.readFileSync as (...a: unknown[]) => unknown)(path, ...rest);
    return path === 'src/arcade/types.ts' && typeof text === 'string' ? withoutSplash(text) : text;
  }) as typeof actual.readFileSync;
  return { ...actual, readFileSync, default: { ...actual, readFileSync } };
});
// The play table loads without native renderers in Node, as tests/arcade-plays.test.ts does.
vi.mock('../src/arcade/games/canoe-cargo/play/Backdrop', () => ({ CargoScene: () => null }));
vi.mock('../src/arcade/games/reef-builder/View', () => ({ ReefBoard: () => null }));
vi.mock('../src/arcade/games/shell-song/View', () => ({ SongBoard: () => null }));
vi.mock('../src/arcade/games/scrolling/Art', () => ({ Scenery: () => null }));
vi.mock('../src/arcade/games/scrolling/Teaching', () => ({ Rehearsal: () => null }));
vi.mock('../src/arcade/games/scrolling/Board', () => ({ ScrollBoard: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/Board', () => ({ CrossingBoard: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseMeter', () => ({ CrossingPauseMeter: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseExtra', () => ({ CrossingPauseExtra: () => null }));
vi.mock('../src/arcade/games/rail-parade/play/Board', () => ({ ParadeBoard: () => null }));
vi.mock('../src/arcade/games/rail-parade/play/PauseMeter', () => ({ RailPauseMeter: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/ShowMe', () => ({ CrossingLesson: () => null }));
vi.mock('../src/arcade/games/grid/Art', () => ({ GridBackdrop: () => null }));
vi.mock('../src/arcade/action/Art', () => ({ Scene: () => null }));
// Everything, drawn as tests/foundation-off-switch.test.tsx draws it.
vi.mock('../src/atmosphere/AtmosphereHeader', () => ({ AtmosphereHeader: () => null }));
const fixture = vi.hoisted(() => ({ params: {} as Record<string, string | undefined>, width: 390, store: { ready: true, recovery: null as string | null, save: {} as unknown, toggleGameFavorite: () => {} } }));
vi.mock('expo-router', () => ({ router: { push: () => {}, back: () => {}, setParams: () => {} }, useLocalSearchParams: () => fixture.params }));
vi.mock('react-native', () => ({ View: 'div', ScrollView: 'section', Image: 'img', useWindowDimensions: () => ({ width: fixture.width, fontScale: 1 }) }));
vi.mock('react-native-safe-area-context', () => ({ SafeAreaView: 'main' }));
vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Circle: 'circle', Path: 'path', Rect: 'rect', Ellipse: 'ellipse' }));
vi.mock('../src/components/ui', () => ({ C: {}, Heading: 'h2', Copy: 'p', PressableScale: 'button', IconButton: 'button', Button: 'button', styles: {} }));
vi.mock('../src/components/SaveStatus', () => ({ SaveStatus: () => null }));
vi.mock('../src/components/Recovery', () => ({ Recovery: () => null }));
vi.mock('../src/components/Settings', () => ({ Settings: () => null }));
vi.mock('../src/components/GameIcon', () => ({ GameIcon: () => null, IslandIcon: () => null }));
vi.mock('../src/ui/fonts', () => ({ useNunitoLoaded: () => false }));
vi.mock('../src/components/GameShelf', () => ({ openShelfGame: () => {} }));
vi.mock('../src/state/Store', () => ({ useStore: () => fixture.store }));
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { allLevelIds, arcadeIds, arcadeOffIds, playableArcade, playableArcadeIds } = await import('../src/arcade/types');
const { arcadeGames, arcadeShelfGames } = await import('../src/arcade/registry');
const { arcadePlays } = await import('../src/arcade/plays');
const { shownWorlds, nextLevelId } = await import('../src/arcade/presentation');
const { arcadeDares, arcadeDareCatalog } = await import('../src/arcade/dares');
const { buildBoundaryTables, boundaryIssues } = await import('../src/arcade/boundaries');
const { restBeats } = await import('../src/arcade/restBeats');
const { splashWorldOneTable } = await import('../src/arcade/games/fruit-splash/splash/difficulty');
const { arcadeTrack, badgesFor } = await import('../src/badges/engine');
const { homeContinue, shelfGames } = await import('../src/learn/home');
const { gameDestination, registeredDestinations } = await import('../src/learn/destinations');
const { parseSave } = await import('../src/state/validation');
const { getWordLexicon } = await import('../src/wordgames/lexicon');
const { destinationErrors } = await import('../scripts/library/destinations.mjs');
const { gameMarks, shippedLevelIds, daredArcadeIds } = await import('./helpers/game-marks');
const Everything = (await import('../src/hub/EverythingScreen')).default;

/** The issue's and the spec's numbers. */
const ISSUE = { levels: 8, worlds: ['w1'], rowTotal: 9 * 56 + 8 + 8, words: 1894, badgesFromWorld1: ['arcade-1', 'arcade-2', 'arcade-3'] } as const;
// Typed as any arcade id: with the switch off in this build, the playable id types leave it out.
const ID = 'fruit-splash' as ArcadeId;
const W1 = ['w1-1', 'w1-2', 'w1-3', 'w1-4', 'w1-5', 'w1-6', 'w1-7', 'w1-8'];

/** Everything a screen draws as text, in order (as tests/foundation-off-switch.test.tsx reads it). */
function drawn(node: ReactTestInstance): string[] {
  const own = node.type === 'button' && typeof node.props.accessibilityLabel === 'string' ? [`[${node.props.accessibilityLabel as string}]`] : node.type === 'h2' ? [`# ${String(node.props.children)}`] : node.type === 'p' ? [String(node.props.children)] : [];
  return [...own, ...node.children.flatMap(c => (typeof c === 'string' ? [] : drawn(c)))];
}
function part(lines: string[], heading: string) {
  const at = lines.indexOf(`# ${heading}`);
  if (at < 0) return null;
  const next = lines.findIndex((line, i) => i > at && line.startsWith('# ') && !line.startsWith('# Play '));
  return lines.slice(at + 1, next < 0 ? undefined : next);
}
async function everything(raw: string, width: number, section?: string) {
  fixture.store.save = parseSave(raw); fixture.width = width; fixture.params = section ? { section } : {};
  let screen!: ReactTestRenderer;
  await act(() => { screen = create(<Everything/>); });
  const text = drawn(screen.root);
  await act(() => screen.unmount());
  return text;
}
/** The 4.0.0 (21) test save with Fruit Splash as the only favourite and the only recent mark. */
function fruitSplashSave(): string {
  const save = JSON.parse(crossingTestBuild());
  save.recent = null; save.recentBoard = null; save.recentLearn = null; save.recentActivity = null;
  save.arcade.recent = ID; save.profiles.people.nova.recentArcade = ID;
  save.profiles.people.nova.favoriteGames = [ID];
  return JSON.stringify(save);
}

describe('Fruit Splash switched on: the shared checks, as a World-1-first game with no dares', () => {
  const game = arcadeGames.find(g => g.id === ID)!, play = arcadePlays[ID]!;

  it('is playable, marked World-1-first and dare-free, and its entry ships World 1\'s eight levels and Free Play', () => {
    expect(playableArcade(ID)).toBe(true);
    expect(playableArcadeIds).toContain(ID);
    expect(gameMarks.worldOneFirst).toContain(ID);
    expect(gameMarks.dareFree).toContain(ID);
    expect(play.levels.map(l => l.id)).toEqual(W1);
    expect(play.levels).toHaveLength(ISSUE.levels);
    expect(play.levels.map(l => l.id)).toEqual(shippedLevelIds(ID));
    // Every level and Free Play: a real title, three goals, a goal line and registered speech, alone and together.
    for (const level of [...play.levels, 'endless' as const]) {
      const title = typeof play.clearedTitle === 'function' ? play.clearedTitle(level) : play.clearedTitle;
      expect(title.length).toBeGreaterThan(0);
      expect(play.goal?.(level, false)?.length).toBeGreaterThan(0);
      for (const together of [false, true]) {
        expect(speech).toHaveProperty(play.speech(false, together, level));
        expect(speech).toHaveProperty((play.startSpeech ?? play.speech)(false, together, level));
      }
    }
    for (const level of play.levels) {
      expect(play.level(level.id)).toEqual(level);
      expect(level.goals).toHaveLength(3);
      expect(game.worlds.some(w => w.id === level.world)).toBe(true);
      expect(play.learningSkill(level)).toBeNull();
    }
    // Its map shows World 1 only (with Free Play), and W1-8 leads to no hidden level.
    expect(shownWorlds(game, play.levels).map(w => w.id)).toEqual([...ISSUE.worlds]);
    expect(nextLevelId(play.levels, 'w1-1')).toBe('w1-2');
    expect(nextLevelId(play.levels, 'w1-8')).toBeUndefined();
  });

  it('has no dares, while every other playable game keeps its own', () => {
    expect(arcadeDares.filter(d => d.game === ID)).toEqual([]);
    expect(daredArcadeIds()).not.toContain(ID);
    expect(new Set(arcadeDares.map(d => d.game))).toEqual(new Set(daredArcadeIds()));
    expect([...arcadeDareCatalog().dares.values()].some(d => JSON.stringify(d).includes(ID))).toBe(false);
  });

  it('adds World 1\'s eight difficulty rows to the ten games\' table, with no issue (504 + 8 + 8 rows, Tall Order\'s World 1 among them)', () => {
    // `table()` has no Fruit Splash case while it is off; the switch-on change adds one that reads this same table.
    const ten = buildBoundaryTables().filter(Boolean), splash = splashWorldOneTable();
    expect(ten.map(t => t.game)).toEqual(playableArcadeIds.filter(id => id !== ID));
    expect(ten.find(t => t.game === 'tall-order')?.rows).toHaveLength(8);
    expect(splash.game).toBe(ID);
    expect(splash.rows.map(r => r.level)).toEqual(W1);
    const tables = [...ten, splash];
    expect(tables.reduce((n, t) => n + t.rows.length, 0)).toBe(ISSUE.rowTotal);
    expect(tables.reduce((n, t) => n + shippedLevelIds(t.game).length, 0)).toBe(ISSUE.rowTotal);
    for (const r of splash.rows) for (const m of splash.metrics) expect(r.values[m.id] === null || Number.isFinite(r.values[m.id]), `${r.level} ${m.id}`).toBe(true);
    expect(boundaryIssues(restBeats, tables)).toEqual([]);
  });
});

describe('Fruit Splash switched on: listed everywhere an arcade game is', () => {
  it('is on the arcade shelf, in its place after Beach Ball and before Tall Order, with one world counted', () => {
    const shelf = arcadeShelfGames().map(g => g.id);
    expect(shelf).toEqual(['fruit-bat-flight', 'lagoon-run', 'canoe-cargo', 'reef-builder', 'shell-song', 'rail-parade', 'crab-crossing', 'palm-patrol', 'beach-ball', 'fruit-splash', 'tall-order']);
    expect(arcadeGames.find(g => g.id === ID)).toMatchObject({ name: 'Fruit Splash', subject: 'math' });
  });

  it('is on Home\'s shelf and routes from it, and Continue names it', () => {
    const home = shelfGames.find(g => g.id === ID);
    expect(home).toMatchObject({ name: 'Fruit Splash', island: 'arcade', players: 'Play alone' });
    expect(gameDestination(ID)).toEqual({ pathname: '/arcade', params: { game: ID } });
    expect(registeredDestinations.find(d => d.id === ID)).toMatchObject({ door: 'arcade', shelf: 'arcade', taps: 2 });
    expect(homeContinue(parseSave(fruitSplashSave()))).toBe(ID);
  });

  for (const width of [390, 1280]) it(`is on Everything, in Favourites and in Continue at ${width} wide`, async () => {
    const all = await everything(fruitSplashSave(), width);
    expect(all).toContain('[Play Fruit Splash]');
    expect(part(all, 'Continue')?.join('\n')).toContain('Fruit Splash');
    const favourites = part(await everything(fruitSplashSave(), width, 'favorites'), 'Favorites');
    expect(favourites?.join('\n')).toContain('Fruit Splash');
    // With the switch off, the same save shows none of it (tests/foundation-off-switch.test.tsx holds every list).
    expect(all.filter(line => line.includes('Fruit Splash')).length).toBeGreaterThan(1);
  });

  it('may be named by a Library link, and the link opens the game', () => {
    expect(destinationErrors([{ id: 'probe', type: 'article', links: [{ kind: 'game', target: ID }] }])).toEqual([]);
    // Tall Order ships on, so a link to it opens it too; a game that isn't one is still refused.
    expect(destinationErrors([{ id: 'probe', type: 'article', links: [{ kind: 'game', target: 'tall-order' }] }])).toEqual([]);
    expect(destinationErrors([{ id: 'probe', type: 'article', links: [{ kind: 'game', target: 'sea-kite' }] }])).toEqual(['probe: dangling game destination sea-kite']);
  });
});

describe('Fruit Splash switched on: badges', () => {
  it('its levels count toward the arcade badges, as a math game', () => {
    expect(arcadeTrack(ID)).toBe('math');
    expect(arcadeGames.find(g => g.id === ID)!.subject).toBe('math');
    // One cleared level: Player One. Eight different levels: Level Hopper. Every level of one world: World Opener.
    expect(badgesFor([`arcade:${ID}:w1-1`])).toEqual(['arcade-1']);
    expect(badgesFor(W1.map(l => `arcade:${ID}:${l}`))).toEqual([...ISSUE.badgesFromWorld1]);
    // Its levels count with another game's, toward the same eight.
    expect(badgesFor([...W1.slice(0, 4).map(l => `arcade:${ID}:${l}`), ...W1.slice(0, 4).map(l => `arcade:reef-builder:${l}`)])).toEqual(['arcade-1', 'arcade-2']);
    // Tall Order ships on: its World 1 counts the same way.
    expect(badgesFor(W1.map(l => `arcade:tall-order:${l}`))).toEqual([...ISSUE.badgesFromWorld1]);
  });
});

describe('Fruit Splash switched on: the Word Hunt word list', () => {
  it('is the frozen 4.0.0 (21) list, no word more or less', () => {
    const before = readFileSync('tests/fixtures/word-lexicon-4.0.0-21.txt', 'utf8').trim().split(/\s+/);
    expect(before).toHaveLength(ISSUE.words);
    const now = getWordLexicon();
    expect([...now].filter(w => !before.includes(w))).toEqual([]);
    expect(before.filter(w => !now.has(w))).toEqual([]);
  });
});

/** The QA matrix's reader, loaded only where it exists: the exported tree leaves `scripts/qa/` out, and `docs/` too. */
type Scope = { games: { id: string; family: string; strata: string[]; [k: string]: unknown }[]; mechanics: { id: string; games: string[] }[] };
type QaMatrix = {
  readScope: () => Scope; readEvidenceIndex: () => unknown;
  discoverInventory: (root?: string) => { arcade: string[]; games: string[]; school: string[]; challenge: string[] };
  buildMatrix: (root: string, scope?: Scope, inventory?: unknown) => { rows: { id: string; game?: string; games?: string[] }[] };
  validateMatrix: (matrix: unknown, scope: Scope, inventory: unknown, index: unknown) => void;
};
const MATRIX_INPUTS = ['docs/qa-scope.json', 'docs/qa-matrix.json', 'docs/QA_MATRIX.md', 'src/arcade/types.ts'];
const sha = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex');

describe('Fruit Splash switched on: the QA matrix', () => {
  it.skipIf(exportedTree)('finds Fruit Splash in a temp copy with the switch on and fails closed until it has a row, and the real files are only read', async () => {
    const path = '../scripts/qa/matrix';
    const qa = await import(/* @vite-ignore */ path) as QaMatrix;
    const before = MATRIX_INPUTS.map(sha);
    const scope = qa.readScope(), index = qa.readEvidenceIndex(), inventory = qa.discoverInventory();
    expect(inventory.arcade).not.toContain(ID);
    const root = mkdtempSync(join(tmpdir(), 'splash-trial-qa-'));
    try {
      const copy = (file: string) => { mkdirSync(dirname(join(root, file)), { recursive: true }); cpSync(file, join(root, file)); };
      for (const file of ['docs/qa-scope.json', 'docs/qa-cases.json', 'docs/qa-overrides.json', 'src/games/index.ts', 'src/board/index.ts', 'src/arcade/types.ts', 'src/state/activities.ts', 'src/cove/catalog.ts', 'src/content/puzzles/root.json']) copy(file);
      for (const id of inventory.school) copy(`src/learn/games/${id}/registration.json`);
      for (const id of inventory.challenge) copy(`src/challenge/registrations/${id}.ts`);
      for (const [, manifest] of (JSON.parse(readFileSync('src/content/puzzles/root.json', 'utf8')).families as [string, string][])) copy(`src/content/puzzles/assets/${manifest}.lipuzzle`);
      // The real source, past this file's `node:fs` mock (which already hands back the switch on), then flipped here.
      const real = await vi.importActual<typeof import('node:fs')>('node:fs');
      const types = join(root, 'src/arcade/types.ts'), source = real.readFileSync('src/arcade/types.ts', 'utf8');
      const flipped = withoutSplash(source);
      expect(flipped).not.toBe(source);
      writeFileSync(types, flipped);
      const on = qa.discoverInventory(root);
      expect(on.arcade).toContain(ID);
      // With no scope row, the matrix fails closed: growing the scope is the switch-on change's own step.
      expect(() => qa.validateMatrix(qa.buildMatrix(root, scope, on), scope, on, index)).toThrow('QA matrix: missing game/Cove row: fruit-splash');
      // A scope row alone is refused today: the matrix reader fixes the PLAN roster, so the switch-on change
      // also needs the reader's roster to grow. When it does, this line fails, and the scope row can be checked here.
      const grown: Scope = structuredClone(scope);
      grown.games.push({ ...grown.games.find(g => g.id === 'beach-ball')!, id: ID, name: 'Fruit Splash' });
      expect(() => qa.validateMatrix(qa.buildMatrix(root, grown, on), grown, on, index)).toThrow('QA matrix: scope must preserve PLAN roster');
    } finally { rmSync(root, { recursive: true, force: true }); }
    expect(MATRIX_INPUTS.map(sha)).toEqual(before);
  });
});

describe('the switch as this build ships it', () => {
  it('is untouched by this file\'s mock: the real module matches types.ts\'s source', async () => {
    const real = await vi.importActual<typeof import('../src/arcade/types')>('../src/arcade/types');
    const fs = await vi.importActual<typeof import('node:fs')>('node:fs');
    const listed = JSON.parse(/export const arcadeOffIds = (\[[^\]]*\])/.exec(fs.readFileSync('src/arcade/types.ts', 'utf8'))![1]) as string[];
    expect([...real.arcadeOffIds]).toEqual(listed);
    expect(real.playableArcade(ID)).toBe(!listed.includes(ID));
    // And this file did switch it on.
    expect([...arcadeOffIds]).toEqual(listed.filter(id => id !== ID));
    expect(arcadeIds).toContain(ID);
    expect(allLevelIds).toHaveLength(56);
  });
});
