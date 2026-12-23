/**
 * Amendment 2, #463: the words, spoken intros and "Show me" that go with the ride, in the three states the program
 * ships (each mode follows its own id in RIDE_LOOK; Number Canopy follows 'learn'):
 *
 * - (a) RIDE_LOOK emptied, the switch-off proof: World 1 and Endless keep build 30's glider lesson and words, and
 *   speak the ride's intro, since the checkpoint's glider intros were deleted with the switch (#464); today's
 *   2D-era lines elsewhere, word for word;
 * - (b) the look checkpoint (#464), 'w1' and 'endless' in both switches, as the app ships: World 1 and Endless get
 *   the ride's intro, lesson and words; Worlds 2 to 6 and Number Canopy stay as in (a);
 * - (c) everything on in both switches: every world rides, and Number Canopy gets the ride's math intro and lesson.
 *
 * Also: the ride's words never say glider, flap or wings, never make the bat the player and never say one heart in
 * free play; the checkpoint's glider lines are gone, with their clips, voice map and receipt entries, and no switch
 * state resolves them; the ride's keys are recorded in both voices.
 */
import { existsSync, readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ArcadeLevel } from '../src/arcade/types';

vi.mock('../src/arcade/games/canoe-cargo/play/Backdrop', () => ({ CargoScene: () => null }));
vi.mock('react-native', () => ({ View: 'View' }));
vi.mock('../src/arcade/games/reef-builder/View', () => ({ ReefBoard: () => null }));
vi.mock('../src/arcade/games/shell-song/View', () => ({ SongBoard: () => null }));
vi.mock('../src/arcade/games/scrolling/Art', () => ({ Scenery: function Scenery() { return null; } }));
vi.mock('../src/arcade/games/scrolling/Teaching', () => ({ Rehearsal: function Rehearsal() { return null; } }));
vi.mock('../src/arcade/games/scrolling/Board', () => ({ ScrollBoard: function ScrollBoard() { return null; } }));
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

afterEach(() => vi.resetModules());

const EVERY = ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless'];

/** The app's modules as they load with exactly these modes in FLIGHT_3D and in RIDE_LOOK. */
async function withModes(flight: string[], ride: string[]) {
  vi.resetModules();
  const sw = await import('../src/arcade/games/fruit-bat-flight/play/switch');
  const f = sw.FLIGHT_3D as Set<string>, r = sw.RIDE_LOOK as Set<string>;
  f.clear();
  r.clear();
  for (const m of flight) f.add(m);
  for (const m of ride) r.add(m);
  const { arcadePlays } = await import('../src/arcade/plays');
  return {
    play: arcadePlays['fruit-bat-flight'],
    words: await import('../src/arcade/games/fruit-bat-flight/play/lessonWords'),
    ride: await import('../src/arcade/games/fruit-bat-flight/play/rideLook'),
    flightWords: await import('../src/arcade/games/fruit-bat-flight/play/words'),
    LazyFlightLesson: (await import('../src/arcade/games/fruit-bat-flight/play/lessonEntry')).LazyFlightLesson,
    Rehearsal: (await import('../src/arcade/games/scrolling/Teaching')).Rehearsal,
  };
}
type Loaded = Awaited<ReturnType<typeof withModes>>;
type El = { type: unknown; props: Record<string, unknown> };

// Today's keys and words, and the checkpoint's glider words, written out.
const TODAY_INTRO = 'arcade-flight-intro';
const TODAY_MATH = 'arcade-flight-math';
const TODAY_TEACH = 'Tap anywhere for a flap, then glide.';
const TODAY_MATH_TEACH = 'The flight slows down for numbers. A wrong gate just comes around again.';
const GLIDER_TEACH = 'Tap anywhere to lift your glider. Let it glide down: the leaves are soft. Tap again to rise through each opening.';
const RIDE_INTRO = 'arcade-ride-intro';
const RIDE_MATH = 'arcade-ride-math';

