/**
 * p1.05: a child's saved Rail Parade progress carries over to the 3D garden (spec: Score and saves).
 * The saves were played by earlier versions' own code (tests/fixtures/rail-saves/README.md) and open
 * through the app's real Store. New rounds only ever add, Endless never awards level stars, a round
 * counts as independent only when Helper was off, and what the new version writes still loads in the
 * previous version, checked with that build's own save rules.
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import React, { createContext, useLayoutEffect } from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as previous from './fixtures/crossing-saves/previous-rules.mjs';
import { arcadeDareBank } from '../src/arcade/dares';
import * as old from '../src/arcade/games/rail-parade/engine';
import { botPlay } from '../src/arcade/games/rail-parade/parade/bot';
import { createParade, paradeBumps, paradeIn, paradeResult, type ParadeResult, type ParadeState } from '../src/arcade/games/rail-parade/parade/engine';
import { ENDLESS_GARDEN, endlessSeeds, type ParadeLevel } from '../src/arcade/games/rail-parade/parade/levels';
import { proveLevelRun, regroupAfter } from '../src/arcade/games/rail-parade/parade/prove';
import { RAIL_3D, rail3DLevel } from '../src/arcade/games/rail-parade/play/choose';
import { paradeTerminal } from '../src/arcade/games/rail-parade/play/words';
import { arcadeLearner, arcadeTransition, gameProgress, type ArcadeSave } from '../src/arcade/progress';
import { applyArcadeAction, dareMarked } from '../src/arcade/saveAction';
import { validTerminalResult } from '../src/arcade/terminal';
import { starCount, worldIds, type LevelId, type WorldId } from '../src/arcade/types';
import { selectLearner } from '../src/learn/learners';
import { progressFor } from '../src/state/challengeDrafts';
import { unpack } from '../src/state/saveBits';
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

const fixture = (name: string) => readFileSync(`tests/fixtures/rail-saves/${name}`, 'utf8');
const testBuild = fixture('test-4.0.0-21.json'), familyBuild = fixture('family-3.0.0-28.json');
const SIX = 4016, TWELVE = 4017, OUTFITS = ['island', 'sunhat', 'explorer', 'starlight'];

/** Every world of the new game, as the switch-on PR will set it. */
const ALL: (WorldId | 'endless')[] = [...worldIds.filter((w) => w !== 'learn'), 'endless'];
const served = RAIL_3D as Set<WorldId | 'endless'>;
const switchOn = (worlds: (WorldId | 'endless')[]) => { served.clear(); for (const w of worlds) served.add(w); };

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
afterEach(async () => { await close(); vi.unstubAllGlobals(); served.clear(); });

const rail = (save: Save, id: string) => gameProgress(arcadeLearner(save.arcade, id), 'rail-parade');
/** What a child sees of their Rail Parade progress. */
function seen(save: Save, id: string) {
  const person = arcadeLearner(save.arcade, id), g = rail(save, id);
  return { stars: starCount(g.stars), levels: Object.keys(g.stars).length, best: g.best, outfit: g.outfit, outfits: g.unlockedOutfits, stickers: person.stickers.filter((s) => s === 'tiny-rail' || s === 'island-flower').sort(), chest: person.chest?.level ?? null, dares: [SIX, TWELVE].filter((slot) => dareMarked(save, id, slot)) };
}
const as = (save: Save, id: string): Save => projectProfile(save, selectLearner(save.learning!, id));
/** The Challenge record of a dare's attempts: 2 is helped, 5 is independent (src/state/challenge.ts). */
function attempt(save: Save, id: string, slot: number) {
  const row = progressFor(save, id)?.banks.find((b) => b[0] === arcadeDareBank['rail-parade']);
  return row ? unpack(row[1], 2, 3)![slot - SIX] : 0;
}

