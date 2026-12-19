// Original procedural cues for the 3D Beach Ball, synthesized here from sine partials and seeded noise.
// Nothing is sampled or read from another game or any file. Run from the repository root.
//
// It writes src/arcade/games/beach-ball/play/effects.generated.ts: each clip is a mono 16-bit PCM WAV
// at 22,050 Hz in a data URI, the shipping format (as Lagoon Run's effects.generated.ts). Clip i is cue i
// of play/sounds.ts: the nine cues first, then the five rising score chimes Counting Coast plays.
import { Buffer } from 'node:buffer';
import { writeFileSync } from 'node:fs';

const rate = 22_050;
const tau = 2 * Math.PI;
const out = 'src/arcade/games/beach-ball/play/effects.generated.ts';

const env = (t, attack, decay) => (t < 0 ? 0 : Math.min(1, t / attack) * Math.exp(-t * decay));
/** This makes a soft mallet note with two brighter overtones that fade first. */
function mallet(t, hz, decay = 9) {
  if (t < 0) return 0;
  return 0.7 * Math.sin(tau * hz * t) * env(t, 0.004, decay)
    + 0.2 * Math.sin(tau * hz * 2 * t) * env(t, 0.002, decay * 2.4)
    + 0.08 * Math.sin(tau * hz * 3.01 * t) * env(t, 0.001, decay * 5);
}

/** This makes seeded white noise with one-pole low and high filters, so every run makes the same samples. */
function noise(seed) {
  let s = seed >>> 0 || 1, low = 0, lower = 0;
  return cut => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    const white = s / 0x80000000 - 1;
    low += cut * (white - low);
    lower += 0.04 * (low - lower);
    return low - lower;
  };
}

/** This makes a sine whose pitch follows `hz(t)`, integrated sample by sample so it glides without clicks. */
function glide(hz) {
  let phase = 0, last = 0;
  return t => {
    phase += tau * hz(t) * (t - last);
    last = t;
    return Math.sin(phase);
  };
}

const cushionTone = glide(t => 210 - 60 * Math.min(1, t / 0.12));
const cushionAir = noise(0x51a7);
const flickTone = glide(t => 560 - 140 * Math.min(1, t / 0.1));
const flickAir = noise(0x7f11c);
const knockAir = noise(0xd1f7);
const boingTone = glide(t => 175 + 210 * Math.exp(-t * 11) + 26 * Math.sin(tau * 17 * t) * Math.exp(-t * 6));
const popTone = glide(t => 520 + 700 * Math.min(1, t / 0.05));
const puffAir = noise(0xbeef5);
const puffTone = glide(t => 310 - 120 * Math.min(1, t / 0.4));

/** This makes the surf splash: a rush of filtered noise that darkens as it settles, then a chime on `notes`. */
function scoreCue(seed, notes) {
  const surf = noise(seed);
  return t => {
    const cut = 0.55 * Math.exp(-t * 4) + 0.06;
    const splash = 0.55 * surf(cut) * env(t, 0.012, 5.5);
    return splash + 0.34 * mallet(t - 0.07, notes[0], 6.5) + 0.22 * mallet(t - 0.07, notes[1], 7.5);
  };
}

/** Counting Coast's score chime climbs one pentatonic step with each point: C, D, E, G and A. */
const rising = [523.25, 587.33, 659.25, 783.99, 880].map((hz, k) => ({ name: `rising-${k + 1}`, seconds: 0.55, sample: scoreCue(0x5ea0 + k, [hz, hz * 1.5]) }));