/** What one mode shows and says: its key at the sheet, Hear and the start, its detail words and its lesson. */
function surfaces(m: Loaded, level: ArcadeLevel | 'endless') {
  // The screen passes `learning` for Number Canopy's levels only.
  const learning = level !== 'endless' && level.world === 'learn';
  const keys = new Set<string>();
  for (const together of [false, true]) {
    keys.add(m.play.speech(learning, together, level));
    keys.add((m.play.startSpeech ?? m.play.speech)(learning, together, level));
  }
  expect(keys.size, String(level === 'endless' ? level : level.id)).toBe(1);
  const Teach = m.play.Teach as (p: object) => unknown;
  const el = Teach({ learning, together: false, level, active: true, outfit: 'explorer', onTone: () => {} } as never) as unknown as El;
  return {
    key: [...keys][0],
    detail: m.play.teachingDetail!(learning, false, level),
    lesson: el.type === m.LazyFlightLesson ? el.props : el.type === m.Rehearsal ? 'today' : 'other',
  };
}
const levelsOf = (m: Loaded, world: string) => m.play.levels.filter((l) => l.world === world);

describe('(a) RIDE_LOOK emptied, the switch-off proof', () => {
  it('rides nowhere', async () => {
    const m = await withModes(['w1', 'endless'], []);
    for (const mode of EVERY) expect(m.ride.ridesTavi(mode === 'endless' ? 'endless' : { world: mode }), mode).toBe(false);
    expect(m.ride.pictureRides()).toBe(false);
  });

  it('keeps build 30\'s glider lesson and words in World 1 and Endless with the ride\'s intro, and today\'s lines everywhere else, word for word', async () => {
    const m = await withModes(['w1', 'endless'], []);
    for (const level of [...levelsOf(m, 'w1'), 'endless' as const]) {
      expect(surfaces(m, level)).toEqual({ key: RIDE_INTRO, detail: GLIDER_TEACH, lesson: { learning: false, active: true } });
    }
    for (const world of ['w2', 'w3', 'w4', 'w5', 'w6']) for (const level of levelsOf(m, world)) {
      expect(surfaces(m, level), level.id).toEqual({ key: TODAY_INTRO, detail: TODAY_TEACH, lesson: 'today' });
    }
    for (const level of levelsOf(m, 'learn')) expect(surfaces(m, level), level.id).toEqual({ key: TODAY_MATH, detail: TODAY_MATH_TEACH, lesson: 'today' });
    // No level (the map): today's.
    expect(m.play.speech(false, false)).toBe(TODAY_INTRO);
    expect(m.play.speech(true, false)).toBe(TODAY_MATH);
  });

  it('never resolves the ride\'s words or lesson, with the new flight on in every mode; only the ride\'s intro is left to speak', async () => {
    const m = await withModes(EVERY, []);
    for (const level of [...m.play.levels, 'endless' as const]) {
      const s = surfaces(m, level), canopy = level !== 'endless' && level.world === 'learn';
      expect(s.key, String(level === 'endless' ? level : level.id)).toBe(canopy ? RIDE_MATH : RIDE_INTRO);
      expect([m.words.RIDE_TEACHING, m.words.RIDE_CANOPY_TEACHING]).not.toContain(s.detail);
      expect(s.lesson).not.toHaveProperty('ride');
    }
    expect(m.flightWords.surfaceLabel(false, m.ride.ridesTavi({ world: 'w1' }))).toMatch(/glider/);
  });
});

