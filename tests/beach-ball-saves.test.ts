/**
 * BB1.18 (issue #286): a child keeps every Beach Ball star, best, paddle design, chosen design, sticker,
 * remembered name and dare mark (spec-beach-ball: "Goals, score, saves, dares, paddles and Bibi" and
 * Testing Decisions, "Saves from today's version").
 *
 * The saves were played by earlier versions' own 2D Beach Ball engine and saved by their own reducer and
 * encoder (tests/fixtures/beach-saves/README.md). They open through the app's real Store in each of the
 * off switch's three states: empty; the checkpoint (World 1 and Free Play); and every mode on, as it
 * ships for the gate build (BB1.24). Each state loads a fresh copy of the app's modules, the switch set before anything reads it. A save
 * this build writes after new matches in the 3D engine, with every mode on, is then read by the previous
 * version's own Arcade and Challenge rules (tests/fixtures/crossing-saves/previous-rules.mjs, from
 * 4.0.0 (21)). The designs are checked by their saved ids, which the closet's words never change.
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as previous from './fixtures/crossing-saves/previous-rules.mjs';
import type { ArcadeResult, LevelId } from '../src/arcade/types';
import type { Save } from '../src/state/validation';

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
// The same React the Store loads, after each reset.
vi.mock('../src/components/Audio', async () => ({ AudioPreferences: (await import('react')).createContext({}) }));

const fixture = (name: string) => readFileSync(new URL(`./fixtures/beach-saves/${name}`, import.meta.url), 'utf8');
const testBuild = fixture('test-4.0.0-21.json'), familyBuild = fixture('family-3.0.0-28.json');
const SIX = 4040, EIGHT = 4041, DESIGNS = ['island', 'sunhat', 'explorer', 'starlight'];

/** The off switch's three states (spec: Testing Decisions item 15). */
const STATES = {
  empty: [],
  checkpoint: ['w1', 'endless'],
  'every mode': ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless'],
} as const;
type State = keyof typeof STATES;

/** The app's modules, loaded fresh with exactly these Beach Ball modes switched on. */
async function loadIn(state: State) {
  vi.resetModules();
  const choose = await import('../src/arcade/games/beach-ball/play/choose');
  const served = choose.BEACH_3D as Set<string>;
  // The app ships with every mode on for the gate build (BB1.24), so this is checked on every fresh load before the set is touched.
  expect([...served], 'the modes the app ships with').toEqual([...STATES['every mode']]);
  served.clear();
  for (const mode of STATES[state]) served.add(mode);
  const React = await import('react');
  const renderer = await import('react-test-renderer');
  return {
    choose,
    React,
    renderer,
    store: await import('../src/state/Store'),
    progress: await import('../src/arcade/progress'),
    saveAction: await import('../src/arcade/saveAction'),
    types: await import('../src/arcade/types'),
    learners: await import('../src/learn/learners'),
    match: await import('../src/games/match'),
    profiles: await import('../src/state/profiles'),
    validation: await import('../src/state/validation'),
    engine: await import('../src/arcade/games/beach-ball/play/engine'),
    bot: await import('./helpers/beach-dares'),
  };
}
type App = Awaited<ReturnType<typeof loadIn>>;

let root: { unmount(): void } | undefined, unmount: (() => Promise<void>) | undefined;
/** Opens a stored save through the app's own Store, as a launch does. */
async function open(app: App, raw: string): Promise<Save> {
  db.raw = raw;
  let seen: ReturnType<typeof app.store.useStore> | undefined;
  function Probe() {
    const s = app.store.useStore();
    app.React.useLayoutEffect(() => { seen = s; }, [s]);
    return null;
  }
  const { act, create } = app.renderer.default;
  await act(async () => { root = create(app.React.createElement(app.store.StoreProvider, null, app.React.createElement(Probe))); });
  unmount = async () => { await act(async () => { root?.unmount(); root = undefined; }); };
  expect(seen!.ready).toBe(true);
  expect(seen!.recovery).toBeNull();
  return seen!.save;
}
async function close() { await unmount?.(); unmount = undefined; }
beforeEach(() => { Object.assign(db, { raw: null, preserved: [], writes: 0 }); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); });
afterEach(async () => { await close(); vi.unstubAllGlobals(); });