/** A finished round of the 3D garden, saved the way the Arcade screen saves the board's result. */
type Played = { r: ParadeResult; collected: number; bumps: number };
const played = (s: ParadeState): Played => ({ r: paradeResult(s)!, collected: s.collected, bumps: paradeBumps(s) });
function finish(save: Save, id: string, level: LevelId | 'endless', { r, collected, bumps }: Played, round: string, name: string, dare?: number): Save {
  const t = paradeTerminal(r, collected, bumps);
  expect(validTerminalResult(t)).toBe(true);
  const next = applyArcadeAction(as(save, id), { type: 'finish', game: 'rail-parade', level, stars: t.cleared ? t.stars : 0, score: t.score, round, name, facts: t.facts, ...(dare !== undefined ? { dare, helped: t.helped } : {}) }, { epoch: 1, learner: id }, 1);
  expect(next.arcade, `${round} was saved`).not.toBe(save.arcade);
  return next;
}
/** The served level once its world is switched on. */
function level(id: LevelId): ParadeLevel {
  const l = rail3DLevel(old.railLevel(id));
  expect(l, `${id} is switched on`).not.toBeNull();
  return l!;
}
/** The bot's round with no bump. `helperOnce`: Helper is switched on before the first swipe and off again. */
function clean(id: LevelId, helper = false, helperOnce = false) {
  const l = level(id), engine = paradeIn(l, l.id);
  let s = createParade(l, l.seeds[0], helper);
  if (helperOnce) s = engine.reduce(engine.reduce(s, { type: 'helper', value: true }), { type: 'helper', value: false });
  const run = helperOnce ? botPlay(engine, l, s, { chicks: l.target }) : proveLevelRun(l, l.seeds[0], helper);
  expect(run.ok, run.reason).toBe(true);
  return played(run.state);
}
/** The bot's round with one real bump once `chicks` are gathered, finished from the regroup. */
function bumped(id: LevelId, chicks: number, helper = false) {
  const l = level(id), proof = proveLevelRun(l, l.seeds[0], helper);
  const from = regroupAfter(l, createParade(l, l.seeds[0], helper), proof.inputs, chicks);
  if (from.kind !== 'regroup') throw new Error(`no regroup at ${chicks}`);
  const run = botPlay(paradeIn(l, l.id), l, from.state, { chicks: l.target });
  expect(run.ok, run.reason).toBe(true);
  return played(run.state);
}
/** Endless: `chicks` gathered with no bump, then Finish. */
function endless(chicks: number) {
  const engine = paradeIn(ENDLESS_GARDEN, 'endless'), run = botPlay(engine, ENDLESS_GARDEN, createParade('endless', endlessSeeds[0], false), { chicks });
  expect(run.ok, run.reason).toBe(true);
  return played(engine.reduce(run.state, { type: 'finish' }));
}

describe('a save from an earlier version', () => {
  it('keeps the frozen files byte for byte', () => {
    const sha = (text: string) => createHash('sha256').update(text).digest('hex');
    expect(sha(testBuild)).toBe('0e33eb81cfe28c9802fcb198771a59356cca423159b5afd4012e0e7004bd225e');
    expect(sha(familyBuild)).toBe('1fef847d825d7b4a7babf87b5d6b5f7c28b26bce768b75eff0bd30627720e56f');
    expect(sha(readFileSync('tests/fixtures/crossing-saves/previous-rules.mjs', 'utf8'))).toBe('43f6a44798364ef9083c71b0d04a2312bc01f471d833f244eeaa5811e0419895');
  });

  it.each([['empty', []], ['on for every world', ALL]] as const)('opens the last test build\'s save, with the switch %s, with every star, best, outfit, sticker and dare mark, and writes nothing', async (_name, worlds) => {
    switchOn([...worlds]);
    const save = await open(testBuild);
    expect(seen(save, 'nova')).toEqual({ stars: 98, levels: 33, best: 1200, outfit: 'explorer', outfits: OUTFITS, stickers: ['island-flower', 'tiny-rail'], chest: 'w3-1', dares: [SIX, TWELVE] });
    expect(seen(save, 'pip')).toEqual({ stars: 22, levels: 8, best: 360, outfit: 'sunhat', outfits: ['island', 'sunhat'], stickers: [], chest: null, dares: [SIX] });
    expect(seen(save, 'family')).toEqual({ stars: 2, levels: 1, best: 240, outfit: 'island', outfits: ['island'], stickers: [], chest: null, dares: [] });
    expect(rail(save, 'nova').stars['w1-1']).toBe(2);
    expect(save.arcade!.scores).toEqual([{ game: 'rail-parade', name: 'Nova', score: 1200 }, { game: 'rail-parade', name: 'Tala', score: 160 }]);
    expect(db).toEqual({ raw: testBuild, preserved: [], writes: 0 });
    // What the app holds would save back as the very same bytes.
    expect(encodeSave(save)).toBe(testBuild);
  });

  it.each([['empty', []], ['on for every world', ALL]] as const)('upgrades the 3.0.0 family save once, with the switch %s, with its Arcade progress untouched, then writes nothing', async (_name, worlds) => {
    switchOn([...worlds]);
    const before = JSON.parse(familyBuild) as { arcade: ArcadeSave }, save = await open(familyBuild);
    expect(seen(save, 'nova')).toEqual({ stars: 98, levels: 33, best: 1200, outfit: 'explorer', outfits: OUTFITS, stickers: ['island-flower', 'tiny-rail'], chest: 'w3-1', dares: [] });
    expect(seen(save, 'pip')).toEqual({ stars: 22, levels: 8, best: 360, outfit: 'sunhat', outfits: ['island', 'sunhat'], stickers: [], chest: null, dares: [] });
    expect(seen(save, 'family')).toEqual({ stars: 2, levels: 1, best: 240, outfit: 'island', outfits: ['island'], stickers: [], chest: null, dares: [] });
    // 4.0's one envelope upgrade keeps the original first; it changes nothing under Arcade.
    expect(db.preserved).toEqual([familyBuild]);
    expect(db.writes).toBe(1);
    expect(JSON.stringify(JSON.parse(db.raw!).arcade)).toBe(JSON.stringify(before.arcade));
    const settled = db.raw!;
    await close();
    expect(await open(settled)).toEqual(save);
    expect(db).toEqual({ raw: settled, preserved: [familyBuild], writes: 1 });
  });
});

