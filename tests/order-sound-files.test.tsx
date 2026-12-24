/**
 * order p1.13 (issue #509): Tall Order's sound files. Each of the eleven clips in assets/arcade/order-sfx/ is exactly
 * what the game's sound bank makes (scripts/art/order-sounds.mjs writes them), the public export's allowed-sounds list
 * and its audio receipt carry each one with its hash, and the game registers each by its key through the shared
 * game-sound registration (src/arcade/gameSounds.ts), keyed by its id, loading only the app's own files.
 *
 * The catches have two voices each: a Free Play pair can bring two catches of one kind closer together than a catch
 * clip lasts, and both must start within 50 ms. The generator writes only its own receipt entries, prunes any it no
 * longer makes, and imports only Node's built-ins and the sound bank.
 */
import React from 'react';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameSounds } from '../src/arcade/gameSounds';
import type { ArcadeId } from '../src/arcade/types';
import { useArcadeAudio } from '../src/arcade/audio';
import { clampTray, createOrder, orderStep, type OrderCue } from '../src/arcade/games/tall-order/order/engine';
import { TICKS_PER_SECOND } from '../src/arcade/games/tall-order/order/tuning';
import { CLIP_SECONDS, clipWav, ORDER_CLIPS } from '../src/arcade/games/tall-order/play/soundBank';
import { CATCH_LATE_MS, catchTone, ORDER_TONES } from '../src/arcade/games/tall-order/play/sounds';
import { lowest } from './helpers/order-driver';

// The clips load through Node's require here, as tests/arcade-game-sounds.test.tsx loads its own: a .wav gives its path.
await vi.hoisted(async () => {
  const { default: Module } = await import('node:module');
  const extensions = (Module as unknown as { _extensions: Record<string, (m: { exports: unknown }, path: string) => void> })._extensions;
  extensions['.wav'] = (m, path) => { m.exports = path; };
});
type Player = { source: string; play: ReturnType<typeof vi.fn> };
const mock = vi.hoisted(() => ({ players: [] as Player[], started: [] as { source: string; at: number }[] }));
vi.mock('expo-audio', () => ({
  createAudioPlayer: (source: unknown) => {
    const player = {
      source: String(source), isLoaded: true, playing: false, paused: true, currentStatus: {},
      play: vi.fn(() => { mock.started.push({ source: String(source), at: Date.now() }); }), pause: vi.fn(), seekTo: vi.fn(() => Promise.resolve()), remove: vi.fn(),
      listeners: new Set<(s: Record<string, unknown>) => void>(),
      addListener(_: string, fn: (s: Record<string, unknown>) => void) { this.listeners.add(fn); return { remove: () => this.listeners.delete(fn) }; },
    };
    mock.players.push(player);
    return player;
  },
  useAudioPlayer: () => ({ play() {}, pause() {}, loop: false, volume: 0 }),
}));
vi.mock('../src/components/Audio', () => ({ useSoundControls: () => ({ play() {}, stop() {} }) }));
vi.mock('react-native', () => ({ Platform: { OS: 'ios' }, AccessibilityInfo: {} }));
vi.mock('react-native-reanimated', () => ({ useReducedMotion: () => false }));
vi.mock('expo-haptics', () => ({ impactAsync: vi.fn(() => Promise.resolve()), notificationAsync: vi.fn(() => Promise.resolve()), selectionAsync: vi.fn(() => Promise.resolve()), ImpactFeedbackStyle: { Light: 'light', Soft: 'soft', Medium: 'medium', Heavy: 'heavy' }, NotificationFeedbackType: { Success: 'success', Warning: 'warning' } }));

const DIR = 'assets/arcade/order-sfx', RECEIPT = 'scripts/public-audio-receipt.json', GENERATOR = 'scripts/art/order-sounds.mjs';
const sha = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const CATCH_KEYS = ['order-catch-mango', 'order-catch-banana', 'order-catch-papaya', 'order-catch-starfruit', 'order-catch-breadfruit', 'order-catch-lime'];

/** What is wrong with a sound table, as tests/arcade-game-sounds.test.tsx checks it: a fast or paired cue that is not one of the game's own clips, or a cue in both lists. */
function registrationIssues(table: Partial<Record<ArcadeId, GameSounds>>): string[] {
  const issues: string[] = [];
  for (const [game, sounds] of Object.entries(table) as [ArcadeId, GameSounds][]) {
    const fast = sounds.fast ?? [], paired = sounds.paired ?? [];
    for (const key of new Set([...fast, ...paired])) if (!Object.hasOwn(sounds.tones, key)) issues.push(`${game}: ${key} is not one of its clips`);
    for (const key of fast) if (paired.includes(key)) issues.push(`${game}: ${key} is both fast and paired`);
  }
  return issues;
}

