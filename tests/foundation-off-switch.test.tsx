/**
 * splash p1.05 (issue #473): a game in `arcadeOffIds` (src/arcade/types.ts) is known to the build but lists, routes
 * and counts nowhere a child sees: the arcade shelf, the arcade games list, Home's shelf, the registered destinations
 * and their routes, Continue, badges, Everything (the whole screen, Continue and Favourites, with Favourites' empty
 * state when only an off game is favourited), the arcade route, Library link targets, the dare catalog and every
 * sticker offer. Every game that is on lists on each of them.
 *
 * Nothing here is a snapshot of the games that are on. Each check reads `arcadeOffIds` and `playableArcadeIds`, so
 * turning a game on (deleting its id from `arcadeOffIds`) needs no edit here. A save that names an off game is drawn
 * next to the same save naming `sea-kite`, a game this build has never heard of (tests/helpers/kept-saves.ts): an
 * off game must draw and count exactly as an unknown one does. With nothing switched off, the absence checks and
 * the twins have nothing to look for; the presence checks still run, and so do the checks on `sea-kite` itself (the
 * arcade route, Library links, badges, Continue and Favourites' empty state), so those rules are never left untested.
 */
import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { crossingTestBuild, KEPT, keptPlaces, type RawSave } from './helpers/kept-saves';
import { allLevelIds, arcadeIds, arcadeOffIds, playableArcadeIds } from '../src/arcade/types';
import { allArcadeGames, arcadeGames, arcadeShelfGames, arcadeShelfOrder } from '../src/arcade/registry';
import { arcadeDareBank, arcadeDareCatalog } from '../src/arcade/dares';
import { emptyArcadeLearner, offeredSticker, stickerIds } from '../src/arcade/progress';
import { badgesFor, shownMilestones } from '../src/badges/engine';
import { homeContinue, shelfGames } from '../src/learn/home';
import { gameDestination, registeredDestinations } from '../src/learn/destinations';
import { learnIds } from '../src/learn/types';
import { boardIds } from '../src/board';
import { gameIds } from '../src/games';
import { activityIds } from '../src/state/activities';
import { personFor } from '../src/personalization/model';
import { parseSave, type Save } from '../src/state/validation';
import Everything from '../src/hub/EverythingScreen';
import ArcadeRoute from '../src/app/arcade';
import { destinationErrors } from '../scripts/library/destinations.mjs';

vi.mock('../src/atmosphere/AtmosphereHeader', () => ({ AtmosphereHeader: () => null }));
const fixture = vi.hoisted(() => ({ params: {} as Record<string, string | undefined>, width: 390, store: { ready: true, recovery: null as string | null, save: {} as Save, toggleGameFavorite: () => {} } }));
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
// The route's two screens, by name: which one a link opens, and for which game.
vi.mock('../src/arcade/ArcadeScreen', () => ({ ArcadeGameScreen: 'arcade-game', ArcadeLobby: 'arcade-lobby' }));
vi.mock('../src/arcade/RenderSpike', () => ({ RenderSpike: () => null }));
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => { vi.useRealTimers(); });

const off: readonly string[] = arcadeOffIds;
const on: readonly string[] = playableArcadeIds;
const sorted = (ids: Iterable<string>) => [...ids].sort();
/** An off game's own entry: its name and tagline are what a screen would draw for it. */
const offGame = (id: string) => allArcadeGames.find(g => g.id === id)!;
const onGame = (id: string) => arcadeGames.find(g => g.id === id)!;
/** Every game this build shows, by kind: learning, the arcade games that are on, board games, classics, activities. */
const shown = sorted([...learnIds, ...on, ...boardIds, ...gameIds, ...activityIds]);
/** Every id that names an off game, its name or its tagline. */
const names = (id: string) => [id, offGame(id).name, offGame(id).tagline];
/** The entries or lines of a list that name an off game, its name or its tagline, anywhere in them. */
const naming = (id: string, list: readonly string[]) => list.filter(line => names(id).some(n => line.includes(n)));

const blankRecents = (s: RawSave) => { s.recent = null; s.recentBoard = null; s.recentLearn = null; s.recentActivity = null; return s; };
const withRecent = (id: string) => { const s = blankRecents(JSON.parse(crossingTestBuild())); s.arcade.recent = id; s.profiles.people.nova.recentArcade = id; return JSON.stringify(s); };
const withFavourite = (id: string) => { const s = JSON.parse(crossingTestBuild()); s.profiles.people.nova.favoriteGames = [id]; return JSON.stringify(s); };
/** Each place a save may name a game, for `id`: all six places, the only favourite, the only recent mark. */
const cases = (id: string): Record<string, string> => ({
  'in all six places': JSON.stringify(keptPlaces(id)),
  'the only favourite': withFavourite(id),
  'the only recent mark': withRecent(id),
});

