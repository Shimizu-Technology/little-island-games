/**
 * RB1.01 (issue #575): the unfinished-reef record adapter. Native uses Puzzles' key-value store
 * (`expo-sqlite/kv-store`), web uses `localStorage`; both reach only Reef keys, so `cove-device-v1` and the family
 * save can't be touched. On the web a full or missing `localStorage` fails closed: the record isn't kept, the app
 * still opens and every family save still lands.
 */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const kv = vi.hoisted(() => ({ data: new Map<string, string>() }));
vi.mock('expo-sqlite/kv-store', () => ({ default: {
  getItemAsync: async (key: string) => kv.data.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => { kv.data.set(key, value); },
  removeItemAsync: async (key: string) => kv.data.delete(key),
  getAllKeysAsync: async () => [...kv.data.keys()],
} }));
vi.mock('../src/state/storage', async () => ({ storage: (await import('./helpers/reef-family-disk')).familyStorage }));
// The Store here runs on the web adapter, over whatever `localStorage` the test puts in place.
vi.mock('../src/state/reefRecordStorage', async () => import('../src/state/reefRecordStorage.web'));
vi.mock('react-native', () => ({ AppState: { addEventListener: () => ({ remove() {} }) } }));
vi.mock('../src/components/Audio', async () => ({ AudioPreferences: (await import('react')).createContext({}) }));

const { reefRecordStorage: native } = await import('../src/state/reefRecordStorage.native');
const { reefRecordStorage: web } = await import('../src/state/reefRecordStorage.web');
const { reefRecordStorage: fallback } = await vi.importActual<typeof import('../src/state/reefRecordStorage')>('../src/state/reefRecordStorage');
const { family } = await import('./helpers/reef-family-disk');
const { COVE, COVE_ROW, SAVE, STAR, me, mount, recordText, reefRecord, reefRecordKey, sleep, step, unmount, until } = await import('./helpers/reef-store');
const { REEF_RECORD_MS } = await import('../src/state/Store');

/** A browser `localStorage`, optionally full for Reef keys. */
function browserStorage(full = false) {
  const data = new Map<string, string>();
  return { data, store: {
    get length() { return data.size; },
    key: (i: number) => [...data.keys()][i] ?? null,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { if (full && key.startsWith('reef-3d')) throw Object.assign(new Error('The quota has been exceeded.'), { name: 'QuotaExceededError' }); data.set(key, value); },
    removeItem: (key: string) => { data.delete(key); },
    clear: () => data.clear(),
  } };
}
beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); kv.data.clear(); family.reset(SAVE); });
afterEach(async () => { await unmount(); vi.unstubAllGlobals(); });

describe('the adapters', () => {
  it('native keeps records in Puzzles\' key-value store and can reach no other key', async () => {
    kv.data.set(COVE, COVE_ROW); kv.data.set('little-island.save', 'family');
    await native.set(reefRecordKey(STAR), 'r');
    expect(await native.get(reefRecordKey(STAR))).toBe('r');
    await native.set('reef-3d-preserved-family-0123456789abcdef', 'p');
    expect((await native.keys()).sort()).toEqual(['reef-3d-preserved-family-0123456789abcdef', reefRecordKey(STAR)]);
    await native.remove(reefRecordKey(STAR));
    for (const key of [COVE, 'little-island.save', 'reef-3d-v2:family']) {
      await expect(native.get(key)).rejects.toThrow();
      await expect(native.set(key, 'x')).rejects.toThrow();
      await expect(native.remove(key)).rejects.toThrow();
    }
    expect([...kv.data.entries()].sort()).toEqual([[COVE, COVE_ROW], ['little-island.save', 'family'], ['reef-3d-preserved-family-0123456789abcdef', 'p']]);
    // It names only the key-value store, never the family save's database.
    const source = readFileSync('src/state/reefRecordStorage.native.ts', 'utf8');
    expect(source).toContain("from 'expo-sqlite/kv-store'");
    expect(source).not.toMatch(/little-island\.db|openDatabase|from ['"]expo-sqlite['"]/);
  });
  it('web keeps records in localStorage and can reach no other key', async () => {
    const { data, store } = browserStorage();
    vi.stubGlobal('localStorage', store);
    data.set(COVE, COVE_ROW);
    await web.set(reefRecordKey(STAR), 'r');
    expect(await web.keys()).toEqual([reefRecordKey(STAR)]);
    await expect(web.set(COVE, 'x')).rejects.toThrow();
    await web.remove(reefRecordKey(STAR));
    expect([...data.entries()]).toEqual([[COVE, COVE_ROW]]);
  });
  it('web fails closed when localStorage is full, missing or blocked', async () => {
    vi.stubGlobal('localStorage', browserStorage(true).store);
    await expect(web.set(reefRecordKey(STAR), 'r')).rejects.toThrow(/quota/);
    vi.stubGlobal('localStorage', undefined);
    for (const call of [() => web.get(reefRecordKey(STAR)), () => web.set(reefRecordKey(STAR), 'r'), () => web.remove(reefRecordKey(STAR)), () => web.keys()]) await expect(call()).rejects.toThrow();
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw Object.assign(new Error('The operation is insecure.'), { name: 'SecurityError' }); } });
    try { await expect(web.keys()).rejects.toThrow(); } finally { delete (globalThis as { localStorage?: unknown }).localStorage; }
  });
  it('the fallback for other targets keeps nothing', async () => {
    await fallback.set(reefRecordKey(STAR), 'r');
    expect(await fallback.get(reefRecordKey(STAR))).toBeNull();
    expect(await fallback.keys()).toEqual([]);
    await expect(fallback.set(COVE, 'x')).rejects.toThrow();
  });
});