/** What a child sees of their Beach Ball progress. */
function seen(app: App, save: Save, id: string) {
  const person = app.progress.arcadeLearner(save.arcade, id), g = app.progress.gameProgress(person, 'beach-ball');
  return { stars: app.types.starCount(g.stars), levels: Object.keys(g.stars).length, best: g.best, design: g.outfit, designs: g.unlockedOutfits, stickers: person.stickers.length, seaStar: person.stickers.includes('sea-star'), chest: person.chest?.level ?? null, dares: [SIX, EIGHT].filter((slot) => app.saveAction.dareMarked(save, id, slot)) };
}
const beachScores = (save: Save) => save.arcade!.scores.filter((s) => s.game === 'beach-ball');
const sha = (text: string) => createHash('sha256').update(text).digest('hex');
/** The 3.0.0 save after 4.0's one envelope upgrade, less its new save revision id (made at random for each upgrade). */
const SETTLED_3_0_0 = '9ee58819083524a2255b1115476d800081a45f53a63197215392fdc6f4a20da4';
const lessRevision = (raw: string) => raw.replace(JSON.parse(raw).saveRevision, '');

/** What each earlier save holds, the same in every switch state. */
const FROM_TEST_BUILD = {
  comet: { stars: 78, levels: 26, best: 1790, design: 'starlight', designs: DESIGNS, stickers: 16, seaStar: true, chest: 'w3-1', dares: [SIX, EIGHT] },
  pebble: { stars: 36, levels: 12, best: 760, design: 'explorer', designs: DESIGNS.slice(0, 3), stickers: 1, seaStar: true, chest: null, dares: [SIX] },
  fern: { stars: 3, levels: 1, best: 740, design: 'island', designs: DESIGNS.slice(0, 1), stickers: 0, seaStar: false, chest: null, dares: [] },
  family: { stars: 12, levels: 4, best: 760, design: 'sunhat', designs: DESIGNS.slice(0, 2), stickers: 0, seaStar: false, chest: null, dares: [] },
};
const FROM_FAMILY_BUILD = {
  comet: { ...FROM_TEST_BUILD.comet, stars: 72, levels: 24, dares: [] },
  pebble: { ...FROM_TEST_BUILD.pebble, best: 840, dares: [] },
  fern: FROM_TEST_BUILD.fern,
  family: FROM_TEST_BUILD.family,
};
/** The names the family's setup remembers. Biscuit is Fern's made-up Player 2, and Marble a made-up name on the Free Play board. */
const TEST_BUILD_NAMES = ['Marble', 'Family', 'Fern', 'Biscuit', 'Pebble', 'Comet'], FAMILY_BUILD_NAMES = TEST_BUILD_NAMES.slice(1);
const LEARNERS = Object.keys(FROM_TEST_BUILD);

