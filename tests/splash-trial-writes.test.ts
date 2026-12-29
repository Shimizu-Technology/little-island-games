/**
 * splash p1.19 (issue #487): the writes that can't happen, with Fruit Splash switched on as its switch-on ships it,
 * and the foundation build's switch as a fixture. Rounds are played on the real engine by swipes (a W1 round, a helped W1 round with
 * Helper switched on and off mid-round, and a Free Play round), and each finish goes through the app's own save action
 * (`applyArcadeAction`) on the 4.0.0 (21) test build's save, which also holds an unknown game in all six places.
 *
 * - Nothing written that the foundation build would reject: every save written with the switch on reads under this
 *   build with the switch off (a fixture of the foundation build's switch, loaded fresh), and writes back to the same
 *   bytes.
 * - No round in progress saved: the save holds the round's stars, best and Free Play score, never the round itself.
 * - Free Play never awards level stars, even when a finish claims some.
 * - A helped round never counts as independent: Fruit Splash has no dares and no learning levels, so a finish carries
 *   no help credit at all (the screen sends help only with a dare), and the practice notes, learning notes and
 *   Challenge progress stay byte for byte.
 * - Moving back to the foundation build after playing, the save side: a badge earned partly through Fruit Splash hides
 *   under the switched-off build, the save keeping every byte, and comes back with the switch on again. The on-device
 *   part is the lead's.
 * - No data for an unknown game is deleted or rewritten.
 * - Saves the family builds before the switch-on wrote (build 38, Tall Order on, and build 37, both off) load in this
 *   build to the same bytes, with every other game's progress and Free Play rows unchanged, also after a Fruit Splash
 *   finish and basket change on the loaded save.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { arcadeIds, type ArcadeId, type LevelId } from '../src/arcade/types';
import { createSplash, splashResult, type SplashState } from '../src/arcade/games/fruit-splash/splash/engine';
import { splashLevel, splashLevels } from '../src/arcade/games/fruit-splash/splash/levels';
import { TICKS_PER_SECOND } from '../src/arcade/games/fruit-splash/splash/tuning';
import { KEPT, keptEntries, keptPlaces, progress, type RawSave } from './helpers/kept-saves';
import { fixed, play, sweepScript, type Cue } from './fixtures/splash';

const ID = 'fruit-splash';
/** The issue's rules, and the numbers they rest on. */
const ISSUE = { freePlaySeconds: 30, owner: 'nova', helperOn: 2, helperOff: 10 } as const;

const switchedOn = async () => {
  const actual = await vi.importActual<typeof import('../src/arcade/types')>('../src/arcade/types');
  // Every other game as this build ships it (Tall Order on since its switch-on).
  const off = actual.arcadeOffIds.filter(id => id !== 'fruit-splash') as string[];
  const playableArcade = (id: unknown) => actual.arcadeIds.includes(id as ArcadeId) && !off.includes(id as string);
  return { ...actual, arcadeOffIds: off, playableArcade, playableArcadeIds: actual.arcadeIds.filter(playableArcade), keptArcadeId: (id: unknown) => actual.keptArcadeId(id) && !playableArcade(id) };
};
/**
 * The foundation build's switch, as a fixture: build 38's, the last family build before the switch-on, with Tall Order
 * on and Fruit Splash listed off alone.
 */
const switchedOff = async () => {
  const actual = await vi.importActual<typeof import('../src/arcade/types')>('../src/arcade/types');
  const off = [ID];
  const playableArcade = (id: unknown) => actual.arcadeIds.includes(id as ArcadeId) && !off.includes(id as string);
  // The id's shape rule is the real one; only the off list is the foundation build's.
  const keptArcadeId = (id: unknown) => (actual.keptArcadeId(id) || actual.playableArcade(id)) && !playableArcade(id);
  return { ...actual, arcadeOffIds: off, playableArcade, playableArcadeIds: actual.arcadeIds.filter(playableArcade), keptArcadeId };
};
/** Build 37's switch, as a fixture: Fruit Splash and Tall Order both listed off, before Tall Order's switch-on. */
const switchedOff37 = async () => {
  const actual = await vi.importActual<typeof import('../src/arcade/types')>('../src/arcade/types');
  const off = [ID, 'tall-order'];
  const playableArcade = (id: unknown) => actual.arcadeIds.includes(id as ArcadeId) && !off.includes(id as string);
  const keptArcadeId = (id: unknown) => (actual.keptArcadeId(id) || actual.playableArcade(id)) && !playableArcade(id);
  return { ...actual, arcadeOffIds: off, playableArcade, playableArcadeIds: actual.arcadeIds.filter(playableArcade), keptArcadeId };
};
/**
 * The save rules, loaded fresh with the switch on (the trial build) or off (a fixture of the foundation build, build
 * 38), or with build 37's switch.
 */
