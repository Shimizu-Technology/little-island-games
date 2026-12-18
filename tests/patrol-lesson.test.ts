/**
 * PP1.15 (issue #239): Palm Patrol's "Show me" lessons are rounds of the real game. The arcade lesson plays W1-1 on
 * the real rules and a seed the planning bot proved: a thumb under the Islander slides them along the beach and
 * holds, and a net catches a beetle while it is still swooping in. The Number Grove lesson plays learn-1 on its real
 * rules: a tap lands right on the beetle wearing the answer, and it is netted first time. Each lesson gives the same
 * round however its frames fall, and Reduce Motion's still is the exact tick the script names.
 */
import { describe, expect, it } from 'vitest';
import { createPatrol, patrolReduce, patrolStep, type PatrolState } from '../src/arcade/games/palm-patrol/patrol/engine';
import { patrolLevel } from '../src/arcade/games/palm-patrol/patrol/levels';
import { createGrove, groveLevel, groveReduce, groveStep, SLOT_X, type GroveState } from '../src/arcade/games/palm-patrol/patrol/numberGrove';
import { provedGrove } from '../src/arcade/games/palm-patrol/patrol/numberGroveProved';
import { provedPatrol } from '../src/arcade/games/palm-patrol/patrol/proved';
import { MID_X, RAIL_Y, TICKS_PER_SECOND } from '../src/arcade/games/palm-patrol/patrol/tuning';
import {
  GROVE_LESSON,
  GroveLessonRound,
  LESSON_FINGER,
  PATROL_LESSON,
  PatrolLessonRound,
  SLIDE_END_X,
  SLIDE_FROM,
  SLIDE_TO,
  TAP_SHOW,
} from '../src/arcade/games/palm-patrol/play/lesson';

const TICK = { type: 'tick' } as const;
/** Every tick of a lesson round, one at a time, with the state at each. */
function everyTick<R extends PatrolLessonRound | GroveLessonRound>(round: R, each: (r: R) => void) {
  each(round);
  while (!round.done) {
    const before = round.tick;
    round.seek(before + 1);
    // A broken script must fail, never hang.
    expect(round.tick, 'the lesson stalled').toBeGreaterThan(before);
    each(round);
  }
}
/** The arcade lesson played out, a frame of `dt` seconds at a time. */
function play<S>(round: { readonly done: boolean; advance(dt: number): void; readonly state: S }, dt: number): S {
  for (let i = 0; i < 10000 && !round.done; i++) round.advance(dt);
  return round.state;
}
/** The same round by hand, one tick at a time, straight on the rules: the lesson adds nothing of its own. */
function byHand(): PatrolState {
  let s = createPatrol(patrolLevel('w1-1')!, PATROL_LESSON.seed);
  let next = 0;
  const due = () => { while (next < PATROL_LESSON.inputs.length && PATROL_LESSON.inputs[next][0] <= s.tick) s = patrolReduce(s, PATROL_LESSON.inputs[next++][1]); };
  due();
  while (s.tick < PATROL_LESSON.end) {
    s = patrolStep(s, TICK, 1 / TICKS_PER_SECOND);
    due();
  }
  return s;
}

