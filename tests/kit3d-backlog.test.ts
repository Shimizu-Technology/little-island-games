/**
 * GLStage stops queueing frames the GL thread hasn't drawn. `endFrameEXP()` only queues a frame, so a GL
 * thread that falls behind used to collect a frame per tick and freeze a round for minutes while it caught up.
 *
 * The GL thread here works as patched expo-gl's does (patches/README.md): each `endFrameEXP()` ends a batch and
 * queues a flush on one serial queue, unless a flush is already waiting there (the patch's single queued flush).
 * A flush takes every batch ended before it starts and runs them in order, and the patch's counter goes up as each
 * frame's last op runs. The display link presents once per flush that drew anything,
 * so a slow thread presents one picture for many frames; that count is kept here only to show it can't
 * measure the queue.
 */
import { describe, expect, it } from 'vitest';
import { BUSY, frameBacklog, LIMIT, VALVE } from '../src/arcade/kit3d/backlog';

/** The spec values. Asserted here so a changed constant is a reviewed change, not a quiet one. */
const CAP = 2, HALF_SECOND = 500;

type Run = { sends: number[]; peak: number; drawn: number; presented: number; reads: number; queuedAt: (t: number) => number };

/**
 * Plays `ms` of ticks at `hz`. `cost(i)` is how long the GL thread spends on frame i (Infinity: it never
 * finishes). The stage is in play throughout unless `paused(t)` says otherwise. Each rest starts with `stills`
 * still frames to draw. As in GLStage, a still waits behind the backlog like a frame in play, and is used up only
 * when sent; with none left, a resting stage neither draws nor reads the count.
 */
function play(ms: number, cost: (i: number) => number, opts: { hz?: number; read?: (drawn: number) => number | null; paused?: (t: number) => boolean; stills?: number } = {}): Run {
  const interval = 1000 / (opts.hz ?? 60);
  let drawn = 0, presented = 0, sent = 0, peak = 0, reads = 0;
  // The GL thread: batches waiting for a flush, whether a flush is waiting (one at most), and the frames the running flush took.
  const waiting: number[] = [];
  let flushQueued = false, busyUntil = 0, running: number[] = [];
  const history: [number, number][] = [];
  const backlog = frameBacklog(() => { reads++; return opts.read ? opts.read(drawn) : drawn; });
  /** Runs the GL thread up to time t. */
  const glUntil = (t: number) => {
    for (;;) {
      if (running.length) {
        const end = busyUntil + cost(running[0]);
        if (end > t) return;
        busyUntil = end;
        running.shift();
        drawn++;
        history.push([end, sent - drawn]);
        if (!running.length) presented++;
        continue;
      }
      if (!flushQueued) { busyUntil = Math.max(busyUntil, t); return; }
      // Cleared as the flush starts, before it takes the batches: one ended from now on queues another.
      flushQueued = false;
      running = waiting.splice(0);
    }
  };
  const sends: number[] = [];
  let stills = 0, wasResting = false;
  for (let n = 1; n * interval <= ms + 1e-6; n++) {
    const now = n * interval;
    glUntil(now);
    if (!running.length && !flushQueued) busyUntil = now;
    const resting = !!opts.paused?.(now);
    if (resting && !wasResting) stills = opts.stills ?? 0;
    wasResting = resting;
    if (resting && stills <= 0) continue;
    if (!backlog.behind(now)) {
      if (resting) stills--;
      waiting.push(sent++);
      flushQueued = true;
      backlog.sent(now);
      sends.push(now);
      peak = Math.max(peak, sent - drawn);
      history.push([now, sent - drawn]);
    }
  }
  const queuedAt = (t: number) => { let q = 0; for (const [at, v] of history) { if (at > t) break; q = v; } return q; };
  return { sends, peak, drawn, presented, reads, queuedAt };
}
/** Ticks in `ms` at `hz`. */
const ticks = (ms: number, hz = 60) => Math.round(ms * hz / 1000);
const longestGap = (sends: number[]) => Math.max(...sends.slice(1).map((t, i) => t - sends[i]));
const MINUTE = 60_000;

