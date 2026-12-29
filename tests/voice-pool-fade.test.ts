/**
 * The voice pool's held notes (#600, Shell Song's shared audio). `play()` returns a handle for the note it starts or
 * queues, and `handle.release()` fades that voice out over 80 ms in 16 ms steps, then pauses, rewinds and restores it.
 * A handle whose note has finished, or whose voice has moved on to a later note, does nothing. The attack path still
 * seeks nothing and runs no timer; only a fade runs one, per fading voice. A pool that is only ever played, as every
 * other game's pools are, does exactly what it did before.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AudioPlayer } from 'expo-audio';

vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }));
const { createVoicePool } = await import('../src/arcade/voicePool');

/** A fake player that records every call and every volume write, in order, in one shared log. */
type Fake = { id: number; log: string[]; volumes: number[]; volume: number; listeners: Set<(s: Record<string, unknown>) => void>; finish(): void };
let log: string[] = [];
let players: Fake[] = [];
function fake(): AudioPlayer {
  const id = players.length;
  let volume = 1;
  const p = {
    id, log, volumes: [] as number[], listeners: new Set<(s: Record<string, unknown>) => void>(),
    isLoaded: true, playing: false, paused: true, currentStatus: { didJustFinish: false },
    get volume() { return volume; },
    set volume(v: number) { volume = v; p.volumes.push(v); log.push(`${id}:volume ${r(v)}`); },
    play() { log.push(`${id}:play`); },
    pause() { log.push(`${id}:pause`); },
    seekTo(t: number) { log.push(`${id}:seek ${t}`); return Promise.resolve(); },
    remove() { log.push(`${id}:remove`); },
    addListener(_e: string, fn: (s: Record<string, unknown>) => void) { p.listeners.add(fn); return { remove: () => p.listeners.delete(fn) }; },
    finish() { for (const fn of p.listeners) fn({ didJustFinish: true, isLoaded: true }); },
  };
  players.push(p as unknown as Fake);
  return p as unknown as AudioPlayer;
}
const flush = async () => { for (let i = 0; i < 4; i++) await Promise.resolve(); };
/** Advance the fake clock, letting each rewind's promise settle as it goes. */
const advance = async (ms: number) => { await vi.advanceTimersByTimeAsync(ms); await flush(); };
/** A volume to the nearest thousandth. */
const r = (v: number) => Math.round(v * 1000) / 1000;
const at = (id: number) => log.filter(entry => entry.startsWith(`${id}:`)).map(entry => entry.slice(entry.indexOf(':') + 1));

beforeEach(() => { vi.useFakeTimers(); log = []; players = []; });
afterEach(() => { vi.useRealTimers(); });

