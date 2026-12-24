/**
 * order p1.13 (issue #509): Tall Order's own sounds. The engine hears each cue on the tick it happens (`orderStep`'s
 * `listen`, as Beach Ball's does): a catch on its judged tick with its kind, the settle when the top fruit has settled,
 * a bounce-off, and a ribbon with the card shown next. A miss gives none. However time is cut into steps, the same cues
 * come on the same ticks, and the board plays a frame's cues in that frame, so a catch is heard within 50 ms. Each kind
 * of fruit has its own catch pitch, measured in the clip itself, and every clip starts at once and is plain PCM.
 */
import { describe, expect, it } from 'vitest';
import { clampTray, createOrder, orderStep, type OrderCue, type OrderState } from '../src/arcade/games/tall-order/order/engine';
import { FRUIT_KINDS, orderLevel } from '../src/arcade/games/tall-order/order/levels';
import { SETTLE_TICKS } from '../src/arcade/games/tall-order/order/tower';
import { TICKS_PER_SECOND } from '../src/arcade/games/tall-order/order/tuning';
import { CATCH_PITCHES, CLIP_SECONDS, clipWav, ORDER_CLIPS, renderClip, SAMPLE_RATE } from '../src/arcade/games/tall-order/play/soundBank';
import { BOUNCE_TONE, CATCH_LATE_MS, catchTone, ORDER_TONES, orderTones, PICNIC_TONE, RIBBON_TONE, RIO_TONE, SETTLE_TONE } from '../src/arcade/games/tall-order/play/sounds';
import { CUTS, FRAME, lowest } from './helpers/order-driver';

type Heard = { cues: OrderCue[]; caught: number[]; missed: number[]; bounced: number[]; ribbons: number[]; state: OrderState; frames: { end: number; cues: OrderCue[] }[] };

/**
 * One round played frame by frame, each frame's time cut as `cuts` says, listening to every step. The finger goes under
 * the lowest fruit, or away from it when `miss` says so. Each tick's catches, misses, bounces and ribbons are read off
 * the state, step by step, when the steps are single ticks.
 */
function round(level: 'w1-1' | 'endless', seed: number, cuts: readonly number[], seconds: number, miss: (n: number) => boolean = () => false): Heard {
  let s = createOrder(level === 'endless' ? 'endless' : orderLevel(level)!, seed, false);
  s = orderStep(s, { type: 'down', id: 1, x: 0 }, 0);
  const cues: OrderCue[] = [], caught: number[] = [], missed: number[] = [], bounced: number[] = [], ribbons: number[] = [], frames: Heard['frames'] = [];
  for (let frame = 0; frame < seconds * 60 && s.phase === 'play'; frame++) {
    const next = lowest(s);
    if (next) s = orderStep(s, { type: 'move', id: 1, x: clampTray(miss(next.n) ? (next.x > 0 ? -0.12 : 0.12) : next.x) }, 0);
    const heard: OrderCue[] = [];
    for (const dt of cuts) {
      const before = s;
      s = orderStep(s, { type: 'tick' }, dt, heard);
      if (s.tick === before.tick + 1) {
        if (s.height > before.height) caught.push(s.tick);
        if (s.missed > before.missed) missed.push(s.tick);
        if ((s.free?.bounced ?? 0) > (before.free?.bounced ?? 0)) bounced.push(s.tick);
        if (s.orders > before.orders) ribbons.push(s.tick);
      }
      if (s.phase !== 'play') break;
    }
    cues.push(...heard);
    frames.push({ end: s.tick, cues: heard });
  }
  return { cues, caught, missed, bounced, ribbons, state: s, frames };
}

const ticksOf = (cues: readonly OrderCue[], cue: OrderCue['cue']) => cues.filter(c => c.cue === cue).map(c => c.tick);

