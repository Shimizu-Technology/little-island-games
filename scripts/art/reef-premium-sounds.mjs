// Original Reef Builder 3D sounds (RB1.14, issue #588): the lagoon nursery's own small cues and its quiet 24 s
// lagoon wash music bed.
//
// The cues, each played on the frame of its event:
// - pick: a soft bubble as a coral lifts from the tray (~70 ms);
// - place: a light coral "tik" as it settles on its space (~75 ms);
// - chime-1 .. chime-4: a shell chime of about 1.0 s for a clear, richer for 1, 2, 3 and 4 or more lines at once;
// - streak-1 .. streak-6: our own five-note island scale (A-flat major pentatonic: Ab4 Bb4 C5 Eb5 F5, then Ab5 as the
//   sixth step), one note for each clearing drop, climbing for streaks 1 to 6 and then holding on the sixth;
// - clean: the Clean Reef flourish (~1.15 s, inside the 1.2 s school and sunlight ripples);
// - tide: the gentle tide's wash (~0.95 s, inside the 0.9 s wash and its settle);
// - pip: Pip's little cheer (~0.36 s).
// A bad drop is silent: it has no clip at all.
//
// Our scale stays well clear (over 100 cents) of the reference measurement's pitches (312, 348, 370, 392 Hz and the
// 390 Hz clear chime), and of Shell Song 3D's D-major steps.
//
// The lagoon wash (lagoon-wash.wav): 24.000 s, 22,050 Hz mono 16-bit, mastered to RMS -32 dBFS (+/- 1 dB) over the
// whole loop with peaks at or under -12 dBFS, so at the shared music volume (0.2) it sits about 4.4 dB under today's
// reef-loop.wav (-27.4 dBFS RMS). Soft filtered surf rises and falls in swells whose periods divide 24 s, with a few
// low shell tones that ring out well inside the loop. The loop is rendered 2 s long past its end and that tail is
// cross-faded into its start (equal power), so the last sample runs straight on into the first: no click and no gap.
// The generator measures the RMS, the peak and the join as it writes the file, and refuses to write one that misses.
//
// Every clip is synthesized offline here from sine and cosine oscillators and seeded xorshift32 noise. Nothing is
// sampled or recorded from anywhere, including the app's other games, and no tune is borrowed. Nothing is downloaded,
// here or at run time. Every cue is uncompressed 16-bit mono PCM at 22,050 Hz, starts sounding at sample 0 and fades
// cleanly to 0 at its last sample.
//
// Run `node scripts/art/reef-premium-sounds.mjs` from anywhere. It writes the WAV files into assets/arcade/reef-sfx/
// and their sha256 hashes and exact synthesis entries into scripts/public-audio-receipt.json. Only the
// `arcade/reef-sfx/` entries of the receipt are set, and stale `arcade/reef-sfx/` entries are pruned; every other entry
// is read and written back unchanged. Running it twice gives byte-identical files and receipt.
//
// A test may point it elsewhere with `--out <folder>` and `--receipt <file>`.
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SAMPLE_RATE = 22_050;
export const GENERATOR_PATH = 'scripts/art/reef-premium-sounds.mjs';

/** Our own island scale: A-flat major pentatonic's five notes, then the sixth step an octave over the first. */
export const REEF_SCALE_HZ = [415.3, 466.16, 523.25, 622.25, 698.46, 830.61];

/** The lagoon wash's length and mastering target. */
export const WASH_SECONDS = 24;
export const WASH_TARGET_RMS_DBFS = -32;
export const WASH_RMS_TOLERANCE_DB = 1;
export const WASH_PEAK_MAX_DBFS = -12;
/** The 2 s tail rendered past the loop's end and cross-faded into its start. */
const WASH_SEAM_SECONDS = 2;

const TAU = 2 * Math.PI;
const sine = cycles => Math.sin(TAU * cycles);
const cosine = cycles => Math.cos(TAU * cycles);
const dbfs = v => 20 * Math.log10(v);

