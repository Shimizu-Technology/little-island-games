/**
 * SS1.14 (issue #613): Shell Song 3D's synthesized island shell voices and cues.
 *
 * Reads the real WAV files in `assets/arcade/song-sfx/` directly to verify:
 * - uncompressed 16-bit mono 22,050 Hz PCM format, exact lengths, zero leading silence (sample 0 non-zero + rapid
 *   early onset), clean zero tail, peak and RMS levels, and natural sustain through a 1.5 s hold on all six voices;
 * - rising left-to-right pitch order across `song3d-voice-0`..`song3d-voice-5` on our own six-step scale;
 * - `song3d-hmm` (250 ms, soft and low, never a buzz) and `song3d-sweep` finishing well inside the 1.2 s ending so it
 *   never overlaps the shared `"clear"` / `"shell-0"` result tone;
 * - gated registration in `src/arcade/gameSounds.ts` (`SONG_3D` empty leaves today's table and 29 voices untouched;
 *   non-empty `SONG_3D` registers `"shell-song"` with `song3d-voice-0`..`song3d-voice-5` in `fast` and never reuses
 *   any `shell-N` key);
 * - `scripts/export-public.mjs` additions, `scripts/public-audio-receipt.json` hashes and source provenance entries,
 *   and deterministic byte-identical output across repeated runs of `scripts/art/song-premium-sounds.mjs`.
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
import { SONG_3D } from '../src/arcade/games/shell-song/play/choose';
import { SONG3D_CUE_TONES, SONG3D_TONES, SONG3D_VOICE_TONES, songGameSounds } from '../src/arcade/games/shell-song/play/tones';
import { SONG3D_ENDING_MS, SONG3D_HMM_MS, SONG3D_SUSTAIN_MS } from '../src/arcade/games/shell-song/song/timing';
import {
  GENERATOR_PATH,
  SAMPLE_RATE,
  SONG_CLIP_SPECS,
  SONG_CLIPS,
  SONG_VOICE_PITCHES,
  sourceEntryOf,
  wavOf,
} from '../scripts/art/song-premium-sounds.mjs';

await vi.hoisted(async () => {
  const { default: Module } = await import('node:module');
  const extensions = (Module as unknown as { _extensions: Record<string, (m: { exports: unknown }, path: string) => void> })._extensions;
  extensions['.wav'] = (m, path) => { m.exports = path; };
});

type Player = { source: string; play: ReturnType<typeof vi.fn> };
const mock = vi.hoisted(() => ({ players: [] as Player[] }));
vi.mock('expo-audio', () => ({
  createAudioPlayer: (source: unknown) => {
    const player = {
      source: String(source), isLoaded: true, playing: false, paused: true, currentStatus: {},
      play: vi.fn(), pause: vi.fn(), seekTo: vi.fn(() => Promise.resolve()), remove: vi.fn(),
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
vi.mock('expo-haptics', () => ({
  impactAsync: vi.fn(() => Promise.resolve()),
  notificationAsync: vi.fn(() => Promise.resolve()),
  selectionAsync: vi.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: 'light', Soft: 'soft', Medium: 'medium', Heavy: 'heavy' },
  NotificationFeedbackType: { Success: 'success', Warning: 'warning' },
}));

const DIR = 'assets/arcade/song-sfx';
const RECEIPT = 'scripts/public-audio-receipt.json';
const sha = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

type ParsedWav = {
  rate: number;
  channels: number;
  format: number;
  bits: number;
  dataBytes: number;
  samples: Float32Array;
  sample0Int: number;
  lastSampleInt: number;
  seconds: number;
  peak: number;
  rms: number;
  early5msPeak: number;
};

/** Parse a real WAV buffer from disk and compute its acoustic measurements. */
function parseWav(wav: Buffer): ParsedWav {
  const format = wav.readUInt16LE(20);
  const channels = wav.readUInt16LE(22);
  const rate = wav.readUInt32LE(24);
  const bits = wav.readUInt16LE(34);
  const dataBytes = wav.readUInt32LE(40);
  const count = dataBytes / 2;
  const samples = new Float32Array(count);
  const earlyCount = Math.min(count, Math.round(0.005 * rate));
  let peak = 0;
  let early5msPeak = 0;
  let sq = 0;
  for (let i = 0; i < count; i++) {
    const v = wav.readInt16LE(44 + i * 2) / 32768;
    samples[i] = v;
    const a = Math.abs(v);
    if (a > peak) peak = a;
    if (i < earlyCount && a > early5msPeak) early5msPeak = a;
    sq += v * v;
  }
  return {
    rate,
    channels,
    format,
    bits,
    dataBytes,
    samples,
    sample0Int: wav.readInt16LE(44),
    lastSampleInt: wav.readInt16LE(44 + (count - 1) * 2),
    seconds: count / rate,
    peak,
    rms: Math.sqrt(sq / count),
    early5msPeak,
  };
}