describe('(b) the look checkpoint: Sunset Forest and Endless ride', () => {
  it('gives World 1 and Endless the ride\'s intro, words and lesson, in the child\'s saddle', async () => {
    const m = await withModes(['w1', 'endless'], ['w1', 'endless']);
    for (const level of [...levelsOf(m, 'w1'), 'endless' as const]) {
      expect(surfaces(m, level)).toEqual({ key: RIDE_INTRO, detail: m.words.RIDE_TEACHING, lesson: { learning: false, active: true, ride: true, outfit: 'explorer' } });
      expect(m.flightWords.surfaceLabel(level === 'endless', m.ride.ridesTavi(level))).toMatch(/Tavi/);
    }
  });

  it('keeps Worlds 2 to 6 and Number Canopy exactly as in (a)', async () => {
    const m = await withModes(['w1', 'endless'], ['w1', 'endless']);
    for (const world of ['w2', 'w3', 'w4', 'w5', 'w6']) for (const level of levelsOf(m, world)) {
      expect(surfaces(m, level), level.id).toEqual({ key: TODAY_INTRO, detail: TODAY_TEACH, lesson: 'today' });
    }
    for (const level of levelsOf(m, 'learn')) expect(surfaces(m, level), level.id).toEqual({ key: TODAY_MATH, detail: TODAY_MATH_TEACH, lesson: 'today' });
    expect(m.play.speech(false, false)).toBe(TODAY_INTRO);
  });

  it('rides a mode only where it plays the new flight', async () => {
    // A mode in RIDE_LOOK whose world still plays today's flight keeps today's lines.
    const m = await withModes(['w1', 'endless'], ['w1', 'endless', 'w2', 'learn']);
    for (const level of levelsOf(m, 'w2')) expect(surfaces(m, level).key, level.id).toBe(TODAY_INTRO);
    for (const level of levelsOf(m, 'learn')) expect(surfaces(m, level).key, level.id).toBe(TODAY_MATH);
    // And each mode follows its own id: Endless can ride while World 1 keeps the glider's lesson and words.
    const e = await withModes(['w1', 'endless'], ['endless']);
    expect(surfaces(e, 'endless')).toEqual({ key: RIDE_INTRO, detail: e.words.RIDE_TEACHING, lesson: { learning: false, active: true, ride: true, outfit: 'explorer' } });
    for (const level of levelsOf(e, 'w1')) expect(surfaces(e, level), level.id).toEqual({ key: RIDE_INTRO, detail: GLIDER_TEACH, lesson: { learning: false, active: true } });
  });
});

describe('(c) everything on', () => {
  it('rides in every world and Endless, and Number Canopy has the ride\'s math intro and lesson', async () => {
    const m = await withModes(EVERY, EVERY);
    for (const level of [...m.play.levels, 'endless' as const]) {
      const s = surfaces(m, level), canopy = level !== 'endless' && level.world === 'learn';
      expect(s, String(level === 'endless' ? level : level.id)).toEqual(canopy
        ? { key: RIDE_MATH, detail: m.words.RIDE_CANOPY_TEACHING, lesson: { learning: true, active: true, ride: true, outfit: 'explorer' } }
        : { key: RIDE_INTRO, detail: m.words.RIDE_TEACHING, lesson: { learning: false, active: true, ride: true, outfit: 'explorer' } });
    }
    expect(m.ride.pictureRides()).toBe(true);
  });
});