/** Starts at once (a small floor at sample 0, a fast rise over `attack`), then decays exponentially. */
const attackDecay = (t, attack, decay, floor = 0.08) => {
  if (t < 0) return 0;
  return (floor + (1 - floor) * Math.min(1, t / attack)) * Math.exp(-t * decay);
};

/** A continuous-phase oscillator: call once a sample with the frequency now, in Hz. */
function phaseVoice(initialPhase = 0.25) {
  let phase = initialPhase;
  return hz => {
    const out = sine(phase);
    phase += hz / SAMPLE_RATE;
    return out;
  };
}

/** Seeded xorshift32 noise through a one-pole low-pass (`top`) and a one-pole high-pass (`bottom`). */
function seededNoise(seed) {
  let state = (seed >>> 0) || 1;
  let low = 0;
  let floor = 0;
  return (top, bottom = 0) => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    const white = (state >>> 0) / 0x80000000 - 1;
    low += top * (white - low);
    floor += bottom * (low - floor);
    return low - floor;
  };
}

/** A struck shell note: a round fundamental with a soft octave and a glassy upper partial, each decaying on its own. */
function shellNote(t, hz, decay, bright = 1) {
  if (t < 0) return 0;
  return (
    0.7 * cosine(hz * t) * attackDecay(t, 0.003, decay, 0.1) +
    0.2 * bright * cosine(hz * 2.0 * t) * attackDecay(t, 0.002, decay * 1.8, 0.08) +
    0.1 * bright * cosine(hz * 3.97 * t) * attackDecay(t, 0.0015, decay * 3.1, 0.06)
  );
}

/** The four clear chimes: which scale steps ring, and when (s), for 1, 2, 3 and 4 or more lines. */
const CHIME_NOTES = [
  [[0, 0]],
  [[0, 0], [2, 0.07]],
  [[0, 0], [2, 0.06], [3, 0.12]],
  [[0, 0], [2, 0.05], [3, 0.1], [5, 0.15]],
];

function chimeSpec(lines) {
  const notes = CHIME_NOTES[lines - 1];
  return {
    clip: `chime-${lines}`,
    key: `reef3d-chime-${lines}`,
    timbre: `shell chime, ${lines === 4 ? '4 or more lines' : `${lines} line${lines > 1 ? 's' : ''}`}`,
    seconds: 1.0,
    targetRms: 0.052 + lines * 0.004,
    seeds: lines >= 3 ? [0x5eef00 + lines] : [],
    parameters: {
      sampleRate: SAMPLE_RATE,
      seconds: 1.0,
      targetRms: 0.052 + lines * 0.004,
      timbre: 'struck-shell-chime',
      notes: notes.map(([step, at]) => ({ hz: REEF_SCALE_HZ[step], at })),
      decay: 4.2,
      sparkle: lines >= 3,
    },
    make(seeds) {
      const sparkle = seeds.length ? seededNoise(seeds[0]) : null;
      return t => {
        let sum = 0;
        for (const [step, at] of notes) sum += shellNote(t - at, REEF_SCALE_HZ[step], 4.2, 0.8 + 0.1 * lines);
        if (sparkle) sum += 0.05 * sparkle(0.6, 0.3) * Math.exp(-t * 5);
        const tail = t <= 0.9 ? 1 : Math.max(0, (1.0 - t) / 0.1) ** 1.6;
        return sum * tail;
      };
    },
  };
}

function streakSpec(step) {
  const hz = REEF_SCALE_HZ[step - 1];
  return {
    clip: `streak-${step}`,
    key: `reef3d-streak-${step}`,
    timbre: `island scale step ${step}`,
    seconds: 0.45,
    targetRms: 0.05,
    seeds: [],
    parameters: { sampleRate: SAMPLE_RATE, seconds: 0.45, targetRms: 0.05, timbre: 'bamboo-marimba-pluck', hz, decay: 9 },
    make() {
      return t => {
        // A soft wooden pluck: the fundamental and a quiet fourth partial, like a bamboo bar.
        const body = 0.82 * sine(hz * t) * attackDecay(t, 0.002, 9, 0.12) + 0.18 * sine(hz * 4.0 * t) * attackDecay(t, 0.001, 26, 0.1);
        const tail = t <= 0.38 ? 1 : Math.max(0, (0.45 - t) / 0.07) ** 1.5;
        return body * tail;
      };
    },
  };
}

