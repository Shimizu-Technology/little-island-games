/**
 * splash p1.04 (issue #472): saves keep arcade games the build doesn't know.
 *
 * A save may name an arcade game this build doesn't know, here an invented `sea-kite`, in six places: progress,
 * Free Play scores, recent games, favourites, badge milestones and opened worlds, and a waiting sticker chest
 * (tests/helpers/kept-saves.ts). It loads, the game's data is kept exactly and shows nowhere, and play in known
 * games leaves it unchanged. A malformed kept entry, a badly formed id, or more than 15 kept games for one learner
 * is refused, and the Store keeps the original bytes. Nothing new is written: a save this build writes after play in
 * known games reads under the previous family build's own rules, taken from git history as
 * tests/islander-make-later.test.tsx does, and under 4.0.0 (21)'s rules (tests/fixtures/crossing-saves).
 *
 * splash p1.05 (issue #473) adds `fruit-splash` and `tall-order`, both switched off. Each is kept exactly as an
 * unknown game is, so the six places, the shape refusals and the badge checks run for each of them as well. Both are
 * switched on now (Tall Order, then Fruit Splash), so those checks run for the unknown game alone; a save build 38 wrote,
 * with Fruit Splash still off, is checked in tests/splash-trial-writes.test.ts.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import React, { createContext, useLayoutEffect } from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as previous from './fixtures/crossing-saves/previous-rules.mjs';
import { KEPT, clone, crossingTestBuild, fiftyOneStars, keptEntries, keptPlaces, progress, saturated, shellSong29, type RawSave } from './helpers/kept-saves';
import { exportedTree } from './helpers/exported-tree';
import { arcadeIds, arcadeOffIds, keptArcadeId, playableArcade, playableArcadeIds } from '../src/arcade/types';
import { arcadeLearner, arcadeTransition, migrateArcade, validArcade, MAX_ARCADE_SCORES, type ArcadeAction } from '../src/arcade/progress';
import { applyArcadeAction, dareMarked } from '../src/arcade/saveAction';
import { arcadeDares } from '../src/arcade/dares';
import { badgesFor, grantsFor, milestoneCatalog, MAX_MILESTONES, shownMilestones, validMilestone } from '../src/badges/engine';
import { rewardTransitions } from '../src/badges/transitions';
import { homeContinue, ongoing, toggleShelfFavorite } from '../src/learn/home';
import { createGame } from '../src/games';
import { defaultOptions } from '../src/games/types';
import { personFor } from '../src/personalization/model';
import { applyArcadeLearning } from '../src/state/arcadeLearningAction';
import { defaultPracticeSettings } from '../src/practice/types';
import { assignEarlier, encodeSave } from '../src/state/profiles';
import { StoreProvider, useStore } from '../src/state/Store';
import { parseSave, type Save } from '../src/state/validation';

const db = vi.hoisted(() => ({ raw: null as string | null, preserved: [] as string[], writes: 0 }));
vi.mock('../src/state/storage', () => ({
  storage: {
    get: async () => db.raw,
    set: async (raw: string) => { db.raw = raw; db.writes++; },
    preserve: async (raw: string) => { db.preserved.push(raw); },
    readDrafts: async () => [],
    writeDraft: async () => { db.writes++; },
    discardSession: async () => { db.writes++; },
  },
}));
vi.mock('react-native', () => ({ AppState: { addEventListener: () => ({ remove() {} }) } }));
vi.mock('../src/components/Audio', () => ({ AudioPreferences: createContext({}) }));

let store: ReturnType<typeof useStore>, root: ReturnType<typeof TestRenderer.create> | undefined;
function Probe() { const s = useStore(); useLayoutEffect(() => { store = s; }, [s]); return null; }
/** One launch: the Store reads the stored bytes, as the app does. */
async function mount(raw: string) {
  db.raw = raw;
  await act(async () => { root = TestRenderer.create(React.createElement(StoreProvider, null, React.createElement(Probe))); });
  expect(store.ready).toBe(true);
}
async function launch(raw: string) {
  await mount(raw);
  expect(store.recovery).toBeNull();
  return store.save;
}
async function quit() { await act(async () => { root?.unmount(); root = undefined; }); }
/** A refused save: the Store shows recovery, preserves exactly the original bytes and writes nothing. */
async function refused(raw: string) {
  Object.assign(db, { preserved: [], writes: 0 });
  await mount(raw);
  expect(store.recovery).toEqual(expect.any(String));
  expect(db.preserved).toEqual([raw]);
  expect(db.raw).toBe(raw);
  expect(db.writes).toBe(0);
  await quit();
}
beforeEach(() => { Object.assign(db, { raw: null, preserved: [], writes: 0 }); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); });
afterEach(async () => { await quit(); vi.unstubAllGlobals(); });