const cues = [
  // Cue 1 is a soft paddle cushion: a low round thump with a breath of air.
  { name: 'cushion', seconds: 0.14, sample: t => 0.62 * cushionTone(t) * env(t, 0.006, 26) + 0.16 * cushionAir(0.18) * env(t, 0.002, 40) },
  // Cue 2 is an active flick thwack, which is brighter and snappier than the cushion.
  { name: 'flick', seconds: 0.12, sample: t => 0.42 * flickTone(t) * env(t, 0.002, 30) + 0.32 * flickAir(0.7) * env(t, 0.001, 55) + 0.14 * Math.sin(tau * 1480 * t) * env(t, 0.001, 70) },
  // Cue 3 is a driftwood wall knock: two hollow wooden partials and a tiny click.
  { name: 'knock', seconds: 0.15, sample: t => 0.5 * Math.sin(tau * 330 * t) * env(t, 0.002, 30) + 0.24 * Math.sin(tau * 887 * t) * env(t, 0.001, 48) + 0.12 * knockAir(0.5) * env(t, 0.001, 90) },
  // Cue 4 is a tide-pool float boing: a rubbery pitch drop with a wobble.
  { name: 'boing', seconds: 0.32, sample: t => 0.6 * boingTone(t) * env(t, 0.008, 9) },
  // Cue 5 is the surf splash and score chime.
  { name: 'score', seconds: 0.62, sample: scoreCue(0x5eaf, [880, 1318.51]) },
  // Cue 6 is the drop-in pop: a quick rising blip as the ball turns solid.
  { name: 'pop', seconds: 0.1, sample: t => 0.5 * popTone(t) * env(t, 0.003, 38) },
  // Cue 7 is the match point chime: two bright mallet notes a fifth apart.
  { name: 'match-point', seconds: 0.5, sample: t => 0.42 * mallet(t, 1046.5, 7) + 0.36 * mallet(t - 0.12, 1567.98, 7) },
  // Cue 8 is Bibi's tired puff: a soft breathy sigh that sinks.
  { name: 'puff', seconds: 0.4, sample: t => { const swell = Math.sin(Math.PI * Math.min(1, t / 0.4)) ** 1.4; return 0.42 * puffAir(0.22) * swell + 0.18 * puffTone(t) * swell; } },
  // Cue 9 is the victory fanfare: a bright rising arpeggio landing on a warm chord.
  {
    name: 'fanfare', seconds: 1.2, sample: t => {
      const run = [523.25, 659.25, 783.99, 1046.5];
      let v = 0;
      run.forEach((hz, k) => { v += 0.24 * mallet(t - k * 0.13, hz, 7); });
      for (const hz of [523.25, 659.25, 783.99, 1046.5]) v += 0.13 * mallet(t - 0.55, hz, 2.8);
      return v;
    },
  },
  ...rising,
];

function wav(cue) {
  const count = Math.round(rate * cue.seconds);
  const raw = new Float64Array(count);
  let peak = 0;
  for (let i = 0; i < count; i++) {
    raw[i] = cue.sample(i / rate);
    if (!Number.isFinite(raw[i])) throw new Error(`${cue.name} is not finite at sample ${i}`);
    peak = Math.max(peak, Math.abs(raw[i]));
  }
  // Every cue is brought to the same peak, and the last 24 ms fade to silence so nothing clicks.
  const gain = 0.72 / peak;
  const data = Buffer.alloc(44 + count * 2);
  data.write('RIFF');
  data.writeUInt32LE(data.length - 8, 4);
  data.write('WAVEfmt ', 8);
  data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20);
  data.writeUInt16LE(1, 22);
  data.writeUInt32LE(rate, 24);
  data.writeUInt32LE(rate * 2, 28);
  data.writeUInt16LE(2, 32);
  data.writeUInt16LE(16, 34);
  data.write('data', 36);
  data.writeUInt32LE(count * 2, 40);
  for (let i = 0; i < count; i++) {
    const fade = Math.min(1, (count - 1 - i) / (rate * 0.024)) ** 2;
    data.writeInt16LE(Math.round(raw[i] * gain * fade * 32767), 44 + i * 2);
  }
  return data;
}

const clips = cues.map(cue => ({ cue, uri: `data:audio/wav;base64,${wav(cue).toString('base64')}` }));
const lines = clips.map(({ cue, uri }, i) => `  // Clip ${i} lasts ${cue.seconds.toFixed(2)} s.\n  ${JSON.stringify(uri)},`);
writeFileSync(out, [
  '// Original procedural cues for the 3D Beach Ball, generated by scripts/art/beach-premium-sounds.mjs. Do not edit.',
  '// Each clip is a mono 16-bit 22,050 Hz PCM WAV in a data URI, which SDK 57 plays offline on native and web.',
  '// Clip i is cue i of play/sounds.ts: the nine cues, then Counting Coast\'s five rising score chimes.',
  'export const beachClips: readonly string[] = [',
  ...lines,
  '];',
  '',
].join('\n'));
for (const { cue, uri } of clips) console.log(`${cue.name}\t${cue.seconds.toFixed(2)} s\t${uri.length} bytes`);
console.log(`total\t${Buffer.byteLength(clips.map(c => c.uri).join(''))} bytes of data URIs`);
