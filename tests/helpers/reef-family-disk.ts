/**
 * The family save's storage for the unfinished-reef tests: what the Store reads and writes as the family save,
 * kept apart from the Reef record store (`reef-record-double.ts`). A test can hold or fail the next family write.
 */
import type { EnvelopeWrite, StorageAdapter } from '../../src/state/storage';

export const family = {
  raw: null as string | null,
  writes: [] as string[],
  preserved: [] as string[],
  /** The next `set` waits for `release()`, or fails with `fail()`. */
  holdNext: false,
  failNext: 0,
  held: [] as { release: () => void; fail: () => void }[],
  reset(raw: string | null) { Object.assign(this, { raw, writes: [], preserved: [], holdNext: false, failNext: 0 }); for (const h of this.held.splice(0)) h.fail(); },
};
export const familyStorage: StorageAdapter = {
  get: async () => family.raw,
  set: async (raw: string, _metadata?: EnvelopeWrite) => {
    if (family.holdNext) {
      family.holdNext = false;
      const ok = await new Promise<boolean>(resolve => { family.held.push({ release: () => resolve(true), fail: () => resolve(false) }); });
      if (!ok) throw new Error('The family save could not be written.');
    }
    if (family.failNext > 0) { family.failNext--; throw new Error('The family save could not be written.'); }
    family.raw = raw; family.writes.push(raw);
  },
  preserve: async (raw: string) => { family.preserved.push(raw); },
  readDrafts: async () => [],
  writeDraft: async () => {},
  discardSession: async () => {},
  listRecovery: async () => [],
  readRecovery: async () => null,
};