/** Everything a screen draws as text, in order: each heading (`# `), each button's label and each line of copy. */
function drawn(node: ReactTestInstance): string[] {
  const own = node.type === 'button' && typeof node.props.accessibilityLabel === 'string' ? [`[${node.props.accessibilityLabel as string}]`] : node.type === 'h2' ? [`# ${String(node.props.children)}`] : node.type === 'p' ? [String(node.props.children)] : [];
  return [...own, ...node.children.flatMap(c => (typeof c === 'string' ? [] : drawn(c)))];
}
/** One part of a screen: the lines under its heading, up to the next heading. */
function part(lines: string[], heading: string) {
  const at = lines.indexOf(`# ${heading}`);
  if (at < 0) return null;
  const next = lines.findIndex((line, i) => i > at && line.startsWith('# ') && !line.startsWith('# Play '));
  return lines.slice(at + 1, next < 0 ? undefined : next);
}
async function everything(save: Save, width: number, section?: string) {
  fixture.store.save = save; fixture.params = section ? { section } : {}; fixture.width = width;
  let screen!: ReactTestRenderer;
  await act(() => { screen = create(<Everything/>); });
  const text = drawn(screen.root);
  await act(() => screen.unmount());
  return text;
}
async function route(game: string | undefined) {
  fixture.params = game === undefined ? {} : { game };
  let screen!: ReactTestRenderer;
  await act(() => { screen = create(<ArcadeRoute/>); });
  const kind = (n: ReactTestInstance) => String(n.type);
  const opened = screen.root.findAll(n => kind(n) === 'arcade-game' || kind(n) === 'arcade-lobby').map(n => (kind(n) === 'arcade-game' ? `game ${(n.props.game as { id: string }).id}` : 'arcade shelf'));
  await act(() => screen.unmount());
  return opened;
}
const screens = [[390, undefined], [1280, undefined], [390, 'favorites'], [1280, 'favorites']] as const;
/** The off games and the unknown one: neither may list, route or count anywhere. */
const unplayable: readonly string[] = [...off, KEPT];
/** For a game that is on, these earn every arcade badge: all 48 levels (40 or more, World 6 among them) and World 3 open. */
const badgeWorthy = (id: string) => badgesFor(shownMilestones([...allLevelIds.map(level => `arcade:${id}:${level}`), 'world:open-3'], { [id]: { openWorlds: ['w1', 'w2', 'w3'] } }));
const badges = (save: Save) => {
  const owner = save.learning?.active ?? 'family';
  return badgesFor(shownMilestones(personFor(save).milestones, save.arcade?.people[owner]?.games));
};

