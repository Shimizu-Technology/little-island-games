/**
 * p2.06 (issue #190): Fruit Bat Flight's two dares in the new forest (spec: user story 28, Fruit, Risk:
 * Challenge catalogue). Only golden fruit counts. On every served seed of W1-6 and W4-4, Helper off and
 * on, the planning bot earns the dare through the pure engine, and earns it again with one hit on the way
 * ("Bumps are fine"). What the Challenge catalogue freezes for both dares is pinned by value in each of
 * the off switch's three states; only the words may change, and only where that world is on.
 */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as previous from './fixtures/crossing-saves/previous-rules.mjs';
import { arcadeDareCatalog, dareMeaning, dareMet, dareRef, daresFor, type ArcadeDare } from '../src/arcade/dares';
import { fly } from '../src/arcade/games/fruit-bat-flight/flight/bot';
import { courseFor } from '../src/arcade/games/fruit-bat-flight/flight/course';
import { validFlight, type FlightState } from '../src/arcade/games/fruit-bat-flight/flight/engine';
import { flightLevel } from '../src/arcade/games/fruit-bat-flight/flight/levels';
import { engineOn } from '../src/arcade/games/fruit-bat-flight/flight/prove';
import { flightTerminal } from '../src/arcade/games/fruit-bat-flight/play/words';
import { applyArcadeAction, dareMarked } from '../src/arcade/saveAction';
import { validTerminalResult } from '../src/arcade/terminal';
import type { LevelId } from '../src/arcade/types';
import { selectLearner } from '../src/learn/learners';
import { catalogManifest } from '../src/state/catalogManifest';
import { projectProfile } from '../src/state/profiles';
import { parseSave } from '../src/state/validation';

const DARES = [['w1-6', 15], ['w4-4', 28]] as const;
/** A learner with no Fruit Bat dare yet, from a save the 4.0.0 (21) test build wrote. */
const blank = projectProfile(parseSave(readFileSync('tests/fixtures/flight-saves/test-4.0.0-21.json', 'utf8')), selectLearner(parseSave(readFileSync('tests/fixtures/flight-saves/test-4.0.0-21.json', 'utf8')).learning!, 'family'));

/** Golden fruit and hits, counted from the trees' own marks as the flight goes, apart from the engine's counters. */
function marks() {
  const golden = new Set<number>(), hit = new Set<number>(), spent = new Set<number>();
  return {
    golden,
    hit,
    spent,
    watch: (s: FlightState) =>
      s.trees.forEach((p, k) => {
        if (p.mark === 'passed' && p.golden === 'taken') golden.add(s.first + k);
        if (p.mark === 'hit') hit.add(s.first + k);
        if (p.mark === 'hit' || p.mark === 'brushed') spent.add(s.first + k);
      }),
  };
}

/** The bot's flight on a served seed, flying into tree `crash` when one is given, and the result the app saves. */
function flown(id: LevelId, seed: number, helper: boolean, crash: number | null) {
  const level = flightLevel(id)!, e = engineOn(courseFor(level, seed), level), seen = marks();
  const { state } = fly(e.engine, e.create(seed, helper), { crash, watch: seen.watch });
  const r = e.result(state)!;
  return { state, r, seen, valid: validFlight(state) };
}

describe('both dares can be done in the new forest', () => {
  it.each(DARES.flatMap(([id, value]) => [false, true].map((helper) => [id, value, helper] as const)))('%s needs %i golden fruit, Helper %s: the bot earns it on every served seed, and again with one hit', (id, value, helper) => {
    const dare = daresFor('fruit-bat-flight', id)[0], level = flightLevel(id)!;
    expect(dare).toMatchObject({ fact: 'fruit', at: 'least', value });
    expect(level.seeds).toHaveLength(8);
    level.seeds.forEach((seed, k) => {
      // The one mistake moves along the level from seed to seed, the first tree to the last.
      const crash = Math.round((k * (level.target - 1)) / (level.seeds.length - 1));
      for (const [what, tree] of [['clean', null], [`hit on tree ${crash}`, crash]] as const) {
        const where = `${id}:${seed} Helper ${helper} ${what}`, { state, r, seen, valid } = flown(id, seed, helper, tree);
        expect(valid, where).toBe(true);
        expect(r, where).toMatchObject({ cleared: true, helped: helper, facts: { fruit: seen.golden.size } });
        // The hit is the one tree flown into, and only that tree counts as one.
        expect([state.lives.hit, [...seen.hit]], where).toEqual(tree === null ? [0, []] : [1, [tree]]);
        expect(r.stars, where).toBe(tree === null ? 3 : 2);
        expect(r.facts!.fruit, where).toBeGreaterThanOrEqual(value);
        expect(dareMet(dare, r.cleared, r.facts), where).toBe(true);
        // Saved the way the Arcade screen saves it, the mark is set.
        const t = flightTerminal(r);
        expect(validTerminalResult(t), where).toBe(true);
        const saved = applyArcadeAction(blank, { type: 'finish', game: 'fruit-bat-flight', level: id, stars: t.stars, score: t.score, round: 'dare', name: 'Family', facts: t.facts, dare: dare.slot, helped: r.helped } as never, { epoch: 1, learner: 'family' }, 1);
        expect(dareMarked(blank, 'family', dare.slot), where).toBe(false);
        expect(dareMarked(saved, 'family', dare.slot), where).toBe(true);
      }
    });
  }, 900000);

  it('keeps the rule: one golden fruit too few, or an unfinished level, is not a dare done', () => {
    for (const [id, value] of DARES) {
      const dare = daresFor('fruit-bat-flight', id)[0];
      expect(dareMet(dare, true, { fruit: value })).toBe(true);
      expect(dareMet(dare, true, { fruit: value - 1 })).toBe(false);
      expect(dareMet(dare, false, { fruit: 60 })).toBe(false);
      expect(dareMet(dare, true, {})).toBe(false);
    }
  });
});