/**
 * Every Reef Builder 3D cue, synthesized and RMS-balanced to sit within a few dB of the shared clear tone
 * (`assets/arcade/clear.wav`, -24.6 dBFS RMS), the pick and the tik softer than a chime.
 * `seeds` records the exact xorshift32 seeds `make(seeds)` uses (empty when a clip uses no noise).
 */
export const REEF_CLIP_SPECS = [
  {
    clip: 'pick',
    key: 'reef3d-pick',
    timbre: 'soft bubble',
    seconds: 0.07,
    targetRms: 0.04,
    seeds: [],
    parameters: { sampleRate: SAMPLE_RATE, seconds: 0.07, targetRms: 0.04, timbre: 'rising-bubble', fromHz: 470, toHz: 860 },
    make() {
      const voice = phaseVoice(0.25);
      return t => {
        // A bubble: a sine whose pitch rises quickly as it closes, with a round attack.
        const p = Math.min(1, t / 0.07);
        const hz = 470 + (860 - 470) * p * p;
        const env = (0.1 + 0.9 * Math.min(1, t / 0.006)) * Math.sin(Math.PI * Math.min(1, (t + 0.004) / 0.074));
        return voice(hz) * env;
      };
    },
  },
  {
    clip: 'place',
    key: 'reef3d-place',
    timbre: 'light coral tik',
    seconds: 0.075,
    targetRms: 0.038,
    seeds: [0x7e1c01],
    parameters: { sampleRate: SAMPLE_RATE, seconds: 0.075, targetRms: 0.038, timbre: 'coral-tik', partialsHz: [1480, 2310, 3530] },
    make([seed]) {
      const grit = seededNoise(seed);
      return t => {
        const ring = 0.6 * sine(1480 * t) * Math.exp(-t * 70) + 0.28 * sine(2310 * t) * Math.exp(-t * 95) + 0.12 * sine(3530 * t) * Math.exp(-t * 130);
        const click = 0.35 * grit(0.7, 0.4) * Math.exp(-t * 260);
        return (ring + click) * (0.2 + 0.8 * Math.min(1, t / 0.0015));
      };
    },
  },
  chimeSpec(1),
  chimeSpec(2),
  chimeSpec(3),
  chimeSpec(4),
  ...[1, 2, 3, 4, 5, 6].map(streakSpec),
  {
    clip: 'clean',
    key: 'reef3d-clean',
    timbre: 'Clean Reef flourish',
    seconds: 1.15,
    targetRms: 0.06,
    seeds: [0xc1ea9e],
    parameters: { sampleRate: SAMPLE_RATE, seconds: 1.15, targetRms: 0.06, timbre: 'rising-scale-flourish', scaleHz: REEF_SCALE_HZ, stepSeconds: 0.075, endsInsideMs: 1200 },
    make([seed]) {
      const shimmer = seededNoise(seed);
      return t => {
        let sum = 0;
        for (let i = 0; i < REEF_SCALE_HZ.length; i++) sum += shellNote(t - i * 0.075, REEF_SCALE_HZ[i], i === REEF_SCALE_HZ.length - 1 ? 3.2 : 7, 0.9) * (0.4 + i * 0.04);
        // The last step rings with its own fifth below, like light on the water.
        sum += 0.22 * shellNote(t - 0.45, REEF_SCALE_HZ[3], 3.4, 0.6);
        sum += 0.05 * shimmer(0.55, 0.25) * Math.sin(Math.PI * Math.min(1, t / 1.0)) * (t < 1.0 ? 1 : 0);
        const tail = t <= 1.04 ? 1 : Math.max(0, (1.15 - t) / 0.11) ** 1.6;
        return sum * tail;
      };
    },
  },
  {
    clip: 'tide',
    key: 'reef3d-tide',
    timbre: 'gentle tide wash',
    seconds: 0.95,
    targetRms: 0.05,
    seeds: [0x71de01, 0x71de02],
    parameters: { sampleRate: SAMPLE_RATE, seconds: 0.95, targetRms: 0.05, timbre: 'soft-surf-swell', lowHz: 140 },
    make([foamSeed, surfSeed]) {
      const foam = seededNoise(foamSeed), surf = seededNoise(surfSeed), low = phaseVoice(0.25);
      return t => {
        const p = Math.min(1, t / 0.95);
        const swell = Math.sin(Math.PI * Math.min(1, (t + 0.05) / 1.0)) ** 1.2;
        const rise = 0.14 + 0.86 * Math.min(1, t / 0.01);
        const wash = 0.66 * foam(0.1 + 0.16 * Math.sin(Math.PI * p), 0.02) + 0.24 * surf(0.3, 0.1) * Math.exp(-t * 2);
        return (wash + 0.14 * low(140 - 30 * p) * Math.exp(-t * 3)) * swell * rise;
      };
    },
  },
  {
    clip: 'pip',
    key: 'reef3d-pip',
    timbre: 'Pip cheer',
    seconds: 0.36,
    targetRms: 0.05,
    seeds: [],
    parameters: { sampleRate: SAMPLE_RATE, seconds: 0.36, targetRms: 0.05, timbre: 'two-chirp-cheer', notesHz: [REEF_SCALE_HZ[2] * 2, REEF_SCALE_HZ[4] * 2] },
    make() {
      const voice = phaseVoice(0.25), over = phaseVoice(0.25);
      return t => {
        // Two quick rising chirps: up to C6, then up to F6.
        const first = t < 0.16;
        const local = first ? t : t - 0.16;
        const to = first ? REEF_SCALE_HZ[2] * 2 : REEF_SCALE_HZ[4] * 2;
        const hz = to * (0.82 + 0.18 * Math.min(1, local / 0.05));
        const env = (first ? Math.sin(Math.PI * Math.min(1, (t + 0.01) / 0.17)) : Math.sin(Math.PI * Math.min(1, local / 0.2))) * (0.15 + 0.85 * Math.min(1, t / 0.004));
        return (0.85 * voice(hz) + 0.15 * over(hz * 2)) * env;
      };
    },
  },
];