async function build(on: boolean | 'build-37') {
  vi.resetModules();
  vi.doMock('../src/arcade/types', on === 'build-37' ? switchedOff37 : on ? switchedOn : switchedOff);
  // One at a time, in the app's own order: loading them side by side can meet a module half-loaded.
  const types = await import('../src/arcade/types');
  const validation = await import('../src/state/validation');
  const profiles = await import('../src/state/profiles');
  const saveAction = await import('../src/arcade/saveAction');
  const dares = await import('../src/arcade/dares');
  const badges = await import('../src/badges/engine');
  const model = await import('../src/personalization/model');
  const transitions = await import('../src/badges/transitions');
  /** The learner's arcade badges as the badge wall reads them: from the milestones, through `shownMilestones`. */
  const arcadeBadges = (save: ReturnType<typeof validation.parseSave>, owner: string) => badges.badgesFor(badges.shownMilestones(model.personFor(save, owner).milestones, save.arcade?.people[owner]?.games)).filter(b => b.startsWith('arcade-'));
  return { playable: types.playableArcade(ID), order: types.playableArcade('tall-order'), parseSave: validation.parseSave, encodeSave: profiles.encodeSave, applyArcadeAction: saveAction.applyArcadeAction, daresFor: dares.daresFor, personFor: model.personFor, arcadeBadges, rewardTransitions: transitions.rewardTransitions };
}

/** A level's round on the real engine: every fruit swiped near its top, a puffer fish left alone, played to its end. */
function levelRound(level: LevelId, seed: number, extra: readonly Cue[] = []): SplashState {
  const s = createSplash(splashLevel(level), seed, false);
  return play(s, [...sweepScript(s), ...extra], fixed(1 / 60));
}
/** Helper switched on 2 s into the round and off again at 10 s, as the Pause sheet's switch does mid-round. */
const helperMidRound: readonly Cue[] = [
  { tick: ISSUE.helperOn * TICKS_PER_SECOND, input: { type: 'helper', on: true } },
  { tick: ISSUE.helperOff * TICKS_PER_SECOND, input: { type: 'helper', on: false } },
];
/** Free Play on the real engine for 30 s, every fruit swiped, then Finish. */
function freePlay(seed: number): SplashState {
  const s = createSplash('endless', seed, false), until = ISSUE.freePlaySeconds * TICKS_PER_SECOND;
  return play(s, [...sweepScript(s, 1, 0, until).filter(c => c.tick < until), { tick: until, input: { type: 'finish' } }], fixed(1 / 60));
}

/** The save the 4.0.0 (21) test build wrote, with an unknown game kept in all six places. */
const start = () => JSON.stringify(keptPlaces());

/** Plays and saves three Fruit Splash rounds as the screen does, with the switch on, and gives back every save written. */
async function trial() {
  const on = await build(true);
  expect(on.playable).toBe(true);
  const expected = { epoch: 0, learner: ISSUE.owner };
  const first = on.parseSave(start());
  expect(first.learning?.active).toBe(ISSUE.owner);
  const w1 = splashResult(levelRound('w1-1', 1))!;
  const helped = splashResult(levelRound('w1-2', 1, helperMidRound))!;
  const free = splashResult(freePlay(3))!;
  // As ArcadeScreen's saveRound builds a finish: help is carried only with a dare, and Fruit Splash offers none.
  const finish = (level: 'w1-1' | 'w1-2' | 'endless', r: typeof w1, round: string) => {
    const dare = level === 'endless' ? [] : on.daresFor(ID, level);
    return { type: 'finish' as const, game: ID as ArcadeId, level, stars: r.cleared ? r.stars : 0, score: r.score, round, name: 'Nova', ...(dare.length ? { dare: dare[0].slot, helped: r.helped } : {}) };
  };
  const saves = [first];
  for (const [level, r, round] of [['w1-1', w1, 'splash-1'], ['w1-2', helped, 'splash-2'], ['endless', free, 'splash-3']] as const) {
    saves.push(on.applyArcadeAction(saves.at(-1)!, finish(level, r, round), expected, 0));
    // Every finish is accepted, so each case below reads real writes.
    expect(saves.at(-1), `${level} was refused`).not.toBe(saves.at(-2));
  }
  return { on, w1, helped, free, saves, raw: saves.map(s => on.encodeSave(s)) };
}

