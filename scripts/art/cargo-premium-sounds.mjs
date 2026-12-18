// Original Canoe Cargo 3D sounds: the bamboo slide click, the marimba turn blip, the soft bump, the
// wooden hull drop thud, the rope lock thump, the marimba and surf chords for one to four rows, the
// rising streak ladder, the bamboo drum high-water pulse, the Big Wave Rescue splash and Poko's cheer.
// Every cue is synthesized here from sine and triangle waves and seeded noise. Nothing is sampled from
// anywhere, including the app's other games, and every chord and ladder is a plain major chord or a
// major pentatonic scale climbing from one note, so no tune is borrowed.
//
// Run `node scripts/art/cargo-premium-sounds.mjs` from anywhere. It writes the WAV files into
// assets/arcade/kit/ (every name starts with `cargo-`, so none can collide with another game's) and
// then writes their sha256 hashes into scripts/public-audio-receipt.json. Only the `cargo-` entries of
// the receipt are set; every other entry is read and written back exactly as it was. Running it again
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
const triangle = cycles => (2 / Math.PI) * Math.asin(Math.sin(2 * Math.PI * cycles));
/** Silent before 0, a quick attack, then an exponential fall. */
const pluck = (t, attack, decay) => (t < 0 ? 0 : Math.min(1, t / attack) * Math.exp(-t * decay));
/** 0 at both ends of [0, length], rising and falling smoothly. */
const swell = (t, length, rise, fall) => (t < 0 || t > length ? 0 : Math.max(0, Math.min(1, t / rise, (length - t) / fall)) ** 1.5);
/** A note's frequency, counted in semitones from A4 (440 Hz). */
const note = semitones => 440 * 2 ** (semitones / 12);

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
/**
 * A marimba bar: a round fundamental, the bar's own fourth partial (a tuned marimba bar rings two
 * octaves up) and a quick woody click at the strike.
 */
function marimba(t, hz, decay = 7) {
  if (t < 0) return 0;
  return .74 * sine(hz * t) * pluck(t, .003, decay) + .18 * sine(hz * 4 * t) * pluck(t, .002, decay * 3.2) + .08 * sine(hz * 9.2 * t) * pluck(t, .001, decay * 9);
}
/** A hollow bamboo knock: a short resonant tube note with a breathy attack. */
function bamboo(t, hz, decay, air) {
  if (t < 0) return 0;
  return .7 * sine(hz * t) * pluck(t, .0015, decay) + .22 * sine(hz * 2.71 * t) * pluck(t, .001, decay * 2.4) + .35 * air(.8, .35) * pluck(t, .0008, decay * 4);
}
/** Surf: soft low-passed noise that swells in and drains away. */
function surf(t, length, air, brightness = .08) {
  return air(brightness + .04 * sine(.9 * t), .02) * swell(t, length, length * .35, length * .55);
}

/** The streak ladder climbs a major pentatonic scale from D5: one step for each clear in a row. */
const LADDER = [5, 7, 9, 12, 14, 17].map(note);
/** Rows sent at once: each chord stacks one more note of a C major chord, from G4 up. */
const CHORD = [-2, 3, 7, 10, 15].map(note);

const clearChord = (rows, length, seed) => () => {
  const air = noise(seed), shimmer = noise(seed ^ 0x5a5a5a);
  const tops = rows === 4 ? 5 : rows;
  return t => {
    let sum = 0;
    // The notes roll upward 35 ms apart, like a mallet running up the bars.
    for (let i = 0; i < tops; i++) sum += marimba(t - i * .035, CHORD[i], 4.6 - rows * .4) / Math.sqrt(tops);
    // Four rows hold a soft harmonic chord under the marimba, so the Full Voyage rings longest.
    if (rows === 4) for (const [k, a] of [[1, .1], [2, .05], [3, .03]]) sum += a * sine(CHORD[0] * k * t) * swell(t - .1, length - .12, .12, .6);
    return .55 * sum + (.14 + rows * .05) * surf(t - .05, length - .05, air) + (rows >= 3 ? .05 * shimmer(.6, .3) * pluck(t - .02, .01, 9) : 0);
  };
};

