/**
 * p2.10 (issue #194): Number Canopy's rules, driven the way a child plays them (spec: Number Canopy,
 * Pausing, Controls and access, "Writes that can't happen"). The levels keep today's sums, number of
 * questions, skills and credit: the questions are checked against today's 2D flight, as recorded in
 * tests/fixtures/flight-canopy/today-2d.json. That record was written once from the 2D engine by running this file
 * with CANOPY_RECORD set to its path, on `program/4.0` at 41ba9205 (the last commit with the 2D game), and it is never
 * regenerated.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  BACK_TICKS,
  canopyLevel,
  canopyLevels,
  canopyQuestions,
  canopyReduce,
  canopyResult,
  canopyStep,
  canopyView,
  createCanopy,
  DRIFT,
  DRIFT_SPEED,
  hoverX,
  MID_Y,
  MOVE_TICKS,
  RING_Y,
  stepRing,
  validCanopy,
  WAIT_TICKS,
  answerRing,
  type CanopyInput,
  type CanopyState,
  type RingIndex,
} from '../src/arcade/games/fruit-bat-flight/flight/canopy';
import { createFlight, flightResult, flightStep, type FlightState as OldState } from '../src/arcade/games/fruit-bat-flight/engine';
import { flightLevel as oldLevel, flightLevels as oldLevels, type MathGate } from '../src/arcade/games/scrolling/content';
import type { LevelId } from '../src/arcade/types';

const TICK = 1 / 240;
const FRAME = 1 / 60;
const tick: CanopyInput = { type: 'tick' };
const ids = Array.from({ length: 8 }, (_, i) => `learn-${i + 1}` as LevelId);
const SEEDS = [...Array.from({ length: 40 }, (_, i) => i), 12345, 987654321, 0xffffffff, 0x80000000];

/** Every state a round passes through is checked as it goes. */
const seen: CanopyState[] = [];
function step(s: CanopyState, dt = FRAME): CanopyState {
  const next = canopyStep(s, tick, dt);
  seen.push(next);
  return next;
}
function input(s: CanopyState, i: CanopyInput): CanopyState {
  const next = canopyReduce(s, i);
  seen.push(next);
  return next;
}
const ring = (s: CanopyState, r: RingIndex) => input(s, { type: 'ring', ring: r });
const away = (s: CanopyState, dir: 1 | -1 = 1) => input(s, { type: 'step', dir });
/** Steps frames until `done`, or fails after `seconds`. */
function until(s: CanopyState, done: (s: CanopyState) => boolean, seconds = 30, dt = FRAME): CanopyState {
  for (let t = 0; t < seconds; t += dt) {
    if (done(s)) return s;
    s = step(s, dt);
  }
  if (!done(s)) throw new Error(`not reached in ${seconds} s: ${s.phase}`);
  return s;
}
const level = (id: LevelId) => canopyLevel(id)!;
const question = (s: CanopyState) => canopyView(s).question;
const right = (s: CanopyState) => answerRing(question(s));
const wrongOf = (s: CanopyState): RingIndex => ((right(s) + 1) % 3) as RingIndex;
const hovering = (s: CanopyState) => s.phase === 'hover';
/** Plays a whole level from the start: `wrongs` wrong rings first on each listed question, then the right one. */
function play(id: LevelId, seed: number, wrongs: Record<number, number> = {}, helper = false) {
  let s = createCanopy(level(id), seed, helper);
  const asked: MathGate[] = [];
  while (s.phase !== 'cleared') {
    s = until(s, hovering);
    const q = s.question;
    if (!asked[q]) asked[q] = question(s);
    const pick = (wrongs[q] ?? 0) > 0 ? wrongOf(s) : right(s);
    if (wrongs[q]) wrongs[q]--;
    s = ring(s, pick);
    s = until(s, (x) => x.phase === 'cleared' || x.phase === 'hover' || x.question !== q);
  }
  return { s, asked };
}

/** The sums today's 2D flight asks for each level and seed, and its result for each set of mistakes below. */
type Today = { sums: Record<string, Record<string, MathGate[]>>; results: Record<string, [boolean, number, number, unknown, boolean]> };
const TODAY = JSON.parse(readFileSync('tests/fixtures/flight-canopy/today-2d.json', 'utf8')) as Today;
const MISTAKES = [[0, false], [1, false], [2, false], [3, false], [0, true]] as const;
const RESULT_LEVELS = ['learn-1', 'learn-5', 'learn-8'] as const, RESULT_SEEDS = [0, 7, 12345];
const resultKey = (id: LevelId, seed: number, wrongs: number, helper: boolean) => `${id} ${seed} ${wrongs} ${helper}`;

