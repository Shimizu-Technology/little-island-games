/**
 * RB1.01 (issue #575), the hard line: trouble with an unfinished reef may only ever cost that unfinished reef.
 *
 * Record reads and writes are forced slow (past the 2 s bound), failed (once and twice) and never finishing. Each
 * time the same family play runs (Reef and Canoe Cargo finishes, a sticker from a chest, an outfit, a practice note,
 * a dropped round), and the family save it leaves must equal, field for field, the one a healthy record store
 * leaves. The app opens within its usual time plus at most the 2 s Reef phase, a recovery retry likewise, and a
 * restore, start-fresh, removeLearner and assignEarlier never wait on a record. `cove-device-v1` never changes.
 */
import { cpus, loadavg } from 'node:os';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Fault } from './helpers/reef-record-double';
import type { StoreValue } from './helpers/reef-store';

vi.mock('../src/state/storage', async () => ({ storage: (await import('./helpers/reef-family-disk')).familyStorage }));
vi.mock('../src/state/reefRecordStorage', async () => ({ reefRecordStorage: (await import('./helpers/reef-record-double')).double.storage }));
vi.mock('react-native', () => ({ AppState: { addEventListener: () => ({ remove() {} }) } }));
vi.mock('../src/components/Audio', async () => ({ AudioPreferences: (await import('react')).createContext({}) }));

const { family } = await import('./helpers/reef-family-disk');
const { double, SLOW_MS } = await import('./helpers/reef-record-double');
const { COVE, COVE_ROW, SAVE, STAR, fixtureSave, me, mount, recordText, reefRecord, reefRecordKey, sleep, step, unmount, until } = await import('./helpers/reef-store');
const { REEF_RECORD_MS } = await import('../src/state/Store');
const { defaultPracticeSettings } = await import('../src/practice/types');

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  double.reset(); family.reset(SAVE);
  double.data.set(COVE, COVE_ROW);
  double.data.set(reefRecordKey(STAR), recordText(STAR));
});
afterEach(async () => { await unmount(); double.settleAll(); await sleep(5); vi.unstubAllGlobals(); });

/** How long a healthy launch of this save takes here, measured once; the Reef phase may add at most 2 s to it. */
let usual = 0;
/** Slack on top of the 2 s bound for timers firing late. An overloaded family Mac (the rule vitest.config.mts uses) gets more; CI never does. */
const SLACK = process.env.GITHUB_ACTIONS !== 'true' && loadavg()[0] > cpus().length * 4 ? 4_000 : 600;
async function open() {
  const store = await mount();
  const took = await until(() => store.get().ready, 10_000, store.started);
  expect(store.get().ready).toBe(true);
  expect(store.get().recovery).toBeNull();
  return { store, took };
}
const ok = (v: unknown) => expect(v).not.toBe(false);
/** The family's play: every kind of earned progress, written through the Store as the screens write it. */
async function play(get: () => StoreValue, during: () => void = () => {}) {
  await step(() => get().selectLearner(STAR));
  during();
  await step(() => ok(get().arcade({ type: 'claim-chest', round: 'reef-star-1', result: { skill: 'num.make-10', helped: false }, config: defaultPracticeSettings }, me(get()))));
  for (const [i, level] of (['w1-5', 'w1-6', 'w1-7'] as const).entries()) {
    await step(() => ok(get().arcade({ type: 'finish', game: 'reef-builder', level, stars: 3, score: 700 + i, round: `reef-play-${i}`, name: 'Star' }, me(get()))));
    // A Reef finish's own record removal waits on its family write, never the other way round.
    get().reefRoundFinished(STAR, `reef-play-${i}`, get().epoch);
    during();
  }
  await step(() => ok(get().arcade({ type: 'outfit', game: 'reef-builder', outfit: 'sunhat' }, me(get()))));
  await step(() => ok(get().arcade({ type: 'finish', game: 'canoe-cargo', level: 'w1-2', stars: 2, score: 410, round: 'cargo-play-1', name: 'Star' }, me(get()))));
  await step(() => get().practice('num.add', true));
  during();
  await step(() => ok(get().arcade({ type: 'drop-round' }, me(get()))));
  await until(() => !get().saving, 2_000);
}
/** The family save as stored, without its random revision id. */
const stored = () => { const v = JSON.parse(family.raw!); delete v.saveRevision; return v as Record<string, unknown>; };
let healthy: Record<string, unknown>, healthyPlay = 0;

