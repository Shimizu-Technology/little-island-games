/**
 * splash p1.21 review: every loop in Fruit Splash that steps a value until a condition holds ends by construction,
 * whatever the floats do. Each case here runs under a short timeout.
 *
 * - **The −3's move down past the chrome** (play/puffLabel). A box moved to a piece's bottom plus the outline, then
 *   checked against that bottom minus the outline, can come out a hair short in floats: with a bottom of 126.2,
 *   (126.2 + 2) − 2 is 126.19999999999999. The old open-ended loop then moved it to the same place for ever and the game
 *   froze. Now: that case, a sweep of fractional chrome bottoms, real upright and sideways layouts at large text with
 *   the insets that hit it, and stacked chrome. Each finishes, and the label never meets the chrome.
 * - **The bot's stepping to a tick** (splash/bot stepTo) and **the lesson's seek** (play/lesson): a held round takes no
 *   time, so a loop stepping until the tick is reached would never end; now each stops when a step plays nothing.
 * - **The bot's shrinking of a stroke step** (splash/bot lineStroke): for a speed no step can meet (0 or below 0) it
 *   used to shrink for ever at a zero step; now it stops after |sx| + |sy| shrinks.
 * - **The checks' stroke walks** (splash/checks strokeCuts): a stroke that never leaves its touchdown used to step
 *   its gate for ever, and a stroke that misses walked on a tick at a time to any `until` (Infinity, 1e12), or for ever
 *   from a tick where adding one changes nothing (1e20, -Infinity). Now a tick, end or step that is not a safe finite
 *   number cuts nothing, the walk ends at the last landing, and both walks are bounded by that span.
 *
 * Checked and fine as they were (each bounded by an integer that moves every pass, or by a length, or a fixed count):
 * the engine's event trim, Free Play's look-back (`freeBack`), the finger trace trim, the round plan's redraws (it
 * throws past REDRAWS), chain closing, the ramp's toss schedule, a lesson swipe's moves, the proofs' fixed attempts, the
 * checks' start search and tick loops, and the lagoon's fixed-count geometry loops.
 */
import { describe, expect, it } from 'vitest';
import { puffLabelBox, PUFF_OUTLINE } from '../src/arcade/games/fruit-splash/play/puffLabel';
import { screenToLagoon, splashView, type Rect, type SplashView } from '../src/arcade/games/fruit-splash/play/view';
import { REACH_TOP, TICKS_PER_SECOND } from '../src/arcade/games/fruit-splash/splash/tuning';
import { createSplash, splashReduce } from '../src/arcade/games/fruit-splash/splash/engine';
import { splashLevel } from '../src/arcade/games/fruit-splash/splash/levels';
import { lineStroke, stepTo } from '../src/arcade/games/fruit-splash/splash/bot';
import { strokeCuts } from '../src/arcade/games/fruit-splash/splash/checks';
import { SplashLessonRound, WORLD_1_LESSON } from '../src/arcade/games/fruit-splash/play/lesson';

const QUICK = { timeout: 5000 };
/** One fruit in the air for a second from tick 100, highest (0.5 H, in the middle) on tick 160. */
const FRUIT = { id: 1, kind: 'fruit', launch: 100, land: 340, x0: 0, vx: 0, vy: 2, pull: 4, r: 0.05 };
/** A steady 0.8 H/s stroke across the fruit at its highest point, and the same stroke far from it. */
const ACROSS_IT = { t0: 160, from: { x: -0.1, y: 0.5 }, step: { x: 0.8 / TICKS_PER_SECOND, y: 0 } };
const FAR_OFF = { ...ACROSS_IT, from: { x: -0.1, y: 5 } };
type Chrome = Parameters<typeof puffLabelBox>[0];