const owner = () => store.save.learning?.active ?? 'family';
async function play(action: ArcadeAction) {
  let ok = false;
  await act(async () => { ok = store.arcade(action, { epoch: store.epoch, learner: owner() }); });
  return ok;
}
async function favorite(id: string) { await act(async () => { store.toggleGameFavorite(id as never); }); }
const written = () => encodeSave(store.save);
/** An unknown game, and each game this build knows and has switched off: every one is kept the same way. */
const KEPT_GAMES: readonly string[] = [KEPT, ...arcadeOffIds];
const json = (v: unknown) => JSON.stringify(v);

describe('the ids and the off switch', () => {
  it('appends fruit-splash then tall-order, and switches neither off', () => {
    const today = ['reef-builder', 'shell-song', 'rail-parade', 'crab-crossing', 'palm-patrol', 'beach-ball', 'fruit-bat-flight', 'lagoon-run', 'canoe-cargo'];
    expect([...arcadeIds]).toEqual([...today, 'fruit-splash', 'tall-order']);
    expect([...arcadeOffIds]).toEqual([]);
    expect([...playableArcadeIds]).toEqual([...today, 'fruit-splash', 'tall-order']);
  });

  it('keeps a short lowercase name of letters, digits and single hyphens that no build here plays', () => {
    for (const id of [KEPT, 'a', 'x2', 'constructor', 'memory', 'a'.repeat(32), 'a1-b2-c3']) expect(keptArcadeId(id), id).toBe(true);
    for (const id of ['a'.repeat(33), 'Sea-Kite', 'sea_kite', 'sea--kite', '-sea', 'sea-', 'sea kite', '', 'reef-builder', 'fruit-splash', 'tall-order', 5, null, ['sea-kite']]) expect(keptArcadeId(id), json(id)).toBe(false);
    for (const id of playableArcadeIds) expect(playableArcade(id), id).toBe(true);
    for (const id of [KEPT, ...arcadeOffIds]) expect(playableArcade(id), id).toBe(false);
  });

  it('leaves room for five scores in 24 games and every level of 15 more games, beyond today', () => {
    // (11 ids + 15) × 5, the same with the switch on or off.
    expect(MAX_ARCADE_SCORES).toBe(130);
    expect(MAX_MILESTONES).toBe(milestoneCatalog.length + 15 * 56 + 64);
    // Eleven games on, Tall Order and Fruit Splash among them: their milestones run over every level id, as each game's do.
    expect(milestoneCatalog.filter(id => id.startsWith('arcade:'))).toHaveLength(11 * 56);
  });
});

describe('earlier saves', () => {
  const fixture = (path: string) => readFileSync(new URL(`./fixtures/${path}`, import.meta.url), 'utf8');
  /** Every learner's stars, bests, unlocks and dare marks, game by game. */
  function marks(save: RawSave | Save) {
    const people = save.arcade.people as Record<string, RawSave>;
    return Object.fromEntries(Object.entries(people).map(([id, p]) => [id, {
      games: Object.fromEntries(Object.entries(p.games as Record<string, RawSave>).map(([game, g]) => [game, { stars: g.stars, best: g.best, outfit: g.outfit, unlockedOutfits: g.unlockedOutfits, openWorlds: g.openWorlds }])),
      stickers: p.stickers, chest: p.chest, scores: save.arcade.scores,
    }]));
  }
  for (const path of ['beach-saves/test-4.0.0-21.json', 'beach-saves/family-3.0.0-28.json', 'crossing-saves/test-4.0.0-21.json', 'crossing-saves/family-3.0.0-28.json']) {
    it(`${path} loads with every game's stars, bests, unlocks and dare marks unchanged`, async () => {
      const raw = fixture(path), before = parseSave(raw);
      const save = await launch(raw);
      const want = marks(before), got = marks(save);
      for (const id of Object.keys(want)) {
        expect(got[id].games, id).toEqual(want[id].games);
        expect(got[id].stickers, id).toEqual(want[id].stickers);
        expect(got[id].chest, id).toEqual(want[id].chest);
        expect(got[id].scores, id).toEqual(want[id].scores);
        // 4.0's marks (envelope 3) stay exactly; a 3.0 save has none to keep.
        if (JSON.parse(raw).version === 3) expect(slotsOf(save, id), id).toEqual(slotsOf(before, id));
      }
    });
  }
  function slotsOf(save: Save, id: string) { return arcadeDares.map(d => d.slot).filter(slot => dareMarked(save, id, slot)); }
});

