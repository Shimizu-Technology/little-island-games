// Original Palm Patrol 3D sounds: the toss, the hits, the nets, the leaf shields, the dive warning, the
// power-ups, the Crown Beetle, the heart bump, the breather and Number Grove's wrong-answer boop.
// Every cue is synthesized here from sine waves and seeded noise. Nothing is sampled from anywhere,
// including the app's other games.
//
// Run `node scripts/art/palm-premium-sounds.mjs` from anywhere. It writes the WAV files into
// assets/arcade/kit/ (every name starts with `palm-`, so none can collide with another game's) and then
// writes their sha256 hashes into scripts/public-audio-receipt.json. Only the `palm-` entries of the
// receipt are set; every other entry is read and written back exactly as it was. Running it again
// writes the same bytes.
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
/** A wooden mallet note: a strong fundamental and two quick upper partials. */
function mallet(t, hz, decay = 8) {
  if (t < 0) return 0;
  return .78 * sine(hz * t) * pluck(t, .004, decay) + .15 * sine(hz * 2 * t) * pluck(t, .003, decay * 3) + .07 * sine(hz * 4.2 * t) * pluck(t, .002, decay * 7);
}
/** A small glass chime: partials a little off the harmonic series, so it rings like a bell. */
function chime(t, hz, decay = 6) {
  if (t < 0) return 0;
  return .6 * sine(hz * t) * pluck(t, .002, decay) + .25 * sine(hz * 2.76 * t) * pluck(t, .002, decay * 2.2) + .15 * sine(hz * 5.4 * t) * pluck(t, .001, decay * 4);
}
/** A soft toy horn for the Crown's fanfare: a few warm harmonics with a gentle swell. */
function horn(t, hz, length) {
  if (t < 0 || t > length) return 0;
  const env = swell(t, length, .025, .09), vibrato = 1 + .006 * sine(5.5 * t) * Math.min(1, t / .15);
  let sum = 0;
  for (const [k, a] of [[1, .55], [2, .26], [3, .13], [4, .06]]) sum += a * sine(hz * k * vibrato * t);
  return sum * env;
}

