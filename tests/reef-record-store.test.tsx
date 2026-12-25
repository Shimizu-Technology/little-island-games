/**
 * RB1.01 (issue #575): the Store reads every learner's unfinished-reef record before `ready`, binds each to one
 * player, keeps an unreadable one's original, and never lets a record cross a restore, start-fresh or a removed
 * learner. The family save is never changed by any of it. Fault injection lives in `reef-record-hard-line.test.tsx`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/state/storage', async () => ({ storage: (await import('./helpers/reef-family-disk')).familyStorage }));
vi.mock('../src/state/reefRecordStorage', async () => ({ reefRecordStorage: (await import('./helpers/reef-record-double')).double.storage }));
vi.mock('react-native', () => ({ AppState: { addEventListener: () => ({ remove() {} }) } }));
vi.mock('../src/components/Audio', async () => ({ AudioPreferences: (await import('react')).createContext({}) }));

const { family } = await import('./helpers/reef-family-disk');
const { double } = await import('./helpers/reef-record-double');
const { COVE, COVE_ROW, SAVE, STAR, WAVE, fixtureSave, me, mount, recordText, reefRecord, reefRecordKey, sleep, step, unmount, until } = await import('./helpers/reef-store');
const { encodeSave } = await import('../src/state/profiles');
const { reefPreservedKey } = await import('../src/state/reefRecords');
const { REEF_RECORD_MS } = await import('../src/state/Store');

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  double.reset(); family.reset(SAVE);
  double.data.set(COVE, COVE_ROW);
});
afterEach(async () => { await unmount(); double.settleAll(); await sleep(5); vi.unstubAllGlobals(); });

const preserved = () => [...double.data.keys()].filter(k => k.startsWith('reef-3d-preserved-')).sort();
async function open() {
  const store = await mount();
  await until(() => store.get().ready);
  expect(store.get().recovery).toBeNull();
  return store;
}

describe('the Reef read before ready', () => {
  it('loads every learner\'s record before the store reports ready', async () => {
    double.data.set(reefRecordKey(STAR), recordText(STAR));
    double.data.set(reefRecordKey('family'), recordText('family', { level: 'w5-4', dare: 4001 }));
    double.next('get', 'hold', 'hold');
    const store = await mount();
    await sleep(50);
    expect(store.get().ready).toBe(false);
    for (const w of [...double.waiting]) w.release();
    // The first render that reports ready already holds both records.
    await until(() => store.get().ready);
    expect(Object.keys(store.get().reefRecords).sort()).toEqual(['family', STAR]);
    expect(store.get().reefRecords[STAR]).toEqual(reefRecord(fixtureSave(), STAR));
    expect(store.get().reefUnsure).toEqual([]);
  });
  it('a save like today\'s opens and saves again byte for byte, with or without a record, and writes nothing', async () => {
    for (const withRecord of [false, true]) {
      double.reset(); family.reset(SAVE); double.data.set(COVE, COVE_ROW);
      if (withRecord) double.data.set(reefRecordKey(STAR), recordText(STAR));
      const store = await open();
      expect(Object.keys(store.get().reefRecords)).toEqual(withRecord ? [STAR] : []);
      expect(encodeSave(store.get().save)).toBe(SAVE);
      expect(family.raw).toBe(SAVE);
      expect(family.writes).toEqual([]);
      expect(await store.get().backup()).toBe(SAVE);
      // With nothing to drop or keep aside, the load only reads the record store.
      expect(double.calls.every(c => c.method === 'get' || c.method === 'keys')).toBe(true);
      expect(double.data.get(COVE)).toBe(COVE_ROW);
      await unmount();
    }
  });
  it('keeps an unreadable record\'s original where it is, and copies its text aside once', async () => {
    const bad = '{"version":1,"learner":', stateless = recordText(WAVE, { state: { ok: false } });
    double.data.set(reefRecordKey(STAR), bad);
    double.data.set(reefRecordKey(WAVE), stateless);
    double.data.set(reefRecordKey('family'), recordText('family'));
    await open();
    await until(() => preserved().length === 2, 1_000);
    expect(preserved()).toEqual([reefPreservedKey(STAR, bad), reefPreservedKey(WAVE, stateless)].sort());
    expect(double.data.get(reefPreservedKey(STAR, bad))).toBe(bad);
    expect(double.data.get(reefRecordKey(STAR))).toBe(bad);
    expect(double.data.get(reefRecordKey(WAVE))).toBe(stateless);
    // The other learner's record and Puzzles' row are untouched.
    expect(double.data.get(reefRecordKey('family'))).toBe(recordText('family'));
    expect(double.data.get(COVE)).toBe(COVE_ROW);
    expect(family.writes).toEqual([]);
    await unmount();
    // A later launch finds the copy and keeps no second one.
    double.calls.length = 0;
    const again = await open();
    await sleep(50);
    expect(double.calls.filter(c => c.method === 'set' || c.method === 'remove')).toEqual([]);
    expect(preserved()).toHaveLength(2);
    expect(Object.keys(again.get().reefRecords)).toEqual(['family']);
  });
  it('drops a record the save no longer offers, and touches no other learner\'s', async () => {
    const save = fixtureSave();
    double.data.set(reefRecordKey(STAR), JSON.stringify(reefRecord(save, STAR, { round: 'reef-star-2' })));
    double.data.set(reefRecordKey('family'), JSON.stringify(reefRecord(save, 'family', { seal: 'none' })));
    double.data.set(reefRecordKey('learner-gone'), JSON.stringify(reefRecord(save, 'learner-gone')));
    double.data.set(reefRecordKey('learner-gone2'), 'not json');
    double.data.set(reefRecordKey(WAVE), recordText(WAVE));
    const store = await open();
    expect(Object.keys(store.get().reefRecords)).toEqual([WAVE]);
    await until(() => !double.data.has(reefRecordKey('learner-gone')), 1_000);
    expect([...double.data.keys()].sort()).toEqual([COVE, reefPreservedKey('learner-gone2', 'not json'), reefRecordKey('learner-gone2'), reefRecordKey(WAVE)].sort());
    expect(family.writes).toEqual([]);
  });
});

describe('restore, start-fresh, removeLearner and backups', () => {
  it('a backup holds nothing of a record, and a restore brings back the main progress exactly', async () => {
    for (const record of [recordText(STAR), 'corrupt']) {
      double.reset(); family.reset(SAVE); double.data.set(COVE, COVE_ROW);
      double.data.set(reefRecordKey(STAR), record);
      double.data.set(reefPreservedKey(STAR, 'old'), 'old');
      const store = await open();
      const backup = await store.get().backup();
      expect(backup).toBe(SAVE);
      expect(backup).not.toContain('reef-3d');
      // Play on, then restore the backup.
      await step(() => store.get().arcade({ type: 'finish', game: 'canoe-cargo', level: 'w1-3', stars: 1, score: 5, round: 'cargo-later', name: 'Family' }, me(store.get())));
      await step(() => store.get().restore(backup));
      const restored = store.get().save;
      const strip = (raw: string) => { const v = JSON.parse(raw); delete v.saveRevision; return v; };
      expect(strip(encodeSave(restored))).toEqual(strip(SAVE));
      expect(restored.arcade).toEqual(fixtureSave().arcade);
      expect(store.get().reefRecords).toEqual({});
      await until(() => ![...double.data.keys()].some(k => k.startsWith('reef-3d')), 1_000);
      expect([...double.data.keys()]).toEqual([COVE]);
      expect(double.data.get(COVE)).toBe(COVE_ROW);
      await unmount();
    }
  });
  it('removes every learner\'s record and copies in both saves before the restored save shows, without waiting on them', async () => {
    // The incoming backup has one more learner than the save on the device.
    const maker = await open();
    await step(() => maker.get().addLearner('Tide'));
    const incoming = await maker.get().backup(), newcomer = maker.get().save.learning!.active;
    await unmount();
    double.reset(); family.reset(SAVE); double.data.set(COVE, COVE_ROW);
    double.data.set(reefRecordKey(STAR), recordText(STAR));
    double.data.set(reefRecordKey('family'), recordText('family'));
    double.data.set(reefPreservedKey(WAVE, 'x'), 'x');
    // Left by an older build: unreadable, so the load keeps it, for a learner only the incoming save has.
    double.data.set(reefRecordKey(newcomer), 'left behind');
    const store = await open();
    expect(Object.keys(store.get().reefRecords).sort()).toEqual(['family', STAR]);
    await until(() => double.data.has(reefPreservedKey(newcomer, 'left behind')), 1_000);
    // The record store hangs from here on: the restore still finishes at once.
    double.always('remove', 'hang'); double.always('keys', 'hang');
    const t = performance.now();
    await step(() => store.get().restore(incoming), 0);
    expect(performance.now() - t).toBeLessThan(REEF_RECORD_MS / 2);
    expect(store.get().reefRecords).toEqual({});
    expect(store.get().save.learning!.people.map(p => p.id)).toContain(newcomer);
    double.always('remove'); double.always('keys'); double.settleAll(false);
    await until(() => double.data.size === 1, 3_000);
    expect([...double.data.keys()]).toEqual([COVE]);
    expect(double.data.get(COVE)).toBe(COVE_ROW);
  });
  it('a backup that fails validation changes no record', async () => {
    double.data.set(reefRecordKey(STAR), recordText(STAR));
    const store = await open(), before = double.snapshot();
    await step(async () => { await expect(store.get().restore('{"version":3')).rejects.toThrow(); });
    expect(store.get().reefRecords[STAR]).toBeDefined();
    await sleep(30);
    expect(double.snapshot()).toEqual(before);
  });
  it('start-fresh clears every record; removeLearner clears only that learner\'s record and copies', async () => {
    double.data.set(reefRecordKey(STAR), recordText(STAR));
    double.data.set(reefPreservedKey(STAR, 'a'), 'a');
    double.data.set(reefRecordKey('family'), recordText('family'));
    double.data.set(reefPreservedKey('family', 'b'), 'b');
    const store = await open();
    expect(await step(() => store.get().removeLearner(STAR))).toBe(true);
    expect(Object.keys(store.get().reefRecords)).toEqual(['family']);
    await until(() => !double.data.has(reefPreservedKey(STAR, 'a')), 1_000);
    expect([...double.data.keys()].sort()).toEqual([COVE, reefPreservedKey('family', 'b'), reefRecordKey('family')].sort());
    await step(() => store.get().startFresh());
    expect(store.get().reefRecords).toEqual({});
    await until(() => double.data.size === 1, 1_000);
    expect([...double.data.keys()]).toEqual([COVE]);
  });
  it('a record write is refused unless the save would offer it back, and a finish drops it from memory at once', async () => {
    const store = await open(), save = store.get().save, epoch = store.get().epoch;
    expect(store.get().reefRecordWrite(reefRecord(save, STAR, { round: 'reef-star-1' }), epoch)).toBe(false);
    expect(store.get().reefRecordWrite(reefRecord(save, STAR, { seal: 'none' }), epoch)).toBe(false);
    expect(store.get().reefRecordWrite(reefRecord(save, STAR, { state: { ok: false } }), epoch)).toBe(false);
    expect(store.get().reefRecordWrite(reefRecord(save, STAR), epoch - 1)).toBe(false);
    expect(await step(() => store.get().reefRecordWrite(reefRecord(save, STAR), epoch))).toBe(true);
    expect(double.data.get(reefRecordKey(STAR))).toBe(recordText(STAR));
    // A finish of another round leaves it; the finish of its own round drops it from memory, and from the device after the family write.
    await step(() => store.get().reefRoundFinished(STAR, 'reef-other', store.get().epoch));
    expect(store.get().reefRecords[STAR]).toBeDefined();
    await step(() => store.get().selectLearner(STAR));
    family.holdNext = true;
    await step(() => { expect(store.get().arcade({ type: 'finish', game: 'reef-builder', level: 'w1-3', stars: 2, score: 120, round: `reef-3d-${STAR}`, name: 'Star' }, me(store.get()))).toBe(true); store.get().reefRoundFinished(STAR, `reef-3d-${STAR}`, store.get().epoch); });
    expect(store.get().reefRecords[STAR]).toBeUndefined();
    await sleep(50);
    expect(double.data.has(reefRecordKey(STAR))).toBe(true);
    family.held[0].release();
    await until(() => !double.data.has(reefRecordKey(STAR)), 1_000);
    expect(double.data.has(reefRecordKey(STAR))).toBe(false);
    expect(JSON.parse(family.raw!).arcade.people[STAR].rounds).toContain(`reef-3d-${STAR}`);
  });
  it('a finish whose family write fails keeps the record on the device', async () => {
    double.data.set(reefRecordKey(STAR), recordText(STAR));
    const store = await open();
    await step(() => store.get().selectLearner(STAR));
    family.failNext = 1;
    await step(() => { expect(store.get().arcade({ type: 'finish', game: 'reef-builder', level: 'w1-3', stars: 2, score: 120, round: `reef-3d-${STAR}`, name: 'Star' }, me(store.get()))).toBe(true); store.get().reefRoundFinished(STAR, `reef-3d-${STAR}`, store.get().epoch); }, 100);
    expect(store.get().error).not.toBeNull();
    expect(double.data.get(reefRecordKey(STAR))).toBe(recordText(STAR));
  });
});