for (const KEPT of KEPT_GAMES) describe(`the six places, with ${KEPT}`, () => {
  const raw = json(keptPlaces(KEPT));

  it('one save names the kept game in all six places, on two profiles and the unassigned one, and loads', async () => {
    const save = await launch(raw), entries = keptEntries(raw, KEPT);
    // Every place really holds it: two learners' progress and chests, six score rows, three recents and favourites, milestones.
    expect(Object.values(entries.progress).filter(Boolean)).toHaveLength(2);
    expect(Object.values(entries.chests).filter(Boolean)).toHaveLength(2);
    expect(entries.scores).toHaveLength(6);
    expect(entries.recents).toMatchObject({ nova: KEPT, pip: KEPT, unassigned: KEPT });
    expect(entries.favorites).toMatchObject({ nova: [KEPT], pip: [KEPT] });
    expect(entries.unassigned).toEqual({ favoriteGames: [KEPT], recentArcade: KEPT });
    expect(entries.milestones).toMatchObject({ nova: [`arcade:${KEPT}:w1-1`, `arcade:${KEPT}:w1-2`], pip: [`arcade:${KEPT}:w1-1`] });
    // Loaded, it is kept exactly.
    expect(keptEntries(written(), KEPT)).toEqual(entries);
    // The arcade's recent mark is nova's kept game, and it shows nowhere: no Continue.
    expect(save.arcade!.recent).toBe(KEPT);
    expect(homeContinue(save)).toBeNull();
    expect(badgesFor(personFor(save).milestones)).toEqual(badgesFor(personFor(parseSave(crossingTestBuild())).milestones));
  });

  it('keeps every kept entry through a Free Play finish, a starred finish, a visit, a favourite and an unfavourite in known games', async () => {
    await launch(raw);
    const kept = keptEntries(raw, KEPT), chest = store.save.arcade!.people.nova.chest;
    const unchanged = (step: string) => expect(keptEntries(written(), KEPT), step).toEqual(kept);

    // Free Play: the six kept rows stay, unchanged and in saved order, behind the known games' rows.
    expect(await play({ type: 'finish', game: 'crab-crossing', level: 'endless', stars: 0, score: 2400, round: 'kept-free', name: 'Nova' })).toBe(true);
    unchanged('Free Play finish');
    const scores = store.save.arcade!.scores;
    expect(scores.filter(s => s.game === 'crab-crossing')).toEqual([{ game: 'crab-crossing', name: 'Nova', score: 2400 }, { game: 'crab-crossing', name: 'Tala', score: 300 }]);
    expect(scores.filter(s => (s.game as string) === KEPT).map(s => s.name)).toEqual(['Ana', 'Bo', 'Cy', 'Dee', 'Eli', 'Fay']);

    // A starred finish makes no new chest offer while the kept chest waits.
    expect(await play({ type: 'finish', game: 'crab-crossing', level: 'w4-1', stars: 2, score: 90, round: 'kept-stars', name: 'Nova' })).toBe(true);
    unchanged('starred finish');
    expect(store.save.arcade!.people.nova.chest).toEqual(chest);
    expect(arcadeLearner(store.save.arcade, 'nova').games['crab-crossing']!.stars['w4-1']).toBe(2);

    // Favouriting and unfavouriting a known game keeps the kept favourite.
    await favorite('memory');
    expect(store.save.favoriteGames).toEqual([KEPT, 'memory']);
    unchanged('favourite');
    await favorite('memory');
    expect(store.save.favoriteGames).toEqual([KEPT]);
    unchanged('unfavourite');

    // A visit to another game replaces the recent mark as usual, and only that.
    expect(await play({ type: 'visit', game: 'reef-builder' })).toBe(true);
    expect(store.save.arcade!.recent).toBe('reef-builder');
    expect(keptEntries(written(), KEPT)).toEqual({ ...kept, recents: { ...kept.recents, nova: 'reef-builder' } });
    await quit();

    // It reaches storage that way, and loads again.
    expect(keptEntries(db.raw!, KEPT)).toEqual({ ...kept, recents: { ...kept.recents, nova: 'reef-builder' } });
    await launch(db.raw!);
  });

  it('a visit to the kept game itself changes nothing, the other islands\' recent marks included', async () => {
    const save = await launch(raw), marked = { ...save, recent: 'memory', recentBoard: 'reef-sweep', recentLearn: 'number-hop', recentActivity: 'go-fish' } as unknown as Save;
    expect(applyArcadeAction(marked, { type: 'visit', game: KEPT as never }, { epoch: store.epoch, learner: 'nova' }, store.epoch)).toBe(marked);
    expect(await play({ type: 'visit', game: KEPT as never })).toBe(false);
    expect(store.save).toBe(save);
    // Every other action naming it is refused too.
    for (const action of [{ type: 'finish', game: KEPT, level: 'w1-3', stars: 3, score: 1, round: 'kite-1', name: 'Nova' }, { type: 'outfit', game: KEPT, outfit: 'island' }, { type: 'coached', game: KEPT }])
      expect(arcadeTransition(save.arcade, 'nova', action as ArcadeAction)).toBe(save.arcade);
  });

  it('a kept game\'s waiting chest can be neither skipped nor claimed', async () => {
    const save = await launch(raw), chest = save.arcade!.people.nova.chest!;
    expect(chest.game).toBe(KEPT);
    const claim = { type: 'claim-chest', round: chest.round, result: { skill: 'num.add-10', helped: false }, config: defaultPracticeSettings } as const;
    for (const action of [{ type: 'skip-chest', round: chest.round } as const, claim]) {
      expect(arcadeTransition(save.arcade, 'nova', action), action.type).toBe(save.arcade);
      expect(await play(action), action.type).toBe(false);
    }
    expect(store.save).toBe(save);
    expect(keptEntries(written(), KEPT)).toEqual(keptEntries(raw, KEPT));
    // A known game's chest still can be.
    const known = keptPlaces(KEPT);
    known.arcade.people.nova.chest.game = 'crab-crossing';
    const s = parseSave(json(known));
    expect(arcadeTransition(s.arcade, 'nova', { type: 'skip-chest', round: chest.round }).people.nova.chest).toBeNull();
  });

  it('Continue shows nothing for a kept recent mark, even one that names another kind of game', () => {
    const save = parseSave(json(keptPlaces(KEPT)));
    const at = (recent: string, over: Partial<Save> = {}) => homeContinue({ ...save, recent: null, recentBoard: null, recentLearn: null, recentActivity: null, ...over, arcade: { ...save.arcade!, recent: recent as never } });
    const memory = createGame('memory', defaultOptions), goFish = { game: 'go-fish', result: null } as never;
    expect(at(KEPT)).toBeNull();
    expect(at('memory', { sessions: { memory } })).toBeNull();
    expect(at('go-fish', { activities: { 'go-fish': goFish } })).toBeNull();
    expect(at('constructor', { activities: {} })).toBeNull();
    // A playable recent mark still continues, and another island's marker still wins.
    expect(at('reef-builder')).toBe('reef-builder');
    expect(at(KEPT, { recent: 'memory', sessions: { memory } })).toBe('memory');
    // The activities are read only for an activity id: an unfinished round reached through the prototype isn't one.
    const inherited = Object.create({ constructor: goFish });
    expect(ongoing({ ...save, activities: inherited }, 'constructor' as never)).toBe(false);
    expect(at('constructor', { activities: inherited })).toBeNull();
    expect(ongoing({ ...save, activities: { 'go-fish': goFish } }, 'go-fish')).toBe(true);
  });

  it('a learning credit for the kept game leaves the save unchanged', async () => {
    const s = keptPlaces(KEPT);
    s.arcade.people.nova.games[KEPT] = progress({ 'w1-1': 3, 'w1-2': 2, 'learn-1': 1 }, { best: 120 });
    s.arcade.people.nova.rounds = [...s.arcade.people.nova.rounds.slice(0, 39), 'kite-learn'];
    const save = parseSave(json(s));
    const credit = { game: KEPT as never, level: 'learn-1' as const, round: 'kite-learn', skill: 'num.add-10', helped: false, config: defaultPracticeSettings };
    const finish = { epoch: 1, owner: 'nova', game: KEPT as never, level: 'learn-1' as const, round: 'kite-learn', cleared: true };
    expect(applyArcadeLearning(save, credit, finish, 1, 1)).toBe(save);
    // The same credit for a known game in the same state is recorded: only the id refuses it.
    s.arcade.people.nova.games['reef-builder'] = progress({ 'learn-1': 1 });
    const known = parseSave(json(s));
    expect(applyArcadeLearning(known, { ...credit, game: 'reef-builder' }, { ...finish, game: 'reef-builder' }, 1, 1)).not.toBe(known);
  });

  it('migrating an older learner never rewrites the kept game, and the migrated save still loads', async () => {
    const s = keptPlaces(KEPT);
    delete s.arcade.people.pip.helperDefaultV2;
    // A known game with old-style opened worlds is rewritten; the kept game is already current and stays.
    s.arcade.people.pip.games['reef-builder'] = progress(fiftyOneStars(), { openWorlds: ['w1', 'w2', 'w3', 'learn'] });
    const kite = clone(s.arcade.people.pip.games[KEPT]);
    const migrated = migrateArcade(s.arcade);
    expect(migrated.people.pip.games[KEPT as never]).toBe(s.arcade.people.pip.games[KEPT]);
    expect(migrated.people.pip.games[KEPT as never]).toEqual(kite);
    expect(migrated.people.pip.games['reef-builder']!.openWorlds).toEqual(['w1', 'w2', 'w3', 'w4', 'learn']);
    expect(validArcade(migrated)).toBe(true);
    const raw = json(s), save = await launch(raw);
    expect(arcadeLearner(save.arcade, 'pip').games[KEPT as never]).toEqual(kite);
    expect(keptEntries(written(), KEPT).progress).toEqual(keptEntries(raw, KEPT).progress);
  });

  it('a well-formed unknown recent mark loads and stays, in the arcade and in each profile', async () => {
    const s = keptPlaces(KEPT);
    // An envelope-1 save keeps the arcade's own recent mark.
    const old = { version: 1, settings: { sound: true, help: true }, sessions: {}, recent: null, arcade: { ...s.arcade, people: { family: s.arcade.people.family }, recent: 'unknown' } };
    expect(parseSave(json(old)).arcade!.recent).toBe('unknown');
    s.profiles.people.family.recentArcade = 'unknown';
    const save = await launch(json(s));
    expect(JSON.parse(written()).profiles.people.family.recentArcade).toBe('unknown');
    expect(homeContinue(save)).toBeNull();
  });
});