describe('Fruit Splash switched on: the writes that can\'t happen', () => {
  it('saves each round\'s stars and best, and the Free Play score, under the usual places', async () => {
    const { w1, helped, free, saves } = await trial();
    expect(w1.stars).toBeGreaterThan(0);
    expect(w1.helped).toBe(false);
    expect(helped.helped).toBe(true);
    expect(free.score).toBeGreaterThan(0);
    const last = saves.at(-1)!, progress = last.arcade!.people[ISSUE.owner].games[ID as never] as unknown as { stars: Record<string, number>; best: number };
    expect(progress.stars).toEqual({ 'w1-1': w1.stars, 'w1-2': helped.stars });
    expect(progress.best).toBe(Math.max(w1.score, helped.score, free.score));
    expect(last.arcade!.scores).toContainEqual({ game: ID, name: 'Nova', score: free.score });
  });

  it('writes nothing the foundation build would reject: each save reads with the switch off and writes back the same bytes', async () => {
    const { raw } = await trial();
    const off = await build(false);
    expect(off.playable).toBe(false);
    for (const [i, bytes] of raw.entries()) {
      const read = off.parseSave(bytes);
      expect(off.encodeSave(read), `save ${i}`).toBe(bytes);
    }
  });

  it('moving back to the foundation build after playing: a badge earned partly through Fruit Splash hides, then comes back', async () => {
    const on = await build(true);
    const expected = { epoch: 0, learner: ISSUE.owner };
    let save = on.parseSave(start());
    const before = on.arcadeBadges(save, ISSUE.owner);
    // The test build's learner has 25 arcade levels a badge counts. Seven of Reef Builder, a game the foundation build
    // knows, and Fruit Splash's eight make 40: the arcade's fourth badge.
    expect(on.personFor(save, ISSUE.owner).milestones.filter(m => /^arcade:crab-crossing:/.test(m))).toHaveLength(25);
    for (const [n, level] of (['w1-1', 'w1-2', 'w1-3', 'w1-4', 'w1-5', 'w1-6', 'w1-7'] as const).entries()) {
      const next = on.applyArcadeAction(save, { type: 'finish', game: 'reef-builder', level, stars: 1, score: 10, round: `reef-${n}`, name: 'Nova' }, expected, 0);
      expect(next, `reef-builder ${level} was refused`).not.toBe(save);
      // As the Store commits a finish: the badges' milestones are written from the before and after saves.
      save = on.rewardTransitions(save, next);
    }
    const partway = on.arcadeBadges(save, ISSUE.owner);
    for (const [n, level] of splashLevels.map(l => l.id).entries()) {
      const r = splashResult(levelRound(level, 1))!;
      expect(r.cleared, `${level} cleared`).toBe(true);
      const next = on.applyArcadeAction(save, { type: 'finish', game: ID as ArcadeId, level, stars: r.stars, score: r.score, round: `splash-badge-${n}`, name: 'Nova' }, expected, 0);
      expect(next, `${ID} ${level} was refused`).not.toBe(save);
      save = on.rewardTransitions(save, next);
    }
    const earned = on.arcadeBadges(save, ISSUE.owner);
    const partly = earned.filter(b => !partway.includes(b));
    // The badge Fruit Splash's eight levels completed, and one this learner didn't have before.
    expect(partly).toEqual(['arcade-4']);
    expect(before).not.toContain('arcade-4');
    const bytes = on.encodeSave(save);
    expect(on.personFor(save, ISSUE.owner).milestones.filter(m => m.startsWith(`arcade:${ID}:`))).toHaveLength(8);
    // The foundation build: Fruit Splash's milestones are kept and count toward no badge, so the badge hides.
    const off = await build(false);
    expect(off.playable).toBe(false);
    const back = off.parseSave(bytes);
    expect(off.encodeSave(back)).toBe(bytes);
    expect(off.personFor(back, ISSUE.owner).milestones).toEqual(on.personFor(save, ISSUE.owner).milestones);
    expect(off.arcadeBadges(back, ISSUE.owner)).toEqual(partway);
    // Switched on again, from the same bytes: the badge comes back.
    const again = await build(true);
    const restored = again.parseSave(off.encodeSave(back));
    expect(again.encodeSave(restored)).toBe(bytes);
    expect(again.arcadeBadges(restored, ISSUE.owner)).toEqual(earned);
  });

  it('saves no round in progress: no session, and none of the round\'s own state', async () => {
    const { saves, raw } = await trial();
    for (const save of saves) expect(save.arcade!.people[ISSUE.owner].session).toBeUndefined();
    const game = (bytes: string) => JSON.stringify(JSON.parse(bytes).arcade.people[ISSUE.owner].games[ID] ?? {});
    for (const bytes of raw) expect(game(bytes)).not.toMatch(/"(objects|hands|chains|toss|tossed|carry|tick|rng|free|events|sliced|puffed|missed|seed|phase|helper|helped)"/);
    // The round's only keys are the arcade's usual ones.
    expect(Object.keys(JSON.parse(raw.at(-1)!).arcade.people[ISSUE.owner].games[ID]).sort()).toEqual(['best', 'coached', 'openWorlds', 'outfit', 'stars', 'unlockedOutfits']);
  });

  it('never awards level stars in Free Play, even for a finish that claims some', async () => {
    const { on, saves } = await trial();
    const before = saves.at(-1)!, stars = () => (before.arcade!.people[ISSUE.owner].games[ID as never] as unknown as { stars: object }).stars;
    const claimed = on.applyArcadeAction(before, { type: 'finish', game: ID as ArcadeId, level: 'endless', stars: 3, score: 5, round: 'splash-4', name: 'Nova' }, { epoch: 0, learner: ISSUE.owner }, 0);
    expect((claimed.arcade!.people[ISSUE.owner].games[ID as never] as unknown as { stars: object }).stars).toEqual(stars());
    expect(saves[2].arcade!.people[ISSUE.owner].games[ID as never]).toMatchObject({ stars: (saves[3].arcade!.people[ISSUE.owner].games[ID as never] as unknown as { stars: object }).stars });
    // And before any level has stars, so a claimed star could land anywhere without hiding behind an earlier best.
    const fresh = on.applyArcadeAction(saves[0], { type: 'finish', game: ID as ArcadeId, level: 'endless', stars: 3, score: 5, round: 'splash-5', name: 'Nova' }, { epoch: 0, learner: ISSUE.owner }, 0);
    expect(fresh, 'the Free Play finish was refused').not.toBe(saves[0]);
    expect((fresh.arcade!.people[ISSUE.owner].games[ID as never] as unknown as { stars: object }).stars).toEqual({});
  });

  it('never counts a helped round as independent: no dare, no learning level, and every help record unchanged', async () => {
    const { on, saves, raw } = await trial();
    // No learning level either: tests/splash-trial-on.test.tsx checks `learningSkill` is null on every level.
    for (const level of splashLevels) expect(on.daresFor(ID, level.id)).toEqual([]);
    expect(splashLevels.some(level => level.world === 'learn')).toBe(false);
    const records = (bytes: string) => { const s = JSON.parse(bytes); return JSON.stringify([s.practiceNotes, s.learning, Object.values(s.profiles.people).map((p: unknown) => (p as { challenge: unknown }).challenge)]); };
    expect(saves).toHaveLength(4);
    for (const bytes of raw) expect(records(bytes)).toBe(records(raw[0]));
  });

  it('keeps an unknown game\'s data byte for byte', async () => {
    const { raw } = await trial();
    const kept = keptEntries(raw[0], KEPT);
    expect(kept.scores.length + Object.values(kept.progress).filter(Boolean).length).toBeGreaterThan(0);
    for (const bytes of raw) expect(keptEntries(bytes, KEPT)).toEqual(kept);
  });
});