describe('the record of today\'s 2D Number Canopy', () => {
  it('is what the 2D engine itself asks and gives', () => {
    const got: Today = { sums: {}, results: {} };
    for (const id of ids) {
      const old = oldLevels.find((l) => l.id === id)!;
      got.sums[id] = Object.fromEntries(SEEDS.map((seed) => [String(seed), todaysSums(old, seed).sums]));
    }
    for (const id of RESULT_LEVELS) for (const seed of RESULT_SEEDS) for (const [wrongs, helper] of MISTAKES) {
      const today = todaysSums(oldLevels.find((l) => l.id === id)!, seed, wrongs, helper), was = today.result!;
      got.results[resultKey(id, seed, wrongs, helper)] = [was.cleared, was.stars, was.score, was.facts, today.helped];
    }
    if (process.env.CANOPY_RECORD) writeFileSync(process.env.CANOPY_RECORD, `${JSON.stringify(got)}\n`);
    expect(JSON.parse(JSON.stringify(got))).toEqual(TODAY);
  });
});

describe('the eight levels keep today\'s sums, number of questions, skills and credit', () => {
  it('keeps every level\'s id, name, place and number of questions', () => {
    expect(canopyLevels.map((l) => l.id)).toEqual(ids);
    for (const l of canopyLevels) {
      const old = oldLevel(l.id);
      expect([l.world, l.index, l.name, l.target], l.id).toEqual([old.world, old.index, old.name, old.target]);
    }
    expect(canopyLevels.map((l) => l.target)).toEqual([3, 3, 3, 4, 4, 4, 5, 5]);
  });

  it('asks exactly the sums today\'s 2D flight asks, in the same order and the same places, for every level and seed', () => {
    for (const id of ids) {
      const old = oldLevel(id);
      for (const seed of SEEDS) {
        const today = TODAY.sums[id][String(seed)];
        expect(today.length, `${id} seed ${seed}`).toBe(old.target);
        expect(canopyQuestions(old.index, seed, old.target), `${id} seed ${seed}`).toEqual(today);
        // A real round asks them in that order.
        expect(play(id, seed).asked, `${id} seed ${seed}`).toEqual(today);
      }
    }
  });

  it('gives the same stars, score, facts and helped as today for the same mistakes', () => {
    for (const id of RESULT_LEVELS) {
      for (const seed of RESULT_SEEDS) {
        for (const [wrongs, helper] of MISTAKES) {
          const ours = canopyResult(play(id, seed, { 0: wrongs }, helper).s)!;
          // Today's board reports the engine's own `helped` beside the result; the credit reads it.
          expect(JSON.parse(JSON.stringify([ours.cleared, ours.stars, ours.score, ours.facts, ours.helped])), resultKey(id, seed, wrongs, helper)).toEqual(TODAY.results[resultKey(id, seed, wrongs, helper)]);
        }
      }
    }
  });
});

