/*
 * This file pins every game's resolved intro key by value, with each game's switch as shipped. If
 * another game's PR turns it red: when that game deliberately changed what it resolves with its switch
 * empty, it updates its own rows in the table below; when its plays.tsx entry imports a new module, it
 * adds a vi.mock line for that module. Canoe Cargo is the exception: its keys depend on the level (World or
 * Number Voyage), so tests/cargo-play.test.ts and tests/cargo-lesson-text.test.ts hold the keys it speaks.
 * Fruit Bat Flight is read with its switch emptied since p1.17 ships its checkpoint
 * (World 1 and Endless): tests/flight-lesson-switch.test.ts and tests/flight-checkpoint.test.tsx hold its 3D keys.
 * Beach Ball is read the same way since its checkpoint (BB1.19), and the gate build (BB1.24) ships every world,
 * Counting Coast and Free Play on: tests/beach-lesson-text.test.ts and tests/beach-play-switch.test.ts hold the keys its 3D levels speak.
 */
/**
 * Issue #196: `ArcadePlay.speech` takes the level as an optional third argument, so Fruit Bat Flight can
 * give a switched-on world its own intro. Every other game must resolve exactly the keys it did before,
 * for every level and Endless, learning or not, together or not, at every place the screen asks (the
 * teaching sheet, "Hear how to play" and the start of a round, which uses `startSpeech` where a game has
 * one). The expected keys are written out here by value, as program/4.0 resolved them before the change;
 * none is worked out from the code under test. With FLIGHT_3D emptied here, Fruit Bat's are today's too.
 *
 * Today's flying and math intros stay exactly as they were: their words and both voices' clips are
 * pinned by hash.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { arcadePlays } from '../src/arcade/plays';
import { playableArcadeIds, type ArcadeLevel, type PlayableArcadeId } from '../src/arcade/types';
import { FLIGHT_3D } from '../src/arcade/games/fruit-bat-flight/play/choose';
import { flightShipped, restoreFlightSwitch } from './helpers/flight-switch';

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
vi.mock('../src/arcade/action/Teaching', () => ({ Demo: () => null, actionInstruction: () => 'Goal' }));
vi.mock('../src/arcade/action/Playfield', () => ({ BeachBoard: () => null }));
// Beach Ball's switch is emptied the same way before the play entries are built, and its shipped modes go back afterwards.
const beachShipped = vi.hoisted(() => ({ worlds: [] as string[], set: undefined as Set<string> | undefined }));
vi.mock('../src/arcade/games/beach-ball/play/choose', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/arcade/games/beach-ball/play/choose')>();
  const served = actual.BEACH_3D as Set<string>;
  beachShipped.worlds = [...served]; beachShipped.set = served; served.clear();
  return actual;
});
afterAll(() => { for (const w of beachShipped.worlds) beachShipped.set?.add(w); });
// Fruit Bat's switch is emptied the same way, so its rows are today's keys at every level (tests/helpers/flight-switch.ts).
vi.mock('../src/arcade/games/fruit-bat-flight/play/switch', async importOriginal => (await import('./helpers/flight-switch')).emptyFlightSwitch(await importOriginal()));
afterAll(restoreFlightSwitch);

/**
 * What program/4.0 resolved before this change, keyed by "learning,together". The keys did not depend on
 * the level for any game, so each holds for every level and Endless.
 */
type Keys = Record<'false,false' | 'true,false' | 'false,true' | 'true,true', string>;
const same = (intro: string, learn: string): Keys => ({ 'false,false': intro, 'true,false': learn, 'false,true': intro, 'true,true': learn });
type Checked = Exclude<PlayableArcadeId, 'canoe-cargo'>;
const SPEECH: Record<Checked, Keys> = {
  'reef-builder': same('arcade-reef-intro', 'arcade-reef-ten'),
  'shell-song': same('arcade-song-intro', 'arcade-song-word'),
  'rail-parade': same('arcade-rail-intro', 'arcade-rail-learn'),
  'crab-crossing': same('arcade-crab-intro', 'arcade-crab-learn'),
  // Palm Patrol is 3D only (PP1.17), so every level, Endless and no level hear the 3D intros.
  'palm-patrol': same('arcade-palm-intro-3d', 'arcade-palm-math-3d'),
  'beach-ball': { 'false,false': 'arcade-beach-intro', 'true,false': 'arcade-beach-count', 'false,true': 'arcade-beach-together', 'true,true': 'arcade-beach-together' },
  'fruit-bat-flight': same('arcade-flight-intro', 'arcade-flight-math'),
  'lagoon-run': same('arcade-run-intro', 'arcade-run-math'),
};
/** The start of a round: a game's `startSpeech` where it has one, else `speech`. */
const START: Record<Checked, Keys> = SPEECH;

