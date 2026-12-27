// Original Shell Song 3D sounds: six island shell voices on our own rising six-step scale (a soft bell,
// a bamboo flute, a shell-on-shell clink, a low hum, a water-drop pluck and a round marimba note — each
// 1.6 s with a natural sustain so a 1.5 s hold never runs out), plus the soft 250 ms "hmm" slip cue,
// a gentle shore wave, a win sweep finishing inside the 1.2 s ending, and Mina's hum.
//
// Every clip is synthesized offline here from pure sine/triangle oscillators and seeded noise. Nothing is
// sampled or recorded from anywhere, including the app's other games, and no tune or tone is borrowed.
// Every clip is uncompressed 16-bit mono PCM at 22,050 Hz and starts sounding at sample 0 with no leading silence.
//
// Run `node scripts/art/song-premium-sounds.mjs` from anywhere. It writes the WAV files into
// assets/arcade/song-sfx/ and writes their sha256 hashes and synthesis source entries into
// scripts/public-audio-receipt.json. Only the `arcade/song-sfx/` entries of the receipt are set, and any
// stale `arcade/song-sfx/` entries are pruned; every other entry is read and written back unchanged.
// Running it twice produces byte-identical WAV files and receipt.
//
// A test may point it elsewhere with `--out <folder>` and `--receipt <file>`.
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SAMPLE_RATE = 22_050;
export const GENERATOR_PATH = 'scripts/art/song-premium-sounds.mjs';

/** Our own six-step island scale (Eb4, F4, G4, Bb4, C5, Eb5), rising left to right. */
export const SONG_VOICE_PITCHES = [311.13, 349.23, 392.0, 466.16, 523.25, 622.25];

const TAU = 2 * Math.PI;
const sine = cycles => Math.sin(TAU * cycles);
const cosine = cycles => Math.cos(TAU * cycles);
/** Envelope starting immediately at t = 0 (floor at sample 0, fast rise over `attack`, then exponential decay). */
const attackDecay = (t, attack, decay, floor = 0.06) => {
  if (t < 0) return 0;
  const rise = floor + (1 - floor) * Math.min(1, t / attack);
  return rise * Math.exp(-t * decay);
};
/** Natural sustain envelope for 1.6 s held shell voices: crisp start at sample 0, gentle fall, steady body past 1.5 s, smooth release to 1.6 s. */
const sustainEnv = (t, duration, attack, decay, floorLevel, releaseStart = 1.5) => {
  if (t < 0 || t > duration) return 0;
  const rise = 0.06 + 0.94 * Math.min(1, t / attack);
  const body = floorLevel + (1 - floorLevel) * Math.exp(-t * decay);
  const tail = t <= releaseStart ? 1 : Math.max(0, (duration - t) / (duration - releaseStart)) ** 1.6;
  return rise * body * tail;
};

/** Continuous-phase oscillator: call once per sample with instantaneous frequency in Hz. */
function phaseVoice(initialPhase = 0.25) {
  let phase = initialPhase;
  return hz => {
    const out = sine(phase);
    phase += hz / SAMPLE_RATE;
    return out;
  };
}

/** Deterministic xorshift32 noise with one-pole low-pass and high-pass shaping. */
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

/** Smooth bell voice for reuse inside the win sweep arpeggio. */
function sweepNote(t, hz, decay) {
  if (t < 0) return 0;
  return (
    0.72 * cosine(hz * t) * attackDecay(t, 0.0025, decay, 0.08) +
    0.18 * cosine(hz * 2.0 * t) * attackDecay(t, 0.002, decay * 1.9, 0.06) +
    0.10 * cosine(hz * 3.98 * t) * attackDecay(t, 0.0015, decay * 3.2, 0.05)
  );
}

/**
 * Full synthesis specification for every Shell Song 3D clip.
 * Each entry names its clip filename stem, arcade key, duration, target peak, seed and parameters.
 */
