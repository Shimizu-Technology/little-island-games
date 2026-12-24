/**
 * splash p1.09 (issue #477): big splashes, many fingers and halves (spec-fruit-splash: "Points and stars", "Trail
 * and cut"; design note §1, rule 7, §3 and §5). Swipes and time go in through the engine's own inputs; the score,
 * the chains and the frame come out.
 */
import { describe, expect, it } from 'vitest';
import { splashFrame } from '../src/arcade/games/fruit-splash/play/frame';
import { GLIDE_END, halfAt } from '../src/arcade/games/fruit-splash/play/halves';
import { hudOf } from '../src/arcade/games/fruit-splash/play/run';
import { splashView } from '../src/arcade/games/fruit-splash/play/view';
import { objectAt, tossFlown } from '../src/arcade/games/fruit-splash/splash/arc';
import { LEAD_TICKS, reachWitness, strokeAt } from '../src/arcade/games/fruit-splash/splash/checks';
import { createSplash, splashReduce, splashResult, validSplash, type SplashInput, type SplashState } from '../src/arcade/games/fruit-splash/splash/engine';
import { splashLevels } from '../src/arcade/games/fruit-splash/splash/levels';
import { roundPlan } from '../src/arcade/games/fruit-splash/splash/tosses';
import { TICKS_PER_SECOND } from '../src/arcade/games/fruit-splash/splash/tuning';
import { down, fixed, move, play, round, runTo, up, withFruit, type Cue } from './fixtures/splash';

const apply = (s: SplashState, ...inputs: SplashInput[]) => inputs.reduce(splashReduce, s);
/** The round before its first toss, with nothing else in the air. */
const quiet = (tick = 100) => runTo(round(), tick, fixed(1 / 240));
const bigs = (s: SplashState) => s.events.filter(e => e.kind === 'bigSplash');
/** One tick of play. */
const tick = (s: SplashState) => runTo(s, s.tick + 1, fixed(1 / TICKS_PER_SECOND));
/** Two fruit side by side at the height `y`, and finger 1 swiping across both: 1 point each, the chain still open. */
function twoInOneSwipe(y = 0.5) {
  let s = withFruit(quiet(), [{ x: -0.15, y }, { x: 0.15, y }], 0.105);
  const h = objectAt(s.objects[0], s.tick).y;
  s = apply(s, down(1, -0.4, h), move(1, 0, h));
  expect(s.score).toBe(1);
  s = apply(s, move(1, 0.4, h));
  expect(s.score).toBe(2);
  expect(s.chains).toEqual([expect.objectContaining({ finger: 1, fruit: 2 })]);
  return s;
}