describe('the glider and the rings', () => {
  it('starts each question at the middle with nothing chosen, drifts up to the rings and waits as long as the child likes', () => {
    let s = createCanopy(level('learn-1'), 3);
    expect([s.phase, s.y, s.chosen, s.x]).toEqual(['drift', MID_Y, null, 0]);
    s = until(s, (x) => x.y !== MID_Y || x.phase !== 'drift', 10);
    expect(s.phase).toBe('hover');
    expect(s.y).toBe(MID_Y);
    // A long wait changes nothing at all.
    const before = JSON.stringify(s);
    for (let i = 0; i < 600; i++) s = step(s, 1);
    expect(JSON.stringify(s)).toBe(before);
    // The next question starts at the middle again, with nothing chosen.
    s = ring(s, right(s));
    s = until(s, (x) => x.question === 1);
    expect([s.phase, s.y, s.chosen]).toEqual(['drift', MID_Y, null]);
  });

  it('drifts more slowly with Helper', () => {
    const time = (helper: boolean) => {
      let s = createCanopy(level('learn-2'), 9, helper), t = 0;
      while (s.phase === 'drift') { s = step(s, TICK); t += TICK; }
      return t;
    };
    expect(time(false)).toBeCloseTo(DRIFT / DRIFT_SPEED, 1);
    expect(time(true)).toBeGreaterThan(time(false) * 1.1);
  });

  it('moves to the chosen ring within 0.4 s, waits 1.2 s, then flies through', () => {
    for (const pick of [0, 2] as const) {
      let s = until(createCanopy(level('learn-1'), 1), hovering);
      s = ring(s, pick);
      let t = 0;
      while (s.y !== RING_Y[pick]) { s = step(s, TICK); t += TICK; }
      expect(t, `ring ${pick}`).toBeLessThanOrEqual(0.4 + 1e-9);
      expect(s.phase).toBe('wait');
      const x = s.x;
      // Still in front of the ring one tick before 1.2 s.
      for (let i = 0; i < WAIT_TICKS - 1; i++) s = step(s, TICK);
      expect([s.phase, s.x]).toEqual(['wait', x]);
      s = step(s, TICK);
      expect(s.phase).toBe('through');
      s = step(s, TICK);
      expect(s.x).toBeGreaterThan(x);
    }
    expect(MOVE_TICKS / 240).toBeLessThanOrEqual(0.4);
    expect(WAIT_TICKS / 240).toBe(1.2);
  });

  it('flies through the middle ring after the same wait when it is chosen from the middle', () => {
    let s = until(createCanopy(level('learn-1'), 1), hovering);
    s = away(s);
    expect([s.chosen, s.phase]).toEqual([1, 'wait']);
    for (let i = 0; i < WAIT_TICKS - 1; i++) s = step(s, TICK);
    expect(s.phase).toBe('wait');
    expect(step(s, TICK).phase).toBe('through');
  });
});

describe('taps follow the spec\'s table exactly', () => {
  const at = (phase: CanopyState['phase'], seed = 4) => {
    let s = createCanopy(level('learn-3'), seed);
    if (phase === 'drift') return step(s);
    s = until(s, hovering);
    if (phase === 'hover') return s;
    s = ring(s, 0);
    if (phase === 'move') return step(s, TICK * 10);
    s = until(s, (x) => x.phase === 'wait');
    if (phase === 'wait') return step(s, 0.5);
    s = until(s, (x) => x.phase === 'through');
    if (phase === 'through') return step(s, TICK * 5);
    return s;
  };

  it('drifting up: a ring tap picks it and the glider still arrives first; a tap anywhere else does nothing', () => {
    let s = at('drift');
    expect(away(s)).toEqual(s);
    expect(away(s, -1)).toEqual(s);
    s = ring(s, 2);
    expect([s.phase, s.chosen, s.y]).toEqual(['drift', 2, MID_Y]);
    // Changing its mind on the way picks the other one.
    s = ring(s, 0);
    expect(s.chosen).toBe(0);
    // It arrives in front of the rings at the middle, then heads for the ring.
    while (s.phase === 'drift') {
      expect(s.y).toBe(MID_Y);
      s = step(s, TICK);
    }
    expect(s.x).toBe(hoverX(0));
    expect(s.phase).toBe('move');
    s = until(s, (x) => x.phase === 'wait');
    expect(s.y).toBe(RING_Y[0]);
  });

  it('hovering, moving or waiting: a ring tap picks it and restarts the wait; a tap anywhere else steps up one ring and restarts the wait', () => {
    for (const phase of ['hover', 'move', 'wait'] as const) {
      const s = at(phase);
      const picked = ring(s, 2);
      expect([picked.chosen, picked.clock], phase).toEqual([2, 0]);
      expect(['move', 'wait'], phase).toContain(picked.phase);
      const stepped = away(s);
      expect(stepped.chosen, phase).toBe(stepRing(s.chosen, 1));
      expect(stepped.clock, phase).toBe(0);
      // The full 1.2 s again, from arriving.
      let w = until(stepped, (x) => x.phase === 'wait');
      for (let i = 0; i < WAIT_TICKS - 1; i++) w = step(w, TICK);
      expect(w.phase, phase).toBe('wait');
    }
  });

  it('a tap away from the rings with nothing chosen picks the middle one; then up one ring, wrapping from the top to the lowest', () => {
    const s = at('hover');
    expect(s.chosen).toBeNull();
    expect(away(s).chosen).toBe(1);
    expect(away(s, -1).chosen).toBe(1);
    // 1 is the middle, 0 the top, 2 the bottom.
    expect([stepRing(1, 1), stepRing(0, 1), stepRing(2, 1)]).toEqual([0, 2, 1]);
    expect([stepRing(1, -1), stepRing(2, -1), stepRing(0, -1)]).toEqual([2, 0, 1]);
    let x = away(s);
    const heights: number[] = [];
    for (let i = 0; i < 3; i++) {
      x = until(away(x), (y) => y.phase === 'wait');
      heights.push(x.y);
    }
    expect(heights).toEqual([RING_Y[0], RING_Y[2], RING_Y[1]]);
  });

  it('flying through, or drifting back after a wrong ring: nothing', () => {
    const through = at('through');
    for (const i of [{ type: 'ring', ring: 0 }, { type: 'ring', ring: 1 }, { type: 'ring', ring: 2 }, { type: 'step', dir: 1 }, { type: 'step', dir: -1 }] as const) expect(input(through, i), i.type).toEqual(through);
    let s = until(createCanopy(level('learn-3'), 4), hovering);
    s = ring(s, wrongOf(s));
    s = until(s, (x) => x.phase === 'back');
    s = step(s, TICK * 3);
    for (const i of [{ type: 'ring', ring: right(s) }, { type: 'step', dir: 1 }] as const) expect(input(s, i)).toEqual(s);
  });
});