/**
 * The old save after new rounds in the 3D garden: a better W1-1, a shorter Endless, a missed dare
 * on a level whose mark is kept, Pip's first 12-in-a-row with Helper on, a much longer Endless for
 * Pip, and Family's first 6-in-a-row with a bump and no Helper.
 */
function playOn(raw: string) {
  switchOn(ALL);
  let save = parseSave(raw);
  const w11 = clean('w1-1'), short = endless(5), missed = bumped('w1-5', 3), twelve = clean('w4-3', true), long = endless(60), six = bumped('w1-5', 0);
  expect(w11.r).toMatchObject({ cleared: true, stars: 3, helped: false });
  expect(short.r).toMatchObject({ cleared: false, stars: 0, score: 200, helped: false, end: 'finish' });
  expect(missed.r).toMatchObject({ cleared: true, stars: 2, facts: { streak: 5 } });
  expect(twelve.r).toMatchObject({ cleared: true, stars: 3, helped: true, facts: { streak: 16 } });
  // The parade stops growing at 40, and the score does not: 40 points a chick.
  expect(long.r).toMatchObject({ cleared: false, stars: 0, score: 2400, end: 'finish' });
  expect(six.r).toMatchObject({ cleared: true, stars: 2, helped: false, facts: { streak: 8 } });
  save = finish(save, 'nova', 'w1-1', w11, 'new-1', 'Nova');
  save = finish(save, 'nova', 'endless', short, 'new-2', 'Nova');
  save = finish(save, 'nova', 'w1-5', missed, 'new-3', 'Nova', SIX);
  save = finish(save, 'pip', 'w4-3', twelve, 'new-4', 'Pip', TWELVE);
  save = finish(save, 'pip', 'endless', long, 'new-5', 'Pip');
  save = finish(save, 'family', 'w1-5', six, 'new-6', 'Family', SIX);
  return as(save, 'nova');
}

