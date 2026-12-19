/**
 * #371's recheck (N-4): the proof cache's rules fingerprint (`RULES` in scripts/arcade/prove-flight.ts)
 * covers every file the flight rules read, so a cache made before any of them changed is never reused:
 * the flight rules themselves, and the shared arcade files they import (the old levels' tree counts,
 * hearts, and the seeded random the gusts draw). The proved data the script writes is not a rule.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

const changed = vi.hoisted(() => ({ file: '' }));
vi.mock('node:fs', async (load) => {
  const fs = await load<typeof import('node:fs')>();
  const readFileSync = ((path: Parameters<typeof fs.readFileSync>[0], ...rest: unknown[]) => {
    const bytes = (fs.readFileSync as (...a: unknown[]) => Buffer | string)(path, ...rest);
    return changed.file && String(path).endsWith(changed.file) ? (typeof bytes === 'string' ? `${bytes}\n` : Buffer.concat([bytes, Buffer.from('\n')])) : bytes;
  }) as typeof fs.readFileSync;
  return { ...fs, default: { ...fs, readFileSync }, readFileSync };
});
afterEach(() => { changed.file = ''; vi.resetModules(); });

/** The fingerprint, worked out afresh with one file's bytes changed (or none). */
async function rulesWith(file: string) {
  vi.resetModules();
  changed.file = file;
  return (await import('../scripts/arcade/prove-flight')).RULES;
}

describe('the proof cache fingerprint', () => {
  it.each(['src/arcade/games/scrolling/content.ts', 'src/arcade/lives.ts', 'src/arcade/types.ts', 'src/arcade/games/fruit-bat-flight/flight/engine.ts', 'scripts/arcade/prove-flight.ts'])('changes when %s changes', async (file) => {
    const before = await rulesWith('');
    expect(before).toMatch(/^[0-9a-f]{12}$/);
    expect(await rulesWith(file)).not.toBe(before);
  });

  it('does not change with the proved data it writes', async () => {
    expect(await rulesWith('src/arcade/games/fruit-bat-flight/flight/proved.ts')).toBe(await rulesWith(''));
  });
});
