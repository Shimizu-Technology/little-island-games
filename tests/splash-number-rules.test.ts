/**
 * splash p2.06 (issue #493): Number Splash's rules on the engine seam. Covers the bubbles' measurements (size, speed,
 * hover time and heights, the band, the top), the band ranges, slices and bounces, several cuts in one frame (trail
 * order, then finger touchdown order), finishing, the helped flag, the skill credits, pausing, the absent hazards,
 * and validation of every state a real level reaches. The proofs (always a way forward, the bot) are in
 * splash-number-proofs.test.ts.
 */
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { splashLevels } from '../src/arcade/games/fruit-splash/splash/levels';
import { arcadeOffIds } from '../src/arcade/types';
import { createNumber, leftOf, numberCredit, numberEngine, numberReduce, numberResult, numberStep, validNumber, type NumberState } from '../src/arcade/games/fruit-splash/splash/number';
import { playNumber } from '../src/arcade/games/fruit-splash/splash/numberBot';
import { NUMBER_BANDS, NUMBER_SPLASH_SHIPS, numberLevel, numberLevels, numberSkill, numberTargets } from '../src/arcade/games/fruit-splash/splash/numberLevels';
import { bubbleAt, bubblePhase, inView } from '../src/arcade/games/fruit-splash/splash/numberRules';
import { SLOT_X, SLOT_Y } from '../src/arcade/games/fruit-splash/splash/numberTuning';
import { BAND_HALF, REACH_TOP, TICKS_PER_SECOND } from '../src/arcade/games/fruit-splash/splash/tuning';
import type { LevelId } from '../src/arcade/types';

const TICK = { type: 'tick' } as const;
const H = 1 / TICKS_PER_SECOND;
const lvl = (n: number) => numberLevel(`learn-${n}` as LevelId);
/** Idle play, one tick at a time, to `tick`. */
function idleTo(s: NumberState, tick: number, each?: (s: NumberState) => void) {
  while (s.tick < tick) {
    s = numberStep(s, TICK, H);
    each?.(s);
  }
  return s;
}
/**
 * The same state with this total toward the target showing: a total a child can reach (0 to one short of it), with
 * the fruit sliced to match (plain fruit are 1 each; numbered ones need at least one fruit for a total above 0).
 */
function withTotal(s: NumberState, total: number): NumberState {
  const l = numberLevel(s.level), made = s.targets.slice(0, s.made).reduce((a, b) => a + b, 0);
  const sliced = l.band.plain ? made + total : Math.max(s.sliced, 2 * s.made + (total > 0 ? 1 : 0));
  return { ...s, total, sliced, nextId: Math.max(s.nextId, sliced + s.slots.filter(p => p.bubble).length) };
}
/** The same state with these numbers in these places. */
function withValues(s: NumberState, values: Record<number, number>): NumberState {
  return { ...s, slots: s.slots.map((p, k) => (k in values && p.bubble ? { ...p, bubble: { ...p.bubble, value: values[k] } } : p)) };
}
/** Tick 1300 of add-within-10's first level: all four places hovering. */
function hoveringAll(seed = 11, helper = false) {
  const s = idleTo(createNumber(lvl(3), seed, helper), 1300);
  expect(s.slots.every(p => p.bubble && bubblePhase(p.bubble, s.tick) === 'hovering')).toBe(true);
  return s;
}

describe('the seam', () => {
  it('has create, step, reduce, result and validate, and no result until the level is done', () => {
    expect(Object.keys(numberEngine).sort()).toEqual(['create', 'reduce', 'result', 'step', 'validate']);
    const s = numberEngine.create(lvl(1), 3, false);
    expect(numberEngine.validate(s)).toBe(true);
    expect(numberEngine.result(s)).toBeNull();
    expect(() => numberEngine.create('endless', 1, false)).toThrow();
  });
});

