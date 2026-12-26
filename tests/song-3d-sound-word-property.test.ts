/**
 * Seeded property and time-slicing tests for Sound a Word across `learn-1`..`learn-8` (SS1.05;
 * spec: "Sound a Word (the learning world)", "Pausing, leaving and turning", "Sound, light and
 * access", Testing Decisions 8, 10, 11 and 12).
 *
 * Drives all eight Sound a Word levels with random right/out-of-order taps, wrong picture picks,
 * `hear-word`, `show`, Helper (start and switched from Pause), Pause, screen turns (including
 * during the picture screen and under Pause), and screen reader toggled on and off (including
 * mid-rest). Slices time several ways and checks:
 * - every reachable state passes `validSong3DState`;
 * - every round ends identically (state, word state, result, and events) however time is sliced;
 * - Pause and turning never corrupt credit, score (130), slips (0), shortFrom (null), or 3 stars.
 */
import { describe, expect, it } from 'vitest';
import {
  song3DReduce, song3DResult, type Song3DEngine, type Song3DEvent, type Song3DInput,
} from '../src/arcade/games/shell-song/song/engine';
import { song3DLevels } from '../src/arcade/games/shell-song/song/levels3d';
import {
  SONG3D_WORD_HUD_AGAIN, SONG3D_WORD_HUD_PICK, createSong3DWordEngine, song3DWordBlendText,
  song3DWordChoicesOf, song3DWordFaded, song3DWordHighlighted, song3DWordHud, song3DWordLitPositions,
} from '../src/arcade/games/shell-song/song/soundWord';
import { validSong3DState, type Song3DState } from '../src/arcade/games/shell-song/song/state';
import { nextRandom } from '../src/arcade/types';

/** Synthetic distractor pool; level words come from `song3DLevels` at runtime, never copied into test source. */
const DISTRACTORS = ['zog', 'mip', 'vek', 'bup', 'dax', 'fom', 'gip', 'jex', 'kud', 'lav'] as const;
const LEARN_LEVELS = song3DLevels.filter(l => l.kind === 'word');

type Case = {
  readonly name: string;
  readonly word: string;
  readonly pool: readonly string[];
  readonly seed: number;
  readonly helper: boolean;
  readonly screenReader: boolean;
};

const CASES: Case[] = LEARN_LEVELS.flatMap((level, i) =>
  [false, true].flatMap(helper =>
    [false, true].map((screenReader, j): Case => ({
      name: `${level.id} Helper=${helper} SR=${screenReader}`,
      word: level.word!,
      pool: [level.word!, ...DISTRACTORS],
      seed: (0x5a0d + i * 97 + (helper ? 19 : 0) + j * 31) >>> 0,
      helper,
      screenReader,
    })),
  ),
);

function rng(seed: number) {
  let s = seed >>> 0;
  const next = () => {
    let r: number;
    [s, r] = nextRandom(s);
    return r;
  };
  return { next, int: (n: number) => Math.floor(next() * n), pick: <T,>(xs: readonly T[]) => xs[Math.floor(next() * xs.length)] };
}

function untilNext(e: Song3DEngine): number | null {
  const s = e.stage;
  if (s.kind === 'rest') return s.until - e.now;
  if (s.kind === 'play') return s.play.start + s.play.notes.length * s.play.pace.step - e.now;
  if (s.kind === 'prompt') return s.until - e.now;
  if (s.kind === 'ending' && s.until !== null) return s.until - e.now;
  return null;
}

type Entry = { readonly wait: number; readonly input: Song3DInput | null };

const EDGES = [0, 1, 29, 30, 31, 149, 150, 151, 229, 230, 231, 479, 480, 481, 499, 500, 999, 1000, 1199, 1200, 1799, 1800, 1899, 1900, 2379, 2380, 2399, 2400];

type Stats = {
  outOfOrder: number;
  oneLitClean: number;
  twoLitHelped: number;
  wrongPicture: number;
  hearWord: number;
  show: number;
  helperToggles: number;
  pauses: Record<string, number>;
  rotates: Record<string, number>;
  pausedRotates: number;
  readerToggles: number;
  readerMidRest: number;
  replays: number;
};