describe('favourites', () => {
  it('a kept favourite is any well-formed id that no kind of game knows', () => {
    const s = keptPlaces();
    for (const id of ['sea-kite', 'word-garden', 'some-later-puzzle', 'constructor']) {
      s.profiles.people.nova.favoriteGames = ['memory', id];
      expect(parseSave(json(s)).favoriteGames, id).toEqual(['memory', id]);
    }
  });

  it('favouriting a known game keeps it; the kept id itself cannot be toggled', () => {
    const save = parseSave(json(keptPlaces()));
    expect(toggleShelfFavorite(save, 'reef-builder').favoriteGames).toEqual([KEPT, 'reef-builder']);
    expect(toggleShelfFavorite(toggleShelfFavorite(save, 'reef-builder'), 'reef-builder').favoriteGames).toEqual([KEPT]);
    expect(toggleShelfFavorite(save, KEPT as never)).toBe(save);
  });
});

describe('refusals keep the original bytes', () => {
  const variant = (change: (s: RawSave) => void, id: string = KEPT) => { const s = keptPlaces(id); change(s); return json(s); };
  /** A kept entry with a bad shape, one per place, for the kept game `id`. */
  const BAD: Record<string, (s: RawSave, id: string) => void> = {
    'progress: a negative best': (s, id) => { s.arcade.people.nova.games[id].best = -1; },
    'progress: a field no game has': (s, id) => { s.arcade.people.nova.games[id].kite = 1; },
    'opened worlds that the stars do not give': (s, id) => { s.arcade.people.pip.games[id].openWorlds = ['w1']; },
    'scores: a negative score': s => { s.arcade.scores[0].score = -5; },
    'scores: a name with spaces around it': s => { s.arcade.scores[0].name = ' Ana '; },
    'scores: the same name twice in one game': (s, id) => { s.arcade.scores.push({ game: id, name: 'Bo', score: 1 }); },
    'the arcade recent mark: not a name': s => { s.arcade.recent = 42; },
    'a profile recent game: not a name': s => { s.profiles.people.pip.recentArcade = ['sea-kite']; },
    'the unassigned recent game: not a name': s => { s.profiles.unassigned.preferences.recentArcade = 7; },
    'favourites: the kept id twice': (s, id) => { s.profiles.people.pip.favoriteGames = ['memory', id, id]; },
    'the unassigned favourites: not a list': (s, id) => { s.profiles.unassigned.preferences.favoriteGames = id; },
    'milestones: a level no game has': (s, id) => { s.personalization.people.nova.milestones.push(`arcade:${id}:w9-1`); },
    'milestones: an extra part': (s, id) => { s.personalization.people.nova.milestones.push(`arcade:${id}:w1-3:x`); },
    'chest: a level without stars': s => { s.arcade.people.nova.chest.level = 'w1-3'; },
    'chest: a game with no progress': s => { s.arcade.people.pip.chest.game = 'kite-two'; },
    'chest: a round not in the rounds': s => { s.arcade.people.pip.chest.round = 'never-played'; },
  };
  for (const id of KEPT_GAMES) for (const [name, change] of Object.entries(BAD)) it(`${name} (${id})`, async () => { await refused(variant(s => change(s, id), id)); });

  it('a kept id that is not well formed: over 32 characters, or with capitals, in each place', async () => {
    for (const id of ['k'.repeat(33), 'Sea-Kite']) {
      await refused(variant(s => { s.arcade.people.nova.games[id] = progress({}); }));
      await refused(variant(s => { s.arcade.scores.push({ game: id, name: 'Ana', score: 4 }); }));
      await refused(variant(s => { s.profiles.people.pip.recentArcade = id; }));
      await refused(variant(s => { s.profiles.people.pip.favoriteGames = ['memory', id]; }));
      await refused(variant(s => { s.personalization.people.pip.milestones.push(`arcade:${id}:w1-1`); }));
    }
    // Just at 32 characters it loads.
    await launch(variant(s => { s.arcade.people.nova.games['k'.repeat(32)] = progress({}); }));
  });

  it('a kept game with old-style opened worlds, on a learner from before the newer Helper default', async () => {
    const legacy = (game: string) => variant(s => {
      delete s.arcade.people.pip.helperDefaultV2;
      // No chest, which checks its game's progress again: the progress rule alone decides.
      s.arcade.people.pip.chest = null;
      s.arcade.people.pip.games[game] = progress(fiftyOneStars(), { openWorlds: ['w1', 'w2', 'w3', 'learn'] });
    });
    // A known game may still have them there (that build wrote them); a kept game never was.
    expect(parseSave(legacy('reef-builder')).arcade!.people.pip.games['reef-builder']!.openWorlds).toEqual(['w1', 'w2', 'w3', 'w4', 'learn']);
    expect(validArcade(JSON.parse(legacy('reef-builder')).arcade)).toBe(true);
    for (const id of KEPT_GAMES) {
      expect(validArcade(JSON.parse(legacy(id)).arcade), id).toBe(false);
      await refused(legacy(id));
    }
  });

  const many = (n: number, prefix = 'kite') => Array.from({ length: n }, (_, i) => `${prefix}-${i + 1}`);
  it('16 kept games for one learner, counted across all of that learner\'s places', async () => {
    // sea-kite plus 9 in progress and 6 more in favourites and milestones: 16 for nova.
    const spread = (extra: number) => variant(s => {
      const [games, rest] = [many(9), many(5 + extra, 'later')];
      for (const id of games) s.arcade.people.nova.games[id] = progress({});
      s.profiles.people.nova.favoriteGames = [KEPT, ...rest.slice(0, 3)];
      s.personalization.people.nova.milestones.push(...rest.slice(3).map(id => `arcade:${id}:w1-1`));
    });
    await launch(spread(0));
    await quit();
    await refused(spread(1));
    // The same id in several places counts once.
    await launch(variant(s => { for (const id of many(14)) { s.arcade.people.nova.games[id] = progress({}); s.personalization.people.nova.milestones.push(`arcade:${id}:w1-1`); } s.profiles.people.nova.favoriteGames = [KEPT, ...many(14)]; }));
  });

  it('16 in the family-wide scores, or in the unassigned profile, is refused too', async () => {
    await refused(variant(s => { s.arcade.scores = [...s.arcade.scores, ...many(15).map(game => ({ game, name: 'Ana', score: 1 }))]; }));
    await refused(variant(s => { s.profiles.unassigned.preferences.favoriteGames = [KEPT, ...many(15)]; }));
    // 15 in each group loads.
    await launch(variant(s => { s.arcade.scores = [...s.arcade.scores, ...many(14).map(game => ({ game, name: 'Ana', score: 1 }))]; s.profiles.unassigned.preferences.favoriteGames = [KEPT, ...many(14)]; }));
  });

  it('moving back from a later build with both new games on: both are known here, so 16 unknown games is refused, 15 loads', async () => {
    const later = (unknown: number) => variant(s => {
      for (const id of ['fruit-splash', 'tall-order', ...many(unknown - 1)]) s.arcade.people.nova.games[id] = progress({ 'w1-1': 3 });
    });
    // Tall Order and Fruit Splash are on in this build, so they are known. sea-kite and 15 more unknown games: 16 this build
    // doesn't know.
    await refused(later(16));
    await launch(later(15));
  });

  it('a profile merge that would take a learner past the limit returns the save unchanged, so nothing is dropped', async () => {
    const merge = (n: number) => variant(s => {
      for (const id of many(n)) s.arcade.people.nova.games[id] = progress({});
      s.profiles.unassigned.preferences.favoriteGames = [KEPT, ...many(14, 'old')];
    });
    // nova holds sea-kite and 1 more; the earlier favourites name sea-kite and 14 more: 16 merged.
    const over = parseSave(merge(1));
    expect(assignEarlier(over, 'preferences', 'nova')).toBe(over);
    await launch(merge(1));
    let ok = true;
    await act(async () => { ok = await store.assignEarlier('preferences', 'nova', store.epoch); });
    expect(ok).toBe(false);
    expect(keptEntries(written()).unassigned).toEqual({ favoriteGames: [KEPT, ...many(14, 'old')], recentArcade: KEPT });
    await quit();
    // At 15 it merges, and every kept favourite arrives.
    const under = parseSave(merge(0)), merged = assignEarlier(under, 'preferences', 'nova');
    expect(merged.favoriteGames).toEqual([KEPT, ...many(14, 'old')]);
    expect(merged.profiles!.unassigned.preferences).toBeUndefined();
    expect(() => parseSave(encodeSave(merged))).not.toThrow();
  });
});

