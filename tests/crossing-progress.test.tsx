/**
 * p1.06: a child's saved Crab Crossing progress carries over to the 3D crossing. The saves were
 * played by earlier versions' own code (tests/fixtures/crossing-saves/README.md) and open through
 * the app's real Store.
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import React, { createContext, useLayoutEffect } from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as previous from './fixtures/crossing-saves/previous-rules.mjs';
import { inputsOf, proofs } from './helpers/crossing';
import { bumpyRun, carefulRun, played } from './helpers/crossing-player';
import { endlessMarkRow } from '../src/arcade/games/crab-crossing/play/mark';
import { replay } from '../src/arcade/games/crab-crossing/crossing/bot';
import { createCrossing, crossingEngine, crossingResult, type CrossingResult } from '../src/arcade/games/crab-crossing/crossing/engine';
import { crossingLevel } from '../src/arcade/games/crab-crossing/crossing/levels';
import { arcadeLearner, gameProgress, type ArcadeSave } from '../src/arcade/progress';
import { applyArcadeAction, dareMarked } from '../src/arcade/saveAction';
import { starCount, type LevelId } from '../src/arcade/types';
import { selectLearner } from '../src/learn/learners';
import { encodeSave, projectProfile } from '../src/state/profiles';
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

const fixture = (name: string) => readFileSync(`tests/fixtures/crossing-saves/${name}`, 'utf8');
const testBuild = fixture('test-4.0.0-21.json'), familyBuild = fixture('family-3.0.0-28.json');
const CLEAN_1 = 4024, CLEAN_2 = 4025, OUTFITS = ['island', 'sunhat', 'explorer', 'starlight'];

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

/** What a child sees of their Crab Crossing progress. */
function seen(save: Save, id: string) {
  const person = arcadeLearner(save.arcade, id), g = gameProgress(person, 'crab-crossing');
  return { stars: starCount(g.stars), levels: Object.keys(g.stars).length, best: g.best, outfit: g.outfit, outfits: g.unlockedOutfits, stickers: person.stickers.length, chest: person.chest?.level ?? null, dares: [CLEAN_1, CLEAN_2].filter((slot) => dareMarked(save, id, slot)) };
}
const as = (save: Save, id: string): Save => projectProfile(save, selectLearner(save.learning!, id));
/** A finished round of the new game, saved the way the Arcade screen saves it. */
function finish(save: Save, id: string, level: LevelId | 'endless', r: CrossingResult, round: string, name: string, dare?: number): Save {
  const next = applyArcadeAction(as(save, id), { type: 'finish', game: 'crab-crossing', level, stars: r.cleared ? r.stars : 0, score: r.score, round, name, facts: r.facts, ...(dare !== undefined ? { dare, helped: r.helped } : {}) }, { epoch: 1, learner: id }, 1);
  expect(next.arcade, `${round} was saved`).not.toBe(save.arcade);
  return next;
}

describe('a save from an earlier version', () => {
  it('keeps the frozen files byte for byte', () => {
    const sha = (text: string) => createHash('sha256').update(text).digest('hex');
    expect(sha(testBuild)).toBe('37090c186d3f712a9d0ae4b6387c35f391341ee865294da33acca5ac860ff2c6');
    expect(sha(familyBuild)).toBe('1145f88910d8a1371b585fb77f4310d62a206df64eb5c05c6b3361ad5435f1a3');
    expect(sha(fixture('previous-rules.mjs'))).toBe('43f6a44798364ef9083c71b0d04a2312bc01f471d833f244eeaa5811e0419895');
  });

  it('opens the last test build\'s save with every star, best, outfit, sticker and dare mark, and writes nothing', async () => {
    const save = await open(testBuild);
    expect(seen(save, 'nova')).toEqual({ stars: 74, levels: 25, best: 1700, outfit: 'explorer', outfits: OUTFITS, stickers: 16, chest: 'w3-1', dares: [CLEAN_1, CLEAN_2] });
    expect(seen(save, 'pip')).toEqual({ stars: 25, levels: 9, best: 200, outfit: 'sunhat', outfits: ['island', 'sunhat'], stickers: 0, chest: null, dares: [CLEAN_1] });
    expect(seen(save, 'family')).toEqual({ stars: 2, levels: 1, best: 300, outfit: 'island', outfits: ['island'], stickers: 0, chest: null, dares: [] });
    // The best row marked in Endless comes from the saved score, with no new field.
    expect(endlessMarkRow(save.arcade!.scores, 'Nova')).toBe(170);
    expect(endlessMarkRow(save.arcade!.scores, 'Tala')).toBe(30);
    expect(endlessMarkRow(save.arcade!.scores, 'Pip')).toBeNull();
    expect(db).toEqual({ raw: testBuild, preserved: [], writes: 0 });
    // What the app holds would save back as the very same bytes.
    expect(encodeSave(save)).toBe(testBuild);
  });

  it('upgrades the 3.0.0 family save once with its Arcade progress untouched, then writes nothing', async () => {
    const old = JSON.parse(familyBuild) as { arcade: ArcadeSave }, save = await open(familyBuild);
    expect(seen(save, 'nova')).toEqual({ stars: 71, levels: 24, best: 1700, outfit: 'explorer', outfits: OUTFITS, stickers: 16, chest: 'w3-1', dares: [] });
    expect(seen(save, 'pip')).toEqual({ stars: 22, levels: 8, best: 200, outfit: 'sunhat', outfits: ['island', 'sunhat'], stickers: 0, chest: null, dares: [] });
    expect(seen(save, 'family')).toEqual({ stars: 2, levels: 1, best: 200, outfit: 'island', outfits: ['island'], stickers: 0, chest: null, dares: [] });
    // 4.0's one envelope upgrade keeps the original first; it changes nothing under Arcade.
    expect(db.preserved).toEqual([familyBuild]);
    expect(db.writes).toBe(1);
    expect(JSON.stringify(JSON.parse(db.raw!).arcade)).toBe(JSON.stringify(old.arcade));
    const settled = db.raw!;
    await close();
    expect(await open(settled)).toEqual(save);
    expect(db).toEqual({ raw: settled, preserved: [familyBuild], writes: 1 });
  });
});

