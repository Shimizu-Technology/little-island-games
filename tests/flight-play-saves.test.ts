/**
 * p2.04 (issue #188): saves from the new flight (spec: "Score and saves", Risk, "Writes that can't
 * happen"). A switched-on flight saves through the very same finish action as the old one, with no
 * new field, and the save it leaves still loads in the previous version: checked with the save rules
 * of the last test build (tests/fixtures/crossing-saves/previous-rules.mjs), from that build's own save.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as previous from './fixtures/crossing-saves/previous-rules.mjs';
import { daresFor, dareMet } from '../src/arcade/dares';
import { courseFor } from '../src/arcade/games/fruit-bat-flight/flight/course';
import { fly } from '../src/arcade/games/fruit-bat-flight/flight/bot';
import { engineOn } from '../src/arcade/games/fruit-bat-flight/flight/prove';
import { flightLevel } from '../src/arcade/games/fruit-bat-flight/flight/levels';
import { flightTerminal } from '../src/arcade/games/fruit-bat-flight/play/words';
import { arcadeLearner, gameProgress } from '../src/arcade/progress';
import { applyArcadeAction, dareMarked } from '../src/arcade/saveAction';
import { validTerminalResult } from '../src/arcade/terminal';
import { starCount, type ArcadeResult, type LevelId } from '../src/arcade/types';
import { selectLearner } from '../src/learn/learners';
import { encodeSave, projectProfile } from '../src/state/profiles';
import { parseSave, type Save } from '../src/state/validation';

const testBuild = readFileSync('tests/fixtures/crossing-saves/test-4.0.0-21.json', 'utf8');
const DARE = daresFor('fruit-bat-flight', 'w1-6')[0];
const as = (save: Save, id: string): Save => projectProfile(save, selectLearner(save.learning!, id));
/** A made-up player name for the family board. */
const NAME = 'Starling';

/** A finished round saved the way the Arcade screen saves it. */
function finish(save: Save, id: string, level: LevelId | 'endless', r: ArcadeResult & { helped?: boolean }, round: string, dare?: number): Save {
  const next = applyArcadeAction(as(save, id), { type: 'finish', game: 'fruit-bat-flight', level, stars: r.cleared ? r.stars : 0, score: r.score, round, name: NAME, ...(r.facts ? { facts: r.facts } : {}), ...(dare !== undefined ? { dare, helped: !!r.helped } : {}) } as never, { epoch: 1, learner: id }, 1);
  expect(next.arcade, `${round} was saved`).not.toBe(save.arcade);
  return next;
}
/** The bot's own flight through a World 1 level, as the board hands it to the app. */
function flown(id: LevelId, helper = false): ArcadeResult & { helped: boolean } {
  const level = flightLevel(id)!, seed = level.seeds[0], e = engineOn(courseFor(level, seed), level);
  const { state } = fly(e.engine, e.create(seed, helper));
  const r = e.result(state)!;
  expect(r.cleared, `${id} cleared`).toBe(true);
  const t = flightTerminal(r);
  expect(validTerminalResult(t)).toBe(true);
  expect(validTerminalResult({ ...t, helped: r.helped })).toBe(true);
  return { ...t, helped: r.helped };
}
const bat = (save: Save, id: string) => gameProgress(arcadeLearner(save.arcade, id), 'fruit-bat-flight');

describe('a save from the new flight', () => {
  it('adds no field: a new flight saves the same shape as a flight of the old version', () => {
    const start = parseSave(testBuild);
    let old = finish(start, 'nova', 'w1-1', { cleared: true, stars: 2, score: 9, detail: '' }, 'old-1');
    old = finish(old, 'nova', 'endless', { cleared: false, stars: 0, score: 400, detail: '' }, 'old-2');
    const oldShape = { arcade: Object.keys(old.arcade!), person: Object.keys(arcadeLearner(old.arcade, 'nova')), game: Object.keys(bat(old, 'nova')).sort() };

    const w11 = flown('w1-1'), w16 = flown('w1-6');
    expect(w11).toMatchObject({ cleared: true, stars: 3, helped: false });
    expect(w16.facts!.fruit).toBeGreaterThanOrEqual(15);
    expect(dareMet(DARE, w16.cleared, w16.facts)).toBe(true);
    let save = finish(old, 'nova', 'w1-1', w11, 'new-1');
    save = finish(save, 'nova', 'w1-6', w16, 'new-2', DARE.slot);
    save = finish(save, 'nova', 'endless', { cleared: false, outcome: 'stopped', stars: 0, score: 120, detail: '', facts: { fruit: 30 }, helped: false }, 'new-3');
    save = finish(save, 'pip', 'w1-2', flown('w1-2', true), 'new-4');
    expect(Object.keys(save.arcade!)).toEqual(oldShape.arcade);
    expect(Object.keys(arcadeLearner(save.arcade, 'nova'))).toEqual(oldShape.person);
    expect(Object.keys(bat(save, 'nova')).sort()).toEqual(oldShape.game);
    for (const id of ['pip', 'family']) expect(Object.keys(arcadeLearner(save.arcade, id)).sort()).toEqual(Object.keys(arcadeLearner(start.arcade, id)).sort());
    // Only ever adds: W1-1 goes from 2 stars to 3; the lower Endless score leaves the best as it was.
    expect(bat(save, 'nova').stars).toMatchObject({ 'w1-1': 3, 'w1-6': w16.stars });
    expect(bat(save, 'nova').best).toBe(400);
    expect(starCount(bat(save, 'nova').stars)).toBe(3 + w16.stars);
    expect(bat(save, 'nova').outfit).toBe(bat(old, 'nova').outfit);
    expect(dareMarked(save, 'nova', DARE.slot)).toBe(true);
    // Other games' progress is untouched.
    expect(arcadeLearner(save.arcade, 'nova').games['crab-crossing']).toEqual(arcadeLearner(start.arcade, 'nova').games['crab-crossing']);
  });

  it('loads in the previous version, which can play on from it', () => {
    let save = parseSave(testBuild);
    save = finish(save, 'nova', 'w1-1', flown('w1-1'), 'new-1');
    const w16 = flown('w1-6');
    save = finish(save, 'family', 'w1-6', w16, 'new-2', DARE.slot);
    save = finish(save, 'nova', 'endless', { cleared: false, outcome: 'game-over', stars: 0, score: 52, detail: '', facts: { fruit: 13 }, helped: true }, 'new-3');
    const reread = parseSave(encodeSave(as(save, 'nova')));
    expect(previous.validArcade(reread.arcade)).toBe(true);
    expect(previous.migrateArcade(reread.arcade!)).toBe(reread.arcade);
    const catalog = previous.arcadeDareCatalog();
    for (const id of reread.learning!.people.map((p) => p.id)) {
      const challenge = reread.profiles!.people[id].challenge!;
      expect(previous.validChallengeProgress(challenge, id, catalog), id).toBe(true);
      expect(!!previous.dareBits(challenge.dares)![DARE.slot], id).toBe(id === 'family');
    }
    const next = previous.arcadeTransition(reread.arcade, 'nova', { type: 'finish', game: 'fruit-bat-flight', level: 'w2-1', stars: 1, score: 30, round: 'back-again', name: NAME });
    expect(next.people.nova.games['fruit-bat-flight']!.stars).toEqual({ ...bat(reread, 'nova').stars, 'w2-1': 1 });
  });
});