export const REEF_CLIPS = REEF_CLIP_SPECS.map(spec => spec.clip);

/** The lagoon wash's synthesis entry. */
export const WASH_SPEC = {
  clip: 'lagoon-wash',
  key: 'music',
  timbre: 'quiet lagoon wash music bed',
  seconds: WASH_SECONDS,
  seeds: [0x1a6007, 0x1a6008],
  parameters: {
    sampleRate: SAMPLE_RATE,
    seconds: WASH_SECONDS,
    targetRmsDbfs: WASH_TARGET_RMS_DBFS,
    rmsToleranceDb: WASH_RMS_TOLERANCE_DB,
    peakMaxDbfs: WASH_PEAK_MAX_DBFS,
    seamSeconds: WASH_SEAM_SECONDS,
    swellPeriodsSeconds: [6, 8, 12],
    shellTones: [
      { at: 3.0, hz: REEF_SCALE_HZ[0] / 2 }, { at: 9.0, hz: REEF_SCALE_HZ[2] / 2 },
      { at: 15.0, hz: REEF_SCALE_HZ[3] / 2 }, { at: 19.5, hz: REEF_SCALE_HZ[1] / 2 },
    ],
  },
};

/** Renders a cue: RMS-balanced, sounding from sample 0, ending strictly at 0. */
export function renderClip(clipName) {
  const spec = REEF_CLIP_SPECS.find(item => item.clip === clipName);
  if (!spec) throw new RangeError(`Unknown Reef Builder clip: ${clipName}`);
  const count = Math.round(spec.seconds * SAMPLE_RATE);
  const out = new Float32Array(count);
  const sample = spec.make(spec.seeds);
  for (let i = 0; i < count; i++) {
    const v = sample(i / SAMPLE_RATE);
    if (!Number.isFinite(v)) throw new Error(`reef3d-${clipName} gave a non-finite sample at ${i}`);
    out[i] = v;
  }
  // A smooth tail fade, 12 ms or a fifth of a short clip, so every clip ends at exactly 0 with no click.
  const fadeSamples = Math.min(Math.round(count / 5), Math.round(0.012 * SAMPLE_RATE));
  for (let i = 0; i < fadeSamples; i++) out[count - 1 - i] *= (i / fadeSamples) ** 1.5;
  out[count - 1] = 0;
  let sq = 0;
  for (let i = 0; i < count; i++) sq += out[i] * out[i];
  const rms = Math.sqrt(sq / count);
  if (rms <= 0) throw new Error(`reef3d-${clipName} rendered silence`);
  const gain = spec.targetRms / rms;
  let peak = 0;
  for (let i = 0; i < count; i++) {
    out[i] *= gain;
    peak = Math.max(peak, Math.abs(out[i]));
  }
  if (peak >= 0.7) throw new Error(`reef3d-${clipName} peak ${peak.toFixed(3)} exceeds headroom`);
  return out;
}

