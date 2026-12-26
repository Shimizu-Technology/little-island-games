/**
 * Seeded property tests for the pure 3D Shell Song engine, part 2 (SS1.04; spec: "Pausing, leaving and
 * turning", "Free Play", Testing Decisions 7, 10, 11 and 12).
 *
 * - **Pause and turning change nothing that counts.** A seeded child plays every level and Free Play,
 *   Helper off and on. What it taps depends only on where it is in the round (the song, the slips on
 *   it, its place, Replays so far, the guide), never on the clock, so it taps the same way however the
 *   round is interrupted. Each round is played plain, with Pause opened and closed at random moments
 *   in every phase, and with the screen turned on every song and at random moments. All three must end
 *   with the same round record and the same result.
 * - **Slicing.** SS1.03's slicing property, extended to Pause, resume, Helper switched on the Pause
 *   sheet, screen turns and Finish: seeded scripts are played as one step, as random cuts, and cut at
 *   every moment something happened and 1 ms either side; states and events must match.
 * - **The validator.** Every round record reached in every run passes `validSong3DState`.
 * - **The score.** A round combining Replay, slips, "In parts" and screen turns ends with exactly the
 *   score of the same songs played straight through.
 */
import { describe, expect, it } from 'vitest';
import {
  createSong3DEngine, song3DCanOpenParts, song3DReduce, song3DResult, type Song3DEngine, type Song3DEvent, type Song3DInput,
} from '../src/arcade/games/shell-song/song/engine';
import type { Song3DRules } from '../src/arcade/games/shell-song/song/generator';
import { song3DLevel, song3DLevels, song3DRules } from '../src/arcade/games/shell-song/song/levels3d';
import { validSong3DState, type Song3DState } from '../src/arcade/games/shell-song/song/state';
import { nextRandom } from '../src/arcade/types';
import { untilNext } from './helpers/song-3d-drive';

type Case = { readonly name: string; readonly rules: Song3DRules; readonly seed: number; readonly helper: boolean };
const PAUSE: Song3DInput = { type: 'pause' }, RESUME: Song3DInput = { type: 'resume' }, ROTATE: Song3DInput = { type: 'rotate' };

function rng(seed: number) {
  let s = seed >>> 0;
  const next = () => {
    let r: number;
    [s, r] = nextRandom(s);
    return r;
  };
  return { next, int: (n: number) => Math.floor(next() * n), pick: <T,>(xs: readonly T[]) => xs[Math.floor(next() * xs.length)] };
}
/** A number in [0, 1) that depends only on its arguments. */
function hash(...xs: number[]): number {
  let s = 0x811c9dc5;
  for (const x of xs) s = Math.imul(s ^ (x >>> 0), 16777619) >>> 0;
  return nextRandom(nextRandom(s)[0])[1];
}

/** Every level but Sound a Word's, and Free Play, Helper off and on. */
const CASES: Case[] = [...song3DLevels.filter(l => l.kind !== 'word'), 'endless' as const].flatMap((level, i) =>
  [false, true].flatMap(helper => (level === 'endless' ? [0x5eed + i, 0xf1ee, 0xc0ffee] : [0x5eed + i]).map((seed): Case => ({
    name: `${level === 'endless' ? 'endless' : level.id} Helper ${helper} seed ${seed}`, rules: song3DRules(level), seed, helper,
  }))),
);
/** Free Play's child stops with Finish once it reaches this song. */
const FINISH_AT = 9;

type Disturbance = 'plain' | 'pause' | 'rotate';
type Round = { readonly end: Song3DEngine; readonly invalid: string[]; readonly paused: Record<string, number>; readonly rotatedSongs: Set<number>; readonly reachedSongs: Set<number>; readonly inputs: number };

/**
 * A seeded child plays a whole round. With `pause`, Pause opens and closes at random moments; with
 * `rotate`, the screen turns at random moments and at least once on every song. Every round record
 * reached is checked.
 */
