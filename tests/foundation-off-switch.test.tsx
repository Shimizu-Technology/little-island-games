/**
 * splash p1.05 (issue #473): with `fruit-splash` and `tall-order` known and switched off, every list a child sees is
 * exactly what it was at the program head this change starts from (program/4.0 at 6854d2d8): the arcade shelf,
 * Home's shelf, Continue, Everything, Favourites (and its empty state when only Fruit Splash is favourited), badges,
 * Library link targets and routes, the dare catalog and every sticker offer.
 *
 * The snapshot is `tests/fixtures/foundation-off-switch-6854d2d8.json`. It was written by this same file run on that
 * head (LITTLE_ISLAND_WRITE_OFF_SWITCH=1), so this file reads nothing the head didn't have.
 *
 * Fruit Bat Flight was at step 1 of its own off switch at that head, so the snapshot holds its tagline and hero line
 * from then ("Little wings. A glowing forest adventure.", "Tavi the fruit bat"); Everything prints the tagline in every
 * game list. Since the 2D game was retired (p1.13, issue #197) nothing in the app can give those words, so this file
 * holds them, and only them, for Fruit Bat's registry entry (the mock of play/whole.ts below); every other game's entry
 * and every other export of that module stay real. The ride's real tagline and hero line are pinned in Fruit Bat's
 * own tests: tests/flight-saddles.test.tsx (the words) and tests/game-icon-shelf.test.tsx (the shelf and Home icon).
 *
 * Everything's "Try today" row is chosen by the day (`dailySuggestions` defaults to `dayNumber()`, a UTC day), so the
 * file pins Date, and only Date, to the day the snapshot was written (23 Dec 2026, UTC). Faking timers as well would
 * stall the renderer's effects.
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { crossingTestBuild, keptPlaces, type RawSave } from './helpers/kept-saves';
import { allLevelIds, arcadeIds } from '../src/arcade/types';
import { arcadeGames, arcadeShelfGames } from '../src/arcade/registry';
import { arcadeDareCatalog } from '../src/arcade/dares';
import { emptyArcadeLearner, offeredSticker, stickerIds } from '../src/arcade/progress';
import { badgesFor, shownMilestones } from '../src/badges/engine';
import { dailySuggestions, homeContinue, shelfGames } from '../src/learn/home';
import { dayNumber } from '../src/learn/skills';
import { gameDestination, registeredDestinations } from '../src/learn/destinations';
import { personFor } from '../src/personalization/model';
import { parseSave, type Save } from '../src/state/validation';
import Everything from '../src/hub/EverythingScreen';
import ArcadeRoute from '../src/app/arcade';
import { destinationErrors } from '../scripts/library/destinations.mjs';
import { withFlightWholeGame } from '../src/arcade/games/fruit-bat-flight/play/whole';

// Fruit Bat's tagline and hero line as they were at 6854d2d8, for its entry only; the rest of the module stays real.
// remove when: Fruit Splash and Tall Order switch on (types.ts `arcadeOffIds` empties) and the whole snapshot is rebaselined.
vi.mock('../src/arcade/games/fruit-bat-flight/play/whole', async importOriginal => {
  const real = await importOriginal<typeof import('../src/arcade/games/fruit-bat-flight/play/whole')>();
  return {
    ...real,
    withFlightWholeGame: (g: Parameters<typeof real.withFlightWholeGame>[0]) =>
      g.id === 'fruit-bat-flight' ? { ...real.withFlightWholeGame(g), tagline: 'Little wings. A glowing forest adventure.', hero: 'Tavi the fruit bat' } : g,
  };
});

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

const HEAD = '6854d2d8';
const file = `tests/fixtures/foundation-off-switch-${HEAD}.json`;
const NEW = ['fruit-splash', 'tall-order'];
/** The UTC day the snapshot was written on: 2026-12-23, 06:42 UTC (16:42 +10:00, commit af161857). */
const SNAPSHOT_DAY = '2026-12-23T12:00:00.000Z';

