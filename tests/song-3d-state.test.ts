/**
 * The 3D Shell Song round state and `validSong3DState` (spec: "Score, stars, saves and dares",
 * "Helper"; Testing Decisions, "Validation"). The validator checks a state against the rules carried
 * in it, never against the level table: states the generator produces pass, retuned rules included,
 * and every tampered state below fails, each by name.
 */
import { describe, expect, it } from 'vitest';
import { song3DSong, type Song3DRules } from '../src/arcade/games/shell-song/song/generator';
import { song3DLevel, song3DLevels, song3DRules } from '../src/arcade/games/shell-song/song/levels3d';
import { createSong3DState, song3DExpectedScore, validSong3DRules, validSong3DState, type Song3DPhase, type Song3DState } from '../src/arcade/games/shell-song/song/state';

const SEEDS = [0, 1, 0xffffffff, ...Array.from({ length: 21 }, (_, i) => Math.imul(i + 3, 2654435761) >>> 0)];
const FREE = song3DRules('endless');

/**
 * A state the round reaches, built here from the generator alone: `song` songs finished before the
 * current one, `cursor` taps into it. The score is worked out independently: 10 for every tap of every
 * finished song, and 100 for Sound a Word's picture.
 */
function reach(rules: Song3DRules, seed: number, at: { song?: number; cursor?: number; phase?: Song3DPhase; helper?: boolean; shortFrom?: number | null; slips?: number; replays?: number; helped?: boolean } = {}): Song3DState {
  const song = at.song ?? 0, helper = at.helper ?? false, shortFrom = at.shortFrom !== undefined ? at.shortFrom : helper && rules.mode !== 'word' ? 0 : null, short = (k: number) => shortFrom !== null && k >= shortFrom;
  const pattern = song3DSong(rules, seed, song, short(song)), phase = at.phase ?? 'watch', cursor = at.cursor ?? (phase === 'cleared' || phase === 'picture' ? pattern.length : 0), slips = at.slips ?? 0;
  let taps = 0;
  for (let k = 0; k < song; k++) taps += song3DSong(rules, seed, k, short(k)).length;
  if (cursor === pattern.length) taps += pattern.length;
  const maxHearts = helper ? 5 : 3, hearts = phase === 'over' ? 0 : maxHearts - slips;
  return {
    version: 3, rules, seed, helper, shortFrom, song, pattern, cursor, phase, slips, replays: at.replays ?? 0,
    score: Math.min(99_999_999, taps * 10 + (rules.mode === 'word' && phase === 'cleared' ? 100 : 0)), helped: at.helped ?? false,
    lives: rules.mode === 'free' ? { hearts, maxHearts, invulnerable: 0, hit: slips } : null,
  };
}
const tamper = (s: Song3DState, change: Record<string, unknown>) => ({ ...s, ...change }) as unknown;