export const SONG_CLIP_SPECS = [
  {
    clip: 'voice-0',
    key: 'song3d-voice-0',
    kind: 'voice',
    slot: 0,
    timbre: 'soft bell',
    seconds: 1.6,
    targetPeak: 0.58,
    seed: 0x50a100,
    parameters: {
      sampleRate: SAMPLE_RATE,
      seconds: 1.6,
      targetPeak: 0.58,
      timbre: 'soft-bell',
      fundamentalHz: SONG_VOICE_PITCHES[0],
      partials: [1, 2.0, 2.756, 5.404],
      sustainFloor: 0.34,
      releaseStartSeconds: 1.5,
    },
    make() {
      const hz = SONG_VOICE_PITCHES[0];
      return t => {
        const body = sustainEnv(t, 1.6, 0.0025, 1.4, 0.34, 1.5);
        const shimmer = attackDecay(t, 0.002, 4.2, 0.08);
        const sparkle = attackDecay(t, 0.0012, 11.5, 0.08);
        return (
          0.74 * cosine(hz * t) * body +
          0.16 * cosine(hz * 2.0 * t) * shimmer +
          0.12 * cosine(hz * 2.756 * t) * shimmer +
          0.05 * cosine(hz * 5.404 * t) * sparkle
        );
      };
    },
  },
  {
    clip: 'voice-1',
    key: 'song3d-voice-1',
    kind: 'voice',
    slot: 1,
    timbre: 'bamboo flute',
    seconds: 1.6,
    targetPeak: 0.58,
    seed: 0x50a101,
    parameters: {
      sampleRate: SAMPLE_RATE,
      seconds: 1.6,
      targetPeak: 0.58,
      timbre: 'bamboo-flute',
      fundamentalHz: SONG_VOICE_PITCHES[1],
      harmonics: [1, 2, 3],
      vibratoHz: 5.2,
      sustainFloor: 0.52,
      releaseStartSeconds: 1.5,
    },
    make() {
      const hz = SONG_VOICE_PITCHES[1];
      const breath = seededNoise(0x50a101);
      const osc = phaseVoice(0.25);
      const osc2 = phaseVoice(0.25);
      const osc3 = phaseVoice(0.25);
      return t => {
        const vib = 1 + 0.0045 * sine(5.2 * t) * Math.min(1, t / 0.14);
        const env = sustainEnv(t, 1.6, 0.005, 0.65, 0.52, 1.5);
        const puff = attackDecay(t, 0.002, 24, 0.1);
        const air = breath(0.45, 0.14);
        return (
          (0.78 * osc(hz * vib) + 0.16 * osc2(hz * 2 * vib) + 0.06 * osc3(hz * 3 * vib)) * env +
          0.16 * air * puff +
          0.03 * air * env
        );
      };
    },
  },
  {
    clip: 'voice-2',
    key: 'song3d-voice-2',
    kind: 'voice',
    slot: 2,
    timbre: 'shell-on-shell clink',
    seconds: 1.6,
    targetPeak: 0.58,
    seed: 0x50a102,
    parameters: {
      sampleRate: SAMPLE_RATE,
      seconds: 1.6,
      targetPeak: 0.58,
      timbre: 'shell-on-shell-clink',
      fundamentalHz: SONG_VOICE_PITCHES[2],
      clinkPartials: [2.38, 3.91, 6.12],
      sustainFloor: 0.30,
      releaseStartSeconds: 1.5,
    },
    make() {
      const hz = SONG_VOICE_PITCHES[2];
      const tap = seededNoise(0x50a102);
      return t => {
        const ring = sustainEnv(t, 1.6, 0.0018, 1.6, 0.30, 1.5);
        const clink = attackDecay(t, 0.0008, 22, 0.12);
        const click = attackDecay(t, 0.0005, 65, 0.12);
        return (
          0.74 * cosine(hz * t) * ring +
          0.14 * cosine(hz * 2.38 * t) * clink +
          0.09 * cosine(hz * 3.91 * t) * clink +
          0.06 * cosine(hz * 6.12 * t) * click +
          0.14 * tap(0.82, 0.42) * click
        );
      };
    },
  },
  {
    clip: 'voice-3',
    key: 'song3d-voice-3',
    kind: 'voice',
    slot: 3,
    timbre: 'low hum',
    seconds: 1.6,
    targetPeak: 0.58,
    seed: 0x50a103,
    parameters: {
      sampleRate: SAMPLE_RATE,
      seconds: 1.6,
      targetPeak: 0.58,
      timbre: 'low-hum',
      fundamentalHz: SONG_VOICE_PITCHES[3],
      subHarmonicRatio: 0.5,
      subHarmonicWeight: 0.22,
      vibratoHz: 4.2,
      sustainFloor: 0.56,
      releaseStartSeconds: 1.5,
    },
    make() {
      const hz = SONG_VOICE_PITCHES[3];
      const main = phaseVoice(0.25);
      const sub = phaseVoice(0.25);
      const second = phaseVoice(0.25);
      return t => {
        const vib = 1 + 0.0038 * sine(4.2 * t) * Math.min(1, t / 0.18);
        const env = sustainEnv(t, 1.6, 0.006, 0.55, 0.56, 1.5);
        return (0.76 * main(hz * vib) + 0.22 * sub(hz * 0.5 * vib) + 0.08 * second(hz * 2 * vib)) * env;
      };
    },
  },
  {
    clip: 'voice-4',
    key: 'song3d-voice-4',
    kind: 'voice',
    slot: 4,
    timbre: 'water-drop pluck',
    seconds: 1.6,
    targetPeak: 0.58,
    seed: 0x50a104,
    parameters: {
      sampleRate: SAMPLE_RATE,
      seconds: 1.6,
      targetPeak: 0.58,
      timbre: 'water-drop-pluck',
      fundamentalHz: SONG_VOICE_PITCHES[4],
      scoopStartRatio: 0.78,
      scoopSeconds: 0.028,
      sustainFloor: 0.34,
      releaseStartSeconds: 1.5,
    },
    make() {
      const hz = SONG_VOICE_PITCHES[4];
      const drop = phaseVoice(0.25);
      const over = phaseVoice(0.25);
      return t => {
        const k = Math.min(1, t / 0.028);
        const pitch = hz * (0.78 + 0.22 * (1 - (1 - k) ** 2));
        const body = sustainEnv(t, 1.6, 0.002, 1.45, 0.34, 1.5);
        const sheen = attackDecay(t, 0.0018, 6.5, 0.1);
        return 0.78 * drop(pitch) * body + 0.18 * over(pitch * 2) * sheen + 0.06 * cosine(hz * 3 * t) * attackDecay(t, 0.0015, 14, 0.08);
      };
    },
  },
  {
    clip: 'voice-5',
    key: 'song3d-voice-5',
    kind: 'voice',
    slot: 5,
    timbre: 'round marimba note',
    seconds: 1.6,
    targetPeak: 0.58,
    seed: 0x50a105,
    parameters: {
      sampleRate: SAMPLE_RATE,
      seconds: 1.6,
      targetPeak: 0.58,
      timbre: 'round-marimba',
      fundamentalHz: SONG_VOICE_PITCHES[5],
      barPartials: [1, 3.98, 9.2],
      sustainFloor: 0.32,
      releaseStartSeconds: 1.5,
    },
    make() {
      const hz = SONG_VOICE_PITCHES[5];
      const mallet = seededNoise(0x50a105);
      return t => {
        const body = sustainEnv(t, 1.6, 0.002, 1.5, 0.32, 1.5);
        const bar4 = attackDecay(t, 0.0015, 11.5, 0.1);
        const bar9 = attackDecay(t, 0.0008, 38, 0.1);
        return (
          0.78 * cosine(hz * t) * body +
          0.16 * cosine(hz * 3.98 * t) * bar4 +
          0.06 * cosine(hz * 9.2 * t) * bar9 +
          0.08 * mallet(0.45, 0.1) * attackDecay(t, 0.0006, 85, 0.1)
        );
      };
    },
  },
  {
    clip: 'hmm',
    key: 'song3d-hmm',
    kind: 'cue',
    timbre: 'soft low hmm',
    seconds: 0.25,
    targetPeak: 0.38,
    seed: 0x50a201,
    parameters: {
      sampleRate: SAMPLE_RATE,
      seconds: 0.25,
      targetPeak: 0.38,
      timbre: 'soft-low-hmm',
      startHz: 240,
      endHz: 190,
      harmonicWeights: [1, 0.14],
    },
    make() {
      // Soft, low descending vocal hum (pure sine + gentle 2nd harmonic, no harsh upper partials, never a buzz).
      const fundamental = phaseVoice(0.25);
      const second = phaseVoice(0.25);
      return t => {
        const p = Math.min(1, t / 0.25);
        const hz = 240 - 50 * (p ** 1.3);
        const rise = 0.14 + 0.86 * Math.min(1, t / 0.006);
        const arch = Math.sin(Math.PI * Math.min(1, (t + 0.025) / 0.285));
        const fadeOut = t <= 0.225 ? 1 : Math.max(0, (0.25 - t) / 0.025);
        return (0.88 * fundamental(hz) + 0.12 * second(hz * 2)) * rise * arch * fadeOut;
      };
    },
  },
  {
    clip: 'wave',
    key: 'song3d-wave',
    kind: 'cue',
    timbre: 'gentle shore wave',
    seconds: 0.65,
    targetPeak: 0.42,
    seed: 0x50a202,
    parameters: {
      sampleRate: SAMPLE_RATE,
      seconds: 0.65,
      targetPeak: 0.42,
      timbre: 'gentle-shore-wave',
      foamFilterRange: [0.11, 0.28],
      undertoneHz: 155,
    },
    make() {
      const foam = seededNoise(0x50a202);
      const surf = seededNoise(0x50a202 ^ 0x3c5a1);
      const tide = phaseVoice(0.25);
      return t => {
        const p = Math.min(1, t / 0.65);
        const rise = 0.16 + 0.84 * Math.min(1, t / 0.008);
        const swell = Math.sin(Math.PI * Math.min(1, (t + 0.08) / 0.75)) ** 1.15;
        const brightness = 0.11 + 0.17 * Math.sin(Math.PI * p);
        const wash = 0.62 * foam(brightness, 0.02) + 0.28 * surf(0.32, 0.10) * Math.exp(-t * 2.2);
        const undertone = 0.18 * tide(155 - 22 * p) * Math.exp(-t * 2.8);
        return (wash + undertone) * rise * swell;
      };
    },
  },
  {
    clip: 'sweep',
    key: 'song3d-sweep',
    kind: 'cue',
    timbre: 'rising shell win sweep',
    seconds: 1.05,
    targetPeak: 0.62,
    seed: 0x50a203,
    parameters: {
      sampleRate: SAMPLE_RATE,
      seconds: 1.05,
      targetPeak: 0.62,
      timbre: 'rising-shell-sweep',
      scaleHz: SONG_VOICE_PITCHES,
      stepSeconds: 0.088,
      endsInsideMs: 1200,
    },
    make() {
      const sparkle = seededNoise(0x50a203);
      return t => {
        let sum = 0;
        for (let i = 0; i < SONG_VOICE_PITCHES.length; i++) {
          const onset = i * 0.088;
          const decay = i === SONG_VOICE_PITCHES.length - 1 ? 3.8 : 7.2;
          sum += sweepNote(t - onset, SONG_VOICE_PITCHES[i], decay) * (0.42 + i * 0.03);
        }
        const shimmer = 0.06 * sparkle(0.55, 0.22) * Math.sin(Math.PI * Math.min(1, t / 0.85)) * (t < 0.85 ? 1 : 0);
        const tail = t <= 0.96 ? 1 : Math.max(0, (1.05 - t) / 0.09) ** 1.6;
        return (sum + shimmer) * tail;
      };
    },
  },
  {
    clip: 'hum',
    key: 'song3d-hum',
    kind: 'cue',
    timbre: 'Mina warm hum',
    seconds: 0.55,
    targetPeak: 0.45,
    seed: 0x50a204,
    parameters: {
      sampleRate: SAMPLE_RATE,
      seconds: 0.55,
      targetPeak: 0.45,
      timbre: 'friendly-two-note-hum',
      notesHz: [SONG_VOICE_PITCHES[0], SONG_VOICE_PITCHES[1], SONG_VOICE_PITCHES[2]],
      vibratoHz: 4.8,
    },
    make() {
      const voice1 = phaseVoice(0.25);
      const voice2 = phaseVoice(0.25);
      const voice3 = phaseVoice(0.25);
      return t => {
        // Gentle rising-then-settling two-syllable island hum.
        const hz =
          t < 0.22
            ? SONG_VOICE_PITCHES[0] + (SONG_VOICE_PITCHES[1] - SONG_VOICE_PITCHES[0]) * Math.min(1, t / 0.16)
            : SONG_VOICE_PITCHES[1] + (SONG_VOICE_PITCHES[2] - SONG_VOICE_PITCHES[1]) * Math.min(1, (t - 0.22) / 0.18);
        const vib = 1 + 0.004 * sine(4.8 * t);
        const rise = 0.14 + 0.86 * Math.min(1, t / 0.006);
        const syll1 = t < 0.24 ? Math.sin(Math.PI * Math.min(1, (t + 0.025) / 0.27)) : 0;
        const syll2 = t >= 0.20 ? Math.sin(Math.PI * Math.min(1, (t - 0.20) / 0.35)) : 0;
        const env = rise * Math.max(syll1, syll2);
        return (0.78 * voice1(hz * vib) + 0.17 * voice2(hz * 2 * vib) + 0.05 * voice3(hz * 3 * vib)) * env;
      };
    },
  },
];

