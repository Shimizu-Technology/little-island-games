/**
 * Sound a Word stays pure, has zero reading-provenance or 2D imports, and stays off (SS1.05):
 * `soundWord.ts` loads only `types.ts`, `state.ts` and `timing.ts` (naming `engine.ts` for types
 * alone), never touches `src/learn/reading/provenance`, `levels3d.ts` or the 2D game, and no app
 * file outside the unwired Shell 3D set imports it yet.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { appFiles, closure, edgesOf } from './helpers/import-graph';
import { SONG3D_BOARD_FILES } from './helpers/song-3d-board-files';

const DIR = 'src/arcade/games/shell-song/song';
const FILE = `${DIR}/soundWord.ts`;
const ALLOWED: Record<string, string[]> = {
  'src/arcade/types.ts': ['nextRandom'],
  [`${DIR}/state.ts`]: ['SONG3D_COUNT_MAX', 'createSong3DState'],
  [`${DIR}/timing.ts`]: [
    'SONG3D_HMM_AT_MS', 'SONG3D_HMM_MS', 'SONG3D_OPENING_MS', 'SONG3D_READER_REST_MS',
    'SONG3D_REPLAY_MS', 'SONG3D_REST_MS', 'SONG3D_SHOW_AT_MS', 'SONG3D_WORD_PACE',
  ],
};
const TYPES = [`${DIR}/engine.ts`];
const UNWIRED = (f: string) =>
  f.startsWith(`${DIR}/`) || SONG3D_BOARD_FILES.includes(f) || f === 'src/arcade/games/shell-song/play/lesson.ts' || f === 'src/arcade/games/shell-song/play/ShowMe.tsx';

describe('Sound a Word isolation', () => {
  it('soundWord.ts loads only what it may', () => {
    const loads: Record<string, string[]> = {};
    for (const e of edgesOf('.', FILE)) if (!e.typeOnly) (loads[e.to ?? e.spec] ??= []).push(...e.bindings.map(b => b.imported));
    for (const names of Object.values(loads)) names.sort();
    expect(loads).toEqual(Object.fromEntries(Object.entries(ALLOWED).map(([to, names]) => [to, [...names].sort()])));
  });

  it('soundWord.ts names no other module, even for types', () => {
    const named = [...new Set(edgesOf('.', FILE).map(e => e.to ?? e.spec))].sort();
    expect(named).toEqual([...Object.keys(ALLOWED), ...TYPES].sort());
    for (const e of edgesOf('.', FILE)) expect(e.to, `${FILE} -> ${e.spec}`).toBeDefined();
  });

  it('soundWord.ts never reaches provenance, levels3d.ts, the 2D game, screen, store or renderer', () => {
    const loaded = closure('.', FILE);
    expect(loaded).not.toContain(`${DIR}/levels3d.ts`);
    expect(loaded.some(f => f.includes('provenance'))).toBe(false);
    expect(loaded.some(f => f === 'src/arcade/games/shell-song/engine.ts')).toBe(false);
    expect(loaded.filter(f => !f.startsWith(`${DIR}/`))).toEqual(['src/arcade/lives.ts', 'src/arcade/types.ts']);
  });

  it('no app file outside the unwired Shell 3D set imports soundWord.ts yet', () => {
    const users = appFiles('.').filter(
      f => !UNWIRED(f) && /soundWord/.test(readFileSync(f, 'utf8')) && edgesOf('.', f).some(e => e.to === FILE),
    );
    expect(users).toEqual([]);
  });
});
