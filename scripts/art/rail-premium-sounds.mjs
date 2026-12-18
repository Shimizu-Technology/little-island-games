// Original Rail Parade ko'ko' bird, leaf-step, and cozy nest cues, and the 3D garden's own moments.
// Synthesized here with no samples. Run with node from anywhere to regenerate the bundled WAVs, then
// refresh their hashes in scripts/public-audio-receipt.json. The first three cues are the old 2D
// version's and stay byte for byte as they were.
import { Buffer } from 'node:buffer';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const rate = 22_050;
const output = fileURLToPath(new URL('../../assets/arcade/rail-sfx/', import.meta.url));
const sine = cycles => Math.sin(2 * Math.PI * cycles);
const envelope = (t, attack, decay) => Math.min(1, t / attack) * Math.exp(-t * decay);

function marimba(t, hz, decay = 12) {
  if (t < 0) return 0;
  return 0.78 * sine(hz * t) * envelope(t, 0.004, decay)
    + 0.15 * sine(hz * 2 * t) * envelope(t, 0.003, decay * 2.6)
    + 0.07 * sine(hz * 3.98 * t) * envelope(t, 0.002, decay * 5);
}

function peep(t, startHz, riseHz, decay = 26) {
  if (t < 0) return 0;
  // Smooth frequency glide for a warm, rounded chick chirp without harsh transients.
  const phase = startHz * t + riseHz * t * t * 0.5;
  return (0.76 * sine(phase) + 0.18 * sine(phase * 2) + 0.06 * sine(phase * 3))
    * envelope(t, 0.005, decay);
}

/** Seeded noise through a low-pass and a high-pass, each 0 to 1 (1 lets everything through). */
function noise(seed) {
  let state = seed, low = 0, floor = 0;
  return (top, bottom) => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    const white = (state >>> 0) / 0x80000000 - 1;
    low += top * (white - low);
    floor += bottom * (low - floor);
    return low - floor;
  };
}
/** A phase that follows a changing pitch: call once per sample. */
function voice() {
  let phase = 0;
  return hz => {
    phase += hz / rate;
    return sine(phase);
  };
}

/** The turn swoosh: a soft breath of air whose pitch says which way the parade turned. */
function swoosh(lift) {
  return () => {
    const air = noise(0x2b7f31 + Math.round(lift * 1000)), tone = voice();
    return t => {
      const shape = Math.min(1, t / 0.003) * Math.cos((Math.PI / 2) * Math.min(1, t / 0.1)) ** 2;
      return 0.33 * air(0.7 - 2.5 * t, 0.2) * shape + 0.07 * tone(lift * (520 + 900 * t)) * shape;
    };
  };
}

