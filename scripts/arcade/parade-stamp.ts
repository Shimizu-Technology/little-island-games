/**
 * The stamp a full Rail Parade proof leaves (see prove-parade.ts): a hash of every source the proof
 * depends on, the parade's own folder only, and what the proof found. tests/parade-proofs.test.ts
 * checks the hashes, so changing the levels, engine, bot or pools without proving again fails.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const STAMP_FILE = "tests/fixtures/parade-proof-stamp.json";
export const PARADE_PROOF_SOURCES = ["bot", "coach", "engine", "garden", "learn", "levels", "prove", "proved", "spawn", "tuning"].map((f) => `src/arcade/games/rail-parade/parade/${f}.ts`);

export type ParadeStamp = {
  version: 1;
  sources: Record<string, string>;
  result: {
    levels: Record<string, { seeds: number; regroups: number }>;
    endless: { seeds: number };
    /** Clever Chicks: seeds proved by the bot, and the resting states and unfolds the no-trap proof walked. */
    learn: Record<string, { seeds: number; states: number; unfolds: number }>;
    runs: number;
    cpuSeconds: number;
  };
};

export const repoPath = (path: string) => fileURLToPath(new URL(`../../${path}`, import.meta.url));

/** sha256 of each source, line endings made plain first. */
export function paradeSourceHashes(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const path of PARADE_PROOF_SOURCES) out[path] = createHash("sha256").update(readFileSync(repoPath(path), "utf8").replace(/\r\n/g, "\n")).digest("hex");
  return out;
}
