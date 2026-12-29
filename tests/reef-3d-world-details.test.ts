import { createHash } from 'node:crypto';
import { afterEach, expect, it, vi } from 'vitest';
import type { WorldId } from '../src/arcade/types';

const baseHash = 'b33f9593311ca3a9d2a2612419cbc9b2b1418241fc9c0df734308c8f4d124b6e';
const checkpoint = ['w1', 'endless'] as const;
const all = ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'endless'] as const;

async function registryAt(enabled: readonly (WorldId | 'endless')[]) {
  vi.resetModules();
  vi.doMock('../src/arcade/games/reef-builder/play/choose', () => ({ REEF_3D: new Set(enabled) }));
  const { arcadeGames } = await import('../src/arcade/registry');
  return arcadeGames.find(game => game.id === 'reef-builder')!;
}

afterEach(() => { vi.doUnmock('../src/arcade/games/reef-builder/play/choose'); vi.resetModules(); });

it('changes only the enabled rocky worlds in the registry and keeps the word lexicon stable', async () => {
  const off = await registryAt([]);
  const wordsOff = [...(await import('../src/wordgames/lexicon')).getWordLexicon()].sort();
  expect(createHash('sha256').update(JSON.stringify(off)).digest('hex')).toBe(baseHash);
  const phase1 = await registryAt(checkpoint);
  expect(JSON.stringify(phase1), 'checkpoint registry bytes').toBe(JSON.stringify(off));

  const allOn = await registryAt(all);
  const details: Partial<Record<WorldId, string>> = {
    w4: 'Clear lines around two rocks.',
    w5: 'Clear lines around four rocks.',
    w6: 'Clear lines around six rocks.',
  };
  expect(allOn).toEqual({ ...off, worlds: off.worlds.map(world => ({ ...world, detail: details[world.id] ?? world.detail })) });
  expect([...(await import('../src/wordgames/lexicon')).getWordLexicon()].sort()).toEqual(wordsOff);

  const onlyFive = await registryAt(['w5']);
  expect(onlyFive).toEqual({ ...off, worlds: off.worlds.map(world => world.id === 'w5' ? { ...world, detail: details.w5 } : world) });
});