const cues = [
  // Crisp soft wood-tap + leaf turn cue (~4.2 KB).
  ['step', 0.095, t => 0.34 * marimba(t, 587.33, 34)
    + 0.16 * sine(320 * t + 720 * t * t) * envelope(t, 0.003, 44)],
  // Cheerful baby ko'ko' double-chirp + sunny marimba sparkle (~9.3 KB).
  ['chirp', 0.21, t => 0.36 * peep(t, 920, 2600, 28)
    + 0.34 * peep(t - 0.072, 1140, 2400, 24)
    + 0.16 * marimba(t - 0.02, 783.99, 14)],
  // Cozy glowing nest arrival chord + celebratory chick trill (~21.2 KB).
  ['nest', 0.48, t => 0.28 * marimba(t, 523.25, 9)
    + 0.26 * marimba(t - 0.055, 659.25, 9.5)
    + 0.28 * marimba(t - 0.11, 783.99, 10)
    + 0.22 * marimba(t - 0.165, 1046.50, 9.5)
    + 0.16 * peep(t - 0.215, 1080, 1900, 22)
    + 0.14 * peep(t - 0.295, 1280, 1700, 18)],

  // The 3D garden. Every cue starts sounding on its first sample: nothing waits.
  // A round, juicy pluck as a mango is caught.
  ['mango', 0.16, () => {
    const body = voice();
    return t => 0.42 * body(330 + 260 * Math.exp(-t * 40)) * envelope(t, 0.002, 30) + 0.2 * marimba(t, 659.25, 22);
  }],
  // A single chick peep that rises: the new chick joining the line.
  ['chick', 0.17, () => t => 0.5 * peep(t, 1300, 5200, 20)],
  // The cosy nest: a warm low chord that blooms, with a gentle shimmer on top.
  ['cozy', 0.62, () => t => 0.2 * marimba(t, 392.0, 5) + 0.2 * marimba(t, 493.88, 5.5) + 0.2 * marimba(t, 587.33, 6)
    + 0.12 * sine(783.99 * t) * envelope(t, 0.06, 4.5) * (1 + 0.25 * sine(6 * t)) / 1.25],
  // Turn swooshes, a little higher going up and a little lower going down.
  ['swoosh-up', 0.1, swoosh(1.18)],
  ['swoosh-right', 0.1, swoosh(1.06)],
  ['swoosh-left', 0.1, swoosh(0.95)],
  ['swoosh-down', 0.1, swoosh(0.85)],
  // A comedic bonk: a rubbery knock that drops in pitch, with a little wobble after it.
  ['bonk', 0.34, () => {
    const knock = voice(), wob = voice(), leaf = noise(0x6a11c3);
    return t => 0.46 * knock(260 * Math.exp(-t * 7) + 70) * envelope(t, 0.002, 16)
      + 0.14 * wob(420 + 60 * sine(14 * t)) * envelope(t - 0.06, 0.02, 9) * (t > 0.06 ? 1 : 0)
      + 0.16 * leaf(0.35, 0.3) * envelope(t, 0.001, 40);
  }],
  // A gentle wrong-tile boop: two soft falling notes, never a buzz.
  ['boop', 0.26, () => {
    const a = voice(), b = voice();
    return t => 0.34 * a(440 - 60 * t) * envelope(t, 0.006, 18) + 0.3 * b(349.23 - 40 * t) * envelope(t - 0.09, 0.006, 16) * (t > 0.09 ? 1 : 0);
  }],
  // A soft rustle of leaves against the fence: the parade stops with nothing lost.
  ['rustle', 0.22, () => {
    const leaves = noise(0x3cd901), twig = voice();
    return t => 0.42 * leaves(0.5, 0.25) * envelope(t, 0.002, 14) * (0.7 + 0.3 * sine(31 * t)) + 0.08 * twig(210) * envelope(t, 0.003, 50);
  }],
  // Rilla's cheer: a happy ko'ko' trill that flutters up.
  ['cheer', 0.42, () => t => 0.3 * peep(t, 1050, 2600, 16) + 0.28 * peep(t - 0.09, 1250, 2800, 16)
    + 0.26 * peep(t - 0.18, 1480, 3200, 14) + 0.12 * marimba(t - 0.18, 1046.5, 10)],
];
// The old cues are plain sample functions; the new ones build one with its own running state.
const SHARED = new Set(['step', 'chirp', 'nest']);

mkdirSync(output, { recursive: true });
for (const [name, duration, cue] of cues) {
  const sample = SHARED.has(name) ? cue : cue();
  const count = Math.round(duration * rate);
  const bytes = count * 2;
  const wav = Buffer.alloc(44 + bytes);
  wav.write('RIFF');
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); // PCM
  wav.writeUInt16LE(1, 22); // mono
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(bytes, 40);
  for (let i = 0; i < count; i++) {
    const fade = Math.min(1, (count - 1 - i) / (rate * 0.02)) ** 2;
    const value = sample(i / rate) * fade;
    if (!Number.isFinite(value) || Math.abs(value) >= 1) throw new Error(`${name} clips at sample ${i}`);
    wav.writeInt16LE(Math.round(value * 32767), 44 + i * 2);
  }
  writeFileSync(join(output, `${name}.wav`), wav);
}