describe('a healthy record store, for comparison', () => {
  it('opens and plays', async () => {
    const { store, took } = await open();
    usual = took;
    expect(Object.keys(store.get().reefRecords)).toEqual([STAR]);
    const t = performance.now();
    await play(store.get);
    healthyPlay = performance.now() - t;
    healthy = stored();
    const star = (healthy.arcade as { people: Record<string, { games: Record<string, { unlockedOutfits: string[]; outfit: string; best: number }>; stickers: string[] }> }).people[STAR];
    expect(star.games['reef-builder'].outfit).toBe('sunhat');
    expect(star.stickers).toContain('singing-shell');
  });
});

const READS: [string, Fault[]][] = [
  ['slow', ['slow']],
  ['failing twice', ['fail', 'fail']],
  ['never finishing', ['hang']],
];
describe.each(READS)('a record read %s', (_name, faults) => {
  it('opens within the usual time plus the 2 s Reef phase, marks only that learner, and changes nothing earned', async () => {
    double.nextOn(reefRecordKey(STAR), 'get', ...faults);
    const before = double.snapshot(), { store, took } = await open();
    expect(took).toBeLessThan(usual + REEF_RECORD_MS + SLACK);
    // Only Star's read failed, so only Star is unsure; with no record in memory there is nothing to continue.
    expect(store.get().reefUnsure).toEqual([STAR]);
    expect(store.get().reefRecords).toEqual({});
    // A failed read keeps nothing aside and leaves every key as it was.
    await sleep(faults[0] === 'slow' ? SLOW_MS : 50);
    expect(double.snapshot()).toEqual(before);
    await play(store.get);
    expect(stored()).toEqual(healthy);
    expect(double.data.get(COVE)).toBe(COVE_ROW);
  });
});
describe('a record read', () => {
  it('that fails once is tried again and loads', async () => {
    double.next('get', 'fail');
    const { store } = await open();
    expect(store.get().reefUnsure).toEqual([]);
    expect(Object.keys(store.get().reefRecords)).toEqual([STAR]);
  });
  it('that never finishes for every learner still lets the app open in about 2 s', async () => {
    double.always('get', 'hang'); double.always('keys', 'hang');
    const { store, took } = await open();
    expect(took).toBeGreaterThanOrEqual(REEF_RECORD_MS - 50);
    expect(took).toBeLessThan(usual + REEF_RECORD_MS + SLACK);
    expect(store.get().reefRecords).toEqual({});
    expect([...store.get().reefUnsure].sort()).toEqual(fixtureSave().learning!.people.map(p => p.id).sort());
    double.always('get'); double.always('keys');
    await play(store.get);
    expect(stored()).toEqual(healthy);
  });
  it('that failed never freezes the key: later writes and removals land once storage answers', async () => {
    double.nextOn(reefRecordKey(STAR), 'get', 'fail', 'fail');
    const { store } = await open();
    expect(store.get().reefUnsure).toContain(STAR);
    const save = store.get().save;
    expect(await step(() => store.get().reefRecordWrite(reefRecord(save, STAR, { round: 'reef-after', helped: true }), store.get().epoch))).toBe(true);
    await until(() => double.data.get(reefRecordKey(STAR)) === JSON.stringify(reefRecord(save, STAR, { round: 'reef-after', helped: true })), 1_000);
    expect(await step(() => store.get().reefRecordRemove(STAR, store.get().epoch))).toBe(true);
    await until(() => !double.data.has(reefRecordKey(STAR)), 1_000);
    expect(double.data.has(reefRecordKey(STAR))).toBe(false);
  });
});

