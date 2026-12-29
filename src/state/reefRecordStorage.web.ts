import { reefOnly } from './reefRecordKeys';
/** `localStorage`, looked up at each call. Missing, blocked or full, a call throws: the record isn't kept, and nothing else changes. */
const local = (): Storage => {
  const store = typeof localStorage === 'undefined' ? undefined : localStorage;
  if (!store) throw new Error('Reef records need local storage.');
  return store;
};
export const reefRecordStorage = reefOnly({
  get: async key => local().getItem(key),
  set: async (key, value) => { local().setItem(key, value); },
  remove: async key => { local().removeItem(key); },
  keys: async () => { const store = local(); return Array.from({ length: store.length }, (_, i) => store.key(i)).filter((key): key is string => key !== null); },
});
