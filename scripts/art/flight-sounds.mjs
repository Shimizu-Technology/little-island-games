// Original sounds for Fruit Bat Flight's 3D forest: the lift, golden fruit, the five rising notes of a
// fruit trail, the cloud bump, the leaf brush, the gust, the tree bump, the soft landing, Tavi's cheer,
// and Number Canopy's right and wrong rings. Every cue is synthesized here from sine waves and seeded
// noise. Nothing is sampled from anywhere, including the app's other games.
//
// Run `node scripts/art/flight-sounds.mjs` from anywhere. It writes the WAV files into
// assets/arcade/kit/ (every name starts with `flight3d-`, so none could collide with another game's or
// with the 2D flight's sounds, retired in p1.13) and then writes their sha256 hashes into
// scripts/public-audio-receipt.json. Only the `flight3d-` entries of the receipt are set; every other
// entry is read and written back exactly as it was. Running it again writes the same bytes.
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const rate = 22_050;
const output = fileURLToPath(new URL('../../assets/arcade/kit/', import.meta.url));
const receiptPath = fileURLToPath(new URL('../public-audio-receipt.json', import.meta.url));
const sine = cycles => Math.sin(2 * Math.PI * cycles);
/** A softer, rounder tone than a sine's octave partials would give: a triangle wave. */
const triangle = cycles => (2 / Math.PI) * Math.asin(Math.sin(2 * Math.PI * cycles));
/** Silent before 0, a quick attack, then an exponential fall. */
const pluck = (t, attack, decay) => (t < 0 ? 0 : Math.min(1, t / attack) * Math.exp(-t * decay));
/** 0 at both ends of [0, length], 1 in the middle of the plateau. */
const swell = (t, length, rise, fall) => (t < 0 ? 0 : Math.max(0, Math.min(1, t / rise, (length - t) / fall)) ** 1.5);

