/**
 * PP1.08 (issue #231): a child's saved Palm Patrol progress carries over to the 3D grove (spec-palm-patrol:
 * "Goals, score, saves, dares and Endless", "Writes that can't happen", Risk "Saved progress"). The saves were
 * played by earlier versions' own code (tests/fixtures/patrol-saves/README.md) and open through the app's
 * real Store. New rounds are played by the planning bot in the 3D engine and saved the way the Arcade screen
 * saves them.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import React, { createContext, useLayoutEffect } from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as previous from './fixtures/crossing-saves/previous-rules.mjs';
import { botRound, heartsRound, provedRound, servedSeeds, shieldRound, type DareRound } from './helpers/patrol-dares';
import { botPlay } from '../src/arcade/games/palm-patrol/patrol/bot';
import { createPatrolIn, patrolAim, patrolIn, patrolResult } from '../src/arcade/games/palm-patrol/patrol/engine';
import { courseFor } from '../src/arcade/games/palm-patrol/patrol/levels';
import { provedPatrol } from '../src/arcade/games/palm-patrol/patrol/proved';
import { TERMINAL } from '../src/arcade/games/palm-patrol/patrol/state';
import { TICKS_PER_SECOND } from '../src/arcade/games/palm-patrol/patrol/tuning';
import { endlessBest } from '../src/arcade/games/palm-patrol/play/best';
import { launcherFor } from '../src/arcade/games/palm-patrol/play/launchers';
import { patrolTerminal } from '../src/arcade/games/palm-patrol/play/words';
import { LAUNCHER_DESIGNS } from '../src/arcade/games/palm-patrol/three/launcher';
import { arcadeDareBank } from '../src/arcade/dares';
import { arcadeLearner, gameProgress, validArcade, type ArcadeSave, type OutfitId } from '../src/arcade/progress';
import { applyArcadeAction, dareMarked } from '../src/arcade/saveAction';
import { starCount, type ArcadeResult, type LevelId } from '../src/arcade/types';
import { selectLearner } from '../src/learn/learners';
import { encodeSave, projectProfile } from '../src/state/profiles';
import { unpack } from '../src/state/saveBits';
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

const fixture = (name: string) => readFileSync(`tests/fixtures/patrol-saves/${name}`, 'utf8');
const programBuild = fixture('program-4.0-5b2dc8dd.json'), familyBuild = fixture('family-3.0.0-28.json');
const AIM_60 = 4032, AIM_70 = 4033;
const OUTFITS: readonly OutfitId[] = ['island', 'sunhat', 'explorer', 'starlight'];
const PALM_STICKERS = ['coconut', 'sun-coral'] as const;

let store: ReturnType<typeof useStore>, root: ReturnType<typeof TestRenderer.create> | undefined;
function Probe() { const s = useStore(); useLayoutEffect(() => { store = s; }, [s]); return null; }
async function open(raw: string) {
  db.raw = raw;
  await act(async () => { root = TestRenderer.create(<StoreProvider><Probe /></StoreProvider>); });
  expect(store.ready).toBe(true);
  expect(store.recovery).toBeNull();
  return store.save;
}
async function close() { await act(async () => { root?.unmount(); root = undefined; }); }
beforeEach(() => { Object.assign(db, { raw: null, preserved: [], writes: 0 }); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); });
afterEach(async () => { await close(); vi.unstubAllGlobals(); });

/** What a child sees of their Palm Patrol progress, with the launcher designs the 3D grove draws from it. */
function seen(save: Save, id: string) {
  const person = arcadeLearner(save.arcade, id), g = gameProgress(person, 'palm-patrol');
  return {
    stars: starCount(g.stars), levels: Object.keys(g.stars).length, best: g.best, outfit: g.outfit, outfits: g.unlockedOutfits,
    design: launcherFor(g.outfit), designs: g.unlockedOutfits.map(launcherFor), stickers: person.stickers.length,
    palm: PALM_STICKERS.filter((s) => person.stickers.includes(s)), chest: person.chest?.level ?? null,
    dares: [AIM_60, AIM_70].filter((slot) => dareMarked(save, id, slot)),
  };
}
/** The saved Palm Patrol progress, exactly as the file holds it. */
const palmOf = (raw: string, id: string) => (JSON.parse(raw) as { arcade: ArcadeSave }).arcade.people[id].games['palm-patrol']!;
const as = (save: Save, id: string): Save => projectProfile(save, selectLearner(save.learning!, id));
/** A finished 3D round, saved the way the Arcade screen saves the board's result. */
function finish(save: Save, id: string, level: LevelId | 'endless', r: ArcadeResult & { helped?: boolean }, round: string, name: string, dare?: number): Save {
  const next = applyArcadeAction(as(save, id), { type: 'finish', game: 'palm-patrol', level, stars: r.cleared ? r.stars : 0, score: r.score, round, name, ...(r.facts ? { facts: r.facts } : {}), ...(dare !== undefined ? { dare, helped: r.helped } : {}) }, { epoch: 1, learner: id }, 1);
  expect(next.arcade, `${round} was saved`).not.toBe(save.arcade);
  return next;
}
const terminal = (round: DareRound) => ({ ...round.terminal, helped: round.result.helped });
/** A short 3D Endless round the bot plays for 20 s and ends with Finish. */
function shortEndless() {
  const seed = provedPatrol.endless.seeds[0], course = courseFor('endless', seed), engine = patrolIn(course);
  let s = botPlay(engine, course, createPatrolIn(course, 'endless', seed, false), { until: (at) => at.tick >= 20 * TICKS_PER_SECOND }).state;
  s = engine.reduce(s, { type: 'finish' });
  for (let i = 0; i < 600 && !TERMINAL.includes(s.phase); i++) s = engine.step(s, { type: 'tick' }, 1 / TICKS_PER_SECOND);
  const r = patrolResult(s)!;
  return { ...patrolTerminal(r, s.caught, patrolAim(s), s.lives.hit), helped: r.helped };
}