/** Everything the catalogue freezes for the two dares, by value: slot, bank, position, rules version, game, level, fact, direction, target and hash. */
const FROZEN = [
  { slot: 4048, bank: 506, puzzle: 0, rules: 1, engine: 'fruit-bat-flight', game: 'fruit-bat-flight', level: 'w1-6', fact: 'fruit', at: 'least', value: 15, hash: 'fd7958fdc751ad2730b8775874a57df913bb4a4768a48f8c7b726928ee6713b5', ordinal: 518144 },
  { slot: 4049, bank: 506, puzzle: 1, rules: 1, engine: 'fruit-bat-flight', game: 'fruit-bat-flight', level: 'w4-4', fact: 'fruit', at: 'least', value: 28, hash: 'cd60d943ce10d063faf59f2213c06ca4e5a84eb5292d487259920eb663543903', ordinal: 518145 },
];
const MEANINGS = ['{"game":"fruit-bat-flight","level":"w1-6","fact":"fruit","at":"least","value":15}', '{"game":"fruit-bat-flight","level":"w4-4","fact":"fruit","at":"least","value":28}'];
const TODAY_WORDS = [['Collect 15 fruit', 'Fly through the fruit. Bumps are fine.'], ['Collect 28 fruit', 'Fly through the fruit in the gusts. Bumps are fine.']];
const GOLDEN_WORDS = [['Collect 15 golden fruit', 'Fly through the golden fruit. Bumps are fine.'], ['Collect 28 golden fruit', 'Fly through the golden fruit in the gusts. Bumps are fine.']];
const STATES = [
  ['empty', [], [TODAY_WORDS[0], TODAY_WORDS[1]]],
  ['checkpoint', ['w1', 'endless'], [GOLDEN_WORDS[0], TODAY_WORDS[1]]],
  ['every mode', ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless'], [GOLDEN_WORDS[0], GOLDEN_WORDS[1]]],
] as const;

afterEach(() => vi.resetModules());

describe('what the Challenge catalogue freezes for the two dares', () => {
  it.each(STATES)('switch %s: is exactly as it was; only the words follow their world', async (_state, on, words) => {
    vi.resetModules();
    const served = (await import('../src/arcade/games/fruit-bat-flight/play/choose')).FLIGHT_3D as Set<string>;
    served.clear();
    for (const mode of on) served.add(mode);
    const dares = await import('../src/arcade/dares'), { catalogManifest: manifest } = await import('../src/state/catalogManifest');
    const own = dares.arcadeDares.filter((d) => d.game === 'fruit-bat-flight');
    const frozen = (d: ArcadeDare) => {
      const ref = dares.dareRef(d), bank = dares.arcadeDareCatalog().banks.get(ref.bank) as unknown as { engine: string; rules: number; entries: { ordinal: number; hash: string }[] };
      return { slot: d.slot, bank: ref.bank, puzzle: ref.puzzle, rules: ref.rules, engine: ref.engine, game: d.game, level: d.level, fact: d.fact, at: d.at, value: d.value, hash: ref.hash, ordinal: bank.entries[ref.puzzle].ordinal };
    };
    expect(own.map(frozen)).toEqual(FROZEN);
    expect(own.map(dares.dareMeaning)).toEqual(MEANINGS);
    expect(own.map((d) => [d.title, d.detail])).toEqual(words);
    // The bank's own frozen record and both dares' entries, as the app registers them and as the save file freezes them.
    const catalog = dares.arcadeDareCatalog(), file = JSON.parse(readFileSync('src/state/save-catalog.json', 'utf8')) as { banks: { slot: number }[]; dares: [number, unknown][] };
    expect(catalog.banks.get(506)).toEqual(file.banks.find((b) => b.slot === 506));
    expect(catalog.banks.get(506)).toEqual({ slot: 506, engine: 'fruit-bat-flight', rules: 1, entries: FROZEN.map(({ ordinal, hash }) => ({ ordinal, hash })), awards: [0, 0], cove: false });
    for (const { slot, puzzle } of FROZEN) {
      expect(catalog.dares.get(slot)).toEqual({ kind: 'pick-up', help: 'allowed', bank: 506, puzzle });
      expect(file.dares).toContainEqual([slot, { kind: 'pick-up', help: 'allowed', bank: 506, puzzle }]);
    }
    // And the whole catalogue is the one the 4.0.0 (21) test build registered.
    expect(JSON.stringify(manifest(catalog))).toBe(JSON.stringify(manifest(previous.arcadeDareCatalog())));
  });

  it('is what this module registers too', () => {
    expect(daresFor('fruit-bat-flight', 'w1-6').map(dareRef)).toEqual([{ bank: 506, puzzle: 0, engine: 'fruit-bat-flight', rules: 1, hash: FROZEN[0].hash }]);
    expect(catalogManifest(arcadeDareCatalog())).toEqual(catalogManifest(previous.arcadeDareCatalog()));
    expect(daresFor('fruit-bat-flight', 'w4-4').map(dareMeaning)).toEqual([MEANINGS[1]]);
  });
});