describe('a held note fades out over 80 ms', () => {
  it('(a) writes falling volumes over 80 ms in 16 ms steps, then pauses, rewinds and restores the volume', async () => {
    const pool = createVoicePool(fake, 1);
    const handle = pool.play()!;
    expect(at(0)).toEqual(['play']);
    log.length = 0;
    handle.release();
    // Nothing changes until the first step.
    expect(log).toEqual([]);
    for (const step of [1, 2, 3, 4]) {
      await advance(16);
      expect(at(0), `step ${step}`).toEqual([`volume ${r(1 - step / 5)}`]);
      log.length = 0;
    }
    await advance(16);
    // The fifth step, at 80 ms: pause first, so the restored volume is never heard, then rewind.
    expect(at(0)).toEqual(['pause', 'volume 1', 'seek 0']);
    expect(players[0].volumes.map(r)).toEqual([.8, .6, .4, .2, 1]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('fades from the volume the voice had, and any length rounds up to whole 16 ms steps', async () => {
    const pool = createVoicePool(fake, 1);
    players[0].volume = .5; players[0].volumes.length = 0; log.length = 0;
    pool.play()!.release(40);
    await advance(48);
    expect(players[0].volumes.map(r)).toEqual([.333, .167, .5]);
    expect(at(0)).toEqual(['play', 'volume 0.333', 'volume 0.167', 'pause', 'volume 0.5', 'seek 0']);
  });

  it('cuts at once with no timer when released with no fade', async () => {
    const pool = createVoicePool(fake, 1);
    pool.play()!.release(0);
    expect(vi.getTimerCount()).toBe(0);
    await flush();
    expect(at(0)).toEqual(['play', 'pause', 'seek 0']);
  });

  it('cuts at once with no timer when the fade length is not a finite number', async () => {
    for (const fadeMs of [Infinity, -Infinity, NaN]) {
      const pool = createVoicePool(fake, 1);
      pool.play()!.release(fadeMs);
      expect(vi.getTimerCount(), String(fadeMs)).toBe(0);
      pool.dispose();
    }
  });

  it('(b) frees the voice for the next note', async () => {
    const pool = createVoicePool(fake, 1);
    pool.play()!.release();
    // While it fades the voice is still busy, so the next note waits for it.
    const next = pool.play()!;
    await advance(64);
    expect(at(0).filter(e => e === 'play')).toHaveLength(1);
    await advance(16);
    expect(at(0).slice(-3)).toEqual(['volume 1', 'seek 0', 'play']);
    expect(next).toBeDefined();
  });

  it('(c) releasing a queued note before it starts drops it from the queue', async () => {
    const pool = createVoicePool(fake, 1);
    pool.play();
    const queued = pool.play()!, kept = pool.play()!;
    queued.release();
    expect(vi.getTimerCount()).toBe(0);
    players[0].finish(); await flush();
    // The released note never plays: the voice goes straight to the note after it.
    expect(at(0)).toEqual(['play', 'seek 0', 'play']);
    // The kept note is the one now playing, so its handle fades this voice.
    kept.release(); await advance(80);
    expect(at(0).slice(-3)).toEqual(['pause', 'volume 1', 'seek 0']);
    players[0].finish(); await flush();
    expect(at(0).filter(e => e === 'play')).toHaveLength(2);
  });

  it('(d) stop() and dispose() cancel a fade in progress', async () => {
    const pool = createVoicePool(fake, 1);
    pool.play()!.release(); await advance(32);
    pool.stop();
    expect(vi.getTimerCount()).toBe(0);
    await advance(160);
    // Stop cuts at once and puts the volume back; no fade step comes after it.
    expect(at(0)).toEqual(['play', 'volume 0.8', 'volume 0.6', 'pause', 'volume 1', 'seek 0']);

    log.length = 0;
    const other = createVoicePool(fake, 1);
    other.play()!.release(); await advance(16);
    other.dispose();
    expect(vi.getTimerCount()).toBe(0);
    await advance(160);
    expect(at(1)).toEqual(['play', 'volume 0.8', 'remove']);
  });

  it('turning the pool off (Pause, a sheet, the background) cuts a fading note at once', async () => {
    const pool = createVoicePool(fake, 1);
    pool.play()!.release(); await advance(16);
    pool.setEnabled(false);
    expect(vi.getTimerCount()).toBe(0);
    await advance(160);
    expect(at(0)).toEqual(['play', 'volume 0.8', 'pause', 'volume 1', 'seek 0']);
  });

  it('(e) a second release on the same handle does nothing', async () => {
    const pool = createVoicePool(fake, 1);
    const handle = pool.play()!;
    handle.release(); await advance(32);
    handle.release(); handle.release(0);
    expect(vi.getTimerCount()).toBe(1);
    await advance(48);
    expect(players[0].volumes.map(r)).toEqual([.8, .6, .4, .2, 1]);
    log.length = 0;
    handle.release(); handle.release(0); await advance(160);
    expect(log).toEqual([]);
  });
});

describe('a stale handle does nothing', () => {
  it('(f) once its note has finished on its own', async () => {
    const pool = createVoicePool(fake, 1);
    const handle = pool.play()!;
    players[0].finish(); await flush();
    log.length = 0;
    handle.release(); handle.release(0);
    await advance(160);
    expect(log).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('(f) once its voice is playing a later note: neither a fade nor a cut touches the new note', async () => {
    const pool = createVoicePool(fake, 1);
    const old = pool.play()!;
    players[0].finish(); await flush();
    const fresh = pool.play()!;
    log.length = 0;
    old.release(); old.release(0);
    await advance(160);
    expect(log).toEqual([]);
    // The new note is still its own handle's to end.
    fresh.release(); await advance(80);
    expect(at(0)).toEqual(['volume 0.8', 'volume 0.6', 'volume 0.4', 'volume 0.2', 'pause', 'volume 1', 'seek 0']);
  });

  it('once the pool was stopped and the voice reused, and after a fade the next note on that voice is never cut', async () => {
    const pool = createVoicePool(fake, 1);
    const cut = pool.play()!;
    pool.stop(); await flush();
    const faded = pool.play()!;
    faded.release(); await advance(80);
    const next = pool.play()!;
    log.length = 0;
    cut.release(); faded.release(); faded.release(0);
    await advance(160);
    expect(log).toEqual([]);
    expect(next).toBeDefined();
  });

  it('a note that ends on its own mid-fade clears its timer, and the next note on that voice keeps its volume', async () => {
    const pool = createVoicePool(fake, 1);
    const handle = pool.play()!;
    handle.release(); await advance(32);
    players[0].finish(); await flush();
    expect(vi.getTimerCount()).toBe(0);
    pool.play();
    log.length = 0;
    handle.release();
    await advance(160);
    expect(log).toEqual([]);
    expect(players[0].volume).toBe(1);
    expect(players[0].volumes.map(r)).toEqual([.8, .6, 1]);
  });

  it('a fade touches only its own voice: never another voice, another pool or another game\'s players', async () => {
    const pool = createVoicePool(fake, 2), elsewhere = createVoicePool(fake, 1);
    const first = pool.play()!; pool.play(); elsewhere.play();
    log.length = 0;
    first.release(); await advance(160);
    expect(log.every(entry => entry.startsWith('0:'))).toBe(true);
    expect(at(1)).toEqual([]); expect(at(2)).toEqual([]);
  });
});

describe('timers', () => {
  it('(g) each fading voice runs one timer, cleared when its fade ends, on stop() and on dispose()', async () => {
    const pool = createVoicePool(fake, 4);
    const notes = [pool.play()!, pool.play()!, pool.play()!];
    expect(vi.getTimerCount()).toBe(0);
    notes[0].release();
    expect(vi.getTimerCount()).toBe(1);
    notes[1].release();
    expect(vi.getTimerCount()).toBe(2);
    await advance(80);
    expect(vi.getTimerCount()).toBe(0);

    notes[2].release(); pool.play()!.release();
    expect(vi.getTimerCount()).toBe(2);
    pool.stop();
    expect(vi.getTimerCount()).toBe(0);

    await flush();
    pool.play()!.release(); pool.play()!.release();
    expect(vi.getTimerCount()).toBe(2);
    pool.dispose();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('(h) every other game\'s pools behave exactly as before', () => {
  /** A pool that is only played, stopped, turned off and on, and disposed: today's calls, in today's order. */
  async function playedOnly() {
    const pool = createVoicePool(fake, 2);
    pool.play(); pool.play(); pool.play();
    players[0].finish(); await flush();
    pool.stop(); await flush();
    pool.play();
    pool.setEnabled(false); await flush();
    pool.play();
    pool.setEnabled(true);
    pool.play();
    for (let i = 0; i < 20; i++) pool.play();
    players[0].finish(); players[1].finish(); await flush();
    pool.dispose();
    return log;
  }

  it('plays, queues, stops and disposes with no volume write and no timer', async () => {
    const trace = await playedOnly();
    expect(trace.some(entry => entry.includes('volume'))).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    // The calls a two-voice pool made before handles existed (recorded on program/4.0 at 87da8bdd).
    expect(trace).toEqual([
      '0:play', '1:play', '0:seek 0', '0:play',
      '0:pause', '0:seek 0', '1:pause', '1:seek 0',
      '1:play',
      '0:pause', '1:pause', '1:seek 0',
      '0:play', '1:play',
      '0:seek 0', '1:seek 0', '0:play', '1:play',
      '0:remove', '1:remove',
    ]);
  });

  it('runs no timer in the attack path, even with every voice busy and the queue full', async () => {
    const pool = createVoicePool(fake, 4);
    for (let i = 0; i < 40; i++) pool.play();
    expect(vi.getTimerCount()).toBe(0);
    for (const p of players) p.finish();
    await flush();
    expect(vi.getTimerCount()).toBe(0);
    expect(log.filter(entry => entry.endsWith(':play'))).toHaveLength(8);
  });

  it('gives no handle when the pool is off, disposed or the queue is full, as it played nothing then', async () => {
    const pool = createVoicePool(fake, 1);
    pool.play();
    for (let i = 0; i < 16; i++) expect(pool.play()).toBeDefined();
    expect(pool.play()).toBeUndefined();
    pool.setEnabled(false);
    expect(pool.play()).toBeUndefined();
    pool.dispose();
    expect(pool.play()).toBeUndefined();
  });
});
