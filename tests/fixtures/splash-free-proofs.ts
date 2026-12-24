/**
 * The stored Free Play proofs (tests/fixtures/splash-free-proofs.json, written by tests/splash-free-proofs-write.test.ts):
 * each step's library seeds, and for each pair (a stretch after one that can come before it) both bot runs' checks
 * and strokes (splash/bot.ts `encodeStrokes`). Nothing in the app imports this file.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { FreeCheck, FreePair } from '../../src/arcade/games/fruit-splash/splash/freeProve';

export type StoredRun = FreeCheck & { strokes: string };
export type StoredPair = FreePair & { off: StoredRun; on: StoredRun };
export type StoredFree = { version: 1; steps: number[][]; pairs: StoredPair[] };

export const storedFree = (): StoredFree => JSON.parse(readFileSync(fileURLToPath(new URL('./splash-free-proofs.json', import.meta.url)), 'utf8'));