export const SONG_CLIPS = SONG_CLIP_SPECS.map(spec => spec.clip);

/** Render normalized floating-point samples in [-targetPeak, targetPeak], starting at sample 0 and ending at 0. */
export function renderClip(clipName) {
  const spec = SONG_CLIP_SPECS.find(item => item.clip === clipName);
  if (!spec) throw new RangeError(`Unknown Shell Song clip: ${clipName}`);
  const count = Math.round(spec.seconds * SAMPLE_RATE);
  const out = new Float32Array(count);
  const sample = spec.make();
  for (let i = 0; i < count; i++) {
    const v = sample(i / SAMPLE_RATE);
    if (!Number.isFinite(v)) throw new Error(`song3d-${clipName} produced non-finite sample at ${i}`);
    out[i] = v;
  }
  // Smooth 12 ms tail fade so every clip ends strictly at 0 with no click.
  const fadeSamples = Math.min(count, Math.round(0.012 * SAMPLE_RATE));
  for (let i = 0; i < fadeSamples; i++) {
    out[count - 1 - i] *= (i / fadeSamples) ** 1.5;
  }
  out[count - 1] = 0;
  let peak = 0;
  for (let i = 0; i < count; i++) peak = Math.max(peak, Math.abs(out[i]));
  if (peak <= 0) throw new Error(`song3d-${clipName} rendered silence`);
  const gain = spec.targetPeak / peak;
  for (let i = 0; i < count; i++) out[i] *= gain;
  return out;
}