describe('badges', () => {
  const arcadeBadges = (save: Save) => badgesFor(shownMilestones(personFor(save).milestones, arcadeLearner(save.arcade, save.learning?.active ?? 'family').games)).filter(id => id.startsWith('arcade-'));

  it('a kept game\'s milestones count toward no badge', () => {
    for (const id of KEPT_GAMES) {
      expect(validMilestone(`arcade:${id}:w6-1`), id).toBe(true);
      expect(badgesFor(Array.from({ length: 8 }, (_, i) => `arcade:${id}:w1-${i + 1}`)), id).toEqual([]);
      expect(badgesFor([`arcade:${id}:learn-1`, `arcade:${id}:w6-1`]), id).toEqual([]);
    }
    expect(badgesFor(['arcade:reef-builder:w6-1'])).toEqual(['arcade-1', 'arcade-4']);
  });

  it('a kept game with World 3 open writes no World 3 marker; a known one does', () => {
    const plain = parseSave(json(saturated(false)));
    expect(personFor(plain).milestones).not.toContain('world:open-3');
    expect(personFor(rewardTransitions(plain, plain)).milestones).not.toContain('world:open-3');
    const s = saturated(false);
    s.arcade.people.family.games['shell-song'] = progress({ ...shellSong29().stars, 'w2-4': 1 });
    const known = parseSave(json(s));
    expect(personFor(rewardTransitions(known, known)).milestones).toContain('world:open-3');
  });

  it('the World 3 badge hides when only a kept game explains its marker, and shows otherwise; the save is the same', async () => {
    const games = (kite: string[], reef: string[]) => ({ [KEPT]: { openWorlds: kite }, 'reef-builder': { openWorlds: reef } });
    const marked = ['arcade:reef-builder:w1-1', 'world:open-3'];
    expect(badgesFor(shownMilestones(marked, games(['w1', 'w2', 'w3'], ['w1'])))).toEqual(['arcade-1']);
    expect(badgesFor(shownMilestones(marked, games(['w1', 'w2', 'w3'], ['w1', 'w2', 'w3'])))).toEqual(['arcade-1', 'arcade-3']);
    // Older saves: the marker stands with no game at World 3.
    expect(badgesFor(shownMilestones(marked, games(['w1'], ['w1'])))).toEqual(['arcade-1', 'arcade-3']);
    expect(badgesFor(shownMilestones(marked, {}))).toEqual(['arcade-1', 'arcade-3']);
    expect(shownMilestones(marked)).toBe(marked);
    // In the app: hidden for this learner, and nothing is written for it.
    const raw = json(saturated());
    const save = await launch(raw);
    expect(arcadeBadges(save)).toEqual(['arcade-1', 'arcade-2', 'arcade-4']);
    expect(JSON.parse(written()).personalization.people.family).toEqual(JSON.parse(raw).personalization.people.family);
  });

  it('clearing World 1 in a known game still records its milestones, shows World 3 and raises its celebration card; until then no hidden reward is granted', async () => {
    const raw = json(saturated()), held = grantsFor(['arcade-3']);
    expect(held.length).toBeGreaterThan(0);
    await launch(raw);
    // Added rewards at launch grant nothing tied to the hidden badge.
    expect(personFor(store.save).earned.filter(id => held.includes(id))).toEqual([]);
    for (let n = 1; n <= 8; n++) {
      expect(await play({ type: 'finish', game: 'reef-builder', level: `w1-${n}`, stars: 1, score: 10, round: `clear-${n}`, name: 'Family' })).toBe(true);
      if (n < 8) expect(arcadeBadges(store.save), `after W1-${n}`).toEqual(['arcade-1', 'arcade-2', 'arcade-4']);
    }
    const me = personFor(store.save);
    expect(me.milestones.filter(id => id.startsWith('arcade:reef-builder:'))).toEqual(Array.from({ length: 8 }, (_, i) => `arcade:reef-builder:w1-${i + 1}`));
    expect(arcadeBadges(store.save)).toEqual(['arcade-1', 'arcade-2', 'arcade-3', 'arcade-4']);
    expect(store.badgeResult).toMatchObject({ owner: 'family', badges: ['arcade-3'] });
    expect(held.every(id => me.earned.includes(id) && me.unseen.includes(id))).toBe(true);
  });

  it('a learner whose World 3 grant was held back gets it on the move that opens a known game\'s World 3, without a restart', async () => {
    const held = grantsFor(['arcade-3']);
    await launch(json(saturated()));
    expect(personFor(store.save).earned.filter(id => held.includes(id))).toEqual([]);
    expect(await play({ type: 'finish', game: 'shell-song', level: 'w2-4', stars: 1, score: 10, round: 'open-three', name: 'Family' })).toBe(true);
    expect(arcadeLearner(store.save.arcade, 'family').games['shell-song']!.openWorlds).toContain('w3');
    const me = personFor(store.save);
    expect(held.every(id => me.earned.includes(id) && me.unseen.includes(id))).toBe(true);
    expect(arcadeBadges(store.save)).toContain('arcade-3');
    expect(store.badgeResult).toMatchObject({ owner: 'family', badges: ['arcade-3'] });
  });
});

