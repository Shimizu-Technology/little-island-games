/**
 * Amendment 2, #463: the words, spoken intros and "Show me" that go with the ride. Every world and Endless rides, and
 * Number Canopy gets the ride's math intro and lesson. With no level (the map, a closed card) the words and lesson are
 * the ride's, Number Canopy's when learning. The 2D flight and its switch were retired (p1.13, issue #197), and the
 * glider with its ride switch (p1.13b).
 *
 * Also: the ride's words never say glider, flap or wings, never make the bat the player and never say one heart in
 * free play; the checkpoint's glider lines are gone, with their clips, voice map and receipt entries, and nothing
 * resolves them; the ride's keys are recorded in both voices.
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

afterEach(() => vi.resetModules());

/** The app's modules, loaded fresh. */
async function load() {
  vi.resetModules();
  const { arcadePlays } = await import('../src/arcade/plays');
  return {
    play: arcadePlays['fruit-bat-flight'],
    words: await import('../src/arcade/games/fruit-bat-flight/play/lessonWords'),
    flightWords: await import('../src/arcade/games/fruit-bat-flight/play/words'),
    LazyFlightLesson: (await import('../src/arcade/games/fruit-bat-flight/play/lessonEntry')).LazyFlightLesson,
  };
}
type Loaded = Awaited<ReturnType<typeof load>>;
type El = { type: unknown; props: Record<string, unknown> };

// The checkpoint's glider words, written out: nothing shows them now.
const GLIDER_CANOPY_TEACH = 'Your glider waits by three rings. Tap the ring with the answer to fly through it. Take as long as you like.';
const GLIDER_TEACH = 'Tap anywhere to lift your glider. Let it glide down: the leaves are soft. Tap again to rise through each opening.';
const RIDE_INTRO = 'arcade-ride-intro';
const RIDE_MATH = 'arcade-ride-math';

/** What one mode shows and says: its key at the sheet, Hear and the start, its detail words and its lesson. No level: the map. */
function surfaces(m: Loaded, level: ArcadeLevel | 'endless' | undefined, mapLearning = false) {
  // The screen passes `learning` for Number Canopy's levels only.
  const learning = level === undefined ? mapLearning : level !== 'endless' && level.world === 'learn';
  const keys = new Set<string>();
  for (const together of [false, true]) {
    keys.add(m.play.speech(learning, together, level));
    keys.add((m.play.startSpeech ?? m.play.speech)(learning, together, level));
  }
  expect(keys.size, String(level === 'endless' ? level : level?.id)).toBe(1);
  const Teach = m.play.Teach as (p: object) => unknown;
  const el = Teach({ learning, together: false, level, active: true, outfit: 'explorer', onTone: () => {} } as never) as unknown as El;
  return {
    key: [...keys][0],
    detail: m.play.teachingDetail!(learning, false, level),
    lesson: el.type === m.LazyFlightLesson ? el.props : 'other',
  };
}
describe('every mode rides', () => {
  it('rides in every world and Endless, and Number Canopy has the ride\'s math intro and lesson', async () => {
    const m = await load();
    for (const level of [...m.play.levels, 'endless' as const]) {
      const s = surfaces(m, level), canopy = level !== 'endless' && level.world === 'learn';
      expect(s, String(level === 'endless' ? level : level.id)).toEqual(canopy
        ? { key: RIDE_MATH, detail: m.words.RIDE_CANOPY_TEACHING, lesson: { learning: true, active: true, outfit: 'explorer' } }
        : { key: RIDE_INTRO, detail: m.words.RIDE_TEACHING, lesson: { learning: false, active: true, outfit: 'explorer' } });
      expect([GLIDER_TEACH, GLIDER_CANOPY_TEACH]).not.toContain(s.detail);
    }
    expect(m.flightWords.surfaceLabel(false)).toMatch(/Tavi/);
    expect(m.flightWords.surfaceLabel(true)).toMatch(/Tavi/);
  });

  it('gives the ride\'s words and lesson with no level too, Number Canopy\'s when learning', async () => {
    const m = await load();
    expect(surfaces(m, undefined)).toEqual({ key: RIDE_INTRO, detail: m.words.RIDE_TEACHING, lesson: { learning: false, active: true, outfit: 'explorer' } });
    expect(surfaces(m, undefined, true)).toEqual({ key: RIDE_MATH, detail: m.words.RIDE_CANOPY_TEACHING, lesson: { learning: true, active: true, outfit: 'explorer' } });
  });
});

describe('the ride\'s words', () => {
  const speech = JSON.parse(readFileSync('scripts/arcade-speech.json', 'utf8')) as Record<string, string>;

  it('never say glider, flap or wings, never make the bat the player, never say one heart in free play', async () => {
    const m = await load();
    const w = m.words, label = m.flightWords.surfaceLabel;
    const lines = [w.RIDE_TEACHING, w.RIDE_CANOPY_TEACHING, w.RIDE_LESSON_LABEL, w.RIDE_CANOPY_LESSON_LABEL, label(false), label(true), speech[RIDE_INTRO], speech[RIDE_MATH]];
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

  it('and nothing speaks them, nor exports them from the lesson\'s words', async () => {
    const m = await load();
    for (const level of [...m.play.levels, 'endless' as const]) {
      const learning = level !== 'endless' && level.world === 'learn';
      for (const key of [m.play.speech(learning, false, level), m.play.speech(learning, true, level), (m.play.startSpeech ?? m.play.speech)(learning, false, level)]) {
        expect(GLIDER_KEYS).not.toContain(key);
      }
    }
    expect(GLIDER_KEYS).not.toContain(m.play.speech(false, false));
    expect(GLIDER_KEYS).not.toContain(m.play.speech(true, false));
    expect(Object.values(m.words)).not.toEqual(expect.arrayContaining([expect.stringMatching(new RegExp(`^${GLIDER}-`))]));
  });
});
