/**
 * SS1.14 (issue #613): Shell Song 3D's synthesized island shell voices and cues.
 *
 * Reads the real WAV files in `assets/arcade/song-sfx/` directly to verify:
 * - uncompressed 16-bit mono 22,050 Hz PCM format, exact lengths, zero leading silence (sample 0 non-zero + rapid
 *   early onset), clean zero tail, RMS balanced within ~3 dB of the shared result tone (`assets/arcade/clear.wav`),
 *   and natural sustain through a 1.5 s hold on all six voices;
 * - period-based (YIN CMND) pitch order rising left to right across `song3d-voice-0`..`song3d-voice-5` on our own
 *   six-step scale, staying at least 50 cents clear of the reference measurement's pitches;
 * - sustained-window (0.3–1.5 s) spectral timbre distinctness across all six voices (bell, flute, clink, hum, pluck,
 *   marimba), failing if any voice collapses to a plain sine;
 * - `song3d-hmm` (250 ms, soft in both RMS and peak clearly below voice-0, low, never a buzz) and `song3d-sweep`
 *   starting at the real engine's cleared `ending` event and finishing strictly inside the 1.2 s ending before `end`;
 * - gated registration in `src/arcade/gameSounds.ts` (`SONG_3D` empty leaves today's table and 29 voices untouched;
 *   non-empty `SONG_3D` registers `"shell-song"` with `song3d-voice-0`..`song3d-voice-5` in `fast` and never reuses
 *   any `shell-N` key);
 * - `scripts/export-public.mjs` additions, exact `scripts/public-audio-receipt.json` hashes and source provenance
 *   entries (exact seeds used, none unused), and deterministic byte-identical output across repeated generator runs.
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
import {
  SONG3D_CUE_TONES,
  SONG3D_SWEEP_MS,
  SONG3D_SWEEP_START_OFFSET_MS,
  SONG3D_TONES,
  SONG3D_VOICE_TONES,
  songGameSounds,
} from '../src/arcade/games/shell-song/play/tones';
import { createSong3DEngine, song3DReduce, song3DStep, type Song3DEvent } from '../src/arcade/games/shell-song/song/engine';
import { song3DLevel, song3DRules } from '../src/arcade/games/shell-song/song/levels3d';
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
const REFERENCE_MEASUREMENT_PITCHES_HZ = [209, 252, 310, 415] as const;
const sha = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const db = (ratio: number) => 20 * Math.log10(ratio);
const centsApart = (aHz: number, bHz: number) => 1200 * Math.abs(Math.log2(aHz / bHz));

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

/**
 * Period-based fundamental pitch detector using YIN cumulative mean normalized difference (CMND).
 * Searches lags covering [minHz, maxHz] (150–900 Hz by default, low enough to catch any octave drop)
 * and takes the first local CMND minimum under `threshold` (0.10), with parabolic lag interpolation.
 */
