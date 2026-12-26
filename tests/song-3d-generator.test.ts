/**
 * The 3D Shell Song generator, over many seeds of every level and Free Play, Helper off and on
 * (spec: "Song rules (the generator)", "Free Play", "Helper"; Testing Decisions, "Songs").
 */
import { describe, expect, it } from 'vitest';
import { song3DDrawable, song3DSong, song3DUnits, type Song3DRules } from '../src/arcade/games/shell-song/song/generator';
import { song3DLevels, song3DRules, type Song3DLevel } from '../src/arcade/games/shell-song/song/levels3d';

/** 160 seeds spread over the whole 32-bit range, plus both ends. */
const SEEDS = [0, 1, 0xffffffff, ...Array.from({ length: 157 }, (_, i) => Math.imul(i + 7, 2654435761) >>> 0)];
const SCORED = song3DLevels.filter(l => l.kind !== 'word');
const FREE: Song3DRules = song3DRules('endless');
/** Free Play rounds checked per seed: past the window by 20 rounds. */
const FREE_ROUNDS = 23 + 20;

/** Each level's songs for a seed, drawn once for the whole file. */
const drawnSongs = new Map<string, number[][]>();
const songsOf = (level: Song3DLevel, seed: number, short: boolean) => {
  const key = `${level.id}|${seed}|${short}`;
  if (!drawnSongs.has(key)) drawnSongs.set(key, level.units.map((_, k) => song3DSong(song3DRules(level), seed, k, short)));
  return drawnSongs.get(key)!;
};
const tuneOf = (level: Song3DLevel, song: number[]) => (level.kind === 'twins' ? song.slice(0, song.length / 2) : song);
const runs = (song: readonly number[]) => {
  let longest = 1, run = 1;
  for (let i = 1; i < song.length; i++) longest = Math.max(longest, (run = song[i] === song[i - 1] ? run + 1 : 1));
  return longest;
};
const same = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((n, i) => n === b[i]);
const mostOfOne = (song: readonly number[]) => Math.max(...[...new Set(song)].map(s => song.filter(n => n === s).length));

