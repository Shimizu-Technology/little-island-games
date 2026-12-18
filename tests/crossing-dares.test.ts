/** p1.06: Crab Crossing's two dares in the 3D crossing. Clean now counts stretches of 10 new rows in a row without a bump. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as previous from './fixtures/crossing-saves/previous-rules.mjs';
import { bumpyRun, steadyRun } from './helpers/crossing-player';
import { arcadeDareCatalog, dareMeaning, dareMet, dareRef, daresFor } from '../src/arcade/dares';
import { createCrossing, crossingResult, validCrossing } from '../src/arcade/games/crab-crossing/crossing/engine';
import { crossingLevel } from '../src/arcade/games/crab-crossing/crossing/levels';
import { validTerminalResult } from '../src/arcade/terminal';
import { catalogManifest } from '../src/state/catalogManifest';

const LEVELS = [['w2-2', 1], ['w5-3', 2]] as const;
const NEW_WORDS = { 'w2-2': ['One clean stretch', 'Hop 10 new rows in a row without a bump.'], 'w5-3': ['Two clean stretches', 'Hop 10 new rows in a row without a bump. Do it twice.'] };
const words = (level: 'w2-2' | 'w5-3') => { const d = daresFor('crab-crossing', level)[0]; return [d.title, d.detail]; };

describe('both dares can be done in the 3D crossing', () => {
  it.each(LEVELS.flatMap(([level, value]) => [false, true].map((helper) => [level, value, helper] as const)))('%s needs %i, Helper %s: a steady player does it on every served seed, bumping once anywhere', (id, value, helper) => {
    const level = crossingLevel(id)!, dare = daresFor('crab-crossing', id)[0];
    expect(level.seeds).toHaveLength(8);
    for (const seed of level.seeds) for (const bumpAfter of [Infinity, ...Array.from({ length: Math.ceil(level.distance / 8) }, (_, i) => 1 + i * 8)]) {
      const where = `${id}:${seed} bump from row ${bumpAfter}`;
      // Counted here from the rows alone, apart from the engine's own counter.
      let furthest = 0, hits = 0, stretch = 0, clean = 0;
      const s = steadyRun(createCrossing(level, seed, helper), (at) => at.lives.hit === 0 && at.furthest >= bumpAfter, Infinity, (at) => {
        stretch += at.furthest - furthest;
        furthest = at.furthest;
        if (stretch === 10) { clean++; stretch = 0; }
        if (at.lives.hit > hits) { hits = at.lives.hit; stretch = 0; }
      });
      const r = crossingResult(s)!;
      expect(validCrossing(s), where).toBe(true);
      expect(validTerminalResult(r), where).toBe(true);
      expect(r, where).toMatchObject({ cleared: true, helped: helper, facts: { clean } });
      // A bump is missing only when no hazard row is left that late in the level.
      if (bumpAfter <= level.distance - 10) expect(hits, where).toBe(1);
      expect(clean, where).toBeGreaterThanOrEqual(value);
      expect(dareMet(dare, r.cleared, r.facts), where).toBe(true);
    }
  }, 600000);

  it('keeps the rule: too few stretches, or an unfinished level, is not a dare done', () => {
    const [one] = daresFor('crab-crossing', 'w2-2'), [two] = daresFor('crab-crossing', 'w5-3');
    const r = crossingResult(bumpyRun('w2-2'))!;
    expect(r).toMatchObject({ cleared: true, stars: 1, facts: { clean: 0 } });
    expect(dareMet(one, r.cleared, r.facts)).toBe(false);
    expect(dareMet(two, true, { clean: 1 })).toBe(false);
    expect(dareMet(two, false, { clean: 7 })).toBe(false);
  });
});

describe('the words', () => {
  it('count stretches, fit the card, and move nothing the Challenge catalogue freezes', () => {
    for (const [id] of LEVELS) expect(words(id)).toEqual(NEW_WORDS[id]);
    // The card's limits, the same as every dare's.
    for (const [title, detail] of Object.values(NEW_WORDS)) { expect(title.length).toBeLessThanOrEqual(24); expect(detail.length).toBeLessThanOrEqual(80); }
    expect(catalogManifest(arcadeDareCatalog())).toEqual(catalogManifest(previous.arcadeDareCatalog()));
  });
});

describe('the word list a saved Word Hunt or Anagrams round is checked against', () => {
  it('still has every word it had in 4.0.0 (21): a found word that left it would refuse the whole save', async () => {
    const { getWordLexicon } = await import('../src/wordgames/lexicon'), now = getWordLexicon();
    const before = readFileSync('tests/fixtures/word-lexicon-4.0.0-21.txt', 'utf8').trim().split(/\s+/);
    expect(before).toHaveLength(1894);
    expect(before.filter((word) => !now.has(word))).toEqual([]);
  });
});

describe('what the Challenge catalogue freezes', () => {
  it('is what the last test build registered, byte for byte', () => {
    expect(JSON.stringify(catalogManifest(arcadeDareCatalog()))).toBe(JSON.stringify(catalogManifest(previous.arcadeDareCatalog())));
    const frozen = JSON.parse(readFileSync('src/state/save-catalog.json', 'utf8')) as { banks: { slot: number; entries?: { hash: string }[] }[]; dares: [slot: number, dare: unknown][] };
    const [one, two] = LEVELS.map(([id]) => daresFor('crab-crossing', id)[0]);
    expect([one.slot, two.slot]).toEqual([4024, 4025]);
    expect([one, two].map(dareMeaning)).toEqual(['{"game":"crab-crossing","level":"w2-2","fact":"clean","at":"least","value":1}', '{"game":"crab-crossing","level":"w5-3","fact":"clean","at":"least","value":2}']);
    expect([one, two].map(dareRef)).toEqual(frozen.banks.find((b) => b.slot === 503)!.entries!.map(({ hash }, puzzle) => ({ bank: 503, puzzle, engine: 'crab-crossing', rules: 1, hash })));
    expect(frozen.dares.filter(([slot]) => slot === 4024 || slot === 4025)).toEqual([0, 1].map((puzzle) => [4024 + puzzle, { kind: 'pick-up', help: 'allowed', bank: 503, puzzle }]));
  });
});
