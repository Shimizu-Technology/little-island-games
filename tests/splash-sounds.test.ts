/**
 * splash p1.17 (issue #485): Fruit Splash's own sounds, each on its event and only then. Rounds are played frame by
 * frame the way the board plays them (play/run.ts): a frame applies the touches waiting for it, then steps time, then
 * plays its sounds (play/sounds.ts `splashTones`). What each frame should play is worked out here from the engine's own
 * events and the round's tosses, not from the counters the sounds read:
 *
 * - a toss splash in the frame whose step reaches a toss's first launch tick;
 * - a slice in the frame whose touches split a fruit, the split judged on that frame's starting tick and heard within
 *   50 ms of it, the same splits on the same ticks however time is cut;
 * - a puffer's puff, and a big splash with Flip's cheer (one `bigSplash` event);
 * - nothing of its own at the round's end: the result card opens in that same frame, 0 ms later, and the arcade
 *   screen's shared result chime is the round's end;
 * - nothing for a miss or a swipe through empty water.
 *
 * The clips themselves start at once, last what the bank says, and are plain PCM, the same bytes on every run.
 *
 * Planted faults (each fails a test here): a slice sound on a miss (`missed` read as `sliced`); no cheer with a big
 * splash; no toss splash; no puffer puff; a sound on the frames after the round ends (a cut read from a finished
 * round's counters); a slice clip with 10 ms of silence before it. The board playing a frame's sounds before stepping it (a slice
 * heard a frame late) fails tests/splash-motion.test.tsx.
 */
import { describe, expect, it } from 'vitest';
import { objectAt, type SplashObject } from '../src/arcade/games/fruit-splash/splash/arc';
import { createSplash, splashReduce, splashStep, type SplashEvent, type SplashState } from '../src/arcade/games/fruit-splash/splash/engine';
import { splashLevel } from '../src/arcade/games/fruit-splash/splash/levels';
import { TICKS_PER_SECOND } from '../src/arcade/games/fruit-splash/splash/tuning';
import { BIG_NOTES, CLIP_SECONDS, clipWav, renderClip, SAMPLE_RATE, SPLASH_CLIPS } from '../src/arcade/games/fruit-splash/play/soundBank';
import { BIG_SPLASH_TONE, CHEER_TONE, PUFF_TONE, SLICE_LATE_MS, SLICE_TONE, SPLASH_TONES, splashTones, TOSS_TONE } from '../src/arcade/games/fruit-splash/play/sounds';
import { down, fixed, move, nextRandom, TICK, tossesOf, up, type Cue, type Cutter } from './fixtures/splash';

/** Frames of uneven length, from 1/240 s up to 1/20 s, from a seed. */
function uneven(seed: number): Cutter {
  let rng = seed;
  return left => {
    let u: number;
    [rng, u] = nextRandom(rng);
    return Math.min(left, 1 / 240 + u * (1 / 20 - 1 / 240));
  };
}

type Frame = { start: number; end: number; dt: number; tones: string[]; before: SplashState; after: SplashState };
/**
 * A round played frame by frame as the board plays it: each frame applies the touches due by its starting tick, then
 * steps, never past the next touch, then plays its sounds.
 */
function frames(start: SplashState, cues: readonly Cue[], cut: Cutter, until = 2 ** 30): { frames: Frame[]; last: SplashState } {
  const due = [...cues].sort((a, b) => a.tick - b.tick), out: Frame[] = [];
  let s = start, next = 0;
  while (s.phase === 'play' && s.tick < until) {
    const before = s, from = s.tick;
    while (next < due.length && due[next].tick <= s.tick) s = splashReduce(s, due[next++].input);
    let dt = 0;
    if (s.phase === 'play') {
      const stop = Math.min(next < due.length ? due[next].tick : Infinity, until);
      dt = cut((stop - s.tick) / TICKS_PER_SECOND - s.carry);
      s = splashStep(s, TICK, dt);
    }
    out.push({ start: from, end: s.tick, dt, tones: [...splashTones(before, s)], before, after: s });
  }
  return { frames: out, last: s };
}

const key = (e: SplashEvent) => (e.kind === 'bigSplash' ? `${e.kind}:${e.tick}:${e.finger}:${e.swipe}` : `${e.kind}:${e.tick}:${e.id}`);
/** The events a frame raised: those in its end state that were not in its start state. */
const fresh = (f: Frame) => { const seen = new Set(f.before.events.map(key)); return f.after.events.filter(e => !seen.has(key(e))); };
const at = (o: SplashObject, tick: number) => objectAt(o, tick);
/** Each toss's leaving tick: its first fruit's launch. */
const tossStarts = (launched: readonly SplashObject[]) => { const first = new Map<number, number>(); for (const o of launched) first.set(o.toss, Math.min(first.get(o.toss) ?? Infinity, o.launch)); return [...first.values()]; };
const apexOf = (o: SplashObject) => o.launch + Math.round((o.vy / o.pull) * TICKS_PER_SECOND);

