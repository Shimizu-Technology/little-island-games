/**
 * Fruit Splash's own sounds (spec-fruit-splash: "Sound"; splash p1.17), made here from sine waves and seeded noise.
 * Nothing is sampled or recorded from anywhere, including the app's other games. Every clip is plain 16-bit mono PCM
 * at 22,050 Hz, so each one plays offline from the app's own files.
 *
 * - **Toss splash:** a small watery plop and a bubbly rise, as Flip flips a toss up out of the waves.
 * - **Slice:** a quick airy swish with a wet pop. It starts on its first sample, with no silence before it, so it is
 *   heard within 50 ms of the cut.
 * - **Big splash:** a bigger splash under three rising bell notes (G5 C6 E6).
 * - **Puffer puff:** a soft low puff that swells and wobbles, the sleepy puffer fish blowing up. Never a buzz or a
 *   harsh sound: a puffer costs a few points and the round goes on.
 * - **Flip's cheer:** three quick bright chirps, each sliding up then down, Flip cheering a big splash.
 * - **Round's end:** a gentle wave wash under a rising four-note bell run (C5 E5 G5 C6).
 *
 * This module has no imports, so a generator can read it as it is and write each clip's WAV file. Running it again
 * gives the same bytes. The coconut crack, the starfruit chime and the wind join this bank with their worlds.
 */

export const SAMPLE_RATE = 22_050;

/** Every clip this bank makes, by name. */
export const SPLASH_CLIPS = ['toss', 'slice', 'big', 'puff', 'cheer', 'end'] as const;
export type SplashClip = typeof SPLASH_CLIPS[number];

/** Each clip's length in seconds. */
export const CLIP_SECONDS: Record<SplashClip, number> = { toss: 0.42, slice: 0.16, big: 0.6, puff: 0.4, cheer: 0.5, end: 1.2 };

/** The big splash's bells and the round's end run, in Hz. */
export const BIG_NOTES = [783.99, 1046.5, 1318.51] as const;
export const END_NOTES = [523.25, 659.26, 783.99, 1046.5] as const;

const TAU = 2 * Math.PI;
const sine = (cycles: number) => Math.sin(TAU * cycles);
/** Silent before 0, a quick rise over `attack` seconds, then an exponential fall. */
const pluck = (t: number, attack: number, decay: number) => (t < 0 ? 0 : Math.min(1, t / attack) * Math.exp(-t * decay));

/** Seeded noise, low-passed by `top` (0 to 1, 1 lets everything through). The same seed gives the same noise. */
function noise(seed: number) {
  let state = seed >>> 0 || 1, low = 0;
  return (top: number) => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    const white = (state >>> 0) / 0x80000000 - 1;
    low += top * (white - low);
    return low;
  };
}

/** A small glass bell: partials a little off the harmonic series. */
function bell(t: number, hz: number, decay: number) {
  if (t < 0) return 0;
  return 0.6 * sine(hz * t) * pluck(t, 0.002, decay) + 0.25 * sine(hz * 2.76 * t) * pluck(t, 0.002, decay * 2) + 0.1 * sine(hz * 5.4 * t) * pluck(t, 0.001, decay * 4);
}

/** The clip's samples, from -1 to 1, peaking at 0.7. */
export function renderClip(name: SplashClip): Float32Array {
  const length = Math.round(CLIP_SECONDS[name] * SAMPLE_RATE), out = new Float32Array(length);
  const water = noise(0x5b1a + SPLASH_CLIPS.indexOf(name) * 7919), air = noise(0x2c49 + SPLASH_CLIPS.indexOf(name) * 104_729);
  let phase = 0;
  for (let i = 0; i < length; i++) {
    const t = i / SAMPLE_RATE;
    let v = 0;
    if (name === 'toss') {
      // The plop: a dark burst of water noise, then a bubble that rises as the fruit leaves the waves.
      const hz = 260 + 520 * Math.min(1, t / 0.18);
      phase += hz / SAMPLE_RATE;
      v = 0.55 * water(0.18) * pluck(t, 0.004, 16) + 0.45 * sine(phase) * pluck(t - 0.03, 0.01, 13);
    } else if (name === 'slice') {
      // The swish: bright air noise that brightens as it goes, over a short wet pop of falling pitch.
      const bright = 0.35 + 0.6 * Math.min(1, t / 0.08);
      const hz = 900 - 500 * Math.min(1, t / 0.06);
      phase += hz / SAMPLE_RATE;
      v = 0.6 * (air(bright) - 0.5 * air(0.08)) * pluck(t, 0.0015, 30) + 0.4 * sine(phase) * pluck(t, 0.001, 45);
    } else if (name === 'big') {
      // The big splash: a fuller water burst, then three bells rising over it.
      v = 0.55 * water(0.25) * pluck(t, 0.003, 9);
      BIG_NOTES.forEach((hz, k) => { v += 0.4 * bell(t - 0.05 - k * 0.07, hz, 7); });
    } else if (name === 'puff') {
      // The puff: a low round tone swelling upward with a slow wobble, under a breath of soft noise.
      const hz = 140 + 90 * Math.min(1, t / 0.25) + 8 * sine(7 * t);
      phase += hz / SAMPLE_RATE;
      const swell = Math.sin(Math.PI * Math.min(1, t / CLIP_SECONDS.puff));
      v = 0.7 * sine(phase) * swell * (0.6 + 0.4 * Math.min(1, t / 0.02)) + 0.25 * water(0.06) * swell;
    } else if (name === 'cheer') {
      // Flip's cheer: three quick chirps, each sliding up and back down.
      for (const start of [0, 0.15, 0.3]) {
        const u = t - start;
        if (u < 0 || u > 0.13) continue;
        const hz = 1300 + 900 * Math.sin(Math.PI * (u / 0.13)) + (start === 0.3 ? 200 : 0);
        v += 0.6 * (sine(hz * u) + 0.25 * sine(2 * hz * u)) * Math.sin(Math.PI * (u / 0.13));
      }
    } else {
      // The round's end: a wave washing in and out, under C5 E5 G5 C6 rising on bells.
      const wash = Math.sin(Math.PI * Math.min(1, t / CLIP_SECONDS.end)) ** 2;
      v = 0.3 * water(0.1) * wash;
      END_NOTES.forEach((hz, k) => { v += 0.42 * bell(t - k * 0.12, hz, k === END_NOTES.length - 1 ? 3 : 6); });
    }
    out[i] = v;
  }
  // Every clip fades out over its last 10 ms, so none ends with a click, and is scaled to the same peak.
  const fade = Math.round(0.01 * SAMPLE_RATE);
  for (let i = 0; i < fade; i++) out[length - 1 - i] *= i / fade;
  let peak = 0;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  if (peak > 0) for (let i = 0; i < length; i++) out[i] = (out[i] / peak) * 0.7;
  return out;
}

/** The clip as a WAV file's bytes: RIFF, 16-bit mono PCM at SAMPLE_RATE. */
export function clipWav(name: SplashClip): Uint8Array {
  const samples = renderClip(name), bytes = new Uint8Array(44 + samples.length * 2), view = new DataView(bytes.buffer);
  const text = (at: number, s: string) => { for (let i = 0; i < s.length; i++) bytes[at + i] = s.charCodeAt(i); };
  text(0, 'RIFF'); view.setUint32(4, 36 + samples.length * 2, true); text(8, 'WAVE');
  text(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, SAMPLE_RATE, true); view.setUint32(28, SAMPLE_RATE * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  text(36, 'data'); view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) view.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), true);
  return bytes;
}