describe('the arcade lesson (W1-1)', () => {
  it('is a real round: W1-1 on a seed the planning bot proved for it', () => {
    const round = new PatrolLessonRound();
    expect(round.level).toBe(patrolLevel('w1-1'));
    expect(provedPatrol.levels['w1-1']).toContain(PATROL_LESSON.seed);
    expect(round.state.level).toBe('w1-1');
    expect(round.state.seed).toBe(PATROL_LESSON.seed);
    // The script is only touches from one thumb: it puts the thumb down, slides it, and lifts it.
    for (const [, input] of PATROL_LESSON.inputs) {
      expect(['down', 'move', 'up']).toContain(input.type);
      expect((input as { id: number }).id).toBe(LESSON_FINGER);
    }
    expect(PATROL_LESSON.inputs.filter(([, i]) => i.type === 'down')).toHaveLength(1);
    expect(PATROL_LESSON.inputs.filter(([, i]) => i.type === 'up')).toHaveLength(1);
  });

  it('slides the Islander with the thumb on the sand under them, holding to toss, and nets a beetle as it swoops in', () => {
    let firstNet: PatrolState | null = null, prev: PatrolState | null = null, swooped = false, slid = false;
    everyTick(new PatrolLessonRound(), (r) => {
      const s = r.state;
      // The thumb is down from the touch to the lift, and while it is down the Islander stands right over it.
      const down = s.tick >= SLIDE_FROM && s.tick < PATROL_LESSON.inputs.at(-1)![0];
      expect(r.thumb !== null, `tick ${s.tick}`).toBe(down);
      if (r.thumb !== null) expect(s.launcher).toBe(r.thumb);
      if (s.tick > SLIDE_FROM && s.tick < SLIDE_TO) slid ||= s.launcher > MID_X && s.launcher < SLIDE_END_X;
      if (prev && s.caught > prev.caught && !firstNet) {
        firstNet = s;
        // The beetle it netted was still on its curving way in from the canopy, not settled in the formation.
        const id = s.beetles.find((b) => b.mode === 'net' && prev!.beetles.find((p) => p.id === b.id)?.mode !== 'net')!.id;
        swooped = prev.beetles.find((b) => b.id === id)!.mode === 'enter';
      }
      // A kind lesson: no beetle ever dives at the palms in World 1, and no heart is lost.
      expect(s.beetles.some((b) => b.mode === 'tele' || b.mode === 'dive'), `tick ${s.tick}`).toBe(false);
      expect(s.lives.hit).toBe(0);
      prev = s;
    });
    expect(slid).toBe(true);
    const net = firstNet as PatrolState | null;
    expect(net).not.toBeNull();
    expect(net!.stage).toBe('entry');
    expect(swooped).toBe(true);
    // Held, the thumb tossed more than once before the net: hold to toss, never a tap per net.
    expect(net!.shots).toBeGreaterThan(1);
    expect(net!.launcher).toBeGreaterThan(MID_X);
    expect(net!.tick / TICKS_PER_SECOND).toBeLessThan(1.2);
  });

  it('ends with the thumb lifted, the Islander resting where it slid to, and nothing lost', () => {
    const s = play(new PatrolLessonRound(), 1 / 60);
    expect(s.tick).toBe(PATROL_LESSON.end);
    expect(s.finger).toBeNull();
    expect(s.launcher).toBe(SLIDE_END_X);
    expect(s.caught).toBeGreaterThanOrEqual(1);
    expect(s.lives.hit).toBe(0);
    expect(s.phase).toBe('play');
  });

  it('is the same round as the rules played by hand, however its frames fall', () => {
    const want = byHand();
    for (const dt of [1 / 60, 1 / 120, 1 / 144, 1 / 30, 0.25]) {
      const got = play(new PatrolLessonRound(), dt);
      expect({ ...got, carry: 0 }, `dt ${dt}`).toEqual({ ...want, carry: 0 });
      expect(Math.abs(got.carry)).toBeLessThan(1e-9);
    }
  });

  it('stops Reduce Motion\'s still on its exact tick: just after the first net, the thumb still down under the Islander', () => {
    const r = new PatrolLessonRound();
    // Fractional targets a frame apart, as the still is laid out, never overshoot or leave part of a tick over.
    for (let t = 16.67; t < PATROL_LESSON.still + 20; t += 16.67) {
      r.seek(Math.min(PATROL_LESSON.still, t));
      expect(Number.isInteger(r.tick)).toBe(true);
      expect(Math.abs(r.state.carry)).toBeLessThan(1e-9);
    }
    expect(r.tick).toBe(PATROL_LESSON.still);
    expect(r.state.caught).toBe(1);
    expect(r.state.beetles.some((b) => b.mode === 'net')).toBe(true);
    expect(r.state.stage).toBe('entry');
    expect(r.thumb).toBe(r.state.launcher);
    expect(r.thumb).toBe(SLIDE_END_X);
    // The Islander stands on its rail; the thumb is drawn in the sand below (ShowMe.tsx).
    expect(RAIL_Y).toBe(515);
  });
});

