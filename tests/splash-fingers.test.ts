/**
 * splash p1.08 (issue #476): fingers and cuts on the engine seam (design note §1, rules 3–5; spec-fruit-splash:
 * "Trail and cut"). Swipes and time go in through the engine's own inputs; splits and the score come out.
 */
import { describe, expect, it } from 'vitest';
import { objectAt } from '../src/arcade/games/fruit-splash/splash/arc';
import { splashReduce, type SplashInput, type SplashState } from '../src/arcade/games/fruit-splash/splash/engine';
import { down, fixed, move, round, runTo, up, withFruit } from './fixtures/splash';

const apply = (s: SplashState, ...inputs: SplashInput[]) => inputs.reduce(splashReduce, s);
/** The round before its first toss, at `tick`, with nothing else in the air. */
const quiet = (tick = 100) => runTo(round(), tick, fixed(1 / 240));
const at = (s: SplashState, id: number) => objectAt(s.objects.find(o => o.id === id)!, s.tick);
const splits = (s: SplashState) => s.events.filter(e => e.kind === 'split');

describe('a cut runs along each segment between samples', () => {
  it('cuts a fruit between two samples 0.5 H apart on either side of it', () => {
    let s = withFruit(quiet(), [{ x: 0, y: 0.5 }]);
    const f = at(s, s.objects[0].id);
    s = apply(s, down(1, -0.25, f.y));
    s = runTo(s, s.tick + 4, fixed(1 / 240));
    const g = at(s, s.objects[0].id);
    s = apply(s, move(1, 0.25, g.y));
    expect(s.score).toBe(1);
    expect(s.objects).toHaveLength(0);
  });

  it("starts a fast swipe's first segment at the touchdown point", () => {
    let s = withFruit(quiet(), [{ x: 0, y: 0.5 }]);
    const y = at(s, s.objects[0].id).y;
    s = apply(s, down(1, -0.2, y), move(1, 0.2, y), up(1));
    expect(s.score).toBe(1);
  });

  it('splits on the sample that reaches it, with no pause, for 1 point', () => {
    let s = withFruit(quiet(), [{ x: 0, y: 0.5 }]);
    const y = at(s, s.objects[0].id).y;
    s = apply(s, down(1, -0.3, y));
    const before = s.tick;
    s = apply(s, move(1, 0.3, y));
    expect(s.tick).toBe(before);
    expect(splits(s)).toEqual([expect.objectContaining({ tick: before, finger: 1 })]);
    expect(s.hold).toBe('none');
  });
});

describe('a resting finger never slices', () => {
  it('a held thumb never cuts a fruit rising through it', () => {
    let s = quiet();
    s = withFruit(s, [{ x: 0, y: 0.05 }]);
    const thumb = { x: 0, y: 0.45 };
    s = apply(s, down(1, thumb.x, thumb.y));
    // The thumb sits still (no samples at all), then trembles (every point within 0.0145 H of the others) while the fruit rises through it.
    const id = s.objects[0].id;
    let closest = Infinity;
    s = runTo(s, s.tick + 60, fixed(1 / 60), t => { if (t.objects.length) closest = Math.min(closest, Math.hypot(at(t, id).x - thumb.x, at(t, id).y - thumb.y)); });
    for (let k = 0; k < 40; k++) {
      s = runTo(s, s.tick + 4, fixed(1 / 60), t => { if (t.objects.length) closest = Math.min(closest, Math.hypot(at(t, id).x - thumb.x, at(t, id).y - thumb.y)); });
      s = apply(s, move(1, thumb.x + (k % 2 ? 0.006 : -0.006), thumb.y + (k % 3 ? 0.004 : -0.004)));
    }
    // The fruit's centre passed right under the thumb.
    expect(closest).toBeLessThan(0.01);
    expect(s.score).toBe(0);
    expect(splits(s)).toHaveLength(0);
  });

  it('rests by the tick, with no samples at all', () => {
    let s = apply(quiet(), down(1, 0.1, 0.4));
    s = runTo(s, s.tick + 47, fixed(1 / 240));
    expect(s.hands.fingers[0].resting).toBe(false);
    s = runTo(s, s.tick + 1, fixed(1 / 240));
    expect(s.hands.fingers[0]).toMatchObject({ resting: true, cutting: false, ax: 0.1, ay: 0.4 });
  });

  it('a finger creeping at 0.09 H/s never cuts, over 2 s', () => {
    let s = apply(quiet(), down(1, -0.09, 0.4));
    const step = (0.09 * 4) / 240;
    let x = -0.09;
    for (let k = 0; k < 120; k++) {
      // Halfway, a fruit rises right under the creeping finger.
      if (k === 60) s = withFruit(s, [{ x, y: 0.4 }]);
      s = runTo(s, s.tick + 4, fixed(1 / 60));
      x += step;
      s = apply(s, move(1, x, 0.4));
      expect(s.hands.fingers[0].cutting, `sample ${k}`).toBe(false);
    }
    expect(s.score).toBe(0);
  });

  for (const [speed, sample] of [[0.6, 2], [0.15, 8]] as const) {
    it(`after a rest, cuts again on the sample that first reaches 0.02 H from its rest point (${speed} H/s at 60 Hz)`, () => {
      let s = apply(quiet(), down(1, 0, 0.3));
      s = runTo(s, s.tick + 120, fixed(1 / 60));
      expect(s.hands.fingers[0].resting).toBe(true);
      const per = (speed * 4) / 240 + 1e-12;
      let first = -1;
      for (let k = 1; k <= 12; k++) {
        s = runTo(s, s.tick + 4, fixed(1 / 60));
        s = apply(s, move(1, k * per, 0.3));
        if (first < 0 && s.hands.fingers[0].cutting) first = k;
      }
      expect(first).toBe(sample);
    });
  }
});

describe('up to four fingers', () => {
  it('a fifth finger never cuts, even after a slot frees, until it lifts and touches again', () => {
    let s = withFruit(quiet(), [{ x: 0, y: 0.5 }, { x: 0.25, y: 0.5 }]);
    const y = at(s, s.objects[0].id).y;
    s = apply(s, down(1, -0.4, 0.1), down(2, -0.4, 0.2), down(3, -0.4, 0.3), down(4, -0.4, 0.4));
    s = apply(s, down(5, -0.2, y), move(5, 0.05, y));
    expect(s.score).toBe(0);
    s = apply(s, up(1), move(5, 0.4, y));
    expect(s.score).toBe(0);
    expect(s.hands.fingers.map(f => f.id)).toEqual([2, 3, 4]);
    s = apply(s, up(5), down(5, -0.2, y), move(5, 0.4, y));
    expect(s.score).toBe(2);
  });

  it('four fingers cut four fruit on one tick, for 4 points', () => {
    const xs = [-0.3, -0.1, 0.1, 0.3];
    let s = withFruit(quiet(), xs.map(x => ({ x, y: 0.5 })), 0.105);
    const y = at(s, s.objects[0].id).y;
    s = apply(s, ...xs.map((x, i) => down(i + 1, x, y + 0.2)));
    const tick = s.tick;
    s = apply(s, ...xs.map((x, i) => move(i + 1, x, y - 0.2)));
    expect(s.score).toBe(4);
    expect(splits(s).map(e => [e.tick, e.kind === 'split' && e.finger])).toEqual([[tick, 1], [tick, 2], [tick, 3], [tick, 4]]);
  });
});
