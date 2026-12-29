/**
 * splash p1.05 (issue #473): the build knows `fruit-splash` and `tall-order`, appended in that order; a constant
 * (`arcadeOffIds`) switches each off until it is turned on. Their dare places are reserved by position, a link to one opens the arcade shelf,
 * "Back to" names only playable games, the Library may not link to them, the Word Hunt and Anagrams word list stays
 * exactly 4.0.0 (21)'s with them off or on, and per-game tables demand a row for every playable game only.
 * tests/foundation-off-switch.test.tsx checks each off game is absent wherever a child looks; tests/foundation-saves.test.ts
 * keeps their save data exactly as an unknown game's.
 */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { arcadeIds, arcadeOffIds, playableArcade, playableArcadeIds, type ArcadeGame, type ArcadeId, type PlayableArcadeId } from '../src/arcade/types';
import type { ArcadePlay } from '../src/arcade/plays';
import { allArcadeGames, arcadeGames, arcadeShelfGames, arcadeShelfOrder } from '../src/arcade/registry';
import { arcadeDareBank, arcadeDares } from '../src/arcade/dares';
import { returnLabel } from '../src/arcade/presentation';
import { hasArcadeArt } from '../src/art/illustrated';
import { boundaryTables } from '../src/arcade/boundaries';
import { gameDestination, registeredDestinations } from '../src/learn/destinations';
import { ongoing, shelfGames } from '../src/learn/home';
import { emptySave, type Save } from '../src/state/validation';
import { emptyArcade } from '../src/arcade/progress';
import { destinationErrors } from '../scripts/library/destinations.mjs';

const nav = vi.hoisted(() => ({ push: vi.fn(), shelf: vi.fn() }));
vi.mock('expo-router', () => ({ router: { push: nav.push } }));
vi.mock('../src/components/GameShelf', () => ({ openShelfGame: nav.shelf }));
vi.mock('react-native', () => ({ Image: 'img', View: 'div' }));
afterEach(() => { nav.push.mockReset(); nav.shelf.mockReset(); vi.doUnmock('../src/arcade/types'); vi.doUnmock('../src/arcade/registry'); vi.resetModules(); });

const TODAY = ['reef-builder', 'shell-song', 'rail-parade', 'crab-crossing', 'palm-patrol', 'beach-ball', 'fruit-bat-flight', 'lagoon-run', 'canoe-cargo'];

describe('the ids', () => {
  it('appends fruit-splash then tall-order, keeping the first nine and their order', () => {
    expect(arcadeIds.slice(0, 9)).toEqual(TODAY);
    expect(arcadeIds.slice(9)).toEqual(['fruit-splash', 'tall-order']);
    expect(arcadeShelfOrder.slice(-2)).toEqual(['fruit-splash', 'tall-order']);
  });

  it('reserves the next dare places by position: banks 509 and 510, slots from 4072 and 4080, with no dares yet', () => {
    expect(arcadeDareBank['fruit-splash']).toBe(509);
    expect(arcadeDareBank['tall-order']).toBe(510);
    // Eight slots a game, by its place in arcadeIds (src/arcade/dares.ts): 4072–4079 and 4080–4087.
    expect(4000 + arcadeIds.indexOf('fruit-splash') * 8).toBe(4072);
    expect(4000 + arcadeIds.indexOf('tall-order') * 8).toBe(4080);
    expect(arcadeDares.filter(d => !playableArcade(d.game))).toEqual([]);
    expect(Math.max(...arcadeDares.map(d => d.slot))).toBeLessThan(4072);
  });
});

