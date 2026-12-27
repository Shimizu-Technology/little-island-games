// Metro picks reefRecordStorage.native.ts or reefRecordStorage.web.ts. This fallback, also the tests' default, keeps nothing.
import { reefOnly } from './reefRecordKeys';
export const reefRecordStorage = reefOnly({ get: async () => null, set: async () => {}, remove: async () => {}, keys: async () => [] });