function emptyStats(): Stats {
  return {
    outOfOrder: 0, oneLitClean: 0, twoLitHelped: 0, wrongPicture: 0, hearWord: 0, show: 0,
    helperToggles: 0, pauses: {}, rotates: {}, pausedRotates: 0, readerToggles: 0, readerMidRest: 0, replays: 0,
  };
}

/** Draws a seeded script that exercises every Sound a Word feature and finishes the round. */
function drawScript(c: Case, salt: number, stats: Stats): Entry[] {
  const r = rng(c.seed ^ Math.imul(salt + 11, 0x85ebca6b));
  const entries: Entry[] = [];
  let e = createSong3DWordEngine(c.word, c.pool, c.seed, { helper: c.helper, screenReader: c.screenReader });
  let id = 1;
  let disturbances = 0;

  const apply = (wait: number, input: Song3DInput | null) => {
    entries.push({ wait, input });
    if (wait) e = song3DReduce(e, { type: 'step', ms: wait }).engine;
    if (input) e = song3DReduce(e, input).engine;
  };

  for (let guard = 0; guard < 240 && e.stage.kind !== 'ended'; guard++) {
    const roll = r.next();

    if (e.paused) {
      if (roll < 0.25) {
        stats.helperToggles++;
        apply(r.int(1000), { type: 'helper', on: !e.round.helper });
      } else if (roll < 0.45) {
        stats.pausedRotates++;
        apply(r.int(500), { type: 'rotate' });
      } else if (roll < 0.6) {
        stats.readerToggles++;
        apply(r.int(500), { type: 'screen-reader', on: !e.screenReader });
      } else {
        apply(r.int(1500), { type: 'resume' });
      }
      continue;
    }

    // Occasional screen-reader toggle, including mid-rest (must not mutate a running rest).
    if (disturbances < 16 && roll < 0.06) {
      const w = e.stage.kind === 'rest' ? Math.min(r.int(400), Math.max(0, e.stage.until - e.now - 1)) : r.int(300);
      if (e.stage.kind === 'rest') stats.readerMidRest++;
      stats.readerToggles++;
      disturbances++;
      apply(w, { type: 'screen-reader', on: !e.screenReader });
      continue;
    }

    // Occasional Pause or Rotate across every stage (bounded so the round always finishes).
    if (disturbances < 16 && roll < 0.14) {
      const w = r.pick([0, r.int(500), r.pick(EDGES)]);
      const pre = w ? song3DReduce(e, { type: 'step', ms: w }).engine : e;
      if (pre.stage.kind !== 'ended') {
        disturbances++;
        if (r.next() < 0.5) {
          stats.pauses[pre.stage.kind] = (stats.pauses[pre.stage.kind] ?? 0) + 1;
          apply(w, { type: 'pause' });
        } else {
          stats.rotates[pre.stage.kind] = (stats.rotates[pre.stage.kind] ?? 0) + 1;
          apply(w, { type: 'rotate' });
        }
        continue;
      }
    }

    if (e.stage.kind === 'rest' || e.stage.kind === 'play' || e.stage.kind === 'prompt' || e.stage.kind === 'ending') {
      const left = untilNext(e) ?? 100;
      const chunk = disturbances < 16 && left > 50 && r.next() < 0.3 ? 1 + r.int(left - 1) : left;
      apply(chunk, null);
      continue;
    }

    if (e.stage.kind === 'turn') {
      const expected = e.round.pattern[e.round.cursor];
      if (disturbances < 14 && roll < 0.22) {
        stats.replays++;
        disturbances++;
        apply(r.int(300), { type: 'replay' });
        continue;
      }
      if (disturbances < 14 && roll < 0.42) {
        const wrong = (expected + 1 + r.int(2)) % 3;
        stats.outOfOrder++;
        disturbances++;
        const finger = id++;
        apply(r.int(300), { type: 'down', touches: [{ id: finger, shell: wrong }] });
        if (r.next() < 0.5) apply(10 + r.int(120), { type: 'up', ids: [finger] });
        continue;
      }
      const finger = id++;
      apply(r.int(300), { type: 'down', touches: [{ id: finger, shell: expected }] });
      apply(30 + r.int(200), { type: 'up', ids: [finger] });
      continue;
    }

    if (e.stage.kind === 'picture') {
      const unfadedWrong = song3DWordChoicesOf(e).filter(w => w !== c.word && !song3DWordFaded(e).includes(w));
      if (unfadedWrong.length && roll < 0.38) {
        stats.wrongPicture++;
        apply(r.int(300), { type: 'picture', word: r.pick(unfadedWrong) });
        continue;
      }
      if (roll < 0.54) {
        stats.hearWord++;
        apply(r.int(300), { type: 'hear-word' });
        continue;
      }
      if (roll < 0.68) {
        stats.show++;
        apply(r.int(300), { type: 'show' });
        continue;
      }
      apply(r.int(300), { type: 'picture', word: c.word });
      continue;
    }
  }

  // Ensure every script reaches the end if budget hit mid-ending.
  if (e.paused) apply(0, { type: 'resume' });
  while (e.stage.kind !== 'ended') {
    const next = untilNext(e);
    if (next !== null) {
      apply(next, null);
    } else if (e.stage.kind === 'turn') {
      const finger = id++;
      apply(50, { type: 'down', touches: [{ id: finger, shell: e.round.pattern[e.round.cursor] }] });
      apply(60, { type: 'up', ids: [finger] });
    } else if (e.stage.kind === 'picture') {
      apply(50, { type: 'picture', word: c.word });
    } else {
      break;
    }
  }

  if (song3DWordLitPositions(e).length === 1 && !e.round.helped) stats.oneLitClean++;
  if (song3DWordLitPositions(e).length >= 2 && e.round.helped) stats.twoLitHelped++;
  return entries;
}

