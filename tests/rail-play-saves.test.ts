/**
 * p1.03: saves from the 3D parade (spec: Score and saves, Risk). A switched-on round saves through
 * the very same finish action as the old board, with no new field, and the save it leaves still
 * loads in the previous version: checked with the save rules of the last test build
 * (tests/fixtures/crossing-saves/previous-rules.mjs), from that build's own save.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as previous from './fixtures/crossing-saves/previous-rules.mjs';
import { daresFor, dareMet } from '../src/arcade/dares';
import { paradeResult, type ParadeResult } from '../src/arcade/games/rail-parade/parade/engine';
import { paradeLevel } from '../src/arcade/games/rail-parade/parade/levels';
import { proveLevelRun } from '../src/arcade/games/rail-parade/parade/prove';
import { paradeTerminal } from '../src/arcade/games/rail-parade/play/words';
import { arcadeLearner, gameProgress } from '../src/arcade/progress';
import { applyArcadeAction, dareMarked } from '../src/arcade/saveAction';
import { validTerminalResult } from '../src/arcade/terminal';
import { starCount, type LevelId } from '../src/arcade/types';
import { selectLearner } from '../src/learn/learners';
import { encodeSave, projectProfile } from '../src/state/profiles';
import { parseSave, type Save } from '../src/state/validation';

const testBuild = readFileSync('tests/fixtures/crossing-saves/test-4.0.0-21.json', 'utf8');
const DARE = daresFor('rail-parade', 'w1-5')[0];
const as = (save: Save, id: string): Save => projectProfile(save, selectLearner(save.learning!, id));

/** A finished round saved the way the Arcade screen saves it: stars, score, name, facts, and helped with a dare. */
function finish(save: Save, id: string, level: LevelId | 'endless', r: { cleared: boolean; stars: number; score: number; facts?: Record<string, number>; helped?: boolean }, round: string, name: string, dare?: number): Save {
  const next = applyArcadeAction(as(save, id), { type: 'finish', game: 'rail-parade', level, stars: r.cleared ? r.stars : 0, score: r.score, round, name, ...(r.facts ? { facts: r.facts } : {}), ...(dare !== undefined ? { dare, helped: !!r.helped } : {}) } as never, { epoch: 1, learner: id }, 1);
  expect(next.arcade, `${round} was saved`).not.toBe(save.arcade);
  return next;
}
/** The bot's own clear of a World 1 level in the 3D parade, as the board hands it to the app. */
function cleared(id: LevelId, helper = false) {
  const level = paradeLevel(id)!, run = proveLevelRun(level, level.seeds[0], helper);
  expect(run.ok, run.reason).toBe(true);
  const r = paradeResult(run.state) as ParadeResult;
  const t = paradeTerminal(r, run.state.collected, run.state.lives.hit);
  expect(validTerminalResult(t)).toBe(true);
  return t;
}
const rail = (save: Save, id: string) => gameProgress(arcadeLearner(save.arcade, id), 'rail-parade');

describe('a save from the 3D parade', () => {
  it('adds no field: a 3D round saves the same shape as a round of the old board', () => {
    const start = parseSave(testBuild);
    // The old board's rounds first: what an earlier version leaves for Rail Parade.
    let old = finish(start, 'nova', 'w1-1', { cleared: true, stars: 2, score: 240 }, 'old-1', 'Nova');
    old = finish(old, 'nova', 'endless', { cleared: false, stars: 0, score: 400 }, 'old-2', 'Nova');
    const oldShape = { arcade: Object.keys(old.arcade!), person: Object.keys(arcadeLearner(old.arcade, 'nova')), game: Object.keys(rail(old, 'nova')).sort() };

    const w11 = cleared('w1-1'), w15 = cleared('w1-5');
    expect(w11).toMatchObject({ cleared: true, stars: 3, helped: false });
    expect(dareMet(DARE, w15.cleared, w15.facts)).toBe(true);
    let save = finish(old, 'nova', 'w1-1', w11, 'new-1', 'Nova');
    save = finish(save, 'nova', 'w1-5', w15, 'new-2', 'Nova', DARE.slot);
    save = finish(save, 'nova', 'endless', { cleared: false, stars: 0, score: 280, facts: { streak: 7 }, helped: false }, 'new-3', 'Nova');
    save = finish(save, 'pip', 'w1-2', cleared('w1-2', true), 'new-4', 'Pip');
    expect(Object.keys(save.arcade!)).toEqual(oldShape.arcade);
    expect(Object.keys(arcadeLearner(save.arcade, 'nova'))).toEqual(oldShape.person);
    expect(Object.keys(rail(save, 'nova')).sort()).toEqual(oldShape.game);
    for (const id of ['pip', 'family']) expect(Object.keys(arcadeLearner(save.arcade, id)).sort()).toEqual(Object.keys(arcadeLearner(start.arcade, id)).sort());

    // Only ever adds: W1-1 goes from 2 stars to 3; the lower Endless score leaves the best as it was.
    expect(rail(save, 'nova').stars).toMatchObject({ 'w1-1': 3, 'w1-5': w15.stars });
    expect(rail(save, 'nova').best).toBe(400);
    expect(starCount(rail(save, 'nova').stars)).toBe(3 + w15.stars);
    expect(rail(save, 'nova').outfit).toBe(rail(old, 'nova').outfit);
    expect(dareMarked(save, 'nova', DARE.slot)).toBe(true);
    // Crab Crossing's progress is untouched.
    expect(arcadeLearner(save.arcade, 'nova').games['crab-crossing']).toEqual(arcadeLearner(start.arcade, 'nova').games['crab-crossing']);
  });

  it('loads in the previous version, which can play on from it', () => {
    let save = parseSave(testBuild);
    save = finish(save, 'nova', 'w1-1', cleared('w1-1'), 'new-1', 'Nova');
    const w15 = cleared('w1-5');
    save = finish(save, 'family', 'w1-5', w15, 'new-2', 'Family', DARE.slot);
    save = finish(save, 'nova', 'endless', { cleared: false, stars: 0, score: 520, facts: { streak: 13 }, helped: true }, 'new-3', 'Nova');
    const reread = parseSave(encodeSave(as(save, 'nova')));
    expect(previous.validArcade(reread.arcade)).toBe(true);
    expect(previous.migrateArcade(reread.arcade!)).toBe(reread.arcade);
    const catalog = previous.arcadeDareCatalog();
    for (const id of reread.learning!.people.map((p) => p.id)) {
      const challenge = reread.profiles!.people[id].challenge!;
      expect(previous.validChallengeProgress(challenge, id, catalog), id).toBe(true);
      expect(!!previous.dareBits(challenge.dares)![DARE.slot], id).toBe(id === 'family');
    }
    const next = previous.arcadeTransition(reread.arcade, 'nova', { type: 'finish', game: 'rail-parade', level: 'w2-1', stars: 1, score: 360, round: 'back-again', name: 'Nova' });
    expect(next.people.nova.games['rail-parade']!.stars).toEqual({ ...rail(reread, 'nova').stars, 'w2-1': 1 });
  });
});