describe('the off switch is a constant in the build', () => {
  it('lists no game: turning a game on meant deleting it from the list, as Tall Order\'s and Fruit Splash\'s were', () => {
    expect([...arcadeOffIds]).toEqual([]);
    expect(readFileSync('src/arcade/types.ts', 'utf8')).toContain('export const arcadeOffIds = [] as const');
    expect([...playableArcadeIds]).toEqual([...TODAY, 'fruit-splash', 'tall-order']);
    for (const id of arcadeOffIds) expect(playableArcade(id), id).toBe(false);
  });

  it('no shelf, route, table or picture lists a switched-off game', () => {
    const shown = [arcadeGames.map(g => g.id), arcadeShelfGames().map(g => g.id), shelfGames.map(g => g.id), registeredDestinations.map(r => r.id), boundaryTables().map(t => t.game)];
    for (const list of shown) for (const id of arcadeOffIds) expect(list as string[]).not.toContain(id);
    for (const id of arcadeOffIds) expect(hasArcadeArt(id), id).toBe(false);
    // The full list is every finished entry: Fruit Splash's and Tall Order's, both now on.
    expect(allArcadeGames.map(g => g.id).sort()).toEqual([...TODAY, 'fruit-splash', 'tall-order'].sort());
  });
});

describe('a link to a switched-off game', () => {
  it('goes to the arcade shelf, never the game, the activity route or Home', async () => {
    const { openGame } = await import('../src/hub/navigation');
    for (const id of arcadeOffIds) {
      expect(gameDestination(id), id).toEqual({ pathname: '/arcade', params: { game: id } });
      openGame(id);
      expect(nav.push).toHaveBeenLastCalledWith({ pathname: '/arcade', params: { game: id } });
    }
    expect(nav.shelf).not.toHaveBeenCalled();
  });

  it('is not a Library link target: the link checker fails on it and passes a playable game', () => {
    const links = (target: string) => [{ id: 'probe', type: 'article', links: [{ kind: 'game', target }] }];
    for (const id of arcadeOffIds) expect(destinationErrors(links(id)), id).toEqual([`probe: dangling game destination ${id}`]);
    for (const id of TODAY) expect(destinationErrors(links(id)), id).toEqual([]);
  });
});

describe('Continue and "Back to"', () => {
  const recent = (game: string): Save => ({ ...emptySave(), arcade: { ...emptyArcade(), recent: game as never } });
  it('a recent mark that names no playable game is never ongoing', () => {
    for (const id of [...arcadeOffIds, 'constructor', 'sea-kite']) expect(ongoing(recent(id), id as never), id).toBe(false);
    expect(ongoing(recent('reef-builder'), 'reef-builder')).toBe(true);
  });
  it('"Back to" names only playable games', () => {
    for (const id of TODAY) expect(returnLabel(id), id).toBe('Back to');
    for (const id of [...arcadeOffIds, 'sea-kite', 'memory']) expect(returnLabel(id), id).toBe('Continue');
  });
});