type ReplayResult = {
  readonly engine: Song3DEngine;
  readonly events: readonly Song3DEvent[];
  readonly invalid: readonly string[];
  readonly broken: readonly string[];
};

/** Replays a script, cutting each `wait` using `slice`, checking `validSong3DState` and invariants on every step. */
function replay(c: Case, script: readonly Entry[], slice: (wait: number, at: number) => number[]): ReplayResult {
  let e = createSong3DWordEngine(c.word, c.pool, c.seed, { helper: c.helper, screenReader: c.screenReader });
  const events: Song3DEvent[] = [];
  const invalid: string[] = [];
  const broken: string[] = [];
  const seen = new WeakSet<Song3DState>();

  let expectedHud: string | null = null;
  const trackHud = (evs: readonly Song3DEvent[]) => {
    for (const ev of evs) {
      if (ev.kind === 'picture') expectedHud = SONG3D_WORD_HUD_PICK;
      else if (ev.kind === 'picture-fade') expectedHud = SONG3D_WORD_HUD_AGAIN;
      else if (ev.kind === 'show') expectedHud = song3DWordBlendText(c.word);
    }
  };

  const check = (label: string) => {
    if (!seen.has(e.round)) {
      seen.add(e.round);
      if (!validSong3DState(e.round)) invalid.push(`${c.name} ${label}: ${JSON.stringify(e.round)}`);
      if (e.round.slips !== 0) broken.push(`${c.name} ${label}: slips=${e.round.slips}`);
      if (e.round.shortFrom !== null) broken.push(`${c.name} ${label}: shortFrom=${e.round.shortFrom}`);
      if (e.round.lives !== null) broken.push(`${c.name} ${label}: lives non-null`);
    }
    if (e.word) {
      if (song3DWordHud(e) !== expectedHud) {
        broken.push(`${c.name} ${label}: hud=${song3DWordHud(e)} want=${expectedHud}`);
      }
      if (e.word.shown) {
        if (song3DWordHighlighted(e) !== c.word) {
          broken.push(`${c.name} ${label}: show highlight invariant failed`);
        }
      } else {
        if (song3DWordHighlighted(e) !== null || song3DWordHud(e) === song3DWordBlendText(c.word)) {
          broken.push(`${c.name} ${label}: highlight/blend leaked without show`);
        }
      }
      if (e.word.litPositions.length >= 2 && !e.round.helped) broken.push(`${c.name} ${label}: >=2 lit positions without helped`);
    }
  };

  check('init');
  for (const entry of script) {
    if (entry.wait > 0) {
      const cuts = slice(entry.wait, e.now);
      for (const ms of cuts) {
        const prev = e;
        const r = song3DReduce(e, { type: 'step', ms });
        e = r.engine;
        events.push(...r.events);
        trackHud(r.events);
        if (prev.paused && r.events.length) broken.push(`${c.name}: events while paused`);
        check(`step(${ms})`);
      }
    }
    if (entry.input) {
      const prev = e;
      const r = song3DReduce(e, entry.input);
      e = r.engine;
      events.push(...r.events);
      trackHud(r.events);
      // Turning screen reader mid-rest must never mutate the running rest's end time.
      if (entry.input.type === 'screen-reader' && prev.stage.kind === 'rest' && e.stage.kind === 'rest' && e.stage.until !== prev.stage.until) {
        broken.push(`${c.name}: screen-reader mutated running rest`);
      }
      // Turning during picture screen must emit nothing and keep faded pictures faded.
      if (entry.input.type === 'rotate' && prev.stage.kind === 'picture') {
        if (r.events.length || JSON.stringify(song3DWordFaded(e)) !== JSON.stringify(song3DWordFaded(prev))) {
          broken.push(`${c.name}: rotate disturbed picture screen`);
        }
      }
      // Rotating while paused must emit nothing under the sheet.
      if (entry.input.type === 'rotate' && prev.paused && r.events.length) {
        broken.push(`${c.name}: rotate emitted under Pause`);
      }
      check(entry.input.type);
    }
  }
  return { engine: e, events, invalid, broken };
}