/** Through a fruit's centre, from 0.3 H to its left to 0.3 H to its right, on finger `id`, around tick `t`. */
function sliceOne(o: SplashObject, id: number, t = apexOf(o)): Cue[] {
  const a = at(o, t);
  return [{ tick: t - 4, input: down(id, a.x - 0.3, a.y) }, { tick: t, input: move(id, a.x, a.y) }, { tick: t + 4, input: move(id, at(o, t + 4).x + 0.3, a.y) }, { tick: t + 8, input: up(id) }];
}
/** Through both fruit of a toss in one swipe, centre to centre 4 ticks apart, then lifts: a chain of 2. */
function sliceTwo(pair: readonly SplashObject[], id: number): Cue[] {
  const t = Math.max(...pair.map(apexOf)), [l, r] = [...pair].sort((p, q) => at(p, t).x - at(q, t).x);
  const a = at(l, t), b = at(r, t + 4);
  return [{ tick: t - 4, input: down(id, a.x - 0.3, a.y) }, { tick: t, input: move(id, a.x, a.y) }, { tick: t + 4, input: move(id, b.x, b.y) },
    { tick: t + 8, input: move(id, b.x + 0.3, b.y) }, { tick: t + 12, input: up(id) }];
}

/**
 * W1-4 (two-fruit tosses): both fruit of each two-fruit toss in one swipe, every other single fruit sliced and the rest
 * missed, and a swipe through empty water before the first toss.
 */
function w1Script(start: SplashState): { cues: Cue[]; tossTicks: number[] } {
  const launched = tossesOf(start), byToss = new Map<number, SplashObject[]>();
  for (const o of launched) byToss.set(o.toss, [...(byToss.get(o.toss) ?? []), o]);
  const cues: Cue[] = [{ tick: 100, input: down(1, -0.4, 0.5) }, { tick: 104, input: move(1, 0, 0.5) }, { tick: 108, input: move(1, 0.4, 0.5) }, { tick: 112, input: up(1) }];
  let id = 10, singles = 0;
  for (const toss of byToss.values()) {
    if (toss.length === 2) cues.push(...sliceTwo(toss, id++));
    else if (singles++ % 2 === 0) cues.push(...sliceOne(toss[0], id++));
  }
  return { cues, tossTicks: tossStarts(launched) };
}

/** Checks every frame plays exactly what its events and tosses say, and returns the split ticks. */
function checkFrames(run: { frames: Frame[]; last: SplashState }, tossTicks: readonly number[]) {
  const splits: number[] = [];
  let slices = 0, bigs = 0, puffs = 0;
  for (const f of run.frames) {
    const raised = fresh(f), want: string[] = [];
    if (tossTicks.some(t => t > f.start && t <= f.end)) want.push(TOSS_TONE);
    const split = raised.filter(e => e.kind === 'split');
    if (split.length) {
      want.push(SLICE_TONE);
      for (const e of split) {
        // Judged on the frame's starting tick, as its touches apply, and heard by the frame's end.
        expect(e.tick).toBe(f.start);
        expect(((f.end - e.tick) / TICKS_PER_SECOND) * 1000).toBeLessThanOrEqual(50);
        splits.push(e.tick);
      }
      slices += split.length;
    }
    if (raised.some(e => e.kind === 'puff')) want.push(PUFF_TONE);
    puffs += raised.filter(e => e.kind === 'puff').length;
    if (raised.some(e => e.kind === 'bigSplash')) want.push(BIG_SPLASH_TONE, CHEER_TONE);
    bigs += raised.filter(e => e.kind === 'bigSplash').length;
    expect(f.tones, `frame from tick ${f.start}`).toEqual(want);
  }
  // Every split, puff and big splash of the round was heard in its frame.
  expect([slices, puffs, bigs]).toEqual([run.last.sliced, run.last.puffed, run.last.bigSplashes]);
  return splits;
}