describe('playing on in the 3D garden from an earlier save', () => {
  it('only ever adds: no star, best, outfit, sticker or mark is lowered, and Endless awards no stars', () => {
    const before = parseSave(testBuild), after = playOn(testBuild);
    // W1-1 goes from 2 stars to 3. A shorter Endless and a missed dare change nothing for Nova.
    expect(rail(after, 'nova').stars['w1-1']).toBe(3);
    expect(seen(after, 'nova')).toEqual({ ...seen(before, 'nova'), stars: 99 });
    expect(rail(after, 'nova').stars).toEqual({ ...rail(before, 'nova').stars, 'w1-1': 3 });
    // Pip: a new level with its sticker chest, the first 12-in-a-row, and a far longer Endless that only raises the best.
    expect(seen(after, 'pip')).toEqual({ ...seen(before, 'pip'), stars: 25, levels: 9, best: 2400, chest: 'w4-3', dares: [SIX, TWELVE] });
    expect(rail(after, 'pip').stars).toEqual({ ...rail(before, 'pip').stars, 'w4-3': 3 });
    // Family: 2 stars and the first 6-in-a-row on a new level, whose 8 chicks raise the best from 240 to 320.
    expect(seen(after, 'family')).toEqual({ ...seen(before, 'family'), stars: 4, levels: 2, best: 320, chest: 'w1-5', dares: [SIX] });
    expect(after.arcade!.scores).toEqual([{ game: 'rail-parade', name: 'Pip', score: 2400 }, ...before.arcade!.scores]);
    for (const id of ['nova', 'pip', 'family']) {
      expect(Object.keys(arcadeLearner(after.arcade, id)).sort()).toEqual(Object.keys(arcadeLearner(before.arcade, id)).sort());
      expect(Object.keys(rail(after, id)).sort()).toEqual(Object.keys(rail(before, id)).sort());
    }
    expect(Object.keys(after.arcade!).sort()).toEqual(Object.keys(before.arcade!).sort());
  });

  it('counts a dare round as independent only when Helper was never on, whatever the stars', () => {
    const after = playOn(testBuild);
    // Two stars after a bump, Helper off: independent. The old board would have called this helped.
    expect(attempt(after, 'family', SIX)).toBe(5);
    // Three stars with Helper on: helped.
    expect(attempt(after, 'pip', TWELVE)).toBe(2);
    // Helper on before the first swipe and off again: the round stays helped, even at three stars.
    const once = clean('w1-5', false, true);
    expect(once.r).toMatchObject({ cleared: true, stars: 3, helped: true });
    const save = finish(parseSave(testBuild), 'family', 'w1-5', once, 'new-7', 'Family', SIX);
    expect(attempt(save, 'family', SIX)).toBe(2);
    expect(dareMarked(save, 'family', SIX)).toBe(true);
  });

  it('keeps no round in the middle: Rail Parade has no saved session', () => {
    switchOn(ALL);
    const save = parseSave(testBuild), arcade = save.arcade!;
    const state = createParade(level('w1-1'), level('w1-1').seeds[0], false);
    expect(arcadeTransition(arcade, 'nova', { type: 'save-round', session: { version: 1, game: 'rail-parade', round: 'mid-1', state } as never })).toBe(arcade);
    for (const f of ['play/Board.tsx', 'play/controller.ts']) expect(readFileSync(`src/arcade/games/rail-parade/${f}`, 'utf8'), f).not.toMatch(/save-round|onSaveReef|storage/);
  });

  it('serves rules version 3 on switched-on levels and keeps 2 on the rest', () => {
    switchOn(['w1', 'endless']);
    expect(rail3DLevel(old.railLevel('w1-5'))!.rulesVersion).toBe(3);
    expect(rail3DLevel(old.railLevel('w4-3'))).toBeNull();
    expect(old.railLevel('w4-3').rulesVersion).toBe(2);
  });
});

describe('a save written by the new version, read by the previous version\'s own rules', () => {
  const people = (save: Save) => save.learning!.people.map((p) => p.id);
  it.each([['the last test build', testBuild], ['3.0.0', familyBuild]])('accepts every learner\'s progress from %s, and can play on', async (_name, raw) => {
    const encoded = encodeSave(playOn(encodeSave(await open(raw)))), save = parseSave(encoded);
    if (process.env.RAIL_NEW_SAVE && raw === testBuild) writeFileSync(process.env.RAIL_NEW_SAVE, encoded);
    expect(previous.validArcade(save.arcade)).toBe(true);
    expect(previous.migrateArcade(save.arcade!)).toBe(save.arcade);
    const catalog = previous.arcadeDareCatalog();
    for (const id of people(save)) {
      const challenge = save.profiles!.people[id].challenge!;
      expect(previous.validChallengeProgress(challenge, id, catalog), id).toBe(true);
      expect([SIX, TWELVE].filter((slot) => previous.dareBits(challenge.dares)![slot])).toEqual(seen(save, id).dares);
    }
    const next = previous.arcadeTransition(save.arcade, 'nova', { type: 'finish', game: 'rail-parade', level: 'w5-1', stars: 1, score: 360, round: 'back-again', name: 'Nova' });
    expect(next.people.nova.games['rail-parade']!.stars).toEqual({ ...rail(save, 'nova').stars, 'w5-1': 1 });
  });

  it('would refuse a save with a field those rules don\'t know', () => {
    const arcade = JSON.parse(testBuild).arcade;
    expect(previous.validArcade(arcade)).toBe(true);
    expect(previous.validArcade({ ...arcade, parade: 1 })).toBe(false);
    arcade.people.nova.games['rail-parade'].bumps = 1;
    expect(previous.validArcade(arcade)).toBe(false);
  });
});
