/**
 * p2.06 (issue #190): a child keeps every Fruit Bat Flight star, best, unlock, chosen outfit, sticker and
 * dare mark (spec: "Score and saves", Gliders, Risk: saved progress, "Writes that can't happen").
 *
 * The saves were played by earlier versions' own 2D Fruit Bat engine and saved by their own reducer and
 * encoder (tests/fixtures/flight-saves/README.md). They open through the app's real Store in each of the
 * off switch's three states, both switches (FLIGHT_3D and RIDE_LOOK) set alike: empty; the checkpoint (Sunset
 * Forest and Endless, step 1); and every mode on (step 2). Each state loads a fresh copy of the app's modules,
 * the switches set before anything reads them, and they open once more with the real, unmodified switches, which
 * ship step 2. A save this build writes after new flights is then read by the previous version's own Arcade and
 * Challenge rules (tests/fixtures/crossing-saves/previous-rules.mjs, from 4.0.0 (21)): as it ships, with flights in
 * Worlds 1 and 4 and Endless, and at the checkpoint (p1.17), with flights in World 1 and Endless.
 * tests/flight-step2-saves.test.ts adds a save from the middle of Worlds 5 and 6 and Number Canopy.
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as previous from './fixtures/crossing-saves/previous-rules.mjs';
import type { FlightProofs } from '../scripts/arcade/prove-flight';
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

const fixture = (name: string) => readFileSync(`tests/fixtures/flight-saves/${name}`, 'utf8');
const testBuild = fixture('test-4.0.0-21.json'), familyBuild = fixture('family-3.0.0-28.json');
const FIFTEEN = 4048, TWENTY_EIGHT = 4049, ALL_OUTFITS = ['island', 'sunhat', 'explorer', 'starlight'];
const proofs: FlightProofs = JSON.parse(readFileSync('tests/fixtures/flight-proofs.json', 'utf8'));

/** The off switch's three states (spec: "The off switch", "Two steps on"). */
const STATES = {
  empty: [],
  checkpoint: ['w1', 'endless'],
  'every mode': ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless'],
} as const;
type State = keyof typeof STATES;
/** The app as it ships: the real switches, left exactly as play/switch.ts writes them (step 2, every mode). */
const SHIPPED = 'as it ships';
type Load = State | typeof SHIPPED;