describe('a wrong ring', () => {
  it('pops gently, and the same question returns with the same numbers in the same places, nothing chosen, at the middle', () => {
    for (const id of ids) {
      let s = until(createCanopy(level(id), 21), hovering);
      const asked = question(s), x = s.x, rings = canopyView(s).rings;
      s = ring(s, wrongOf(s));
      s = until(s, (n) => n.phase === 'back');
      expect(s.cue).toBe('ring-wrong');
      s = until(s, hovering, 5);
      expect(question(s), id).toEqual(asked);
      expect(canopyView(s).rings, id).toEqual(rings);
      expect([s.question, s.x, s.y, s.chosen, s.score, s.wrong], id).toEqual([0, x, MID_Y, null, 0, 1]);
      expect(s.helped).toBe(true);
    }
    expect(BACK_TICKS / 240).toBeLessThan(1.5);
  });

  it('never costs a heart or ends the round: there are none, and twenty wrong rings still let the level finish', () => {
    const { s } = play('learn-4', 8, { 0: 10, 2: 10 });
    expect(s.wrong).toBe(20);
    expect(s.phase).toBe('cleared');
    expect(Object.keys(s).some((k) => /heart|li(f|v)e/i.test(k))).toBe(false);
    expect(Object.keys(canopyView(s)).some((k) => /heart|li(f|v)e/i.test(k))).toBe(false);
    expect(canopyResult(s)).toMatchObject({ cleared: true, stars: 1, score: 4 });
  });
});

describe('stars, score and the helped mark', () => {
  it('awards a star for finishing, one more with at most one wrong ring, and the third with none; 1 point for each answer', () => {
    for (const [wrongs, stars] of [[0, 3], [1, 2], [2, 1], [5, 1]] as const) {
      for (const id of ids) {
        const r = canopyResult(play(id, 5, { 0: wrongs }).s)!;
        expect([r.stars, r.score], `${id} ${wrongs}`).toEqual([stars, level(id).target]);
      }
    }
  });

  it('marks the round helped after any wrong ring or any Helper, for good, and never otherwise', () => {
    expect(canopyResult(play('learn-2', 1).s)!.helped).toBe(false);
    expect(canopyResult(play('learn-2', 1, { 1: 1 }).s)!.helped).toBe(true);
    expect(canopyResult(play('learn-2', 1, {}, true).s)!.helped).toBe(true);
    // Helper on and off again in the middle still counts.
    let s = until(createCanopy(level('learn-2'), 1), hovering);
    s = input(s, { type: 'helper', value: true });
    s = input(s, { type: 'helper', value: false });
    expect([s.helper, s.helped]).toEqual([false, true]);
  });

  it('speaks of answers and wrong rings in the result line, never hits, fruit or hearts', () => {
    const lines = [canopyResult(play('learn-1', 2).s)!.detail, canopyResult(play('learn-1', 2, { 0: 1 }).s)!.detail, canopyResult(play('learn-1', 2, { 0: 2 }).s)!.detail];
    expect(lines).toEqual(['3 answers · 0 wrong rings', '3 answers · 1 wrong ring', '3 answers · 2 wrong rings']);
    for (const l of [...lines, ...canopyLevels.flatMap((x) => x.goals)]) expect(l).not.toMatch(/hit|fruit|heart/i);
    expect(level('learn-7').goals).toEqual(['Find 5 answers', 'Clear with at most one wrong ring', 'No wrong rings']);
  });
});