/** A phase that follows a changing pitch: call once per sample. */
function voice(shape = sine) {
  let phase = 0;
  return hz => {
    phase += hz / rate;
    return shape(phase);
  };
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
/** A soft wooden marimba bar: a round fundamental, a quick fourth partial and a touch of the tenth. */
function marimba(t, hz, decay = 9) {
  if (t < 0) return 0;
  return .74 * sine(hz * t) * pluck(t, .003, decay) + .18 * sine(hz * 3.93 * t) * pluck(t, .002, decay * 3.5) + .06 * sine(hz * 9.2 * t) * pluck(t, .001, decay * 8);
}
/** A small glass bell: partials a little off the harmonic series. */
function bell(t, hz, decay = 5) {
  if (t < 0) return 0;
  return .58 * sine(hz * t) * pluck(t, .002, decay) + .26 * sine(hz * 2.76 * t) * pluck(t, .002, decay * 2) + .12 * sine(hz * 5.4 * t) * pluck(t, .001, decay * 4);
}

/** The pentatonic steps a fruit trail climbs, one per small fruit (G5 A5 C6 D6 E6). */
const TRAIL = [783.99, 880, 1046.5, 1174.66, 1318.51];

const cues = [
  // Lift: one quick woven-leaf whoosh that rises, with a soft woody flick. It comes as fast as taps
  // do, so it stays short and quiet.
  ['lift', .16, () => {
    const air = noise(0x3a71c5), flick = voice(triangle);
    return t => .34 * air(.32 + 2.2 * t, .2) * swell(t, .16, .012, .1) + .14 * flick(330 + 900 * Math.min(1, t / .09)) * pluck(t, .004, 30);
  }],
  // Golden fruit: a warm marimba note and a bright bell a fifth above, a little after it.
  ['golden', .55, () => t => .34 * marimba(t, 1046.5, 7) + .26 * bell(t - .07, 1567.98, 6) + .1 * bell(t - .07, 3135.96, 9)],
  // Trail fruit: one marimba note per small fruit, climbing the scale along the line.
  ...TRAIL.map((hz, i) => [`trail-${i + 1}`, .28, () => t => .42 * marimba(t, hz, 12) + .08 * marimba(t, hz * 2, 18)]),
  // Cloud bump: a soft, round pillow puff that sinks back down. Airy, never a knock.
  ['cloud', .32, () => {
    const puff = noise(0x51d0a3), body = voice();
    return t => .26 * puff(.22, .08) * swell(t, .26, .02, .2) + .2 * body(420 - 160 * Math.min(1, t / .22)) * swell(t, .3, .015, .2);
  }],
  // Leaf brush: a light rustle along the leaf tops, fluttering a little. No tone in it at all.
  ['leaves', .34, () => {
    const rustle = noise(0x0f6e29);
    return t => .32 * rustle(.62, .3) * swell(t, .32, .03, .2) * (.6 + .4 * Math.abs(sine(19 * t)));
  }],
  // Gust: a breath of wind that swells and passes, rising a little so the streaks sound like moving air.
  ['gust', .9, () => {
    const wind = noise(0x6c2b17), whistle = voice();
    return t => .5 * wind(.08 + .14 * Math.min(1, t / .5), .05) * swell(t, .86, .3, .4) + .04 * whistle(620 + 180 * t) * swell(t, .8, .35, .35);
  }],
  // Tree bump: a soft hollow knock on bark with a leafy shake after it. Felt, never harsh.
  ['bump', .42, () => {
    const knock = voice(), leaves = noise(0x2e8b45);
    return t => .44 * knock(190 - 70 * Math.min(1, t / .15)) * pluck(t, .004, 16) + .2 * leaves(.5, .25) * pluck(t - .03, .01, 10) * (.6 + .4 * sine(23 * t));
  }],
  // Soft landing: a gentle low settle on the leaves and a long hush of them closing over.
  ['land', .6, () => {
    const settle = voice(), hush = noise(0x77a1e3);
    return t => .3 * settle(150 - 40 * Math.min(1, t / .3)) * pluck(t, .02, 9) + .22 * hush(.4, .2) * swell(t, .58, .05, .4);
  }],
  // Tavi's cheer: three bright little chirps, each sliding up, the last one highest.
  ['cheer', .62, () => {
    const chirps = [voice(triangle), voice(triangle), voice(triangle)], hum = voice(triangle);
    const at = [0, .14, .3], top = [1800, 2100, 2600];
    return t => {
      let sum = .04 * hum(900) * swell(t, .5, .05, .3);
      for (let i = 0; i < 3; i++) {
        const u = t - at[i], tone = chirps[i](top[i] * (.7 + .3 * Math.min(1, Math.max(0, u) / .1)));
        if (u >= 0 && u < .16) sum += .3 * tone * swell(u, .14, .01, .07);
      }
      return sum;
    };
  }],
  // Right ring: three bell notes up, a happy sparkle.
  ['ring-right', .7, () => t => .3 * bell(t, 1046.5, 6) + .28 * bell(t - .1, 1318.51, 6) + .3 * bell(t - .2, 1567.98, 4.5)],
  // Wrong ring: one round, gentle note that slides down with a small wobble. Kind, never a buzz.
  ['ring-wrong', .34, () => {
    const tone = voice(triangle);
    return t => .36 * tone(440 - 150 * Math.min(1, t / .26) + 7 * sine(9 * t)) * swell(t, .34, .015, .16);
  }],
];

/** One cue as 16-bit mono PCM in a WAV file, faded out over its last 20 ms so it never clicks. */
function wavOf(name, duration, make) {
  const sample = make();
  const count = Math.round(duration * rate);
  const bytes = count * 2;
  const wav = Buffer.alloc(44 + bytes);
  wav.write('RIFF');
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(bytes, 40);
  for (let i = 0; i < count; i++) {
    const fade = Math.min(1, (count - 1 - i) / (rate * .02)) ** 2;
    const value = sample(i / rate) * fade;
    if (!Number.isFinite(value) || Math.abs(value) >= 1) throw new Error(`flight3d-${name} clips at sample ${i}`);
    wav.writeInt16LE(Math.round(value * 32767), 44 + i * 2);
  }
  return wav;
}

mkdirSync(output, { recursive: true });
const hashes = {};
for (const [name, duration, make] of cues) {
  const wav = wavOf(name, duration, make);
  writeFileSync(join(output, `flight3d-${name}.wav`), wav);
  hashes[`arcade/kit/flight3d-${name}.wav`] = createHash('sha256').update(wav).digest('hex');
}

// The receipt: set the flight3d- hashes, keep every other entry as it was, and keep the keys in order.
const receipt = JSON.parse(readFileSync(receiptPath, 'utf8'));
const sha256 = { ...receipt.sha256 };
for (const key of Object.keys(sha256)) if (key.startsWith('arcade/kit/flight3d-') && !(key in hashes)) delete sha256[key];
Object.assign(sha256, hashes);
receipt.sha256 = Object.fromEntries(Object.keys(sha256).sort().map(key => [key, sha256[key]]));
writeFileSync(receiptPath, `${JSON.stringify(receipt, null, 2)}\n`);
console.log(`Wrote ${cues.length} Fruit Bat Flight sounds and their receipt hashes.`);