describe('level bands', () => {
  it('sets the ranges: plain fruit to 10, numbers 1–5 to 10, numbers 1–9 to 20', () => {
    expect(NUMBER_BANDS.count).toEqual({ id: 'count', skill: 'num.count-out', plain: true, fruit: [1, 1], targets: [2, 10] });
    expect(NUMBER_BANDS.add10).toEqual({ id: 'add10', skill: 'num.add-within-10', plain: false, fruit: [1, 5], targets: [6, 10] });
    expect(NUMBER_BANDS.add20).toEqual({ id: 'add20', skill: 'num.add-within-20', plain: false, fruit: [1, 9], targets: [10, 20] });
    expect(numberLevels.map(l => l.band.id)).toEqual(['count', 'count', 'add10', 'add10', 'add10', 'add20', 'add20', 'add20']);
    expect(numberLevels.map(l => l.id)).toEqual(['learn-1', 'learn-2', 'learn-3', 'learn-4', 'learn-5', 'learn-6', 'learn-7', 'learn-8']);
  });
  it('makes every target take at least two fruit: the largest fruit is below the smallest target', () => {
    for (const band of Object.values(NUMBER_BANDS)) expect(band.fruit[1], band.id).toBeLessThan(band.targets[0]);
  });
  it('keeps every level inside its band, with 5 to 8 targets each in range and none the same as the one before', () => {
    for (const l of numberLevels) {
      expect(l.count).toBeGreaterThanOrEqual(5);
      expect(l.count).toBeLessThanOrEqual(8);
      expect(l.range[0]).toBeGreaterThanOrEqual(l.band.targets[0]);
      expect(l.range[1]).toBeLessThanOrEqual(l.band.targets[1]);
      for (const seed of l.seeds) {
        const t = numberTargets(l, seed);
        expect(t).toHaveLength(l.count);
        t.forEach((x, i) => {
          expect(x).toBeGreaterThanOrEqual(l.range[0]);
          expect(x).toBeLessThanOrEqual(l.range[1]);
          if (i) expect(x).not.toBe(t[i - 1]);
        });
      }
    }
  });
});

describe('bubbles', () => {
  it('are 0.24 H, rise at 0.25 H/s, hover 4 s and sink at 0.25 H/s', () => {
    const s0 = createNumber(lvl(4), 5, false);
    let s = idleTo(s0, 1);
    const b = s.slots[0].bubble!;
    expect(2 * bubbleAt(b, s.tick).r).toBeCloseTo(0.24, 12);
    const phases: string[] = [], ys: number[] = [];
    for (let t = b.start; t < b.start + 4000; t++) {
      phases.push(inView(b, t) ? bubblePhase(b, t) : 'out');
      ys.push(bubbleAt(b, t).y);
    }
    const first = (p: string) => phases.indexOf(p), last = (p: string) => phases.lastIndexOf(p);
    expect((last('hovering') - first('hovering') + 1) / TICKS_PER_SECOND).toBe(4);
    // Rising and sinking speeds, measured from its places a second apart.
    const r0 = first('rising') + 10, s1 = first('sinking') + 10;
    expect((ys[r0 + TICKS_PER_SECOND] - ys[r0]) / 1).toBeCloseTo(0.25, 12);
    expect((ys[s1] - ys[s1 + TICKS_PER_SECOND]) / 1).toBeCloseTo(0.25, 12);
    // It hovers at its place's height, and leaves view once its top is under the waterline.
    expect(ys[first('hovering')]).toBe(SLOT_Y[0]);
    expect(ys[last('sinking') + 1] + 0.12).toBeLessThanOrEqual(1e-12);
    s = idleTo(s, 10);
    expect(s.slots[0].bubble!.id).toBe(b.id);
  });
  it('with Helper are 0.264 H and rise and sink at 0.19 H/s', () => {
    const s = idleTo(createNumber(lvl(4), 5, true), 1);
    const b = s.slots[0].bubble!;
    expect(2 * bubbleAt(b, 10).r).toBeCloseTo(0.264, 12);
    expect(bubbleAt(b, 10 + TICKS_PER_SECOND).y - bubbleAt(b, 10).y).toBeCloseTo(0.19, 12);
    const sink = b.start + 3000;
    expect(bubblePhase(b, sink)).toBe('sinking');
    expect(bubbleAt(b, sink).y - bubbleAt(b, sink + TICKS_PER_SECOND).y).toBeCloseTo(0.19, 12);
  });
  it('hover at staggered heights between 0.35 H and 0.65 H, never overlapping, inside the band, tops at most 0.79 H', () => {
    expect(new Set(SLOT_Y).size).toBe(4);
    for (const y of SLOT_Y) {
      expect(y).toBeGreaterThanOrEqual(0.35);
      expect(y).toBeLessThanOrEqual(0.65);
    }
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) expect(Math.hypot(SLOT_X[i] - SLOT_X[j], SLOT_Y[i] - SLOT_Y[j])).toBeGreaterThanOrEqual(0.264);
    for (const helper of [false, true]) {
      let most = 0, top = 0, edge = 0;
      idleTo(createNumber(lvl(6), 9, helper), 90 * TICKS_PER_SECOND, s => {
        const shown = s.slots.filter(p => p.bubble && inView(p.bubble, s.tick));
        most = Math.max(most, shown.length);
        for (const p of shown) {
          const at = bubbleAt(p.bubble!, s.tick);
          top = Math.max(top, at.y + at.r);
          edge = Math.max(edge, Math.abs(at.x) + at.r);
        }
      });
      expect(most).toBeLessThanOrEqual(4);
      expect(most).toBe(4);
      expect(top).toBeLessThanOrEqual(0.79);
      expect(top).toBeLessThan(REACH_TOP);
      expect(edge).toBeLessThanOrEqual(BAND_HALF);
    }
  });
  it('lose nothing when they sink, and there is no clock', () => {
    const start = withTotal(createNumber(lvl(7), 3, false), 4);
    const s = idleTo(start, 600 * TICKS_PER_SECOND);
    expect(s.phase).toBe('play');
    expect(s.total).toBe(4);
    expect(s.score).toBe(0);
    expect(s.nextId).toBeGreaterThan(40);
    expect(validNumber(s)).toBe(true);
  });
});