describe('each sound fires on its event, and only then', () => {
  // Every third fruit is missed, so a round has catches, misses, settles and ribbons.
  const miss = (n: number) => n % 3 === 2;
  const w1 = round('w1-1', 5, CUTS.tick, 100, miss);
  const free = round('endless', 4, CUTS.tick, 90);

  it('a catch on the tick its fruit is judged, with its kind; a miss gives none', () => {
    expect(w1.caught.length).toBeGreaterThan(5);
    expect(w1.missed.length).toBeGreaterThan(2);
    expect(ticksOf(w1.cues, 'catch')).toEqual(w1.caught);
    for (const t of w1.missed) expect(w1.cues.filter(c => c.tick === t && c.cue === 'catch')).toEqual([]);
    // The kind is the caught fruit's: the tower's kinds, bottom first, are the catches' kinds in order.
    expect(w1.cues.filter(c => c.cue === 'catch').map(c => (c as { kind: string }).kind)).toEqual(w1.state.tower);
  });

  it('a settle 0.17 s after a catch, once the top fruit has settled', () => {
    expect(SETTLE_TICKS).toBe(Math.floor(0.17 * TICKS_PER_SECOND));
    const settles = ticksOf(w1.cues, 'settle');
    expect(settles.length).toBeGreaterThan(5);
    // Each settle comes SETTLE_TICKS after a catch, and every catch the round outlives by that long settles.
    for (const t of settles) expect(w1.caught).toContain(t - SETTLE_TICKS);
    const outlived = w1.caught.filter(t => t + SETTLE_TICKS <= w1.state.tick && !w1.caught.some(u => u > t && u < t + SETTLE_TICKS));
    expect(settles).toEqual(outlived.map(t => t + SETTLE_TICKS));
  });

  it('a ribbon as each order is tied off, carrying the card shown next', () => {
    expect(w1.ribbons.length).toBeGreaterThan(1);
    expect(ticksOf(w1.cues, 'ribbon')).toEqual(w1.ribbons);
    const cards = w1.cues.filter((c): c is Extract<OrderCue, { cue: 'ribbon' }> => c.cue === 'ribbon').map(c => c.next.index);
    expect(cards).toEqual(w1.ribbons.map((_, i) => i + 1));
  });

  it('a bounce-off as an unneeded fruit bounces, in Free Play, and no catch sound for it', () => {
    expect(free.bounced.length).toBeGreaterThan(0);
    expect(ticksOf(free.cues, 'bounce')).toEqual(free.bounced);
    expect(ticksOf(free.cues, 'catch')).toEqual(free.caught);
    for (const t of free.bounced) expect(free.caught).not.toContain(t);
  });

  it('each cue plays its own clip: one per kind for a catch, the ribbon with Rio’s call; the picnic its own cheer', () => {
    const kinds = FRUIT_KINDS.map(kind => orderTones([{ cue: 'catch', tick: 1, kind }])[0]);
    expect(new Set(kinds).size).toBe(6);
    expect(kinds).toEqual(FRUIT_KINDS.map(catchTone));
    expect(orderTones([{ cue: 'settle', tick: 1 }])).toEqual([SETTLE_TONE]);
    expect(orderTones([{ cue: 'bounce', tick: 1 }])).toEqual([BOUNCE_TONE]);
    expect(orderTones([{ cue: 'ribbon', tick: 1, next: w1.state.card }])).toEqual([RIBBON_TONE, RIO_TONE]);
    expect(PICNIC_TONE).toBe('order-cheer');
    // Every key a cue plays is one the bank makes.
    for (const key of [...kinds, SETTLE_TONE, BOUNCE_TONE, RIBBON_TONE, RIO_TONE, PICNIC_TONE]) expect(ORDER_TONES).toContain(key);
    // A frame with two cues plays both, in order.
    expect(orderTones([{ cue: 'catch', tick: 1, kind: 'lime' }, { cue: 'catch', tick: 1, kind: 'mango' }])).toEqual([catchTone('lime'), catchTone('mango')]);
  });

  it('listening changes nothing in the round', () => {
    let a = createOrder(orderLevel('w1-1')!, 5, false), b = a;
    a = orderStep(a, { type: 'down', id: 1, x: 0 }, 0); b = orderStep(b, { type: 'down', id: 1, x: 0 }, 0);
    for (let i = 0; i < 60 * 30; i++) { a = orderStep(a, { type: 'tick' }, FRAME, []); b = orderStep(b, { type: 'tick' }, FRAME); }
    expect(a).toEqual(b);
  });
});

describe('the catch cue sits on the judged tick however time is cut', () => {
  const miss = (n: number) => n % 4 === 3;
  const base = round('w1-1', 5, CUTS.tick, 100, miss);
  for (const [name, cuts] of Object.entries(CUTS)) {
    if (name === 'tick') continue;
    it(`cut as ${name}: the same cues on the same ticks`, () => {
      const other = round('w1-1', 5, cuts, 100, miss);
      expect(other.cues).toEqual(base.cues);
    });
  }
  it('uneven steps across frames give the same cues on the same ticks', () => {
    const uneven = [0.0007, 1 / 61, 0.011, 1 / 240, 0.0002, 0.02];
    const other = round('w1-1', 5, uneven, 100, miss);
    expect(other.cues.filter(c => c.cue === 'catch')).toEqual(base.cues.filter(c => c.cue === 'catch'));
    expect(other.cues).toEqual(base.cues);
  });
});