describe('saves from earlier versions', () => {
  it('keep the frozen files byte for byte, as the README lists them', () => {
    const readme = fixture('README.md');
    for (const [name, raw, want] of [
      ['test-4.0.0-21.json', testBuild, 'dfa66e15dc2c46fcef0e8982f2f1dcc3b4407c785ef506e4e7e94912443f6e8c'],
      ['family-3.0.0-28.json', familyBuild, 'ea355cc85c77d652cd5c5f98131b3899330d43f4ff73fb8f838128c6c78941a7'],
    ]) {
      expect(sha(raw), name).toBe(want);
      const row = readme.split('\n').find((line) => line.startsWith(`| \`${name}\``))!;
      expect(row).toContain(want);
      expect(row).toContain(Buffer.byteLength(raw).toLocaleString('en-US'));
    }
  });

  it('hold one, two, three and all four designs open in both saves, and each of the four chosen', () => {
    for (const raw of [testBuild, familyBuild]) {
      const people = JSON.parse(raw).arcade.people as Record<string, { games: Record<string, { unlockedOutfits: string[]; outfit: string }> }>;
      expect(LEARNERS.map((id) => people[id].games['beach-ball'].unlockedOutfits)).toEqual([DESIGNS, DESIGNS.slice(0, 3), DESIGNS.slice(0, 1), DESIGNS.slice(0, 2)]);
      expect(LEARNERS.map((id) => people[id].games['beach-ball'].outfit).sort()).toEqual([...DESIGNS].sort());
    }
  });

  it.each(Object.keys(STATES) as State[])('switch %s: the 4.0.0 (21) save opens with every star, best, design, sticker, name and dare mark, and nothing is written', async (state) => {
    const app = await loadIn(state);
    expect([...app.choose.BEACH_3D]).toEqual([...STATES[state]]);
    const save = await open(app, testBuild);
    for (const [id, want] of Object.entries(FROM_TEST_BUILD)) expect(seen(app, save, id), `${state} ${id}`).toEqual(want);
    expect(beachScores(save)).toEqual([{ game: 'beach-ball', name: 'Comet', score: 1790 }, { game: 'beach-ball', name: 'Marble', score: 350 }]);
    expect(save.players).toEqual(TEST_BUILD_NAMES);
    // Comet's two dares were earned alone (kept as 5), and Pebble's with Helper on (kept as 2).
    const kept = (id: string) => [SIX, EIGHT].map((slot) => app.bot.dareRecord(save, id, slot).kept);
    expect([kept('comet'), kept('pebble'), kept('fern')]).toEqual([[5, 5], [2, 0], [0, 0]]);
    // Loading wrote nothing and kept nothing aside; what the app holds would save back as the very same bytes.
    expect(db).toEqual({ raw: testBuild, preserved: [], writes: 0 });
    expect(app.profiles.encodeSave(save)).toBe(testBuild);
  });

  it.each(Object.keys(STATES) as State[])('switch %s: the 3.0.0 family save upgrades its envelope once with its Arcade progress untouched, then writes nothing', async (state) => {
    const app = await loadIn(state), old = JSON.parse(familyBuild), save = await open(app, familyBuild);
    for (const [id, want] of Object.entries(FROM_FAMILY_BUILD)) expect(seen(app, save, id), `${state} ${id}`).toEqual(want);
    expect(beachScores(save)).toEqual([{ game: 'beach-ball', name: 'Comet', score: 1790 }]);
    expect(save.players).toEqual(FAMILY_BUILD_NAMES);
    // 4.0's one envelope upgrade keeps the original first and changes nothing under Arcade.
    expect(db.preserved).toEqual([familyBuild]);
    expect(db.writes).toBe(1);
    expect(JSON.stringify(JSON.parse(db.raw!).arcade)).toBe(JSON.stringify(old.arcade));
    // The upgrade is the same bytes whatever the switch says, apart from the revision id it makes.
    expect(sha(lessRevision(db.raw!))).toBe(SETTLED_3_0_0);
    const settled = db.raw!;
    await close();
    Object.assign(db, { preserved: [], writes: 0 });
    expect(await open(app, settled)).toEqual(save);
    expect(db).toEqual({ raw: settled, preserved: [], writes: 0 });
  });
});

type Round = ArcadeResult & { helped: boolean };
/** A finished match, saved the way the Arcade screen saves it, with the players' names remembered as it starts. */
function finish(app: App, save: Save, id: string, level: LevelId | 'endless', r: Round, round: string, names: string[], dare?: number): Save {
  const as = { ...app.profiles.projectProfile(save, app.learners.selectLearner(save.learning!, id)), players: app.match.rememberNames(save.players, names) };
  const next = app.saveAction.applyArcadeAction(as, app.bot.finishAction(level, r, round, names.join(' & ').slice(0, 24), dare), { epoch: 1, learner: id }, 1);
  expect(next.arcade, `${round} was saved`).not.toBe(save.arcade);
  return next;
}
/** New matches in the 3D engine, played again for each save on that test's own freshly loaded modules. */
function newRounds(app: App) {
  const solo = (level: LevelId | 'endless', helper: boolean, manner: Parameters<typeof app.bot.playDare>[3]) => app.bot.handed(app.bot.playDare(level, app.bot.ONE_SEED, helper, manner).result!);
  return {
    again: solo('w1-1', false, { gentleUntil: 0 }),
    fresh: solo('w4-3', false, { gentleUntil: 0 }),
    run: solo('endless', false, { gentleUntil: 0, finishAt: 24 }),
    six: solo('w2-1', true, { gentleUntil: 6 }),
    eight: solo('w4-1', false, { gentleUntil: 8 }),
    eightHelped: solo('w4-1', true, { gentleUntil: 8 }),
    together: app.bot.handed(app.engine.beachPlayResult(app.bot.playTogether('w2-1', app.bot.ONE_SEED, false, 6))!),
  };
}
/**
 * New matches after an earlier save: Comet replays a level, clears a new one and sets a new Endless best;
 * Pebble earns "Rally of 8" with Helper on; Family earns both dares for the first time, one with Helper
 * on; and Fern plays W2-1 with a second player, so no dare is launched.
 */
