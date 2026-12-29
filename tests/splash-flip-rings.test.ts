/**
 * splash p1.25: Flip makes a small ring of spray where he leaves the water and where he goes back in, the ring a missed
 * fruit makes (play/flipRings.ts, three/LagoonWorld.ts `placeSpray`). Drawing only: no rule, score or save changes.
 *
 * Real rounds, played by the planning bot at 60 frames a second and on through the end beat to the card: W1-4 (with
 * its pairs, so Flip cheers big splashes too) and a minute of Free Play ended with Finish.
 * - **A ring at each exit and entry.** Every frame where his pose takes him up out of the water (his middle rises past
 *   `OUT` above his resting height) has one of his rings just begun, and every frame where he comes back down has one
 *   begun then or on the next frame.
 * - **None under Reduce Motion,** in the frame or in the world.
 * - **None on the frame before the card:** every ring has settled by then, with `FLIP_RING_CLEAR` to spare.
 * - **Never over a fruit.** Each ring frame is drawn through the real 3D lagoon on a phone: every ring stands at his
 *   depth, behind the halves' plane, on the depth-tested spray material in the first pass; and rasterised on screen, no
 *   sample of a ring inside a whole fruit's or puffer fish's drawn circle (its outline included) is nearer than that
 *   object's front there, so none is ever drawn over one. How many ring samples fall behind a fruit is printed.
 *
 * - **Soft under the evening skies** (round 2: the lead's look found the night entry ring the brightest thing on the
 *   water for half a second). Drawn through the real lagoon under each sky, his ring's colour as it leaves the screen
 *   (its instance colour × the spray's own, laid at the spray's opacity on the water at its depth): by day the missed
 *   fruit's ring exactly; at sunset and night nearer the water than that white ring would be, never lighter
 *   (relative luminance) than the lightest of Flip's own colours under that sky, and still at least `RING_SEEN`
 *   contrast with the water. A missed fruit's ring (round 2, the lead's second look) takes the same colour and meets
 *   the same rules on the water where it stands.
 *
 * Planted faults (each fails here): the Reduce Motion gate dropped; the end beat's last ring at its full length; the
 * rings drawn on the launch plane, where whole fruit fly; Flip's night ring left white; a missed fruit's night ring
 * left white.
 */
import { Color, Matrix4, MeshBasicMaterial, Vector3, type InstancedMesh } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { defaultLook } from '../src/islander/look';
import { REST_Y } from '../src/arcade/games/fruit-splash/play/dolphin';
import { endBeatSeconds } from '../src/arcade/games/fruit-splash/play/endBeat';
import { FLIP_RING_CLEAR, FLIP_RING_SECONDS, FLIP_RING_Z, flipRings, type FlipRing } from '../src/arcade/games/fruit-splash/play/flipRings';
import { DEPTH, splashFrame, type SplashFrame } from '../src/arcade/games/fruit-splash/play/frame';
import { lagoonToScreen, splashView } from '../src/arcade/games/fruit-splash/play/view';
import { playFrom, playRound } from '../src/arcade/games/fruit-splash/splash/bot';
import { createSplash, type SplashState } from '../src/arcade/games/fruit-splash/splash/engine';
import { splashLevel } from '../src/arcade/games/fruit-splash/splash/levels';
import { TICKS_PER_SECOND } from '../src/arcade/games/fruit-splash/splash/tuning';
import { LagoonWorld, WHOLE_SLOTS } from '../src/arcade/games/fruit-splash/three/LagoonWorld';
import { FLIP_COLOURS, INK } from '../src/arcade/games/fruit-splash/three/pieces';
import { LAGOON_SKIES, stepAt } from '../src/arcade/games/fruit-splash/three/sky';
import { timesOfDay } from '../src/home/atmosphere';
import { contrast, laid, luminance, rgb, type Rgb } from './helpers/crossing-colour';
import { toScreen, worldPoints } from './helpers/splash-3d';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const DT = 1 / 60, view = splashView(844, 390);
/** Out of the water: his middle this far above his resting height (H). A ring begun within `FRESH` s counts. */
const OUT = 0.02, FRESH = 2.5 / 60;
/**
 * The least contrast a ring keeps with the water behind it at sunset and night. A missed fruit's ring stands on the
 * shallow, lighter water near the shore, where even by day (white, as since splash p1.14) it keeps 1.97:1; at sunset,
 * in the round 2 colour, 1.64:1 (round 2 had 1.8 for Flip's ring alone, on deeper water).
 */