describe('pausing', () => {
  const pause = (s: CanopyState) => input(s, { type: 'pause' });
  const resume = (s: CanopyState) => input(s, { type: 'resume' });

  it('freezes the round exactly, and comes back with no count', () => {
    let s = step(createCanopy(level('learn-1'), 2), 0.5);
    const held = pause(s);
    expect(step(held, 5)).toEqual(held);
    s = resume(held);
    expect(s).toEqual({ ...held, phase: 'drift', back: null });
    expect(step(s).x).toBeGreaterThan(s.x);
  });

  it('starts the 1.2 s wait again for a glider waiting in front of its ring, or still moving to it', () => {
    let s = until(createCanopy(level('learn-1'), 2), hovering);
    s = until(ring(s, 0), (x) => x.phase === 'wait');
    s = step(s, 1);
    s = resume(pause(s));
    expect([s.phase, s.clock]).toEqual(['wait', 0]);
    for (let i = 0; i < WAIT_TICKS - 1; i++) s = step(s, TICK);
    expect(s.phase).toBe('wait');
    let m = until(createCanopy(level('learn-1'), 2), hovering);
    m = step(ring(m, 2), TICK * 20);
    const moving = resume(pause(m));
    expect([moving.phase, moving.y, moving.clock]).toEqual(['move', m.y, m.clock]);
    let w = until(moving, (x) => x.phase === 'wait');
    for (let i = 0; i < WAIT_TICKS - 1; i++) w = step(w, TICK);
    expect(w.phase).toBe('wait');
  });

  it('lets a glider already flying through finish', () => {
    let s = until(createCanopy(level('learn-1'), 2), hovering);
    s = until(ring(s, right(s)), (x) => x.phase === 'through');
    s = step(s, 0.2);
    s = resume(pause(s));
    expect(s.phase).toBe('through');
    s = until(s, (x) => x.question === 1);
    expect(s.score).toBe(1);
  });
});

describe('time', () => {
  it('plays the same however time is cut into steps', () => {
    // The child's choices come at hovers, which wait for them, so each cut of time meets them in the same state.
    const script = (dts: number[]) => {
      let s = createCanopy(level('learn-6'), 77), n = 0;
      for (let i = 0; i < 200000 && s.phase !== 'cleared'; i++) {
        if (s.phase === 'hover') s = canopyReduce(s, { type: 'ring', ring: n++ % 3 === 0 ? wrongOf(s) : right(s) });
        s = canopyStep(s, tick, dts[i % dts.length]);
      }
      return s;
    };
    const a = script([1 / 60]), b = script([1 / 240, 1 / 30, 0.0123, 1 / 120, 0.05]), c = script([0.7]);
    expect(a.phase).toBe('cleared');
    expect(b).toEqual(a);
    expect(c).toEqual(a);
  });
});

