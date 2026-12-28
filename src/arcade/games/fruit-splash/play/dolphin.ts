/**
 * Flip, the wild spinner dolphin, as drawn (splash p1.15; spec-fruit-splash "Flip", "Controls and access"; design note
 * §3, `SplashFrame.flip`). Not to be confused with the 180° screen flip (play/flip.ts, useFlip.ts, `SplashRun.flip`).
 *
 * Pure and drawing only: Flip is never an engine object, so no cut can reach him and nothing in the round depends on
 * him. His pose is worked out from what the round already shows (the latest toss, the big splashes, the round's end) and
 * the board's clock, so swapping him out changes no round: one touch script on the real board, with Flip drawn and
 * with him removed, gives identical engine results, scores, `onEnd` and `onResult` (tests/splash-flip-swap.test.tsx).
 *
 * - **Out in the waves:** his middle is `FLIP_Z` behind the launch plane, and no point of him ever comes nearer than
 *   `DEPTH.flip`, behind the halves' plane and so behind every whole fruit and puffer fish: with the depth test, he can
 *   never cover one (design note §3). He is never nearer the shore than the fruit.
 * - **Each toss:** as a toss leaves the water he leaps up behind it, nose up to nose down, rocking once along his body.
 * - **A big splash:** he leaps high and rocks twice, for the `bigSplash` event's first second (frame.ts, CHEER_SECONDS).
 * - **The right way up** (splash p1.21): he never spins belly-up. Each rock turns his back toward the viewer, no more than
 *   `LEAN`, and back, so his eye and smile read the right way up through the whole leap and his belly never faces the
 *   viewer (tests/splash-flip-face.test.ts).
 * - **The round's end:** he leaps once to cheer through the end beat (endBeat.ts, splash p1.21), and dives on under the
 *   water before the beat ends, so the card never opens on him half out of the water (splash p1.23). With no end beat
 *   given (a lesson's round) he leaps again and again.
 * - **Between tosses** he rests in the waves, his back, eye and fin above the water, bobbing gently, so even the first
 *   frame of a round or a "Show me" lesson pictures him (splash p1.20).
 * - **Seen at each toss:** his leap clears the water fast (`rise`), so his back and fin show from the toss's first
 *   moments, readable on a 390 pt screen (tests/splash-trial-polish.test.ts).
 * - **Reduce Motion:** he stays still in the waves between tosses (no bob, no rock), and through the round's end he rests
 *   in the waves the same way, never held in a leap or a dive (splash p1.23). His leap with each toss and his cheer still show, since they are what he does.
 * - He never looks upset: one smiling face, whatever happens. A sliced puffer fish changes nothing about him.
 */
import type { SplashState } from '../splash/engine';
import { TICKS_PER_SECOND } from '../splash/tuning';
import { CAMERA_DISTANCE } from '../three/camera';

/** Flip's middle, in H behind the launch plane, out in the waves. */
export const FLIP_Z = -1.2;
/** His length nose to flukes, in H in the world (about 0.32 H as drawn, from out there). */
export const FLIP_LENGTH = 0.38;
/** His leap with each toss, his cheer and his end-of-round leaps: how long each lasts (s) and how high it rises (H above the water). */
export const LEAP_SECONDS = 1.1, LEAP_HEIGHT = 0.32, CHEER_LEAP_SECONDS = 1, CHEER_HEIGHT = 0.5, END_SECONDS = 1.6;
/** Where he rests between tosses: his middle this high above the water's surface, so his back, eye and fin show. */
export const REST_Y = 0.008;
/**
 * The round's end beat (splash p1.23): his one cheering leap lasts `END_LEAP_SECONDS`, then he carries on down, nose
 * first, and is wholly under the water by `END_UNDER_SECONDS`, where he stays until the card. Both are inside the
 * beat (endBeat.ts), so the card's entry starts only once he is under.
 */
export const END_LEAP_SECONDS = 0.85, END_UNDER_SECONDS = 1;
/** His middle once he is under: a whole length below the surface, so no part of him shows, at any pitch. */
export const UNDER_Y = -FLIP_LENGTH;
/** How far nose down he is as a leap comes back into the water. */
const DIVE_PITCH = -1.1;

export type DolphinPose = 'rest' | 'flip' | 'cheer' | 'end';
/**
 * Flip as drawn: his middle in the world (H; y up from the water's surface at his depth, which hides what is below it),
 * his pitch (nose up is positive, about the screen's axis), his roll (along his body), and what he is doing.
 */