function yinPitch(samples: Float32Array, rate: number, startSec: number, winSec = 0.06, minHz = 150, maxHz = 900, threshold = 0.10): { hz: number; cmnd: number } {
  const start = Math.round(startSec * rate);
  const width = Math.round(winSec * rate);
  const minLag = Math.floor(rate / maxHz);
  const maxLag = Math.ceil(rate / minHz);
  const diff = new Float64Array(maxLag + 1);
  for (let tau = 1; tau <= maxLag; tau++) {
    let sum = 0;
    for (let i = 0; i < width; i++) {
      const delta = samples[start + i] - samples[start + i + tau];
      sum += delta * delta;
    }
    diff[tau] = sum;
  }
  const cmnd = new Float64Array(maxLag + 1);
  cmnd[0] = 1;
  let running = 0;
  for (let tau = 1; tau <= maxLag; tau++) {
    running += diff[tau];
    cmnd[tau] = running > 0 ? (diff[tau] * tau) / running : 1;
  }
  let chosen = -1;
  for (let tau = minLag; tau < maxLag; tau++) {
    if (cmnd[tau] < threshold && cmnd[tau] <= cmnd[tau - 1] && cmnd[tau] <= cmnd[tau + 1]) {
      chosen = tau;
      break;
    }
  }
  if (chosen < 0) {
    let best = minLag;
    for (let tau = minLag + 1; tau <= maxLag; tau++) if (cmnd[tau] < cmnd[best]) best = tau;
    return { hz: rate / best, cmnd: cmnd[best] };
  }
  const a = cmnd[chosen - 1];
  const b = cmnd[chosen];
  const c = cmnd[chosen + 1];
  const denom = 2 * (a - 2 * b + c);
  const refined = denom !== 0 ? chosen + (a - c) / denom : chosen;
  return { hz: rate / refined, cmnd: b };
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

type SustainTimbre = {
  nonFundamental: number;
  h2: number;
  h3: number;
  h4: number;
  h5: number;
  inharmonic: number;
  flatness: number;
  centroidRatio: number;
  shapeDb: readonly number[];
  vector: readonly number[];
};

/** Single-frame Hann-windowed radix-2 FFT power spectrum starting at sample `start`. */
function hannFftPower(samples: Float32Array, start: number, frameLen = 4096): Float64Array {
  const re = new Float64Array(frameLen);
  const im = new Float64Array(frameLen);
  for (let i = 0; i < frameLen; i++) {
    re[i] = samples[start + i] * 0.5 * (1 - Math.cos((2 * Math.PI * i) / (frameLen - 1)));
  }
  for (let i = 1, j = 0; i < frameLen; i++) {
    let bit = frameLen >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tmp = re[i];
      re[i] = re[j];
      re[j] = tmp;
    }
  }
  for (let len = 2; len <= frameLen; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wRe = Math.cos(ang);
    const wIm = Math.sin(ang);
    for (let i = 0; i < frameLen; i += len) {
      let curRe = 1;
      let curIm = 0;
      for (let j = 0; j < len / 2; j++) {
        const uRe = re[i + j];
        const uIm = im[i + j];
        const vRe = re[i + j + len / 2] * curRe - im[i + j + len / 2] * curIm;
        const vIm = re[i + j + len / 2] * curIm + im[i + j + len / 2] * curRe;
        re[i + j] = uRe + vRe;
        im[i + j] = uIm + vIm;
        re[i + j + len / 2] = uRe - vRe;
        im[i + j + len / 2] = uIm - vIm;
        const nextRe = curRe * wRe - curIm * wIm;
        curIm = curRe * wIm + curIm * wRe;
        curRe = nextRe;
      }
    }
  }
  const power = new Float64Array(frameLen / 2);
  for (let k = 0; k < frameLen / 2; k++) power[k] = re[k] * re[k] + im[k] * im[k];
  return power;
}

/**
 * Direct sub-octave level ratio at `startSec`: linear RMS ratio (`sqrt(power(f0/2) / power(f0))`) in ±2% bands
 * around `f0/2` and `f0`. A limit of 0.05 (~ -26 dB) catches any sub-octave above 5% of `f0`.
 */
function subOctaveRatio(samples: Float32Array, rate: number, f0: number, startSec: number, frameLen = 4096): number {
  const power = hannFftPower(samples, Math.round(startSec * rate), frameLen);
  const df = rate / frameLen;
  const bandSum = (centerHz: number) => {
    let sum = 0;
    const lo = Math.max(1, Math.floor((centerHz * 0.98) / df));
    const hi = Math.min(frameLen / 2 - 1, Math.ceil((centerHz * 1.02) / df));
    for (let k = lo; k <= hi; k++) sum += power[k];
    return sum;
  };
  const sub = bandSum(f0 / 2);
  const fund = bandSum(f0);
  return fund > 0 ? Math.sqrt(sub / fund) : 0;
}

/** RMS dB distance between two pitch-normalised spectral shapes. */
function spectralShapeDistanceDb(a: readonly number[], b: readonly number[]): number {
  let sq = 0;
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    sq += d * d;
  }
  return Math.sqrt(sq / a.length);
}