describe('the Word Hunt and Anagrams word list', () => {
  const frozen = readFileSync('tests/fixtures/word-lexicon-4.0.0-21.txt', 'utf8').trim().split(/\s+/).sort();
  /**
   * A finished entry under a switched-off game's id, with words the list has never had. Every game is on in this build,
   * so the switched-off case lists Tall Order's id off itself, as a fixture of a build with a game off.
   */
  const fake: ArcadeGame<ArcadeId> = { id: 'fruit-splash', name: 'Quokka Zipline', tagline: 'Kumquats whoosh. Zesty quokkas zigzag!', color: '#000000', surface: '#FFFFFF', subject: 'math', twoPlayer: false, worlds: [{ id: 'w1', name: 'Zesty Quay', detail: 'Quokkas zigzag over kumquats.', stars: 0 }], hero: 'Zuzu the quokka' };
  const newWords = ['QUOKKA', 'QUOKKAS', 'ZIPLINE', 'KUMQUATS', 'WHOOSH', 'ZESTY', 'ZIGZAG', 'QUAY', 'ZUZU'];
  async function words(on: boolean) {
    vi.resetModules();
    vi.doMock('../src/arcade/registry', async () => {
      const actual = await vi.importActual<typeof import('../src/arcade/registry')>('../src/arcade/registry');
      const all = [...actual.allArcadeGames, fake], types = await import('../src/arcade/types');
      return { ...actual, allArcadeGames: all, arcadeGames: all.filter(g => types.playableArcade(g.id)) };
    });
    vi.doMock('../src/arcade/types', async () => {
      const actual = await vi.importActual<typeof import('../src/arcade/types')>('../src/arcade/types');
      // On: every known game is playable. Off: the entry's id listed off, every other game on.
      const off: string[] = on ? [] : [fake.id];
      const playable = (id: unknown) => actual.arcadeIds.includes(id as ArcadeId) && !off.includes(id as string);
      return { ...actual, arcadeOffIds: off, playableArcade: playable, playableArcadeIds: actual.arcadeIds.filter(playable) };
    });
    const registry = await import('../src/arcade/registry');
    expect(registry.arcadeGames.some(g => (g.id as string) === 'fruit-splash' && g.name === fake.name), on ? 'on' : 'off').toBe(on);
    return [...(await import('../src/wordgames/lexicon')).getWordLexicon()].sort();
  }
  it('reads the nine games 4.0.0 (21) had, by their place in the append-only id list, each with its entry', async () => {
    expect(arcadeIds.slice(0, 9)).toEqual(TODAY);
    const { FROZEN_ARCADE_IDS } = await import('../src/wordgames/lexicon');
    expect([...FROZEN_ARCADE_IDS]).toEqual(TODAY);
    for (const id of FROZEN_ARCADE_IDS) expect(allArcadeGames.some(g => g.id === id), id).toBe(true);
  });
  it('throws, rather than leave a game\'s words out, when one of the nine has no entry', async () => {
    vi.resetModules();
    vi.doMock('../src/arcade/registry', async () => {
      const actual = await vi.importActual<typeof import('../src/arcade/registry')>('../src/arcade/registry');
      const all = actual.allArcadeGames.filter(g => g.id !== 'shell-song');
      return { ...actual, allArcadeGames: all, arcadeGames: all };
    });
    const { getWordLexicon } = await import('../src/wordgames/lexicon');
    expect(() => getWordLexicon()).toThrow('Missing frozen arcade game: shell-song');
  });
  it('has none of the fake entry\'s words', () => {
    for (const w of newWords) expect(frozen, w).not.toContain(w);
  });
  it('is exactly 4.0.0 (21)\'s with a game switched off, even with an entry for it', async () => {
    expect(await words(false)).toEqual(frozen);
  });
  it('is exactly 4.0.0 (21)\'s with both new games turned on, and that entry shown', async () => {
    expect(await words(true)).toEqual(frozen);
  });
});

/**
 * Per-game tables, checked by `npm run typecheck`: each `@ts-expect-error` below must be an error, and each `Holds`
 * must be true, or the type check fails. Never called; the test only keeps the function in the build.
 */
type Holds<T extends true> = T;
/** The switched-off ids: none since Fruit Splash's switch-on, so the off-game checks hold until a game is listed again. */
type Off = typeof arcadeOffIds[number];
function tableTyping(plays: typeof import('../src/arcade/plays').arcadePlays, someId: ArcadeId) {
  type Table = typeof plays;
  const { 'reef-builder': _reef, ...missing } = plays;
  // @ts-expect-error a table missing a playable game's row fails the type check
  const lacking: Table = missing;
  // A switched-off game may have a row, or none.
  const withOff: Table = { ...plays, 'fruit-splash': plays['reef-builder'] };
  const withoutOff: Table = { ...missing, 'reef-builder': plays['reef-builder'] };
  // A game from the shelf list indexes it with no missing-row check.
  const fromShelf: ArcadePlay[] = arcadeGames.map(g => plays[g.id]);
  // Once a game is listed off, any arcade id may be a switched-off one, so its row may be missing.
  type MaybeMissing = Holds<[Off] extends [never] ? true : undefined extends (typeof plays)[ArcadeId] ? true : false>;
  const maybe = plays[someId];
  // Once a game is listed off, a shelf game is never it: a shelf game is a playable game.
  type ShelfPlayable = Holds<[Off] extends [never] ? true : [Extract<ArcadeGame['id'], Off>] extends [never] ? true : false>;
  const playable: PlayableArcadeId[] = arcadeGames.map(g => g.id);
  const held: [MaybeMissing, ShelfPlayable] = [true, true];
  return [_reef, lacking, withOff, withoutOff, fromShelf, maybe, held, playable];
}

describe('per-game tables', () => {
  it('are checked by the type check (tableTyping above)', () => {
    expect(typeof tableTyping).toBe('function');
  });
});
