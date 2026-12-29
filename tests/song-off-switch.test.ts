/**
 * SS1.08 (issue #607): Shell Song's off switch. With `SONG_3D` empty, every world, Sound a Word and Free Play play
 * today's 2D Shell Song: the same engine, board, header, music loop and words as before. Later tickets add their own
 * `describe` blocks here as worlds switch on; the retirement ticket deletes the file.
 *
 * The entry wrapper, `withSong3D`, returns the very entry it was given while the switch is empty. With a world on,
 * each field it swaps decides by level (for now `quietDuringPlay`, and `heroWithIslander` by world), never by game.
 *
 * SS1.15 (issue #614): `heroWithIslander` is true only for a world that plays 3D (ruling H8). With the switch empty the
 * entry has none, so the level card, map, Pause and result keep today's pictures; only the "Dress Mina" closet changes,
 * because the closet is not decided by level (tests/song-mina-pictures.test.tsx).
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { SONG_3D } from '../src/arcade/games/shell-song/play/choose';
import { withSong3D } from '../src/arcade/games/shell-song/play/entry';
import { createSong, songLevel, songLevels } from '../src/arcade/games/shell-song/engine';
import { SongBoard } from '../src/arcade/games/shell-song/View';
import { arcadePlays, type ArcadeBoardProps, type ArcadePlay } from '../src/arcade/plays';
import type { ArcadeLevel, LevelId, WorldId } from '../src/arcade/types';

vi.mock('../src/arcade/games/shell-song/play/choose', () => ({ SONG_3D: new Set() }));
vi.mock('../src/arcade/games/canoe-cargo/play/Backdrop', () => ({ CargoScene: () => null }));
vi.mock('react-native', () => ({ View: 'View' }));
vi.mock('../src/arcade/games/reef-builder/View', () => ({ ReefBoard: () => null }));
vi.mock('../src/arcade/games/shell-song/View', () => ({ SongBoard: function SongBoard() { return null; } }));
vi.mock('../src/arcade/games/scrolling/Art', () => ({ Scenery: () => null }));
vi.mock('../src/arcade/games/scrolling/Teaching', () => ({ Rehearsal: () => null }));
vi.mock('../src/arcade/games/scrolling/Board', () => ({ ScrollBoard: () => null }));
vi.mock('../src/arcade/games/rail-parade/play/Board', () => ({ ParadeBoard: () => null }));
vi.mock('../src/arcade/games/rail-parade/play/PauseMeter', () => ({ RailPauseMeter: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/Board', () => ({ CrossingBoard: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseMeter', () => ({ CrossingPauseMeter: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseExtra', () => ({ CrossingPauseExtra: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/ShowMe', () => ({ CrossingLesson: () => null }));
vi.mock('../src/arcade/games/grid/Art', () => ({ GridBackdrop: () => null }));
vi.mock('../src/arcade/action/Art', () => ({ Scene: () => null }));

const walk = (dir: string): string[] => readdirSync(dir).flatMap(f => { const p = join(dir, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const name = (level: ArcadeLevel | 'endless') => (level === 'endless' ? level : level.id);
type El = { type: unknown; props: Record<string, unknown> };
/** One level of every world, Sound a Word's eight and Free Play. */
const PLACES: (ArcadeLevel | 'endless')[] = [
  ...(['w1-1', 'w1-8', 'w2-4', 'w3-5', 'w4-1', 'w5-3', 'w6-8'] as LevelId[]).map(id => songLevel(id)),
  ...songLevels.filter(l => l.world === 'learn'),
  'endless',
];
const board = (level: ArcadeLevel | 'endless', seed: number, helper: boolean) => ({
  level, seed, helper, width: 390, height: 600, active: true, outfit: 'island', debug: false,
  onResult: () => {}, onEnd: () => {}, onTone: () => {}, onSay: () => true,
}) as unknown as ArcadeBoardProps;
/** Today's entry, field by field, as program/4.0 had it before the wrapper. */
const FIELDS = ['Board', 'clearedTitle', 'goal', 'learningSkill', 'level', 'levels', 'speech'];