function playOn(app: App, start: Save, r: ReturnType<typeof newRounds>) {
  let save = start;
  save = finish(app, save, 'comet', 'w1-1', r.again, 'new-1', ['Comet']);
  save = finish(app, save, 'comet', 'w4-3', r.fresh, 'new-2', ['Comet']);
  save = finish(app, save, 'comet', 'endless', r.run, 'new-3', ['Comet']);
  save = finish(app, save, 'pebble', 'w4-1', r.eightHelped, 'new-4', ['Pebble'], EIGHT);
  save = finish(app, save, 'family', 'w2-1', r.six, 'new-5', ['Family'], SIX);
  save = finish(app, save, 'family', 'w4-1', r.eight, 'new-6', ['Family'], EIGHT);
  save = finish(app, save, 'fern', 'w2-1', r.together, 'new-7', app.match.newMatch(['Fern', 'Driftwood the Great']).names);
  return app.profiles.projectProfile(save, app.learners.selectLearner(save.learning!, 'comet'));
}

describe("a save from this build after new 3D matches, with every mode on, read by the previous version's own rules", () => {
  it.each([['4.0.0 (21)', testBuild], ['3.0.0', familyBuild]])('after %s: only ever adds, adds no field, and loads there with every mark', async (_name, raw) => {
    const app = await loadIn('every mode');
    // The app plays on from what the Store opened, so the 3.0.0 save has had its one envelope upgrade.
    const opened = app.profiles.encodeSave(await open(app, raw)), before = app.validation.parseSave(opened), r = newRounds(app);
    expect(r.run).toMatchObject({ cleared: false, outcome: 'stopped', stars: 0 });
    expect(r.run.score).toBeGreaterThan(1790);
    for (const won of [r.again, r.fresh, r.six, r.eight, r.eightHelped, r.together]) expect(won.cleared).toBe(true);
    expect([r.six.helped, r.eight.helped, r.eightHelped.helped]).toEqual([true, false, true]);
    const encoded = app.profiles.encodeSave(playOn(app, before, r)), save = app.validation.parseSave(encoded), whole = JSON.parse(encoded);
    if (process.env.BEACH_NEW_SAVE && raw === testBuild) writeFileSync(process.env.BEACH_NEW_SAVE, encoded);

    // Only ever adds: Comet's W1-1 keeps its three stars, W4-3 adds its own, and Endless sets a new best.
    const was = Object.fromEntries(LEARNERS.map((id) => [id, seen(app, before, id)]));
    expect(seen(app, save, 'comet')).toEqual({ ...was.comet, stars: was.comet.stars + r.fresh.stars, levels: was.comet.levels + 1, best: r.run.score });
    expect(beachScores(save)).toEqual([{ game: 'beach-ball', name: 'Comet', score: r.run.score }, ...beachScores(before).filter((s) => s.name !== 'Comet')]);
    expect(seen(app, save, 'pebble')).toMatchObject({ stars: was.pebble.stars + r.eightHelped.stars, levels: was.pebble.levels + 1, design: 'explorer', designs: was.pebble.designs, seaStar: true, dares: [...was.pebble.dares, EIGHT] });
    expect(seen(app, save, 'family')).toMatchObject({ stars: was.family.stars + r.six.stars + r.eight.stars, levels: was.family.levels + 2, design: 'sunhat', dares: [SIX, EIGHT] });
    expect([SIX, EIGHT].map((slot) => app.bot.dareRecord(save, 'family', slot).kept)).toEqual([2, 5]);
    // The two-player match saved Fern's stars and no dare mark, though its rally was long enough.
    expect(r.together.facts!.rally).toBeGreaterThanOrEqual(6);
    expect(seen(app, save, 'fern')).toMatchObject({ stars: was.fern.stars + r.together.stars, dares: [] });
    // The remembered names still follow today's rules: the newest first, and at most 16 characters each.
    expect(save.players).toEqual(['Fern', 'Driftwood the Gr', 'Family', 'Pebble', 'Comet', ...before.players!.filter((n) => n === 'Marble' || n === 'Biscuit')]);
    expect([app.match.NAME_MAX, app.match.PLAYERS_MAX]).toEqual([16, 8]);

    // No field is added anywhere: the envelope is 4.0.0 (21)'s, and every Arcade record keeps its keys.
    expect(whole.version).toBe(3);
    expect(Object.keys(whole).sort()).toEqual(Object.keys(JSON.parse(testBuild)).sort());
    expect(whole.settings).toEqual(JSON.parse(raw).settings);
    expect(Object.keys(save.arcade!)).toEqual(Object.keys(before.arcade!));
    for (const id of LEARNERS) {
      expect(Object.keys(app.progress.arcadeLearner(save.arcade, id))).toEqual(Object.keys(app.progress.arcadeLearner(before.arcade, id)));
      expect(Object.keys(app.progress.gameProgress(app.progress.arcadeLearner(save.arcade, id), 'beach-ball'))).toEqual(Object.keys(app.progress.gameProgress(app.progress.arcadeLearner(before.arcade, id), 'beach-ball')));
      expect(Object.keys(save.profiles!.people[id].challenge!)).toEqual(Object.keys(before.profiles!.people[id].challenge!));
      expect(save.profiles!.people[id].challenge!.paused).toEqual([]);
    }
    // Nothing of a match in progress is saved: none of the engine's own fields is anywhere in the file.
    expect(LEARNERS.filter((id) => save.arcade!.people[id].session)).toEqual([]);
    for (const key of ['paddles', 'balls', 'ballRally', 'bibi', 'tideClock', 'pendingTier', 'winner']) {
      expect(app.engine.createBeachPlay('w1-1', 1)).toHaveProperty(key);
      expect(encoded).not.toContain(`"${key}"`);
    }

    // The previous version checks every Arcade field exactly, so this also proves no unknown field.
    expect(previous.validArcade(save.arcade)).toBe(true);
    expect(previous.migrateArcade(save.arcade!)).toBe(save.arcade);
    const catalog = previous.arcadeDareCatalog();
    for (const id of save.learning!.people.map((p) => p.id)) {
      const challenge = save.profiles!.people[id].challenge!;
      expect(previous.validChallengeProgress(challenge, id, catalog), id).toBe(true);
      expect([SIX, EIGHT].filter((slot) => previous.dareBits(challenge.dares)![slot]), id).toEqual(seen(app, save, id).dares);
    }
    // And that version can play on from it.
    const next = previous.arcadeTransition(save.arcade, 'comet', { type: 'finish', game: 'beach-ball', level: 'w5-1', stars: 1, score: 30, round: 'back-again', name: 'Comet' });
    expect(next.people.comet.games['beach-ball']!.stars).toEqual({ ...app.progress.gameProgress(app.progress.arcadeLearner(save.arcade, 'comet'), 'beach-ball').stars, 'w5-1': 1 });

    // This build opens its own save again through the Store with every mark, and writes nothing.
    await close();
    Object.assign(db, { preserved: [], writes: 0 });
    const again = await open(app, encoded);
    for (const id of LEARNERS) expect(seen(app, again, id), id).toEqual(seen(app, save, id));
    expect(db).toEqual({ raw: encoded, preserved: [], writes: 0 });
  });

  it("would be refused there with a field those rules don't know, or with a match in progress", async () => {
    const arcade = JSON.parse(testBuild).arcade, comet = arcade.people.comet;
    const withComet = (over: object) => ({ ...arcade, people: { ...arcade.people, comet: { ...comet, ...over } } });
    expect(previous.validArcade(withComet({}))).toBe(true);
    expect(previous.validArcade({ ...arcade, beach: 1 })).toBe(false);
    expect(previous.validArcade(withComet({ paddle: 'island' }))).toBe(false);
    expect(previous.validArcade(withComet({ games: { 'beach-ball': { ...comet.games['beach-ball'], ballRally: 9 } } }))).toBe(false);
    // This build's own save path has no place for a Beach Ball match in progress either.
    const app = await loadIn('every mode'), save = app.validation.parseSave(testBuild),
      session = { version: 1, game: 'beach-ball', round: 'mid-match', state: app.engine.createBeachPlay('w1-1', 1) };
    expect(previous.validArcade(withComet({ session }))).toBe(false);
    expect(app.saveAction.applyArcadeAction(save, { type: 'save-round', session: session as never }, { epoch: 1, learner: 'comet' }, 1)).toBe(save);
  });
});
