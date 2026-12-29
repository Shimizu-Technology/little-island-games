/*
 * This file pins every game's resolved intro key by value, with each game's switch as shipped. If
 * another game's PR turns it red: when that game deliberately changed what it resolves with its switch
 * empty, it updates its own rows in the table below; when its plays.tsx entry imports a new module, it
 * adds a vi.mock line for that module. Canoe Cargo is the exception: its keys depend on the level (World or
 * Number Voyage), so tests/cargo-play.test.ts and tests/cargo-lesson-text.test.ts hold the keys it speaks.
 * Fruit Bat Flight has only its 3D game since p1.13, and its keys follow the level (a flying world or Number Canopy),
 * so its own block below writes them out by value; tests/flight-ride-words.test.ts and tests/flight-first-lift.test.tsx
 * hold them too.
 * Beach Ball has only its 3D game since BB1.25, so its rows are the 3D keys at every level, as Palm Patrol's are;
 * tests/beach-lesson-text.test.ts holds them too.
 */
/**
 * Issue #196: `ArcadePlay.speech` takes the level as an optional third argument, so Fruit Bat Flight can
 * give a switched-on world its own intro. Every other game must resolve exactly the keys it did before,
 * for every level and Endless, learning or not, together or not, at every place the screen asks (the
 * teaching sheet, "Hear how to play" and the start of a round, which uses `startSpeech` where a game has
 * one). The expected keys are written out here by value, as program/4.0 resolved them before the change;
 * none is worked out from the code under test.
 *
 * The 2D game's flying and math intros went with it (p1.13): their words and both voices' clips are gone, and the
 * ride's intros are recorded in their place.
 */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { arcadePlays } from '../src/arcade/plays';
import { playableArcadeIds, type ArcadeLevel, type PlayableArcadeId } from '../src/arcade/types';

vi.mock('../src/arcade/games/canoe-cargo/play/Backdrop', () => ({ CargoScene: () => null }));
vi.mock('react-native', () => ({ View: 'View' }));
vi.mock('../src/arcade/games/reef-builder/View', () => ({ ReefBoard: () => null }));
vi.mock('../src/arcade/games/shell-song/View', () => ({ SongBoard: () => null }));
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

/**
 * What program/4.0 resolved before this change, keyed by "learning,together". The keys did not depend on
 * the level for any game, so each holds for every level and Endless.
 */
type Keys = Record<'false,false' | 'true,false' | 'false,true' | 'true,true', string>;
const same = (intro: string, learn: string): Keys => ({ 'false,false': intro, 'true,false': learn, 'false,true': intro, 'true,true': learn });
type Checked = Exclude<PlayableArcadeId, 'canoe-cargo' | 'fruit-bat-flight'>;
const SPEECH: Record<Checked, Keys> = {
  'reef-builder': same('arcade-reef-intro', 'arcade-reef-ten'),
  // Shell Song keeps these shipped keys while SONG_3D is empty; song-3d-lesson-speech covers the mixed switch.
  'shell-song': same('arcade-song-intro', 'arcade-song-word'),
  'rail-parade': same('arcade-rail-intro', 'arcade-rail-learn'),
  'crab-crossing': same('arcade-crab-intro', 'arcade-crab-learn'),
  // Palm Patrol is 3D only (PP1.17), so every level, Endless and no level hear the 3D intros.
  'palm-patrol': same('arcade-palm-intro-3d', 'arcade-palm-math-3d'),
  // Beach Ball is 3D only (BB1.25), so every level, Endless and no level hear the 3D intros, as program/4.0 resolved
  // them with every world on.
  'beach-ball': { 'false,false': 'arcade-beach-intro-3d', 'true,false': 'arcade-beach-count-3d', 'false,true': 'arcade-beach-together-3d', 'true,true': 'arcade-beach-together-3d' },
  'lagoon-run': same('arcade-run-intro', 'arcade-run-math'),
  // Tall Order, new since program/4.0: World 1 and Free Play only, with no learning level, so every place hears its
  // one playing intro.
  'tall-order': same('arcade-order-intro', 'arcade-order-intro'),
};
/** The start of a round: a game's `startSpeech` where it has one, else `speech`. */
const START: Record<Checked, Keys> = SPEECH;