const RING_SEEN = 1.6;
type Rings = (s: SplashState, clock: number, reduced: boolean, afterEnd?: number) => FlipRing[];
type Shown = { at: string; frame: SplashFrame; card: boolean };

/** A round's frames as the board draws them: every 60th of a second of play, then the end beat up to the card's frame. */
function frames(which: 'w1-4' | 'free', reduced: boolean, rings: Rings = flipRings): Shown[] {
  const out: Shown[] = [], states: SplashState[] = [];
  const run = which === 'free' ? playFrom(createSplash('endless', 3, false), { until: 60 * TICKS_PER_SECOND, watch: s => states.push(s) })
    : playRound(splashLevel('w1-4'), splashLevel('w1-4').seeds[0], false, { watch: s => states.push(s) });
  const with_ = (s: SplashState, clock: number, after?: number) => {
    const f = splashFrame(s, view, clock, reduced, [], undefined, after);
    return { ...f, flipRings: rings(s, clock, reduced, after) };
  };
  for (const s of states) out.push({ at: `tick ${s.tick}`, frame: with_(s, s.tick / TICKS_PER_SECOND), card: false });
  const end = run.state, beat = endBeatSeconds(reduced, end), clock = end.tick / TICKS_PER_SECOND;
  for (let k = 1; k * DT < beat + DT; k++) {
    const after = Math.min(beat, k * DT);
    out.push({ at: `end beat ${after.toFixed(3)} s`, frame: with_(end, clock + after, after), card: after >= beat });
  }
  return out;
}

/** Each frame where his pose takes him up out of the water or back down, and whether one of his rings has just begun. */
function crossings(fs: Shown[]) {
  const missing: string[] = [];
  let exits = 0, entries = 0;
  const fresh = (f: SplashFrame) => f.flipRings.some(r => r.age <= FRESH && Math.abs(r.x - f.flip.x) < 1e-9);
  for (let i = 1; i < fs.length; i++) {
    const was = fs[i - 1].frame.flip.y > REST_Y + OUT, is = fs[i].frame.flip.y > REST_Y + OUT;
    if (!was && is) { exits++; if (!fresh(fs[i].frame)) missing.push(`out at ${fs[i].at}`); }
    if (was && !is) { entries++; if (!fresh(fs[i].frame) && !(fs[i + 1] && fresh(fs[i + 1].frame))) missing.push(`in at ${fs[i].at}`); }
  }
  return { exits, entries, missing };
}

/**
 * Every ring frame through the real lagoon: rings drawn at his depth on the depth-tested spray in the first pass, and on
 * screen no ring sample inside a whole object's drawn circle nearer than its front. `over` counts samples drawn over one.
 */
function overFruit(fs: Shown[]) {
  const world = new LagoonWorld(defaultLook), H = view.H;
  let ringFrames = 0, behind = 0, over = 0;
  const wrong: string[] = [];
  for (const { at, frame } of fs) {
    if (!frame.flipRings.length) continue;
    ringFrames++;
    world.update(frame);
    const spray: InstancedMesh = world.spray, from = Math.min(frame.splashes.length, WHOLE_SLOTS);
    if (!spray.material || (spray.material as { depthTest: boolean }).depthTest !== true || !spray.layers.isEnabled(0)) wrong.push(`${at}: the spray is not depth-tested in the first pass`);
    const circles = frame.objects.map(o => ({ c: lagoonToScreen(view, o.x, o.y), r: o.r * (1 + INK) * H, front: o.r }));
    for (let i = from; i < spray.count; i++) {
      const pts = worldPoints(spray, i);
      const z = Math.max(...pts.map(p => p.z));
      if (z > DEPTH.halves - 0.1) wrong.push(`${at}: a ring at z ${z.toFixed(3)}, not behind the halves`);
      for (let t = 0; t + 2 < pts.length; t += 3) {
        const tri = [pts[t], pts[t + 1], pts[t + 2]];
        // Samples across the triangle (its corners and a grid between them): where it is on screen and how near.
        for (let a = 0; a <= 6; a++) for (let b = 0; a + b <= 6; b++) {
          const p = new Vector3().addScaledVector(tri[0], 1 - (a + b) / 6).addScaledVector(tri[1], a / 6).addScaledVector(tri[2], b / 6), q = toScreen(world, view, p);
          for (const o of circles) {
            if (Math.hypot(q.x - o.c.x, q.y - o.c.y) > o.r) continue;
            // The object's front at this point is no farther back than its rear (z ≥ −r): nearer than the ring, which hides behind it.
            if (p.z >= -o.front) over++; else behind++;
          }
        }
      }
    }
  }
  world.dispose();
  return { ringFrames, behind, over, wrong };
}

