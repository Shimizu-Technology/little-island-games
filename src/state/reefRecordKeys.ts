/**
 * The keys an unfinished 3D reef may use on this device: one per learner, `reef-3d-v1:<learner id>`, and the copies
 * of an unreadable one kept aside, `reef-3d-preserved-<learner id>-<hash>`. `reefOnly` wraps a raw key-value store so
 * it can reach only those keys, so a Reef record can never touch `cove-device-v1` or the family save.
 */
export type ReefRecordStorage = {
  get: (key: string) => Promise<string | null>;
  set: (key: string, value: string) => Promise<void>;
  remove: (key: string) => Promise<void>;
  /** Every Reef record and preserved-copy key in the store, and no other key. */
  keys: () => Promise<string[]>;
};
export const REEF_RECORD_PREFIX = 'reef-3d-v1:';
export const REEF_PRESERVED_PREFIX = 'reef-3d-preserved-';
const learnerId = '[a-z0-9-]{1,40}';
const recordKey = new RegExp(`^reef-3d-v1:(${learnerId})$`), preservedKey = new RegExp(`^reef-3d-preserved-(${learnerId})-([0-9a-f]{16})$`);
/** The learner a Reef record key belongs to, or null for any other key. */
export const reefRecordOwner = (key: string) => recordKey.exec(key)?.[1] ?? null;
/** The learner a preserved-copy key belongs to, or null for any other key. */
export const reefPreservedOwner = (key: string) => preservedKey.exec(key)?.[1] ?? null;
export const reefStorageKey = (key: string) => reefRecordOwner(key) !== null || reefPreservedOwner(key) !== null;
export function reefOnly(store: ReefRecordStorage): ReefRecordStorage {
  const own = (key: string) => { if (!reefStorageKey(key)) throw new Error('Not a Reef record key.'); };
  return {
    get: async key => { own(key); return store.get(key); },
    set: async (key, value) => { own(key); await store.set(key, value); },
    remove: async key => { own(key); await store.remove(key); },
    keys: async () => (await store.keys()).filter(reefStorageKey),
  };
}