describe('every game resolves the speech keys it did before the level argument', () => {
  it('for every level and Endless, learning or not, together or not, at the sheet, Hear and the start', () => {
    let checked = 0;
    expect(Object.keys(SPEECH).sort()).toEqual(playableArcadeIds.filter(id => id !== 'canoe-cargo' && id !== 'fruit-bat-flight').sort());
    for (const id of Object.keys(SPEECH) as Checked[]) {
      const play = arcadePlays[id];
      const places: (ArcadeLevel | 'endless' | undefined)[] = [...play.levels, 'endless', undefined];
      for (const level of places) for (const learning of [false, true]) for (const together of [false, true]) {
        const at = `${id} ${level === undefined ? 'no level' : level === 'endless' ? 'endless' : level.id} ${learning},${together}`;
        const key = `${learning},${together}` as keyof Keys;
        const reef3D = id === 'reef-builder' && (level === 'endless' || level?.world === 'w1');
        // The teaching sheet and "Hear how to play" pass the level the screen has (or undefined).
        expect(play.speech(learning, together, level), at).toBe(reef3D ? 'arcade-reef-intro-3d' : SPEECH[id][key]);
        // A call the old way, with no level, still gives the same.
        expect(play.speech(learning, together), at).toBe(SPEECH[id][key]);
        // The start of a round.
        expect((play.startSpeech ?? play.speech)(learning, together, level), `${at} start`).toBe(reef3D ? 'arcade-reef-intro-3d' : START[id][key]);
        checked++;
      }
    }
    // Seven games, 56 levels each (Crab Crossing serves its own count), plus Endless and no level, four ways each,
    // and Tall Order's eight levels, Endless and no level.
    expect(checked).toBeGreaterThan(7 * 57 * 4 + 9 * 4);
  });

  it('Reef with the switch empty keeps its exact 2D keys in World 1 and Free Play', async () => {
    vi.resetModules();
    vi.doMock('../src/arcade/games/reef-builder/play/choose', async importOriginal => ({
      ...await importOriginal<typeof import('../src/arcade/games/reef-builder/play/choose')>(), REEF_3D: new Set(),
    }));
    try {
      const { arcadePlays: empty } = await import('../src/arcade/plays');
      const reef = empty['reef-builder'];
      for (const level of [reef.level('w1-1'), 'endless'] as const) {
        for (const learning of [false, true]) for (const together of [false, true]) {
          const key = `${learning},${together}` as keyof Keys;
          expect(reef.speech(learning, together, level)).toBe(SPEECH['reef-builder'][key]);
          expect((reef.startSpeech ?? reef.speech)(learning, together, level)).toBe(START['reef-builder'][key]);
        }
      }
    } finally {
      vi.doUnmock('../src/arcade/games/reef-builder/play/choose');
      vi.resetModules();
    }
  });

  it('Fruit Bat: the ride\'s flying intro in every flying world and Endless, its math intro in Number Canopy; with no level, the math intro when learning', () => {
    const play = arcadePlays['fruit-bat-flight'];
    let canopy = 0;
    for (const level of [...play.levels, 'endless' as const]) for (const learning of [false, true]) for (const together of [false, true]) {
      const want = level !== 'endless' && level.id.startsWith('learn-') ? 'arcade-ride-math' : 'arcade-ride-intro';
      if (want === 'arcade-ride-math') canopy++;
      const at = `${level === 'endless' ? 'endless' : level.id} ${learning},${together}`;
      expect(play.speech(learning, together, level), at).toBe(want);
      expect((play.startSpeech ?? play.speech)(learning, together, level), `${at} start`).toBe(want);
    }
    expect(canopy).toBe(8 * 4);
    for (const together of [false, true]) {
      expect(play.speech(false, together, undefined)).toBe('arcade-ride-intro');
      expect(play.speech(true, together, undefined)).toBe('arcade-ride-math');
      expect((play.startSpeech ?? play.speech)(false, together, undefined)).toBe('arcade-ride-intro');
      expect((play.startSpeech ?? play.speech)(true, together, undefined)).toBe('arcade-ride-math');
    }
  });
});

describe("the 2D game's flying and math intros are gone", () => {
  it('from the words, the staged words, both voices\' wiring and both voices\' clips (the lead\'s speech regeneration, p1.13)', () => {
    const speech = JSON.parse(readFileSync('scripts/arcade-speech.json', 'utf8')) as Record<string, string>;
    const staged = JSON.parse(readFileSync('scripts/learn/arcade.json', 'utf8')) as Record<string, string>;
    const voices = readFileSync('src/content/neuralAudio.ts', 'utf8');
    // Built from their prefix, so `git grep` for the deleted keys finds nothing in the repo.
    for (const key of ['intro', 'math'].map(line => ['arcade-flight', line].join('-'))) {
      expect(speech, key).not.toHaveProperty(key);
      expect(staged, key).not.toHaveProperty(key);
      expect(voices, key).not.toContain(`"${key}"`);
      for (const clip of [`assets/audio/${key}.m4a`, `assets/audio/calm/${key}.m4a`]) expect(existsSync(clip), clip).toBe(false);
    }
  });

  it('gives the new intros new keys, recorded in both voices, so nothing old is spoken in their place', async () => {
    const speech = JSON.parse(readFileSync('scripts/arcade-speech.json', 'utf8')) as Record<string, string>;
    const staged = JSON.parse(readFileSync('scripts/learn/arcade.json', 'utf8')) as Record<string, string>;
    const { UNRECORDED } = await import('../src/arcade/unrecorded');
    const voices = readFileSync('src/content/neuralAudio.ts', 'utf8');
    // The checkpoint's glider intros were deleted with their clips at the look checkpoint (#464): nothing plays them.
    // Built from their prefix, so `git grep` for the deleted keys finds nothing in the repo.
    for (const key of ['intro', 'math'].map(line => ['arcade-flight3d', line].join('-'))) {
      expect(speech, key).not.toHaveProperty(key);
      expect(staged, key).not.toHaveProperty(key);
      expect(voices, key).not.toContain(`"${key}"`);
    }
    // The ride's intros took their place.
    for (const key of ['arcade-ride-intro', 'arcade-ride-math']) {
      expect(speech[key], key).toBeTruthy();
      // Recorded from these exact words, so "Hear how to play" says them rather than nothing.
      expect(staged[key], key).toBe(speech[key]);
      expect(UNRECORDED.has(key), key).toBe(false);
      expect(voices).toContain(`"${key}": require("../../assets/audio/${key}.m4a")`);
      expect(voices).toContain(`"${key}": require("../../assets/audio/calm/${key}.m4a")`);
    }
  });
});