describe('each sound plays on its event, and only then', () => {
  const start = createSplash(splashLevel('w1-4'), splashLevel('w1-4').seeds[0], false);
  const script = w1Script(start);
  const played = frames(start, script.cues, uneven(11));

  it('the issue\'s number: a slice is heard within 50 ms of its cut', () => {
    expect(SLICE_LATE_MS).toBe(50);
    expect(played.frames.every(f => f.dt <= 1 / 20)).toBe(true);
  });

  it('a toss splash per toss, a slice per frame that splits fruit, a big splash with Flip\'s cheer; the end, misses and an empty swipe give none', () => {
    checkFrames(played, script.tossTicks);
    const s = played.last;
    expect(s.phase).toBe('done');
    expect(s.bigSplashes).toBeGreaterThan(0);
    expect(s.missed).toBeGreaterThan(2);
    expect(s.sliced).toBeGreaterThan(s.bigSplashes * 2);
    const count = (tone: string) => played.frames.filter(f => f.tones.includes(tone)).length;
    expect(count(TOSS_TONE)).toBe(s.tossed);
    expect(count(BIG_SPLASH_TONE)).toBe(s.bigSplashes);
    expect(count(CHEER_TONE)).toBe(s.bigSplashes);
    // The round's last frame, in which the result card opens, plays nothing for the end itself.
    const last = played.frames[played.frames.length - 1];
    expect(last.after.phase).toBe('done');
    expect(last.tones.filter(t => t !== TOSS_TONE && t !== SLICE_TONE && t !== BIG_SPLASH_TONE && t !== CHEER_TONE && t !== PUFF_TONE)).toEqual([]);
    // The board keeps drawing after the end: those frames play nothing more.
    expect(splashTones(s, s)).toEqual([]);
    // The swipe through empty water before the first toss: its frames play nothing.
    expect(played.frames.filter(f => f.start >= 100 && f.start <= 112).flatMap(f => f.tones)).toEqual([]);
    // A frame with only misses plays nothing but a toss splash that left in it.
    for (const f of played.frames) if (f.after.missed > f.before.missed && f.after.sliced === f.before.sliced) expect(f.tones.filter(t => t !== TOSS_TONE)).toEqual([]);
  });

  it('the slices fall on the same judged ticks however time is cut: 1/60, 1/144 and uneven steps', () => {
    const ticks = [fixed(1 / 60), fixed(1 / 144), uneven(3), uneven(29)].map(cut => checkFrames(frames(start, script.cues, cut), script.tossTicks));
    expect(ticks[0].length).toBeGreaterThan(10);
    for (const t of ticks) expect(t).toEqual(ticks[0]);
  });

  it('Free Play: a puffer fish sliced puffs, and Finish plays nothing of its own', () => {
    const free = createSplash('endless', 4, false), launched = tossesOf(free, 45 * TICKS_PER_SECOND);
    const puffer = launched.find(o => o.kind === 'puffer')!;
    expect(puffer).toBeDefined();
    const fruit = launched.filter(o => o.kind === 'fruit' && Math.abs(apexOf(o) - apexOf(puffer)) > 60).slice(0, 6);
    const cues = [...sliceOne(puffer, 1), ...fruit.flatMap((o, i) => sliceOne(o, 2 + i)), { tick: 45 * TICKS_PER_SECOND, input: { type: 'finish' } } as Cue];
    const tossTicks = tossStarts(launched);
    const run = frames(free, cues, uneven(7));
    checkFrames(run, tossTicks);
    expect(run.last.puffed).toBe(1);
    expect(run.last.phase).toBe('done');
    expect(run.frames.filter(f => f.tones.includes(PUFF_TONE))).toHaveLength(1);
    expect(run.frames[run.frames.length - 1].tones).toEqual([]);
  });
});

describe('the clips', () => {
  it('five clips, each with its own key, no round-end clip, the coconut crack, starfruit chime and wind still to come with their worlds', () => {
    expect([...SPLASH_CLIPS]).toEqual(['toss', 'slice', 'big', 'puff', 'cheer']);
    expect([...SPLASH_TONES]).toEqual(['splash-toss', 'splash-slice', 'splash-big', 'splash-puff', 'splash-cheer']);
    expect([...BIG_NOTES]).toEqual([783.99, 1046.5, 1318.51]);
  });

  it('each is plain 16-bit mono PCM at 22,050 Hz, its bank\'s length, the same bytes on every run, peaking at 0.7', () => {
    for (const clip of SPLASH_CLIPS) {
      const bytes = clipWav(clip), view = new DataView(bytes.buffer);
      const text = (from: number, n: number) => String.fromCharCode(...bytes.slice(from, from + n));
      expect([text(0, 4), text(8, 4), text(12, 4), text(36, 4)], clip).toEqual(['RIFF', 'WAVE', 'fmt ', 'data']);
      expect([view.getUint16(20, true), view.getUint16(22, true), view.getUint32(24, true), view.getUint16(34, true)], clip).toEqual([1, 1, SAMPLE_RATE, 16]);
      expect(view.getUint32(40, true), clip).toBe(Math.round(CLIP_SECONDS[clip] * SAMPLE_RATE) * 2);
      expect(Buffer.from(clipWav(clip)).equals(Buffer.from(bytes)), clip).toBe(true);
      const samples = renderClip(clip);
      expect(Math.max(...samples.map(Math.abs)), clip).toBeCloseTo(0.7, 6);
      expect(Math.abs(samples[samples.length - 1]), clip).toBe(0);
      // Sound from the first 10 ms on: no clip waits in silence.
      expect(Math.max(...samples.slice(0, Math.round(0.01 * SAMPLE_RATE)).map(Math.abs)), clip).toBeGreaterThan(0.007);
    }
  });

  it('a slice is loud from its first 5 ms, so it is heard at once', () => {
    const samples = renderClip('slice');
    expect(Math.max(...samples.slice(0, Math.round(0.005 * SAMPLE_RATE)).map(Math.abs))).toBeGreaterThan(0.2);
  });
});
