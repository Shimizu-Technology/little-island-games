import Storage from 'expo-sqlite/kv-store';
import { reefOnly } from './reefRecordKeys';
/** Puzzles' key-value store (`src/cove/storage.native.ts`), never the family save's own database. */
export const reefRecordStorage = reefOnly({
  get: key => Storage.getItemAsync(key),
  set: (key, value) => Storage.setItemAsync(key, value),
  remove: async key => { await Storage.removeItemAsync(key); },
  keys: () => Storage.getAllKeysAsync(),
});