const cues = [
  // Husk toss: a light breath of air and a little woody lift. It comes up to four times a second, so it stays quiet.
  ['toss', .11, () => {
    const air = noise(0x41c9e3), lift = voice(triangle);
    return t => .2 * air(.55 - 2.4 * t, .22) * pluck(t, .003, 30) + .14 * lift(240 + 520 * Math.min(1, t / .07)) * pluck(t, .004, 36);
  }],
  // Armor bonk: a hollow coconut knock with a bright metallic ring on top of it.
  ['bonk', .26, () => {
    const knock = voice();
    return t => .4 * knock(150 + 170 * Math.exp(-t * 26)) * pluck(t, .0015, 24)
      + .16 * (sine(812 * t) + .72 * sine(1347 * t) + .48 * sine(2263 * t)) / 2.2 * pluck(t, .001, 19);
  }],
  // Net capture: a round pop that springs upward, and a bright note on top.
  ['net', .24, () => {
    const pop = voice(), click = noise(0x7e21b5);
    return t => .4 * pop(360 + 980 * Math.min(1, t / .085) ** .7) * pluck(t, .002, 17) + .14 * click(.8, .4) * pluck(t, .0005, 160)
      + .2 * mallet(t - .07, 1396.9, 12);
  }],
  // Leaf shield bounce: a rustle of fronds and a soft springy boing.
  ['shield', .3, () => {
    const leaves = noise(0x2f9a17), spring = voice();
    return t => .3 * leaves(.48, .2) * pluck(t, .002, 15) * (.7 + .3 * sine(27 * t))
      + .26 * spring(290 + 140 * Math.exp(-t * 4) * sine(15 * t)) * pluck(t - .015, .008, 10);
  }],
  // Dive warning: a friendly wing buzz that chirps upward as the beetle loops out.
  ['dive', .36, () => {
    const wings = voice(), chirp = voice();
    return t => {
      const buzz = (sine(150 * t) + .5 * sine(300 * t) + .3 * sine(450 * t)) / 1.8 * (.55 + .45 * sine(36 * t));
      return .3 * buzz * swell(t, .24, .02, .08) + .22 * chirp(820 + 1500 * Math.max(0, t - .18) / .18) * swell(t - .18, .18, .01, .08)
        + .05 * wings(600) * swell(t, .24, .02, .08) * sine(36 * t);
    };
  }],
  // Power-up drop: two glassy chime notes, up.
  ['drop', .48, () => t => .32 * chime(t, 1318.5, 7) + .3 * chime(t - .1, 1975.5, 7)],
  // Twin Toss caught: a quick bright run up, doubled an octave higher for the second net.
  ['twin', .62, () => t => {
    let sum = 0;
    [783.99, 987.77, 1174.66, 1567.98].forEach((hz, i) => { sum += .22 * mallet(t - i * .065, hz, 7) + .1 * mallet(t - i * .065 - .02, hz * 2, 9); });
    return sum + .12 * chime(t - .26, 2349.3, 5);
  }],
  // Leaf Repair caught: a warm run up with a soft swish of leaves under it.
  ['repair', .62, () => {
    const leaves = noise(0x5d03c7);
    return t => {
      let sum = 0;
      [523.25, 659.25, 783.99, 1046.5].forEach((hz, i) => { sum += .25 * mallet(t - i * .075, hz, 6); });
      return sum + .12 * leaves(.35, .15) * swell(t, .4, .1, .25) + .1 * chime(t - .3, 1568, 5);
    };
  }],
  // The Crown Beetle arrives: a joyful little toy-horn fanfare, ta-ta-taaa.
  ['crown', 1.05, () => t => .34 * horn(t, 392, .12) + .34 * horn(t - .15, 392, .12) + .38 * horn(t - .3, 523.25, .62)
    + .2 * horn(t - .3, 659.25, .62) + .14 * chime(t - .3, 1046.5, 3.5)],
  // The Crown is netted: a puff of confetti, a blooming chord and a sprinkle of twinkles.
  ['confetti', 1.2, () => {
    const puff = noise(0x1b7f55);
    const twinkles = [[.12, 2093], [.2, 2637], [.3, 2349.3], [.41, 3136], [.5, 2793.8], [.62, 3520], [.75, 3136], [.88, 4186]];
    return t => {
      let sum = .3 * puff(.6, .3) * pluck(t, .002, 22);
      for (const hz of [523.25, 659.25, 783.99, 1046.5]) sum += .13 * mallet(t - .03, hz, 3);
      for (const [at, hz] of twinkles) sum += .07 * chime(t - at, hz, 9);
      return sum;
    };
  }],
  // Heart bump: a soft, low cushion of a thud that sinks a little. Never harsh.
  ['heart', .34, () => {
    const body = voice(), cushion = noise(0x63ad19);
    return t => .44 * body(165 - 70 * Math.min(1, t / .2)) * pluck(t, .006, 11) + .1 * cushion(.18, .1) * pluck(t, .003, 30);
  }],
  // Breather: a gentle, slow two-note chime for the rest.
  ['breather', .7, () => {
    const a = voice(), b = voice();
    return t => .22 * a(783.99) * swell(t, .5, .06, .3) + .2 * b(1174.66) * swell(t - .16, .5, .06, .34) + .08 * chime(t, 1567.98, 4);
  }],
  // Number Grove, wrong answer: one round boop that slides down, with a small wobble. Kind, never a buzz.
  ['boop', .28, () => {
    const tone = voice(triangle);
    return t => .4 * tone(520 - 190 * Math.min(1, t / .2) + 8 * sine(11 * t)) * swell(t, .28, .012, .14);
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
    if (!Number.isFinite(value) || Math.abs(value) >= 1) throw new Error(`palm-${name} clips at sample ${i}`);
    wav.writeInt16LE(Math.round(value * 32767), 44 + i * 2);
  }
  return wav;
}

mkdirSync(output, { recursive: true });
const hashes = {};
for (const [name, duration, make] of cues) {
  const wav = wavOf(name, duration, make);
  writeFileSync(join(output, `palm-${name}.wav`), wav);
  hashes[`arcade/kit/palm-${name}.wav`] = createHash('sha256').update(wav).digest('hex');
}

// The receipt: set the palm- hashes, keep every other entry as it was, and keep the keys in order.
const receipt = JSON.parse(readFileSync(receiptPath, 'utf8'));
const sha256 = { ...receipt.sha256 };
for (const key of Object.keys(sha256)) if (key.startsWith('arcade/kit/palm-') && !(key in hashes)) delete sha256[key];
Object.assign(sha256, hashes);
receipt.sha256 = Object.fromEntries(Object.keys(sha256).sort().map(key => [key, sha256[key]]));
writeFileSync(receiptPath, `${JSON.stringify(receipt, null, 2)}\n`);
console.log(`Wrote ${cues.length} Palm Patrol sounds and their receipt hashes.`);