function playRound(c: Case, how: Disturbance, salt: number): Round {
  const r = rng(c.seed ^ Math.imul(salt + 1, 0x9e3779b1)), invalid: string[] = [], paused: Record<string, number> = {};
  const rotations = new Map<number, number>(), rotatedSongs = new Set<number>(), reachedSongs = new Set<number>();
  let e = createSong3DEngine(c.rules, c.seed, { helper: c.helper }), id = 1, inputs = 0;
  const seen = new WeakSet<Song3DState>();
  const apply = (input: Song3DInput) => {
    e = song3DReduce(e, input).engine;
    inputs++;
    reachedSongs.add(e.round.song);
    if (seen.has(e.round)) return;
    seen.add(e.round);
    if (!validSong3DState(e.round)) invalid.push(`${c.name} (${how}) at ${e.now} ms after ${input.type}: ${JSON.stringify(e.round)}`);
  };
  const ended = () => e.stage.kind === 'ended';
  /** Lets `ms` pass, interrupting it now and then. */
  const wait = (ms: number) => {
    let left = ms;
    while (left > 0) {
      const song = e.round.song, turned = rotations.get(song) ?? 0;
      const chance = how === 'pause' ? 0.25 : how === 'rotate' ? (turned === 0 ? 0.6 : turned < 3 ? 0.15 : 0) : 0;
      if (ended() || r.next() >= chance) {
        apply({ type: 'step', ms: left });
        return;
      }
      const cut = r.int(left + 1);
      apply({ type: 'step', ms: cut });
      left -= cut;
      if (ended()) return;
      if (how === 'pause') {
        paused[e.stage.kind] = (paused[e.stage.kind] ?? 0) + 1;
        apply(PAUSE);
        // While Pause is open the clock stands still: time passing changes nothing at all.
        const frozen = e, still = song3DReduce(e, { type: 'step', ms: 1 + r.int(5000) });
        if (still.engine !== frozen || still.events.length) invalid.push(`${c.name}: time ran while paused at ${e.now}`);
        if (e.note || e.touches.length) invalid.push(`${c.name}: a note or a finger survived Pause at ${e.now}`);
        // Now and then the screen turns under the sheet (once or twice): nothing happens until resume.
        if (r.next() < 0.35) {
          paused.turned = (paused.turned ?? 0) + 1;
          for (let k = r.next() < 0.3 ? 2 : 1; k > 0; k--) {
            const under = song3DReduce(e, ROTATE);
            if (under.events.length) invalid.push(`${c.name}: a turn under Pause sent ${under.events.map(ev => ev.kind).join()} at ${e.now}`);
            apply(ROTATE);
          }
        }
        apply(RESUME);
      } else {
        if (e.stage.kind !== 'ending') rotatedSongs.add(e.round.song);
        rotations.set(e.round.song, turned + 1);
        apply(ROTATE);
      }
    }
  };
  for (let guard = 0; guard < 3000 && e.stage.kind !== 'ended'; guard++) {
    if (e.stage.kind !== 'turn') {
      wait(untilNext(e) ?? 100);
      continue;
    }
    // What the child does depends only on where it is in the round.
    const round = e.round, at = [c.seed, round.song, e.songSlips, round.cursor, round.replays, e.guide ? 1 : 0];
    const choice = hash(...at, 1), wrongness = hash(...at, 2), hold = 20 + Math.floor(hash(...at, 3) * 400), gap = 40 + Math.floor(hash(...at, 4) * 300);
    const expected = round.pattern[round.cursor], other = (expected + 1 + Math.floor(hash(...at, 5) * (c.rules.shells - 1))) % c.rules.shells;
    if (c.rules.mode === 'free' && round.song >= FINISH_AT) {
      apply({ type: 'finish' });
      continue;
    }
    // Every song is turned at least once: if no random moment did it, the screen turns before the song's last tap.
    if (how === 'rotate' && !rotatedSongs.has(round.song) && round.cursor === round.pattern.length - 1) {
      rotatedSongs.add(round.song);
      rotations.set(round.song, (rotations.get(round.song) ?? 0) + 1);
      apply(ROTATE);
      continue;
    }
    if (choice < 0.03) {
      apply({ type: 'replay' });
      wait(gap);
      continue;
    }
    if (choice < 0.08 && song3DCanOpenParts(e)) {
      apply({ type: 'parts-open' });
      apply({ type: 'parts-play' });
      wait(1800);
      apply({ type: 'parts-next' });
      apply({ type: 'parts-play' });
      wait(1800);
      apply({ type: 'parts-close' });
      continue;
    }
    // With the guide on a wrong shell does nothing, so the child tries one now and then before the right one.
    if (e.guide && wrongness < 0.3) {
      apply({ type: 'down', touches: [{ id: id++, shell: other }] });
      wait(gap);
      if (e.stage.kind !== 'turn') continue;
    }
    const shell = !e.guide && wrongness < (c.rules.mode === 'free' ? 0.07 : 0.12) ? other : expected, finger = id++;
    apply({ type: 'down', touches: [{ id: finger, shell }] });
    wait(hold);
    apply({ type: 'up', ids: [finger] });
    wait(gap);
  }
  return { end: e, invalid, paused, rotatedSongs, reachedSongs, inputs };
}