describe('validSong3DState accepts what the round reaches', () => {
  it('every level\'s and Free Play\'s opening state, Helper off and on', () => {
    for (const level of [...song3DLevels, 'endless' as const])
      for (const seed of SEEDS)
        for (const helper of [false, true]) {
          const s = createSong3DState(song3DRules(level), seed, helper), id = level === 'endless' ? 'endless' : level.id;
          expect(validSong3DState(s), `${id} seed ${seed} Helper ${helper}`).toBe(true);
          expect(s.lives === null, id).toBe(level !== 'endless');
          expect(s.shortFrom).toBe(helper && (level === 'endless' || level.kind !== 'word') ? 0 : null);
        }
  });

  it('every song of every level, on its turn and finished, Helper off, on, and switched mid-round', () => {
    const bad: string[] = [];
    for (const level of song3DLevels.filter(l => l.kind !== 'word')) {
      const rules = song3DRules(level), last = level.units.length - 1;
      for (const seed of SEEDS.slice(0, 8))
        for (let song = 0; song <= last; song++)
          for (const [helper, shortFrom] of [[false, null], [true, 0], [true, song + 1], [false, song], [false, 1]] as const) {
            if (shortFrom !== null && shortFrom > song + 1) continue;
            const length = song3DSong(rules, seed, song, shortFrom !== null && song >= shortFrom).length;
            const states = [reach(rules, seed, { song, helper, shortFrom }), reach(rules, seed, { song, helper, shortFrom, phase: 'repeat', cursor: length - 1, slips: 2, replays: 3, helped: true })];
            if (song === last) states.push(reach(rules, seed, { song, helper, shortFrom, phase: 'cleared', slips: 1 }));
            for (const s of states) if (!validSong3DState(s as unknown)) bad.push(`${level.id} seed ${seed} song ${song} ${s.phase} Helper ${helper} from ${shortFrom}`);
          }
    }
    expect(bad).toEqual([]);
  });

  it('Sound a Word on its turn, at the picture and cleared, with its 100 points', () => {
    for (const level of song3DLevels.filter(l => l.kind === 'word')) {
      const rules = song3DRules(level);
      for (const s of [reach(rules, 5), reach(rules, 5, { phase: 'repeat', cursor: 2, helper: true }), reach(rules, 5, { phase: 'picture', helped: true }), reach(rules, 5, { phase: 'cleared' })]) expect(validSong3DState(s), `${level.id} ${s.phase}`).toBe(true);
      expect(reach(rules, 5, { phase: 'cleared' }).score).toBe(130);
    }
  });

  it('Free Play past its window, with hearts spent, at Finish and out of hearts', () => {
    const bad: string[] = [];
    for (const seed of SEEDS.slice(0, 8))
      for (const song of [0, 1, 5, 21, 22, 23, 40])
        for (const [helper, shortFrom] of [[false, null], [true, 0], [true, 3], [false, 3]] as const) {
          if (shortFrom !== null && shortFrom > song + 1) continue;
          for (const s of [
            reach(FREE, seed, { song, helper, shortFrom }),
            reach(FREE, seed, { song, helper, shortFrom, phase: 'repeat', cursor: 1, slips: 2, replays: 1 }),
            reach(FREE, seed, { song, helper, shortFrom, phase: 'stopped', cursor: 1, slips: 1 }),
            reach(FREE, seed, { song, helper, shortFrom, phase: 'over', slips: helper ? 5 : 3 }),
          ]) if (!validSong3DState(s as unknown)) bad.push(`seed ${seed} song ${song} ${s.phase} Helper ${helper} from ${shortFrom}`);
        }
    expect(bad).toEqual([]);
  });

  it('Free Play ended by switching Helper off with 3 or more hearts spent, and back on in the same Pause', () => {
    const off = { ...reach(FREE, 9, { song: 4, phase: 'over', slips: 4, helper: false, shortFrom: 0 }) };
    expect(validSong3DState(off)).toBe(true);
    expect(validSong3DState({ ...off, helper: true, lives: { hearts: 0, maxHearts: 5, invulnerable: 0, hit: 4 } })).toBe(true);
  });

  it('a retuned rules record, which today\'s table does not hold', () => {
    const retuned: Song3DRules[] = [
      { mode: 'level', shells: 4, kind: 'growing', units: [2, 3, 4, 5, 6, 7] },
      { mode: 'level', shells: 3, kind: 'growing', units: [3, 4] },
      { mode: 'level', shells: 6, kind: 'response', units: [2, 2, 3, 3, 4] },
      { mode: 'level', shells: 5, kind: 'twins', units: [3, 4, 5] },
      { mode: 'level', shells: 3, kind: 'twins', units: [2, 3, 4, 5] },
      { mode: 'free', shells: 6, kind: 'growing' },
      { mode: 'word', shells: 3, kind: 'word', units: [3], word: 'zap' },
    ];
    for (const rules of retuned) {
      expect(validSong3DRules(rules), JSON.stringify(rules)).toBe(true);
      for (const seed of SEEDS.slice(0, 6)) {
        expect(validSong3DState(createSong3DState(rules, seed, seed % 2 === 0)), JSON.stringify(rules)).toBe(true);
        if (rules.mode === 'level') expect(validSong3DState(reach(rules, seed, { song: rules.units.length - 1, phase: 'cleared' })), JSON.stringify(rules)).toBe(true);
      }
    }
  });

  it('scores 10 a tap of each finished song, once: the spec\'s Free Play figures', () => {
    // The 10-note song finished: 2 + … + 10 = 54 taps. The 24-note song: 299. With Helper, the 23-note song: 2 + 2 + 3 + … + 23 = 277.
    expect(song3DExpectedScore(reach(FREE, 3, { song: 8, phase: 'repeat', cursor: 9, slips: 0 }))).toBe(540 - 100);
    expect(song3DExpectedScore({ ...reach(FREE, 3, { song: 8 }), cursor: 10, pattern: song3DSong(FREE, 3, 8, false) })).toBe(540);
    expect(song3DExpectedScore({ ...reach(FREE, 3, { song: 22 }), cursor: 24 })).toBe(2990);
    expect(song3DExpectedScore({ ...reach(FREE, 3, { song: 22, helper: true }), cursor: 23 })).toBe(2770);
    expect(song3DExpectedScore({ rules: FREE, song: 1e8 - 1, shortFrom: 0, pattern: [0, 1], cursor: 0, phase: 'watch' })).toBe(99_999_999);
    expect(reach(song3DRules(song3DLevel('w5-8')), 3, { song: 3, phase: 'cleared' }).score).toBe(280);
  });
});