describe('a big splash', () => {
  it('pays its fruit as a bonus when the finger lifts, with one big-splash event and a count for the cheer', () => {
    let s = twoInOneSwipe();
    expect(bigs(s)).toEqual([]);
    s = apply(s, up(1));
    expect(s.score).toBe(4);
    expect(s.chains).toEqual([]);
    expect(bigs(s)).toEqual([expect.objectContaining({ kind: 'bigSplash', fruit: 2, finger: 1, tick: s.tick })]);
    expect(hudOf(s).bigSplashes).toBe(1);
    expect(splashFrame(s, splashView(844, 330), 0, false).bigSplashes).toEqual([expect.objectContaining({ fruit: 2, age: 0 })]);
  });

  it('pays a chain of three its three fruit: 3 points for the fruit and a bonus of 3', () => {
    let s = withFruit(quiet(), [{ x: -0.25, y: 0.5 }, { x: 0, y: 0.5 }, { x: 0.25, y: 0.5 }], 0.095);
    const h = objectAt(s.objects[0], s.tick).y;
    s = apply(s, down(1, -0.4, h), move(1, 0.4, h));
    expect(s.score).toBe(3);
    expect(s.chains).toEqual([expect.objectContaining({ finger: 1, fruit: 3 })]);
    s = apply(s, up(1));
    expect(s.score).toBe(6);
    expect(s.bonus).toBe(3);
    expect(bigs(s)).toEqual([expect.objectContaining({ fruit: 3, finger: 1 })]);
  });

  it('ends when the finger rests, by the tick, with no sample to tell it', () => {
    let s = twoInOneSwipe();
    const cut = s.tick;
    while (s.chains.length) s = tick(s);
    // Rest needs 0.2 s still; the chain closes on that tick, before its 0.3 s run out.
    expect(s.tick - cut).toBe(48);
    expect(s.hands.fingers[0]).toMatchObject({ resting: true });
    expect(s.score).toBe(4);
  });

  it('takes a fruit cut exactly 0.3 s (72 ticks) after the one before, and not one cut a tick later', () => {
    for (const [gap, score] of [[0.3 * TICKS_PER_SECOND, 4], [0.3 * TICKS_PER_SECOND + 1, 2]] as const) {
      let s = withFruit(quiet(), [{ x: 0, y: 0.5 }], 0.105);
      const h = objectAt(s.objects[0], s.tick).y;
      s = apply(s, down(1, -0.4, h), move(1, -0.1, h), move(1, 0.2, h));
      const cut = s.tick;
      // The finger keeps moving, well away from any fruit, so it never rests.
      for (let k = 1; k <= gap; k++) {
        s = tick(s);
        s = apply(s, move(1, -0.2 + 0.08 * Math.sin(k / 6), 0.6 + 0.08 * Math.cos(k / 6)));
      }
      expect(s.tick).toBe(cut + gap);
      const p = s.hands.fingers[0];
      s = withFruit(s, [{ x: p.x + 0.3, y: p.y }], 0.105);
      s = apply(s, move(1, p.x + 0.6, p.y), up(1));
      expect(s.score, `${gap} ticks`).toBe(score);
    }
  });

  it('closes on pause and on a release (the phone flipping) exactly as on a lift', () => {
    const lifted = apply(twoInOneSwipe(), up(1));
    for (const input of [{ type: 'pause' }, { type: 'releaseAll' }] as const) {
      const s = apply(twoInOneSwipe(), input);
      expect(s.score, input.type).toBe(lifted.score);
      expect(bigs(s)).toEqual(bigs(lifted));
    }
  });

  it('lives inside one swipe of one finger: two fingers taking a fruit each make no big splash, and a rest starts a new swipe', () => {
    let s = withFruit(quiet(), [{ x: -0.15, y: 0.5 }, { x: 0.15, y: 0.5 }], 0.105);
    const h = objectAt(s.objects[0], s.tick).y;
    s = apply(s, down(1, -0.15, h + 0.3), down(2, 0.15, h + 0.3), move(1, -0.15, h - 0.3), move(2, 0.15, h - 0.3), up(1), up(2));
    expect(s.score).toBe(2);
    expect(bigs(s)).toEqual([]);
    // One finger: a fruit, a rest, then a fruit.
    s = withFruit(quiet(), [{ x: -0.15, y: 0.5 }], 0.105);
    s = apply(s, down(3, -0.4, h), move(3, 0, h));
    while (!s.hands.fingers[0].resting) s = tick(s);
    s = withFruit(s, [{ x: 0.25, y: 0.6 }], 0.105);
    s = apply(s, move(3, 0.25, objectAt(s.objects[0], s.tick).y), up(3));
    expect(s.score).toBe(2);
    expect(bigs(s)).toEqual([]);
  });

  it("pays the last toss's two fruit, cut while the finger stays down, before the round's result", () => {
    // A served seed whose round ends on a two-fruit toss.
    const found = splashLevels.flatMap(l => l.seeds.map(seed => ({ l, seed, plan: roundPlan(l, seed) }))).find(x => x.plan.at(-1)!.objects.length === 2)!;
    const last = tossFlown(found.plan.at(-1)!.objects, false, found.plan.length - 1), w = reachWitness(last)!;
    const cues: Cue[] = [{ tick: w.t0 - LEAD_TICKS, input: down(9, strokeAt(w, w.t0 - LEAD_TICKS).x, strokeAt(w, w.t0 - LEAD_TICKS).y) }];
    for (let t = w.t0 - LEAD_TICKS + 1; t <= Math.max(...w.cuts); t++) cues.push({ tick: t, input: move(9, strokeAt(w, t).x, strokeAt(w, t).y) });
    let before: SplashState | null = null;
    const end = play(createSplash(found.l, found.seed, false), cues, fixed(1 / 60), Infinity, s => {
      expect(validSplash(s)).toBe(true);
      if (s.phase === 'play') before = s;
    });
    expect(end.phase).toBe('done');
    // The finger is still down: the chain was open on the last tick of play, and closed with the round.
    expect(before!.chains).toEqual([expect.objectContaining({ finger: 9, fruit: 2 })]);
    // The open chain's fruit are already counted: a forged bonus for them on top is refused.
    const open = before!;
    expect(validSplash({ ...open, bonus: open.bonus + 2, bigSplashes: open.bigSplashes + 1, score: open.score + 2 })).toBe(false);
    expect(end.chains).toEqual([]);
    expect(end.score).toBe(end.sliced + 2);
    expect(splashResult(end)!.score).toBe(end.sliced + 2);
    expect(bigs(end).at(-1)).toMatchObject({ fruit: 2, finger: 9 });
  });

  it("pays an open chain on Free Play's Finish, before the result", () => {
    let s = withFruit(runTo(createSplash('endless', 4, false), 100, fixed(1 / 240)), [{ x: -0.15, y: 0.5 }, { x: 0.15, y: 0.5 }], 0.105);
    const h = objectAt(s.objects[0], s.tick).y;
    s = apply(s, down(1, -0.4, h), move(1, 0.4, h), { type: 'finish' });
    expect(splashResult(s)).toMatchObject({ outcome: 'stopped', score: 4 });
  });
});