/** One finger swiping straight down a place's column, all in one frame, then the frame ends. */
function swipeColumn(s: NumberState, slot: number, id = 1): NumberState {
  const x = SLOT_X[slot], y = s.slots[slot].bubble ? bubbleAt(s.slots[slot].bubble!, s.tick).y : 0.5;
  s = numberReduce(s, { type: 'down', id, x, y: y + 0.3 });
  s = numberReduce(s, { type: 'move', id, x, y: y - 0.3 });
  s = numberStep(s, TICK, H);
  return numberReduce(s, { type: 'up', id });
}

describe('slices and bounces', () => {
  it('a slice adds its number to the total', () => {
    let s = withValues(withTotal(hoveringAll(), 1), { 1: 4 });
    s = swipeColumn(s, 1);
    expect(s.total).toBe(5);
    expect(s.slots[1].bubble).toBeNull();
    expect(validNumber(s)).toBe(true);
  });
  it('a fruit that would go past the target bounces off unharmed, once per swipe, and costs nothing', () => {
    let s = hoveringAll();
    const target = s.targets[0];
    s = withValues(withTotal(s, target - 2), { 1: 3 });
    const id = s.slots[1].bubble!.id;
    s = numberReduce(s, { type: 'down', id: 1, x: SLOT_X[1], y: 0.95 });
    s = numberReduce(s, { type: 'move', id: 1, x: SLOT_X[1], y: 0.3 });
    s = numberStep(s, TICK, H);
    expect(s.total).toBe(target - 2);
    expect(s.score).toBe(0);
    expect(s.slots[1].bubble?.id).toBe(id);
    expect(s.events.filter(e => e.kind === 'bounce')).toHaveLength(1);
    // The same swipe back up through it: no second bounce.
    s = numberReduce(s, { type: 'move', id: 1, x: SLOT_X[1], y: 0.95 });
    s = numberStep(s, TICK, H);
    expect(s.events.filter(e => e.kind === 'bounce')).toHaveLength(1);
    expect(s.bounces).toBe(1);
    // A new swipe bounces it again.
    s = numberReduce(s, { type: 'up', id: 1 });
    s = swipeColumn(s, 1, 2);
    expect(s.bounces).toBe(2);
    expect(s.total).toBe(target - 2);
    expect(validNumber(s)).toBe(true);
  });
});