/** The app's modules, loaded fresh with exactly these Fruit Bat modes switched on, or with the real switch as it ships. */
async function loadIn(state: Load) {
  vi.resetModules();
  const choose = await import('../src/arcade/games/fruit-bat-flight/play/choose');
  const served = choose.FLIGHT_3D as Set<string>;
  const riding = (await import('../src/arcade/games/fruit-bat-flight/play/switch')).RIDE_LOOK as Set<string>;
  if (state === SHIPPED) {
    expect([...served]).toEqual(STATES['every mode']);
    expect([...riding]).toEqual(STATES['every mode']);
    // The shipped modes ride Tavi, and so does the whole game, so this save is written with the ride on.
    expect((await import('../src/arcade/games/fruit-bat-flight/play/rideLook')).wholeGameRides()).toBe(true);
  } else {
    // Both switches alike, as the app ships them at each step.
    for (const set of [served, riding]) {
      set.clear();
      for (const mode of STATES[state]) set.add(mode);
    }
  }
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
    profiles: await import('../src/state/profiles'),
    validation: await import('../src/state/validation'),
    presentation: await import('../src/arcade/presentation'),
    registry: await import('../src/arcade/registry'),
    gliders: await import('../src/arcade/games/fruit-bat-flight/three/gliders'),
    dares: await import('../src/arcade/dares'),
    levels: await import('../src/arcade/games/fruit-bat-flight/flight/levels'),
    course: await import('../src/arcade/games/fruit-bat-flight/flight/course'),
    bot: await import('../src/arcade/games/fruit-bat-flight/flight/bot'),
    prove: await import('../src/arcade/games/fruit-bat-flight/flight/prove'),
    words: await import('../src/arcade/games/fruit-bat-flight/play/words'),
    terminal: await import('../src/arcade/terminal'),
    challenge: await import('../src/state/challenge'),
    saveBits: await import('../src/state/saveBits'),
    bankFacts: await import('../src/state/bankFacts'),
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

/** What a child sees of their Fruit Bat progress. */
function seen(app: App, save: Save, id: string) {
  const person = app.progress.arcadeLearner(save.arcade, id), g = app.progress.gameProgress(person, 'fruit-bat-flight');
  return { stars: app.types.starCount(g.stars), levels: Object.keys(g.stars).length, best: g.best, outfit: g.outfit, outfits: g.unlockedOutfits, stickers: person.stickers.length, chest: person.chest?.level ?? null, dares: [FIFTEEN, TWENTY_EIGHT].filter((slot) => app.saveAction.dareMarked(save, id, slot)) };
}
const flightScores = (save: Save) => save.arcade!.scores.filter((s) => s.game === 'fruit-bat-flight');
const sha = (text: string) => createHash('sha256').update(text).digest('hex');
/** The 3.0.0 save after 4.0's one envelope upgrade, less its new save revision id (made at random for each upgrade). */
const SETTLED_3_0_0 = '86c262cf02dbdcfe09e6e5da52265a805b2e713565a56279db3155e0b288a0f5';
const lessRevision = (raw: string) => raw.replace(JSON.parse(raw).saveRevision, '');

/** What each earlier save holds, the same in every switch state. */
const FROM_TEST_BUILD = {
  nova: { stars: 84, levels: 28, best: 37, outfit: 'explorer', outfits: ALL_OUTFITS, stickers: 16, chest: 'w3-1', dares: [FIFTEEN, TWENTY_EIGHT] },
  pip: { stars: 33, levels: 11, best: 20, outfit: 'sunhat', outfits: ['island', 'sunhat', 'explorer'], stickers: 1, chest: null, dares: [FIFTEEN] },
  wren: { stars: 3, levels: 1, best: 12, outfit: 'island', outfits: ['island'], stickers: 0, chest: null, dares: [] },
  family: { stars: 12, levels: 4, best: 15, outfit: 'island', outfits: ['island', 'sunhat'], stickers: 0, chest: null, dares: [] },
};
const FROM_FAMILY_BUILD = {
  nova: { ...FROM_TEST_BUILD.nova, stars: 72, levels: 24, dares: [] },
  pip: { ...FROM_TEST_BUILD.pip, dares: [] },
  wren: FROM_TEST_BUILD.wren,
  family: FROM_TEST_BUILD.family,
};
const LEARNERS = ['nova', 'pip', 'wren', 'family'];

/**
 * The closet, as the child sees each learner's unlocks and choice: today's outfits while the whole game
 * is off; at step 2 (every mode on and riding, as it ships), "Saddles", each outfit opening as its own saddle.
 */
function closet(app: App, save: Save) {
  const game = app.registry.arcadeGames.find((g) => g.id === 'fruit-bat-flight')!, words = app.presentation.closetCopy(game);
  return {
    title: words.title,
    people: Object.fromEntries(LEARNERS.map((id) => {
      const g = app.progress.gameProgress(app.progress.arcadeLearner(save.arcade, id), 'fruit-bat-flight');
      return [id, { chosen: words.name(g.outfit), open: g.unlockedOutfits.map((o) => words.name(o)) }];
    })),
  };
}
const TODAY_CLOSET = (byId: Record<string, { outfit: string; outfits: string[] }>) => ({
  title: 'Dress Tavi',
  people: Object.fromEntries(Object.entries(byId).map(([id, p]) => [id, { chosen: OUTFIT_NAMES[p.outfit], open: p.outfits.map((o) => OUTFIT_NAMES[o]) }])),
});
const OUTFIT_NAMES: Record<string, string> = { island: 'Island friend', sunhat: 'Sun hat', explorer: 'Ocean explorer', starlight: 'Starlight' };
/** Step 2's names, in order: Island friend, Sun hat, Ocean explorer, Starlight become these saddles (#466). */
const SADDLE_NAMES: Record<string, string> = { island: 'Pandanus Weave', sunhat: 'Sunrise Weave', explorer: 'Reef Weave', starlight: 'Night Sky Weave' };
const SADDLE_CLOSET = (byId: Record<string, { outfit: string; outfits: string[] }>) => ({
  title: 'Saddles',
  people: Object.fromEntries(Object.entries(byId).map(([id, p]) => [id, { chosen: SADDLE_NAMES[p.outfit], open: p.outfits.map((o) => SADDLE_NAMES[o]) }])),
});
/** Step 2 in this file: every mode on, set alike in both switches, or the real switches as they ship. */
const stepTwo = (state: Load) => state === 'every mode' || state === SHIPPED;

describe('saves from earlier versions', () => {
  it('keep the frozen files byte for byte', () => {
    expect(sha(testBuild)).toBe('4efa8ba3cd59b2b253a71285eba15a543ea756ed49982c5004e7e51c40a62dde');
    expect(sha(familyBuild)).toBe('77ddd0f99cd50c900cef335a5dab0d8fd8a0622685dacaacd37127bab107726a');
  });

  it('hold every outfit unlock state between them, in both saves: one, two, three and all four open', () => {
    for (const saved of [FROM_TEST_BUILD, FROM_FAMILY_BUILD]) expect(Object.values(saved).map((p) => p.outfits.length).sort()).toEqual([1, 2, 3, 4]);
    for (const raw of [testBuild, familyBuild]) {
      const people = JSON.parse(raw).arcade.people as Record<string, { games: Record<string, { unlockedOutfits: string[] }> }>;
      expect(LEARNERS.map((id) => people[id].games['fruit-bat-flight'].unlockedOutfits)).toEqual([ALL_OUTFITS, ALL_OUTFITS.slice(0, 3), ALL_OUTFITS.slice(0, 1), ALL_OUTFITS.slice(0, 2)]);
    }
  });

  it.each([...Object.keys(STATES), SHIPPED] as Load[])('switch %s: the 4.0.0 (21) save opens with every star, best, outfit, sticker and dare mark, and nothing is written', async (state) => {
    const app = await loadIn(state);
    expect([...app.choose.FLIGHT_3D]).toEqual([...STATES[state === SHIPPED ? 'every mode' : state]]);
    const save = await open(app, testBuild);
    for (const [id, want] of Object.entries(FROM_TEST_BUILD)) expect(seen(app, save, id), `${state} ${id}`).toEqual(want);
    expect(flightScores(save)).toEqual([{ game: 'fruit-bat-flight', name: 'Nova', score: 37 }, { game: 'fruit-bat-flight', name: 'Tala', score: 9 }]);
    // Loading wrote nothing and kept nothing aside; what the app holds would save back as the very same bytes.
    expect(db).toEqual({ raw: testBuild, preserved: [], writes: 0 });
    expect(app.profiles.encodeSave(save)).toBe(testBuild);
    // The chosen outfit and every unlock show as the matching saddle once the closet shows saddles (step 2).
    expect(closet(app, save)).toEqual(stepTwo(state) ? SADDLE_CLOSET(FROM_TEST_BUILD) : TODAY_CLOSET(FROM_TEST_BUILD));
    if (stepTwo(state)) for (const id of ALL_OUTFITS) expect(app.gliders.FLIGHT_GLIDERS[id as 'island']).toMatchObject({ id, saddle: SADDLE_NAMES[id] });
  });

  it.each([...Object.keys(STATES), SHIPPED] as Load[])('switch %s: the 3.0.0 family save upgrades its envelope once with its Arcade progress untouched, then writes nothing', async (state) => {
    const app = await loadIn(state), old = JSON.parse(familyBuild), save = await open(app, familyBuild);
    for (const [id, want] of Object.entries(FROM_FAMILY_BUILD)) expect(seen(app, save, id), `${state} ${id}`).toEqual(want);
    expect(flightScores(save)).toEqual([{ game: 'fruit-bat-flight', name: 'Nova', score: 37 }]);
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
    expect(closet(app, save)).toEqual(stepTwo(state) ? SADDLE_CLOSET(FROM_FAMILY_BUILD) : TODAY_CLOSET(FROM_FAMILY_BUILD));
  });
});

/** The proving bot's own clean flight on a served seed, replayed through the new engine, as the board hands it over. */
function proved(app: App, id: LevelId, helper: boolean, seat = 0) {
  const level = app.levels.flightLevel(id)!, seed = level.seeds[seat], e = app.prove.engineOn(app.course.courseFor(level, seed), level);
  const pair = proofs.levels[id][seed].clear;
  return handed(app, e.result(app.bot.replay(e.engine, e.create(seed, helper), app.bot.decodeSteps(helper ? pair.on : pair.off)))!);
}
/** The bot flies a served seed and flies into tree `crash` on the way: one hit. */
function oneHit(app: App, id: LevelId, helper: boolean, crash: number, seat = 0) {
  const level = app.levels.flightLevel(id)!, seed = level.seeds[seat], e = app.prove.engineOn(app.course.courseFor(level, seed), level);
  const { state } = app.bot.fly(e.engine, e.create(seed, helper), { crash });
  expect(state.lives.hit).toBe(1);
  return handed(app, e.result(state)!);
}
/** An Endless flight of the proving bot's, finished from Pause once `trees` trees are passed. */
function endless(app: App, trees: number) {
  const seed = Number(Object.keys(proofs.endless.seeds)[0]);
  const e = app.prove.engineOn(app.course.courseFor('endless', seed), null), steps = app.bot.decodeSteps(proofs.endless.seeds[seed].off);
  let at = 0;
  app.bot.replay(e.engine, e.create(seed), steps, 0, (s) => { if (!at && s.passed >= trees) at = s.time; });
  const before = steps.filter((s) => s.time <= at), last = before.at(-1)!.time;
  const s = app.bot.replay(e.engine, e.create(seed), before, (at - last) / 240);
  expect(s.passed).toBe(trees);
  return handed(app, e.result(e.reduce(s, { type: 'finish' }))!);
}
/** The terminal result the board gives the app, with `helped` beside it. */
function handed(app: App, r: NonNullable<ReturnType<ReturnType<App['prove']['engineOn']>['result']>>): ArcadeResult & { helped: boolean } {
  const t = app.words.flightTerminal(r);
  expect(app.terminal.validTerminalResult(t)).toBe(true);
  return { ...t, helped: r.helped };
}
/** A finished flight, saved the way the Arcade screen saves it. */
function finish(app: App, save: Save, id: string, level: LevelId | 'endless', r: ArcadeResult & { helped: boolean }, round: string, name: string, dare?: number): Save {
  const as = app.profiles.projectProfile(save, app.learners.selectLearner(save.learning!, id));
  const next = app.saveAction.applyArcadeAction(as, { type: 'finish', game: 'fruit-bat-flight', level, stars: r.cleared ? r.stars : 0, score: r.score, round, name, ...(r.facts ? { facts: r.facts } : {}), ...(dare !== undefined ? { dare, helped: r.helped } : {}) }, { epoch: 1, learner: id }, 1);
  expect(next.arcade, `${round} was saved`).not.toBe(save.arcade);
  return next;
}

/**
 * New flights with every mode on, after an earlier save: Nova replays a level she has (three stars
 * already), clears a new one and sets a new Endless best; Pip earns 28 golden fruit with Helper on;
 * Family earns both dares for the first time, W4-4's with a hit on the way.
 */
function playOn(app: App, start: Save) {
  let save = start;
  save = finish(app, save, 'nova', 'w1-1', proved(app, 'w1-1', false), 'new-1', 'Nova');
  save = finish(app, save, 'nova', 'w4-5', proved(app, 'w4-5', false), 'new-2', 'Nova');
  save = finish(app, save, 'nova', 'endless', endless(app, 50), 'new-3', 'Nova');
  save = finish(app, save, 'pip', 'w4-4', proved(app, 'w4-4', true), 'new-4', 'Pip', TWENTY_EIGHT);
  save = finish(app, save, 'family', 'w1-6', proved(app, 'w1-6', true), 'new-5', 'Family', FIFTEEN);
  save = finish(app, save, 'family', 'w4-4', oneHit(app, 'w4-4', false, 16), 'new-6', 'Family', TWENTY_EIGHT);
  return app.profiles.projectProfile(save, app.learners.selectLearner(save.learning!, 'nova'));
}

/**
 * A save this build encoded after new flights (`encoded`), on top of `before` (opened from `raw`): it adds no field
 * anywhere, and the previous version's own rules read it with every mark and play on from it.
 */
function readByPrevious(app: App, raw: string, before: Save, encoded: string) {
  const save = app.validation.parseSave(encoded), whole = JSON.parse(encoded);
  // No field is added anywhere: the envelope is 4.0.0 (21)'s, and every Arcade record keeps its keys.
  expect(whole.version).toBe(3);
  expect(Object.keys(whole).sort()).toEqual(Object.keys(JSON.parse(testBuild)).sort());
  expect(whole.settings).toEqual(JSON.parse(raw).settings);
  expect(Object.keys(save.arcade!)).toEqual(Object.keys(before.arcade!));
  for (const id of LEARNERS) {
    expect(Object.keys(app.progress.arcadeLearner(save.arcade, id))).toEqual(Object.keys(app.progress.arcadeLearner(before.arcade, id)));
    expect(Object.keys(app.progress.gameProgress(app.progress.arcadeLearner(save.arcade, id), 'fruit-bat-flight'))).toEqual(Object.keys(app.progress.gameProgress(app.progress.arcadeLearner(before.arcade, id), 'fruit-bat-flight')));
    expect(Object.keys(save.profiles!.people[id].challenge!)).toEqual(Object.keys(before.profiles!.people[id].challenge!));
  }
  // Nothing of a flight in progress is saved.
  for (const key of ['golden', 'trails', 'protect', 'windSeed', 'sinceLift']) expect(encoded).not.toContain(`"${key}"`);

  // The previous version checks every Arcade field exactly, so this also proves no unknown field.
  expect(previous.validArcade(save.arcade)).toBe(true);
  expect(previous.migrateArcade(save.arcade!)).toBe(save.arcade);
  const catalog = previous.arcadeDareCatalog();
  for (const id of save.learning!.people.map((p) => p.id)) {
    const challenge = save.profiles!.people[id].challenge!;
    expect(previous.validChallengeProgress(challenge, id, catalog), id).toBe(true);
    expect([FIFTEEN, TWENTY_EIGHT].filter((slot) => previous.dareBits(challenge.dares)![slot]), id).toEqual(seen(app, save, id).dares);
  }
  // And that version can play on from it.
  const next = previous.arcadeTransition(save.arcade, 'nova', { type: 'finish', game: 'fruit-bat-flight', level: 'w5-1', stars: 1, score: 30, round: 'back-again', name: 'Nova' });
  expect(next.people.nova.games['fruit-bat-flight']!.stars).toEqual({ ...app.progress.gameProgress(app.progress.arcadeLearner(save.arcade, 'nova'), 'fruit-bat-flight').stars, 'w5-1': 1 });
}

/**
 * New flights at the checkpoint (step 1: World 1 and Endless), after an earlier save: Nova replays W1-1 (three
 * stars already) and sets a new Endless best; Wren clears W1-2 for the first time with one hit; Family earns W1-6's
 * dare for the first time, with Helper on (`helpedRun`).
 */
function playShipped(app: App, start: Save, helpedRun: ArcadeResult & { helped: boolean }) {
  let save = start;
  save = finish(app, save, 'nova', 'w1-1', proved(app, 'w1-1', false), 'ship-1', 'Nova');
  save = finish(app, save, 'nova', 'endless', endless(app, 50), 'ship-2', 'Nova');
  save = finish(app, save, 'wren', 'w1-2', oneHit(app, 'w1-2', false, 3), 'ship-3', 'Wren');
  save = finish(app, save, 'family', 'w1-6', helpedRun, 'ship-4', 'Family', FIFTEEN);
  return app.profiles.projectProfile(save, app.learners.selectLearner(save.learning!, 'nova'));
}

/** A learner's Challenge completion for a dare's puzzle (state/challenge.ts): 0 never played, 2 helped, 5 or 6 on their own. */
function dareCompletion(app: App, save: Save, id: string, slot: number) {
  const dare = app.dares.arcadeDares.find((d) => d.slot === slot)!, ref = app.dares.dareRef(dare);
  const row = save.profiles!.people[id].challenge!.banks.find(([bank]) => bank === ref.bank);
  return row ? app.saveBits.unpack(row[1], app.bankFacts.bankSize(app.challenge.saveCatalog.banks.get(ref.bank)!), 3)![ref.puzzle] : 0;
}

describe('a save from this build at the checkpoint (p1.17, step 1), read by the previous version\'s own rules', () => {
  it.each([['4.0.0 (21)', testBuild], ['3.0.0', familyBuild]])('after %s: flights in World 1 and Endless only ever add, add no field, and load there with every mark', async (_name, raw) => {
    const app = await loadIn('checkpoint');
    const opened = app.profiles.encodeSave(await open(app, raw)), before = app.validation.parseSave(opened);
    const run = endless(app, 50), hit = oneHit(app, 'w1-2', false, 3), helpedRun = proved(app, 'w1-6', true);
    expect(run).toMatchObject({ cleared: false, outcome: 'stopped', stars: 0 });
    expect(run.score).toBeGreaterThan(37);
    expect(hit).toMatchObject({ cleared: true, stars: 2, helped: false });
    // The W1-6 round flies with Helper on, so it is helped, and it collects enough golden fruit for the dare.
    expect(helpedRun).toMatchObject({ cleared: true, helped: true });
    expect(helpedRun.facts!.fruit).toBeGreaterThanOrEqual(15);
    const encoded = app.profiles.encodeSave(playShipped(app, before, helpedRun)), save = app.validation.parseSave(encoded);

    // Only ever adds: Nova's W1-1 keeps its three stars and Endless sets a new best (Endless never awards level stars).
    const nova = seen(app, before, 'nova'), wren = seen(app, before, 'wren'), family = seen(app, before, 'family');
    expect(seen(app, save, 'nova')).toEqual({ ...nova, best: run.score });
    expect(flightScores(save)).toEqual([{ game: 'fruit-bat-flight', name: 'Nova', score: run.score }, ...flightScores(before).filter((s) => s.name !== 'Nova')]);
    expect(seen(app, save, 'wren')).toMatchObject({ stars: wren.stars + 2, levels: wren.levels + 1, outfit: 'island', dares: [] });
    expect(seen(app, save, 'family')).toMatchObject({ stars: family.stars + 3, levels: family.levels + 1, outfit: 'island', dares: [FIFTEEN] });
    expect(seen(app, save, 'pip')).toEqual(seen(app, before, 'pip'));
    // A helped round never counts as an independent one: Family's Challenge record takes the helped step only.
    const was = dareCompletion(app, before, 'family', FIFTEEN), now = dareCompletion(app, save, 'family', FIFTEEN);
    expect(now).toBe(app.challenge.complete(was as never, 'helped'));
    expect(now).not.toBe(app.challenge.complete(was as never, 'independent'));
    expect(now).toBeLessThan(5);

    readByPrevious(app, raw, before, encoded);
  }, 300000);
});

describe('a save from this build as it ships (step 2, every mode on), read by the previous version\'s own rules', () => {
  it.each([['4.0.0 (21)', testBuild], ['3.0.0', familyBuild]])('after %s: only ever adds, adds no field, and loads there with every mark', async (_name, raw) => {
    const app = await loadIn(SHIPPED);
    // The app plays on from what the Store opened, so the 3.0.0 save has had its one envelope upgrade.
    const opened = app.profiles.encodeSave(await open(app, raw)), before = app.validation.parseSave(opened);
    const r = { w45: proved(app, 'w4-5', false), run: endless(app, 50), hit: oneHit(app, 'w4-4', false, 16) };
    expect(r.w45).toMatchObject({ cleared: true, stars: 3, helped: false });
    expect(r.run).toMatchObject({ cleared: false, outcome: 'stopped', stars: 0 });
    expect(r.run.score).toBeGreaterThan(37);
    expect(r.hit).toMatchObject({ cleared: true, stars: 2, helped: false });
    expect(r.hit.facts!.fruit).toBeGreaterThanOrEqual(28);
    const encoded = app.profiles.encodeSave(playOn(app, before)), save = app.validation.parseSave(encoded);
    if (process.env.FLIGHT_NEW_SAVE && raw === testBuild) writeFileSync(process.env.FLIGHT_NEW_SAVE, encoded);

    // Only ever adds: Nova's W1-1 keeps its three stars, W4-5 adds three, and Endless sets a new best.
    const nova = seen(app, before, 'nova'), pip = seen(app, before, 'pip'), family = seen(app, before, 'family');
    expect(seen(app, save, 'nova')).toEqual({ ...nova, stars: nova.stars + 3, levels: nova.levels + 1, best: r.run.score });
    expect(flightScores(save)).toEqual([{ game: 'fruit-bat-flight', name: 'Nova', score: r.run.score }, ...flightScores(before).filter((s) => s.name !== 'Nova')]);
    expect(seen(app, save, 'pip')).toMatchObject({ stars: pip.stars + 3, levels: pip.levels + 1, outfit: 'sunhat', dares: [...pip.dares, TWENTY_EIGHT] });
    expect(seen(app, save, 'family')).toMatchObject({ stars: family.stars + 3 + 2, levels: family.levels + 2, outfit: 'island', dares: [FIFTEEN, TWENTY_EIGHT] });

    readByPrevious(app, raw, before, encoded);
  }, 300000);

  it('would be refused there with a field those rules don\'t know', () => {
    const arcade = JSON.parse(testBuild).arcade;
    expect(previous.validArcade(arcade)).toBe(true);
    expect(previous.validArcade({ ...arcade, flight: 1 })).toBe(false);
    expect(previous.validArcade({ ...arcade, people: { ...arcade.people, nova: { ...arcade.people.nova, glider: 'island' } } })).toBe(false);
    arcade.people.nova.games['fruit-bat-flight'].golden = 30;
    expect(previous.validArcade(arcade)).toBe(false);
  });
});