/** Cuts `wait` at every event timestamp and 1 ms either side. */
function edgeSlice(wait: number, at: number, eventTimes: readonly number[]): number[] {
  const marks = new Set<number>([0, wait]);
  for (const t of eventTimes) {
    const rel = t - at;
    for (const d of [-1, 0, 1]) if (rel + d > 0 && rel + d < wait) marks.add(rel + d);
  }
  const sorted = [...marks].sort((a, b) => a - b);
  return sorted.slice(1).map((m, i) => m - sorted[i]);
}

function fixedSlice(wait: number, chunk: number): number[] {
  const out: number[] = [];
  let left = wait;
  while (left > 0) {
    const step = Math.min(chunk, left);
    out.push(step);
    left -= step;
  }
  return out;
}

function randomSlice(wait: number, seed: number): number[] {
  const r = rng(seed);
  const out: number[] = [];
  let left = wait;
  while (left > 0) {
    const step = left <= 3 ? left : 1 + r.int(Math.min(left, 250));
    out.push(step);
    left -= step;
  }
  return out;
}

describe('Sound a Word seeded property and time-slicing across learn-1..learn-8', () => {
  it('reaches only valid states, ends identically across four time slicings, and covers every feature', () => {
    expect(LEARN_LEVELS).toHaveLength(8);
    const stats = emptyStats();
    const invalid: string[] = [];
    const broken: string[] = [];
    const mismatched: string[] = [];
    const unfinished: string[] = [];

    CASES.forEach((c, idx) => {
      const script = drawScript(c, idx, stats);
      const whole = replay(c, script, w => [w]);
      invalid.push(...whole.invalid);
      broken.push(...whole.broken);

      if (whole.engine.stage.kind !== 'ended') {
        unfinished.push(c.name);
      } else {
        const res = song3DResult(whole.engine);
        if (!res || !res.cleared || res.stars !== 3 || res.score !== 130) {
          broken.push(`${c.name}: unexpected result ${JSON.stringify(res)}`);
        }
      }

      const eventTimes = [...new Set(whole.events.map(ev => ev.at))];
      const slicers: [string, (w: number, at: number) => number[]][] = [
        ['edges ±1 ms', (w, at) => edgeSlice(w, at, eventTimes)],
        ['fixed 37 ms', w => fixedSlice(w, 37)],
        ['random cuts', (w, at) => randomSlice(w, c.seed ^ at ^ idx)],
      ];

      for (const [label, slicer] of slicers) {
        const sliced = replay(c, script, slicer);
        invalid.push(...sliced.invalid);
        broken.push(...sliced.broken);
        if (
          JSON.stringify(sliced.engine) !== JSON.stringify(whole.engine) ||
          JSON.stringify(sliced.events) !== JSON.stringify(whole.events)
        ) {
          mismatched.push(`${c.name} (${label})`);
        }
      }
    });

    expect(invalid).toEqual([]);
    expect(broken).toEqual([]);
    expect(unfinished).toEqual([]);
    expect(mismatched).toEqual([]);

    // Prove the seeded suite actually exercised every branch rather than skipping them.
    expect(stats.outOfOrder).toBeGreaterThan(0);
    expect(stats.twoLitHelped).toBeGreaterThan(0);
    expect(stats.wrongPicture).toBeGreaterThan(0);
    expect(stats.hearWord).toBeGreaterThan(0);
    expect(stats.show).toBeGreaterThan(0);
    expect(stats.helperToggles).toBeGreaterThan(0);
    expect(stats.pausedRotates).toBeGreaterThan(0);
    expect(stats.readerToggles).toBeGreaterThan(0);
    expect(stats.readerMidRest).toBeGreaterThan(0);
    expect(stats.replays).toBeGreaterThan(0);
    expect(stats.rotates.picture ?? 0).toBeGreaterThan(0);
    expect(stats.pauses.picture ?? 0).toBeGreaterThan(0);
    expect(stats.pauses.play ?? 0).toBeGreaterThan(0);
    expect(stats.pauses.turn ?? 0).toBeGreaterThan(0);
  });

  it('guarantees one lit position with no other help keeps helped: false across all learn-1..learn-8', () => {
    for (const level of LEARN_LEVELS) {
      const word = level.word!;
      const pool = [word, ...DISTRACTORS];
      let e = createSong3DWordEngine(word, pool, 1234);
      // Advance through opening + 3 sounds = 12,000 ms to turn.
      e = song3DReduce(e, { type: 'step', ms: 12000 }).engine;
      // Two out-of-order taps on position 0 -> still 1 distinct position -> helped false.
      e = song3DReduce(e, { type: 'down', touches: [{ id: 1, shell: 1 }] }).engine;
      e = song3DReduce(e, { type: 'step', ms: 2380 }).engine;
      e = song3DReduce(e, { type: 'down', touches: [{ id: 2, shell: 2 }] }).engine;
      e = song3DReduce(e, { type: 'step', ms: 2380 }).engine;
      expect(song3DWordLitPositions(e), level.id).toEqual([0]);
      expect(e.round.helped, level.id).toBe(false);
      // Tap 0, 1, 2 cleanly, pick the right picture, and finish.
      for (const s of [0, 1, 2]) {
        e = song3DReduce(e, { type: 'down', touches: [{ id: 10 + s, shell: s }] }).engine;
        e = song3DReduce(e, { type: 'step', ms: 60 }).engine;
        e = song3DReduce(e, { type: 'up', ids: [10 + s] }).engine;
        e = song3DReduce(e, { type: 'step', ms: 200 }).engine;
      }
      e = song3DReduce(e, { type: 'picture', word }).engine;
      e = song3DReduce(e, { type: 'step', ms: 1200 }).engine;
      expect(validSong3DState(e.round), level.id).toBe(true);
      expect(song3DResult(e), level.id).toEqual({
        cleared: true, outcome: 'cleared', stars: 3, score: 130, helped: false, facts: { replays: 0 },
      });
    }
  });
});
