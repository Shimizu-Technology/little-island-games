/**
 * RB1.01 (issue #575), spec *Saves* item 5: `drop-round` deletes only the learner's optional `session` key, which
 * every build accepts. A save after it opens in the build before this change: `previous-rules.mjs` is that build's
 * own save rules (tests/fixtures/reef-saves/README.md).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as previous from './fixtures/reef-saves/previous-rules.mjs';
import { arcadeTransition, validArcade, type ArcadeSave } from '../src/arcade/progress';
import { parseSave } from '../src/state/validation';

const raw = readFileSync('tests/fixtures/reef-saves/program-4.0-87da8bdd.json', 'utf8');
const arcade = () => parseSave(raw).arcade!;
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

describe('drop-round', () => {
  it('removes only the learner\'s session; every other field, and every other learner, is identical', () => {
    for (const owner of ['family', 'learner-my33r1gb']) {
      const before = arcade(), snapshot = clone(before);
      expect(before.people[owner].session).toBeDefined();
      const after = arcadeTransition(before, owner, { type: 'drop-round' });
      expect(after).not.toBe(before);
      const expected = clone(snapshot); delete expected.people[owner].session;
      expect(after).toEqual(expected);
      expect(Object.keys(after.people[owner])).toEqual(Object.keys(snapshot.people[owner]).filter(k => k !== 'session'));
      // Key order and bytes of everything else are as saved.
      expect(JSON.stringify(after)).toBe(JSON.stringify(expected));
      expect(before).toEqual(snapshot);
    }
  });
  it('is refused as a no-op when there is no session: the same save comes back, unchanged', () => {
    const before = arcade();
    for (const owner of ['learner-my33r1jy', 'nobody-here']) expect(arcadeTransition(before, owner, { type: 'drop-round' })).toBe(before);
    const dropped = arcadeTransition(before, 'family', { type: 'drop-round' });
    expect(arcadeTransition(dropped, 'family', { type: 'drop-round' })).toBe(dropped);
  });
  it('writes a save the build before it accepts, and that build reads it back unchanged', () => {
    let save: ArcadeSave = arcade();
    for (const owner of ['family', 'learner-my33r1gb']) {
      save = arcadeTransition(save, owner, { type: 'drop-round' });
      expect(previous.validArcade(save)).toBe(true);
      expect(validArcade(save)).toBe(true);
      expect(previous.migrateArcade(save)).toBe(save);
      // The older build can keep playing on it: a finish and a new saved round are accepted there.
      const later = previous.arcadeTransition(save, owner, { type: 'visit', game: 'reef-builder' });
      expect(previous.validArcade(later)).toBe(true);
    }
    expect(Object.values(save.people).some(p => p.session)).toBe(false);
  });
  it('leaves the save contract as it was: today\'s validator and the previous one agree on every save here', () => {
    const before = arcade(), family = before.people.family;
    const variants: unknown[] = [
      before,
      arcadeTransition(before, 'family', { type: 'drop-round' }),
      { ...before, people: { ...before.people, family: { ...family, session: { ...family.session!, round: family.rounds[0] } } } },
      { ...before, people: { ...before.people, family: { ...family, session: { ...family.session!, dare: 4000 } } } },
      { ...before, people: { ...before.people, family: { ...family, extra: true } } },
      { ...before, version: 2 },
    ];
    for (const [i, v] of variants.entries()) expect(validArcade(v), `variant ${i}`).toBe(previous.validArcade(v));
    expect(variants.map(v => validArcade(v))).toEqual([true, true, false, false, false, false]);
  });
});