/** The proving bot's own W1-1 round: no bump and every shell it needs. */
function perfectW1() {
  const level = crossingLevel('w1-1')!, seed = level.seeds[0];
  return crossingResult(replay({ step: crossingEngine.step!, reduce: crossingEngine.reduce }, createCrossing(level, seed), inputsOf(proofs.levels['w1-1'][seed].off)))!;
}
/** The old save after new rounds: a better one, a worse one, a missed dare, a shorter Endless and a first dare. */
function playOn(raw: string) {
  let save = parseSave(raw);
  const missed = crossingResult(bumpyRun('w2-2'))!;
  expect(missed).toMatchObject({ cleared: true, stars: 1, facts: { clean: 0 } });
  save = finish(save, 'nova', 'w1-1', perfectW1(), 'new-1', 'Nova');
  save = finish(save, 'nova', 'endless', played('endless', { helper: false, rows: 24 }), 'new-2', 'Nova');
  save = finish(save, 'nova', 'w2-2', missed, 'new-3', 'Nova', CLEAN_1);
  save = finish(save, 'pip', 'w1-2', played('w1-2', { helper: true, bumpAfter: 5 }), 'new-4', 'Pip');
  save = finish(save, 'family', 'w2-2', played('w2-2', { helper: true, bumpAfter: 15 }), 'new-5', 'Family', CLEAN_1);
  return as(save, 'nova');
}

describe('playing on from an earlier save', () => {
  it('only ever adds: no star, best, outfit, sticker or mark is lowered', () => {
    const before = parseSave(testBuild), after = playOn(testBuild);
    // W1-1 goes from 2 stars to the new game's 3. A shorter Endless and a missed dare change nothing.
    expect(gameProgress(arcadeLearner(before.arcade, 'nova'), 'crab-crossing').stars['w1-1']).toBe(2);
    expect(gameProgress(arcadeLearner(after.arcade, 'nova'), 'crab-crossing').stars['w1-1']).toBe(3);
    expect(seen(after, 'nova')).toEqual({ ...seen(before, 'nova'), stars: 75 });
    expect(after.arcade!.scores).toEqual(before.arcade!.scores);
    // Two stars on W1-2 leave the three already there; its longer distance does beat Pip's old best of 200, and
    // a finished level offers a sticker chest, as always.
    expect(carefulRun('w1-2', { helper: true, bumpAfter: 5 }).lives.hit).toBe(1);
    expect(seen(after, 'pip')).toEqual({ ...seen(before, 'pip'), best: played('w1-2', { helper: true, bumpAfter: 5 }).score, chest: 'w1-2' });
    // Family earns a first mark in the new game, with Helper on and a bump on the way.
    expect(seen(after, 'family')).toMatchObject({ levels: 2, dares: [CLEAN_1] });
    for (const id of ['nova', 'pip', 'family']) expect(Object.keys(arcadeLearner(after.arcade, id))).toEqual(Object.keys(arcadeLearner(before.arcade, id)));
  });
});

describe('a save written by the new version, read by the previous version\'s own rules', () => {
  const people = (save: Save) => save.learning!.people.map((p) => p.id);
  it.each([['the last test build', testBuild], ['3.0.0', familyBuild]])('accepts every learner\'s progress from %s, and can play on', async (_name, raw) => {
    const encoded = encodeSave(playOn(encodeSave(await open(raw)))), save = parseSave(encoded);
    if (process.env.CROSSING_NEW_SAVE && raw === testBuild) writeFileSync(process.env.CROSSING_NEW_SAVE, encoded);
    expect(previous.validArcade(save.arcade)).toBe(true);
    expect(previous.migrateArcade(save.arcade!)).toBe(save.arcade);
    const catalog = previous.arcadeDareCatalog();
    for (const id of people(save)) {
      const challenge = save.profiles!.people[id].challenge!;
      expect(previous.validChallengeProgress(challenge, id, catalog), id).toBe(true);
      expect([CLEAN_1, CLEAN_2].filter((slot) => previous.dareBits(challenge.dares)![slot])).toEqual(seen(save, id).dares);
    }
    const next = previous.arcadeTransition(save.arcade, 'nova', { type: 'finish', game: 'crab-crossing', level: 'w4-1', stars: 1, score: 200, round: 'back-again', name: 'Nova' });
    expect(next.people.nova.games['crab-crossing']!.stars).toEqual({ ...gameProgress(arcadeLearner(save.arcade, 'nova'), 'crab-crossing').stars, 'w4-1': 1 });
  });
  it('would refuse a save with a field those rules don\'t know', () => {
    const arcade = JSON.parse(testBuild).arcade;
    expect(previous.validArcade(arcade)).toBe(true);
    expect(previous.validArcade({ ...arcade, crossing: 1 })).toBe(false);
    arcade.people.nova.games['crab-crossing'].rows = 170;
    expect(previous.validArcade(arcade)).toBe(false);
  });
});