const WRITES: [string, Fault[]][] = [
  ['slow', ['slow']],
  ['failing once', ['fail']],
  ['failing twice', ['fail', 'fail']],
  ['never finishing', ['hang']],
];
describe.each(WRITES)('a record write %s', (name, faults) => {
  it('costs at most that reef: every family write lands at once and the family save is as a healthy one', async () => {
    const { store } = await open();
    let n = 0;
    // A record write and a removal fall between the family's moves, each meeting the fault.
    const during = () => {
      const s = store.get(), round = `reef-during-${n++}`;
      double.next('set', ...faults);
      expect(s.reefRecordWrite(reefRecord(s.save, STAR, { round }), s.epoch)).toBe(true);
    };
    const t = performance.now();
    await play(store.get, during);
    // Faults never slowed the family: waiting on even one slow write would add 2.5 s, and a hung one would never end.
    expect(performance.now() - t).toBeLessThan(healthyPlay + REEF_RECORD_MS + SLACK);
    expect(stored()).toEqual(healthy);
    expect(double.data.get(COVE)).toBe(COVE_ROW);
    // Only a write that misses the 2 s bound marks the learner unsure (Z7). One that fails outright leaves the device as it was and marks no one.
    if (name === 'slow' || name === 'never finishing') {
      await until(() => store.get().reefUnsure.includes(STAR), REEF_RECORD_MS + SLACK);
      expect(store.get().reefUnsure).toEqual([STAR]);
    } else {
      await sleep(50);
      expect(store.get().reefUnsure).toEqual([]);
    }
    // The in-memory copy stays the session's truth.
    expect(store.get().reefRecords[STAR]?.round).toBe(`reef-during-${n - 1}`);
    // Restore, start-fresh and removeLearner never wait on the record queue (assignEarlier has its own test below).
    double.always('set', 'hang'); double.always('remove', 'hang'); double.always('keys', 'hang');
    const quick = async (work: () => Promise<unknown>) => { const at = performance.now(); await step(work, 0); expect(performance.now() - at).toBeLessThan(REEF_RECORD_MS / 2 + SLACK); };
    const backup = await store.get().backup();
    await quick(async () => expect(await store.get().removeLearner(STAR)).toBe(true));
    expect(JSON.parse(family.raw!).learning.people.map((p: { id: string }) => p.id)).not.toContain(STAR);
    await quick(() => store.get().restore(backup));
    expect(stored()).toEqual(healthy);
    await quick(() => store.get().startFresh());
    expect(store.get().reefRecords).toEqual({});
    expect(double.data.get(COVE)).toBe(COVE_ROW);
  });
});

describe('assignEarlier', () => {
  it('replaces the family save through preserveAndReplace at once while the record queue hangs, and keeps every record', async () => {
    // The family save with one piece of earlier family work still to hand over.
    const v = JSON.parse(SAVE); v.profiles.unassigned.skills = { 'num.add-within-10': { tries: 4, right: 4, box: 1, day: 20000 } };
    family.reset(JSON.stringify(v));
    const { store } = await open();
    expect(store.get().reefRecords[STAR]).toBeDefined();
    double.always('set', 'hang'); double.always('remove', 'hang'); double.always('keys', 'hang'); double.always('get', 'hang');
    const s = store.get();
    expect(await step(() => s.reefRecordWrite(reefRecord(s.save, STAR, { round: 'reef-hung' }), s.epoch))).toBe(true);
    const preservedBefore = family.preserved.length, at = performance.now();
    expect(await step(() => store.get().assignEarlier('skills', STAR, store.get().epoch), 0)).toBe(true);
    expect(performance.now() - at).toBeLessThan(REEF_RECORD_MS / 2 + SLACK);
    // preserveAndReplace kept the save it replaced, then wrote the new one.
    expect(family.preserved.length).toBe(preservedBefore + 1);
    expect(JSON.parse(family.raw!).profiles.unassigned.skills).toBeUndefined();
    expect(store.get().reefRecords[STAR]?.round).toBe('reef-hung');
    expect(double.data.get(COVE)).toBe(COVE_ROW);
  });
});

describe('a recovery retry', () => {
  it('finishes within the 2 s Reef phase while the record store never answers', async () => {
    family.reset('{"version":3,');
    const store = await mount();
    await until(() => store.get().ready);
    expect(store.get().recovery).not.toBeNull();
    family.raw = SAVE;
    double.always('get', 'hang'); double.always('keys', 'hang');
    const t = performance.now();
    await step(() => store.get().retry(), 0);
    expect(performance.now() - t).toBeLessThan(usual + REEF_RECORD_MS + SLACK);
    expect(store.get().recovery).toBeNull();
    expect(store.get().ready).toBe(true);
    expect(stored()).toEqual((() => { const v = JSON.parse(SAVE); delete v.saveRevision; return v; })());
  });
});