/** Encode a clip as an uncompressed 16-bit mono PCM WAV buffer at SAMPLE_RATE. */
export function wavOf(clipName) {
  const samples = renderClip(clipName);
  const bytes = samples.length * 2;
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
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i];
    if (!Number.isFinite(v) || Math.abs(v) >= 1) throw new Error(`song3d-${clipName} clips at sample ${i}`);
    wav.writeInt16LE(Math.round(v * 32767), 44 + i * 2);
  }
  return wav;
}

/** Build the receipt source provenance entry for a clip. */
export function sourceEntryOf(spec) {
  return {
    generator: GENERATOR_PATH,
    key: spec.key,
    seed: `0x${spec.seed.toString(16)}`,
    parameters: spec.parameters,
  };
}

/** Write all WAV files and update only the `arcade/song-sfx/` entries in the receipt. */
export function generateSongSounds({
  outDir = fileURLToPath(new URL('../../assets/arcade/song-sfx/', import.meta.url)),
  receiptPath = fileURLToPath(new URL('../public-audio-receipt.json', import.meta.url)),
} = {}) {
  mkdirSync(outDir, { recursive: true });
  const hashes = {};
  const sources = {};
  for (const spec of SONG_CLIP_SPECS) {
    const wav = wavOf(spec.clip);
    writeFileSync(join(outDir, `${spec.clip}.wav`), wav);
    const rel = `arcade/song-sfx/${spec.clip}.wav`;
    hashes[rel] = createHash('sha256').update(wav).digest('hex');
    sources[rel] = sourceEntryOf(spec);
  }
  const receipt = JSON.parse(readFileSync(receiptPath, 'utf8'));
  const sha256 = { ...receipt.sha256 };
  for (const key of Object.keys(sha256)) {
    if (key.startsWith('arcade/song-sfx/') && !(key in hashes)) delete sha256[key];
  }
  Object.assign(sha256, hashes);
  receipt.sha256 = Object.fromEntries(Object.keys(sha256).sort().map(key => [key, sha256[key]]));

  const prevSources = { ...(receipt.sources ?? {}) };
  for (const key of Object.keys(prevSources)) {
    if (key.startsWith('arcade/song-sfx/') && !(key in sources)) delete prevSources[key];
  }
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
  generateSongSounds({ outDir, receiptPath });
  console.log(`Wrote ${SONG_CLIP_SPECS.length} Shell Song 3D sounds and their receipt entries.`);
}
