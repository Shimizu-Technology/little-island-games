import { burst, createParticlePool, stepParticles, type ParticlePool } from '../../../gamekit/particles';
import { stepHitstop, stepShake, triggerHitstop, triggerShake, type Hitstop, type Shake } from '../../../gamekit/motion';
import { crabLearning, crabPosition, crabStep, crabTransition, waterLane, type CrabInput, type CrabState } from './engine';
import { crabCameraStep, type CrabCamera } from './camera';
import { createCrabScene, type CrabScene } from './canvasScene';
import type { Direction } from '../grid/rules';

export type CrabCue = { key: string; combo?: number };
export type Ripple = { x: number; y: number; age: number; splash: boolean };
export type CrabRuntime = {
  state: CrabState; accumulator: number; clock: number; pressed: boolean;
  landing: number; facing: Direction; streak: number; cues: CrabCue[];
  crash: { x: number; y: number; age: number; splash: boolean };
  ripples: Ripple[]; rippleCursor: number; particles: ParticlePool;
  hitstop: Hitstop; shake: Shake; camera: CrabCamera; homes: number[]; scene: CrabScene; terminalAge: number;
};
export const CRAB_FIXED_STEP = 1 / 120;
export function createCrabRuntime(state: CrabState): CrabRuntime {
  'worklet';
  return {
    state, accumulator: 0, clock: 0, pressed: false, landing: 1, facing: 'up', streak: 0, cues: [],
    crash: { x: 4, y: 10, age: 1, splash: false },
    ripples: Array.from({ length: 8 }, () => ({ x: 0, y: 0, age: 1, splash: false })), rippleCursor: 0,
    particles: createParticlePool(80, state.seed), hitstop: { remaining: 0 },
    shake: { remaining: 0, duration: 1, strength: 0, x: 0, y: 0 },
    camera: { x: state.x, y: state.y, vx: 0, vy: 0 }, homes: [], scene: createCrabScene(state), terminalAge: 0,
  };
}
function ripple(r: CrabRuntime, x: number, y: number, splash: boolean) {
  'worklet';
  r.ripples[r.rippleCursor] = { x, y, age: 0, splash };
  r.rippleCursor = (r.rippleCursor + 1) % r.ripples.length;
}
/** One observer for direct input, buffered launches, landings and rule outcomes. */
function observe(r: CrabRuntime, before: CrabState, next: CrabState, reduced: boolean) {
  'worklet';
  const launched = next.hop && next.hops > before.hops;
  if (launched && next.hop) {
    r.facing = next.hop.toX < next.hop.fromX ? 'left' : next.hop.toX > next.hop.fromX ? 'right' : next.hop.toY > next.hop.fromY ? 'down' : 'up';
    r.cues.push({ key: 'crab-hop' });
  }
  if (next.lives.hit > before.lives.hit) {
    const splash = next.impact.kind === 'splash';
    r.streak = 0;
    r.crash = { x: next.impact.x, y: next.impact.y, age: 0, splash };
    r.cues.push({ key: splash ? 'crab-splash' : 'bonk' });
    triggerHitstop(r.hitstop, .06);
    triggerShake(r.shake, splash ? 3 : 6, .28);
    if (splash) ripple(r, next.impact.x, next.impact.y, true);
    if (!reduced) {
      // Particles live in projected unit-space; the draw pass scales them to the viewport.
      burst(r.particles, splash ? 'splash' : 'debris', 0, 0, 24, splash ? '#D5FFF2' : '#FFE5AB');
      for (const p of r.particles.particles) if (p.life === p.duration) {
        p.x = next.impact.x; p.y = next.impact.y;
        p.vx /= 60; p.vy /= 60; p.gravity /= 60; p.radius /= 60;
      }
    }
  } else if (before.hop && (!next.hop || launched)) {
    r.landing = 0;
    const x = before.hop.toX, y = before.hop.toY;
    if (r.scene.lanes.some(l => l.row === y && waterLane(l))) ripple(r, x, y, false);
    if (y < before.hop.fromY) {
      r.streak++;
      if (r.streak > 1) r.cues.push({ key: 'crab-hop', combo: r.streak - 2 });
    } else r.streak = 0;
  }
  if (next.crossed > before.crossed) {
    r.cues.push({ key: 'crab-goal' });
    const slot = [1, 4, 7].reduce((best, x) => Math.abs(next.impact.x - x) < Math.abs(next.impact.x - best) ? x : best, 1);
    r.homes = [...(before.crossed % 3 === 0 ? [] : r.homes), slot];
  }
  if (crabLearning(next) && next.bumps > before.bumps) r.cues.push({ key: 'shell-0' });
  r.state = next;
}
export function crabInput(r: CrabRuntime, input: CrabInput, reduced = false) {
  'worklet';
  observe(r, r.state, crabTransition(r.state, input), reduced);
}
/** One visibility boundary for the actor, pose and camera; never expires on a fatal hit. */
export function crabCrashVisible(r: CrabRuntime) {
  'worklet';
  return r.state.phase === 'rest' || (r.crash.age < 1 && r.state.respawn > 0);
}
export function crabFrameSettled(r: CrabRuntime) {
  'worklet';
  return r.state.phase !== 'play' && r.terminalAge >= .8;
}
export function advanceCrabFrame(r: CrabRuntime, elapsed: number, reduced = false) {
  'worklet';
  const dt = Math.max(0, Math.min(.05, elapsed));
  r.clock += dt;
  r.landing = Math.min(1, r.landing + dt / .18);
  r.crash.age = Math.min(1, r.crash.age + dt / .42);
  for (const ring of r.ripples) ring.age = Math.min(1, ring.age + dt / .65);
  stepParticles(r.particles, dt);
  stepShake(r.shake, dt, reduced);
  r.accumulator += stepHitstop(r.hitstop, dt);
  while (r.accumulator + 1e-9 >= CRAB_FIXED_STEP) {
    r.accumulator = Math.max(0, r.accumulator - CRAB_FIXED_STEP);
    const before = r.state;
    observe(r, before, crabStep(before, { type: 'tick' }, CRAB_FIXED_STEP), reduced);
    // Do not consume the rest of this frame after a collision.
    if (r.hitstop.remaining > 0) { r.accumulator = 0; break; }
  }
  r.terminalAge = r.state.phase === 'play' ? 0 : r.terminalAge + dt;
  if (!crabCrashVisible(r)) {
    const p = crabPosition(r.state);
    // Respawn is a camera journey, not an instantaneous reset during the impact.
    crabCameraStep(r.camera, p.x, p.y, dt, reduced);
  } else {
    // Freeze the existing view through hitstop/impact. Fatal hits hold until handoff.
    r.camera.vx = 0; r.camera.vy = 0;
  }
  return r;
}
/** Upright squash/stretch is anchored at the feet, independent of the ground projection. */
export function crabShape(r: CrabRuntime, reduced = false) {
  'worklet';
  if (crabCrashVisible(r) && !r.crash.splash) return { x: 1.45, y: .28 };
  if (reduced) return { x: 1, y: 1 };
  if (r.pressed && !r.state.hop) return { x: 1.25, y: .65 };
  if (r.state.hop) {
    const t = r.state.hop.age / .12;
    return t < .28 ? { x: .82, y: 1.22 } : { x: 1.08, y: .91 };
  }
  const spring = Math.cos(r.landing * Math.PI * 3) * Math.exp(-r.landing * 6) * .25;
  return { x: 1 + spring, y: 1 - spring };
}