/** Compute Hann-windowed averaged FFT spectral features and pitch-normalised dB shape over [startSec, endSec]. */
function sustainTimbre(samples: Float32Array, rate: number, f0: number, startSec = 0.3, endSec = 1.5): SustainTimbre {
  const start = Math.round(startSec * rate);
  const end = Math.round(endSec * rate);
  const frameLen = 4096;
  const hop = 2048;
  const power = new Float64Array(frameLen / 2);
  let frames = 0;
  for (let pos = start; pos + frameLen <= end; pos += hop) {
    const frame = hannFftPower(samples, pos, frameLen);
    for (let k = 0; k < frameLen / 2; k++) power[k] += frame[k];
    frames++;
  }
  if (frames > 0) for (let k = 0; k < frameLen / 2; k++) power[k] /= frames;
  const df = rate / frameLen;
  let total = 0;
  let weightedHz = 0;
  for (let k = 1; k < frameLen / 2; k++) {
    total += power[k];
    weightedHz += power[k] * k * df;
  }
  const band = (centerHz: number, tolFrac: number) => {
    let sum = 0;
    const lo = Math.max(1, Math.floor((centerHz * (1 - tolFrac)) / df));
    const hi = Math.min(frameLen / 2 - 1, Math.ceil((centerHz * (1 + tolFrac)) / df));
    for (let k = lo; k <= hi; k++) sum += power[k];
    return total > 0 ? sum / total : 0;
  };
  const ratioBandPower = (loRatio: number, hiRatio: number) => {
    let sum = 0;
    const lo = Math.max(1, Math.floor((f0 * loRatio) / df));
    const hi = Math.min(frameLen / 2 - 1, Math.ceil((f0 * hiRatio) / df));
    for (let k = lo; k <= hi; k++) sum += power[k];
    return sum;
  };
  const h1 = band(f0, 0.10);
  const h2 = band(f0 * 2, 0.04);
  const h3 = band(f0 * 3, 0.04);
  const h4 = band(f0 * 4, 0.03);
  const h5 = band(f0 * 5, 0.03);
  const inharmonic =
    band(f0 * 2.38, 0.03) +
    band(f0 * 2.756, 0.03) +
    band(f0 * 3.86, 0.025) +
    band(f0 * 5.404, 0.03) +
    band(f0 * 6.12, 0.03);
  // Pitch-normalised spectral shape in dB across 23 uniform 0.25x ratio bands from 1.25x to 7.0x (floored at -45 dB).
  const fundRef = ratioBandPower(0.85, 1.15);
  const shapeDb: number[] = [];
  for (let r = 1.25; r < 7.0; r += 0.25) {
    const bandP = ratioBandPower(r, r + 0.25);
    shapeDb.push(Math.max(-45, 10 * Math.log10((bandP + 1e-18) / (fundRef + 1e-18))));
  }
  let logSum = 0;
  let linSum = 0;
  let count = 0;
  for (let k = Math.floor(500 / df); k <= Math.ceil(4500 / df); k++) {
    const p = power[k] + 1e-18;
    logSum += Math.log(p);
    linSum += p;
    count++;
  }
  const flatness = Math.exp(logSum / count) / (linSum / count);
  const centroidRatio = total > 0 ? weightedHz / total / f0 : 0;
  return {
    nonFundamental: 1 - h1,
    h2,
    h3,
    h4,
    h5,
    inharmonic,
    flatness,
    centroidRatio,
    shapeDb,
    vector: [h2 * 10, h3 * 10, h4 * 10, h5 * 10, inharmonic * 10, flatness * 15, (centroidRatio - 1) * 3],
  };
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

/** Play a real w1-1 cleared round through the 3D engine and collect its emitted events. */
function runClearedRound(): Song3DEvent[] {
  let state = createSong3DEngine(song3DRules(song3DLevel('w1-1')), 1);
  const events: Song3DEvent[] = [];
  const apply = (res: { engine: typeof state; events: Song3DEvent[] }) => {
    state = res.engine;
    events.push(...res.events);
  };
  for (let step = 0; step < 500 && state.stage.kind !== 'ended'; step++) {
    if (state.stage.kind === 'turn') {
      const target = state.round.pattern[state.round.cursor];
      apply(song3DReduce(state, { type: 'down', touches: [{ id: 1, shell: target }] }));
      apply(song3DStep(state, 100));
      apply(song3DReduce(state, { type: 'up', ids: [1] }));
      apply(song3DStep(state, 100));
    } else {
      apply(song3DStep(state, 100));
    }
  }
  expect(state.stage.kind).toBe('ended');
  return events;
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

  it('starts every clip at sample 0 with no leading silence, balances RMS within 3 dB of the shared result tone, and ends at zero', () => {
    const clear = parseWav(readFileSync('assets/arcade/clear.wav'));
    const voiceRms: number[] = [];
    for (const spec of SONG_CLIP_SPECS) {
      const parsed = parseWav(readFileSync(join(DIR, `${spec.clip}.wav`)));
      // Sample 0 is strictly non-zero (zero leading silent samples) and early 5 ms onset is clearly audible.
      expect(Math.abs(parsed.sample0Int), `${spec.clip} sample 0`).toBeGreaterThan(0);
      expect(parsed.early5msPeak, `${spec.clip} early 5ms peak`).toBeGreaterThanOrEqual(spec.kind === 'voice' ? 0.08 : 0.015);
      // Clean tail fade to silence.
      expect(parsed.lastSampleInt, `${spec.clip} last sample`).toBe(0);
      // Exact duration matches spec.
      expect(parsed.seconds, `${spec.clip} duration`).toBeCloseTo(spec.seconds, 3);
      // Clean headroom and balanced RMS sitting within ~3 dB of `assets/arcade/clear.wav`.
      expect(parsed.peak, `${spec.clip} peak headroom`).toBeLessThan(0.70);
      expect(parsed.peak, `${spec.clip} audible peak`).toBeGreaterThanOrEqual(0.08);
      expect(Math.abs(db(parsed.rms / clear.rms)), `${spec.clip} dB vs clear.wav`).toBeLessThanOrEqual(3.0);
      expect(parsed.rms, `${spec.clip} target RMS`).toBeCloseTo(spec.targetRms, 3);
      if (spec.kind === 'voice') voiceRms.push(parsed.rms);
    }
    // All six shell voices sit at balanced loudness within 0.5 dB of each other.
    expect(db(Math.max(...voiceRms) / Math.min(...voiceRms))).toBeLessThanOrEqual(0.5);
  });

  it('gives all six shell voices 1.6 s natural sustain and period-based pitches rising left to right, clear of the reference measurement\'s pitches', () => {
    expect(SONG3D_SUSTAIN_MS).toBe(1500);
    const measuredEarly: number[] = [];
    const measuredLate: number[] = [];
    for (let i = 0; i < 6; i++) {
      const parsed = parseWav(readFileSync(join(DIR, `voice-${i}.wav`)));
      expect(parsed.seconds, `voice-${i}`).toBeCloseTo(1.6, 3);
      // Still clearly sounding during [1.2 s, 1.5 s], right up to the 1.5 s hold limit.
      const sustain = windowRms(parsed.samples, parsed.rate, 1.2, 1.5);
      expect(sustain, `voice-${i} sustain RMS`).toBeGreaterThanOrEqual(0.035);
      // Period-based YIN pitch (threshold 0.10) + direct f0/2 sub-octave check (<= 0.05 of f0) at 0.2 s and 0.8 s.
      const early = yinPitch(parsed.samples, parsed.rate, 0.2);
      const late = yinPitch(parsed.samples, parsed.rate, 0.8);
      expect(early.cmnd, `voice-${i} early CMND`).toBeLessThan(0.10);
      expect(late.cmnd, `voice-${i} late CMND`).toBeLessThan(0.10);
      expect(Math.abs(early.hz - SONG_VOICE_PITCHES[i]), `voice-${i} early YIN ${early.hz.toFixed(1)} vs ${SONG_VOICE_PITCHES[i]}`).toBeLessThanOrEqual(3);
      expect(Math.abs(late.hz - SONG_VOICE_PITCHES[i]), `voice-${i} late YIN ${late.hz.toFixed(1)} vs ${SONG_VOICE_PITCHES[i]}`).toBeLessThanOrEqual(3);
      expect(subOctaveRatio(parsed.samples, parsed.rate, SONG_VOICE_PITCHES[i], 0.2), `voice-${i} f0/2 sub-octave at 0.2 s`).toBeLessThanOrEqual(0.05);
      expect(subOctaveRatio(parsed.samples, parsed.rate, SONG_VOICE_PITCHES[i], 0.8), `voice-${i} f0/2 sub-octave at 0.8 s`).toBeLessThanOrEqual(0.05);
      measuredEarly.push(early.hz);
      measuredLate.push(late.hz);
    }
    // Strictly rising left to right at both points in the sustain.
    for (let i = 1; i < 6; i++) {
      expect(measuredEarly[i], `early voice-${i} > voice-${i - 1}`).toBeGreaterThan(measuredEarly[i - 1]);
      expect(measuredLate[i], `late voice-${i} > voice-${i - 1}`).toBeGreaterThan(measuredLate[i - 1]);
    }
    // Our own scale, distinct from today's 2D shell-0..5 (C4 major pentatonic).
    const legacy2D = [0, 1, 2, 3, 4, 5].map(i => Math.round(yinPitch(parseWav(readFileSync(`assets/arcade/shell-${i}.wav`)).samples, SAMPLE_RATE, 0.1).hz));
    expect(measuredEarly.map(Math.round)).not.toEqual(legacy2D);
  });

  it('stays at least 50 cents clear of the reference measurement\'s pitches', () => {
    for (let i = 0; i < 6; i++) {
      const parsed = parseWav(readFileSync(join(DIR, `voice-${i}.wav`)));
      const early = yinPitch(parsed.samples, parsed.rate, 0.2);
      const late = yinPitch(parsed.samples, parsed.rate, 0.8);
      for (const refHz of REFERENCE_MEASUREMENT_PITCHES_HZ) {
        expect(centsApart(early.hz, refHz), `voice-${i} (${early.hz.toFixed(1)} Hz) vs reference ${refHz} Hz`).toBeGreaterThanOrEqual(50);
        expect(centsApart(late.hz, refHz), `voice-${i} (${late.hz.toFixed(1)} Hz) vs reference ${refHz} Hz`).toBeGreaterThanOrEqual(50);
      }
    }
  });

  it('keeps each voice\'s own timbre distinct across the 0.3–1.5 s sustain window and fails if any voice collapses to a plain sine', () => {
    const timbres = [0, 1, 2, 3, 4, 5].map(i =>
      sustainTimbre(parseWav(readFileSync(join(DIR, `voice-${i}.wav`))).samples, SAMPLE_RATE, SONG_VOICE_PITCHES[i], 0.3, 1.5),
    );
    // No voice collapses to a plain sine (a plain sine has < 0.5% non-fundamental energy).
    for (let i = 0; i < 6; i++) {
      expect(timbres[i].nonFundamental, `voice-${i} sustained non-fundamental energy`).toBeGreaterThanOrEqual(0.06);
    }
    // Signature sustained character per shell:
    // 0: soft bell (sustained inharmonic bell partials + warm 2nd harmonic)
    expect(timbres[0].inharmonic, 'voice-0 bell inharmonic').toBeGreaterThanOrEqual(0.025);
    expect(timbres[0].h2, 'voice-0 bell 2nd harmonic').toBeGreaterThanOrEqual(0.03);
    // 1: bamboo flute (sustained broadband breath air noise + 2nd & 3rd harmonics)
    expect(timbres[1].flatness, 'voice-1 flute breath floor').toBeGreaterThanOrEqual(0.02);
    for (const j of [0, 2, 3, 4, 5]) expect(timbres[1].flatness, `flute breath > voice-${j}`).toBeGreaterThan(timbres[j].flatness * 10);
    // 2: shell-on-shell clink (bright sustained inharmonic ceramic partials, zero 2nd/3rd)
    expect(timbres[2].inharmonic, 'voice-2 clink inharmonic').toBeGreaterThanOrEqual(0.08);
    expect(timbres[2].inharmonic, 'clink more inharmonic than bell').toBeGreaterThan(timbres[0].inharmonic * 2);
    // 3: warm conch hum (warm 2nd harmonic, dark upper spectrum, zero inharmonic)
    expect(timbres[3].h2, 'voice-3 hum 2nd harmonic').toBeGreaterThanOrEqual(0.08);
    expect(timbres[3].inharmonic, 'voice-3 hum clean of inharmonics').toBeLessThan(0.005);
    expect(timbres[3].centroidRatio, 'voice-3 hum dark centroid').toBeLessThanOrEqual(1.15);
    // 4: hollow, glassy water-drop pluck (odd partials only: 3x and 5x, no 2x, zero inharmonic or breath noise)
    expect(timbres[4].h2, 'voice-4 hollow drop omits 2nd harmonic').toBeLessThan(0.005);
    expect(timbres[4].h3, 'voice-4 glassy drop 3rd partial').toBeGreaterThanOrEqual(0.04);
    expect(timbres[4].h5, 'voice-4 glassy drop 5th partial').toBeGreaterThanOrEqual(0.015);
    expect(timbres[4].inharmonic, 'voice-4 pluck clean odd harmonics').toBeLessThan(0.005);
    // 5: round marimba (strong tuned 4th bar partial with suppressed 2nd and 3rd harmonics)
    expect(timbres[5].h4, 'voice-5 marimba 4th partial').toBeGreaterThanOrEqual(0.08);
    expect(timbres[5].h2, 'voice-5 marimba suppressed 2nd').toBeLessThan(0.01);
    expect(timbres[5].h3, 'voice-5 marimba suppressed 3rd').toBeLessThan(0.01);

    // Every pair of voices stays well separated in sustained timbre feature space.
    for (let i = 0; i < 6; i++) {
      for (let j = i + 1; j < 6; j++) {
        const distance = Math.hypot(...timbres[i].vector.map((v, k) => v - timbres[j].vector[k]));
        expect(distance, `sustain timbre distance voice-${i} vs voice-${j}`).toBeGreaterThanOrEqual(0.35);
      }
    }
  });

  it('separates every pair of voices by at least 8 dB in pitch-normalised spectral shape across 0.3–1.5 s', () => {
    const shapes = [0, 1, 2, 3, 4, 5].map(i =>
      sustainTimbre(parseWav(readFileSync(join(DIR, `voice-${i}.wav`))).samples, SAMPLE_RATE, SONG_VOICE_PITCHES[i], 0.3, 1.5).shapeDb,
    );
    for (let i = 0; i < 6; i++) {
      for (let j = i + 1; j < 6; j++) {
        const shapeDbDist = spectralShapeDistanceDb(shapes[i], shapes[j]);
        expect(shapeDbDist, `pitch-normalised spectral-shape distance voice-${i} vs voice-${j} (dB)`).toBeGreaterThanOrEqual(8.0);
      }
    }
  });

  it('keeps song3d-hmm at 250 ms, soft in RMS and peak below voice-0 with no buzz, and finishes song3d-sweep inside the 1.2 s ending from its real start', () => {
    expect(SONG3D_HMM_MS).toBe(250);
    expect(SONG3D_ENDING_MS).toBe(1200);

    const hmm = parseWav(readFileSync(join(DIR, 'hmm.wav')));
    const voice0 = parseWav(readFileSync(join(DIR, 'voice-0.wav')));
    expect(Math.round(hmm.seconds * 1000)).toBe(SONG3D_HMM_MS);
    // Clearly softer than voice-0 in BOTH RMS (>= 3 dB lower) and peak.
    expect(db(voice0.rms / hmm.rms), 'hmm dB below voice-0 RMS').toBeGreaterThanOrEqual(3.0);
    expect(hmm.peak, 'hmm peak below voice-0').toBeLessThan(voice0.peak);
    // Warm and low, never a harsh buzz: low-band energy dominates high-frequency buzz band by > 20x.
    let lowEnergy = 0;
    let highEnergy = 0;
    for (let hz = 140; hz <= 380; hz += 10) lowEnergy += dftMagnitude(hmm.samples, hmm.rate, hz, 0, hmm.samples.length);
    for (let hz = 800; hz <= 4000; hz += 40) highEnergy += dftMagnitude(hmm.samples, hmm.rate, hz, 0, hmm.samples.length);
    expect(lowEnergy).toBeGreaterThan(0.01);
    expect(highEnergy / lowEnergy).toBeLessThan(0.05);

    // Drive a real cleared round through the 3D engine to verify the sweep's real start + length against `end`.
    const events = runClearedRound();
    const ending = events.find((e): e is Extract<Song3DEvent, { kind: 'ending' }> => e.kind === 'ending');
    const end = events.find((e): e is Extract<Song3DEvent, { kind: 'end' }> => e.kind === 'end');
    expect(ending).toBeDefined();
    expect(end).toBeDefined();
    expect(ending!.phase).toBe('cleared');
    expect(ending!.ms).toBe(SONG3D_ENDING_MS);
    expect(end!.at - ending!.at).toBe(SONG3D_ENDING_MS);
    // No wave event overlaps the cleared ending's sweep.
    expect(events.filter(e => e.kind === 'wave' && e.at >= ending!.at)).toEqual([]);

    const sweep = parseWav(readFileSync(join(DIR, 'sweep.wav')));
    const sweepDurationMs = Math.round(sweep.seconds * 1000);
    expect(sweepDurationMs).toBe(SONG3D_SWEEP_MS);
    expect(SONG3D_SWEEP_START_OFFSET_MS).toBeGreaterThanOrEqual(0);
    // Sweep audio starts immediately at sample 0 inside the clip and finishes strictly before `end.at`.
    expect(Math.abs(sweep.sample0Int)).toBeGreaterThan(0);
    expect(sweep.early5msPeak).toBeGreaterThanOrEqual(0.05);
    const sweepStartAt = ending!.at + SONG3D_SWEEP_START_OFFSET_MS;
    const sweepFinishAt = sweepStartAt + sweepDurationMs;
    expect(sweepFinishAt).toBeLessThan(end!.at);
    expect(end!.at - sweepFinishAt).toBeGreaterThanOrEqual(100);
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
    // Reef registers through forLevel because its own switch is on.
    expect(Object.keys(offTable).sort()).toEqual(['fruit-splash', 'reef-builder', 'tall-order']);

    // Simulate switching a 3D world on via a test-supplied non-empty SONG_3D.
    vi.resetModules();
    vi.doMock('../src/arcade/games/shell-song/play/choose', () => ({ SONG_3D: new Set(['w1']) }));
    const { gameSounds: onTable } = await import('../src/arcade/gameSounds');
    const { useArcadeAudio } = await import('../src/arcade/audio');
    expect(onTable['shell-song']).toBeDefined();
    expect(Object.keys(onTable).sort()).toEqual(['fruit-splash', 'reef-builder', 'shell-song', 'tall-order']);
    expect(onTable['shell-song']!.fast).toEqual(SONG3D_VOICE_TONES);
    expect(Object.keys(onTable['shell-song']!.tones).sort()).toEqual([...SONG3D_TONES].sort());
    expect(registrationIssues(onTable)).toEqual([]);

    function Host({ game }: { game: ArcadeId }) {
      useArcadeAudio(game, { sound: true, help: true }, false, true, false, false, game === 'shell-song' ? song3DLevel('w1-1') : undefined);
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
  it('lists every new clip in scripts/export-public.mjs and records sha256 + exact synthesis seeds and parameters in scripts/public-audio-receipt.json', () => {
    const exporter = readFileSync('scripts/export-public.mjs', 'utf8');
    expect(exporter).toContain('arcade/song-sfx/voice-${i}.wav');
    expect(exporter).toContain('arcade/song-sfx/${n}.wav');
    for (const cue of ['hmm', 'wave', 'sweep', 'hum']) expect(exporter).toContain(`'${cue}'`);

    const receipt = JSON.parse(readFileSync(RECEIPT, 'utf8')) as {
      sha256: Record<string, string>;
      sources?: Record<string, { generator: string; key: string; seeds?: string[]; parameters: Record<string, unknown> }>;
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
    for (const spec of SONG_CLIP_SPECS) {
      const entry = receipt.sources![`arcade/song-sfx/${spec.clip}.wav`];
      expect(entry.generator).toBe(GENERATOR_PATH);
      expect(entry.parameters.sampleRate).toBe(SAMPLE_RATE);
      if (spec.seeds.length === 0) {
        expect(entry.seeds, `${spec.clip} omits unused seeds`).toBeUndefined();
      } else {
        expect(entry.seeds, `${spec.clip} seeds`).toEqual(spec.seeds.map(s => `0x${s.toString(16)}`));
      }
    }
    // Wave explicitly records both of its noise seeds.
    expect(receipt.sources!['arcade/song-sfx/wave.wav'].seeds).toEqual(['0x50a202', '0x5367a3']);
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
