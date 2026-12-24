/**
 * splash p1.11 (issue #479): the planning bot plays like a slow, slightly shaky child (spec-fruit-splash: "Fairness";
 * design note §4, "The bot"). It is given only a `Sight`, and every stroke it plays keeps the limits: it reacts 0.35 s
 * late, swipes no faster than 3 H/s, samples at 60 Hz, and lifts its finger at least 0.15 s between strokes, in clean
 * runs and in every one of the ten shaky patterns, Helper off and on, where each stroke moves whole 0.05 s early or late.
 *
 * The limits are checked here against the issue's own numbers, never the bot's constants, so a bot retuned past them
 * fails. Normal CI checks one served seed of every level; LITTLE_ISLAND_SLOW_QA=1 checks every served seed.
 */
import { describe, expect, it } from 'vitest';
import {
  decodeStrokes, encodeStrokes, liftOf, planStroke, playedProblems, playRound, replay, shakeOf, shifted, sightOf, strokePoint, strokeValue,
  type Played, type Sight, type Stroke,
} from '../src/arcade/games/fruit-splash/splash/bot';
import * as bot from '../src/arcade/games/fruit-splash/splash/bot';
import { splashLevels, type SplashLevel } from '../src/arcade/games/fruit-splash/splash/levels';
import { TICKS_PER_SECOND } from '../src/arcade/games/fruit-splash/splash/tuning';
import { fixed, play, round, withFruit } from './fixtures/splash';

const SLOW_QA = process.env.LITTLE_ISLAND_SLOW_QA === '1';
/** The issue's numbers. */
const REACTION_S = 0.35, MAX_H_PER_S = 3, LIFT_S = 0.15, SHAKE_S = 0.05, PATTERNS = 10, SAMPLE_HZ = 60;

/** Every limit, measured from the strokes the engine was fed, in the issue's own numbers. */
function limits(strokes: readonly Played[]): string[] {
  const out: string[] = [];
  const tick = 1 / TICKS_PER_SECOND;
  strokes.forEach((p, n) => {
    const k = p.stroke;
    for (let i = 1; i < k.samples; i++) {
      const a = strokePoint(k, i - 1), b = strokePoint(k, i), dt = TICKS_PER_SECOND / SAMPLE_HZ * tick;
      if (Math.hypot(b.x - a.x, b.y - a.y) / dt > MAX_H_PER_S + 1e-12) out.push(`stroke ${n}: ${(Math.hypot(b.x - a.x, b.y - a.y) / dt).toFixed(3)} H/s`);
    }
    if ((k.down - p.sight) * tick < REACTION_S - 1e-9) out.push(`stroke ${n}: touches down ${((k.down - p.sight) * tick).toFixed(3)} s after what it saw`);
    if ((p.decided - p.sight) * tick < REACTION_S - 1e-9) out.push(`stroke ${n}: decided ${((p.decided - p.sight) * tick).toFixed(3)} s after what it saw`);
    if (k.down < p.decided) out.push(`stroke ${n}: touches down before it was decided`);
    if (n && (k.down - liftOf(strokes[n - 1].stroke)) * tick < LIFT_S - 1e-9) out.push(`stroke ${n}: lifted ${((k.down - liftOf(strokes[n - 1].stroke)) * tick).toFixed(3)} s`);
    if (k.down % (TICKS_PER_SECOND / SAMPLE_HZ)) out.push(`stroke ${n}: off the 60 Hz grid`);
  });
  return out;
}

const sample = splashLevels.map((level, i) => ({ level, seed: level.seeds[(i * 3) % level.seeds.length] }));
const every = splashLevels.flatMap(level => level.seeds.map(seed => ({ level, seed })));

function checkLimits(rounds: readonly { level: SplashLevel; seed: number }[]) {
  for (const { level, seed } of rounds) {
    for (const helper of [false, true]) {
      const run = playRound(level, seed, helper);
      expect(limits(run.strokes), `${level.id} seed ${seed} clean`).toEqual([]);
      expect(playedProblems(run.strokes)).toEqual([]);
      // The strokes are the whole of what the engine was fed: played back, they reach the same round.
      expect(replay(level, seed, helper, run.strokes.map(p => p.stroke)), `${level.id} seed ${seed}`).toEqual(run.state);
    }
    for (const helper of [false, true]) for (let pattern = 0; pattern < PATTERNS; pattern++) {
      const run = playRound(level, seed, helper, { shaky: pattern });
      expect(limits(run.strokes), `${level.id} seed ${seed} Helper ${helper} pattern ${pattern}`).toEqual([]);
      expect(replay(level, seed, helper, run.strokes.map(p => p.stroke))).toEqual(run.state);
    }
  }
}