describe('validSong3DState rejects', () => {
  const w1 = song3DRules(song3DLevel('w1-6')), w4 = song3DRules(song3DLevel('w4-5')), learn = song3DRules(song3DLevel('learn-2'));
  const mid = reach(w1, 77, { song: 1, phase: 'repeat', cursor: 2, slips: 1, replays: 2 });
  const free = reach(FREE, 77, { song: 6, phase: 'repeat', cursor: 3, slips: 1 });
  const word = reach(learn, 77, { phase: 'picture' });
  const other = mid.pattern.map(n => (n + 1) % 3);
  const sparse: number[] = [2, 3, 4];
  delete sparse[1];

  const cases: [string, unknown][] = [
    ['not an object', 'w1-6'],
    ['null', null],
    ['an array', [mid]],
    ['a missing field', (({ helped: _, ...rest }) => rest)(mid)],
    ['an extra field', { ...mid, guide: true }],
    ['another version', tamper(mid, { version: 2 })],
    // The rules.
    ['two shells', tamper(mid, { rules: { ...w1, shells: 2 } })],
    ['seven shells', tamper(mid, { rules: { ...w1, shells: 7 } })],
    ['a fractional shell count', tamper(mid, { rules: { ...w1, shells: 3.5 } })],
    ['an unknown kind of song', tamper(mid, { rules: { ...w1, kind: 'finale' } })],
    ['a growing song that skips a length', tamper(mid, { rules: { ...w1, units: [2, 4, 5] } })],
    ['a growing song that shrinks', tamper(mid, { rules: { ...w1, units: [4, 3, 2] } })],
    ['a song of one note', tamper(mid, { rules: { ...w1, units: [1, 2, 3] } })],
    ['a song past the 24-note window', tamper(reach({ mode: 'level', shells: 3, kind: 'response', units: [24] }, 1), { rules: { mode: 'level', shells: 3, kind: 'response', units: [25] } })],
    ['no songs', tamper(mid, { rules: { ...w1, units: [] } })],
    ['units that are not numbers', tamper(mid, { rules: { ...w1, units: ['2', '3', '4'] } })],
    ['a new song two notes longer than the last', tamper(reach(w4, 1), { rules: { ...w4, units: [3, 5, 5, 5] } })],
    ['a new song shorter than the last', tamper(reach(w4, 1), { rules: { ...w4, units: [3, 4, 5, 4] } })],
    ['rules no song can keep (a tune growing to 6, played twice on 3 shells)', tamper(reach({ mode: 'level', shells: 3, kind: 'twins', units: [2, 3] }, 1), { rules: { mode: 'level', shells: 3, kind: 'twins', units: [2, 3, 4, 5, 6] } })],
    ['a sparse units array', tamper(mid, { rules: { ...w1, units: sparse } })],
    ['a World 5 tune that does not grow by one', tamper(reach(song3DRules(song3DLevel('w5-1')), 1), { rules: { mode: 'level', shells: 6, kind: 'twins', units: [2, 2, 3] } })],
    ['Free Play with a song table', tamper(free, { rules: { ...FREE, units: [2, 3] } })],
    ['Free Play that is not a growing song', tamper(free, { rules: { ...FREE, kind: 'response' } })],
    ['an unknown mode', tamper(mid, { rules: { ...w1, mode: 'endless' } })],
    ['Sound a Word with four shells', tamper(word, { rules: { ...learn, shells: 4 } })],
    ['Sound a Word with two sounds', tamper(word, { rules: { ...learn, units: [2] } })],
    ['Sound a Word with no word', tamper(word, { rules: { ...learn, word: '' } })],
    ['Sound a Word with a word that is not three letters', tamper(word, { rules: { ...learn, word: 'Bo1' } })],
    // The seed and the songs.
    ['a negative seed', tamper(mid, { seed: -1 })],
    ['a fractional seed', tamper(mid, { seed: 1.5 })],
    ['a seed past 32 bits', tamper(mid, { seed: 2 ** 32 })],
    ['a song past the last', tamper(mid, { song: 3 })],
    ['a negative song', tamper(mid, { song: -1 })],
    ['a note changed', tamper(mid, { pattern: [mid.pattern[0], ...mid.pattern.slice(1).map((n, i) => (i === 0 ? (n + 1) % 3 : n))] })],
    ['another seed\'s song', tamper(mid, { pattern: song3DSong(w1, 78, 1, false).join() === mid.pattern.join() ? other : song3DSong(w1, 78, 1, false) })],
    ['a song a note short without Helper', tamper(mid, { pattern: mid.pattern.slice(0, -1) })],
    ['a full-length song under Helper\'s lengths', tamper(reach(w1, 77, { song: 1, helper: true }), { pattern: song3DSong(w1, 77, 1, false), cursor: 0 })],
    ['a shell outside the round', tamper(mid, { pattern: [...mid.pattern.slice(0, -1), 3] })],
    ['a pattern that is not an array', tamper(mid, { pattern: '012' })],
    // Helper's record.
    ['Helper on with no Helper lengths', tamper(mid, { helper: true, shortFrom: null })],
    ['Helper lengths set two songs ahead', tamper(mid, { shortFrom: 3 })],
    ['a negative Helper start', tamper(mid, { shortFrom: -1 })],
    ['Helper that is not true or false', tamper(mid, { helper: 1 })],
    ['Sound a Word with Helper\'s lengths', tamper(reach(learn, 77, { helper: true }), { shortFrom: 0 })],
    ['helped that is not true or false', tamper(mid, { helped: 'yes' })],
    // The turn and the phase.
    ['a cursor past the song', tamper(mid, { cursor: 4 })],
    ['a song playing with taps already made', tamper(mid, { phase: 'watch' })],
    ['a turn already finished', tamper(mid, { cursor: 3, score: mid.score + 30 })],
    ['a level cleared before its last song', tamper(mid, { phase: 'cleared', cursor: 3, score: mid.score + 30 })],
    ['a level cleared mid-song', tamper(reach(w1, 77, { song: 2, phase: 'cleared' }), { cursor: 2, score: 50 })],
    ['a level out of hearts', tamper(mid, { phase: 'over' })],
    ['a level stopped at Finish', tamper(mid, { phase: 'stopped' })],
    ['a picture screen in a level', tamper(mid, { phase: 'picture', cursor: 3, score: mid.score + 30 })],
    ['Free Play cleared', tamper(free, { phase: 'cleared', cursor: free.pattern.length })],
    ['Sound a Word out of hearts', tamper(word, { phase: 'over' })],
    ['an unknown phase', tamper(mid, { phase: 'rest' })],
    // The counts and the score.
    ['a score with 10 more points', tamper(mid, { score: mid.score + 10 })],
    ['a score that counts the unfinished song', tamper(mid, { score: mid.score + 20 })],
    ['a score that counts a slip\'s restart twice', tamper(reach(w1, 77, { song: 2 }), { score: 2 * reach(w1, 77, { song: 2 }).score })],
    ['a Free Play score off by one tap', tamper(free, { score: free.score - 10 })],
    ['Sound a Word cleared without its 100', tamper(reach(learn, 77, { phase: 'cleared' }), { score: 30 })],
    ['Sound a Word with a slip', tamper(word, { slips: 1 })],
    ['negative slips', tamper(mid, { slips: -1 })],
    ['replays past the cap', tamper(mid, { replays: 100_000_000 })],
    ['fractional replays', tamper(mid, { replays: 0.5 })],
    // Hearts.
    ['hearts in a world', tamper(mid, { lives: free.lives })],
    ['hearts in Sound a Word', tamper(word, { lives: free.lives })],
    ['Free Play with no hearts record', tamper(free, { lives: null })],
    ['Free Play with 5 hearts and no Helper', tamper(free, { lives: { hearts: 4, maxHearts: 5, invulnerable: 0, hit: 1 } })],
    ['Free Play with 3 hearts and Helper on', tamper(reach(FREE, 77, { song: 6, helper: true }), { lives: { hearts: 3, maxHearts: 3, invulnerable: 0, hit: 0 } })],
    ['Free Play with a heart back after a slip', tamper(free, { lives: { hearts: 3, maxHearts: 3, invulnerable: 0, hit: 1 } })],
    ['Free Play out of hearts but still playing', tamper(free, { slips: 3, lives: { hearts: 0, maxHearts: 3, invulnerable: 0, hit: 3 } })],
    ['Free Play over with hearts left', tamper(free, { phase: 'over' })],
    ['Free Play over with fewer than 3 slips', tamper(reach(FREE, 77, { song: 6, phase: 'over', slips: 3 }), { slips: 2, lives: { hearts: 0, maxHearts: 3, invulnerable: 0, hit: 2 } })],
    ['Free Play stopped on a finished song', tamper(free, { phase: 'stopped', cursor: free.pattern.length, score: free.score + 10 * (free.pattern.length - 0) })],
    ['Free Play over on a finished song', tamper(reach(FREE, 77, { song: 6, phase: 'over', slips: 3 }), { cursor: free.pattern.length, score: reach(FREE, 77, { song: 7 }).score })],
    ['Free Play hits that do not match the slips', tamper(free, { lives: { ...free.lives!, hit: 2 } })],
    ['Free Play with 4 slips and Helper never on', tamper(reach(FREE, 77, { song: 6, phase: 'over', slips: 3 }), { slips: 4, lives: { hearts: 0, maxHearts: 3, invulnerable: 0, hit: 4 } })],
    ['Free Play with 6 slips after Helper', tamper(reach(FREE, 77, { song: 6, phase: 'over', slips: 5, helper: true }), { slips: 6, lives: { hearts: 0, maxHearts: 5, invulnerable: 0, hit: 6 } })],
    ['a world song with a third slip', tamper(reach(w1, 77, { song: 0, phase: 'repeat', cursor: 1 }), { slips: 3 })],
    ['a world level with more slips than its songs allow', tamper(mid, { slips: 5 })],
    ['a malformed hearts record', tamper(free, { lives: { hearts: 2, maxHearts: 3 } })],
  ];

  it.each(cases)('%s', (_, state) => {
    expect(validSong3DState(state)).toBe(false);
  });

  it('the fixtures above start from states that pass', () => {
    const edges = [
      reach(w1, 77, { song: 0, phase: 'repeat', cursor: 1, slips: 2 }), reach(w1, 77, { song: 1, phase: 'repeat', cursor: 0, slips: 4 }),
      reach(FREE, 77, { song: 6, phase: 'over', slips: 3 }), reach(FREE, 77, { song: 6, phase: 'over', slips: 5, helper: true }),
      reach(FREE, 77, { song: 6, phase: 'stopped', cursor: free.pattern.length - 1, slips: 2 }), reach(learn, 77, { helper: true }),
    ];
    for (const s of [mid, free, word, reach(w4, 1), reach(learn, 77, { phase: 'cleared' }), reach(w1, 77, { song: 2 }), reach(w1, 77, { song: 1, helper: true }), ...edges]) expect(validSong3DState(s), JSON.stringify(s)).toBe(true);
  });
});