describe('several in one frame', () => {
  /** A swipe across the row at 0.39 H reaches place 0 (0.38 H) and place 2 (0.40 H) only. */
  const across = (s: NumberState, from: number, to: number) => {
    s = numberReduce(s, { type: 'down', id: 1, x: from, y: 0.39 });
    s = numberReduce(s, { type: 'move', id: 1, x: to, y: 0.39 });
    return numberStep(s, TICK, H);
  };
  it('takes one trail in the order it reached them; a cut after a target is made counts toward the next', () => {
    const base = hoveringAll();
    const target = base.targets[0], next = base.targets[1];
    const s = withValues(withTotal(base, target - 3), { 0: 3, 2: 2 });
    // Left to right: place 0's 3 makes the target, then place 2's 2 starts the next.
    const ltr = across(s, -0.5, 0.5);
    expect(ltr.made).toBe(1);
    expect(ltr.total).toBe(2);
    expect(leftOf(ltr)).toBe(next - 2);
    expect(ltr.events.map(e => e.kind)).toEqual(['slice', 'made', 'slice']);
    // Right to left: place 2's 2 leaves 1, so place 0's 3 bounces.
    const rtl = across(s, 0.5, -0.5);
    expect(rtl.made).toBe(0);
    expect(rtl.total).toBe(target - 1);
    expect(rtl.events.map(e => e.kind)).toEqual(['slice', 'bounce']);
  });
  it('takes fingers in the order they touched down, whatever order their samples arrive in', () => {
    const base = hoveringAll();
    const target = base.targets[0];
    let s = withValues(withTotal(base, target - 3), { 0: 3, 2: 2 });
    s = numberReduce(s, { type: 'down', id: 7, x: SLOT_X[0], y: 0.6 });
    s = numberReduce(s, { type: 'down', id: 8, x: SLOT_X[2], y: 0.62 });
    // The second finger's sample arrives first in the frame.
    s = numberReduce(s, { type: 'move', id: 8, x: SLOT_X[2], y: 0.2 });
    s = numberReduce(s, { type: 'move', id: 7, x: SLOT_X[0], y: 0.2 });
    s = numberStep(s, TICK, H);
    expect(s.made).toBe(1);
    expect(s.total).toBe(2);
    expect(s.events.map(e => e.kind)).toEqual(['slice', 'made', 'slice']);
    expect(validNumber(s)).toBe(true);
  });
  it('gives a bubble two fingers reach in one frame to the one that touched down first', () => {
    let s = withValues(withTotal(hoveringAll(), 0), { 1: 2 });
    s = numberReduce(s, { type: 'down', id: 4, x: SLOT_X[1], y: 0.9 });
    s = numberReduce(s, { type: 'down', id: 5, x: SLOT_X[1], y: 0.92 });
    s = numberReduce(s, { type: 'move', id: 5, x: SLOT_X[1], y: 0.3 });
    s = numberReduce(s, { type: 'move', id: 4, x: SLOT_X[1], y: 0.3 });
    expect(s.struck.map(c => c.finger)).toEqual([5, 4]);
    s = numberStep(s, TICK, H);
    expect(s.total).toBe(2);
    expect(s.sliced).toBe(1);
  });
  it('takes the frame before a pause freezes the level', () => {
    let s = withValues(withTotal(hoveringAll(), 0), { 1: 2 });
    s = numberReduce(s, { type: 'down', id: 1, x: SLOT_X[1], y: 0.9 });
    s = numberReduce(s, { type: 'move', id: 1, x: SLOT_X[1], y: 0.3 });
    s = numberReduce(s, { type: 'pause' });
    expect(s.total).toBe(2);
    expect(s.hold).toBe('paused');
    expect(validNumber(s)).toBe(true);
    const frozen = numberStep(s, TICK, 5);
    expect(frozen).toBe(s);
    s = numberReduce(numberReduce(s, { type: 'resume' }), { type: 'tap' });
    expect(s.hold).toBe('count');
    s = numberStep(numberStep(s, TICK, 1), TICK, 0.5);
    expect(s.hold).toBe('none');
    expect(s.tick).toBe(1300);
  });
});