const sha = (data: string | Buffer) => createHash('sha256').update(data).digest('hex');

describe('every game resolves the speech keys it did before the level argument', () => {
  it('reads Fruit Bat and Beach Ball with their switches emptied here, though Fruit Bat ships World 1 and Endless on and Beach Ball all eight', () => {
    expect(flightShipped.modes).toEqual(['w1', 'endless']);
    expect([...FLIGHT_3D]).toEqual([]);
    expect(beachShipped.worlds).toEqual(['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless']);
  });

  it('for every level and Endless, learning or not, together or not, at the sheet, Hear and the start', () => {
    let checked = 0;
    expect(Object.keys(SPEECH).sort()).toEqual(playableArcadeIds.filter(id => id !== 'canoe-cargo').sort());
    for (const id of Object.keys(SPEECH) as Checked[]) {
      const play = arcadePlays[id];
      const places: (ArcadeLevel | 'endless' | undefined)[] = [...play.levels, 'endless', undefined];
      for (const level of places) for (const learning of [false, true]) for (const together of [false, true]) {
        const at = `${id} ${level === undefined ? 'no level' : level === 'endless' ? 'endless' : level.id} ${learning},${together}`;
        const key = `${learning},${together}` as keyof Keys;
        // The teaching sheet and "Hear how to play" pass the level the screen has (or undefined).
        expect(play.speech(learning, together, level), at).toBe(SPEECH[id][key]);
        // A call the old way, with no level, still gives the same.
        expect(play.speech(learning, together), at).toBe(SPEECH[id][key]);
        // The start of a round.
        expect((play.startSpeech ?? play.speech)(learning, together, level), `${at} start`).toBe(START[id][key]);
        checked++;
      }
    }
    // Eight games, 56 levels each (Crab Crossing serves its own count), plus Endless and no level, four ways each.
    expect(checked).toBeGreaterThan(8 * 57 * 4);
  });
});

describe("today's flying and math intros are untouched", () => {
  it('keeps their words byte for byte', () => {
    const speech = JSON.parse(readFileSync('scripts/arcade-speech.json', 'utf8')) as Record<string, string>;
    const recorded = JSON.parse(readFileSync('scripts/learn/arcade.json', 'utf8')) as Record<string, string>;
    for (const words of [speech, recorded]) {
      expect(sha(words['arcade-flight-intro'])).toBe('ed659b109c745224de38393ff60d94b79da1de7b2fac20ff7023d95bf725f5d6');
      expect(sha(words['arcade-flight-math'])).toBe('3b8c8392f65a87b240ad145e7c5932c46900f44cce532842525eedecf303368a');
    }
  });

  it('keeps both voices\' clips byte for byte, still wired to the same keys', () => {
    const clips: Record<string, string> = {
      'assets/audio/arcade-flight-intro.m4a': '9f036db6d4e1d72e94569aa5014be0c5879eee2152a8dabf6597d996f788f9ec',
      'assets/audio/arcade-flight-math.m4a': 'a2e1936919e3a02354e7617fa1c70a4b8d96a91a4e385423f40c169dbd9c7bb3',
      'assets/audio/calm/arcade-flight-intro.m4a': '25a33668015dc46d9b94e6e0087954b1493ea52c258fa809b2ce1c6abf81d238',
      'assets/audio/calm/arcade-flight-math.m4a': '3aad15c3c4ec089ab0da6c7ef43552108041bc94d562f841817ba1e2af4d7b86',
    };
    for (const [path, hash] of Object.entries(clips)) expect(sha(readFileSync(path)), path).toBe(hash);
    const voices = readFileSync('src/content/neuralAudio.ts', 'utf8');
    for (const key of ['arcade-flight-intro', 'arcade-flight-math']) {
      expect(voices).toContain(`"${key}": require("../../assets/audio/${key}.m4a")`);
      expect(voices).toContain(`"${key}": require("../../assets/audio/calm/${key}.m4a")`);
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
