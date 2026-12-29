/**
 * RB1.01 (issue #575): the `reef-3d-v1` record and the rules that bind it to one player (spec Q7, R6, R10 and the
 * *Checks on the record* list). The 3D state check is injected; here it is a stub.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { arcadeDare, arcadeDareCatalog } from '../src/arcade/dares';
import { arcadeTransition } from '../src/arcade/progress';
import { ReefRecords, readReefRecord, reefLearners, reefPreservedKey, reefRecordFits, reefRecordKey, reefRecordShape, reefSeal, rejectReefState, type Bound, type ReefRecord } from '../src/state/reefRecords';
import { reefOnly, reefPreservedOwner, reefRecordOwner, reefStorageKey, type ReefRecordStorage } from '../src/state/reefRecordKeys';
import { uint } from '../src/state/saveBits';
import { parseSave, type Save } from '../src/state/validation';
import slotRanges from '../src/content/puzzles/slot-ranges.json';

const save = () => parseSave(readFileSync('tests/fixtures/reef-saves/program-4.0-87da8bdd.json', 'utf8'));
const STAR = 'learner-my33r1gb', WAVE = 'learner-my33r1jy';
const accept = () => true;
const record = (s: Save, learner: string, patch: Partial<ReefRecord> = {}): ReefRecord => ({ version: 1, learner, round: `reef-3d-${learner}`, level: 'w1-3', helped: false, seal: reefSeal(s, learner), state: { stub: true }, ...patch });
// Deliberately unreserved: no arcade dare, no dare range in slot-ranges.json, and not the arcade block (3920-4095).
const UNKNOWN_DARE = (() => {
  const taken = new Set(arcadeDareCatalog().dares.keys());
  const ranges = [[3920, 4095], ...[...JSON.stringify(slotRanges).matchAll(/dares (\d+)-(\d+)/g)].map(m => [Number(m[1]), Number(m[2])])];
  let n = 0;
  while (taken.has(n) || ranges.some(([lo, hi]) => n >= lo && n <= hi)) n++;
  return n;
})();
const read = (s: Save, learner: string, value: unknown, check = accept) => readReefRecord(s, reefRecordKey(learner), JSON.stringify(value), check);

describe('the reef-3d-v1 record', () => {
  it('has per-learner keys, and no other key is a Reef key', () => {
    expect(reefRecordKey(STAR)).toBe(`reef-3d-v1:${STAR}`);
    expect(reefRecordOwner(reefRecordKey('family'))).toBe('family');
    const kept = reefPreservedKey(STAR, 'not json');
    expect(kept).toMatch(new RegExp(`^reef-3d-preserved-${STAR}-[0-9a-f]{16}$`));
    expect(reefPreservedOwner(kept)).toBe(STAR);
    expect(reefPreservedKey(STAR, 'not json')).toBe(kept);
    expect(reefPreservedKey(STAR, 'other text')).not.toBe(kept);
    // An id that begins like another learner's never claims that learner's copies.
    expect(reefPreservedOwner(reefPreservedKey('family-2', 'x'))).toBe('family-2');
    for (const key of ['cove-device-v1', 'cove-preserved-1-abc', 'little-island.save', 'reef-3d-v2:family', 'reef-3d-v1:', 'reef-3d-v1:Family', 'reef-3d-preserved-family-xyz'])
      expect(reefStorageKey(key), key).toBe(false);
  });
  it('seals exactly the Reef stars and best, or "none"; never the outfit or the coached flag', () => {
    const s = save();
    expect(reefSeal(s, 'family')).toEqual({ stars: { 'w1-1': 3 }, best: 1820 });
    expect(reefSeal(s, WAVE)).toBe('none');
    expect(reefSeal(s, 'nobody')).toBe('none');
    const r = record(s, 'family');
    expect(reefRecordFits(s, reefRecordKey('family'), r)).toBe(true);
    // R10: the outfit and coached flag change without a round finishing, so they leave the record offered.
    const dressed = structuredClone(s); Object.assign(dressed.arcade!.people.family.games['reef-builder']!, { outfit: 'sunhat', unlockedOutfits: ['island', 'sunhat'] });
    expect(reefRecordFits(dressed, reefRecordKey('family'), r)).toBe(true);
    const visited = { ...s, arcade: arcadeTransition(s.arcade, 'family', { type: 'helper', value: true }) };
    expect(reefRecordFits(visited, reefRecordKey('family'), r)).toBe(true);
    const coached = structuredClone(s); coached.arcade!.people.family.games['reef-builder']!.coached = false;
    expect(reefRecordFits(coached, reefRecordKey('family'), r)).toBe(true);
    // A changed Reef star or best drops it.
    const starred = structuredClone(s); starred.arcade!.people.family.games['reef-builder']!.stars['w1-2'] = 1;
    expect(reefRecordFits(starred, reefRecordKey('family'), r)).toBe(false);
    const best = structuredClone(s); best.arcade!.people.family.games['reef-builder']!.best = 1821;
    expect(reefRecordFits(best, reefRecordKey('family'), r)).toBe(false);
    // The order the stars were saved in doesn't matter.
    const two = structuredClone(s); two.arcade!.people[STAR].games['reef-builder']!.stars = { 'w2-1': 1, 'w1-2': 2 };
    expect(reefRecordFits(two, reefRecordKey(STAR), record(s, STAR))).toBe(true);
    expect(reefRecordFits(s, reefRecordKey(WAVE), record(s, WAVE, { seal: { stars: {}, best: 0 } }))).toBe(false);
  });
  it('is dropped on every check the spec lists, and kept otherwise', () => {
    const s = save(), ok = record(s, STAR);
    // The unknown dare is well formed (the dare validator's 0-4095) and names no dare, so it drops rather than reads unreadable.
    expect(uint(UNKNOWN_DARE, 4095) && arcadeDare(UNKNOWN_DARE) === undefined).toBe(true);
    expect(read(s, STAR, ok)).toEqual({ kind: 'keep', record: ok });
    expect(read(s, STAR, { ...ok, dare: 4000, level: 'w1-4' })).toMatchObject({ kind: 'keep' });
    expect(read(s, STAR, { ...ok, level: 'endless' })).toMatchObject({ kind: 'keep' });
    const dropped: [string, unknown, string?][] = [
      ['its round is already finished', { ...ok, round: 'reef-star-1' }],
      ['its dare is unknown', { ...ok, dare: UNKNOWN_DARE }],
      ['its dare is another game\'s', { ...ok, dare: 4008 }],
      ['its dare names another level', { ...ok, dare: 4001 }],
      ['its dare is on Free Play', { ...ok, level: 'endless', dare: 4000 }],
      ['its level id is unknown', { ...ok, level: 'w7-1' }],
      ['its learner field names someone else', { ...ok, learner: 'family' }],
      ['its seal is another learner\'s', { ...ok, seal: reefSeal(s, 'family') }],
      ['its seal is "none" for a learner with Reef progress', { ...ok, seal: 'none' }],
      ['its learner is gone', record(s, 'learner-gone'), 'learner-gone'],
    ];
    for (const [why, value, owner] of dropped) expect(read(s, owner ?? STAR, value), why).toEqual({ kind: 'drop' });
    // The family profile exists even in a save with no learners.
    expect(reefLearners({ ...s, learning: undefined })).toEqual(['family']);
  });
  it('is unreadable, never dropped, when it can\'t be parsed or fails its shape or the 3D state check', () => {
    const s = save(), ok = record(s, STAR);
    const unreadable: [string, string][] = [
      ['not JSON', '{"version":1,'],
      ['a later format', JSON.stringify({ ...ok, version: 2 })],
      ['an extra field', JSON.stringify({ ...ok, outfit: 'island' })],
      ['a missing field', JSON.stringify((({ helped: _h, ...rest }) => rest)(ok))],
      ['a bad seal', JSON.stringify({ ...ok, seal: { stars: {}, best: -1 } })],
      ['a bad round id', JSON.stringify({ ...ok, round: 'a b' })],
      ['a fractional dare', JSON.stringify({ ...ok, dare: 4000.5 })],
      ['an array', '[]'],
    ];
    for (const [why, raw] of unreadable) expect(readReefRecord(s, reefRecordKey(STAR), raw, accept), why).toEqual({ kind: 'unreadable', raw });
    // The drop checks come before the state check: a record the save no longer offers drops, whatever its state.
    const finished = JSON.stringify({ ...ok, round: 'reef-star-1' });
    expect(readReefRecord(s, reefRecordKey(STAR), finished, () => false)).toEqual({ kind: 'drop' });
    // So the state check only ever sees a known level id: one that reads `record.level` never meets an unknown one.
    const levels: string[] = [];
    const byLevel = (_state: unknown, r: ReefRecord) => { levels.push(r.level); if (r.level !== 'w1-3' && r.level !== 'endless') throw new Error(`unknown level ${r.level}`); return true; };
    expect(readReefRecord(s, reefRecordKey(STAR), JSON.stringify({ ...ok, level: 'w7-1' }), byLevel)).toEqual({ kind: 'drop' });
    expect(readReefRecord(s, reefRecordKey(STAR), JSON.stringify(ok), byLevel)).toEqual({ kind: 'keep', record: ok });
    expect(levels).toEqual(['w1-3']);
    expect(readReefRecord(s, reefRecordKey(STAR), JSON.stringify(ok), () => { throw new Error('bad state'); })).toMatchObject({ kind: 'unreadable' });
    // Until RB1.03 wires the 3D check, no state is accepted.
    expect(readReefRecord(s, reefRecordKey(STAR), JSON.stringify(ok), rejectReefState)).toMatchObject({ kind: 'unreadable' });
    let seen: unknown[] = [];
    readReefRecord(s, reefRecordKey(STAR), JSON.stringify(ok), (state, r) => { seen = [state, r.round]; return true; });
    expect(seen).toEqual([{ stub: true }, ok.round]);
    // Anything but a string from storage counts as no record.
    for (const raw of [null, undefined, 42, {}, ['x']]) expect(readReefRecord(s, reefRecordKey(STAR), raw, accept)).toEqual({ kind: 'none' });
    expect(reefRecordShape(ok)).toBe(true);
  });
});

describe('a raw record store that throws synchronously', () => {
  it('fails each call as a rejection, and costs only the reef', async () => {
    const thrower: ReefRecordStorage = {
      get: () => { throw new Error('sync get'); }, set: () => { throw new Error('sync set'); },
      remove: () => { throw new Error('sync remove'); }, keys: () => { throw new Error('sync keys'); },
    };
    // Behind the guard every adapter uses, a synchronous throw becomes a rejected call.
    let call: Promise<unknown> | undefined;
    expect(() => { call = reefOnly(thrower).get(reefRecordKey(STAR)); }).not.toThrow();
    await expect(call).rejects.toThrow();
    // Even unguarded, the record queue and the Reef phase never throw.
    const bound: Bound = async work => ({ ok: true, value: await work });
    const views: unknown[] = [], records = new ReefRecords(thrower, bound, () => true, v => views.push(v));
    const s = save();
    await expect(records.load(s, accept, () => true)).resolves.toBeUndefined();
    // Every read failed (Z5): all unsure.
    expect(records.view().unsure).toEqual([...reefLearners(s)].sort());
    expect(records.write(s, record(s, STAR), accept)).toBe(true);
    records.remove('family'); records.removeAll([WAVE]); records.finished(STAR, 'reef-x', Promise.resolve(true));
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(Object.keys(records.view().records)).toEqual([STAR]);
    expect(views.length).toBeGreaterThan(0);
  });
});
