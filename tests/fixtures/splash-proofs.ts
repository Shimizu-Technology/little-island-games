/**
 * The stored World 1 proofs (tests/fixtures/splash-proofs.json, written by tests/splash-proofs-write.test.ts): per
 * level its targets and lowest best, and per served seed every bot run's checks and both clean runs' strokes
 * (splash/bot.ts `encodeStrokes`). Nothing in the app imports this file.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { ProofChecks } from '../../src/arcade/games/fruit-splash/splash/prove';

export type StoredSeed = ProofChecks & { seed: number; offStrokes: string; onStrokes: string };
export type StoredLevel = { targets: readonly [number, number]; lowest: number; seeds: StoredSeed[] };
export type StoredProofs = { version: 1; levels: Record<string, StoredLevel> };

export const storedProofs = (): StoredProofs => JSON.parse(readFileSync(fileURLToPath(new URL('./splash-proofs.json', import.meta.url)), 'utf8'));