describe('Pause and screen turns change nothing that counts', () => {
  it('a round paused at random moments in every phase, with turns under the sheet, ends exactly as the same round played without Pause or turns', () => {
    const invalid: string[] = [], differ: string[] = [], unended: string[] = [], phases: Record<string, number> = {};
    let pauses = 0;
    CASES.forEach((c, n) => {
      const plain = playRound(c, 'plain', n), paused = playRound(c, 'pause', n);
      invalid.push(...plain.invalid, ...paused.invalid);
      if (plain.end.stage.kind !== 'ended') unended.push(c.name);
      if (JSON.stringify(paused.end.round) !== JSON.stringify(plain.end.round) || JSON.stringify(song3DResult(paused.end)) !== JSON.stringify(song3DResult(plain.end))) differ.push(c.name);
      for (const [k, v] of Object.entries(paused.paused)) {
        phases[k] = (phases[k] ?? 0) + v;
        pauses += v;
      }
    });
    expect(invalid).toEqual([]);
    expect(unended).toEqual([]);
    expect(differ).toEqual([]);
    // Pause opened in every phase: the opening and rests, playback, the turn, the hold, a slip, "In parts" and the endings.
    for (const phase of ['rest', 'play', 'turn', 'hold', 'slip', 'parts', 'ending', 'turned']) expect(phases[phase] ?? 0, phase).toBeGreaterThan(0);
    expect(pauses).toBeGreaterThan(CASES.length * 5);
  });

  it('a round turned on every song, and at random moments in every phase, ends exactly as one never turned', () => {
    const invalid: string[] = [], differ: string[] = [], unturned: string[] = [];
    CASES.forEach((c, n) => {
      const plain = playRound(c, 'plain', n), turned = playRound(c, 'rotate', n);
      invalid.push(...plain.invalid, ...turned.invalid);
      if (JSON.stringify(turned.end.round) !== JSON.stringify(plain.end.round) || JSON.stringify(song3DResult(turned.end)) !== JSON.stringify(song3DResult(plain.end))) differ.push(c.name);
      const missed = [...turned.reachedSongs].filter(s => !turned.rotatedSongs.has(s));
      if (missed.length) unturned.push(`${c.name}: songs ${missed.join()}`);
    });
    expect(invalid).toEqual([]);
    expect(differ).toEqual([]);
    expect(unturned).toEqual([]);
  });

  it('the seeded child reaches every kind of ending: cleared levels, Free Play out of hearts and Free Play\'s Finish', () => {
    const outcomes = new Map<string, number>(), guided = { levels: 0 };
    CASES.forEach((c, n) => {
      const end = playRound(c, 'plain', n).end, result = song3DResult(end);
      outcomes.set(result?.outcome ?? 'none', (outcomes.get(result?.outcome ?? 'none') ?? 0) + 1);
      if (c.rules.mode === 'level' && end.round.helped) guided.levels++;
      if (c.rules.mode === 'level') expect([1, 2, 3], c.name).toContain(result?.stars);
    });
    expect(outcomes.get('none')).toBeUndefined();
    expect(outcomes.get('cleared')).toBe(CASES.filter(c => c.rules.mode === 'level').length);
    expect(outcomes.get('game-over') ?? 0).toBeGreaterThan(0);
    expect(outcomes.get('stopped') ?? 0).toBeGreaterThan(0);
    expect(guided.levels).toBeGreaterThan(0);
  });
});