/** The kept-places save (tests/helpers/kept-saves.ts) with one of the new games in all six places. */
const placesWith = (id: string): RawSave => JSON.parse(JSON.stringify(keptPlaces()).replaceAll('sea-kite', id));
/** Saves that name a new game: in every place, as the only favourite, and as the only recent mark. */
function saves(): Record<string, string> {
  const out: Record<string, string> = { 'test build': crossingTestBuild() };
  // A playable recent mark, so Continue and its "Back to" line show.
  const playable = JSON.parse(crossingTestBuild());
  playable.recent = null; playable.recentBoard = null; playable.recentLearn = null; playable.recentActivity = null;
  playable.arcade.recent = 'reef-builder'; playable.profiles.people.nova.recentArcade = 'reef-builder';
  out['a playable recent mark'] = JSON.stringify(playable);
  for (const id of NEW) {
    out[`${id} in all six places`] = JSON.stringify(placesWith(id));
    const only = JSON.parse(crossingTestBuild());
    only.profiles.people.nova.favoriteGames = [id];
    out[`${id} the only favourite`] = JSON.stringify(only);
    const recent = JSON.parse(crossingTestBuild());
    recent.recent = null; recent.recentBoard = null; recent.recentLearn = null; recent.recentActivity = null;
    recent.arcade.recent = id; recent.profiles.people.nova.recentArcade = id;
    out[`${id} the only recent mark`] = JSON.stringify(recent);
  }
  return out;
}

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
async function everything(save: Save, section?: string) {
  fixture.store.save = save; fixture.params = section ? { section } : {};
  let screen!: ReactTestRenderer;
  await act(() => { screen = create(<Everything/>); });
  const text = drawn(screen.root);
  await act(() => screen.unmount());
  // The parts the off switch touches in full, and the whole screen, every game row included, by its hash.
  return { continue: part(text, 'Continue'), favorites: part(text, 'Favorites'), whole: createHash('sha256').update(text.join('\n')).digest('hex') };
}
async function route(game: string | undefined) {
  fixture.params = game === undefined ? {} : { game };
  let screen!: ReactTestRenderer;
  await act(() => { screen = create(<ArcadeRoute/>); });
  const kind = (n: ReactTestInstance) => String(n.type);
  const shown = screen.root.findAll(n => kind(n) === 'arcade-game' || kind(n) === 'arcade-lobby').map(n => (kind(n) === 'arcade-game' ? `game ${(n.props.game as { id: string }).id}` : 'arcade shelf'));
  await act(() => screen.unmount());
  return shown;
}

/** Every list, route and screen the off switch must leave as it was. */
async function snapshot() {
  const today = [...arcadeIds].filter(id => !NEW.includes(id));
  const catalog = arcadeDareCatalog();
  const learner = emptyArcadeLearner(), collected = { ...learner, stickers: [...stickerIds.slice(0, 5)] };
  const parsed = Object.fromEntries(Object.entries(saves()).map(([name, raw]) => [name, parseSave(raw)]));
  const screens: Record<string, Record<string, Awaited<ReturnType<typeof everything>>>> = {};
  for (const [name, save] of Object.entries(parsed)) {
    screens[name] = {};
    for (const width of [390, 1280]) for (const section of [undefined, 'favorites']) {
      fixture.width = width;
      screens[name][`${width}${section ? ' favorites' : ''}`] = await everything(save, section);
    }
  }
  const routes: Record<string, string[]> = {};
  fixture.store.save = parsed['test build'];
  for (const game of [undefined, ...today, ...NEW]) routes[game ?? 'none'] = await route(game);
  // Every id a Library link may name: every shelf game, every arcade id and the new ones.
  const targets = [...new Set([...shelfGames.map(g => g.id as string), ...arcadeIds, ...NEW])].sort();
  const library = destinationErrors([{ id: 'probe', type: 'article', links: targets.map(target => ({ kind: 'game', target })) }]);
  return {
    arcadeShelf: arcadeShelfGames().map(g => ({ id: g.id, name: g.name, tagline: g.tagline, worlds: g.worlds.length })),
    arcadeGames: arcadeGames.map(g => g.id),
    homeShelf: shelfGames,
    registeredDestinations,
    destinations: Object.fromEntries(shelfGames.map(g => [g.id, gameDestination(g.id)])),
    continue: Object.fromEntries(Object.entries(parsed).map(([name, save]) => [name, homeContinue(save)])),
    badges: Object.fromEntries(Object.entries(parsed).map(([name, save]) => {
      const owner = save.learning?.active ?? 'family';
      return [name, badgesFor(shownMilestones(personFor(save).milestones, save.arcade?.people[owner]?.games))];
    })),
    everything: screens,
    routes,
    library,
    dareCatalog: { banks: [...catalog.banks.entries()], dares: [...catalog.dares.entries()] },
    stickers: today.map(game => allLevelIds.map(level => `${offeredSticker(learner, game, level)} ${offeredSticker(collected, game, level)}`).join(',')),
  };
}