describe('record queue order', () => {
  it('a held drop write, then a Helper write, land in issue order; a restart between them reopens the round as after the drop', async () => {
    const { store } = await open();
    const save = store.get().save, epoch = store.get().epoch;
    const drop = reefRecord(save, STAR, { round: 'reef-q', state: { ok: true, moves: 2 } }), helper = { ...drop, helped: true };
    double.next('set', 'hold', 'hold');
    await step(() => { expect(store.get().reefRecordWrite(drop, epoch)).toBe(true); expect(store.get().reefRecordWrite(helper, epoch)).toBe(true); });
    expect(store.get().reefRecords[STAR]).toEqual(helper);
    await sleep(30);
    // Only the drop write has started; the Helper write waits behind it.
    expect(double.waiting.map(w => w.method)).toEqual(['set']);
    double.waiting[0].release();
    await until(() => double.data.get(reefRecordKey(STAR)) === JSON.stringify(drop), 1_000);
    expect(double.waiting.map(w => w.method)).toEqual(['set']);
    // The app is killed before the Helper write lands: it never does. The next launch reopens the round after the drop.
    double.waiting[0].fail();
    await unmount();
    const again = await open();
    expect(again.store.get().reefRecords[STAR]).toEqual(drop);
    // Played through, the Helper write lands after the drop, never before it.
    double.calls.length = 0;
    const later = again.store.get();
    await step(() => { expect(later.reefRecordWrite(drop, later.epoch)).toBe(true); expect(later.reefRecordWrite(helper, later.epoch)).toBe(true); });
    await until(() => double.data.get(reefRecordKey(STAR)) === JSON.stringify(helper), 1_000);
    expect(double.calls.filter(c => c.method === 'set').length).toBe(2);
    expect(again.store.get().reefRecords[STAR]).toEqual(helper);
  });
  it('finishing R1 with its family write held back, then starting R2 and writing its drop, keeps R2 in memory and on disk', async () => {
    const { store } = await open();
    await step(() => store.get().selectLearner(STAR));
    const r1 = store.get().reefRecords[STAR]!;
    family.holdNext = true;
    await step(() => {
      const s = store.get();
      expect(s.arcade({ type: 'finish', game: 'reef-builder', level: 'w1-3', stars: 1, score: 90, round: r1.round, name: 'Star' }, me(s))).toBe(true);
      expect(s.reefRoundFinished(STAR, r1.round, s.epoch)).toBe(true);
    });
    // Map and Continue no longer see R1.
    expect(store.get().reefRecords[STAR]).toBeUndefined();
    // R2 starts (its Start removes any record) and its first drop is written, all before R1's family write settles.
    const s = store.get(), r2 = reefRecord(s.save, STAR, { round: 'reef-r2' });
    await step(() => { expect(s.reefRecordRemove(STAR, s.epoch)).toBe(true); expect(s.reefRecordWrite(r2, s.epoch)).toBe(true); });
    await until(() => double.data.get(reefRecordKey(STAR)) === JSON.stringify(r2), 1_000);
    family.held[0].release();
    await until(() => JSON.parse(family.raw!).arcade.people[STAR].rounds.includes(r1.round), 1_000);
    await sleep(50);
    expect(store.get().reefRecords[STAR]).toEqual(r2);
    expect(double.data.get(reefRecordKey(STAR))).toBe(JSON.stringify(r2));
  });
  it('a record operation that misses its bound marks only its learner, keeps the in-memory copy and the order', async () => {
    const { store } = await open();
    const save = store.get().save, epoch = store.get().epoch;
    const a = reefRecord(save, STAR, { round: 'reef-a' }), b = reefRecord(save, 'family', { round: 'reef-b' });
    double.next('set', 'slow');
    await step(() => { store.get().reefRecordWrite(a, epoch); store.get().reefRecordWrite(b, epoch); });
    await until(() => store.get().reefUnsure.length > 0, REEF_RECORD_MS + SLACK);
    expect(store.get().reefUnsure).toEqual([STAR]);
    expect(store.get().reefRecords[STAR]).toEqual(a);
    // The later write for another learner still waited for the slow one.
    expect(double.data.has(reefRecordKey('family'))).toBe(false);
    await until(() => double.data.has(reefRecordKey('family')), SLOW_MS);
    expect(double.data.get(reefRecordKey(STAR))).toBe(JSON.stringify(a));
    expect(double.data.get(reefRecordKey('family'))).toBe(JSON.stringify(b));
  });
});