/**
 * The previous family build: its own save rules from git history. The build lead names the build current when this
 * merges (today build 31, d1ed535c).
 */
const PREVIOUS = 'd1ed535c7b31035cc6c56e4847f641b974729ae0';
// This tree's own `.git`: an exported tree, or one unpacked under another repository, skips (as islander-make-later does).
const inGit = existsSync('.git') && !exportedTree;
type Modules = {
  parseSave: (raw: string) => Save; encodeSave: (save: Save) => string; syncProfile: (save: Save) => Save;
  applyArcadeAction: typeof applyArcadeAction; rewardTransitions: typeof rewardTransitions;
};

describe.skipIf(!inGit)('backward safety: a save written after play in known games reads under the previous build\'s own rules', () => {
  let before: Modules, folder: string | undefined;
  const here: Modules = { parseSave, encodeSave, syncProfile: (s) => s, applyArcadeAction, rewardTransitions };
  beforeAll(async () => {
    if (spawnSync('git', ['cat-file', '-e', `${PREVIOUS}^{commit}`], { stdio: 'ignore' }).status !== 0) throw new Error(`${PREVIOUS} is not in this clone: fetch the full history (git fetch --unshallow)`);
    folder = mkdtempSync(join(tmpdir(), 'island-previous-build-'));
    const source = execFileSync('git', ['archive', PREVIOUS, 'src', 'content', 'modules', 'app.json', 'package.json', 'tsconfig.json', 'scripts/learn', 'scripts/lab-audio.json', 'scripts/published-refs.mjs'], { maxBuffer: 1 << 28 });
    execFileSync('tar', ['-x', '-C', folder], { input: source });
    for (const file of execFileSync('git', ['ls-tree', '-r', '--name-only', PREVIOUS, 'assets'], { encoding: 'utf8', maxBuffer: 1 << 26 }).trim().split('\n')) {
      mkdirSync(dirname(join(folder, file)), { recursive: true });
      writeFileSync(join(folder, file), '');
    }
    symlinkSync(resolve('node_modules'), join(folder, 'node_modules'));
    const load = (path: string) => import(/* @vite-ignore */ join(folder!, path));
    const [validation, profiles, saveAction, transitions] = await Promise.all(['src/state/validation.ts', 'src/state/profiles.ts', 'src/arcade/saveAction.ts', 'src/badges/transitions.ts'].map(load));
    before = { parseSave: validation.parseSave, encodeSave: profiles.encodeSave, syncProfile: profiles.syncProfile, applyArcadeAction: saveAction.applyArcadeAction, rewardTransitions: transitions.rewardTransitions };
    const own = await import('../src/state/profiles');
    here.syncProfile = own.syncProfile;
  }, 600_000);
  afterAll(() => { if (folder) rmSync(folder, { recursive: true, force: true }); });

  /** Stars, a badge, a chest offer and a skip, a Free Play score, an outfit, a favourite and a visit, all known games. */
  const moves = (save: Save): ({ arcade: ArcadeAction } | { favorite: string })[] => {
    const nova = arcadeLearner(save.arcade, 'nova'), crab = nova.games['crab-crossing']!;
    return [
      { arcade: { type: 'skip-chest', round: nova.chest!.round } },
      { arcade: { type: 'finish', game: 'reef-builder', level: 'w6-1', stars: 2, score: 80, round: 'back-stars', name: 'Nova' } },
      { arcade: { type: 'skip-chest', round: 'back-stars' } },
      { arcade: { type: 'finish', game: 'reef-builder', level: 'endless', stars: 0, score: 640, round: 'back-free', name: 'Nova' } },
      { arcade: { type: 'outfit', game: 'crab-crossing', outfit: crab.unlockedOutfits.find(o => o !== crab.outfit)! } },
      { favorite: 'reef-builder' },
      { arcade: { type: 'visit', game: 'reef-builder' } },
    ];
  };

  it('plays in the app, and the written save reads there with every mark equal, the same version and keys', async () => {
    const start = await launch(crossingTestBuild()), list = moves(start), badgesBefore = badgesFor(personFor(start).milestones);
    for (const move of list) {
      if ('favorite' in move) await favorite(move.favorite);
      else expect(await play(move.arcade), json(move)).toBe(true);
    }
    expect(badgesFor(personFor(store.save).milestones).filter(id => !badgesBefore.includes(id))).toEqual(['arcade-4']);
    await quit();
    const raw = db.raw!, whole = JSON.parse(raw);
    expect(whole.arcade.people.nova.chest).toBeNull();
    expect(whole.arcade.scores).toContainEqual({ game: 'reef-builder', name: 'Nova', score: 640 });
    expect(whole.profiles.people.nova).toMatchObject({ favoriteGames: ['reef-builder'], recentArcade: 'reef-builder' });

    // The previous build reads it with every mark equal, and saves it back byte for byte.
    const old = before.parseSave(raw);
    expect(json(old)).toBe(json(parseSave(raw)));
    expect(before.encodeSave(old)).toBe(raw);
    // Same envelope: version and every key 4.0.0 (21) wrote.
    expect(whole.version).toBe(3);
    expect(Object.keys(whole).sort()).toEqual(Object.keys(JSON.parse(crossingTestBuild())).sort());

    // And moving back to 4.0.0 (21)'s rules: every Arcade field and dare mark checks there exactly.
    expect(previous.validArcade(whole.arcade)).toBe(true);
    expect(previous.migrateArcade(whole.arcade)).toBe(whole.arcade);
    const catalog = previous.arcadeDareCatalog();
    for (const id of Object.keys(whole.profiles.people)) expect(previous.validChallengeProgress(whole.profiles.people[id].challenge, id, catalog), id).toBe(true);
  });

  it('writes exactly what the previous build writes for the same moves', () => {
    const run = (m: Modules) => {
      let save = m.parseSave(crossingTestBuild());
      for (const move of moves(save)) {
        const was = save;
        let next = 'favorite' in move
          ? { ...save, favoriteGames: [...(save.favoriteGames ?? []), move.favorite as never] }
          : m.applyArcadeAction(save, move.arcade, { epoch: 1, learner: 'nova' }, 1);
        expect(next, json(move)).not.toBe(was);
        next = m.syncProfile(m.rewardTransitions(was, next));
        save = next;
      }
      return m.encodeSave(save);
    };
    const mine = run(here), theirs = run(before);
    expect(mine).toBe(theirs);
    expect(before.encodeSave(before.parseSave(mine))).toBe(mine);
  });
});