/** The Number Grove round by hand on its rules, one tick at a time. */
function groveByHand(): GroveState {
  let s = createGrove(groveLevel('learn-1')!, GROVE_LESSON.seed);
  let next = 0;
  const due = () => { while (next < GROVE_LESSON.taps.length && GROVE_LESSON.taps[next][0] <= s.tick) s = groveReduce(s, { type: 'pick', slot: GROVE_LESSON.taps[next++][1] }); };
  due();
  while (s.tick < GROVE_LESSON.end) {
    s = groveStep(s, TICK, 1 / TICKS_PER_SECOND);
    due();
  }
  return s;
}

describe('the Number Grove lesson (learn-1)', () => {
  it('is a real round: learn-1 on a seed the planning bot proved for it', () => {
    const round = new GroveLessonRound();
    expect(round.level).toBe(groveLevel('learn-1'));
    expect(provedGrove.levels['learn-1']).toContain(GROVE_LESSON.seed);
    expect(round.state.level).toBe('learn-1');
  });

  it('taps right on the beetle wearing the answer, once they have settled, and nets it first time', () => {
    const tapped: number[] = [];
    let netted = false, prev: GroveState | null = null;
    everyTick(new GroveLessonRound(), (r) => {
      const s = r.state;
      for (const [tick, slot] of GROVE_LESSON.taps) {
        if (s.tick !== tick) continue;
        // The tap is a direct tap: the beetles hover, waiting, and the one tapped wears the answer.
        expect(s.stage === 'ask' || s.glide !== null).toBe(true);
        expect(s.values[slot]).toBe(s.answer);
        tapped.push(slot);
      }
      if (prev && s.matched > prev.matched) {
        netted = true;
        expect(s.netted).toBe(GROVE_LESSON.taps[0][1]);
        expect(s.misses).toBe(0);
      }
      prev = s;
    });
    expect(tapped).toEqual([GROVE_LESSON.taps[0][1]]);
    expect(netted).toBe(true);
    const end = play(new GroveLessonRound(), 1 / 60);
    expect([end.matched, end.misses, end.shots]).toEqual([1, 0, 1]);
    // The Islander glided across under the tapped beetle; it never slid with a finger.
    expect(end.launcher).toBe(SLOT_X[GROVE_LESSON.taps[0][1]]);
    expect(end.phase).toBe('play');
  });

  it('shows the thumb on the tapped beetle for a moment after the tap, and not before or after', () => {
    const [tick, slot] = GROVE_LESSON.taps[0];
    const r = new GroveLessonRound();
    r.seek(tick - 1);
    expect(r.thumb).toBeNull();
    r.seek(tick);
    expect(r.thumb).toEqual({ x: SLOT_X[slot], y: 156, t: 0 });
    r.seek(tick + Math.round((TAP_SHOW * TICKS_PER_SECOND) / 2));
    expect(r.thumb!.t).toBeCloseTo(0.5, 1);
    r.seek(tick + TAP_SHOW * TICKS_PER_SECOND);
    expect(r.thumb).toBeNull();
  });

  it('is the same round as its rules played by hand, however its frames fall, and its still is the netted beetle', () => {
    const want = groveByHand();
    for (const dt of [1 / 60, 1 / 144, 0.25]) expect({ ...play(new GroveLessonRound(), dt), carry: 0 }, `dt ${dt}`).toEqual({ ...want, carry: 0 });
    const r = new GroveLessonRound();
    r.seek(GROVE_LESSON.still);
    expect(r.tick).toBe(GROVE_LESSON.still);
    expect(r.state.stage).toBe('net');
    expect(r.state.netted).toBe(GROVE_LESSON.taps[0][1]);
  });
});