/** How far the label's box (outline included) stands from `r`: negative where they overlap. */
function apart(b: { left: number; top: number; width: number; height: number }, r: Rect): number {
  const o = PUFF_OUTLINE;
  return Math.max(r.x - (b.left + b.width + o), b.left - o - (r.x + r.width), r.y - (b.top + b.height + o), b.top - o - (r.y + r.height));
}
const chromeOf = (v: Chrome) => [v.header, v.score, v.finish, v.pause].filter((r): r is Rect => !!r);
function expectClear(v: Chrome, at: { x: number; y: number }) {
  const b = puffLabelBox(v, at);
  for (const r of chromeOf(v)) expect(apart(b, r), `cut ${at.x}, ${at.y}`).toBeGreaterThanOrEqual(-1e-6);
  expect(b.top - PUFF_OUTLINE).toBeGreaterThanOrEqual(v.insets.top - 1e-6);
  expect(b.top + b.height + PUFF_OUTLINE).toBeLessThanOrEqual(v.height + 1e-6);
  return b;
}

/** A plain view whose only chrome near the top is a header ending at `bottom` (the score and Finish far down a corner). */
function synthetic(bottom: number, extra: Rect[] = []): Chrome {
  const far: Rect = { x: 990, y: 790, width: 4, height: 4 };
  return {
    H: 400, origin: { x: 500, y: 700 }, width: 1000, height: 800, insets: { top: 0, bottom: 0, left: 0, right: 0 },
    header: { x: 0, y: 20, width: 1000, height: bottom - 20 }, score: extra[0] ?? far, finish: extra[1] ?? far, pause: null,
  };
}
/** The lagoon point whose cut puts the label's first try (beside the fish) at screen height `y`. */
const cutAt = (v: Chrome, y: number, x = 0.1) => ({ x, y: (v.origin.y - y) / v.H });