describe('finishing, Helper and skills', () => {
  it('finishes every level with all 3 stars and a score of 1 per target, each target popping with a cheer', () => {
    for (const l of numberLevels) {
      const run = playNumber(l, l.seeds[0], { helper: false });
      const r = numberResult(run.state)!;
      expect(r, l.id).toMatchObject({ cleared: true, outcome: 'cleared', stars: 3, score: l.count, helped: false });
      expect(run.state.made).toBe(l.count);
    }
  });
  it('raises one made event per target', () => {
    const l = lvl(5), ids = new Set<string>();
    playNumber(l, l.seeds[2], { helper: false, onFrame: s => s.events.forEach(e => e.kind === 'made' && ids.add(`${e.tick}:${e.made}`)) });
    expect([...ids].map(k => Number(k.split(':')[1])).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });
  it('counts as helped when Helper was on, even if switched off again', () => {
    const l = lvl(4);
    expect(numberResult(playNumber(l, l.seeds[1], { helper: true }).state)!.helped).toBe(true);
    const switched = playNumber(l, l.seeds[1], { helper: false, switches: [{ tick: 400, on: true }, { tick: 800, on: false }] });
    expect(numberResult(switched.state)!.helped).toBe(true);
  });
  it('changes the next bubble when Helper switches, never one already up', () => {
    let s = idleTo(createNumber(lvl(4), 1, false), 200);
    s = numberReduce(s, { type: 'helper', on: true });
    expect(s.slots[0].bubble!.helper).toBe(false);
    s = idleTo(s, 3000);
    expect(s.slots.some(p => p.bubble?.helper)).toBe(true);
    expect(validNumber(s)).toBe(true);
  });
  it('credits num.count-out, num.add-within-10 or num.add-within-20 by band, only those, and only when done', () => {
    expect(numberLevels.map(numberSkill)).toEqual(['num.count-out', 'num.count-out', 'num.add-within-10', 'num.add-within-10', 'num.add-within-10', 'num.add-within-20', 'num.add-within-20', 'num.add-within-20']);
    for (const l of numberLevels) {
      expect(numberCredit(createNumber(l, l.seeds[0], false))).toBeNull();
      expect(numberCredit(playNumber(l, l.seeds[0], { helper: false }).state), l.id).toBe(numberSkill(l));
    }
  });
});

describe('nothing hurts', () => {
  it('has no puffer fish, coconuts, wind or starfruit, and nothing ever takes a point away', () => {
    for (const l of [lvl(2), lvl(5), lvl(8)]) {
      let score = 0, total = 0, made = 0;
      playNumber(l, l.seeds[3], {
        helper: false, onFrame: s => {
          expect(s.score).toBeGreaterThanOrEqual(score);
          if (s.made === made) expect(s.total).toBeGreaterThanOrEqual(total);
          score = s.score;
          total = s.total;
          made = s.made;
          for (const e of s.events) expect(['slice', 'bounce', 'made']).toContain(e.kind);
        },
      });
      const keys = JSON.stringify(createNumber(l, 1, false));
      for (const word of ['puffer', 'coconut', 'wind', 'starfruit']) expect(keys).not.toContain(word);
    }
  });
});

describe('Number Splash stays behind its Phase 2 constant', () => {
  it('is off, unlisted by the play entry, and reachable from nothing outside its own files', () => {
    expect(NUMBER_SPLASH_SHIPS).toBe(false);
    expect([...arcadeOffIds]).toEqual(['fruit-splash', 'tall-order']);
    // The entry lists World 1 alone and credits no skill.
    expect(splashLevels.every(l => l.world === 'w1')).toBe(true);
    const entry = readFileSync('src/arcade/games/fruit-splash/play/entry.tsx', 'utf8');
    expect(entry).toContain('learningSkill: () => null');
    // Only Number Splash's own files import Number Splash's modules.
    const own = new Set(['number.ts', 'numberBot.ts', 'numberLevels.ts', 'numberRules.ts', 'numberTuning.ts'].map(f => join('src/arcade/games/fruit-splash/splash', f)));
    // Static imports and dynamic ones, in either quote.
    const imports = /(?:from|import\()\s*['"][^'"]*\/number(?:Bot|Levels|Rules|Tuning)?['"]/;
    expect(imports.test(`import x from "./splash/numberBot"`)).toBe(true);
    expect(imports.test(`const m = import('../splash/number')`)).toBe(true);
    expect(imports.test(`import { x } from './numbers'`)).toBe(false);
    const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(d => (d.isDirectory() ? walk(join(dir, d.name)) : [join(dir, d.name)]));
    for (const file of walk('src')) {
      if (!/\.(ts|tsx)$/.test(file) || own.has(file)) continue;
      expect(imports.test(readFileSync(file, 'utf8')), file).toBe(false);
    }
  });
});

describe('one frame, one way in (review S1–S3)', () => {
  /** Tick 1300 with 3 left: place 0 carries 3, place 2 carries 2. Taking place 0 first makes the target. */
  const setUp = () => {
    const base = hoveringAll();
    return withValues(withTotal(base, base.targets[0] - 3), { 0: 3, 2: 2 });
  };
  const made = (s: NumberState) => ({ made: s.made, total: s.total, bounces: s.bounces, events: s.events.map(e => e.kind) });
  const FIRST = { made: 1, total: 2, bounces: 0, events: ['slice', 'made', 'slice'] };

  it('keeps touchdown order by finger, even when earlier fingers lift before a later one moves', () => {
    let s = setUp();
    for (const id of [1, 2, 3]) s = numberReduce(s, { type: 'down', id, x: id === 3 ? SLOT_X[2] : SLOT_X[0], y: 0.62 });
    s = numberReduce(s, { type: 'move', id: 2, x: SLOT_X[0], y: 0.2 });
    s = numberReduce(s, { type: 'up', id: 1 });
    s = numberReduce(s, { type: 'up', id: 2 });
    s = numberReduce(s, { type: 'move', id: 3, x: SLOT_X[2], y: 0.2 });
    expect(validNumber(s)).toBe(true);
    s = numberStep(s, TICK, H);
    expect(made(s)).toEqual(FIRST);
  });
  it('ends a frame only when a whole tick moves: half ticks, no time and bad time all keep it', () => {
    const fingers = (s: NumberState) => {
      s = numberReduce(s, { type: 'down', id: 7, x: SLOT_X[0], y: 0.6 });
      return numberReduce(s, { type: 'down', id: 8, x: SLOT_X[2], y: 0.62 });
    };
    // The later finger's sample, then the earlier one's: in one tick, or with half ticks and empty steps between.
    let one = numberReduce(fingers(setUp()), { type: 'move', id: 8, x: SLOT_X[2], y: 0.2 });
    one = numberStep(numberReduce(one, { type: 'move', id: 7, x: SLOT_X[0], y: 0.2 }), TICK, H);
    let split = numberReduce(fingers(setUp()), { type: 'move', id: 8, x: SLOT_X[2], y: 0.2 });
    for (const dt of [H / 2, 0, Number.NaN, -1]) {
      split = numberStep(split, TICK, dt);
      expect(split.struck.length, `dt ${dt}`).toBeGreaterThan(0);
      expect(validNumber(split)).toBe(true);
    }
    split = numberStep(numberReduce(split, { type: 'move', id: 7, x: SLOT_X[0], y: 0.2 }), TICK, H / 2);
    expect(made(one)).toEqual(FIRST);
    expect(split).toEqual(one);
  });
  it('never fails validation, however many touches land and lift in one tick', () => {
    let s = setUp();
    for (let round = 0; round < 12; round++) {
      s = numberReduce(s, { type: 'down', id: 1, x: -0.5, y: 0.39 });
      expect(validNumber(s)).toBe(true);
      s = numberReduce(s, { type: 'move', id: 1, x: 0.5, y: 0.39 });
      expect(validNumber(s), `round ${round}`).toBe(true);
      s = numberReduce(s, { type: 'up', id: 1 });
      expect(validNumber(s)).toBe(true);
    }
    s = numberStep(s, TICK, H);
    expect(validNumber(s)).toBe(true);
    expect(s.made).toBe(1);
  });
  it('keeps a re-touch by the same finger in the same frame: a new swipe bounces the bubble again', () => {
    let s = hoveringAll();
    s = withValues(withTotal(s, s.targets[0] - 2), { 1: 3 });
    for (let k = 0; k < 2; k++) {
      s = numberReduce(s, { type: 'down', id: 1, x: SLOT_X[1], y: 0.95 });
      s = numberReduce(s, { type: 'move', id: 1, x: SLOT_X[1], y: 0.3 });
      s = numberReduce(s, { type: 'up', id: 1 });
    }
    expect(s.struck).toHaveLength(2);
    expect(validNumber(s)).toBe(true);
    s = numberStep(s, TICK, H);
    expect(s.bounces).toBe(2);
  });
  it('stays valid through random inputs, many in one frame', () => {
    let rng = 99, s = createNumber(lvl(6), 5, false);
    const r = () => (rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0) / 2 ** 32;
    for (let i = 0; i < 4000 && s.phase === 'play'; i++) {
      const id = Math.floor(r() * 6), x = r() * 1.2 - 0.6, y = r();
      const pick = r();
      const input = pick < 0.25 ? { type: 'down' as const, id, x, y } : pick < 0.7 ? { type: 'move' as const, id, x, y } : pick < 0.85 ? { type: 'up' as const, id }
        : pick < 0.88 ? { type: 'releaseAll' as const } : pick < 0.89 ? { type: 'pause' as const } : pick < 0.9 ? { type: 'resume' as const } : pick < 0.91 ? { type: 'tap' as const } : { type: 'tick' as const };
      s = numberStep(s, input, r() < 0.5 ? H / 3 : 4 * H);
      expect(validNumber(s), `input ${i}`).toBe(true);
    }
  });
});

describe('a rise when nothing fits (review S4)', () => {
  it('carries exactly what is left', () => {
    let s = hoveringAll();
    // 5 left; slicing place 1's 2 leaves 3, and every other bubble carries 4, so nothing in view fits.
    s = withValues(withTotal(s, s.targets[0] - 5), { 0: 4, 1: 2, 2: 4, 3: 4 });
    s = swipeColumn(s, 1);
    expect(leftOf(s)).toBe(3);
    expect(s.slots[1].bubble).toBeNull();
    s = idleTo(s, s.slots[1].next);
    expect(s.slots[1].bubble!.value).toBe(3);
    expect(s.slots.filter(p => p.bubble && p.bubble.value <= leftOf(s))).toHaveLength(1);
  });
  it('draws when something in view fits', () => {
    let s = hoveringAll();
    s = withValues(withTotal(s, s.targets[0] - 5), { 0: 1, 1: 2, 2: 4, 3: 4 });
    s = swipeColumn(s, 1);
    const seen = new Set<number>();
    // Over many draws, the place's new bubble is not always exactly what's left.
    for (let seed = 1; seed < 40; seed++) seen.add(idleTo({ ...s, rng: seed * 2654435761 >>> 0 }, s.slots[1].next).slots[1].bubble!.value);
    expect(seen.size).toBeGreaterThan(1);
  });
});

describe('validation', () => {
  it('accepts every state a real level reaches, and refuses impossible ones', () => {
    const l = lvl(6);
    let checked = 0;
    const run = playNumber(l, l.seeds[4], { helper: true, switches: [{ tick: 1000, on: false }], onFrame: s => { expect(validNumber(s)).toBe(true); checked++; } });
    expect(checked).toBeGreaterThan(100);
    const mid = hoveringAll(3, false);
    expect(validNumber(mid)).toBe(true);
    const bad: [string, NumberState][] = [
      ['total at the target', withTotal(mid, mid.targets[0])],
      ['score not the targets made', { ...mid, score: 1 }],
      ['a number outside the band', withValues(mid, { 0: 6 })],
      ['a Helper bubble in an unhelped level', { ...mid, slots: mid.slots.map((p, k) => (k ? p : { ...p, bubble: { ...p.bubble!, helper: true } })) }],
      ['other targets', { ...mid, targets: mid.targets.map((t, i) => (i ? t : t + 100)) }],
      ['an extra key', { ...mid, puffed: 0 } as NumberState],
      ['a total with no fruit sliced', { ...mid, total: 2, sliced: 0 }],
      ['plain fruit that do not add up', (() => { const p = idleTo(createNumber(lvl(1), 2, false), 600); return { ...p, total: 1, sliced: 0 }; })()],
      ['a touch out of order', { ...mid, hands: { ...mid.hands, fingers: [] }, touches: [{ id: 1, rank: 0 }], nextTouch: 1 }],
    ];
    for (const [why, s] of bad) expect(validNumber(s), why).toBe(false);
    expect(validNumber(run.state)).toBe(true);
  });
  it('ends the same however time is cut into steps', () => {
    const l = lvl(4);
    // 20 s of play in steps of 1/60, 1/30 and 1/144 s, and in uneven steps, with a swipe at the same tick each time.
    const by = (steps: number[]) => {
      let s = createNumber(l, 77, false);
      for (const dt of steps) {
        if (s.tick === 1200) {
          s = numberReduce(s, { type: 'down', id: 1, x: SLOT_X[1], y: 0.95 });
          s = numberReduce(s, { type: 'move', id: 1, x: SLOT_X[1], y: 0.2 });
          s = numberReduce(s, { type: 'up', id: 1 });
        }
        s = numberStep(s, TICK, dt);
      }
      return { ...s, carry: Math.round(s.carry * 1e9) };
    };
    const even = (n: number) => Array.from({ length: n }, () => 20 / n);
    // Uneven steps of 3, ½, ½ and 6 ticks over and over, 20 s in all: half ticks carry without ending the frame.
    const uneven = Array.from({ length: 1920 }, (_, k) => [3, 0.5, 0.5, 6][k % 4] / TICKS_PER_SECOND);
    const a = by(even(1200));
    expect(a.tick).toBe(4800);
    expect(by(even(600))).toEqual(a);
    expect(by(even(2880))).toEqual(a);
    expect(by(uneven)).toEqual(a);
  });
});