describe('saves the family builds before the switch-on wrote', () => {
  /** Every playable game but Fruit Splash: the ten whose data a Fruit Splash write must never touch. */
  const OTHERS = arcadeIds.filter(id => id !== ID);
  const LEVELS = [...Array.from({ length: 8 }, (_, i) => `w1-${i + 1}`), ...Array.from({ length: 8 }, (_, i) => `w2-${i + 1}`)];
  /** Game `i`'s progress for learner `k`: its own star total (12 to 31), best and an outfit its stars open, never the default. */
  function seeded(i: number, k: number) {
    let left = 12 + 2 * i + k;
    const stars: Record<string, number> = {};
    for (const level of LEVELS) { if (left <= 0) break; stars[level] = Math.min(3, left); left -= stars[level]; }
    const g = progress(stars, { best: 1000 + 37 * i + 500 * k });
    return { ...g, outfit: g.unlockedOutfits.includes('explorer') ? 'explorer' : 'sunhat', coached: (i + k) % 2 === 1 };
  }
  /** All ten other games for nova and pip, and two Free Play rows each, every value its own. */
  function seedOthers(raw: RawSave): RawSave {
    for (const [i, game] of OTHERS.entries()) {
      raw.arcade.people.nova.games[game] = seeded(i, 0);
      raw.arcade.people.pip.games[game] = seeded(i, 1);
      raw.arcade.scores.push({ game, name: `Ana ${i}`, score: 200 + 13 * i }, { game, name: `Bo ${i}`, score: 50 + i });
    }
    return raw;
  }
  /** This build's own save rules: the real switch, no fixture. */
  async function shipped() {
    vi.resetModules(); vi.doUnmock('../src/arcade/types');
    const types = await import('../src/arcade/types');
    const validation = await import('../src/state/validation');
    const profiles = await import('../src/state/profiles');
    const saveAction = await import('../src/arcade/saveAction');
    return { playable: types.playableArcade(ID), order: types.playableArcade('tall-order'), parseSave: validation.parseSave, encodeSave: profiles.encodeSave, applyArcadeAction: saveAction.applyArcadeAction };
  }
  /**
   * Written under build 38's switch: the ten other games seeded, Fruit Splash in all six places, kept there as an
   * unknown game's data is (a save that went back to build 38 from a build with it on), with twelve stars so a basket
   * is open, and a Tall Order round finished on top.
   */
  async function build38() {
    const off = await build(false);
    expect(off.playable).toBe(false);
    expect(off.order).toBe(true);
    const raw = seedOthers(keptPlaces(ID));
    raw.arcade.people.nova.games[ID] = progress({ 'w1-1': 3, 'w1-2': 3, 'w1-3': 3, 'w1-4': 3 }, { best: 120 });
    const read = off.parseSave(JSON.stringify(raw));
    const played = off.applyArcadeAction(read, { type: 'finish', game: 'tall-order', level: 'w1-1', stars: 2, score: 40, round: 'order-38', name: 'Nova' }, { epoch: 0, learner: ISSUE.owner }, 0);
    expect(played, 'the Tall Order finish was refused').not.toBe(read);
    return { bytes: off.encodeSave(played), entries: keptEntries(off.encodeSave(played), ID) };
  }
  /** Written under build 37's switch: the ten other games seeded, Fruit Splash and Tall Order both kept, and a Reef Builder round finished on top. */
  async function build37() {
    const off = await build('build-37');
    expect(off.playable).toBe(false);
    // Tall Order is off inside build 37's switch, so its seeded data is kept, not played.
    expect(off.order).toBe(false);
    const raw = seedOthers(keptPlaces(ID));
    const read = off.parseSave(JSON.stringify(raw));
    const played = off.applyArcadeAction(read, { type: 'finish', game: 'reef-builder', level: 'w1-1', stars: 3, score: 25, round: 'reef-37', name: 'Nova' }, { epoch: 0, learner: ISSUE.owner }, 0);
    expect(played, 'the Reef Builder finish was refused').not.toBe(read);
    return off.encodeSave(played);
  }
  /** Every learner's whole progress in each game but Fruit Splash, and every other game's Free Play rows, as the save holds them. */
  const others = (bytes: string) => {
    const s = JSON.parse(bytes);
    return {
      games: Object.fromEntries(Object.entries(s.arcade.people as Record<string, { games: Record<string, unknown> }>).map(([who, p]) => [who, Object.fromEntries(Object.entries(p.games).filter(([game]) => game !== ID))])),
      scores: (s.arcade.scores as { game: string }[]).filter(r => r.game !== ID),
    };
  };
  /** The seed really is in the save: all ten other games for nova and pip, with their seeded values and Free Play rows. */
  const holdsSeed = (bytes: string, except: readonly string[] = []) => {
    const o = others(bytes);
    for (const [i, game] of OTHERS.entries()) {
      if (except.includes(game)) continue;
      expect(o.games.nova[game], `nova ${game}`).toEqual(seeded(i, 0));
      expect(o.games.pip[game], `pip ${game}`).toEqual(seeded(i, 1));
      expect(o.scores, game).toEqual(expect.arrayContaining([{ game, name: `Ana ${i}`, score: 200 + 13 * i }, { game, name: `Bo ${i}`, score: 50 + i }]));
    }
    expect(OTHERS).toHaveLength(10);
  };

  it('loads unchanged in this build: the same bytes back, Tall Order\'s round kept, and Fruit Splash read as a game it plays', async () => {
    const { bytes, entries } = await build38();
    // Fruit Splash's data really is in all six places.
    expect(Object.values(entries.progress).filter(Boolean)).toHaveLength(2);
    expect(entries.scores.length).toBeGreaterThan(0);
    const now = await shipped();
    expect(now.playable).toBe(true);
    expect(now.order).toBe(true);
    const save = now.parseSave(bytes);
    expect(now.encodeSave(save)).toBe(bytes);
    expect(keptEntries(now.encodeSave(save), ID)).toEqual(entries);
    expect(save.arcade!.people[ISSUE.owner].games['tall-order']!.stars['w1-1']).toBe(3);
  });

  it('leaves all ten other games\' progress and Free Play rows exactly as build 38 read them', async () => {
    const { bytes } = await build38();
    // Tall Order's round on top raised nothing the seed holds, so every seeded value is still there.
    holdsSeed(bytes);
    const off = await build(false), then = off.encodeSave(off.parseSave(bytes));
    const now = await shipped(), read = now.encodeSave(now.parseSave(bytes));
    expect(JSON.stringify(others(read))).toBe(JSON.stringify(others(then)));
  });

  it('plays a Fruit Splash finish and a basket change on the loaded build 38 save, and every other game\'s data stays byte for byte', async () => {
    const { bytes } = await build38();
    const now = await shipped();
    const expected = { epoch: 0, learner: ISSUE.owner };
    const loaded = now.parseSave(bytes);
    const r = splashResult(levelRound('w1-5', 1))!;
    expect(r.cleared).toBe(true);
    const finished = now.applyArcadeAction(loaded, { type: 'finish', game: ID as ArcadeId, level: 'w1-5', stars: r.stars, score: r.score, round: 'splash-38', name: 'Nova' }, expected, 0);
    expect(finished, 'the Fruit Splash finish was refused').not.toBe(loaded);
    const changed = now.applyArcadeAction(finished, { type: 'outfit', game: ID as ArcadeId, outfit: 'sunhat' }, expected, 0);
    expect(changed, 'the basket change was refused').not.toBe(finished);
    const splash = changed.arcade!.people[ISSUE.owner].games[ID as never] as unknown as { stars: Record<string, number>; outfit: string };
    expect(splash.stars['w1-5']).toBe(r.stars);
    expect(splash.outfit).toBe('sunhat');
    const after = now.encodeSave(changed);
    expect(JSON.stringify(others(after))).toBe(JSON.stringify(others(bytes)));
    holdsSeed(after);
  });

  it('a save build 37 wrote, with both new games off, loads unchanged too', async () => {
    const bytes = await build37();
    // Reef Builder's round on top is the one change build 37 made to the seed.
    holdsSeed(bytes, ['reef-builder']);
    const now = await shipped();
    expect(now.order).toBe(true);
    const save = now.parseSave(bytes);
    expect(now.encodeSave(save)).toBe(bytes);
    expect(JSON.stringify(others(now.encodeSave(save)))).toBe(JSON.stringify(others(bytes)));
    expect(keptEntries(now.encodeSave(save), ID)).toEqual(keptEntries(bytes, ID));
  });
});

describe('the switch as this build ships it', () => {
  it('is untouched by this file: the real module matches types.ts\'s source', async () => {
    vi.resetModules(); vi.doUnmock('../src/arcade/types');
    const real = await vi.importActual<typeof import('../src/arcade/types')>('../src/arcade/types');
    const listed = JSON.parse(/export const arcadeOffIds = (\[[^\]]*\])/.exec(readFileSync('src/arcade/types.ts', 'utf8'))![1]) as string[];
    expect([...real.arcadeOffIds]).toEqual(listed);
    expect(real.playableArcade(ID)).toBe(!listed.includes(ID));
  });
});