/** The lagoon wash before its seam: `seconds` of surf swells and shell tones, unscaled. */
function washSource(seconds) {
  const [foamSeed, deepSeed] = WASH_SPEC.seeds;
  const foam = seededNoise(foamSeed), deep = seededNoise(deepSeed);
  const count = Math.round(seconds * SAMPLE_RATE);
  const out = new Float32Array(count);
  const tones = WASH_SPEC.parameters.shellTones;
  for (let i = 0; i < count; i++) {
    const t = i / SAMPLE_RATE;
    // Swells whose periods divide 24 s, so the surf's rise and fall line up again at the loop's end.
    const swell = 0.55 + 0.25 * (0.5 - 0.5 * cosine(t / 6)) + 0.12 * (0.5 - 0.5 * cosine(t / 8 + 0.3)) + 0.08 * (0.5 - 0.5 * cosine(t / 12 + 0.1));
    const surf = 0.7 * foam(0.07 + 0.04 * swell, 0.004) + 0.3 * deep(0.025, 0.002);
    let shells = 0;
    for (const { at, hz } of tones) shells += 0.11 * shellNote(t - at, hz, 1.6, 0.5);
    out[i] = surf * swell + shells;
  }
  return out;
}

/**
 * Renders the lagoon wash: 24 s, with its 2 s tail cross-faded (equal power) into its start, then scaled to its
 * RMS target. The last sample runs straight on into the first, as the source ran on past the loop's end.
 */
export function renderWash() {
  const count = Math.round(WASH_SECONDS * SAMPLE_RATE), seam = Math.round(WASH_SEAM_SECONDS * SAMPLE_RATE);
  const source = washSource(WASH_SECONDS + WASH_SEAM_SECONDS);
  const out = new Float32Array(count);
  for (let i = 0; i < count; i++) out[i] = source[i];
  for (let i = 0; i < seam; i++) {
    const w = i / seam;
    out[i] = source[count + i] * Math.cos((w * Math.PI) / 2) + source[i] * Math.sin((w * Math.PI) / 2);
  }
  let sq = 0;
  for (let i = 0; i < count; i++) sq += out[i] * out[i];
  const gain = 10 ** (WASH_TARGET_RMS_DBFS / 20) / Math.sqrt(sq / count);
  for (let i = 0; i < count; i++) out[i] *= gain;
  return out;
}