describe('a catch is heard within 50 ms', () => {
  it('the frame that runs a catch’s tick plays it, so at 60, 30 and 20 frames a second it is never later than 50 ms', () => {
    expect(CATCH_LATE_MS).toBe(50);
    for (const fps of [60, 30, 20]) {
      const heard = round('w1-1', 5, [1 / fps], 100);
      let worst = 0;
      for (const f of heard.frames) for (const c of f.cues) if (c.cue === 'catch') worst = Math.max(worst, ((f.end - c.tick) / TICKS_PER_SECOND) * 1000);
      expect(ticksOf(heard.cues, 'catch').length).toBeGreaterThan(5);
      expect(worst).toBeLessThanOrEqual(CATCH_LATE_MS);
    }
  });

  it('each catch clip starts on its first sample: loud within its first 5 ms', () => {
    for (const kind of FRUIT_KINDS) {
      const pcm = renderClip(`catch-${kind}`), early = Math.round(0.005 * SAMPLE_RATE);
      let peak = 0;
      for (let i = 0; i < early; i++) peak = Math.max(peak, Math.abs(pcm[i]));
      expect(peak).toBeGreaterThan(0.2);
    }
  });
});

/** The strength of one frequency in a clip (one bin of a Fourier transform). */
function strength(pcm: Float32Array, hz: number) {
  let re = 0, im = 0;
  for (let i = 0; i < pcm.length; i++) { const a = (2 * Math.PI * hz * i) / SAMPLE_RATE; re += pcm[i] * Math.cos(a); im += pcm[i] * Math.sin(a); }
  return Math.hypot(re, im);
}

describe('one pitch per fruit kind', () => {
  it('six kinds, six different pitches, on C5 D5 E5 G5 A5 C6', () => {
    expect(Object.keys(CATCH_PITCHES).sort()).toEqual([...FRUIT_KINDS].sort());
    expect(CATCH_PITCHES).toEqual({ mango: 523.25, banana: 587.33, papaya: 659.26, starfruit: 783.99, breadfruit: 880, lime: 1046.5 });
    expect(new Set(Object.values(CATCH_PITCHES)).size).toBe(6);
  });

  it('each catch clip sounds its own kind’s pitch most strongly of the six', () => {
    const pitches = Object.values(CATCH_PITCHES);
    for (const kind of FRUIT_KINDS) {
      const pcm = renderClip(`catch-${kind}`), own = strength(pcm, CATCH_PITCHES[kind]);
      for (const hz of pitches) if (hz !== CATCH_PITCHES[kind]) expect(own).toBeGreaterThan(strength(pcm, hz) * 3);
    }
  });
});

describe('the clips', () => {
  it('eleven clips, each plain 16-bit mono PCM at 22,050 Hz, the same bytes every time', () => {
    expect(ORDER_CLIPS).toEqual(['catch-mango', 'catch-banana', 'catch-papaya', 'catch-starfruit', 'catch-breadfruit', 'catch-lime', 'settle', 'bounce', 'ribbon', 'rio', 'cheer']);
    expect(ORDER_TONES).toEqual(ORDER_CLIPS.map(c => `order-${c}`));
    for (const clip of ORDER_CLIPS) {
      const wav = clipWav(clip), view = new DataView(wav.buffer);
      expect(String.fromCharCode(...wav.slice(0, 4))).toBe('RIFF');
      expect(String.fromCharCode(...wav.slice(8, 12))).toBe('WAVE');
      expect([view.getUint16(20, true), view.getUint16(22, true), view.getUint32(24, true), view.getUint16(34, true)]).toEqual([1, 1, SAMPLE_RATE, 16]);
      expect(view.getUint32(40, true)).toBe(Math.round(CLIP_SECONDS[clip] * SAMPLE_RATE) * 2);
      expect(clipWav(clip)).toEqual(wav);
      // Never clipped, and it ends in silence.
      const pcm = renderClip(clip);
      expect(Math.max(...pcm.map(Math.abs))).toBeCloseTo(0.7, 5);
      expect(Math.abs(pcm[pcm.length - 1])).toBe(0);
    }
  });
});