describe('Tall Order’s sound files', () => {
  it('the folder holds exactly the eleven clips, each the sound bank’s own bytes', () => {
    expect(ORDER_CLIPS).toHaveLength(11);
    expect(readdirSync(DIR).sort()).toEqual(ORDER_CLIPS.map(c => `${c}.wav`).sort());
    for (const clip of ORDER_CLIPS) expect(sha(readFileSync(`${DIR}/${clip}.wav`)), clip).toBe(sha(clipWav(clip)));
  });

  it('the receipt has each clip’s hash, and no other order-sfx entry', () => {
    const receipt = JSON.parse(readFileSync(RECEIPT, 'utf8')) as { sha256: Record<string, string> };
    const ours = Object.entries(receipt.sha256).filter(([path]) => path.startsWith('arcade/order-sfx/'));
    expect(Object.fromEntries(ours)).toEqual(Object.fromEntries(ORDER_CLIPS.map(c => [`arcade/order-sfx/${c}.wav`, sha(clipWav(c))])));
  });

  it('the export’s allowed-sounds list names each clip', () => {
    const source = readFileSync('scripts/export-public.mjs', 'utf8');
    const catches = /\.\.\.\[([^\]]+)\]\.map\(n => `arcade\/order-sfx\/catch-\$\{n\}\.wav`\)/.exec(source)?.[1];
    const others = /\.\.\.\[([^\]]+)\]\.map\(n => `arcade\/order-sfx\/\$\{n\}\.wav`\)/.exec(source)?.[1];
    const names = (list?: string) => (list ?? '').split(',').map(s => s.trim().replace(/'/g, ''));
    const listed = [...names(catches).map(n => `catch-${n}`), ...names(others)];
    expect(listed.sort()).toEqual([...ORDER_CLIPS].sort());
  });

  it('the game registers each clip by its key, by its id, loading its own file; the six catches have two voices', async () => {
    const { gameSounds } = await import('../src/arcade/gameSounds');
    const own = gameSounds['tall-order']!;
    expect(Object.keys(own.tones).sort()).toEqual([...ORDER_TONES].sort());
    for (const clip of ORDER_CLIPS) expect(own.tones[`order-${clip}`]()).toBe(join(process.cwd(), DIR, `${clip}.wav`));
    expect(own.fast).toBeUndefined();
    expect([...own.paired!].sort()).toEqual([...CATCH_KEYS].sort());
    expect(registrationIssues({ 'tall-order': own })).toEqual([]);
    expect(registrationIssues(gameSounds)).toEqual([]);
  });
});

let tree: ReactTestRenderer | undefined, audio: ReturnType<typeof useArcadeAudio>;
beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); mock.players.length = 0; mock.started.length = 0; });
afterEach(async () => { if (tree) await act(async () => tree!.unmount()); tree = undefined; vi.useRealTimers(); vi.unstubAllGlobals(); });
function Host() {
  // eslint-disable-next-line react-hooks/globals -- the test reads the hook's latest value.
  audio = useArcadeAudio('tall-order', { sound: true, help: true }, false, true, false);
  return null;
}

/** The closest two catches of one kind come in Free Play, in ms, with the tray under every fruit (seed 1, 4 minutes). */
function closestSameKind(seed: number, seconds: number) {
  let s = createOrder('endless', seed, false), best = Infinity;
  s = orderStep(s, { type: 'down', id: 1, x: 0 }, 0);
  const last = new Map<string, number>();
  for (let f = 0; f < seconds * 60 && s.phase === 'play'; f++) {
    const next = lowest(s);
    if (next) s = orderStep(s, { type: 'move', id: 1, x: clampTray(next.x) }, 0);
    const heard: OrderCue[] = [];
    s = orderStep(s, { type: 'tick' }, 1 / 60, heard);
    for (const c of heard) if (c.cue === 'catch') {
      const before = last.get(c.kind);
      if (before !== undefined) best = Math.min(best, ((c.tick - before) / TICKS_PER_SECOND) * 1000);
      last.set(c.kind, c.tick);
    }
  }
  return best;
}