type Entry = { readonly wait: number; readonly input: Song3DInput | null };
const EDGES = [0, 1, 29, 30, 31, 149, 150, 151, 229, 230, 231, 479, 480, 481, 999, 1000, 1001, 1199, 1200, 1201, 1479, 1480, 1481, 1979, 1980, 1981, 2079, 2080, 2081, 2579, 2580, 2581];

/** Draws a script against the engine with every input, Pause, Helper and turns among them, stepping each wait in one step. */
function draw(c: Case, salt: number, budget: number): Entry[] {
  const r = rng(c.seed ^ Math.imul(salt + 7, 0x85ebca6b)), entries: Entry[] = [];
  let e = createSong3DEngine(c.rules, c.seed, { helper: c.helper }), id = 1;
  const apply = (wait: number, input: Song3DInput | null) => {
    entries.push({ wait, input });
    if (wait) e = song3DReduce(e, { type: 'step', ms: wait }).engine;
    if (input) e = song3DReduce(e, input).engine;
  };
  const shells = c.rules.shells, otherThan = (s: number) => (s + 1 + r.int(shells - 1)) % shells;
  while (entries.length < budget && e.stage.kind !== 'ended') {
    const roll = r.next();
    if (e.paused) {
      // On the sheet: switch Helper, turn the screen, try inputs that are refused, or close it.
      if (roll < 0.3) apply(r.int(3000), { type: 'helper', on: r.next() < 0.5 });
      else if (roll < 0.4) apply(r.int(500), ROTATE);
      else if (roll < 0.5) apply(r.int(500), r.pick<Song3DInput>([{ type: 'replay' }, { type: 'finish' }, { type: 'parts-open' }, { type: 'down', touches: [{ id: id++, shell: r.int(shells) }] }]));
      else apply(r.int(3000), RESUME);
      continue;
    }
    if (roll < 0.05) {
      apply(r.pick([0, r.int(800), r.pick(EDGES)]), PAUSE);
      continue;
    }
    if (roll < 0.08) {
      apply(r.pick([0, r.int(800), r.pick(EDGES)]), ROTATE);
      continue;
    }
    if (c.rules.mode === 'free' && e.round.song >= 6 && roll < 0.1) {
      apply(r.int(400), { type: 'finish' });
      continue;
    }
    if (e.touches.length && roll < 0.4) {
      apply(r.pick([0, r.int(200), r.pick(EDGES)]), { type: r.next() < 0.15 ? 'cancel' : 'up', ids: [r.pick(e.touches).id] });
      continue;
    }
    if (e.stage.kind !== 'turn') {
      const left = untilNext(e);
      if (e.stage.kind === 'parts' && roll < 0.55) apply(r.pick([0, 300, left ?? 0]), { type: r.pick(['parts-play', 'parts-next', 'parts-next', 'parts-close'] as const) });
      else if (roll < 0.2) apply(r.int(400), { type: 'down', touches: [{ id: id++, shell: r.int(shells) }] });
      else if (left !== null && roll < 0.8) apply(Math.max(0, left + r.pick([-1, 0, 0, 1])), null);
      else apply(r.pick([r.pick(EDGES), r.int(1500)]), null);
      continue;
    }
    const expected = e.round.pattern[e.round.cursor];
    if (e.touches.some(t => t.shell === expected)) apply(r.int(200), { type: 'up', ids: e.touches.filter(t => t.shell === expected).map(t => t.id) });
    else if (roll < 0.12) apply(r.int(1500), { type: 'replay' });
    else if (roll < 0.17 && song3DCanOpenParts(e)) apply(r.int(500), { type: 'parts-open' });
    else if (roll < 0.25) apply(r.int(300), { type: 'down', touches: [{ id: id++, shell: otherThan(expected) }] });
    else apply(r.pick([31 + r.int(300), r.pick(EDGES)]), { type: 'down', touches: [{ id: id++, shell: expected }] });
  }
  return entries;
}