describe('the backlog', () => {
  it('holds at two frames sent and not drawn, and lets one through per half second at most', () => {
    expect(LIMIT).toBe(CAP);
    expect(VALVE).toBe(HALF_SECOND);
  });
  it.each([60, 120])('never holds healthy play at %i Hz, spikes included', hz => {
    const frame = 1000 / hz;
    for (const cost of [() => frame * 0.6, (i: number) => (i % 30 === 29 ? frame * 1.5 : frame * 0.6), (i: number) => frame * (0.3 + 0.6 * ((i * 7919) % 100) / 100)]) {
      const r = play(10_000, cost, { hz });
      expect(r.sends).toHaveLength(ticks(10_000, hz));
      // The frame just sent and, at most, the one before it still being drawn.
      expect(r.peak).toBeLessThanOrEqual(LIMIT);
    }
  });
  it.each([4, 12, 22, 30])('keeps at most two frames queued for a minute with a GL thread at %i fps, and keeps that thread busy', fps => {
    const r = play(MINUTE, () => 1000 / fps);
    expect(r.peak).toBeLessThanOrEqual(LIMIT);
    // A frame is always waiting when the thread finishes one, so it draws at its full pace.
    expect(r.drawn).toBeGreaterThanOrEqual(Math.floor(MINUTE * fps / 1000) - 1);
  });
  it.each([
    ['30/90 ms', (i: number) => (i % 2 ? 90 : 30)],
    ['20/70 ms', (i: number) => (i % 2 ? 70 : 20)],
    ['40/120 ms', (i: number) => (i % 2 ? 120 : 40)],
    ['16 ms with a 96 ms spike every 30 frames', (i: number) => (i % 30 === 29 ? 96 : 16)],
    ['260 ms', () => 260],
    ['375 ms', () => 375],
    ['500 ms', () => 500],
    ['260–500 ms, uneven', (i: number) => 260 + ((i * 7919) % 241)],
  ])('keeps at most two frames queued for a minute with uneven or very slow frames: %s', (_name, cost) => {
    const r = play(MINUTE, cost);
    expect(r.peak).toBeLessThanOrEqual(LIMIT);
    expect(r.queuedAt(MINUTE)).toBeLessThanOrEqual(LIMIT);
  });
  it('lets the queue grow past two only by the valve, so frames slower than half a second add one at most', () => {
    // 700 ms a frame: the count stands still for 700 ms, the valve opens once, then the count moves.
    expect(play(MINUTE, () => 700).peak).toBe(LIMIT + 1);
  });
  it('holds through a full stall and lets exactly one frame through per half second, never two', () => {
    // Healthy for a second, then the GL thread stops on one frame for ten seconds.
    let stalled = -1;
    const r = play(14_000, i => { if (stalled < 0 && i >= 60) stalled = i; return i === stalled ? 10_000 : 6; });
    const during = r.sends.filter(t => t > 1100 && t < 11_000);
    // One frame per valve: gaps of at least VALVE, at most VALVE and a tick.
    const gaps = during.slice(1).map((t, i) => t - during[i]);
    expect(gaps.length).toBeGreaterThan(15);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(VALVE);
    expect(Math.max(...gaps)).toBeLessThanOrEqual(VALVE + 1000 / 60);
    // A stall right after healthy play releases nothing extra at its start.
    expect(r.sends.filter(t => t > 1010 && t <= 1010 + VALVE).length).toBeLessThanOrEqual(LIMIT);
    // Two frames a second added, not sixty.
    expect(r.queuedAt(10_900)).toBeLessThanOrEqual(LIMIT + 10_000 / VALVE);
  });
  it('recovers after a stall: the queue drains, then every tick draws again', () => {
    let stalled = -1;
    const r = play(10_000, i => { if (stalled < 0 && i >= 60) stalled = i; return i === stalled ? 3000 : 6; });
    const after = r.sends.filter(t => t > 5000);
    expect(after).toHaveLength(ticks(5000));
    expect(r.queuedAt(10_000)).toBeLessThanOrEqual(1);
  });
  it('shows why presentations can\'t measure the queue: a slow GL thread draws many frames per presentation', () => {
    // Unbounded, a 30/90 ms thread runs several frames per flush once behind.
    const r = play(10_000, i => (i % 2 ? 90 : 30), { read: () => null });
    expect(r.presented).toBeLessThan(r.drawn / 2);
    expect(r.peak).toBeGreaterThan(100);
  });
  it('never holds without a count, and stops reading after the first missing one', () => {
    expect(frameBacklog(undefined).behind(16)).toBe(false);
    for (const missing of [null, undefined, NaN, -1]) {
      const r = play(5000, () => Infinity, { read: () => missing as number | null });
      expect(r.sends).toHaveLength(ticks(5000));
      expect(r.reads).toBe(1);
    }
    // A context that goes mid-round behaves the same from then on.
    let asked = 0;
    const late = play(5000, () => Infinity, { read: d => (++asked <= 30 ? d : null) });
    expect(late.sends).toHaveLength(LIMIT + ticks(5000) - 30);
    expect(late.sends.filter(t => t <= 30 * 1000 / 60)).toHaveLength(LIMIT);
    expect(asked).toBe(31);
  });
  it('keeps its last count through a busy read, so a busy lock never switches the check off or lets extra frames through', () => {
    expect(BUSY).toBe(-2);
    // Every other read busy, on a GL thread that has stopped: still capped, still the valve's rate.
    let asked = 0;
    const stopped = play(10_000, () => Infinity, { read: d => (++asked % 2 ? BUSY : d) });
    expect(stopped.peak).toBeLessThanOrEqual(LIMIT + 10_000 / VALVE);
    expect(stopped.sends.filter(t => t > 1000).length).toBeLessThanOrEqual(10_000 / VALVE);
    // On a slow, uneven thread the queue stays bounded and the stage keeps reading to the end.
    asked = 0;
    const uneven = play(MINUTE, i => (i % 2 ? 90 : 30), { read: d => (++asked % 3 ? d : BUSY) });
    expect(uneven.peak).toBeLessThanOrEqual(LIMIT);
    expect(uneven.reads).toBeGreaterThan(MINUTE / 100);
    // Busy before any count: no hold yet and no latch, then the cap as usual once a count comes.
    asked = 0;
    const late = play(5000, () => Infinity, { read: d => (++asked <= 5 ? BUSY : d) });
    expect(late.sends.filter(t => t < 5.5 * 1000 / 60)).toHaveLength(5);
    expect(late.peak).toBeLessThanOrEqual(5 + LIMIT + 5000 / VALVE);
    expect(late.reads).toBeGreaterThan(5);
  });
  it('holds stills to two queued like play, reading the count only for a still about to be sent, then not at all', () => {
    // Play a second, rest three seconds with twelve stills after a turn, play again. A slow GL thread: 100 ms a frame.
    const resting = (t: number) => t > 1010 && t <= 4010;
    const r = play(5000, () => 100, { paused: resting, stills: 12 });
    const stills = r.sends.filter(resting);
    expect(stills).toHaveLength(12);
    // Never more than two queued, so a buffer resize asked for at the turn waits behind two frames, not twelve.
    expect(r.peak).toBeLessThanOrEqual(LIMIT);
    // Ticks in play read the count, and resting ticks until the last still is sent; after it, none.
    const tickTimes = Array.from({ length: ticks(5000) }, (_, i) => (i + 1) * 1000 / 60);
    expect(r.reads).toBe(tickTimes.filter(t => !resting(t) || t <= stills[stills.length - 1]).length);
  });
  it('still draws a paused picture while the GL thread is stopped, one still per valve', () => {
    const resting = (t: number) => t > 1010 && t <= 3010;
    const r = play(4000, () => Infinity, { paused: resting, stills: 12 });
    const stills = r.sends.filter(resting);
    expect(stills.length).toBeGreaterThanOrEqual(3);
    expect(stills.length).toBeLessThanOrEqual(2000 / VALVE);
    expect(Math.min(...stills.slice(1).map((t, i) => t - stills[i]))).toBeGreaterThanOrEqual(VALVE);
  });
  it('resumes from a rest with stills and a resize at full rate when the GL thread kept up', () => {
    const resting = (t: number) => t > 1010 && t <= 3010;
    const r = play(4000, () => 6, { paused: resting, stills: 13 });
    const resumed = r.sends.filter(t => t > 3010);
    expect(resumed).toHaveLength(ticks(1000));
    expect(longestGap(resumed)).toBeLessThan(1000 / 60 + 1e-6);
  });
  it('restarts the valve\'s wait when the clock runs backwards, and never fires twice on a jump forward', () => {
    let drawn = 0;
    const backlog = frameBacklog(() => drawn);
    for (const t of [16, 32]) { expect(backlog.behind(t)).toBe(false); backlog.sent(t); }
    expect(backlog.behind(48)).toBe(true);
    // Backwards: the wait starts again from the earlier time, rather than lasting until the clock catches up.
    expect(backlog.behind(10)).toBe(true);
    expect(backlog.behind(10 + VALVE - 1)).toBe(true);
    expect(backlog.behind(10 + VALVE)).toBe(false);
    backlog.sent(10 + VALVE);
    // A jump forward releases one frame; the send starts the clock again.
    expect(backlog.behind(100_000)).toBe(false);
    backlog.sent(100_000);
    expect(backlog.behind(100_016)).toBe(true);
    drawn = 3;
    expect(backlog.behind(100_032)).toBe(false);
  });
});