describe('validation', () => {
  it('passes every state a real round reaches', () => {
    seen.length = 0;
    for (const id of ids) for (const seed of [0, 3, 99]) play(id, seed, { 0: 2, 1: 1 }, seed === 3);
    // Pauses, Helper and changes of mind along the way.
    let s = createCanopy(level('learn-5'), 11);
    s = ring(step(s, 0.3), 2);
    s = input(s, { type: 'pause' });
    s = input(s, { type: 'helper', value: true });
    s = input(s, { type: 'resume' });
    s = until(s, (x) => x.phase === 'wait');
    s = away(away(s), -1);
    s = until(s, (x) => x.phase !== 'wait' && x.phase !== 'move');
    expect(s.phase).toBe('through');
    expect(seen.length).toBeGreaterThan(1000);
    for (const state of seen) if (!validCanopy(state)) throw new Error(`refused: ${JSON.stringify(state)}`);
    expect(validCanopy(createCanopy(level('learn-8'), 0xffffffff, true))).toBe(true);
  });

  it('refuses damaged states', () => {
    const { s: done } = play('learn-3', 6, { 0: 1 });
    let mid = until(createCanopy(level('learn-3'), 6), hovering);
    mid = until(ring(mid, wrongOf(mid)), (x) => x.phase === 'back');
    mid = step(mid, 0.1);
    let wait = until(createCanopy(level('learn-3'), 6), hovering);
    wait = step(until(ring(wait, 0), (x) => x.phase === 'wait'), 0.3);
    const hover = until(createCanopy(level('learn-3'), 6), hovering);
    const drift = step(createCanopy(level('learn-3'), 6), 0.4);
    const picked = ring(drift, 0);
    expect([done, mid, wait, hover, drift, picked].every(validCanopy)).toBe(true);
    expect(drift.phase).toBe('drift');
    const broken: [string, unknown][] = [
      // Found in review (p1.10): the last right ring clears on the tick it is reached, so nothing flies on past it.
      ['flying on past the last right ring', { ...done, phase: 'through', cue: 'ring-right' }],
      ['flying on past the last right ring, further', { ...done, phase: 'through', cue: 'ring-right', event: done.event + 5 }],
      // A chosen ring was heard.
      ['a ring chosen on the way up, unheard', { ...drift, chosen: 0, cue: 'choose' }],
      ['a wait with its choice unheard', { ...wait, event: 0 }],
      // No ring can be flown through before the first question's rings are reached.
      ['a wrong ring before the first rings, unheard', { ...picked, wrong: 1, helped: true, event: 0 }],
      ['a wrong ring before the first rings', { ...picked, wrong: 1, helped: true, event: 3 }],
      ['not a state', null],
      ['an extra field', { ...hover, hearts: 3 }],
      ['a missing field', (({ cue: _c, ...rest }) => rest)(hover)],
      ['another version', { ...hover, version: 2 }],
      ['a flying level', { ...hover, level: 'w1-1' }],
      ['an unknown level', { ...hover, level: 'learn-9' }],
      ['a negative seed', { ...hover, seed: -1 }],
      ['an unknown phase', { ...hover, phase: 'fly' }],
      ['a pause with nothing to return to', { ...hover, phase: 'paused', back: null }],
      ['a return with no pause', { ...hover, back: 'hover' }],
      ['a ring that does not exist', { ...wait, chosen: 3 }],
      ['a hover with a ring chosen', { ...hover, chosen: 0 }],
      ['a hover off the middle', { ...hover, y: RING_Y[0] }],
      ['a hover away from the rings', { ...hover, x: hover.x + 0.1 }],
      ['a wait off its ring', { ...wait, y: MID_Y + 0.01 }],
      ['a wait past 1.2 s', { ...wait, clock: WAIT_TICKS }],
      ['a question past the last', { ...hover, question: level('learn-3').target }],
      ['a score with no answers', { ...hover, score: 1 }],
      ['a wrong ring not marked helped', { ...mid, helped: false }],
      ['Helper on, not marked helped', { ...hover, helper: true, helped: false }],
      ['a drift back from the right ring', { ...mid, chosen: right(mid) }],
      ['a drift back off its path', { ...mid, x: mid.x + 0.05 }],
      ['a wrong count of zero during a drift back', { ...mid, wrong: 0 }],
      ['a clear with a wrong score', { ...done, score: 2 }],
      ['more stars than earned (a clear with no wrong rings yet helped is fine; a clear with one fewer question is not)', { ...done, question: 1 }],
      ['a time remainder past a tick', { ...wait, carry: 1 / 120 }],
      ['a remainder while hovering', { ...hover, carry: 1 / 1000 }],
      ['an unheard answer', { ...done, event: 1 }],
      ['an unknown cue', { ...hover, cue: 'bump' }],
      ['a cue that has not happened', { ...hover, cue: 'ring-right' }],
      ['a height out of the canopy', { ...wait, y: 1.2 }],
      ['a position that is not a number', { ...wait, x: Number.NaN }],
    ];
    for (const [why, v] of broken) expect(validCanopy(v), why).toBe(false);
  });
});

/**
 * Today's 2D Number Canopy, played by its own engine with the glider put at a height each frame: the sums
 * in the order it asks them, and its result. `wrongs` wrong answers first on the first question.
 */
function todaysSums(old: (typeof oldLevels)[number], seed: number, wrongs = 0, helper = false) {
  let s: OldState = createFlight(old, seed, helper);
  const sums: MathGate[] = [];
  const height = (i: number) => 0.24 + 0.26 * i;
  for (let i = 0; i < 60 * 600 && s.status === 'playing'; i++) {
    const next = s.gates.filter((g) => !g.passed).sort((a, b) => a.x - b.x)[0];
    const want = next.fact.choices.indexOf(next.fact.answer);
    const pick = s.bumps < wrongs ? (want + 1) % 3 : want;
    s = { ...s, waiting: false, y: height(pick), vy: 0 };
    const passed = s.passed;
    s = flightStep(s, { type: 'idle' }, FRAME);
    if (s.passed > passed) sums.push(next.fact);
  }
  return { sums, result: flightResult(s), helped: s.helped };
}