describe('a save from an earlier version', () => {
  it('keeps the frozen files byte for byte', () => {
    const sha = (text: string) => createHash('sha256').update(text).digest('hex');
    expect(sha(programBuild)).toBe('e006dcad8d448f73182b50e1daabedc6b19f22980a95cc60c4de8ca6286aa2b5');
    expect(sha(familyBuild)).toBe('32175f4d5101bd3382c5f792d9713cd9a0951969868e395a257b37e0b65bf5bc');
    expect(sha(readFileSync('tests/fixtures/crossing-saves/previous-rules.mjs', 'utf8'))).toBe('43f6a44798364ef9083c71b0d04a2312bc01f471d833f244eeaa5811e0419895');
  });

  it('opens the program/4.0 save with every star, best, launcher design, sticker and dare mark, and writes nothing', async () => {
    const save = await open(programBuild);
    expect(seen(save, 'nova')).toEqual({ stars: 67, levels: 25, best: 5120, outfit: 'explorer', outfits: OUTFITS, design: 'explorer', designs: OUTFITS, stickers: 16, palm: ['coconut', 'sun-coral'], chest: 'w3-8', dares: [AIM_60, AIM_70] });
    expect(seen(save, 'pip')).toEqual({ stars: 43, levels: 16, best: 840, outfit: 'sunhat', outfits: ['island', 'sunhat', 'explorer'], design: 'sunhat', designs: ['island', 'sunhat', 'explorer'], stickers: 2, palm: ['coconut', 'sun-coral'], chest: null, dares: [] });
    expect(seen(save, 'family')).toEqual({ stars: 2, levels: 1, best: 1160, outfit: 'island', outfits: ['island'], design: 'island', designs: ['island'], stickers: 0, palm: [], chest: null, dares: [] });
    for (const id of ['nova', 'pip', 'family']) expect(gameProgress(arcadeLearner(save.arcade, id), 'palm-patrol'), id).toEqual(palmOf(programBuild, id));
    // Pip tried the W1-5 dare and missed it: the attempt is there, with no mark.
    expect(save.profiles!.people.pip.challenge!.recent).toEqual([[504, 0]]);
    // The best the Islander cheers for passing comes from the saved board, with no new field.
    expect(endlessBest(save.arcade!.scores, 'Nova')).toBe(5120);
    expect(endlessBest(save.arcade!.scores, 'Tala')).toBe(1160);
    expect(endlessBest(save.arcade!.scores, 'Pip')).toBeNull();
    expect(db).toEqual({ raw: programBuild, preserved: [], writes: 0 });
    // What the app holds would save back as the very same bytes.
    expect(encodeSave(save)).toBe(programBuild);
  });

  it('upgrades the 3.0.0 family save once with its Arcade progress untouched, then writes nothing', async () => {
    const old = JSON.parse(familyBuild) as { arcade: ArcadeSave }, save = await open(familyBuild);
    expect(seen(save, 'nova')).toEqual({ stars: 71, levels: 25, best: 5640, outfit: 'explorer', outfits: OUTFITS, design: 'explorer', designs: OUTFITS, stickers: 16, palm: ['coconut', 'sun-coral'], chest: 'w3-8', dares: [] });
    expect(seen(save, 'pip')).toEqual({ stars: 45, levels: 16, best: 3200, outfit: 'sunhat', outfits: ['island', 'sunhat', 'explorer'], design: 'sunhat', designs: ['island', 'sunhat', 'explorer'], stickers: 2, palm: ['coconut', 'sun-coral'], chest: null, dares: [] });
    expect(seen(save, 'family')).toEqual({ stars: 2, levels: 1, best: 200, outfit: 'island', outfits: ['island'], design: 'island', designs: ['island'], stickers: 0, palm: [], chest: null, dares: [] });
    for (const id of ['nova', 'pip', 'family']) expect(gameProgress(arcadeLearner(save.arcade, id), 'palm-patrol'), id).toEqual(palmOf(familyBuild, id));
    // 4.0's one envelope upgrade keeps the original first; it changes nothing under Arcade.
    expect(db.preserved).toEqual([familyBuild]);
    expect(db.writes).toBe(1);
    expect(JSON.stringify(JSON.parse(db.raw!).arcade)).toBe(JSON.stringify(old.arcade));
    const settled = db.raw!;
    await close();
    expect(await open(settled)).toEqual(save);
    expect(db).toEqual({ raw: settled, preserved: [familyBuild], writes: 1 });
  });

  it('draws every saved outfit as its own launcher design', () => {
    for (const outfit of OUTFITS) expect(LAUNCHER_DESIGNS[launcherFor(outfit)].id).toBe(outfit);
  });
});

