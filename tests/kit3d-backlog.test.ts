/**
 * GLStage stops queueing frames the screen hasn't shown. `endFrameEXP()` only queues a frame, so a GL thread
 * that falls behind used to collect a frame per tick and freeze a round for minutes while it caught up.
 *
 * The display here works as expo-gl's does: each JS tick sends at most one frame, the GL thread finishes some
 * of the queue, and the display link presents once per display frame if anything new was finished (several
 * finished frames merge into one presentation).
 */
import { describe, expect, it } from 'vitest';
import { frameBacklog, LIMIT, SETTLE, VALVE } from '../src/arcade/kit3d/backlog';

const TICK = 16;

/** `gpu(i)` is how many queued frames the GL thread finishes after tick i (Infinity: all of them). */
function run(ticks: number, gpu: (i: number) => number, opts: { lag?: boolean; log?: () => boolean } = {}) {
  let presented = 0, queued = 0, pending = 0, peak = 0;
  const log = opts.log ?? (() => true);
  const backlog = frameBacklog(() => (log() ? presented : null));
  const sent: boolean[] = [];
  for (let i = 0; i < ticks; i++) {
    const now = (i + 1) * TICK;
    const draw = !backlog.behind(now);
    if (draw) { queued++; backlog.sent(); }
    sent.push(draw);
    peak = Math.max(peak, queued);
    // A lagging display link presents what was finished on the tick before.
    if (opts.lag) { if (pending) presented++; pending = 0; }
    const done = Math.min(queued, gpu(i));
    queued -= done;
    if (done > 0) { if (opts.lag) pending = 1; else presented++; }
  }
  return { sent, peak, drawn: sent.filter(Boolean).length };
}
const longestHold = (sent: boolean[]) => { let run = 0, most = 0; for (const s of sent) { run = s ? 0 : run + 1; most = Math.max(most, run); } return most; };

describe('the backlog', () => {
  it('never holds healthy play, even when the display link is a tick behind the read', () => {
    expect(run(600, () => Infinity).drawn).toBe(600);
    expect(run(600, () => Infinity, { lag: true }).drawn).toBe(600);
  });
  it('caps the frames queued ahead of a GL thread that has stopped', () => {
    const r = run(Math.floor(SETTLE / TICK), () => 0);
    expect(r.drawn).toBe(LIMIT);
    expect(r.peak).toBe(LIMIT);
  });
  it('keeps the queue at the limit while a slow GL thread keeps moving, and draws at its pace', () => {
    // One frame every 100 ms for ten seconds. Unbounded, the queue would grow by about 50 frames a second.
    const r = run(625, i => (i % 6 === 5 ? 1 : 0));
    expect(r.peak).toBeLessThanOrEqual(LIMIT);
    expect(r.drawn).toBeGreaterThan(100);
    expect(r.drawn).toBeLessThan(110);
    // And at every pace from 30 frames a second down to about four, where the valve takes over.
    for (const every of [2, 3, 4, 10, 15]) expect(run(625, i => (i % every === every - 1 ? 1 : 0)).peak).toBeLessThanOrEqual(LIMIT);
  });
  it('lets a frame through at the valve when nothing is presented at all, and never queues near a frame a tick', () => {
    const r = run(Math.ceil(2000 / TICK), () => 0);
    // Nothing was ever presented, so nothing says the queue drained: one frame per valve.
    expect(r.drawn).toBe(LIMIT + Math.floor((2000 - TICK) / (VALVE + TICK)));
    // No hold longer than the valve, so a board slows and never freezes.
    expect(longestHold(r.sent) * TICK).toBeLessThanOrEqual(VALVE + TICK);
  });
  it('draws every tick again once presentation resumes', () => {
    const r = run(200, i => (i < 100 ? 0 : Infinity));
    expect(r.sent.slice(105).every(Boolean)).toBe(true);
  });
  it('recovers from frames merged while the GL thread caught up, with no long hold', () => {
    // A hiccup every half second: the GL thread stops for four ticks, then finishes the whole queue at once.
    const r = run(1200, i => (i % 30 < 4 ? 0 : Infinity), { lag: true });
    expect(longestHold(r.sent) * TICK).toBeLessThanOrEqual(2 * SETTLE);
    expect(r.drawn).toBeGreaterThan(1200 * 0.8);
  });
  it.each([2, 3, 4, 6, 8])('draws every tick again after one %i-tick hiccup, though merged frames left the count too high', stop => {
    // Merges with a display link a tick behind the read could settle into drawing every other tick for good.
    for (const lag of [false, true]) {
      const r = run(400, i => (i >= 100 && i < 100 + stop ? 0 : Infinity), { lag });
      expect(r.sent.slice(200).every(Boolean)).toBe(true);
    }
  });
  it('never holds without a log, and stops reading once the log is gone', () => {
    expect(frameBacklog(undefined).behind(16)).toBe(false);
    let reads = 0;
    const backlog = frameBacklog(() => { reads++; return null; });
    for (let i = 1; i <= 60; i++) { expect(backlog.behind(i * TICK)).toBe(false); backlog.sent(); }
    expect(reads).toBe(1);
    // A log that closes mid-round (the view removed) behaves the same from then on.
    let asked = 0;
    const late = run(120, () => 0, { log: () => ++asked <= 30 });
    expect(late.sent.slice(0, 30).includes(false)).toBe(true);
    expect(late.sent.slice(30).every(Boolean)).toBe(true);
    expect(asked).toBe(31);
  });
});
