/**
 * The 3D Shell Song's pace and clock (spec: "Playback: pace, light and rest", "The child's turn",
 * "Replay and \"In parts\""). The pace table below is a literal copy of the spec's rows; the rest of
 * the file checks the dark-gap formula and that no level ever steps faster than 500 ms.
 */
import { describe, expect, it } from 'vitest';
import { song3DSongTaps } from '../src/arcade/games/shell-song/song/generator';
import { song3DLevels, song3DRules } from '../src/arcade/games/shell-song/song/levels3d';
import * as timing from '../src/arcade/games/shell-song/song/timing';
import { song3DDark, song3DPace } from '../src/arcade/games/shell-song/song/timing';

/** The spec's pace table, row by row: song length in taps, then step, lit and dark, without and with Helper. */
const TABLE = [
  { row: '1–5 taps', taps: [1, 2, 3, 4, 5], modes: ['level', 'free'], pace: [600, 510, 90], helper: [720, 612, 108] },
  { row: '6 or more taps', taps: [6, 7, 8, 9, 10, 12], modes: ['level'], pace: [500, 420, 80], helper: [620, 527, 93] },
  { row: '6 or more taps (Free Play below 10)', taps: [6, 7, 8, 9], modes: ['free'], pace: [500, 420, 80], helper: [620, 527, 93] },
  { row: '10 or more (Free Play only)', taps: [10, 11, 14, 23, 24], modes: ['free'], pace: [440, 360, 80], helper: [560, 476, 84] },
  { row: 'Sound a Word (3 sounds)', taps: [3], modes: ['word'], pace: [3200, 1900, 1300], helper: [3200, 1900, 1300] },
] as const;

describe('the pace table', () => {
  it.each(TABLE)('$row', ({ taps, modes, pace, helper }) => {
    for (const mode of modes)
      for (const n of taps) {
        expect(song3DPace(mode, n, false), `${mode} ${n}`).toEqual({ step: pace[0], lit: pace[1], dark: pace[2] });
        expect(song3DPace(mode, n, true), `${mode} ${n} Helper`).toEqual({ step: helper[0], lit: helper[1], dark: helper[2] });
      }
  });

  it('the dark gap is max(80 ms, 15% of the step), outside Sound a Word', () => {
    for (const [step, dark] of [[600, 90], [500, 80], [440, 80], [720, 108], [620, 93], [560, 84], [533, 80], [534, 80], [540, 81], [700, 105], [400, 80]]) expect(song3DDark(step), `${step}`).toBe(dark);
    for (const mode of ['level', 'free'] as const)
      for (let taps = 1; taps <= 30; taps++)
        for (const helper of [false, true]) {
          const p = song3DPace(mode, taps, helper);
          expect(p.dark).toBe(Math.max(80, Math.round(p.step * 0.15)));
          expect(p.lit + p.dark).toBe(p.step);
          // Two notes on one shell always read as two, and a released note's 80 ms fade ends in the dark.
          expect(p.dark).toBeGreaterThanOrEqual(timing.SONG3D_FADE_MS);
        }
  });

  it('Helper adds 120 ms a step, and the slower-replay seam adds on top', () => {
    for (const mode of ['level', 'free'] as const)
      for (const taps of [2, 6, 10, 24]) {
        expect(song3DPace(mode, taps, true).step - song3DPace(mode, taps, false).step).toBe(120);
        expect(song3DPace(mode, taps, true, 100).step).toBe(song3DPace(mode, taps, false).step + 220);
      }
    expect(() => song3DPace('level', 3, false, -1)).toThrow(RangeError);
    expect(() => song3DPace('level', 0, false)).toThrow(RangeError);
    // Sound a Word checks its arguments too, though its pace never changes.
    expect(() => song3DPace('word', 0, false)).toThrow(RangeError);
    expect(() => song3DPace('word', 2.5, true)).toThrow(RangeError);
    expect(() => song3DPace('word', 3, false, -1)).toThrow(RangeError);
    expect(() => song3DPace('word', 3, false, 0.5)).toThrow(RangeError);
    expect(song3DPace('word', 3, true, 100)).toEqual({ step: 3200, lit: 1900, dark: 1300 });
  });

  it('scored levels never step faster than 500 ms, at every song of every level, Helper off and on', () => {
    const fast: string[] = [];
    for (const level of song3DLevels.filter(l => l.kind !== 'word')) {
      const rules = song3DRules(level);
      level.units.forEach((_, k) => {
        for (const helper of [false, true]) {
          const taps = song3DSongTaps(rules, k, helper);
          if (song3DPace('level', taps, helper).step < 500) fast.push(`${level.id} song ${k + 1}`);
        }
      });
    }
    expect(fast).toEqual([]);
    // The longest level song is W5-8's tune played twice, 10 taps: still 500 ms.
    expect(Math.max(...song3DLevels.flatMap(l => l.taps))).toBe(10);
    expect(song3DPace('level', 10, false).step).toBe(500);
  });
});

describe('the clock', () => {
  it('holds the spec\'s lengths', () => {
    expect({
      opening: timing.SONG3D_OPENING_MS, rest: timing.SONG3D_REST_MS, holdFallback: timing.SONG3D_HOLD_FALLBACK_MS, replay: timing.SONG3D_REPLAY_MS,
      minNote: timing.SONG3D_MIN_NOTE_MS, sustain: timing.SONG3D_SUSTAIN_MS, fade: timing.SONG3D_FADE_MS, glowTail: timing.SONG3D_GLOW_TAIL_MS,
      doubleContact: timing.SONG3D_DOUBLE_CONTACT_MS, idle: timing.SONG3D_IDLE_MS, helper: timing.SONG3D_HELPER_MS, partsFrom: timing.SONG3D_PARTS_FROM, partNotes: timing.SONG3D_PART_NOTES,
    }).toEqual({ opening: 2400, rest: 1000, holdFallback: 3000, replay: 500, minNote: 180, sustain: 1500, fade: 80, glowTail: 120, doubleContact: 30, idle: 10000, helper: 120, partsFrom: 7, partNotes: 3 });
  });
});
