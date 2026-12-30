/**
 * splash p1.21 (#568 look notes, M2): the round's end beat. The last cut (or Free Play's Finish) fixes the result, and
 * the result card opens only after the beat (play/endBeat.ts): the last halves glide into the basket, anything still in
 * the air falls into the water, and Flip leaps once. Under Reduce Motion the beat is shorter, Flip does not leap and the
 * halves fade where they are. A held board's beat waits. The card is handed the result fixed at the last cut, unchanged
 * by the beat: the engine's result is never read again.
 *
 * Planted faults (each fails a test here): `onDone` in the same frame as `onEnd` (the old snap); the card handed the
 * engine's result read again at the beat's end; Reduce Motion's beat as long as the full one; Flip leaping under Reduce
 * Motion; the last swipe's trail frozen through the beat.
 */
import { describe, expect, it } from 'vitest';
import { dolphinAt, REST_Y, SETTLE_SECONDS } from '../src/arcade/games/fruit-splash/play/dolphin';
import { END_BEAT_REDUCED_SECONDS, END_BEAT_SECONDS, endBeatSeconds } from '../src/arcade/games/fruit-splash/play/endBeat';
import { splashFrame } from '../src/arcade/games/fruit-splash/play/frame';
import { GLIDE_END } from '../src/arcade/games/fruit-splash/play/halves';
import { SplashRun, type SplashFixed } from '../src/arcade/games/fruit-splash/play/run';
import { splashView } from '../src/arcade/games/fruit-splash/play/view';
import { TRAIL_SECONDS } from '../src/arcade/games/fruit-splash/play/trail';
import { objectAt } from '../src/arcade/games/fruit-splash/splash/arc';
import type { SplashResult } from '../src/arcade/games/fruit-splash/splash/engine';
import { splashLevel } from '../src/arcade/games/fruit-splash/splash/levels';
import { MAX_STEP_SECONDS, TICKS_PER_SECOND } from '../src/arcade/games/fruit-splash/splash/tuning';

const noop = () => {};
const DT = 1 / 60;
const view = splashView(844, 390);

/** A W1-1 round whose last fruit is sliced at the top of its arc: that cut ends the round. */
function lastCut(reduced: boolean, lift = true) {
  const ends: SplashFixed[] = [], dones: SplashResult[] = [];
  const level = splashLevel('w1-1'), run = new SplashRun({ level: 'w1-1', seed: level.seeds[0], helper: false });
  run.configure({ active: true, helper: false, reduced, onHud: noop, onEnd: f => ends.push(f), onDone: r => dones.push(r) });
  for (let k = 0; k < 20000 && run.state.phase === 'play'; k++) {
    const s = run.state, last = s.nextToss < 0 && s.objects.length === 1 && s.toss.every(o => o.launch <= s.tick) ? s.objects[0] : null;
    if (last && Math.abs(s.tick - (last.launch + Math.round((last.vy / last.pull) * TICKS_PER_SECOND))) < 1) {
      const at = objectAt(last, s.tick);
      run.touchDown(1, at.x - 0.3, at.y);
      // A finger left down draws a trail: one trace point per tick, so its move comes a tick after it touched down.
      if (!lift) run.step(1 / TICKS_PER_SECOND);
      run.touchMove(1, at.x + 0.3, at.y);
      if (lift) run.touchUp(1);
    }
    run.step(1 / TICKS_PER_SECOND);
  }
  return { run, ends, dones };
}