describe('two catches of one kind, closer than a catch clip lasts', () => {
  it('Free Play brings two same-kind catches 241.67 ms apart or less, under a catch clip’s 260 ms', () => {
    const gap = closestSameKind(1, 240);
    expect(gap).toBeLessThanOrEqual(241.67);
    expect(gap).toBeLessThan(CLIP_SECONDS['catch-banana'] * 1000);
  });

  it('both start playing within 50 ms: the second on the catch’s second voice, while the first still sounds', async () => {
    vi.useFakeTimers({ now: 10_000 });
    await act(async () => { tree = create(<Host/>); });
    const voices = mock.players.filter(p => p.source.endsWith('/order-sfx/catch-banana.wav'));
    expect(voices).toHaveLength(2);
    const asked: number[] = [];
    asked.push(Date.now());
    await act(async () => { audio.tone(catchTone('banana'), false); });
    // The first clip is still playing (it lasts 260 ms; no finish comes) when the second catch comes 241.67 ms later.
    await act(async () => { vi.advanceTimersByTime(241.67); });
    asked.push(Date.now());
    await act(async () => { audio.tone(catchTone('banana'), false); });
    const started = mock.started.filter(p => p.source.endsWith('/order-sfx/catch-banana.wav'));
    expect(started).toHaveLength(2);
    for (let i = 0; i < 2; i++) expect(started[i].at - asked[i]).toBeLessThanOrEqual(CATCH_LATE_MS);
    expect(voices.every(v => v.play.mock.calls.length === 1)).toBe(true);
  });
});

describe('the generator', () => {
  const run = (out: string, receipt: string) => execFileSync(process.execPath, ['--experimental-strip-types', '--no-warnings', GENERATOR, '--out', out, '--receipt', receipt], { encoding: 'utf8' });

  it('writes the eleven clips and leaves every other receipt entry and field byte for byte, adding no other key, pruning stale order-sfx keys', () => {
    const scratch = mkdtempSync(join(tmpdir(), 'order-sounds-'));
    try {
      const real = readFileSync(RECEIPT, 'utf8'), parsed = JSON.parse(real) as { sha256: Record<string, string> };
      // A receipt with a stale order-sfx entry, one of ours missing, and everything else as it is.
      const stale: { sha256: Record<string, string> } = { ...parsed, sha256: { ...parsed.sha256, 'arcade/order-sfx/stale-old.wav': '0'.repeat(64) } };
      delete stale.sha256['arcade/order-sfx/rio.wav'];
      const path = join(scratch, 'receipt.json');
      writeFileSync(path, `${JSON.stringify(stale, null, 2)}\n`);
      run(join(scratch, 'out'), path);
      // The result is the app's own receipt, byte for byte: no stray key, no other entry or field touched, stale pruned.
      expect(readFileSync(path, 'utf8')).toBe(real);
      for (const clip of ORDER_CLIPS) expect(sha(readFileSync(join(scratch, 'out', `${clip}.wav`)))).toBe(sha(readFileSync(`${DIR}/${clip}.wav`)));
      expect(readdirSync(join(scratch, 'out')).sort()).toEqual(ORDER_CLIPS.map(c => `${c}.wav`).sort());
      // A receipt with none of ours gains exactly the eleven.
      const none = { ...parsed, sha256: Object.fromEntries(Object.entries(parsed.sha256).filter(([k]) => !k.startsWith('arcade/order-sfx/'))) };
      writeFileSync(path, `${JSON.stringify(none, null, 2)}\n`);
      run(join(scratch, 'out'), path);
      expect(readFileSync(path, 'utf8')).toBe(real);
      expect(Object.keys(JSON.parse(readFileSync(path, 'utf8')).sha256).length - Object.keys(none.sha256).length).toBe(11);
    } finally {
      rmSync(scratch, { recursive: true, force: true });
    }
  }, 60_000);

  it('imports only Node’s built-ins and the game’s sound bank', () => {
    const source = readFileSync(GENERATOR, 'utf8');
    const imports = [...source.matchAll(/^\s*import\s[^'"]*['"]([^'"]+)['"]/gm), ...source.matchAll(/\bimport\(\s*['"]([^'"]+)['"]/g), ...source.matchAll(/\brequire\(\s*['"]([^'"]+)['"]/g)].map(m => m[1]);
    expect(imports.length).toBeGreaterThan(0);
    for (const from of imports) expect(from.startsWith('node:') || from === '../../src/arcade/games/tall-order/play/soundBank.ts', from).toBe(true);
    expect(imports).toContain('../../src/arcade/games/tall-order/play/soundBank.ts');
    // The sound bank itself imports nothing.
    expect(readFileSync('src/arcade/games/tall-order/play/soundBank.ts', 'utf8')).not.toMatch(/^\s*import\s/m);
  });
});
