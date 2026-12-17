// Original Crab Crossing 3D sounds: feet, traffic, the tram, the three hits and the row milestone.
// Synthesized here with no samples. Run with node from anywhere to regenerate the bundled WAVs, then
// refresh their hashes in scripts/public-audio-receipt.json.
import { Buffer } from 'node:buffer';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const rate = 22_050;
const output = fileURLToPath(new URL('../../assets/arcade/crossing-sfx/', import.meta.url));
const sine = cycles => Math.sin(2 * Math.PI * cycles);
/** Silent before 0, a quick attack, then an exponential fall. */
const pluck = (t, attack, decay) => (t < 0 ? 0 : Math.min(1, t / attack) * Math.exp(-t * decay));
/** 0 at both ends of [0, length], 1 in the middle of the plateau. */
const swell = (t, length, rise, fall) => Math.max(0, Math.min(1, t / rise, (length - t) / fall)) ** 1.5;

/** A phase that follows a changing pitch: call once per sample. */
function voice() {
  let phase = 0;
  return hz => {
    phase += hz / rate;
    return sine(phase);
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
function marimba(t, hz) {
  if (t < 0) return 0;
  return .8 * sine(hz * t) * pluck(t, .005, 9) + .14 * sine(hz * 2 * t) * pluck(t, .004, 28) + .06 * sine(hz * 3.98 * t) * pluck(t, .002, 60);
}
/** A small brass tram bell: uneven partials, so it never sounds like a shell or a marimba. */
function brass(t, hz) {
  if (t < 0) return 0;
  return .52 * sine(hz * t) * pluck(t, .001, 10) + .26 * sine(hz * 1.51 * t) * pluck(t, .001, 15)
    + .16 * sine(hz * 2.67 * t) * pluck(t, .001, 24) + .06 * sine(hz * 4.1 * t) * pluck(t, .001, 50);
}

const cues = [
  // Two bare feet on sand.
  ['land', .1, () => {
    const body = voice(), sand = noise(0x51a3d9);
    return t => .24 * body(190 + 130 * Math.exp(-t * 60)) * pluck(t, .004, 50) + .3 * sand(.42, .12) * pluck(t, .003, 62);
  }],
  // A muffled double knock: solid, and nothing lost.
  ['blocked', .17, () => {
    const a = voice(), b = voice();
    return t => .32 * a(370 - 420 * t) * pluck(t, .004, 42) + .25 * b(290 - 240 * t) * pluck(t - .065, .004, 46);
  }],
  // Air and a little motor going by, the pitch falling as it leaves.
  ['car-pass', .46, () => {
    const motor = voice(), buzz = voice(), air = noise(0x3c91b7);
    return t => {
      const by = 1 / (1 + Math.exp((t - .21) * 26)), hz = 170 + 80 * by;
      return swell(t, .46, .2, .26) * (.1 * motor(hz) + .05 * buzz(hz * 2.01) + .4 * air(.24, .05));
    };
  }],
  // A rubber bumper: one soft thud, then a springy boing.
  ['car-bump', .44, () => {
    const thud = voice(), spring = voice();
    return t => .42 * thud(120 + 130 * Math.exp(-t * 40)) * pluck(t, .004, 20)
      + .28 * spring(400 + 170 * Math.exp(-t * 3) * sine(14 * t)) * pluck(t - .03, .01, 8);
  }],
  // Ding-ding.
  ['tram-bell', .44, () => t => .3 * brass(t, 1318.5) + .34 * brass(t - .17, 1318.5)],
  // Wheels over rail joints, rolling in and away.
  ['tram-pass', 1.8, () => {
    const hum = voice(), roll = noise(0x7be21d), click = noise(0x19f4c3);
    return t => {
      const joint = t % .3, wheel = pluck(joint, .002, 60) + .7 * pluck(joint - .09, .002, 60);
      return swell(t, 1.8, .4, .75) * (.44 * roll(.15, .02) + .07 * hum(138 + 5 * sine(1.7 * t)) + .4 * wheel * click(.45, .12));
    };
  }],
  // Carried along on a rising slide whistle, then a tumble of three wooden knocks going down.
  ['tram-bump', .84, () => {
    const whistle = voice(), thud = voice();
    return t => {
      const ride = t < .3 ? Math.sin(Math.PI * t / .3) ** .6 : 0, up = Math.min(1, t / .3);
      const knock = (at, hz) => t < at ? 0 : sine(hz * (t - at)) * pluck(t - at, .002, 26) + .3 * sine(hz * 2.7 * (t - at)) * pluck(t - at, .001, 60);
      return .34 * thud(120 + 110 * Math.exp(-t * 40)) * pluck(t, .004, 26) + .2 * ride * whistle(430 + 560 * up * up)
        + .36 * knock(.33, 523.25) + .34 * knock(.47, 392) + .38 * knock(.62, 261.63);
    };
  }],
  // Plop: a round bubble dropping in, foam, then three drips coming back down.
  ['splash', .66, () => {
    const gulp = voice(), foam = noise(0xb4c2e1);
    const drip = (t, hz) => t < 0 ? 0 : sine(hz * t + hz * 2.4 * t * t) * pluck(t, .003, 38);
    return t => .42 * gulp(150 + 520 * Math.min(1, t / .13) ** 2) * pluck(t, .006, 17)
      + .62 * foam(.4, .05) * (t < .05 ? 0 : pluck(t - .05, .03, 11))
      + .15 * drip(t - .3, 720) + .13 * drip(t - .41, 930) + .1 * drip(t - .5, 1160);
  }],
  // Every 25 rows: short, short, long, in full chords.
  ['milestone', .95, () => t => {
    const chord = (at, notes) => notes.reduce((sum, hz) => sum + marimba(t - at, hz), 0) / notes.length;
    return .5 * chord(0, [392, 493.88, 587.33]) + .5 * chord(.13, [392, 493.88, 587.33])
      + .66 * chord(.27, [523.25, 659.25, 783.99, 1046.5]) + .2 * marimba(t - .36, 1318.51) + .16 * marimba(t - .44, 1567.98);
  }],
];

mkdirSync(output, { recursive: true });
for (const [name, duration, make] of cues) {
  const sample = make();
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
    const fade = Math.min(1, (count - 1 - i) / (rate * .02)) ** 2;
    const value = sample(i / rate) * fade;
    if (!Number.isFinite(value) || Math.abs(value) >= 1) throw new Error(`${name} clips at sample ${i}`);
    wav.writeInt16LE(Math.round(value * 32767), 44 + i * 2);
  }
  writeFileSync(join(output, `${name}.wav`), wav);
}