/** Single-bin DFT magnitude on a sample window. */
function dftMagnitude(samples: Float32Array, rate: number, hz: number, start: number, length: number): number {
  let re = 0;
  let im = 0;
  for (let i = 0; i < length; i++) {
    const angle = (2 * Math.PI * hz * i) / rate;
    const s = samples[start + i];
    re += s * Math.cos(angle);
    im += s * Math.sin(angle);
  }
  return Math.hypot(re, im) / length;
}

/** Measure dominant frequency of a voice clip over its steady pitch window. */
function dominantFrequency(samples: Float32Array, rate: number, minHz = 200, maxHz = 800): number {
  const start = Math.round(0.08 * rate);
  const length = Math.round(0.2 * rate);
  let bestHz = minHz;
  let bestMag = -1;
  for (let hz = minHz; hz <= maxHz; hz += 2) {
    const mag = dftMagnitude(samples, rate, hz, start, length);
    if (mag > bestMag) {
      bestMag = mag;
      bestHz = hz;
    }
  }
  return bestHz;
}

/** RMS level over [startSec, endSec). */
function windowRms(samples: Float32Array, rate: number, startSec: number, endSec: number): number {
  const start = Math.max(0, Math.round(startSec * rate));
  const end = Math.min(samples.length, Math.round(endSec * rate));
  let sq = 0;
  for (let i = start; i < end; i++) sq += samples[i] * samples[i];
  return Math.sqrt(sq / Math.max(1, end - start));
}

function registrationIssues(table: Partial<Record<ArcadeId, GameSounds>>): string[] {
  const issues: string[] = [];
  for (const [game, sounds] of Object.entries(table) as [ArcadeId, GameSounds][]) {
    const fast = sounds.fast ?? [];
    const paired = sounds.paired ?? [];
    for (const key of new Set([...fast, ...paired])) if (!Object.hasOwn(sounds.tones, key)) issues.push(`${game}: ${key} is not one of its clips`);
    for (const key of fast) if (paired.includes(key)) issues.push(`${game}: ${key} is both fast and paired`);
  }
  return issues;
}

let tree: ReactTestRenderer | undefined;
beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); mock.players.length = 0; });
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
  vi.unstubAllGlobals();
  vi.doUnmock('../src/arcade/games/shell-song/play/choose');
  vi.resetModules();
});

