/**
 * The pure 3D Shell Song foundation stays pure and stays off (SS1.02): its four modules import no
 * screen, store, renderer or reading-provenance module, `levels3d.ts` takes only `songWords` from the
 * 2D game, and no app file imports any of them yet but the difficulty table (SS1.08).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { appFiles, edgesOf } from './helpers/import-graph';
import { SONG3D_BOARD_FILES } from './helpers/song-3d-board-files';

const DIR = 'src/arcade/games/shell-song/song';
/** Each module and the only modules it may load at run time, with the names it takes from each. */
const ALLOWED: Record<string, Record<string, string[]>> = {
  [`${DIR}/shells.ts`]: {},
  [`${DIR}/generator.ts`]: { 'src/arcade/types.ts': ['nextRandom'] },
  [`${DIR}/levels3d.ts`]: { 'src/arcade/types.ts': ['allLevelIds', 'levelNumber', 'worldOf'], 'src/arcade/games/shell-song/engine.ts': ['songWords'], [`${DIR}/generator.ts`]: ['SONG3D_FREE_START', 'SONG3D_HELPER_WINDOW', 'SONG3D_WINDOW', 'song3DHelperUnits', 'song3DTaps'] },
  [`${DIR}/state.ts`]: { 'src/arcade/lives.ts': ['createLives', 'validLives'], [`${DIR}/generator.ts`]: ['SONG3D_FREE_START', 'SONG3D_WINDOW', 'song3DDrawable', 'song3DSong', 'song3DSongTaps'], [`${DIR}/shells.ts`]: ['SONG3D_MAX_SHELLS', 'SONG3D_MIN_SHELLS'] },
};

/** Modules a file may name for types alone. */
const TYPES: Record<string, string[]> = {};
/**
 * The unwired Shell 3D set, which may import one another until the board is wired: every `song/*`
 * module, `play/layout.ts` and `play/gesture.ts` (the lead's decision on PR #636), and SS1.10's
 * `scene/` stage, which draws SS1.02's shells and is itself imported by no app file yet
 * (`tests/song-3d-scene.test.ts`), and SS1.12's unwired board files in `play/` (`tests/song-3d-play-imports.test.ts`).
 * Every other app file is still forbidden.
 */
const UNWIRED = (f: string) => f.startsWith(`${DIR}/`) || f === 'src/arcade/games/shell-song/play/layout.ts' || f === 'src/arcade/games/shell-song/play/gesture.ts' || f.startsWith('src/arcade/games/shell-song/scene/') || SONG3D_BOARD_FILES.includes(f);


describe('the 3D Shell Song foundation', () => {
  it.each(Object.keys(ALLOWED))('%s loads only what it may', file => {
    const loads: Record<string, string[]> = {};
    for (const e of edgesOf('.', file)) if (!e.typeOnly) (loads[e.to ?? e.spec] ??= []).push(...e.bindings.map(b => b.imported));
    for (const names of Object.values(loads)) names.sort();
    expect(loads).toEqual(Object.fromEntries(Object.entries(ALLOWED[file]).map(([to, names]) => [to, [...names].sort()])));
  });

  it.each(Object.keys(ALLOWED))('%s names no other module, even for types', file => {
    // Every edge, type-only ones included (`import type`, or an import of types alone).
    const named = [...new Set(edgesOf('.', file).map(e => e.to ?? e.spec))].sort();
    expect(named).toEqual([...Object.keys(ALLOWED[file]), ...(TYPES[file] ?? [])].sort());
    for (const e of edgesOf('.', file)) expect(e.to, `${file} -> ${e.spec}`).toBeDefined();
  });

  it('no app file outside the unwired Shell 3D set imports it yet, but the difficulty table and the gated entry wrapper', () => {
    // Only a file that names a `song/` path can import one; the rest are read but not parsed.
    const users = appFiles('.').filter(f => !UNWIRED(f) && /song\//.test(readFileSync(f, 'utf8')) && edgesOf('.', f).some(e => e.to?.startsWith(`${DIR}/`)));
    // SS1.08: the difficulty table reads a switched-on level's rows from the 3D level table and its step from the 3D clock.
    // SS1.16: the entry wrapper reads only `song3DLevel` from the 3D level table, gated behind `SONG_3D`.
    const lessonView = 'src/arcade/games/shell-song/play/ShowMe.tsx';
    expect(users.sort()).toEqual(['src/arcade/boundaries.ts', lessonView, 'src/arcade/games/shell-song/play/entry.tsx', 'src/arcade/games/shell-song/play/lesson.ts']);
    const lessonSeeds = edgesOf('.', lessonView).filter(e => e.to?.startsWith(`${DIR}/`));
    expect(lessonSeeds.map(e => [e.to, e.bindings.map(b => b.imported).sort()])).toEqual([
      [`${DIR}/proved.ts`, ['provedSong', 'songScoredSeed']],
      [`${DIR}/levels3d.ts`, ['song3DLevel']],
      [`${DIR}/soundWord.ts`, ['Song3DWordState']],
    ]);
    const reads = edgesOf('.', 'src/arcade/boundaries.ts').filter(e => e.to?.startsWith(`${DIR}/`)).map(e => [e.to!, e.bindings.map(b => b.imported).sort()] as const).sort(([a], [b]) => a.localeCompare(b));
    expect(reads).toEqual([[`${DIR}/levels3d.ts`, ['song3DLevel', 'song3DRules']], [`${DIR}/timing.ts`, ['song3DPace']]]);
    const entryReads = edgesOf('.', 'src/arcade/games/shell-song/play/entry.tsx').filter(e => e.to?.startsWith(`${DIR}/`)).map(e => [e.to!, e.bindings.map(b => b.imported).sort()] as const);
    expect(entryReads).toEqual([[`${DIR}/levels3d.ts`, ['song3DLevel']]]);
  });
});
