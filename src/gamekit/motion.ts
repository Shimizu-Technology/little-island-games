import { clamp } from './draw2d';
/** Units: seconds, logical pixels, pixels/second. Positive y points down. */
export type JumpBody = { y: number; velocity: number };
export function stepJump(body: JumpBody, dt: number, upGravity = 900, downGravity = 1600, floor = 0) {
  'worklet';
  // Substeps keep ascent/apex/floor stable at both 60 and 120 Hz (and after stalls).
  let remaining = clamp(dt, 0, .1);
  while (remaining > 0) {
    const h = Math.min(remaining, 1 / 240);
    const gravity = body.velocity < 0 ? upGravity : downGravity;
    body.y += body.velocity * h + .5 * gravity * h * h;
    body.velocity += gravity * h;
    if (body.y >= floor) { body.y = floor; body.velocity = 0; }
    remaining -= h;
  }
}
/** Immediate upward snap, brief hold, eased accelerating nosedive, in radians. */
export function flappyPitch(secondsSinceFlap: number, hold = .11, dive = .48) {
  'worklet';
  const t = clamp((secondsSinceFlap - hold) / Math.max(.001, dive), 0, 1);
  return -.42 + 1.8 * t * t;
}
export type Spring = { value: number; velocity: number };
export function stepSpring(s: Spring, target: number, dt: number, frequency = 4, damping = .8) {
  'worklet';
  let remaining = clamp(dt, 0, .1);
  const omega = 2 * Math.PI * frequency;
  while (remaining > 0) {
    const h = Math.min(remaining, 1 / 240);
    s.velocity += ((target - s.value) * omega * omega - 2 * damping * omega * s.velocity) * h;
    s.value += s.velocity * h;
    remaining -= h;
  }
}
export type Hitstop = { remaining: number };
export function triggerHitstop(timer: Hitstop, seconds = .05) {
  'worklet';
  timer.remaining = Math.max(timer.remaining, clamp(seconds, 0, .25));
}
/** Returns the part of dt available to simulation after the frozen interval. */
export function stepHitstop(timer: Hitstop, dt: number) {
  'worklet';
  const elapsed = Math.max(0, dt), frozen = Math.min(timer.remaining, elapsed);
  timer.remaining = Math.max(0, timer.remaining - elapsed);
  return elapsed - frozen;
}
export type Shake = { remaining: number; duration: number; strength: number; x: number; y: number };
export function triggerShake(s: Shake, strength = 5, duration = .25) {
  'worklet';
  s.duration = Math.max(.001, duration); s.remaining = s.duration; s.strength = Math.max(0, strength);
}
export function stepShake(s: Shake, dt: number, reduceMotion = false) {
  'worklet';
  s.remaining = Math.max(0, s.remaining - Math.max(0, dt));
  const envelope = reduceMotion || s.remaining === 0 ? 0 : (s.remaining / s.duration) ** 2 * s.strength;
  const elapsed = s.duration - s.remaining;
  s.x = envelope === 0 ? 0 : Math.sin(elapsed * 113) * envelope;
  s.y = envelope === 0 ? 0 : Math.sin(elapsed * 157 + .7) * envelope;
}