type SkyId = (typeof timesOfDay)[number];
const times = (a: Rgb, b: Rgb): Rgb => [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
/**
 * His ring and a missed fruit's under `sky`, as they leave the screen, drawn through the real lagoon on a W1-4 frame
 * of his ring with a missed fruit's ring added; `tint` replaces his ring's colour after the sky is set (a planted fault).
 */
function ringColours(sky: SkyId, tint?: string) {
  // The bot misses nothing in W1-4, so a missed fruit's ring is added to one of his ring frames as the board draws one.
  const shown = frames('w1-4', false).find(f => f.frame.flipRings.length)!;
  const world = new LagoonWorld(defaultLook), frame: SplashFrame = { ...shown.frame, sky, splashes: [{ x: 0.3, age: 0.3 }] };
  world.update(frame);
  if (tint) { world.ringTint.set(tint); world.update(frame); }
  const spray: InstancedMesh = world.spray, mat = spray.material as MeshBasicMaterial, vc = spray.geometry.getAttribute('color');
  const own: Rgb = times([vc.getX(0), vc.getY(0), vc.getZ(0)], [mat.color.r, mat.color.g, mat.color.b]), at = (i: number) => { const c = new Color(); spray.getColorAt(i, c); return [c.r, c.g, c.b] as Rgb; };
  const flip = Math.max(...[FLIP_COLOURS.back, FLIP_COLOURS.flank, FLIP_COLOURS.belly].map(c => luminance(times(rgb(c), rgb(LAGOON_SKIES[sky].flip)))));
  // Each ring on the water at its own depth: Flip's at FLIP_RING_Z, a missed fruit's at the whole objects' depth.
  const ring = (who: string, slot: number, z: number): Ring => {
    const water = rgb(stepAt(LAGOON_SKIES[sky].water, -z)), tint = at(slot);
    return { who, tint, water, ring: laid(times(own, tint), water, mat.opacity), white: laid(own, water, mat.opacity), flip };
  };
  const out = [ring('a missed fruit\'s ring', 0, DEPTH.whole), ring('Flip\'s ring', Math.min(frame.splashes.length, WHOLE_SLOTS), FLIP_RING_Z)];
  world.dispose();
  return out;
}
type Ring = { who: string; tint: Rgb; water: Rgb; ring: Rgb; white: Rgb; flip: number };
const far = (a: Rgb, b: Rgb) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** What is wrong with the rings under `sky`, or nothing. */
function ringFaults(sky: SkyId, rings: Ring[]) {
  const out: string[] = [];
  for (const got of rings) {
    const tag = `${sky}, ${got.who}`;
    if (sky === 'day') { if (got.tint.some(v => Math.abs(v - 1) > 1e-6)) out.push(`${tag}: not the spray's own white`); continue; }
    if (!(far(got.ring, got.water) < far(got.white, got.water))) out.push(`${tag}: not toward the water`);
    if (luminance(got.ring) > got.flip) out.push(`${tag}: lighter than Flip (${luminance(got.ring).toFixed(3)} > ${got.flip.toFixed(3)})`);
    if (contrast(got.ring, got.water) < RING_SEEN) out.push(`${tag}: ${contrast(got.ring, got.water).toFixed(2)}:1 with the water`);
  }
  return out;
}

describe('Flip\'s rings', () => {
  it('are soft under the evening skies, his and a missed fruit\'s: white by day, at sunset and night toward the water, never lighter than Flip', () => {
    const faults: string[] = [];
    for (const sky of timesOfDay) {
      for (const got of ringColours(sky)) console.log(`${sky}, ${got.who}: luminance ${luminance(got.ring).toFixed(3)} (white ${luminance(got.white).toFixed(3)}, Flip's lightest ${got.flip.toFixed(3)}), ${contrast(got.ring, got.water).toFixed(2)}:1 with the water`);
      faults.push(...ringFaults(sky, ringColours(sky)));
    }
    expect(faults).toEqual([]);
  });

  it('planted fault: Flip\'s night ring left white is lighter than Flip', () => {
    const faults = ringFaults('night', ringColours('night', '#FFFFFF'));
    expect(faults.some(f => f.includes('Flip\'s ring'))).toBe(true);
  });

  it('planted fault: a missed fruit\'s night ring left white is lighter than Flip', () => {
    const world = LagoonWorld.prototype as unknown as { placeSpray: (f: SplashFrame) => void };
    const real = world.placeSpray;
    world.placeSpray = function (this: LagoonWorld, f: SplashFrame) {
      real.call(this, f);
      for (let i = 0; i < Math.min(f.splashes.length, WHOLE_SLOTS); i++) this.spray.setColorAt(i, new Color('#FFFFFF'));
    };
    try {
      const faults = ringFaults('night', ringColours('night'));
      console.log('a missed fruit\'s ring left white:', faults);
      expect(faults.some(f => f.includes('a missed fruit\'s ring'))).toBe(true);
      expect(faults.some(f => f.includes('Flip\'s ring'))).toBe(false);
    } finally { world.placeSpray = real; }
  });

  for (const which of ['w1-4', 'free'] as const) {
    it(`${which}: a ring at each time he leaves the water and goes back in`, () => {
      const got = crossings(frames(which, false));
      console.log(`${which}: ${got.exits} times out of the water, ${got.entries} back in; missing rings: ${got.missing.length}`);
      expect(got.exits).toBeGreaterThan(which === 'w1-4' ? 20 : 15);
      expect(got.entries).toBeGreaterThan(which === 'w1-4' ? 20 : 15);
      expect(got.missing).toEqual([]);
    });

    it(`${which}: none under Reduce Motion, in the frame or the lagoon`, () => {
      const fs = frames(which, true), world = new LagoonWorld(defaultLook);
      let drawn = 0;
      for (const { frame } of fs.filter((_, i) => i % 10 === 0)) { world.update(frame); drawn += Math.max(0, world.spray.count - Math.min(frame.splashes.length, WHOLE_SLOTS)); }
      world.dispose();
      expect(fs.filter(f => f.frame.flipRings.length).map(f => f.at)).toEqual([]);
      expect(drawn).toBe(0);
    });

    it(`${which}: every ring has settled before the card`, () => {
      const fs = frames(which, false), card = fs.findIndex(f => f.card), before = fs[card - 1];
      console.log(`${which}: the card on ${fs[card].at}; the frame before, ${before.at}, has ${before.frame.flipRings.length} rings`);
      expect(card).toBeGreaterThan(0);
      expect(before.frame.flipRings).toEqual([]);
      // With room to spare: nothing in the last FLIP_RING_CLEAR before the card either, and every ring ends inside its life.
      expect(fs.slice(card - Math.floor(FLIP_RING_CLEAR / DT) + 1, card + 1).flatMap(f => f.frame.flipRings)).toEqual([]);
      for (const f of fs) for (const r of f.frame.flipRings) { expect(r.age).toBeLessThan(r.life); expect(r.life).toBeLessThanOrEqual(FLIP_RING_SECONDS); }
    });

    it(`${which}: never drawn over a fruit or a puffer fish`, () => {
      const got = overFruit(frames(which, false));
      console.log(`${which}: ${got.ringFrames} ring frames; ring samples inside a whole object's circle: ${got.behind} behind it, ${got.over} over it`);
      expect(got.ringFrames).toBeGreaterThan(100);
      expect(got.wrong).toEqual([]);
      expect(got.over).toBe(0);
      expect(FLIP_RING_Z).toBeLessThan(DEPTH.flip);
    });
  }

  it('planted fault: the Reduce Motion gate dropped draws rings under Reduce Motion', () => {
    const fs = frames('w1-4', true, (s, c, _r, a) => flipRings(s, c, false, a));
    expect(fs.filter(f => f.frame.flipRings.length).length).toBeGreaterThan(0);
  });

  it('planted fault: the end beat\'s last ring at its full length is still drawn before the card', () => {
    const fs = frames('w1-4', false, (s, c, r, a) => flipRings(s, c, r, a, FLIP_RING_SECONDS));
    const card = fs.findIndex(f => f.card);
    expect(fs[card - 1].frame.flipRings.length).toBeGreaterThan(0);
  });

  it('planted fault: rings on the launch plane are drawn over fruit', () => {
    const world = LagoonWorld.prototype as unknown as { placeSpray: (f: SplashFrame) => void };
    const real = world.placeSpray;
    world.placeSpray = function (this: LagoonWorld, f: SplashFrame) {
      real.call(this, f);
      for (let i = Math.min(f.splashes.length, WHOLE_SLOTS); i < this.spray.count; i++) {
        const m = new Matrix4();
        this.spray.getMatrixAt(i, m);
        m.elements[14] = 0.12;
        this.spray.setMatrixAt(i, m);
      }
    };
    try {
      const got = overFruit(frames('w1-4', false));
      expect(got.over + got.wrong.length).toBeGreaterThan(0);
    } finally { world.placeSpray = real; }
  });
});