describe('many fingers', () => {
  it('lets four fingers each leave a trail and cut at once, all adding to one score', () => {
    const xs = [-0.3, -0.1, 0.1, 0.3];
    let s = withFruit(quiet(), xs.map(x => ({ x, y: 0.5 })), 0.095);
    const h = objectAt(s.objects[0], s.tick).y;
    s = apply(s, ...xs.map((x, i) => down(i + 1, x, h + 0.25)));
    for (let k = 1; k <= 8; k++) {
      s = tick(s);
      s = apply(s, ...xs.map((x, i) => move(i + 1, x, h + 0.25 - (0.5 * k) / 8)));
    }
    expect(s.score).toBe(4);
    expect(new Set(s.events.filter(e => e.kind === 'split').map(e => e.kind === 'split' && e.finger))).toEqual(new Set([1, 2, 3, 4]));
    const frame = splashFrame(s, splashView(1133, 744), 0, false);
    expect(frame.trails.map(t => t.finger)).toEqual([1, 2, 3, 4]);
    for (const t of frame.trails) expect(t.points.length).toBeGreaterThan(1);
  });
});

describe('halves', () => {
  const views = [splashView(1280, 700), splashView(844, 330), splashView(1133, 744), splashView(744, 1133), splashView(390, 844, undefined, 100)];
  const split = (x: number, y: number, dx: number, dy: number) => ({ kind: 'split' as const, tick: 0, id: 0, look: 0, x, y, r: 0.11, dx, dy, finger: 1, swipe: 0 });

  it('turn to the swipe, push apart at 0.3–1.3 H/s for 0.15 s, and glide into the basket within 1.2 s of the split', () => {
    for (const view of views) for (const x of [-0.3, 0, 0.3]) for (const y of [0.1, 0.5, 0.85]) for (const [dx, dy] of [[1, 0], [0, -1], [-0.6, 0.8]]) {
      const e = split(x, y, dx, dy);
      const [a, b] = halfAt(e, view.basket, 0);
      expect(a.angle).toBeCloseTo(Math.atan2(dy, dx), 12);
      expect(b.angle).toBeCloseTo(Math.atan2(dy, dx), 12);
      // For 0.15 s each half moves straight out across the swipe, at one speed inside 0.3–1.3 H/s.
      const len = Math.hypot(dx, dy), speeds: number[] = [];
      for (const t of [0.05, 0.1, 0.15]) for (const h of halfAt(e, view.basket, t)) {
        expect(((h.x - x) * dx + (h.y - y) * dy) / len).toBeCloseTo(0, 12);
        speeds.push(Math.hypot(h.x - x, h.y - y) / t);
      }
      for (const v of speeds) {
        expect(v).toBeCloseTo(speeds[0], 9);
        expect(v).toBeGreaterThanOrEqual(0.3);
        expect(v).toBeLessThanOrEqual(1.3);
      }
      // Then the glide takes over and the halves leave the line across the swipe.
      for (const h of halfAt(e, view.basket, 0.2)) expect(Math.abs(((h.x - x) * dx + (h.y - y) * dy) / len)).toBeGreaterThan(1e-6);
      expect(GLIDE_END).toBeLessThanOrEqual(1.2);
      for (const h of halfAt(e, view.basket, GLIDE_END - 1e-6)) expect(Math.hypot(h.x - view.basket.x, h.y - view.basket.y)).toBeLessThan(0.01);
      expect(halfAt(e, view.basket, GLIDE_END)).toEqual([]);
    }
  });

  it("can't be cut: a trail through them cuts nothing", () => {
    let s = twoInOneSwipe();
    s = apply(s, up(1));
    const score = s.score, view = splashView(844, 330);
    for (let k = 0; k < 40; k++) {
      s = runTo(s, s.tick + 6, fixed(1 / 60));
      for (const h of splashFrame(s, view, 0, false).halves) s = apply(s, down(20 + k, h.x - 0.2, h.y), move(20 + k, h.x + 0.2, h.y), up(20 + k));
    }
    expect(s.score).toBe(score);
    expect(s.sliced).toBe(2);
  });
});