describe('the Store on the web', () => {
  it('with localStorage full, a record isn\'t kept and nothing else breaks', async () => {
    const { data, store } = browserStorage(true);
    data.set(COVE, COVE_ROW);
    vi.stubGlobal('localStorage', store);
    const app = await mount();
    await until(() => app.get().ready);
    expect(app.get().recovery).toBeNull();
    await step(() => app.get().selectLearner(STAR));
    const s = app.get();
    expect(await step(() => s.reefRecordWrite(reefRecord(s.save, STAR), s.epoch))).toBe(true);
    await sleep(50);
    // A write that fails outright leaves the device as it was and marks no one: only a failed read or a missed bound does.
    expect(app.get().reefUnsure).toEqual([]);
    expect(app.get().reefRecords[STAR]).toBeDefined();
    expect(data.has(reefRecordKey(STAR))).toBe(false);
    expect(await step(() => app.get().arcade({ type: 'finish', game: 'reef-builder', level: 'w1-4', stars: 3, score: 300, round: 'reef-web-1', name: 'Star' }, me(app.get())))).toBe(true);
    await until(() => !app.get().saving, 1_000);
    expect(JSON.parse(family.raw!).arcade.people[STAR].games['reef-builder'].stars['w1-4']).toBe(3);
    expect(app.get().error).toBeNull();
    expect([...data.entries()]).toEqual([[COVE, COVE_ROW]]);
  });
  it('with localStorage missing, the app opens at once, no record is read, and every save still lands', async () => {
    vi.stubGlobal('localStorage', undefined);
    const app = await mount();
    const took = await until(() => app.get().ready, 5_000, app.started);
    expect(took).toBeLessThan(REEF_RECORD_MS);
    expect(app.get().recovery).toBeNull();
    expect(app.get().reefRecords).toEqual({});
    expect(app.get().reefUnsure).toContain(STAR);
    expect(await step(() => app.get().arcade({ type: 'finish', game: 'canoe-cargo', level: 'w1-4', stars: 2, score: 300, round: 'cargo-web-1', name: 'Family' }, me(app.get())))).toBe(true);
    await until(() => !app.get().saving, 1_000);
    expect(JSON.parse(family.raw!).arcade.people.family.rounds).toContain('cargo-web-1');
    expect(app.get().error).toBeNull();
    await sleep(10);
  });
  it('a stored record on the web loads before ready', async () => {
    const { data, store } = browserStorage();
    data.set(reefRecordKey(STAR), recordText(STAR)); data.set(COVE, COVE_ROW);
    vi.stubGlobal('localStorage', store);
    const app = await mount();
    await until(() => app.get().ready);
    expect(Object.keys(app.get().reefRecords)).toEqual([STAR]);
    expect(data.get(COVE)).toBe(COVE_ROW);
  });
});