describe('Shell Song 3D WAV clips on disk', () => {
  it('ships exactly the ten uncompressed 16-bit mono 22,050 Hz WAV files matching the generator byte for byte', () => {
    expect(SONG_CLIPS).toEqual(['voice-0', 'voice-1', 'voice-2', 'voice-3', 'voice-4', 'voice-5', 'hmm', 'wave', 'sweep', 'hum']);
    expect(readdirSync(DIR).sort()).toEqual(SONG_CLIPS.map(c => `${c}.wav`).sort());
    const hashes = new Set<string>();
    for (const spec of SONG_CLIP_SPECS) {
      const wav = readFileSync(join(DIR, `${spec.clip}.wav`));
      expect(wav.toString('ascii', 0, 4), spec.clip).toBe('RIFF');
      expect(wav.toString('ascii', 8, 12), spec.clip).toBe('WAVE');
      const parsed = parseWav(wav);
      expect([parsed.format, parsed.channels, parsed.rate, parsed.bits], spec.clip).toEqual([1, 1, SAMPLE_RATE, 16]);
      expect(parsed.dataBytes, spec.clip).toBe(wav.length - 44);
      const generated = wavOf(spec.clip);
      expect(sha(wav), spec.clip).toBe(sha(generated));
      expect(wav.equals(generated), spec.clip).toBe(true);
      hashes.add(sha(wav));
    }
    expect(hashes.size).toBe(SONG_CLIP_SPECS.length);
  });

  it('starts every clip at sample 0 with no leading silence, reasonable peak and RMS, and a clean zero tail', () => {
    for (const spec of SONG_CLIP_SPECS) {
      const parsed = parseWav(readFileSync(join(DIR, `${spec.clip}.wav`)));
      // Sample 0 is strictly non-zero (zero leading silent samples) and early 5 ms onset is clearly audible.
      expect(Math.abs(parsed.sample0Int), `${spec.clip} sample 0`).toBeGreaterThan(0);
      expect(parsed.early5msPeak, `${spec.clip} early 5ms peak`).toBeGreaterThanOrEqual(spec.kind === 'voice' ? 0.3 : 0.04);
      // Clean tail fade to silence.
      expect(parsed.lastSampleInt, `${spec.clip} last sample`).toBe(0);
      // Exact duration matches spec.
      expect(parsed.seconds, `${spec.clip} duration`).toBeCloseTo(spec.seconds, 3);
      // Peak and RMS stay within clean musical bounds matching the app's other premium clips.
      expect(parsed.peak, `${spec.clip} peak`).toBeCloseTo(spec.targetPeak, 2);
      expect(parsed.peak, `${spec.clip} peak bounds`).toBeGreaterThanOrEqual(0.30);
      expect(parsed.peak, `${spec.clip} peak headroom`).toBeLessThan(0.70);
      expect(parsed.rms, `${spec.clip} rms lower`).toBeGreaterThanOrEqual(0.08);
      expect(parsed.rms, `${spec.clip} rms upper`).toBeLessThan(0.30);
    }
  });

  it('gives all six shell voices 1.6 s natural sustain so a 1.5 s hold never runs out, rising left to right on our own six-step scale', () => {
    expect(SONG3D_SUSTAIN_MS).toBe(1500);
    const measured: number[] = [];
    for (let i = 0; i < 6; i++) {
      const parsed = parseWav(readFileSync(join(DIR, `voice-${i}.wav`)));
      expect(parsed.seconds, `voice-${i}`).toBeCloseTo(1.6, 3);
      // Still clearly sounding during [1.2 s, 1.5 s], right up to the 1.5 s hold limit.
      const sustain = windowRms(parsed.samples, parsed.rate, 1.2, 1.5);
      expect(sustain, `voice-${i} sustain RMS`).toBeGreaterThanOrEqual(0.08);
      const dom = dominantFrequency(parsed.samples, parsed.rate);
      expect(Math.abs(dom - SONG_VOICE_PITCHES[i]), `voice-${i} pitch ${dom} vs ${SONG_VOICE_PITCHES[i]}`).toBeLessThanOrEqual(3);
      // Each voice's own scale pitch dominates the other five scale pitches by > 3x.
      const start = Math.round(0.08 * parsed.rate);
      const len = Math.round(0.4 * parsed.rate);
      const ownMag = dftMagnitude(parsed.samples, parsed.rate, SONG_VOICE_PITCHES[i], start, len);
      for (let j = 0; j < 6; j++) {
        if (j !== i) expect(ownMag, `voice-${i} over slot ${j}`).toBeGreaterThan(dftMagnitude(parsed.samples, parsed.rate, SONG_VOICE_PITCHES[j], start, len) * 3);
      }
      measured.push(dom);
    }
    // Strictly rising left to right.
    for (let i = 1; i < measured.length; i++) {
      expect(measured[i], `voice-${i} (${measured[i]} Hz) > voice-${i - 1} (${measured[i - 1]} Hz)`).toBeGreaterThan(measured[i - 1]);
    }
    // Our own scale, distinct from today's 2D shell-0..5 (C4 major pentatonic: 262..524 Hz).
    const legacy2D = [0, 1, 2, 3, 4, 5].map(i => dominantFrequency(parseWav(readFileSync(`assets/arcade/shell-${i}.wav`)).samples, SAMPLE_RATE));
    expect(measured).not.toEqual(legacy2D);
  });

  it('keeps song3d-hmm at 250 ms, soft and low with no harsh buzz, and finishes song3d-sweep inside the 1.2 s ending', () => {
    expect(SONG3D_HMM_MS).toBe(250);
    expect(SONG3D_ENDING_MS).toBe(1200);

    const hmm = parseWav(readFileSync(join(DIR, 'hmm.wav')));
    expect(Math.round(hmm.seconds * 1000)).toBe(SONG3D_HMM_MS);
    // Softer than every shell voice.
    for (let i = 0; i < 6; i++) {
      const voice = parseWav(readFileSync(join(DIR, `voice-${i}.wav`)));
      expect(hmm.peak, `hmm softer than voice-${i}`).toBeLessThan(voice.peak);
    }
    // Warm and low, never a harsh buzz: low-band energy dominates high-frequency buzz band by > 20x.
    let lowEnergy = 0;
    let highEnergy = 0;
    for (let hz = 140; hz <= 380; hz += 10) lowEnergy += dftMagnitude(hmm.samples, hmm.rate, hz, 0, hmm.samples.length);
    for (let hz = 800; hz <= 4000; hz += 40) highEnergy += dftMagnitude(hmm.samples, hmm.rate, hz, 0, hmm.samples.length);
    expect(lowEnergy).toBeGreaterThan(0.05);
    expect(highEnergy / lowEnergy).toBeLessThan(0.05);

    const sweep = parseWav(readFileSync(join(DIR, 'sweep.wav')));
    expect(sweep.seconds).toBeLessThan(SONG3D_ENDING_MS / 1000);
    expect(sweep.seconds).toBeLessThanOrEqual(1.1);
    expect(sweep.lastSampleInt).toBe(0);
  });
});

