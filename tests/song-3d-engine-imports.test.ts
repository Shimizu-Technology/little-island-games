/**
 * The pure 3D Shell Song engine stays pure and stays off (SS1.03): `timing.ts` and `engine.ts` load
 * only the SS1.02 foundation, no screen, store, renderer, audio or reading-provenance module and
 * nothing from the 2D game, and no app file imports either of them yet but the difficulty table, for the step (SS1.08).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { appFiles, closure, edgesOf } from './helpers/import-graph';
import { SONG3D_BOARD_FILES } from './helpers/song-3d-board-files';

const DIR = 'src/arcade/games/shell-song/song';
/** Each module and the only modules it may load at run time, with the names it takes from each. */
const ALLOWED: Record<string, Record<string, string[]>> = {
  [`${DIR}/timing.ts`]: {},
  [`${DIR}/engine.ts`]: {
    // The shared hearts contract, for Helper switched mid-round in Free Play (SS1.04).
    'src/arcade/lives.ts': ['configureLives'],
    [`${DIR}/generator.ts`]: ['song3DSong'],
    // Pure Sound a Word rules built on this engine (SS1.05).
    [`${DIR}/soundWord.ts`]: ['song3DWordRestMs', 'wordEnterPicture', 'wordHearWord', 'wordOutOfOrder', 'wordPickPicture', 'wordPromptBeat', 'wordShow'],
    [`${DIR}/state.ts`]: ['SONG3D_COUNT_MAX', 'createSong3DState'],
    [`${DIR}/timing.ts`]: [
      'SONG3D_DOUBLE_CONTACT_MS', 'SONG3D_ENDING_MS', 'SONG3D_FADE_MS', 'SONG3D_GLOW_TAIL_MS', 'SONG3D_HMM_AT_MS', 'SONG3D_HMM_MS', 'SONG3D_HOLD_FALLBACK_MS',
      'SONG3D_IDLE_MS', 'SONG3D_MIN_NOTE_MS', 'SONG3D_OPENING_MS', 'SONG3D_PARTS_FROM', 'SONG3D_PART_NOTES', 'SONG3D_READER_JOINED_REST_MS',
      'SONG3D_READER_REST_MS', 'SONG3D_REPLAY_MS', 'SONG3D_REST_MS', 'SONG3D_SHOW_AT_MS', 'SONG3D_SLIP_QUIET_MS', 'SONG3D_SLIP_RELEASE_MS',
      'SONG3D_SLOWER_MS', 'SONG3D_SUSTAIN_MS', 'song3DPace', 'song3DShowMs',
    ],
  },
};

/** Modules a file may name for types alone. */
const TYPES: Record<string, string[]> = { [`${DIR}/timing.ts`]: [`${DIR}/generator.ts`] };
/**
 * The unwired Shell 3D set, which may import one another until the board is wired: every `song/*`
 * module, `play/layout.ts` and `play/gesture.ts` (the lead's decision on PR #636), and SS1.12's unwired
 * board files in `play/` (`tests/song-3d-play-imports.test.ts`). Every other app file is still forbidden.
 */
const UNWIRED = (f: string) => f.startsWith(`${DIR}/`) || f === 'src/arcade/games/shell-song/play/layout.ts' || f === 'src/arcade/games/shell-song/play/gesture.ts' || SONG3D_BOARD_FILES.includes(f);


describe('the pure 3D Shell Song engine', () => {
  it.each(Object.keys(ALLOWED))('%s loads only what it may', file => {
    const loads: Record<string, string[]> = {};
    for (const e of edgesOf('.', file)) if (!e.typeOnly) (loads[e.to ?? e.spec] ??= []).push(...e.bindings.map(b => b.imported));
    for (const names of Object.values(loads)) names.sort();
    expect(loads).toEqual(Object.fromEntries(Object.entries(ALLOWED[file]).map(([to, names]) => [to, [...names].sort()])));
  });

  it.each(Object.keys(ALLOWED))('%s names no other module, even for types', file => {
    const named = [...new Set(edgesOf('.', file).map(e => e.to ?? e.spec))].sort();
    expect(named).toEqual([...Object.keys(ALLOWED[file]), ...(TYPES[file] ?? [])].sort());
    for (const e of edgesOf('.', file)) expect(e.to, `${file} -> ${e.spec}`).toBeDefined();
  });

  it('everything the engine loads reaches the 2D game only through levels3d.ts\'s songWords, and the engine never loads levels3d.ts', () => {
    const loaded = closure('.', `${DIR}/engine.ts`);
    expect(loaded).not.toContain(`${DIR}/levels3d.ts`);
    expect(loaded.filter(f => !f.startsWith(`${DIR}/`))).toEqual(['src/arcade/lives.ts', 'src/arcade/types.ts']);
  });

  it('keeps outside users to the difficulty table and the lazy lesson, each reading only its timing constants', () => {
    const mine = Object.keys(ALLOWED);
    const users = appFiles('.').filter(f => !UNWIRED(f) && /song\//.test(readFileSync(f, 'utf8')) && edgesOf('.', f).some(e => e.to !== undefined && mine.includes(e.to)));
    // SS1.08: the difficulty table reads a switched-on level's deciding step from the 3D clock, and nothing from the engine.
    const lesson = 'src/arcade/games/shell-song/play/lesson.ts';
    expect(users.sort()).toEqual(['src/arcade/boundaries.ts', lesson]);
    const reads = edgesOf('.', 'src/arcade/boundaries.ts').filter(e => e.to !== undefined && mine.includes(e.to)).map(e => [e.to, e.bindings.map(b => b.imported)]);
    expect(reads).toEqual([[`${DIR}/timing.ts`, ['song3DPace']]]);
    const lessonReads = edgesOf('.', lesson).filter(e => e.to !== undefined && mine.includes(e.to)).map(e => [e.to, e.bindings.map(b => b.imported)]);
    expect(lessonReads).toEqual([[`${DIR}/engine.ts`, ['Song3DEngine']], [`${DIR}/timing.ts`, ['SONG3D_MIN_NOTE_MS', 'SONG3D_READER_REST_MS', 'SONG3D_WORD_PACE']]]);
  });
});