describe('the planning bot', () => {
  it('uses the issue\'s numbers: 0.35 s reaction, 3 H/s, 0.15 s lift, 0.05 s shake, ten patterns, 60 Hz samples', () => {
    expect(bot.REACTION_TICKS).toBe(REACTION_S * TICKS_PER_SECOND);
    expect(bot.MAX_SPEED).toBe(MAX_H_PER_S);
    expect(bot.LIFT_TICKS).toBe(LIFT_S * TICKS_PER_SECOND);
    expect(bot.SHAKE_TICKS).toBe(SHAKE_S * TICKS_PER_SECOND);
    expect(bot.SHAKY_PATTERNS).toBe(PATTERNS);
    expect(bot.SAMPLE_TICKS).toBe(TICKS_PER_SECOND / SAMPLE_HZ);
    expect(bot.SPEEDS).toEqual([0.8, 1.35, 1.9, 2.45, 3]);
    expect(bot.START_STEP).toBe(TICKS_PER_SECOND / 15);
    expect(bot.STARTS * bot.START_STEP).toBe(TICKS_PER_SECOND);
    expect([bot.END_ROOM, bot.PUFFER_MISS, bot.GRID]).toEqual([0.04, 0.04, 1024]);
  });

  it('is given only a Sight: what is in the air, as it was, and its own Helper switch', () => {
    let s = round(5);
    s = play(s, [], fixed(1 / 60), 1000);
    const sight = sightOf(s);
    expect(Object.keys(sight).sort()).toEqual(['helper', 'objects', 'tick']);
    expect(sight.objects.length).toBeGreaterThan(0);
    for (const o of sight.objects) expect(Object.keys(o).sort()).toEqual(['id', 'kind', 'pull', 'r', 'vx', 'vy', 'x', 'y']);
    // A Sight made by hand, with nothing of the engine behind it, is planned for: one fruit hanging at its top.
    const hand: Sight = { tick: 100, helper: false, objects: [{ id: 0, kind: 'fruit', x: 0, y: 0.7, vx: 0, vy: 0, r: 0.11, pull: 1.3 }] };
    const plan = planStroke(hand, 120, new Set());
    expect(plan?.points).toBe(1);
    expect(plan!.stroke.down).toBe(120);
  });

  it('refuses any line within 0.04 H of a puffer fish\'s cut circle', () => {
    const fruit = { id: 0, kind: 'fruit', x: 0, y: 0.7, vx: 0, vy: 0, r: 0.11, pull: 1.3 };
    const puffer = { id: 1, kind: 'puffer', x: 0.3, y: 0.7, vx: 0, vy: 0, r: 0.1, pull: 1.3 };
    const live = [fruit, puffer].map(o => ({ o, puffer: o.kind === 'puffer' }));
    // A level stroke from the left that ends 0.15 H right of the fruit's centre comes 0.01 H inside the 0.04 H room.
    const toward: Stroke = { down: 100, from: [-307, 717], step: [51, 0], samples: 10 };
    expect(strokePoint(toward, 9).x).toBeCloseTo(0.148, 3);
    expect(strokeValue(toward, live, 100).points).toBe(-1);
    // Stopped 0.02 H sooner, it keeps the room and cuts the fruit.
    expect(strokeValue({ ...toward, from: [-327, 717] }, live, 100).points).toBe(1);
    // The plan it keeps cuts the fruit and stays clear of the puffer by more than its cut circle and 0.04 H.
    const plan = planStroke({ tick: 100, helper: false, objects: [fruit, puffer] }, 100, new Set())!;
    expect(plan.points).toBe(1);
    for (let i = 0; i < plan.stroke.samples; i++) {
      const p = strokePoint(plan.stroke, i);
      expect(Math.hypot(p.x - puffer.x, p.y - puffer.y)).toBeGreaterThan(puffer.r + 0.02 + 0.04);
    }
  });

  it('with refusePuffers off, goes on past a puffer fish to tell every fruit a stroke already played has cut', () => {
    // Fruit either side of a puffer fish, on one level line: the stroke passes through all three.
    const objects = [
      { id: 0, kind: 'fruit', x: -0.3, y: 0.7, vx: 0, vy: 0, r: 0.11, pull: 1.3 },
      { id: 1, kind: 'puffer', x: 0, y: 0.7, vx: 0, vy: 0, r: 0.08, pull: 1.3 },
      { id: 2, kind: 'fruit', x: 0.3, y: 0.7, vx: 0, vy: 0, r: 0.11, pull: 1.3 },
    ];
    const live = objects.map(o => ({ o, puffer: o.kind === 'puffer' }));
    const across: Stroke = { down: 100, from: [-614, 717], step: [51, 0], samples: 25 };
    expect(strokePoint(across, 24).x).toBeCloseTo(0.596, 3);
    // Refused, the line is worth nothing and stops at the puffer fish: only the fruit before it is told.
    expect(strokeValue(across, live, 100)).toEqual({ points: -1, cut: [0] });
    // With refusePuffers off it goes on: both fruit, cut within 0.3 s of each other, one big splash, never the puffer fish.
    expect(strokeValue(across, live, 100, { refusePuffers: false })).toEqual({ points: 4, cut: [0, 2] });
  });

  it('cuts a pair as one big splash where the engine would', () => {
    // Two fruit side by side at their tops: one stroke through both is worth 2 fruit and 2 bonus.
    const s = withFruit(round(3), [{ x: -0.12, y: 0.75 }, { x: 0.12, y: 0.75 }]);
    const fruit = s.objects.slice(-2);
    const sight: Sight = { ...sightOf({ ...s, objects: fruit }), objects: sightOf({ ...s, objects: fruit }).objects.map(o => ({ ...o, vy: 0 })) };
    const plan = planStroke(sight, s.tick, new Set())!;
    expect(plan.points).toBe(4);
  });

  it('keeps every limit in clean runs and in all ten shaky patterns, Helper off and on (a served seed of every level)', () => {
    checkLimits(sample);
  }, 120000);

  it.runIf(SLOW_QA)('keeps every limit over every served seed (slow QA)', () => {
    checkLimits(every);
  }, 600000);

  it('shakes each stroke whole 0.05 s early or late, ten fixed patterns per seed, each its own', () => {
    const seed = splashLevels[7].seeds[0];
    const patterns = Array.from({ length: PATTERNS }, (_, p) => { const s = shakeOf(seed, p); return Array.from({ length: 40 }, s); });
    for (const p of patterns) for (const d of p) expect(Math.abs(d)).toBe(SHAKE_S * TICKS_PER_SECOND);
    expect(new Set(patterns.map(p => p.join())).size).toBe(PATTERNS);
    expect(patterns.flat().filter(d => d > 0).length / patterns.flat().length).toBeGreaterThan(0.3);
    // The same seed and pattern, the same shakes.
    expect(Array.from({ length: 40 }, shakeOf(seed, 3))).toEqual(patterns[3]);
    // And a shaky run really is shaken: its strokes are not the clean run's.
    const level = splashLevels[7];
    const clean = playRound(level, seed, false), shaky = playRound(level, seed, false, { shaky: 0 });
    expect(encodeStrokes(shaky.strokes.map(p => p.stroke))).not.toBe(encodeStrokes(clean.strokes.map(p => p.stroke)));
  });

  it('stores strokes as text that decodes to the same tick-stamped 1/1024 H points', () => {
    const level = splashLevels[4], run = playRound(level, level.seeds[0], false);
    const strokes = run.strokes.map(p => p.stroke);
    expect(decodeStrokes(encodeStrokes(strokes))).toEqual(strokes);
    for (const k of strokes) for (let i = 0; i < k.samples; i++) {
      const p = strokePoint(k, i);
      expect(Number.isInteger(p.x * 1024) && Number.isInteger(p.y * 1024)).toBe(true);
    }
  });

  describe('planted faults', () => {
    const level = splashLevels[7], seed = level.seeds[0];
    const clean = playRound(level, seed, false);

    it('a bot that swipes at 3.5 H/s fails the speed limit', () => {
      const fast = clean.strokes.map(p => ({ ...p, stroke: { ...p.stroke, step: [Math.round(p.stroke.step[0] * 3.5 / 3), Math.round(p.stroke.step[1] * 3.5 / 3)] as const } }));
      expect(limits(fast).some(l => / H\/s$/.test(l))).toBe(true);
      expect(playedProblems(fast).some(l => /faster than 3 H\/s/.test(l))).toBe(true);
    });

    it('shaky shifts applied without the planning margin leave a lift under 0.15 s', () => {
      // The clean run's strokes, each shaken 0.05 s as planned with no margin.
      const shake = shakeOf(seed, 0);
      const unmargined = clean.strokes.map(p => ({ ...p, stroke: shifted(p.stroke, shake()) }));
      expect(limits(unmargined).some(l => /lifted 0\.1/.test(l) || /before it was decided/.test(l))).toBe(true);
      expect(playedProblems(unmargined).length).toBeGreaterThan(0);
    });

    it('a stroke planned from a sight under 0.35 s old fails the reaction limit', () => {
      // Each stroke decided from a sight 0.333 s old.
      const eager = clean.strokes.map(p => ({ ...p, sight: p.decided - 80 }));
      expect(limits(eager).some(l => /after what it saw/.test(l))).toBe(true);
      expect(playedProblems(eager).some(l => /under 0\.35 s/.test(l))).toBe(true);
    });
  });
});