describe('3D song generator', () => {
  it('draws the same songs from the same seed, and only shells of the round', () => {
    for (const level of song3DLevels)
      for (const seed of SEEDS.slice(0, 20))
        for (const short of [false, true]) {
          const songs = songsOf(level, seed, short);
          expect(songsOf(level, seed, short), level.id).toEqual(songs);
          for (const [k, song] of songs.entries()) {
            expect(song.length, `${level.id} song ${k}`).toBe((short ? level.helperTaps : level.taps)[k]);
            expect(song.every(n => Number.isInteger(n) && n >= 0 && n < level.shells), `${level.id} ${seed}`).toBe(true);
          }
        }
  });

  it('never plays a shell twice in a row in a scored level, Helper off and on', () => {
    const bad: string[] = [];
    for (const level of SCORED)
      for (const seed of SEEDS)
        for (const short of [false, true])
          for (const song of songsOf(level, seed, short)) if (runs(song) !== 1) bad.push(`${level.id} seed ${seed}: ${song}`);
    expect(bad).toEqual([]);
  });

  it('lets Free Play repeat a shell once, never three times in a row, at no fixed places', () => {
    let repeats = 0;
    const bad: string[] = [], places = new Set<number>();
    for (const seed of SEEDS)
      for (const short of [false, true])
        for (let r = 0; r < FREE_ROUNDS; r++) {
          const song = song3DSong(FREE, seed, r, short), longest = runs(song);
          if (longest > 2) bad.push(`seed ${seed} round ${r}: ${song}`);
          if (longest === 2) repeats++;
        }
    // Where in the stream a repeat falls: at every place, so no place can be told in advance.
    for (const seed of SEEDS) {
      const stream = song3DSong(FREE, seed, 22, false);
      for (let i = 1; i < stream.length; i++) if (stream[i] === stream[i - 1]) places.add(i);
    }
    expect(bad).toEqual([]);
    expect(repeats).toBeGreaterThan(0);
    expect([...places].sort((a, b) => a - b)).toEqual(Array.from({ length: 23 }, (_, i) => i + 1));
  });

  it.each([3, 4, 5, 6])('Free Play on %i shells plays 1,500 notes without getting stuck or breaking a rule', shells => {
    const rules: Song3DRules = { mode: 'free', shells, kind: 'growing' }, bad: string[] = [];
    for (const seed of SEEDS.slice(0, shells === 4 ? 2 : 1))
      for (const short of [false, true])
        for (let r = 0; r < 1500; r += r < 30 ? 1 : 97) {
          const song = song3DSong(rules, seed, r, short);
          if (runs(song) > 2 || mostOfOne(song) > Math.ceil(song.length / shells) + 1) bad.push(`seed ${seed} round ${r}: ${song}`);
        }
    expect(bad).toEqual([]);
  });

  it.each([3, 4, 5, 6])('Free Play on %i shells draws the same notes past the kept stream as before it', shells => {
    // Song 4094 ends on note 4096, the last one kept; song 4095 is walked again with only the notes the rules look back on.
    const rules: Song3DRules = { mode: 'free', shells, kind: 'growing' };
    for (const seed of SEEDS.slice(0, 2)) {
      const kept = song3DSong(rules, seed, 4094, false), walked = song3DSong(rules, seed, 4095, false);
      expect(kept).toHaveLength(24);
      expect(walked).toHaveLength(24);
      expect(walked.slice(0, 23)).toEqual(kept.slice(1));
      expect(runs(walked)).toBeLessThanOrEqual(2);
      expect(mostOfOne(walked)).toBeLessThanOrEqual(Math.ceil(walked.length / shells) + 1);
    }
  });

  it('a level\'s longest song uses min(length, shells) different shells, Helper off and on', () => {
    const bad: string[] = [];
    for (const level of SCORED)
      for (const short of [false, true]) {
        // With Helper on, the round's longest song is Helper's, so it keeps the rule too.
        const units = short ? level.helperUnits : level.units, longest = Math.max(...units);
        for (const seed of SEEDS)
          for (const [k, song] of songsOf(level, seed, short).entries())
            if (units[k] === longest && new Set(tuneOf(level, song)).size !== Math.min(longest, level.shells)) bad.push(`${level.id} Helper ${short} seed ${seed}: ${song}`);
      }
    expect(bad).toEqual([]);
  });

  it.each([false, true])('the seed rotates which shells sit out when there are more shells than notes (Helper %s)', short => {
    const levels = SCORED.filter(l => l.shells > Math.max(...(short ? l.helperUnits : l.units)));
    expect(levels.length).toBeGreaterThan(0);
    for (const level of levels) {
      const sitOut = new Set<number>();
      for (const seed of SEEDS) {
        const songs = songsOf(level, seed, short), song = tuneOf(level, songs[songs.length - 1]);
        for (let s = 0; s < level.shells; s++) if (!song.includes(s)) sitOut.add(s);
      }
      expect(sitOut.size, level.id).toBe(level.shells);
    }
  });

  it('puts every shell at every place of every song', () => {
    const bad: string[] = [];
    for (const level of SCORED)
      for (const short of [false, true]) {
        const seen = level.units.map(() => [] as Set<number>[]);
        for (const seed of SEEDS)
          songsOf(level, seed, short).forEach((song, k) => song.forEach((n, i) => (seen[k][i] ??= new Set()).add(n)));
        seen.forEach((places, k) => places.forEach((shells, i) => shells.size !== level.shells && bad.push(`${level.id} Helper ${short} song ${k} place ${i}: ${[...shells]}`)));
      }
    for (const short of [false, true]) {
      const places: Set<number>[] = [];
      for (const seed of SEEDS) for (let r = 0; r < FREE_ROUNDS; r++) song3DSong(FREE, seed, r, short).forEach((n, i) => (places[i] ??= new Set()).add(n));
      places.forEach((shells, i) => shells.size !== FREE.shells && bad.push(`Free Play Helper ${short} place ${i}`));
    }
    expect(bad).toEqual([]);
  });

  it('draws songs that repeat a shell after a gap where the rules allow it', () => {
    // World 1-5..8: the longest song is 4 notes on 3 shells, and Helper's is its first 3. Helper's
    // must use all 3 shells, so full songs go 0,1,2,x, with x drawn evenly between the two shells
    // that may follow the third (it can't repeat it): 0,1,2,0 and 0,1,2,1.
    const levels = SCORED.filter(l => l.world === 'w1' && l.shells === 3 && Math.max(...l.units) === 4);
    expect(levels.map(l => l.id)).toEqual(['w1-5', 'w1-6', 'w1-7', 'w1-8']);
    const shapes = new Map<string, number>(), bad: string[] = [];
    for (const level of levels)
      for (const seed of SEEDS) {
        const songs = songsOf(level, seed, false), song = songs[songs.length - 1], first = new Map<number, number>();
        const shape = song.map(n => first.get(n) ?? first.set(n, first.size).get(n)!).join(',');
        shapes.set(shape, (shapes.get(shape) ?? 0) + 1);
        const helper = songsOf(level, seed, true);
        if (new Set(helper[helper.length - 1]).size !== 3) bad.push(`${level.id} seed ${seed}: Helper ${helper[helper.length - 1]}`);
      }
    expect(bad).toEqual([]);
    expect([...shapes.keys()].sort()).toEqual(['0,1,2,0', '0,1,2,1']);
    const share = shapes.get('0,1,2,0')! / (levels.length * SEEDS.length);
    expect(share).toBeGreaterThan(0.42);
    expect(share).toBeLessThan(0.58);
    // World 4's shorter songs may return to a shell: a 3-note new song like 0,1,0.
    let returns = 0;
    for (const level of SCORED.filter(l => l.kind === 'response'))
      for (const seed of SEEDS) for (const song of songsOf(level, seed, false)) if (new Set(song).size < song.length) returns++;
    expect(returns).toBeGreaterThan(0);
  });

  it('no shell appears more than ceil(taps / shells) + 1 times in one song', () => {
    const bad: string[] = [];
    for (const level of SCORED)
      for (const seed of SEEDS)
        for (const short of [false, true])
          for (const song of songsOf(level, seed, short)) if (mostOfOne(song) > Math.ceil(song.length / level.shells) + 1) bad.push(`${level.id} seed ${seed}: ${song}`);
    for (const seed of SEEDS)
      for (const short of [false, true])
        for (let r = 0; r < FREE_ROUNDS; r++) {
          const song = song3DSong(FREE, seed, r, short);
          if (mostOfOne(song) > Math.ceil(song.length / FREE.shells) + 1) bad.push(`Free Play seed ${seed} round ${r}: ${song}`);
        }
    expect(bad).toEqual([]);
  });

  it('growing songs keep the last song and add notes at the end', () => {
    const bad: string[] = [];
    for (const level of SCORED.filter(l => l.kind === 'growing'))
      for (const seed of SEEDS)
        for (const short of [false, true]) {
          const songs = songsOf(level, seed, short);
          for (let k = 1; k < songs.length; k++) if (!same(songs[k].slice(0, songs[k - 1].length), songs[k - 1])) bad.push(`${level.id} seed ${seed} song ${k}`);
        }
    expect(bad).toEqual([]);
  });

  it('World 4\'s consecutive songs never share their first two notes, and are new songs', () => {
    let differentThird = 0;
    for (const level of SCORED.filter(l => l.kind === 'response'))
      for (const seed of SEEDS)
        for (const short of [false, true]) {
          const songs = songsOf(level, seed, short);
          for (let k = 1; k < songs.length; k++) {
            expect([songs[k][0], songs[k][1]], `${level.id} seed ${seed} song ${k}`).not.toEqual([songs[k - 1][0], songs[k - 1][1]]);
            if (songs[k][2] !== songs[k - 1][2]) differentThird++;
          }
        }
    expect(differentThird).toBeGreaterThan(0);
  });

  it('World 5 plays each tune twice, and a tune\'s first note is never its last', () => {
    const bad: string[] = [];
    for (const level of SCORED.filter(l => l.kind === 'twins'))
      for (const seed of SEEDS)
        for (const short of [false, true])
          for (const song of songsOf(level, seed, short)) {
            const tune = tuneOf(level, song);
            if (!same([...tune, ...tune], song) || tune[0] === tune[tune.length - 1]) bad.push(`${level.id} seed ${seed}: ${song}`);
          }
    expect(bad).toEqual([]);
  });

  it('Helper\'s songs are the first max(2, units - 1) notes of the songs the seed draws', () => {
    const bad: string[] = [];
    for (const level of SCORED)
      for (const seed of SEEDS) {
        const full = songsOf(level, seed, false), helper = songsOf(level, seed, true);
        for (let k = 0; k < full.length; k++) {
          const tune = tuneOf(level, helper[k]);
          if (tune.length !== Math.max(2, level.units[k] - 1) || !same(tune, tuneOf(level, full[k]).slice(0, tune.length))) bad.push(`${level.id} seed ${seed} song ${k}`);
        }
      }
    for (const seed of SEEDS)
      for (let r = 0; r < FREE_ROUNDS; r++) {
        const full = song3DSong(FREE, seed, r, false), helper = song3DSong(FREE, seed, r, true);
        if (!same(helper, full.slice(0, Math.max(2, full.length - 1)))) bad.push(`Free Play seed ${seed} round ${r}`);
      }
    expect(bad).toEqual([]);
  });

  it('Sound a Word\'s three shells hold the word\'s sounds in order, Helper or not', () => {
    for (const level of song3DLevels.filter(l => l.kind === 'word'))
      for (const seed of SEEDS.slice(0, 10)) for (const short of [false, true]) expect(songsOf(level, seed, short), level.id).toEqual([[0, 1, 2]]);
  });

  it('Free Play grows from 2 notes to its 24-note window (23 with Helper), then slides one note a round', () => {
    for (const [short, window] of [[false, 24], [true, 23]] as const) {
      const lengths = Array.from({ length: FREE_ROUNDS }, (_, r) => song3DUnits(FREE, r, short));
      expect(lengths.slice(0, 4), `Helper ${short}`).toEqual(short ? [2, 2, 3, 4] : [2, 3, 4, 5]);
      expect(Math.max(...lengths)).toBe(window);
      expect(lengths.slice(22)).toEqual(Array(FREE_ROUNDS - 22).fill(window));
      const bad: string[] = [];
      for (const seed of SEEDS)
        for (let r = 1; r < FREE_ROUNDS; r++) {
          const before = song3DSong(FREE, seed, r - 1, short), now = song3DSong(FREE, seed, r, short);
          // Growing keeps the song and adds one; at the window the first note drops and one is added.
          const kept = now.length > before.length ? same(now.slice(0, before.length), before) : before.length === window ? same(now.slice(0, -1), before.slice(1)) : same(now, before);
          if (now.length !== lengths[r] || !kept) bad.push(`Helper ${short} seed ${seed} round ${r}`);
        }
      expect(bad).toEqual([]);
    }
  });

  it('keeps a tune\'s first note off its last when a retuned tune is longer than the shells', () => {
    const rules: Song3DRules = { mode: 'level', shells: 3, kind: 'twins', units: [2, 3, 4, 5] }, bad: string[] = [];
    expect(song3DDrawable(rules)).toBe(true);
    for (const seed of SEEDS)
      for (const short of [false, true])
        rules.units.forEach((_, k) => {
          const song = song3DSong(rules, seed, k, short), tune = song.slice(0, song.length / 2);
          if (tune[0] === tune[tune.length - 1] || runs(song) > 1 || mostOfOne(song) > Math.ceil(song.length / 3) + 1) bad.push(`seed ${seed} song ${k}: ${song}`);
        });
    expect(bad).toEqual([]);
  });

  it('refuses rules no song can keep, rather than break one', () => {
    // A tune growing to 6, played twice on 3 shells: every tune note after the first avoids it, so two shells share five notes and one passes the cap.
    const rules: Song3DRules = { mode: 'level', shells: 3, kind: 'twins', units: [2, 3, 4, 5, 6] };
    expect(song3DDrawable(rules)).toBe(false);
    expect(() => song3DSong(rules, 1, 0, false)).toThrow(RangeError);
    for (const level of SCORED) expect(song3DDrawable(song3DRules(level) as Song3DRules & { mode: 'level' }), level.id).toBe(true);
  });

  it('serves a retuned rules record from the same generator', () => {
    const rules: Song3DRules = { mode: 'level', shells: 4, kind: 'growing', units: [2, 3, 4, 5, 6, 7] };
    for (const seed of SEEDS) {
      const songs = rules.units.map((_, k) => song3DSong(rules, seed, k, false));
      expect(songs.map(s => s.length)).toEqual([2, 3, 4, 5, 6, 7]);
      for (const song of songs) {
        expect(runs(song)).toBe(1);
        expect(mostOfOne(song)).toBeLessThanOrEqual(Math.ceil(song.length / 4) + 1);
      }
      expect(new Set(songs[5]).size).toBe(4);
    }
  });

  it('refuses a song the round does not have', () => {
    const rules = song3DRules(song3DLevels[0]);
    expect(() => song3DSong(rules, 1, 2, false)).toThrow(RangeError);
    expect(() => song3DSong(rules, 1, -1, false)).toThrow(RangeError);
    expect(() => song3DSong(FREE, 1, 1.5, false)).toThrow(RangeError);
  });
});