describe('loops end by construction', () => {
  it('the −3 moves down past a header ending at 126.2, where (126.2 + 2) − 2 < 126.2', QUICK, () => {
    expect((126.2 + PUFF_OUTLINE) - PUFF_OUTLINE).toBeLessThan(126.2);
    const v = synthetic(126.2), b = expectClear(v, cutAt(v, 110));
    expect(b.top).toBeCloseTo(126.2 + PUFF_OUTLINE, 9);
  });

  it('the −3 clears a sweep of fractional header bottoms', QUICK, () => {
    for (let k = 0; k <= 2500; k++) {
      const v = synthetic(50 + k * 0.1);
      for (const y of [30, 60, 100, 140, 200, 260, 320]) expectClear(v, cutAt(v, y + (k % 7) * 0.013));
    }
  });

  it('stacked chrome: a box first placed in the header ends below the score row under it', QUICK, () => {
    const v = synthetic(60, [{ x: 400, y: 60, width: 300, height: 40.3 }, { x: 900, y: 60, width: 80, height: 40.3 }]);
    const b = expectClear(v, cutAt(v, 50));
    expect(b.top).toBeCloseTo(100.3 + PUFF_OUTLINE, 9);
  });

  // Real layouts at large text, with the top insets that put a chrome bottom on a fractional point.
  const big = [1.4, 1.6, 2, 2.5, 3.12];
  const layouts: { label: string; v: SplashView }[] = [
    ...[28, 29].flatMap(top => big.flatMap(fs => [[744, 1133], [744, 850], [1100, 1600]].map(([w, h]) => ({ label: `upright ${w}x${h} top ${top} text ${fs}`, v: splashView(w, h, { top, bottom: 20, left: 0, right: 0 }, top + 48, fs) })))),
    ...[16, 17].flatMap(top => big.flatMap(fs => [[852, 393], [1133, 744], [844, 390]].map(([w, h]) => ({ label: `sideways ${w}x${h} top ${top} text ${fs}`, v: splashView(w, h, { top, bottom: 21, left: 59, right: 59 }, 0, fs) })))),
  ];
  it.each(layouts.map(l => [l.label, l.v] as const))('%s: every cut up to the highest reach finishes, clear of the chrome', (_, v) => {
    const mid = screenToLagoon(v, v.band.x + v.band.width / 2, 0).x, half = v.band.width / 2 / v.H - 0.08;
    for (let i = 0; i <= 40; i++) for (let j = 0; j <= 100; j++) expectClear(v, { x: mid - half + (2 * half * i) / 40, y: (REACH_TOP * j) / 100 });
  }, QUICK.timeout);

  it('the bot steps a held round to a tick and stops: it takes no time', QUICK, () => {
    const s = splashReduce(createSplash(splashLevel('w1-1'), splashLevel('w1-1').seeds[0], false), { type: 'pause' });
    expect(stepTo(s, 500).tick).toBe(s.tick);
    // A round in play still lands on the tick exactly.
    expect(stepTo(createSplash(splashLevel('w1-1'), splashLevel('w1-1').seeds[0], false), 500).tick).toBe(500);
  });

  it('the lesson seeks a held round and stops', QUICK, () => {
    const round = new SplashLessonRound(WORLD_1_LESSON);
    round.seek(30);
    round.state = splashReduce(round.state, { type: 'pause' });
    const at = round.state.tick;
    round.seek(at + 5 * TICKS_PER_SECOND);
    expect(round.state.tick).toBe(at);
  });

  it('the bot gives up a stroke no step can meet (speed 0 or below) instead of shrinking for ever', QUICK, () => {
    expect(lineStroke(0, { x: 0, y: 0.5 }, { x: 1, y: 0 }, 0, 0.5)).toBeNull();
    expect(lineStroke(0, { x: 0, y: 0.5 }, { x: 1, y: 0 }, -1, 0.5)).toBeNull();
    expect(lineStroke(0, { x: 0, y: 0.5 }, { x: 1, y: 0 }, 1.9, 0.5)).not.toBeNull();
  });

  it('the checks\' gate stops at `until` for a stroke that never leaves its touchdown', QUICK, () => {
    expect(strokeCuts({ t0: 100, from: { x: 0, y: 0.5 }, step: { x: 0, y: 0 } }, [], 400)).toEqual([]);
    expect(strokeCuts({ t0: 160, from: { x: 0, y: 0.5 }, step: { x: 0, y: 0 } }, [FRUIT], 400)).toEqual([-1]);
  });

  // A stroke across the fruit at its highest point cuts it on a tick; one far off cuts nothing. Missing, the old walk
  // ran on to `until` a tick at a time.
  for (const until of [Infinity, 1e12]) it(`the checks follow a stroke no further than the last landing, with until = ${until}`, QUICK, () => {
    expect(strokeCuts(ACROSS_IT, [FRUIT], 400)[0]).toBeGreaterThanOrEqual(FRUIT.launch);
    expect(strokeCuts(ACROSS_IT, [FRUIT], until)).toEqual(strokeCuts(ACROSS_IT, [FRUIT], 400));
    expect(strokeCuts(FAR_OFF, [FRUIT], until)).toEqual([-1]);
  });

  // At 1e20 adding a tick changes nothing, and -Infinity plus one is still -Infinity: the old walks never moved.
  it('the checks cut nothing for a stroke at t0 = 1e20', QUICK, () => {
    expect(strokeCuts({ ...ACROSS_IT, t0: 1e20 }, [FRUIT], Infinity)).toEqual([-1]);
    expect(strokeCuts({ ...FAR_OFF, t0: 1e20 }, [FRUIT], 2e20)).toEqual([-1]);
  });
  it('the checks cut nothing for a stroke at t0 = -Infinity, or with a step that is not a number', QUICK, () => {
    expect(strokeCuts({ ...ACROSS_IT, t0: -Infinity }, [FRUIT], 400)).toEqual([-1]);
    expect(strokeCuts({ ...ACROSS_IT, step: { x: NaN, y: 0 } }, [FRUIT], 400)).toEqual([-1]);
  });
});