describe('the hold on Fruit Bat\'s 6854d2d8 words', () => {
  it('changes Fruit Bat\'s tagline and hero line only, and leaves any other game\'s entry as it is', () => {
    const other = arcadeGames.find(g => g.id === 'reef-builder')!;
    expect(withFlightWholeGame(other)).toBe(other);
    const flight = arcadeGames.find(g => g.id === 'fruit-bat-flight')!;
    expect([flight.tagline, flight.hero]).toEqual(['Little wings. A glowing forest adventure.', 'Tavi the fruit bat']);
  });
});

describe('with both new games switched off, every list is what it was at the program head', () => {
  beforeAll(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(SNAPSHOT_DAY)); });
  afterAll(() => { vi.useRealTimers(); });

  it('reads the day the snapshot was written, whatever day it runs', () => {
    // Without the pin this fails on every day but 23 Dec 2026 (UTC): the snapshot would then compare today's
    // "Try today" row, not the off switch.
    expect(dayNumber()).toBe(dayNumber(Date.parse(SNAPSHOT_DAY)));
    expect(new Date().toISOString().slice(0, 10)).toBe('2026-12-23');
    // And the pin is needed: the row really changes from one day to the next.
    const save = parseSave(crossingTestBuild());
    const day = dayNumber();
    expect([1, 2, 3].some(step => dailySuggestions(save, day + step).join() !== dailySuggestions(save, day).join())).toBe(true);
  });

  it(`matches the snapshot taken at ${HEAD}`, async () => {
    const now = JSON.parse(JSON.stringify(await snapshot()));
    if (process.env.LITTLE_ISLAND_WRITE_OFF_SWITCH === '1') writeFileSync(file, `${JSON.stringify(now, null, 1)}\n`);
    const then = JSON.parse(readFileSync(file, 'utf8'));
    for (const key of Object.keys(then)) expect(now[key], key).toEqual(then[key]);
    expect(Object.keys(now)).toEqual(Object.keys(then));
  }, 120_000);

  it('the snapshot really shows the cases it is for', () => {
    const then = JSON.parse(readFileSync(file, 'utf8'));
    for (const id of NEW) {
      // Favourites with only the new game shows its usual empty state, and Continue shows nothing for its recent mark.
      const favorites: string[] = then.everything[`${id} the only favourite`]['390 favorites'].favorites;
      expect(favorites).toContain('Tap a star beside a game to keep it here.');
      expect(favorites.filter(line => line.startsWith('[Play '))).toEqual([]);
      expect(then.continue[`${id} the only recent mark`]).toBeNull();
      expect(then.everything[`${id} the only recent mark`]['390'].continue).toEqual(['Saved games will be here when you’re ready.']);
      // A link to it opens the arcade shelf, and the Library may not name it.
      expect(then.routes[id]).toEqual(['arcade shelf']);
      expect(then.library).toContain(`probe: dangling game destination ${id}`);
    }
    expect(then.continue['a playable recent mark']).toBe('reef-builder');
    expect(then.everything['a playable recent mark']['390'].continue).toEqual(expect.arrayContaining(['Back to', '[Play Reef Builder]']));
    expect(then.arcadeShelf).toHaveLength(9);
    expect(then.stickers).toHaveLength(9);
    expect(then.stickers[0].split(',')).toHaveLength(56);
  });
});