type Slicer = (now: number, wait: number) => number[];
const whole: Slicer = (_, wait) => (wait ? [wait] : []);
function randomCuts(seed: number): Slicer {
  const r = rng(seed);
  return (_, wait) => {
    const cuts: number[] = [];
    for (let left = wait; left > 0;) {
      const n = r.next() < 0.1 ? 0 : Math.min(left, 1 + r.int(r.next() < 0.5 ? 40 : 900));
      cuts.push(n);
      left -= n;
    }
    return cuts;
  };
}
function atMoments(moments: Iterable<number>): Slicer {
  const marks = [...new Set([...moments].flatMap(t => [t - 1, t, t + 1]))].sort((a, b) => a - b);
  return (now, wait) => {
    const cuts: number[] = [];
    let at = now;
    for (const m of marks)
      if (m > at && m < now + wait) {
        cuts.push(m - at);
        at = m;
      }
    if (now + wait > at) cuts.push(now + wait - at);
    return cuts;
  };
}

type Used = Partial<Record<string, number>>;
function play(c: Case, entries: readonly Entry[], slice: Slicer) {
  let e = createSong3DEngine(c.rules, c.seed, { helper: c.helper });
  const states: string[] = [], events: Song3DEvent[] = [], invalid: string[] = [], used: Used = {};
  const reduce = (input: Song3DInput) => {
    const before = e, r = song3DReduce(e, input);
    if (r.engine !== e) used[input.type === 'helper' ? `helper-${input.on}` : input.type] = (used[input.type === 'helper' ? `helper-${input.on}` : input.type] ?? 0) + 1;
    e = r.engine;
    events.push(...r.events);
    if (!validSong3DState(e.round)) invalid.push(`${c.name} at ${e.now} after ${input.type}: ${JSON.stringify(e.round)}`);
    // Pause, resume and turns never count a slip, a Replay or a point; only Helper moves hearts.
    if ((input.type === 'pause' || input.type === 'resume' || input.type === 'rotate') && (e.round.slips !== before.round.slips || e.round.replays !== before.round.replays || e.round.score !== before.round.score || JSON.stringify(e.round.lives) !== JSON.stringify(before.round.lives)))
      invalid.push(`${c.name}: ${input.type} counted something at ${e.now}`);
  };
  for (const { wait, input } of entries) {
    for (const ms of slice(e.now, wait)) reduce({ type: 'step', ms });
    if (input) reduce(input);
    states.push(JSON.stringify(e));
  }
  return { states, events, invalid, used };
}

describe('the same inputs give the same round however time is sliced, with Pause, Helper, turns and Finish among them', () => {
  it('every level and Free Play, Helper off and on: one step, random cuts, and cuts on every moment that mattered', () => {
    const mismatched: string[] = [], invalid: string[] = [], used: Used = {};
    CASES.forEach((c, n) => {
      const entries = draw(c, n, 320), one = play(c, entries, whole);
      for (const [how, slice] of [['random cuts', randomCuts(c.seed + n)], ['cuts on every moment', atMoments(one.events.map(ev => ev.at))]] as const) {
        const other = play(c, entries, slice);
        const at = one.states.findIndex((s, i) => s !== other.states[i]);
        if (at >= 0 || JSON.stringify(other.events) !== JSON.stringify(one.events)) mismatched.push(`${c.name}, ${how}, first at input ${at}`);
        invalid.push(...other.invalid);
      }
      invalid.push(...one.invalid);
      for (const [k, v] of Object.entries(one.used)) used[k] = (used[k] ?? 0) + (v ?? 0);
    });
    expect(mismatched).toEqual([]);
    expect(invalid).toEqual([]);
    // Each new input really took effect, many times.
    for (const k of ['pause', 'resume', 'rotate', 'helper-true', 'helper-false']) expect(used[k] ?? 0, k).toBeGreaterThan(5);
    expect(used.finish ?? 0).toBeGreaterThan(0);
  });
});