/**
 * The old save after new 3D rounds: a worse round with both marks already held, a round with hearts lost, a shorter
 * Endless, and first marks earned under Helper and under Twin Toss.
 */
function playOn(raw: string) {
  let save = parseSave(raw);
  const w15 = servedSeeds('w1-5'), w34 = servedSeeds('w3-4');
  const lost = heartsRound('w3-4', w34[1], false, 2);
  expect(lost.result).toMatchObject({ cleared: true, stars: 1 });
  save = finish(save, 'nova', 'w3-4', terminal(lost), 'new-1', 'Nova', AIM_70);
  save = finish(save, 'nova', 'w1-5', terminal(botRound('w1-5', w15[2], false)), 'new-2', 'Nova', AIM_60);
  save = finish(save, 'nova', 'endless', shortEndless(), 'new-3', 'Nova');
  const twin = shieldRound('w3-4', w34[0], true);
  expect(twin.twinVolleys).toBeGreaterThan(0);
  save = finish(save, 'pip', 'w3-4', terminal(twin), 'new-4', 'Pip', AIM_70);
  save = finish(save, 'pip', 'w1-5', terminal(provedRound('w1-5', w15[0], true)), 'new-5', 'Pip', AIM_60);
  save = finish(save, 'family', 'w1-5', terminal(provedRound('w1-5', w15[1], true)), 'new-6', 'Family', AIM_60);
  return as(save, 'nova');
}

describe('playing on in the 3D grove from an earlier save', () => {
  it('only ever adds: no star, best, launcher design, sticker or mark is lowered', () => {
    const before = parseSave(programBuild), after = playOn(programBuild);
    // A one-star W3-4 and a shorter Endless leave Nova's stars, best and board row as they were.
    expect(seen(after, 'nova')).toEqual(seen(before, 'nova'));
    expect(gameProgress(arcadeLearner(after.arcade, 'nova'), 'palm-patrol').stars).toEqual(gameProgress(arcadeLearner(before.arcade, 'nova'), 'palm-patrol').stars);
    expect(after.arcade!.scores).toEqual(before.arcade!.scores);
    // Pip earns both marks with Helper on, the second while tossing Twin Toss pairs; a cleared W3-4 is a new level.
    expect(seen(after, 'pip')).toMatchObject({ dares: [AIM_60, AIM_70], outfit: 'sunhat', design: 'sunhat', palm: ['coconut', 'sun-coral'], levels: 17 });
    expect(seen(after, 'pip').stars).toBeGreaterThan(seen(before, 'pip').stars);
    // Both were won with Helper on, so Challenge keeps them as helped (2), never as done alone (5).
    const won = after.profiles!.people.pip.challenge!.banks.find((b) => b[0] === arcadeDareBank['palm-patrol'])!;
    expect(unpack(won[1], 2, 3)!).toEqual([2, 2]);
    // Family earns a first mark in the new grove, with Helper on.
    expect(seen(after, 'family')).toMatchObject({ dares: [AIM_60], design: 'island' });
    for (const id of ['nova', 'pip', 'family']) {
      expect(Object.keys(arcadeLearner(after.arcade, id)), id).toEqual(Object.keys(arcadeLearner(before.arcade, id)));
      expect(Object.keys(gameProgress(arcadeLearner(after.arcade, id), 'palm-patrol')), id).toEqual(Object.keys(palmOf(programBuild, id)));
    }
  });
});

