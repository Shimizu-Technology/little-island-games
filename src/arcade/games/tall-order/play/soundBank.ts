/**
 * Tall Order's own sounds (spec-tall-order: "Sound"; order p1.13), made here from sine waves and seeded noise. Nothing
 * is sampled or recorded from anywhere, including the app's other games. Every clip is plain 16-bit mono PCM at
 * 22,050 Hz, so each one plays offline from the app's own files.
 *
 * - **Catch:** a soft wooden pop, one pitch per kind of fruit, on the island's pentatonic scale (C5 D5 E5 G5 A5 C6).
 *   It starts on its first sample, with no silence before it, so it is heard within 50 ms of the catch.
 * - **Settle:** a low, short pat as the top fruit sits down onto the one below.
 * - **Bounce-off:** a small rising boing as an unneeded fruit hops off the tower top.
 * - **Ribbon tie:** a leafy swish with a two-note twinkle as an order is tied off.
 * - **Rio's call:** two bright chirps that fall, Rio cheering a finished order from the card.
 * - **Picnic cheer:** a rising four-note bell run with a sparkle, as the tower goes off to the picnic.
 *
 * This module has no imports, so a generator can read it as it is and write each clip's WAV file. Running it again
 * gives the same bytes. The breeze (World 4) joins this bank with its world.
 */

export const SAMPLE_RATE = 22_050;

/** Each kind of fruit's catch pitch in Hz: C5, D5, E5, G5, A5 and C6, no two the same. */
export const CATCH_PITCHES = {
  mango: 523.25,
  banana: 587.33,
  papaya: 659.26,
  starfruit: 783.99,
  breadfruit: 880,
  lime: 1046.5,
} as const;
export type CatchKind = keyof typeof CATCH_PITCHES;

/** Every clip this bank makes, by name: one catch per kind, then the other cues. */
export const ORDER_CLIPS = [
  ...(Object.keys(CATCH_PITCHES) as CatchKind[]).map(kind => `catch-${kind}` as const),
  'settle', 'bounce', 'ribbon', 'rio', 'cheer',
] as const;
export type OrderClip = typeof ORDER_CLIPS[number];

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

/** A soft wooden bar: a round fundamental, a quick fourth partial and a touch of the tenth. */
function bar(t: number, hz: number, decay: number) {
  if (t < 0) return 0;
  return 0.78 * sine(hz * t) * pluck(t, 0.002, decay) + 0.15 * sine(hz * 3.93 * t) * pluck(t, 0.0015, decay * 3.5) + 0.05 * sine(hz * 9.2 * t) * pluck(t, 0.001, decay * 8);
}
/** A small glass bell: partials a little off the harmonic series. */
function bell(t: number, hz: number, decay: number) {
  if (t < 0) return 0;
  return 0.6 * sine(hz * t) * pluck(t, 0.002, decay) + 0.25 * sine(hz * 2.76 * t) * pluck(t, 0.002, decay * 2) + 0.1 * sine(hz * 5.4 * t) * pluck(t, 0.001, decay * 4);
}

/** Each clip's length in seconds. */
export const CLIP_SECONDS: Record<OrderClip, number> = {
  'catch-mango': 0.26, 'catch-banana': 0.26, 'catch-papaya': 0.26, 'catch-starfruit': 0.26, 'catch-breadfruit': 0.26, 'catch-lime': 0.26,
  settle: 0.14, bounce: 0.28, ribbon: 0.5, rio: 0.42, cheer: 1.1,
};

/** The clip's samples, from -1 to 1, peaking at 0.7. */
export function renderClip(name: OrderClip): Float32Array {
  const length = Math.round(CLIP_SECONDS[name] * SAMPLE_RATE), out = new Float32Array(length);
  const dust = noise(0x51a7 + ORDER_CLIPS.indexOf(name) * 7919);
  let phase = 0;
  for (let i = 0; i < length; i++) {
    const t = i / SAMPLE_RATE;
    let v = 0;
    if (name.startsWith('catch-')) {
      // The pop: the fruit's own pitch on a wooden bar, with a tiny soft click of noise on top as it lands.
      const hz = CATCH_PITCHES[name.slice(6) as CatchKind];
      v = bar(t, hz, 14) + 0.18 * dust(0.5) * pluck(t, 0.0005, 160);
    } else if (name === 'settle') {
      // The pat: a low tone that drops a little as it sits, under a soft thud of noise.
      phase += (190 - 60 * Math.min(1, t / 0.08)) / SAMPLE_RATE;
      v = 0.75 * sine(phase) * pluck(t, 0.003, 30) + 0.25 * dust(0.12) * pluck(t, 0.001, 45);
    } else if (name === 'bounce') {
      // The boing: a tone sliding up an octave with a little wobble.
      const hz = 330 * 2 ** Math.min(1, t / 0.16) * (1 + 0.03 * sine(14 * t));
      phase += hz / SAMPLE_RATE;
      v = 0.8 * sine(phase) * pluck(t, 0.004, 11);
    } else if (name === 'ribbon') {
      // The tie: a leafy swish that swells and fades, then two quick bell notes as the knot pulls tight.
      const swish = Math.sin(Math.PI * Math.min(1, t / 0.22)) ** 2 * (t < 0.22 ? 1 : 0);
      v = 0.35 * dust(0.35) * swish + 0.5 * bell(t - 0.16, 1174.66, 9) + 0.5 * bell(t - 0.25, 1567.98, 7);
    } else if (name === 'rio') {
      // Rio's call: two bright chirps, each falling as it goes.
      for (const [start, top] of [[0, 1500], [0.17, 1300]] as const) {
        const u = t - start;
        if (u < 0 || u > 0.16) continue;
        const hz = top - 420 * (u / 0.16);
        v += 0.6 * (sine(hz * u) + 0.2 * sine(2 * hz * u)) * Math.sin(Math.PI * (u / 0.16));
      }
    } else {
      // The picnic cheer: C5 E5 G5 C6 rising on bells, with a sparkle of high noise over the last note.
      const notes = [523.25, 659.26, 783.99, 1046.5];
      notes.forEach((hz, k) => { v += 0.42 * bell(t - k * 0.11, hz, k === notes.length - 1 ? 3 : 6); });
      v += 0.12 * dust(0.9) * pluck(t - 0.33, 0.05, 5);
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
export function clipWav(name: OrderClip): Uint8Array {
  const samples = renderClip(name), bytes = new Uint8Array(44 + samples.length * 2), view = new DataView(bytes.buffer);
  const text = (at: number, s: string) => { for (let i = 0; i < s.length; i++) bytes[at + i] = s.charCodeAt(i); };
  text(0, 'RIFF'); view.setUint32(4, 36 + samples.length * 2, true); text(8, 'WAVE');
  text(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, SAMPLE_RATE, true); view.setUint32(28, SAMPLE_RATE * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  text(36, 'data'); view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) view.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), true);
  return bytes;
}