describe('the ride\'s words', () => {
  const speech = JSON.parse(readFileSync('scripts/arcade-speech.json', 'utf8')) as Record<string, string>;

  it('never say glider, flap or wings, never make the bat the player, never say one heart in free play', async () => {
    const m = await withModes(EVERY, EVERY);
    const w = m.words, label = m.flightWords.surfaceLabel;
    const lines = [w.RIDE_TEACHING, w.RIDE_CANOPY_TEACHING, w.RIDE_LESSON_LABEL, w.RIDE_CANOPY_LESSON_LABEL, label(false, true), label(true, true), speech[RIDE_INTRO], speech[RIDE_MATH]];
    for (const whole of lines) {
      expect(whole, 'present').toBeTruthy();
      // The game's own name is no bat as the player.
      const line = whole.replace('Fruit Bat Flight', 'The game');
      expect(line).not.toMatch(/glid(er|ers)\b|flap|\bwings?\b|\bbats?\b|one heart|free play/i);
      expect(line).toMatch(/Tavi/);
    }
  });

  it('say what the lessons show, in short sentences', () => {
    expect(speech[RIDE_INTRO]).toMatch(/Ride Tavi/);
    expect(speech[RIDE_INTRO]).toMatch(/sky/);
    expect(speech[RIDE_INTRO]).toMatch(/soft/);
    expect(speech[RIDE_INTRO]).toMatch(/openings/);
    expect(speech[RIDE_MATH]).toMatch(/rings/);
    expect(speech[RIDE_MATH]).toMatch(/answer/);
    for (const key of [RIDE_INTRO, RIDE_MATH]) {
      for (const sentence of speech[key].split(/(?<=[.!?])\s+/)) expect(sentence.split(/\s+/).length, sentence).toBeLessThanOrEqual(12);
    }
  });

  it('are recorded in both voices, word for word', async () => {
    const { UNRECORDED } = await import('../src/arcade/unrecorded');
    const voices = readFileSync('src/content/neuralAudio.ts', 'utf8');
    const speech = JSON.parse(readFileSync('scripts/arcade-speech.json', 'utf8')) as Record<string, string>;
    const recorded = JSON.parse(readFileSync('scripts/learn/arcade.json', 'utf8')) as Record<string, string>;
    for (const key of [RIDE_INTRO, RIDE_MATH]) {
      expect(UNRECORDED.has(key), key).toBe(false);
      expect(recorded[key], key).toBe(speech[key]);
      expect(voices).toContain(`"${key}": require("../../assets/audio/${key}.m4a")`);
      expect(voices).toContain(`"${key}": require("../../assets/audio/calm/${key}.m4a")`);
    }
  });
});

describe('the checkpoint\'s glider intros are deleted (#464)', () => {
  // Built from their prefix, so `git grep` for the deleted keys finds nothing in the repo, these lines included.
  const GLIDER = 'arcade-flight3d';
  const GLIDER_KEYS = [`${GLIDER}-intro`, `${GLIDER}-math`];
  it('from both speech manifests, the voice map, the public audio receipt and the clips on disk', () => {
    const speech = JSON.parse(readFileSync('scripts/arcade-speech.json', 'utf8')) as Record<string, string>;
    const recorded = JSON.parse(readFileSync('scripts/learn/arcade.json', 'utf8')) as Record<string, string>;
    const voices = readFileSync('src/content/neuralAudio.ts', 'utf8');
    const receipt = JSON.parse(readFileSync('scripts/public-audio-receipt.json', 'utf8')) as { sha256: Record<string, string> };
    for (const key of GLIDER_KEYS) {
      expect(speech, key).not.toHaveProperty(key);
      expect(recorded, key).not.toHaveProperty(key);
      expect(voices, key).not.toContain(`"${key}"`);
      for (const path of [`audio/${key}.m4a`, `audio/calm/${key}.m4a`]) {
        expect(receipt.sha256, path).not.toHaveProperty(path);
        expect(existsSync(`assets/${path}`), path).toBe(false);
      }
    }
  });

  it('and no switch state speaks them, nor exports them from the lesson\'s words', async () => {
    for (const [flight, ride] of [[[], []], [['w1', 'endless'], []], [['w1', 'endless'], ['w1', 'endless']], [['w1', 'endless'], ['endless']], [EVERY, []], [EVERY, EVERY]]) {
      const m = await withModes(flight, ride);
      for (const level of [...m.play.levels, 'endless' as const]) {
        const learning = level !== 'endless' && level.world === 'learn';
        for (const key of [m.play.speech(learning, false, level), m.play.speech(learning, true, level), (m.play.startSpeech ?? m.play.speech)(learning, false, level)]) {
          expect(GLIDER_KEYS, `${flight}/${ride}`).not.toContain(key);
        }
      }
      expect(GLIDER_KEYS).not.toContain(m.play.speech(false, false));
      expect(GLIDER_KEYS).not.toContain(m.play.speech(true, false));
      expect(Object.values(m.words)).not.toEqual(expect.arrayContaining([expect.stringMatching(new RegExp(`^${GLIDER}-`))]));
    }
  });
});