/** 16-bit PCM samples of a float clip. */
function pcmOf(samples, name) {
  const pcm = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i];
    if (!Number.isFinite(v) || Math.abs(v) >= 1) throw new Error(`${name} clips at sample ${i}`);
    pcm[i] = Math.round(v * 32767);
  }
  return pcm;
}

/**
 * The loop's measurements, read from its 16-bit samples: RMS and peak in dBFS, and its join. `joinStep` is the step
 * from the last sample into the first; `joinBend` is how far that step strays from the step before it (a click shows
 * as a step or a bend far bigger than the loop's own); `stepP999` is the 99.9th percentile of the loop's own steps.
 */
export function measureLoop(pcm) {
  const n = pcm.length;
  let sq = 0, peak = 0;
  for (let i = 0; i < n; i++) { const v = pcm[i] / 32768; sq += v * v; peak = Math.max(peak, Math.abs(v)); }
  const steps = new Float64Array(n - 1);
  for (let i = 1; i < n; i++) steps[i - 1] = Math.abs(pcm[i] - pcm[i - 1]);
  const sorted = Array.from(steps).sort((a, b) => a - b);
  const bends = [];
  for (let i = 2; i < n; i++) bends.push(Math.abs(pcm[i] - 2 * pcm[i - 1] + pcm[i - 2]));
  bends.sort((a, b) => a - b);
  const edge = Math.round(0.05 * SAMPLE_RATE);
  const rmsOf = (from, to) => { let s = 0; for (let i = from; i < to; i++) s += (pcm[i] / 32768) ** 2; return Math.sqrt(s / (to - from)); };
  return {
    seconds: n / SAMPLE_RATE,
    rmsDbfs: dbfs(Math.sqrt(sq / n)),
    peakDbfs: dbfs(peak),
    joinStep: Math.abs(pcm[0] - pcm[n - 1]),
    joinBend: Math.abs(pcm[0] - 2 * pcm[n - 1] + pcm[n - 2]),
    stepP999: sorted[Math.floor(sorted.length * 0.999)],
    bendP999: bends[Math.floor(bends.length * 0.999)],
    // The loop never falls silent at its ends (a gap): the first and last 50 ms stay near the whole loop's level.
    headRmsDbfs: dbfs(rmsOf(0, edge)),
    tailRmsDbfs: dbfs(rmsOf(n - edge, n)),
  };
}

/** What is wrong with the loop's measurements, against its mastering target (empty when nothing is). */
export function washIssues(m) {
  const issues = [];
  if (Math.abs(m.seconds - WASH_SECONDS) > 1e-9) issues.push(`length ${m.seconds} s`);
  if (Math.abs(m.rmsDbfs - WASH_TARGET_RMS_DBFS) > WASH_RMS_TOLERANCE_DB) issues.push(`RMS ${m.rmsDbfs.toFixed(2)} dBFS`);
  if (m.peakDbfs > WASH_PEAK_MAX_DBFS) issues.push(`peak ${m.peakDbfs.toFixed(2)} dBFS`);
  if (m.joinStep > m.stepP999) issues.push(`join step ${m.joinStep} over the loop's own 99.9% step ${m.stepP999}`);
  if (m.joinBend > m.bendP999) issues.push(`join bend ${m.joinBend} over the loop's own 99.9% bend ${m.bendP999}`);
  for (const [end, level] of [['head', m.headRmsDbfs], ['tail', m.tailRmsDbfs]]) if (level < m.rmsDbfs - 10) issues.push(`${end} falls to ${level.toFixed(1)} dBFS`);
  return issues;
}

/** An uncompressed 16-bit mono PCM WAV file of `pcm` at SAMPLE_RATE. */
function wavBytes(pcm) {
  const bytes = pcm.length * 2;
  const wav = Buffer.alloc(44 + bytes);
  wav.write('RIFF', 0, 'ascii');
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write('WAVEfmt ', 8, 'ascii');
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(SAMPLE_RATE, 24);
  wav.writeUInt32LE(SAMPLE_RATE * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36, 'ascii');
  wav.writeUInt32LE(bytes, 40);
  for (let i = 0; i < pcm.length; i++) wav.writeInt16LE(pcm[i], 44 + i * 2);
  return wav;
}