describe('gated gameSounds registration and shell-N isolation', () => {
  it('registers no shell-N key, exposes exact song3d-* keys with the six voices in fast, and loads nothing at import', () => {
    expect(Object.keys(songGameSounds.tones).sort()).toEqual([...SONG3D_TONES].sort());
    expect(SONG3D_TONES).toHaveLength(10);
    expect(SONG3D_VOICE_TONES).toHaveLength(6);
    expect(SONG3D_CUE_TONES).toHaveLength(4);
    for (const key of Object.keys(songGameSounds.tones)) {
      expect(key).toMatch(/^song3d-/);
      expect(key).not.toMatch(/^shell-\d+$/);
    }
    expect(songGameSounds.tones).not.toHaveProperty('song3d-say-tap');
    expect(songGameSounds.fast).toEqual(SONG3D_VOICE_TONES);
    expect(songGameSounds.paired).toBeUndefined();
    expect(registrationIssues({ 'shell-song': songGameSounds })).toEqual([]);
    for (const spec of SONG_CLIP_SPECS) {
      expect(songGameSounds.tones[spec.key]()).toBe(join(process.cwd(), DIR, `${spec.clip}.wav`));
    }
  });

  it('with SONG_3D empty, gameSounds omits shell-song and matches today\'s table; with SONG_3D non-empty, it registers shell-song with 4 fast voices per shell', async () => {
    expect(SONG_3D.size).toBe(0);
    const { gameSounds: offTable } = await import('../src/arcade/gameSounds');
    expect(offTable['shell-song']).toBeUndefined();
    expect(Object.keys(offTable).sort()).toEqual(['fruit-splash', 'tall-order']);

    // Simulate switching a 3D world on via a test-supplied non-empty SONG_3D.
    vi.resetModules();
    vi.doMock('../src/arcade/games/shell-song/play/choose', () => ({ SONG_3D: new Set(['w1']) }));
    const { gameSounds: onTable } = await import('../src/arcade/gameSounds');
    const { useArcadeAudio } = await import('../src/arcade/audio');
    expect(onTable['shell-song']).toBeDefined();
    expect(Object.keys(onTable).sort()).toEqual(['fruit-splash', 'shell-song', 'tall-order']);
    expect(onTable['shell-song']!.fast).toEqual(SONG3D_VOICE_TONES);
    expect(Object.keys(onTable['shell-song']!.tones).sort()).toEqual([...SONG3D_TONES].sort());
    expect(registrationIssues(onTable)).toEqual([]);

    function Host({ game }: { game: ArcadeId }) {
      useArcadeAudio(game, { sound: true, help: true }, false, true, false);
      return null;
    }

    // Shell Song loads today's 29 voices (keeping shell-0..5 intact) plus 6*4 fast + 4*1 single = 57 voices total.
    mock.players.length = 0;
    await act(async () => { tree = create(<Host game="shell-song"/>); });
    const countOf = (suffix: string) => mock.players.filter(p => p.source.endsWith(suffix)).length;
    for (let i = 0; i < 6; i++) {
      // `bump` also points at shell-0.wav (1 voice) alongside shell-0's 4 voices.
      expect(countOf(`/assets/arcade/shell-${i}.wav`), `legacy shell-${i}`).toBe(i === 0 ? 5 : 4);
      expect(countOf(`/assets/arcade/song-sfx/voice-${i}.wav`), `3d voice-${i}`).toBe(4);
    }
    for (const cue of ['hmm', 'wave', 'sweep', 'hum']) {
      expect(countOf(`/assets/arcade/song-sfx/${cue}.wav`), cue).toBe(1);
    }
    expect(mock.players).toHaveLength(29 + 6 * 4 + 4);

    // Another game still loads zero Shell Song 3D clips.
    await act(async () => tree!.unmount());
    tree = undefined;
    mock.players.length = 0;
    await act(async () => { tree = create(<Host game="reef-builder"/>); });
    expect(mock.players.filter(p => p.source.includes('/song-sfx/'))).toEqual([]);
    expect(mock.players).toHaveLength(10);
  });
});

