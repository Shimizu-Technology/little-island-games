/**
 * The stored World 2 proofs (tests/fixtures/splash-world2-proofs.json, written by tests/splash-world2-proofs-write.test.ts),
 * in the same shape as World 1's (splash-proofs.ts). Nothing in the app imports this file.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { StoredProofs } from './splash-proofs';

export const storedWorldTwoProofs = (): StoredProofs => JSON.parse(readFileSync(fileURLToPath(new URL('./splash-world2-proofs.json', import.meta.url)), 'utf8'));