const cues = [
  // Bamboo slide click: a light, dry double knock, quiet because a drag can slide many columns a second.
  ['slide', .06, () => {
    const air = noise(0x2f61c3);
    return t => .32 * bamboo(t, 1480, 70, air) + .18 * bamboo(t - .012, 1720, 90, air);
  }],
  // Marimba turn blip: one short, bright bar note.
  ['turn', .14, () => t => .42 * marimba(t, note(10), 20)],
  // Soft bump: a muffled low knock that says "not there" kindly.
  ['bump', .16, () => {
    const knock = voice();
    return t => .34 * knock(190 - 60 * Math.min(1, t / .05)) * pluck(t, .004, 30);
  }],
  // Wooden hull drop thud: a deep knock that falls in pitch, the canoe's hollow ring, and a little spray of air.
  ['drop', .34, () => {
    const knock = voice(), air = noise(0x71d40b);
    return t => .5 * knock(120 + 90 * Math.exp(-t * 30)) * pluck(t, .002, 14)
      + .16 * sine(214 * t) * pluck(t, .004, 9)
      + .12 * air(.3, .05) * pluck(t, .001, 40);
  }],
  // Rope lock thump: a short, soft thump and the creak of lashing rope pulling tight.
  ['lock', .2, () => {
    const thump = voice(), rope = noise(0x3c9a57);
    return t => .4 * thump(150 - 40 * Math.min(1, t / .06)) * pluck(t, .003, 26)
      + .12 * rope(.45, .2) * (.6 + .4 * sine(70 * t)) * pluck(t - .015, .01, 30);
  }],
  // Rows sent: ascending marimba chords over surf, one more note for each row.
  ['clear-1', .6, clearChord(1, .6, 0x11a3f1)],
  ['clear-2', .75, clearChord(2, .75, 0x22b4e2)],
  ['clear-3', .9, clearChord(3, .9, 0x33c5d3)],
  ['clear-4', 1.25, clearChord(4, 1.25, 0x44d6c4)],
  // The streak ladder: a quick double strike of one pentatonic step, higher for each clear in a row.
  ...LADDER.map((hz, i) => [`streak-${i + 1}`, .32, () => t => .36 * marimba(t, hz, 10) + .22 * marimba(t - .07, hz * 2, 14)]),
  // High-water pulse: two soft bamboo slit-drum beats, low and gentle, never an alarm.
  ['high', .55, () => {
    const air = noise(0x6e2b19), drum = voice(), drum2 = voice();
    return t => .32 * drum(150 - 30 * Math.min(1, t / .1)) * pluck(t, .006, 11) + .1 * air(.2, .05) * pluck(t, .002, 60)
      + .24 * drum2(132 - 26 * Math.min(1, (t - .22) / .1)) * pluck(t - .22, .006, 12);
  }],
  // Big Wave Rescue splash: surf swelling in, a bright splash and a few rising bubbles.
  ['rescue', .95, () => {
    const swellAir = noise(0x58e1a7), splash = noise(0x1d7f33), bubble = voice();
    return t => .45 * swellAir(.05 + .2 * Math.min(1, t / .35), .02) * swell(t, .5, .3, .2)
      + .45 * splash(.75, .12) * pluck(t - .32, .004, 7)
      + .15 * bubble(500 + 900 * ((t * 6) % 1)) * pluck(t - .45, .01, 6) * (t > .45 ? 1 : 0);
  }],
  // Poko's cheer: two quick rising seabird calls and a small marimba sparkle.
  ['cheer', .6, () => {
    const call = voice(triangle);
    return t => {
      const k = t < .16 ? t / .16 : t < .2 ? 1 : (t - .2) / .2;
      const hz = t < .2 ? 1500 + 700 * k : 1700 + 900 * Math.min(1, k);
      const env = t < .18 ? swell(t, .16, .02, .08) : swell(t - .2, .2, .02, .1);
      return .3 * call(hz * (1 + .03 * sine(28 * t))) * env + .22 * marimba(t - .38, note(22), 9);
    };
  }],
];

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
    if (!Number.isFinite(value) || Math.abs(value) >= 1) throw new Error(`cargo-${name} clips at sample ${i}`);
    wav.writeInt16LE(Math.round(value * 32767), 44 + i * 2);
  }
  return wav;
}

mkdirSync(output, { recursive: true });
const hashes = {};
for (const [name, duration, make] of cues) {
  const wav = wavOf(name, duration, make);
  writeFileSync(join(output, `cargo-${name}.wav`), wav);
  hashes[`arcade/kit/cargo-${name}.wav`] = createHash('sha256').update(wav).digest('hex');
}

// The receipt: set the cargo- hashes, keep every other entry as it was, and keep the keys in order.
const receipt = JSON.parse(readFileSync(receiptPath, 'utf8'));
const sha256 = { ...receipt.sha256 };
for (const key of Object.keys(sha256)) if (key.startsWith('arcade/kit/cargo-') && !(key in hashes)) delete sha256[key];
Object.assign(sha256, hashes);
receipt.sha256 = Object.fromEntries(Object.keys(sha256).sort().map(key => [key, sha256[key]]));
writeFileSync(receiptPath, `${JSON.stringify(receipt, null, 2)}\n`);
console.log(`Wrote ${cues.length} Canoe Cargo sounds and their receipt hashes.`);