describe('public export list, audio receipt, rights and deterministic generator', () => {
  it('lists every new clip in scripts/export-public.mjs and records sha256 + synthesis source in scripts/public-audio-receipt.json', () => {
    const exporter = readFileSync('scripts/export-public.mjs', 'utf8');
    expect(exporter).toContain('arcade/song-sfx/voice-${i}.wav');
    expect(exporter).toContain('arcade/song-sfx/${n}.wav');
    for (const cue of ['hmm', 'wave', 'sweep', 'hum']) expect(exporter).toContain(`'${cue}'`);

    const receipt = JSON.parse(readFileSync(RECEIPT, 'utf8')) as {
      sha256: Record<string, string>;
      sources?: Record<string, { generator: string; key: string; seed: string; parameters: Record<string, unknown> }>;
    };
    const oursSha = Object.entries(receipt.sha256).filter(([p]) => p.startsWith('arcade/song-sfx/'));
    expect(Object.fromEntries(oursSha)).toEqual(
      Object.fromEntries(SONG_CLIP_SPECS.map(s => [`arcade/song-sfx/${s.clip}.wav`, sha(readFileSync(join(DIR, `${s.clip}.wav`)))])),
    );
    expect(receipt.sources).toBeDefined();
    const oursSources = Object.entries(receipt.sources!).filter(([p]) => p.startsWith('arcade/song-sfx/'));
    expect(Object.fromEntries(oursSources)).toEqual(
      Object.fromEntries(SONG_CLIP_SPECS.map(s => [`arcade/song-sfx/${s.clip}.wav`, sourceEntryOf(s)])),
    );
    for (const [, entry] of oursSources) {
      expect(entry.generator).toBe(GENERATOR_PATH);
      expect(entry.seed).toMatch(/^0x[0-9a-f]+$/);
      expect(entry.parameters.sampleRate).toBe(SAMPLE_RATE);
    }
  });

  it('uses only Node built-ins and synthesizes everything offline with zero outside samples or network calls', () => {
    const src = readFileSync(GENERATOR_PATH, 'utf8');
    const imports = [
      ...src.matchAll(/^\s*import\s[^'"]*['"]([^'"]+)['"]/gm),
      ...src.matchAll(/\bimport\(\s*['"]([^'"]+)['"]/g),
      ...src.matchAll(/\brequire\(\s*['"]([^'"]+)['"]/g),
    ].map(m => m[1]);
    expect(imports.length).toBeGreaterThan(0);
    for (const from of imports) expect(from.startsWith('node:'), from).toBe(true);
    expect(src).not.toMatch(/readFileSync\([^)]*\.(?:wav|m4a|mp3|ogg|flac)|fetch\(|https?:\/\//i);
  });

  it('writes byte-identical WAV files on repeated runs and preserves every other receipt entry while pruning stale song-sfx keys', () => {
    const scratch = mkdtempSync(join(tmpdir(), 'song-sounds-'));
    try {
      const real = readFileSync(RECEIPT, 'utf8');
      const parsed = JSON.parse(real) as { sha256: Record<string, string>; sources?: Record<string, unknown> };
      const stale: { sha256: Record<string, string>; sources: Record<string, unknown> } = {
        ...parsed,
        sha256: { ...parsed.sha256, 'arcade/song-sfx/stale-old.wav': '0'.repeat(64) },
        sources: { ...(parsed.sources ?? {}), 'arcade/song-sfx/stale-old.wav': { generator: 'stale' } },
      };
      delete stale.sha256['arcade/song-sfx/hum.wav'];
      delete stale.sources['arcade/song-sfx/hum.wav'];

      const receiptCopy = join(scratch, 'receipt.json');
      const outA = join(scratch, 'run-a');
      const outB = join(scratch, 'run-b');
      writeFileSync(receiptCopy, `${JSON.stringify(stale, null, 2)}\n`);

      execFileSync(process.execPath, [GENERATOR_PATH, '--out', outA, '--receipt', receiptCopy], { encoding: 'utf8' });
      expect(readFileSync(receiptCopy, 'utf8')).toBe(real);
      execFileSync(process.execPath, [GENERATOR_PATH, '--out', outB, '--receipt', receiptCopy], { encoding: 'utf8' });
      expect(readFileSync(receiptCopy, 'utf8')).toBe(real);

      for (const clip of SONG_CLIPS) {
        const a = readFileSync(join(outA, `${clip}.wav`));
        const b = readFileSync(join(outB, `${clip}.wav`));
        const committed = readFileSync(join(DIR, `${clip}.wav`));
        expect(a.equals(b), `${clip} deterministic`).toBe(true);
        expect(a.equals(committed), `${clip} matches committed`).toBe(true);
      }
      expect(readdirSync(outA).sort()).toEqual(SONG_CLIPS.map(c => `${c}.wav`).sort());
    } finally {
      rmSync(scratch, { recursive: true, force: true });
    }
  }, 60_000);
});