export type Dolphin = { readonly x: number; readonly y: number; readonly z: number; readonly pitch: number; readonly roll: number; readonly pose: DolphinPose };

/** How much nearer a thing at Flip's depth must stand to be drawn at a lagoon x: world x = drawn x × this. */
const AT_FLIP = (CAMERA_DISTANCE - FLIP_Z) / CAMERA_DISTANCE;
const TAU = Math.PI * 2;

/** Where the latest toss left the water (drawn, in lagoon units) and the tick its first object left; null before the first toss. */
function latestToss(s: SplashState): { x: number; launch: number } | null {
  if (!s.toss.length) return null;
  let x = 0, launch = Infinity;
  for (const o of s.toss) { x += o.x0; launch = Math.min(launch, o.launch); }
  return { x: x / s.toss.length, launch };
}

/**
 * How high a leap is at `u` (0 to 1), as a share of its height: up to the top at the middle and back, rising faster
 * than a plain arch at the start and falling faster at the end, so he is out of the water almost as the toss leaves.
 */
export const rise = (u: number) => Math.sin(Math.PI * Math.min(1, Math.max(0, u))) ** 0.6;

/** How far each rock turns his back toward the viewer, in radians (about 30°): his face still reads, the right way up. */
export const LEAN = 0.52;
/** A leap that rises `height` and comes back, `u` from 0 to 1, nose up to nose down, rocking `rocks` times. */
const leap = (x: number, u: number, height: number, rocks: number, pose: DolphinPose): Dolphin => ({
  x, y: REST_Y + height * rise(u), z: FLIP_Z, pitch: -DIVE_PITCH * (1 - 2 * u), roll: LEAN * Math.sin(Math.PI * rocks * Math.min(1, Math.max(0, u))) ** 2, pose,
});

/** Still in the waves, his back, eye and fin above the water: Reduce Motion's rest. */
const resting = (x: number): Dolphin => ({ x, y: REST_Y, z: FLIP_Z, pitch: 0, roll: 0, pose: 'rest' });

/**
 * Flip on this tick. `clock` is the board's own seconds of play (it runs while the round plays and at its end, and
 * stops while held); `cheer` is the age in seconds of the newest big splash still cheered, or null; `afterEnd` is the
 * seconds of the round's end beat drawn so far, when the round has one.
 */
export function dolphinAt(s: SplashState, clock: number, cheer: number | null, reduced: boolean, afterEnd?: number): Dolphin {
  const toss = latestToss(s), x = (toss?.x ?? 0) * AT_FLIP;
  if (s.phase === 'done') {
    // Under Reduce Motion he rests in the waves, still, as between tosses: never held mid-leap or mid-dive.
    if (reduced) return resting(x);
    if (afterEnd === undefined) return leap(x, (clock % END_SECONDS) / END_SECONDS, CHEER_HEIGHT, 1, 'end');
    if (afterEnd < END_LEAP_SECONDS) return leap(x, Math.max(0, afterEnd) / END_LEAP_SECONDS, CHEER_HEIGHT, 1, 'end');
    // Back in the water nose down: on down along his dive until he is wholly under, then still there.
    const k = Math.min(1, (afterEnd - END_LEAP_SECONDS) / (END_UNDER_SECONDS - END_LEAP_SECONDS));
    return { x, y: REST_Y + (UNDER_Y - REST_Y) * k, z: FLIP_Z, pitch: DIVE_PITCH, roll: 0, pose: 'end' };
  }
  if (cheer !== null && cheer >= 0 && cheer < CHEER_LEAP_SECONDS) return leap(x, cheer / CHEER_LEAP_SECONDS, CHEER_HEIGHT, 2, 'cheer');
  if (toss) {
    const t = (s.tick - toss.launch) / TICKS_PER_SECOND;
    if (t >= 0 && t < LEAP_SECONDS) return leap(x, t / LEAP_SECONDS, LEAP_HEIGHT, 1, 'flip');
  }
  if (reduced) return resting(x);
  return { x, y: REST_Y + 0.012 * Math.sin((TAU * clock) / 2.6), z: FLIP_Z, pitch: 0.06 * Math.sin((TAU * clock) / 3.1), roll: 0, pose: 'rest' };
}