describe('the score: Replay, slips, "In parts" and screen turns add nothing', () => {
  /** Plays a round song by song; on each song, `extras` may disturb it before it is played through right. */
  function scored(rules: Song3DRules, extras: boolean, songs: number) {
    let e = createSong3DEngine(rules, 77), id = 1;
    const go = (input: Song3DInput) => (e = song3DReduce(e, input).engine);
    const toTurn = () => {
      for (let guard = 0; e.stage.kind !== 'turn' && guard < 30; guard++) go({ type: 'step', ms: untilNext(e) ?? 100 });
    };
    const tapRight = () => {
      const f = id++;
      go({ type: 'down', touches: [{ id: f, shell: e.round.pattern[e.round.cursor] }] });
      go({ type: 'step', ms: 50 });
      go({ type: 'up', ids: [f] });
      go({ type: 'step', ms: 50 });
    };
    for (let k = 0; k < songs; k++) {
      toTurn();
      if (extras) {
        tapRight();
        go({ type: 'replay' });
        toTurn();
        tapRight();
        go(ROTATE);
        toTurn();
        // Two slips in all, so Free Play keeps a heart.
        if (k === 1 || k === 4) {
          go({ type: 'down', touches: [{ id: id++, shell: (e.round.pattern[e.round.cursor] + 1) % rules.shells }] });
          toTurn();
        }
        if (song3DCanOpenParts(e)) {
          for (const input of [{ type: 'parts-open' }, { type: 'parts-play' }, { type: 'step', ms: 3000 }, ROTATE, { type: 'step', ms: 4000 }, { type: 'parts-close' }] as Song3DInput[]) go(input);
          toTurn();
        }
        go({ type: 'step', ms: 300 });
        go(ROTATE);
        toTurn();
      }
      while (e.stage.kind === 'turn') tapRight();
      if (e.stage.kind === 'rest') go(ROTATE);
    }
    if (rules.mode === 'free') {
      toTurn();
      go({ type: 'finish' });
    }
    for (let guard = 0; e.stage.kind !== 'ended' && guard < 10; guard++) go({ type: 'step', ms: untilNext(e) ?? 100 });
    return e;
  }

  it('W5-8 (with "In parts") and W6-8 end with the score of the same songs played straight through', () => {
    for (const id of ['w5-8', 'w6-8'] as const) {
      const level = song3DLevel(id), rules = song3DRules(level), straight = scored(rules, false, level.units.length), busy = scored(rules, true, level.units.length);
      expect(straight.round.phase, id).toBe('cleared');
      expect(busy.round.phase, id).toBe('cleared');
      expect(busy.round.replays, id).toBeGreaterThan(0);
      expect(busy.round.slips, id).toBeGreaterThan(0);
      expect(busy.round.score, id).toBe(straight.round.score);
      expect(busy.round.score, id).toBe(10 * level.taps.reduce((n, t) => n + t, 0));
    }
  });

  it('Free Play to its eighth song and Finish: the same score as the same songs played straight through', () => {
    const straight = scored(song3DRules('endless'), false, 8), busy = scored(song3DRules('endless'), true, 8);
    expect(straight.round.phase).toBe('stopped');
    expect(busy.round.phase).toBe('stopped');
    expect(busy.round.slips).toBeGreaterThan(0);
    expect(busy.round.score).toBe(straight.round.score);
    expect(busy.round.score).toBe(10 * (2 + 3 + 4 + 5 + 6 + 7 + 8 + 9));
  });
});
