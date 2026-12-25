/**
 * splash p1.17 (issue #485): how close each of Fruit Splash's sounds can come to itself, worked out from the real tosses
 * of every round a level or Free Play can serve, and the voices that closeness needs, so a sound that comes again
 * before its last copy has finished still starts at once (within 50 ms; tests/splash-sound-files.test.tsx plays these
 * gaps through the real arcade player).
 *
 * Every W1 level's served seeds and every run of three Free Play stretches that can follow each other, each object
 * flying its longer way (Helper's or not), so a Helper switch at any moment is covered. A sound plays at most once a
 * frame (play/sounds.ts), so it can come again only as often as new moments come:
 *
 * - a slice needs a fruit, so no more slices come inside a window than fruit can be cut in it;
 * - a big splash needs two fruit of its own, and closes at most 0.6 s after the first of its last two
 *   (`2 * CHAIN_TICKS + 1`: up to 0.3 s between them, then up to 0.3 s more);
 * - a puffer's puff needs a puffer fish; a toss splash needs a toss.
 *
 * A voice is busy for its clip and then its rewind (REWIND_SECONDS: the player's 50 ms status poll, then its seek).
 *
 * Planted faults (each fails a test here): the slice given two voices (`paired`); the big splash and Flip's cheer put
 * back on `paired` (two voices); a slice clip longer than 0.7 s; the chain's span counted once (`CHAIN_TICKS + 1`).
 */
import { describe, expect, it } from 'vitest';
import { tossFlown } from '../src/arcade/games/fruit-splash/splash/arc';
import { splashLevels } from '../src/arcade/games/fruit-splash/splash/levels';
import { freeLibrary, laidEnd, STEP_RUNS } from '../src/arcade/games/fruit-splash/splash/stretches';
import { roundPlan, type Toss } from '../src/arcade/games/fruit-splash/splash/tosses';
import { CHAIN_TICKS, TICKS_PER_SECOND } from '../src/arcade/games/fruit-splash/splash/tuning';
import { CLIP_SECONDS } from '../src/arcade/games/fruit-splash/play/soundBank';
import { BIG_SPLASH_TONE, CHEER_TONE, PUFF_TONE, SLICE_TONE, SPLASH_FAST, SPLASH_PAIRED, SPLASH_TONES, TOSS_TONE } from '../src/arcade/games/fruit-splash/play/sounds';

/** How long a voice stays busy after its clip ends: the player's 50 ms status poll and its rewind, with room. */
const REWIND_SECONDS = 0.1;
const busy = (clip: keyof typeof CLIP_SECONDS) => CLIP_SECONDS[clip] + REWIND_SECONDS;
const ticks = (seconds: number) => Math.ceil(seconds * TICKS_PER_SECOND);

type Flight = { kind: string; toss: number; launch: number; land: number };
/** A plan's objects, each flying its longer way, Helper's or not. */
const flights = (plan: readonly Toss[]): Flight[] => plan.flatMap((t, i) => {
  const off = tossFlown(t.objects, false, i), on = tossFlown(t.objects, true, i);
  return off.map(o => ({ kind: o.kind, toss: i, launch: o.launch, land: Math.max(o.land, on.find(p => p.id === o.id)?.land ?? o.land) }));
});
const rounds: Flight[][] = [
  ...splashLevels.flatMap(level => level.seeds.map(seed => flights(roundPlan(level, seed)))),
  ...STEP_RUNS.flatMap(run => {
    const [a, b, c] = run.map(step => freeLibrary(step));
    return a.flatMap(x => b.flatMap(y => c.map(z => flights(laidEnd([x, y, z])))));
  }),
];
/** The most objects of a kind that can be cut inside any window of `width` ticks: alive at some tick of it. */
function mostWithin(width: number, kind: string): number {
  let most = 0;
  for (const round of rounds) {
    const xs = round.filter(o => o.kind === kind);
    for (const a of xs) {
      const from = a.land - 1;
      most = Math.max(most, xs.filter(b => b.launch <= from + width - 1 && b.land - 1 >= from).length);
    }
  }
  return most;
}
/** The shortest time between two tosses, in ticks. */
function closestTosses(): number {
  let closest = Infinity;
  for (const round of rounds) {
    const starts = [...new Set(round.map(o => o.toss))].map(t => Math.min(...round.filter(o => o.toss === t).map(o => o.launch))).sort((x, y) => x - y);
    for (let i = 1; i < starts.length; i++) closest = Math.min(closest, starts[i] - starts[i - 1]);
  }
  return closest;
}
/** The most fruit any served round lets be cut inside a big-splash clip, its rewind and two chain gaps (1.3 s). */
const FRUIT_IN_BIG_WINDOW = 6;
const voices = (tone: string) => (SPLASH_FAST.includes(tone) ? 4 : SPLASH_PAIRED.includes(tone) ? 2 : 1);

describe('how close each sound comes to itself, over every round that can be served', () => {
  it('covers every W1 seed and every Free Play run', () => {
    expect(rounds.length).toBe(splashLevels.length * 8 + STEP_RUNS.length * 6 ** 3);
  });

  it('a slice: at most 4 fruit inside any 0.8 s, so four voices start each one while a slice clip and its rewind last', () => {
    expect(busy('slice')).toBeLessThanOrEqual(0.8);
    expect(mostWithin(ticks(0.8), 'fruit')).toBeLessThanOrEqual(4);
    expect(voices(SLICE_TONE)).toBe(4);
  });

  it('a big splash and Flip\'s cheer: at most 3 inside a clip and its rewind, so four voices each', () => {
    const window = Math.max(busy('big'), busy('cheer'));
    expect(window).toBeLessThanOrEqual(0.7);
    // Each big splash's last two fruit are its own. The first of them is cut up to CHAIN_TICKS before the second, and the
    // chain closes up to CHAIN_TICKS + 1 after that, so those fruit of every big splash that closes inside the window are
    // cut inside it widened by 2 * CHAIN_TICKS + 1. However many fingers cut them, that many fruit bound them.
    expect(CHAIN_TICKS).toBe(72);
    const fruit = mostWithin(ticks(window) + 2 * CHAIN_TICKS + 1, 'fruit');
    expect(fruit).toBe(FRUIT_IN_BIG_WINDOW);
    expect(Math.floor(fruit / 2)).toBe(3);
    expect(Math.floor(fruit / 2)).toBeLessThanOrEqual(voices(BIG_SPLASH_TONE));
    expect([voices(BIG_SPLASH_TONE), voices(CHEER_TONE)]).toEqual([4, 4]);
  });

  it('a puffer\'s puff and a toss splash never come again inside their clip, so one voice each', () => {
    expect(mostWithin(ticks(busy('puff')), 'puffer')).toBe(1);
    expect(closestTosses()).toBeGreaterThanOrEqual(ticks(1.8));
    expect(closestTosses() / TICKS_PER_SECOND).toBeGreaterThan(busy('toss'));
    expect([voices(PUFF_TONE), voices(TOSS_TONE)]).toEqual([1, 1]);
  });

  it('only the bank\'s own keys have more than one voice, and none has both lists', () => {
    for (const tone of [...SPLASH_FAST, ...SPLASH_PAIRED]) expect(SPLASH_TONES as readonly string[]).toContain(tone);
    expect(SPLASH_FAST.filter(t => SPLASH_PAIRED.includes(t))).toEqual([]);
  });
});