/** A cue as a WAV file. */
export function wavOf(clipName) {
  return wavBytes(pcmOf(renderClip(clipName), `reef3d-${clipName}`));
}

/** The lagoon wash as a WAV file, measured first: it throws rather than write a loop that misses its target. */
export function washWav() {
  const pcm = pcmOf(renderWash(), 'lagoon-wash');
  const issues = washIssues(measureLoop(pcm));
  if (issues.length) throw new Error(`lagoon-wash misses its mastering target: ${issues.join('; ')}`);
  return wavBytes(pcm);
}

/** The receipt's synthesis entry for a clip (its exact seeds, left out when it uses none). */
export function sourceEntryOf(spec) {
  return {
    generator: GENERATOR_PATH,
    key: spec.key,
    ...(spec.seeds.length > 0 ? { seeds: spec.seeds.map(s => `0x${s.toString(16)}`) } : {}),
    parameters: spec.parameters,
  };
}

/** Writes every WAV file and sets only the `arcade/reef-sfx/` entries of the receipt. */
export function generateReefSounds({
  outDir = fileURLToPath(new URL('../../assets/arcade/reef-sfx/', import.meta.url)),
  receiptPath = fileURLToPath(new URL('../public-audio-receipt.json', import.meta.url)),
} = {}) {
  mkdirSync(outDir, { recursive: true });
  const hashes = {};
  const sources = {};
  const files = [...REEF_CLIP_SPECS.map(spec => [spec, () => wavOf(spec.clip)]), [WASH_SPEC, washWav]];
  for (const [spec, make] of files) {
    const wav = make();
    writeFileSync(join(outDir, `${spec.clip}.wav`), wav);
    const rel = `arcade/reef-sfx/${spec.clip}.wav`;
    hashes[rel] = createHash('sha256').update(wav).digest('hex');
    sources[rel] = sourceEntryOf(spec);
  }
  const receipt = JSON.parse(readFileSync(receiptPath, 'utf8'));
  const sha256 = { ...receipt.sha256 };
  for (const key of Object.keys(sha256)) if (key.startsWith('arcade/reef-sfx/') && !(key in hashes)) delete sha256[key];
  Object.assign(sha256, hashes);
  receipt.sha256 = Object.fromEntries(Object.keys(sha256).sort().map(key => [key, sha256[key]]));
  const prevSources = { ...(receipt.sources ?? {}) };
  for (const key of Object.keys(prevSources)) if (key.startsWith('arcade/reef-sfx/') && !(key in sources)) delete prevSources[key];
  Object.assign(prevSources, sources);
  receipt.sources = Object.fromEntries(Object.keys(prevSources).sort().map(key => [key, prevSources[key]]));
  writeFileSync(receiptPath, `${JSON.stringify(receipt, null, 2)}\n`);
  return { hashes, sources };
}

const option = name => {
  const at = process.argv.indexOf(name);
  return at > 0 && process.argv[at + 1] ? resolve(process.argv[at + 1]) : null;
};

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const outDir = option('--out') ?? undefined;
  const receiptPath = option('--receipt') ?? undefined;
  generateReefSounds({ outDir, receiptPath });
  const wash = washWav(), m = measureLoop(new Int16Array(wash.buffer.slice(wash.byteOffset + 44, wash.byteOffset + wash.length)));
  console.log(`Wrote ${REEF_CLIP_SPECS.length} Reef Builder 3D cues and the lagoon wash (RMS ${m.rmsDbfs.toFixed(2)} dBFS, peak ${m.peakDbfs.toFixed(2)} dBFS, join step ${m.joinStep} / bend ${m.joinBend}, own 99.9% step ${m.stepP999} / bend ${m.bendP999}) and their receipt entries.`);
}