describe('the round\'s end beat', () => {
  it('the last cut ends the round and fixes the result, and the card waits for the beat', () => {
    const { run, ends, dones } = lastCut(false);
    expect(run.state.phase).toBe('done');
    expect(ends).toHaveLength(1);
    // The last split is the round's end: the round ended within a tick or two of it.
    const split = run.state.events.filter(e => e.kind === 'split').at(-1)!;
    expect(run.state.tick - split.tick).toBeLessThanOrEqual(2);
    // The card does not open in the frame the round ended in, nor at any frame of the beat.
    expect(dones).toHaveLength(0);
    let frames = 0;
    while (!dones.length && frames < 600) { run.step(DT); frames++; }
    expect(frames * DT).toBeGreaterThanOrEqual(END_BEAT_SECONDS - DT);
    expect(frames * DT).toBeLessThanOrEqual(END_BEAT_SECONDS + DT);
    expect(END_BEAT_SECONDS).toBeGreaterThanOrEqual(1);
    expect(END_BEAT_SECONDS).toBeLessThanOrEqual(1.5);
    // Once, and never again.
    for (let k = 0; k < 200; k++) run.step(DT);
    expect(dones).toHaveLength(1);
  });

  it('the card gets the result fixed at the last cut, unchanged by the beat; the engine is not re-run', () => {
    const { run, ends, dones } = lastCut(false);
    const fixed = ends[0], state = run.state;
    // Helper switched on during the beat changes nothing of the fixed result.
    run.configure({ active: true, helper: true, reduced: false, onHud: noop, onEnd: f => ends.push(f), onDone: r => dones.push(r) });
    for (let k = 0; k < 200; k++) run.step(DT);
    expect(dones).toHaveLength(1);
    expect(dones[0]).toBe(fixed.result);
    expect(dones[0]).toEqual(ends[0].result);
    expect(dones[0].helped).toBe(false);
    expect(ends).toHaveLength(1);
    // No time passed in the engine through the beat: its tick and score are where the last cut left them.
    expect(run.state.tick).toBe(state.tick);
    expect(run.state.score).toBe(state.score);
  });

  it('a held board\'s beat waits, as play does, and carries on when it comes back', () => {
    const { run, dones } = lastCut(false);
    for (let k = 0; k < 20; k++) run.step(DT);
    const paused = run.afterEnd;
    run.configure({ active: false, helper: false, onHud: noop, onEnd: noop, onDone: r => dones.push(r) });
    for (let k = 0; k < 500; k++) run.step(0);
    expect(dones).toHaveLength(0);
    expect(run.afterEnd).toBe(paused);
    run.configure({ active: true, helper: false, onHud: noop, onEnd: noop, onDone: r => dones.push(r) });
    for (let k = 0; k < 200 && !dones.length; k++) run.step(DT);
    expect(dones).toHaveLength(1);
  });

  it('through the beat the last halves glide into the basket, and Flip leaps once', () => {
    const { run } = lastCut(false), s = run.state;
    const at = (after: number) => splashFrame(s, view, 60, false, [], undefined, after);
    expect(at(0).halves.length).toBe(2);
    // The halves move on toward the basket, and are in it before the card.
    const d = (h: { x: number; y: number }) => Math.hypot(h.x - view.basket.x, h.y - view.basket.y);
    expect(d(at(0.6).halves[0])).toBeLessThan(d(at(0).halves[0]));
    expect(GLIDE_END).toBeLessThan(END_BEAT_SECONDS);
    expect(at(END_BEAT_SECONDS).halves).toHaveLength(0);
    // One leap: up out of the water at the middle of the beat, back down at its end, never a second rise.
    const ys = Array.from({ length: 61 }, (_, i) => at((i / 60) * END_BEAT_SECONDS).flip.y);
    const top = ys.indexOf(Math.max(...ys));
    expect(ys[top]).toBeGreaterThan(REST_Y + 0.3);
    for (let i = 1; i <= top; i++) expect(ys[i]).toBeGreaterThanOrEqual(ys[i - 1] - 1e-12);
    for (let i = top + 1; i < ys.length; i++) expect(ys[i]).toBeLessThanOrEqual(ys[i - 1] + 1e-12);
    expect(at(0).halvesFade).toBe(1);
    expect(at(1).halvesFade).toBe(1);
  });

  it('Free Play\'s Finish: what is still in the air falls on into the water through the beat', () => {
    const ends: SplashFixed[] = [];
    const run = new SplashRun({ level: 'endless', seed: 5, helper: false });
    run.configure({ active: true, helper: false, onHud: noop, onEnd: f => ends.push(f), onDone: noop });
    for (let k = 0; k < 4000 && !run.state.objects.some(o => run.state.tick - o.launch > 20); k++) run.step(1 / TICKS_PER_SECOND);
    run.finish();
    run.step(DT);
    expect(ends).toHaveLength(1);
    const s = run.state, o = s.objects[0];
    expect(o).toBeDefined();
    const y = (after: number) => splashFrame(s, view, 0, false, [], undefined, after).objects.find(x => x.id === o.id);
    expect(y(0.3)!.y).not.toBe(y(0)!.y);
    // It keeps turning as it falls, never frozen mid-turn.
    expect(y(0.3)!.spin).not.toBe(y(0)!.spin);
    // Once it is down, it is gone.
    expect(y((o.land - s.tick) / TICKS_PER_SECOND + 0.01)).toBeUndefined();
  });

  it('the last swipe\'s trail fades out through the beat, never frozen in the sky', () => {
    const { run } = lastCut(false), s = run.state;
    const lifted = [{ finger: 1, points: [{ x: -0.2, y: 0.5, age: 0.05 }, { x: 0, y: 0.5, age: 0.02 }, { x: 0.2, y: 0.5, age: 0 }] }];
    const at = (after: number) => splashFrame(s, view, 60, false, lifted, undefined, after).trails;
    expect(at(0)).toHaveLength(1);
    expect(at(0.1)[0].points.every(p => p.age >= 0.1)).toBe(true);
    expect(at(TRAIL_SECONDS + 0.01)).toHaveLength(0);
    // In play, the trail is as the board gives it.
    expect(splashFrame({ ...s, phase: 'play' }, view, 60, false, lifted, undefined, 1).trails[0].points).toEqual(lifted[0].points);
  });

  // splash p1.21 review: the beat's edges.
  it('a held beat never opens the card, even when Reduce Motion turns on while held past its shorter beat', () => {
    const { run, dones } = lastCut(false);
    // 0.75 s in: past Reduce Motion's 0.6 s beat, short of the 1.2 s one.
    for (let k = 0; k < 45; k++) run.step(DT);
    expect(dones).toHaveLength(0);
    run.configure({ active: false, helper: false, reduced: true, onHud: noop, onEnd: noop, onDone: r => dones.push(r) });
    for (let k = 0; k < 30; k++) run.step(0);
    expect(dones).toHaveLength(0);
    // A frame with no real time opens nothing either.
    run.step(Number.NaN);
    run.step(-1);
    expect(dones).toHaveLength(0);
    run.configure({ active: true, helper: false, reduced: true, onHud: noop, onEnd: noop, onDone: r => dones.push(r) });
    run.step(DT);
    expect(dones).toHaveLength(1);
  });

  it('Finish twice, or a long frame on Finish: one onEnd, and the beat starts at 0 on the frame the round ended on', () => {
    const go = (dt: number, twice: boolean) => {
      const ends: SplashFixed[] = [], dones: SplashResult[] = [];
      const run = new SplashRun({ level: 'endless', seed: 5, helper: false });
      run.configure({ active: true, helper: false, onHud: noop, onEnd: f => ends.push(f), onDone: r => dones.push(r) });
      for (let k = 0; k < 120; k++) run.step(1 / TICKS_PER_SECOND);
      run.finish();
      if (twice) run.finish();
      run.step(dt);
      expect(ends).toHaveLength(1);
      expect(run.afterEnd).toBe(0);
      expect(dones).toHaveLength(0);
      return { run, ends, dones };
    };
    go(DT, true);
    // A long frame (a stall, the app coming back) counts no more than the engine's longest step: the beat still plays.
    const { run, ends, dones } = go(5, false);
    run.step(5);
    expect(run.afterEnd).toBe(MAX_STEP_SECONDS);
    expect(dones).toHaveLength(0);
    run.finish();
    run.step(5);
    expect(dones).toHaveLength(1);
    expect(ends).toHaveLength(1);
  });

  it('a finger still down on the last cut: its trail fades out through the beat too', () => {
    const { run } = lastCut(false, false), s = run.state;
    expect(s.hands.fingers.some(f => !f.stale)).toBe(true);
    const at = (after: number) => splashFrame(s, view, 60, false, [], undefined, after).trails;
    expect(at(0).length).toBeGreaterThan(0);
    expect(at(0.1).every(t => t.points.every(p => p.age >= 0.1))).toBe(true);
    expect(at(TRAIL_SECONDS + 0.01)).toHaveLength(0);
  });

  it('Reduce Motion: a shorter beat, no leap, and the halves fade where they are', () => {
    expect(endBeatSeconds(true)).toBe(END_BEAT_REDUCED_SECONDS);
    expect(END_BEAT_REDUCED_SECONDS).toBeLessThan(END_BEAT_SECONDS);
    expect(END_BEAT_REDUCED_SECONDS).toBeGreaterThanOrEqual(0.5);
    expect(END_BEAT_REDUCED_SECONDS).toBeLessThanOrEqual(0.7);
    const { run, dones } = lastCut(true), s = run.state;
    let frames = 0;
    while (!dones.length && frames < 600) { run.step(DT); frames++; }
    expect(frames * DT).toBeLessThanOrEqual(END_BEAT_REDUCED_SECONDS + DT);
    expect(frames * DT).toBeGreaterThanOrEqual(END_BEAT_REDUCED_SECONDS - DT);
    const at = (after: number) => splashFrame(s, view, 60, true, [], undefined, after);
    const flips = Array.from({ length: 31 }, (_, i) => at((i / 30) * END_BEAT_REDUCED_SECONDS).flip);
    // No leap: from where the round left him he settles to rest in the waves (splash p1.26: without a snap), then holds.
    const settled = flips.filter((_, i) => (i / 30) * END_BEAT_REDUCED_SECONDS >= SETTLE_SECONDS);
    for (const f of settled) expect(f).toEqual(settled[0]);
    expect(settled[0]).toMatchObject({ y: REST_Y, pitch: 0, pose: 'rest' });
    for (let i = 1; i < flips.length; i++) expect(flips[i].y).toBeLessThanOrEqual(Math.max(flips[i - 1].y, REST_Y) + 1e-12);
    expect(flips[0].y).toBeLessThan(REST_Y + 0.4);
    // The halves hold where they are and fade out over the beat.
    expect(at(0.3).halves).toEqual(at(0).halves);
    expect(at(0).halvesFade).toBe(1);
    expect(at(END_BEAT_REDUCED_SECONDS / 2).halvesFade).toBeCloseTo(0.5, 5);
    expect(at(END_BEAT_REDUCED_SECONDS).halvesFade).toBe(0);
  });

  it('a lesson\'s round, with no end beat given, keeps Flip leaping again and again at its end', () => {
    const { run } = lastCut(false), s = run.state;
    const a = dolphinAt(s, 0.4, null, false), b = dolphinAt(s, 0.4 + 1.6, null, false);
    expect(b.y).toBeCloseTo(a.y, 9);
    expect(b.pitch).toBeCloseTo(a.pitch, 9);
    expect(a.y).toBeGreaterThan(REST_Y);
  });
});