describe('the off switch', () => {
  it('splits the known arcade games into the ones that are on and the ones that are off', () => {
    expect(sorted([...on, ...off])).toEqual(sorted(arcadeIds));
    expect(on.filter(id => off.includes(id))).toEqual([]);
    for (const id of off) expect(offGame(id), id).toBeDefined();
  });

  it('lists every game that is on, and no off game, on the arcade shelf and in the arcade games list', () => {
    expect(arcadeShelfGames().map(g => g.id)).toEqual(arcadeShelfOrder.filter(id => on.includes(id)));
    expect(sorted(arcadeGames.map(g => g.id))).toEqual(sorted(on));
    for (const id of off) {
      expect(naming(id, arcadeShelfGames().flatMap(g => [g.id, g.name, g.tagline])), id).toEqual([]);
      expect(naming(id, arcadeGames.flatMap(g => [g.id, g.name, g.tagline])), id).toEqual([]);
    }
    for (const id of on) expect(onGame(id).worlds.length, id).toBeGreaterThan(0);
  });

  it('lists every game this build shows, and no off game, on Home\'s shelf and in the registered destinations', () => {
    expect(sorted(shelfGames.map(g => g.id))).toEqual(shown);
    expect(sorted(registeredDestinations.map(d => d.id))).toEqual(shown);
    expect(sorted(shelfGames.filter(g => g.island === 'arcade').map(g => g.id))).toEqual(sorted(on));
    expect(sorted(registeredDestinations.filter(d => d.door === 'arcade').map(d => d.id))).toEqual(sorted(on));
    for (const id of on) expect(shelfGames.find(g => g.id === id), id).toMatchObject({ name: onGame(id).name, description: onGame(id).tagline });
    for (const id of off) {
      expect(naming(id, shelfGames.flatMap(g => [g.id, g.name, g.description])), id).toEqual([]);
      expect(registeredDestinations.flatMap(d => [d.id, d.route.params.game]), id).not.toContain(id);
    }
  });

  it('routes every shelf game to its registered destination', () => {
    for (const g of shelfGames) expect(gameDestination(g.id), g.id).toEqual(registeredDestinations.find(d => d.id === g.id)!.route);
    for (const id of on) expect(gameDestination(id as never), id).toEqual({ pathname: '/arcade', params: { game: id } });
  });

  it('opens every game that is on from the arcade route, and the arcade shelf for an off game or none', async () => {
    fixture.store.save = parseSave(crossingTestBuild());
    expect(await route(undefined)).toEqual(['arcade shelf']);
    for (const id of on) expect(await route(id), id).toEqual([`game ${id}`]);
    for (const id of unplayable) expect(await route(id), id).toEqual(['arcade shelf']);
  });

  it('lets a Library link name every game that is on, and no off game', () => {
    const targets = sorted(new Set([...shelfGames.map(g => g.id as string), ...arcadeIds, KEPT]));
    const errors = destinationErrors([{ id: 'probe', type: 'article', links: targets.map(target => ({ kind: 'game', target })) }]);
    expect(sorted(errors)).toEqual(sorted(unplayable.map(id => `probe: dangling game destination ${id}`)));
  });

  it('offers dares only from games that are on', () => {
    const catalog = arcadeDareCatalog();
    const banks = [...catalog.banks.values()];
    expect(banks.length).toBeGreaterThan(0);
    for (const bank of banks) {
      expect(on, String(bank.slot)).toContain(bank.engine);
      expect(bank.slot).toBe(arcadeDareBank[bank.engine as keyof typeof arcadeDareBank]);
      expect([...catalog.dares.values()].some(dare => dare.bank === bank.slot), String(bank.slot)).toBe(true);
    }
    for (const dare of catalog.dares.values()) expect(catalog.banks.has(dare.bank)).toBe(true);
    for (const id of off) expect([...catalog.banks.keys()], id).not.toContain(arcadeDareBank[id as keyof typeof arcadeDareBank]);
  });

  it('offers each game that is on the sticker of its place among every known game, whichever games are off', () => {
    // An off game keeps its place: turning one on or off moves no other game's offers. Each offer starts at the game's
    // own place among every known game (seven stickers apart) and the level's, and skips stickers already collected.
    const learner = emptyArcadeLearner(), collected = { ...learner, stickers: [...stickerIds.slice(0, 5)] };
    for (const game of on) allLevelIds.forEach((level, i) => {
      const start = (arcadeIds.indexOf(game as never) * 7 + i) % stickerIds.length;
      const ring = Array.from({ length: stickerIds.length }, (_, k) => stickerIds[(start + k) % stickerIds.length]);
      expect(offeredSticker(learner, game as never, level), `${game} ${level}`).toBe(ring[0]);
      expect(offeredSticker(collected, game as never, level), `${game} ${level}`).toBe(ring.find(id => !collected.stickers.includes(id)));
    });
  });

  it('shows a save\'s recent game that is on in Continue', async () => {
    const save = parseSave(crossingTestBuild());
    for (const id of on) expect(homeContinue(parseSave(withRecent(id))), id).toBe(id);
    expect(homeContinue(save)).toBeNull();
    const lines = await everything(parseSave(withRecent(on[0])), 390);
    expect(part(lines, 'Continue')).toEqual(expect.arrayContaining(['Back to', `[Play ${onGame(on[0]).name}]`]));
  });

  it('earns every arcade badge from a game that is on, and none from one that is off or unknown', () => {
    for (const id of on) expect(badgeWorthy(id), id).toEqual(expect.arrayContaining(['arcade-1', 'arcade-2', 'arcade-3', 'arcade-4']));
    for (const id of unplayable) expect(badgeWorthy(id), id).toEqual(badgesFor([]));
  });

  for (const id of unplayable) it(`shows Favourites' empty state when ${id} is the only favourite, and nothing in Continue for its recent mark`, async () => {
    const favourite = await everything(parseSave(withFavourite(id)), 390, 'favorites');
    expect(part(favourite, 'Favorites')).toContain('Tap a star beside a game to keep it here.');
    expect(part(favourite, 'Favorites')?.filter(line => line.startsWith('[Play '))).toEqual([]);
    const recent = parseSave(withRecent(id));
    expect(homeContinue(recent)).toBeNull();
    expect(part(await everything(recent, 390), 'Continue')).toEqual(['Saved games will be here when you’re ready.']);
  });

  it('draws every game that is on, and no off game, on Everything', async () => {
    const save = parseSave(crossingTestBuild());
    for (const width of [390, 1280]) {
      const text = await everything(save, width);
      for (const id of on) expect(text, `${width} ${id}`).toContain(`[Play ${onGame(id).name}]`);
      for (const id of off) expect(naming(id, text), `${width} ${id}`).toEqual([]);
    }
  });

  for (const id of off) describe(`${id}, switched off, is drawn and counted as a game this build doesn't know`, () => {
    const named = cases(id), unknown = cases(KEPT);
    it.each(Object.keys(named))('in a save with it %s', async name => {
      // Both sides draw "Try today" from the date, so a run across midnight must not compare two different days.
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date(2026, 10, 27, 12, 0, 0));
      const save = parseSave(named[name]), twin = parseSave(unknown[name]);
      expect(homeContinue(save)).toEqual(homeContinue(twin));
      expect(badges(save)).toEqual(badges(twin));
      for (const [width, section] of screens) {
        const text = await everything(save, width, section), other = await everything(twin, width, section);
        const where = `${width}${section ? ' favorites' : ''}`;
        expect(text, where).toEqual(other);
        expect(naming(id, text), where).toEqual([]);
      }
    }, 120_000);
  });
});