describe('SS1.17 lesson and speech with the switch empty', () => {
  it('offers neither a 3D lesson nor a separate start line and keeps both 2D intros', () => {
    const play = arcadePlays['shell-song'];
    expect(play.Teach).toBeUndefined();
    expect(play.ownLesson).toBeUndefined();
    expect(play.teachingDetail).toBeUndefined();
    expect(play.startSpeech).toBeUndefined();
    for (const level of PLACES) {
      const learning = level !== 'endless' && level.world === 'learn';
      expect(play.speech(learning, false, level), name(level)).toBe(learning ? 'arcade-song-word' : 'arcade-song-intro');
    }
  });
});

describe('the Shell Song off switch, empty', () => {
  it('switches nothing on, and only the entry and map wrappers, difficulty tables and sound registration read it', () => {
    expect(SONG_3D).toBeInstanceOf(Set);
    expect(SONG_3D.size).toBe(0);
    for (const id of [...new Set(songLevels.map(l => l.world)), 'endless' as const]) expect(SONG_3D.has(id), id).toBe(false);
    const song = join('src', 'arcade', 'games', 'shell-song');
    const readers = walk('src').filter(f => /\.(tsx?|mjs)$/.test(f) && (/shell-song\/play\/choose/.test(readFileSync(f, 'utf8')) || (f.startsWith(song) && /\.\/(play\/)?choose['"]/.test(readFileSync(f, 'utf8')))));
    expect(readers.sort()).toEqual([
      'src/arcade/boundaries.ts', 'src/arcade/gameSounds.ts', 'src/arcade/games/shell-song/play/entry.tsx',
      'src/arcade/games/shell-song/play/tones.ts', 'src/arcade/games/shell-song/play/whole.ts', 'src/arcade/restBeats.ts',
    ].map(f => join(...f.split('/'))).sort());
    // The shared screen never reads the switch or any Shell Song module.
    expect(readFileSync('src/arcade/ArcadeScreen.tsx', 'utf8')).not.toMatch(/games\/shell-song|SONG_3D|withSong3D/);
  });

  it('withSong3D returns the very entry it is given', () => {
    const entry = { levels: songLevels, level: songLevel, speech: () => 'x', clearedTitle: 'y', learningSkill: () => null, Board: () => null as never } as unknown as ArcadePlay;
    expect(withSong3D(entry)).toBe(entry);
    expect(withSong3D(entry, { on: new Set() })).toBe(entry);
  });

  it('the arcade keeps today\'s entry, field for field, with no header mode, lesson or quiet music of its own', () => {
    const play = arcadePlays['shell-song'];
    expect(Object.keys(play).sort()).toEqual(FIELDS);
    expect(play.levels).toBe(songLevels);
    expect(play.level).toBe(songLevel);
    // No header mode: today's header on every level. No quietDuringPlay: the music loop plays under every round.
    expect(play.headerMode).toBeUndefined();
    expect(play.quietDuringPlay).toBeUndefined();
    for (const level of PLACES) expect(!!play.quietDuringPlay?.(level), name(level)).toBe(false);
    const plays = readFileSync('src/arcade/plays.tsx', 'utf8'), at = plays.indexOf('"shell-song": withSong3D({');
    expect(at).toBeGreaterThan(0);
    expect(plays.slice(at, plays.indexOf('"canoe-cargo"', at))).toMatch(/<SongBoard [^\n]*initial=\{createSong\(/);
  });

  it('every world, Sound a Word and Free Play route to today\'s 2D board and engine', () => {
    const play = arcadePlays['shell-song'];
    let n = 0;
    for (const level of PLACES) for (const helper of [false, true]) {
      const seed = 300 + n++, p = board(level, seed, helper), el = play.Board(p) as unknown as El;
      expect(el.type, name(level)).toBe(SongBoard);
      expect(el.props.initial, `${name(level)} ${helper}`).toEqual(createSong(level === 'endless' ? level : songLevel(level.id), seed, helper));
      for (const k of ['width', 'height', 'active', 'helper', 'outfit', 'onResult', 'onEnd', 'onTone', 'onSay', 'debug'] as const) expect(el.props[k], `${name(level)} ${k}`).toBe(p[k]);
    }
  });

  it('says and shows today\'s words everywhere', () => {
    const play = arcadePlays['shell-song'];
    for (const level of [...PLACES, undefined]) for (const together of [false, true]) {
      expect(play.speech(false, together, level)).toBe('arcade-song-intro');
      expect(play.speech(true, together, level)).toBe('arcade-song-word');
    }
    for (const level of PLACES) {
      expect(play.goal!(level, false), name(level)).toBe(level !== 'endless' && level.world === 'learn' ? 'Hear the sounds. Find their picture.' : 'Watch the shells. Echo their song.');
    }
    expect(play.clearedTitle).toBe('A song worth sharing');
    expect(play.learningSkill(songLevel('learn-1'))).toEqual({ skill: expect.stringMatching(/^read\./), config: { enabled: true, subject: 'reading', limit: 10, operation: 'mixed' } });
  });
});

describe('withSong3D with a mixed switch decides by level', () => {
  const Board = () => null as never;
  const entry = { levels: songLevels, level: songLevel, speech: () => 'x', clearedTitle: 'y', learningSkill: () => null, Board } as unknown as ArcadePlay;

  it('swaps exactly the named fields and preserves the rest (stand-in and real plays.tsx entry)', () => {
    const SWAPPED = ['Board', 'PauseExtra', 'goal', 'headerMode', 'helperDetail', 'helperDetailInFreePlay',
      'heroWithIslander', 'level', 'levels', 'onMap', 'ownWeather', 'quietDuringPlay',
      'Teach', 'ownLesson', 'speech', 'startSpeech', 'teachingDetail'] as const;
    for (const base of [entry, arcadePlays['shell-song']]) {
      const mixed = withSong3D(base, { on: new Set(['w1', 'endless']) });
      const m = mixed as unknown as Record<string, unknown>, e = base as unknown as Record<string, unknown>;
      // Only the named fields are added …
      expect(Object.keys(mixed).sort()).toEqual([...new Set([...Object.keys(base), ...SWAPPED])].sort());
      // … every other key is the entry's own value …
      for (const k of Object.keys(base)) if (!(SWAPPED as readonly string[]).includes(k)) expect(m[k], k).toBe(e[k]);
      // … and what changed is exactly the named set.
      expect(Object.keys(mixed).filter(k => m[k] !== e[k]).sort()).toEqual([...SWAPPED].sort());
    }
  });

  it.each([
    [['w1', 'endless'], ['w1'], true],
    [['w2', 'learn'], ['w2', 'learn'], false],
    [['endless'], [], true],
    [['w6'], ['w6'], false],
  ] as const)('with %j on, a round is quiet only in %j and Free Play (%s)', (on, quiet, free) => {
    const mixed = withSong3D(entry, { on: new Set(on) });
    for (const level of songLevels) expect(mixed.quietDuringPlay!(level), level.id).toBe((quiet as readonly string[]).includes(level.world));
    expect(mixed.quietDuringPlay!('endless')).toBe(free);
  });
});

describe('Shell Song audio follows the same switch as the board', () => {
  const stages: [string, readonly (WorldId | 'endless')[]][] = [
    ['empty', []],
    ['checkpoint', ['w1', 'endless']],
    ['all worlds', ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless']],
  ];
  it.each(stages)('agrees on every level and Free Play with the %s switch', async (_stage, worlds) => {
    const on = new Set(worlds);
    const entry = withSong3D(arcadePlays['shell-song'], { on });
    vi.resetModules();
    vi.doMock('../src/arcade/games/shell-song/play/choose', () => ({ SONG_3D: on }));
    try {
      const { songGameSounds } = await import('../src/arcade/games/shell-song/play/tones');
      expect(songLevels).toHaveLength(56);
      for (const level of [...songLevels, 'endless' as const]) {
        expect(songGameSounds.forLevel!(level), name(level)).toBe(entry.ownLesson?.(level) ?? false);
      }
    } finally {
      vi.doMock('../src/arcade/games/shell-song/play/choose', () => ({ SONG_3D: new Set() }));
      vi.resetModules();
    }
  });
});

describe('SS1.15: heroWithIslander decides by world', () => {
  const Board = () => null as never;
  const entry = { levels: songLevels, level: songLevel, speech: () => 'x', clearedTitle: 'y', learningSkill: () => null, Board } as unknown as ArcadePlay;
  const WORLDS = [...new Set(songLevels.map(l => l.world)), 'endless' as const];

  it('is absent with the switch empty, so every world keeps today\'s pictures', () => {
    expect(WORLDS).toEqual(['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless']);
    expect(withSong3D(entry).heroWithIslander).toBeUndefined();
    expect(withSong3D(entry, { on: new Set() }).heroWithIslander).toBeUndefined();
    const play = arcadePlays['shell-song'];
    expect(play.heroWithIslander).toBeUndefined();
    expect(play.islanderAlone).toBeUndefined();
    for (const w of WORLDS) expect(!!play.heroWithIslander?.(w), w).toBe(false);
  });

  it.each([
    [['w1', 'endless']],
    [['w2', 'learn']],
    [['endless']],
    [['w6']],
    [['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless']],
  ] as const)('with %j on, is true for exactly those worlds', on => {
    const mixed = withSong3D(entry, { on: new Set(on) });
    for (const w of WORLDS) expect(mixed.heroWithIslander!(w), w).toBe((on as readonly string[]).includes(w));
    // It agrees with quietDuringPlay: a world shows the Islander with Mina exactly when its rounds play 3D.
    for (const level of songLevels) expect(mixed.heroWithIslander!(level.world), level.id).toBe(mixed.quietDuringPlay!(level));
    expect(mixed.heroWithIslander!('endless')).toBe(mixed.quietDuringPlay!('endless'));
    expect(mixed.islanderAlone).toBeUndefined();
  });

  it('reads the switch it was given, never a copy, and only the wrapper sets it', () => {
    const on = new Set<'w1' | 'endless'>(['w1']);
    const mixed = withSong3D(entry, { on });
    expect(mixed.heroWithIslander!('endless')).toBe(false);
    on.add('endless');
    expect(mixed.heroWithIslander!('endless')).toBe(true);
    // plays.tsx gives Shell Song no heroWithIslander of its own: only the wrapper does.
    const plays = readFileSync('src/arcade/plays.tsx', 'utf8'), at = plays.indexOf('"shell-song": withSong3D({');
    expect(plays.slice(at, plays.indexOf('"canoe-cargo"', at))).not.toMatch(/heroWithIslander|islanderAlone/);
  });
});

describe('SS1.20 Sound a Word stays off at the checkpoint', () => {
  const old = arcadePlays['shell-song'];
  const learn = songLevel('learn-3');

  it('keeps the exact entry with an empty switch and keeps the 2D word goals at the checkpoint', () => {
    expect(withSong3D(old, { on: new Set() })).toBe(old);
    const checkpoint = withSong3D(old, { on: new Set(['w1', 'endless']) });
    expect(checkpoint.level(learn.id)).toBe(learn);
    expect(checkpoint.ownLesson?.(learn)).toBe(false);
    expect(checkpoint.speech(true, false, learn)).toBe('arcade-song-word');
  });

  it('uses the reading goals and Helper line only for a switched-on learning level', () => {
    const enabled = withSong3D(old, { on: new Set(['learn']) });
    expect(enabled.level(learn.id).goals).toEqual(['Hear the three sounds', 'Tap them in order', "Pick the word's picture"]);
    expect(enabled.ownLesson?.(learn)).toBe(true);
    expect(enabled.speech(true, false, learn)).toBe('arcade-song-word-3d');
    expect(enabled.startSpeech?.(true, false, learn)).toBe('arcade-song-word-start-3d');
    expect(enabled.helperDetail).toBeTypeOf('function');
    if (typeof enabled.helperDetail === 'function') expect(enabled.helperDetail(true, learn)).toBe('The next shell glows. Same stars.');
    expect(enabled.learningSkill(learn)).toEqual(old.learningSkill(learn));
  });
});

describe('the wrapper and the switch run nothing when they load', () => {
  it.each([
    ['src/arcade/games/shell-song/play/entry.tsx', /^(import |export type |export function withSong3D\()/],
    ['src/arcade/games/shell-song/play/choose.ts', /^(import type |export const SONG_3D: ReadonlySet<WorldId \| 'endless'> = new Set\(\['w1', 'endless'\]\);$)/],
  ])('%s holds only imports, types and declarations at its top level', (file, allowed) => {
    const src = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const top = src.split('\n').filter(l => l.length && !/^\s/.test(l) && !l.startsWith('}'));
    expect(top.length).toBeGreaterThan(0);
    for (const line of top) expect(line).toMatch(allowed);
  });
});

describe('SS1.09: with SONG_3D empty, the 2D game reaches the save path unchanged', () => {
  // `tests/song-saves.test.ts` plays rounds through the screen's save path; this pins what today's 2D game sends it.
  it('every level and Free Play starts today\'s 2D round, and a whole round reports today\'s stars and score', async () => {
    const { play2D } = await import('./helpers/song-save-board');
    const play = arcadePlays['shell-song'];
    expect(withSong3D(play)).toBe(play);
    for (const level of [...songLevels, 'endless' as const]) {
      const el = play.Board(board(level, 41, false)) as unknown as El, initial = el.props.initial as ReturnType<typeof createSong>;
      expect(el.type, name(level)).toBe(SongBoard);
      expect(initial, name(level)).toEqual(createSong(level === 'endless' ? level : songLevel(level.id), 41, false));
      if (level === 'endless') {
        // Free Play: 10 a tap of every finished song (2 + 3 + 4), no stars, and stopped at Finish.
        expect(play2D(initial, { songs: 3 }).result).toEqual(expect.objectContaining({ cleared: false, outcome: 'stopped', stars: 0, score: 90 }));
        continue;
      }
      const taps = level.taps.reduce((a, b) => a + b, 0), word = level.world === 'learn';
      expect(play2D(initial, {}).result, level.id).toEqual(expect.objectContaining({ cleared: true, stars: 3, score: 10 * taps + (word ? 100 : 0), facts: { replays: 0 } }));
      // A slip on the first song, or a wrong tap in Sound a Word: 2 stars, as today.
      expect(play2D(initial, word ? { lit: [0] } : { slips: { 0: 1 } }).result.stars, level.id).toBe(2);
    }
  });
});

describe('SS1.14: Shell Song 3D sounds stay gated off while SONG_3D is empty', () => {
  it('omits shell-song from gameSounds with SONG_3D empty, loads nothing on import, and leaves shell-0..5 untouched', async () => {
    const { gameSounds } = await import('../src/arcade/gameSounds');
    expect(SONG_3D.size).toBe(0);
    expect(gameSounds['shell-song']).toBeUndefined();
    expect(Object.keys(gameSounds).sort()).toEqual(['fruit-splash', 'tall-order']);

    // play/tones.ts reads only the switch and declares lazy loaders. No clip loads at module import.
    const tonesSrc = readFileSync('src/arcade/games/shell-song/play/tones.ts', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const top = tonesSrc.split('\n').filter(l => l.length && !/^\s/.test(l) && !l.startsWith('}') && !l.startsWith(']'));
    expect(top.length).toBeGreaterThan(0);
    for (const line of top) expect(line).toMatch(/^(import type |import \{ SONG_3D \} from '\.\/choose';$|export type |export const )/);
    expect(tonesSrc).not.toMatch(/['"]shell-\d['"]/);
  });

  it('registers shell-song and its fast voices when a test supplies a non-empty SONG_3D', async () => {
    vi.resetModules();
    vi.doMock('../src/arcade/games/shell-song/play/choose', () => ({ SONG_3D: new Set(['w1']) }));
    try {
      const { gameSounds } = await import('../src/arcade/gameSounds');
      const own = gameSounds['shell-song'];
      expect(own).toBeDefined();
      expect(own!.fast).toEqual(['song3d-voice-0', 'song3d-voice-1', 'song3d-voice-2', 'song3d-voice-3', 'song3d-voice-4', 'song3d-voice-5']);
      expect(Object.keys(own!.tones).sort()).toEqual([
        'song3d-hmm', 'song3d-hum', 'song3d-sweep',
        'song3d-voice-0', 'song3d-voice-1', 'song3d-voice-2', 'song3d-voice-3', 'song3d-voice-4', 'song3d-voice-5',
        'song3d-wave',
      ]);
    } finally {
      vi.doMock('../src/arcade/games/shell-song/play/choose', () => ({ SONG_3D: new Set() }));
      vi.resetModules();
    }
  });
});

describe('SS1.16: World 1 and Free Play board wiring stays off while SONG_3D is empty', () => {
  it('returns today\'s exact 2D entry with no 3D Board, PauseExtra, headerMode, ownWeather, helperDetail or onMap', () => {
    const play = arcadePlays['shell-song'];
    expect(SONG_3D.size).toBe(0);
    expect(Object.keys(play).sort()).toEqual(FIELDS);
    expect(play.PauseExtra).toBeUndefined();
    expect(play.onMap).toBeUndefined();
    expect(play.ownWeather).toBeUndefined();
    expect(play.helperDetail).toBeUndefined();
    expect(play.helperDetailInFreePlay).toBeUndefined();
    expect(play.headerMode).toBeUndefined();
    expect(play.quietDuringPlay).toBeUndefined();
    expect(play.heroWithIslander).toBeUndefined();
    expect(play.lockUpright).toBeUndefined();
    expect(play.lockSideways).toBeUndefined();
    expect(play.edgeToEdge).toBeUndefined();
    expect(play.levels).toBe(songLevels);
    expect(play.level).toBe(songLevel);
    expect(play.clearedTitle).toBe('A song worth sharing');
    // Every W1 level and Free Play still routes to today's 2D SongBoard and 2D goals.
    expect(play.level('w1-1').goals).toEqual(songLevel('w1-1').goals);
    expect((play.Board(board(songLevel('w1-1'), 7, false)) as unknown as El).type).toBe(SongBoard);
    expect((play.Board(board('endless', 7, false)) as unknown as El).type).toBe(SongBoard);
  });
});

describe('SS1.19: the 48 world cards and map details follow their own switches', () => {
  it('keeps the 2D boards, cards and Helper behavior on every world level with an empty switch', () => {
    const play = arcadePlays['shell-song'];
    const worlds = songLevels.filter(level => level.world !== 'learn');
    expect(worlds).toHaveLength(48);
    for (const level of worlds) {
      expect(play.level(level.id), level.id).toBe(level);
      expect(play.levels.find(l => l.id === level.id), level.id).toBe(level);
      expect((play.Board(board(level, 7, true)) as unknown as El).type, level.id).toBe(SongBoard);
    }
    expect(play.helperDetail).toBeUndefined();
  });

  it('keeps registry bytes at the checkpoint and changes only each enabled W4 or W5 detail', async () => {
    const registry = async (...on: (WorldId | 'endless')[]) => {
      vi.resetModules();
      vi.doMock('../src/arcade/games/shell-song/play/choose', () => ({ SONG_3D: new Set(on) }));
      return (await import('../src/arcade/registry')).allArcadeGames;
    };
    try {
      const empty = await registry();
      const shell = empty.find(g => g.id === 'shell-song')!;
      expect(shell.worlds.map(w => [w.id, w.name])).toEqual([
        ['w1', 'Singing Shore'], ['w2', 'Tide Chorus'], ['w3', 'Moonlight Music'],
        ['w4', 'Rain Shell Rhythm'], ['w5', 'Mangrove Echo'], ['w6', 'Dawn Orchestra'], ['learn', 'Sound a Word'],
      ]);
      expect(shell.worlds.find(w => w.id === 'w4')?.detail).toBe('Listen for rests between the notes.');
      expect(shell.worlds.find(w => w.id === 'w5')?.detail).toBe('Answer a melody with alternating voices.');
      expect(JSON.stringify(await registry('w1', 'endless'))).toBe(JSON.stringify(empty));

      const w4 = 'Hear a new song each time.';
      const w5 = 'Hear the tune twice. Play it back twice.';
      const withDetails = (details: Partial<Record<WorldId, string>>) => empty.map(game => game.id !== 'shell-song' ? game : {
        ...game,
        worlds: game.worlds.map(world => ({ ...world, detail: details[world.id] ?? world.detail })),
      });
      expect(await registry('w4')).toEqual(withDetails({ w4 }));
      expect(await registry('w5')).toEqual(withDetails({ w5 }));
      expect(await registry('w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'endless')).toEqual(withDetails({ w4, w5 }));
    } finally {
      vi.doMock('../src/arcade/games/shell-song/play/choose', () => ({ SONG_3D: new Set() }));
      vi.resetModules();
    }
  });
});
