// Crab Crossing's goal chime: an original marimba arpeggio. Run with node to regenerate the bundled WAV.
// The 3D crossing's other sounds come from crossing-sounds.mjs.
import { Buffer } from 'node:buffer';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const rate = 22_050;
const output = fileURLToPath(new URL('../../assets/arcade/crab-sfx/', import.meta.url));
const sine = cycles => Math.sin(2 * Math.PI * cycles);
const envelope = (t, attack, decay) => Math.min(1, t / attack) * Math.exp(-t * decay);

function marimba(t, hz) {
  if (t < 0) return 0;
  return .8 * sine(hz * t) * envelope(t, .005, 11)
    + .14 * sine(hz * 2 * t) * envelope(t, .004, 32)
    + .06 * sine(hz * 3.98 * t) * envelope(t, .002, 64);
}

const cues = [
  ['goal', .43, t => .32 * marimba(t, 523.25) + .30 * marimba(t - .058, 659.25)
    + .34 * marimba(t - .113, 783.99) + .19 * marimba(t - .158, 1046.50)],
];

mkdirSync(output, { recursive: true });
for (const [name, duration, sample] of cues) {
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