/**
 * The previous version's rules read only Arcade and Challenge, so the rest of a written save is held to the program/4.0
 * save's shape: the same envelope version, the same top-level keys, the settings it started with (Palm Patrol adds none),
 * and no saved session. Returns each difference; none means the envelope is unchanged.
 */
function envelopeProblems(whole: Record<string, unknown>, before: string): string[] {
  const out: string[] = [];
  if (whole.version !== 3) out.push(`envelope version ${String(whole.version)}`);
  const keys = Object.keys(whole).sort(), want = Object.keys(JSON.parse(programBuild)).sort();
  if (keys.join() !== want.join()) out.push(`top-level keys ${keys.join(' ')}`);
  if (JSON.stringify(whole.settings) !== JSON.stringify(JSON.parse(before).settings)) out.push(`settings ${JSON.stringify(whole.settings)}`);
  if (JSON.stringify(whole.sessions) !== '{}') out.push(`sessions ${JSON.stringify(whole.sessions)}`);
  return out;
}

describe('a save written by the new version, read by the previous version\'s own rules', () => {
  const people = (save: Save) => save.learning!.people.map((p) => p.id);
  it.each([['program/4.0', programBuild], ['3.0.0', familyBuild]])('accepts every learner\'s progress from %s, and can play on', async (_name, raw) => {
    const encoded = encodeSave(playOn(encodeSave(await open(raw)))), save = parseSave(encoded);
    // The 3.0.0 save comes back from its one upgrade with its keys in another order, so keys are compared sorted.
    expect(envelopeProblems(JSON.parse(encoded), raw)).toEqual([]);
    expect(previous.validArcade(save.arcade)).toBe(true);
    expect(previous.migrateArcade(save.arcade!)).toBe(save.arcade);
    const catalog = previous.arcadeDareCatalog();
    for (const id of people(save)) {
      const challenge = save.profiles!.people[id].challenge!;
      expect(previous.validChallengeProgress(challenge, id, catalog), id).toBe(true);
      expect([AIM_60, AIM_70].filter((slot) => previous.dareBits(challenge.dares)![slot]), id).toEqual(seen(save, id).dares);
    }
    const next = previous.arcadeTransition(save.arcade, 'nova', { type: 'finish', game: 'palm-patrol', level: 'w4-1', stars: 1, score: 200, round: 'back-again', name: 'Nova' });
    expect(next.people.nova.games['palm-patrol']!.stars).toEqual({ ...gameProgress(arcadeLearner(save.arcade, 'nova'), 'palm-patrol').stars, 'w4-1': 1 });
  });

  it('notices a version bump, a new top-level key, a new setting or a stray session in a written save', async () => {
    const encoded = encodeSave(playOn(encodeSave(await open(programBuild)))), whole = JSON.parse(encoded) as Record<string, unknown>;
    expect(envelopeProblems(whole, programBuild)).toEqual([]);
    expect(envelopeProblems({ ...whole, version: 4 }, programBuild)).toEqual(['envelope version 4']);
    expect(envelopeProblems({ ...whole, patrol: {} }, programBuild)).toHaveLength(1);
    expect(envelopeProblems({ ...whole, settings: { ...(whole.settings as object), palmAim: true } }, programBuild)).toHaveLength(1);
    expect(envelopeProblems({ ...whole, sessions: { 'palm-patrol': { round: 'mid-1' } } }, programBuild)).toHaveLength(1);
  });

  it('would refuse a field those rules don\'t know, and any Palm Patrol round saved mid-play', () => {
    const arcade = JSON.parse(programBuild).arcade;
    expect(previous.validArcade(arcade)).toBe(true);
    expect(previous.validArcade({ ...arcade, patrol: 1 })).toBe(false);
    expect(previous.validArcade({ ...arcade, people: { ...arcade.people, nova: { ...arcade.people.nova, patrol: 1 } } })).toBe(false);
    const midRound = { ...arcade, people: { ...arcade.people, nova: { ...arcade.people.nova, session: { version: 1, game: 'palm-patrol', round: 'mid-1', state: {} } } } };
    expect(previous.validArcade(midRound)).toBe(false);
    expect(validArcade(midRound)).toBe(false);
    arcade.people.nova.games['palm-patrol'].launcher = 'explorer';
    expect(previous.validArcade(arcade)).toBe(false);
  });

  it('has no way to save in the middle of a 3D round: the grove only hands its result to the shared screen', () => {
    for (const dir of ['src/arcade/games/palm-patrol/patrol', 'src/arcade/games/palm-patrol/play', 'src/arcade/games/palm-patrol/three'])
      for (const file of readdirSync(dir)) {
        const text = readFileSync(`${dir}/${file}`, 'utf8');
        expect(text, `${dir}/${file}`).not.toMatch(/state\/(Store|storage|profiles)|saveAction|save-round|useStore/);
      }
  });
});
