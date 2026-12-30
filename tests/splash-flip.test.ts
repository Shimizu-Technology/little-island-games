/**
 * splash p1.15 (issue #483): Flip, the wild spinner dolphin, and the sleepy puffer fish's look (spec-fruit-splash
 * "Flip", "The sleepy puffer fish"; design note §3, `DEPTH` and `SplashFrame.flip`). Flip is drawing only: his pose comes
 * from what the round already shows (play/dolphin.ts), and the engine never sees him.
 *
 * - **Out in the waves:** every point of him, in every pose a real round gives him (level rounds and Free Play, Helper
 *   off and on, through big splashes and the round's end), is behind the halves' plane, and so behind every whole fruit
 *   and puffer fish; through the real camera on every view-seam device, wherever he and a fruit meet on screen, the
 *   fruit is nearer, so he never covers one. He is drawn behind the band, never nearer the shore than the fruit.
 * - **What he does:** he flips each toss up, cheers a big splash (the one `bigSplash` event) and the round's end.
 * - **Never cut, never upset, never touched, dressed or fed:** a swipe through him cuts nothing; a sliced puffer fish
 *   changes nothing about him; he is one smiling body, nothing is ever put on or near him, and a new look leaves him be.
 * - **Reduce Motion:** he stays still in the waves between tosses.
 * - **The puffer fish** looks sleepy whole; sliced, it puffs up grumpy where it was cut, behind every whole object, rolls
 *   back into the sea, and the board shows "−3" (the engine's own −3).
 *
 * Planted faults (each fails a test here): FLIP_Z at −0.2, in front of the halves' plane (the depth and camera tests);
 * Flip made sliceable by putting a puffer fish in the round where he is drawn (the cut test); a sliced puffer fish
 * making Flip duck under (the upset test); Flip bobbing under Reduce Motion (the still test); the puffed puffer fish
 * drawn at z = 0, or its depth set without its drawn scale (`at.scale`) (the behind test).
 */
import { Color, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { defaultLook } from '../src/islander/look';
import { DEPTH, PUFF_SECONDS, splashFrame } from '../src/arcade/games/fruit-splash/play/frame';
import { dolphinAt, FLIP_LENGTH, FLIP_REACH, FLIP_Z, LEAP_SECONDS, REST_Y } from '../src/arcade/games/fruit-splash/play/dolphin';
import { CAMERA_DISTANCE } from '../src/arcade/games/fruit-splash/three/camera';
import { hudOf } from '../src/arcade/games/fruit-splash/play/run';
import { screenToLagoon } from '../src/arcade/games/fruit-splash/play/view';
import { PUFFER_COST_WORDS } from '../src/arcade/games/fruit-splash/play/words';
import { LagoonWorld, PUFF_GROW, PUFF_SLOTS } from '../src/arcade/games/fruit-splash/three/LagoonWorld';
import { dolphinGeometry, FLIP_COLOURS, INK, PUFF_ROLL, puffedGeometry, pufferGeometry } from '../src/arcade/games/fruit-splash/three/pieces';
import { createSplash, splashReduce, type SplashState } from '../src/arcade/games/fruit-splash/splash/engine';
import { splashLevel } from '../src/arcade/games/fruit-splash/splash/levels';
import { BAND_HALF, PUFFER_COST, PUFFER_SIZE, TICKS_PER_SECOND } from '../src/arcade/games/fruit-splash/splash/tuning';
import { devices, viewOf } from './helpers/splash-devices';
import { LARGEST_R, whole, worldPoints } from './helpers/splash-3d';
import { down, fixed, move, runTo, tossesOf, up, withFruit } from './fixtures/splash';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const nearestOf = (pts: Vector3[]) => Math.max(...pts.map(p => p.z));
/** A big splash: two fruit cut in one swipe, the chain closing as the finger lifts. */
function bigSplash(s: SplashState): SplashState {
  s = withFruit(s, [{ x: -0.12, y: 0.5 }, { x: 0.12, y: 0.5 }]);
  s = splashReduce(s, down(1, -0.4, 0.5));
  s = splashReduce(s, move(1, 0.4, 0.5));
  return splashReduce(s, up(1));
}
/** A puffer fish in the air at (x, y), rising. */
function withPuffer(s: SplashState, x: number, y: number): SplashState {
  const next = withFruit(s, [{ x, y }], PUFFER_SIZE / 2), o = next.objects[next.objects.length - 1];
  return { ...next, objects: [...next.objects.slice(0, -1), { ...o, kind: 'puffer', look: 0 }] };
}
/** Every Flip a real round shows: level rounds and Free Play, Helper off and on, each frame 48 ticks apart, a big splash and its end included. */
function roundsOfFrames(every = 48) {
  const out: { s: SplashState; clock: number }[] = [];
  const rounds: [SplashState, number][] = [
    [createSplash(splashLevel('w1-8'), splashLevel('w1-8').seeds[2], false), 2 ** 30],
    [createSplash(splashLevel('w1-4'), splashLevel('w1-4').seeds[0], true), 2 ** 30],
    [createSplash('endless', 9, false), 70 * TICKS_PER_SECOND],
  ];
  for (const [s0, end] of rounds) {
    let s = runTo(s0, 0, fixed(1 / 60)), clock = 0;
    while (s.phase === 'play' && s.tick < end) {
      s = runTo(s, s.tick + every, fixed(1 / 60));
      clock += every / TICKS_PER_SECOND;
      if (s.tick % (every * 25) === 0) s = bigSplash(s);
      out.push({ s, clock });
    }
    if (s.phase === 'done') for (let k = 0; k < 8; k++) out.push({ s, clock: clock + k * 0.2 });
  }
  return out;
}

describe('Flip, out in the waves', () => {
  it('keeps every point of him behind the halves\' plane, behind every whole object, in every pose a real round gives him', () => {
    const world = new LagoonWorld(defaultLook), v = viewOf(devices[2]), poses = new Set<string>();
    let nearest = -Infinity, frames = 0;
    for (const reduced of [false, true]) for (const { s, clock } of roundsOfFrames()) {
      const f = splashFrame(s, v, clock, reduced);
      world.update(f);
      poses.add(f.flip.pose);
      const nearOf = nearestOf(worldPoints(world.flip));
      nearest = Math.max(nearest, nearOf);
      // Never nearer the shore than any whole object's rear.
      for (const o of f.objects) expect(nearOf, `${f.flip.pose}`).toBeLessThan(DEPTH.whole - o.r);
      frames++;
    }
    expect([...poses].sort()).toEqual(['cheer', 'end', 'flip', 'rest']);
    expect(nearest).toBeLessThanOrEqual(DEPTH.flip);
    expect(DEPTH.flip).toBeLessThan(DEPTH.halves);
    expect(nearest).toBeLessThan(DEPTH.halves - 0.7 * LARGEST_R);
    console.log('Flip: nearest point', nearest.toFixed(4), 'H, over', frames, 'frames; DEPTH.flip', DEPTH.flip, 'halves', DEPTH.halves);
    world.dispose();
  }, 120000);

  it('never covers a fruit or puffer fish anywhere on screen: through the real camera, on every view-seam device, the fruit is nearer wherever they meet', () => {
    const world = new LagoonWorld(defaultLook), report: Record<string, number> = {};
    const s0 = createSplash(splashLevel('w1-1'), splashLevel('w1-1').seeds[0], false);
    for (const d of devices) {
      const v = viewOf(d);
      let overlaps = 0;
      // Flip through a whole leap and cheer, and a fruit and a puffer fish at the band's corners, middle and edges.
      for (const u of [0, 0.2, 0.4, 0.5, 0.6, 0.8]) for (const [x, y] of [[-0.27, 0.15], [0.27, 0.15], [0, 0.35], [-0.27, 0.6], [0.27, 0.8], [0.05, 0.25]]) {
        const s = { ...s0, toss: [{ ...tossesOf(s0)[0], x0: x, launch: 0 }], tick: Math.round(u * LEAP_SECONDS * TICKS_PER_SECOND) };
        const f = splashFrame(s, v, 0, false);
        world.update({ ...f, objects: [whole(1, 0, x, y, LARGEST_R, 'fruit', 1), whole(2, 0, -x * 0.5, y + 0.1, PUFFER_SIZE / 2, 'puffer')] });
        world.scene.updateMatrixWorld(true);
        // Depth in the camera's own space: farther is more negative.
        const toView = world.camera.matrixWorldInverse, depth = (p: Vector3) => p.clone().applyMatrix4(toView).z;
        const flip = worldPoints(world.flip), fruitMeshes = [world.whole[0].lit, world.whole[0].ink, world.whole[1].lit, world.whole[1].ink];
        const flipNearest = Math.max(...flip.map(depth)), fruitFarthest = Math.min(...fruitMeshes.flatMap(m => worldPoints(m)).map(depth));
        expect(flipNearest, `${d.label} u ${u}`).toBeLessThan(fruitFarthest);
        // Where they meet on screen: Flip's and the fruit's drawn boxes overlap, and every fruit point is nearer there.
        const box = (pts: Vector3[]) => { const sp = pts.map(p => p.clone().project(world.camera)); return { x0: Math.min(...sp.map(p => p.x)), x1: Math.max(...sp.map(p => p.x)), y0: Math.min(...sp.map(p => p.y)), y1: Math.max(...sp.map(p => p.y)), z: Math.min(...sp.map(p => p.z)), zf: Math.max(...sp.map(p => p.z)) }; };
        const a = box(flip);
        for (const m of fruitMeshes) {
          const b = box(worldPoints(m));
          if (a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1) { overlaps++; expect(b.zf, d.label).toBeLessThan(a.z); }
        }
      }
      report[d.label] = overlaps;
    }
    console.log('Flip and a whole object meeting on screen, per device (each time the whole object was nearer):', report);
    expect(Object.values(report).every(n => n > 0)).toBe(true);
    world.dispose();
  }, 120000);

  it('is drawn behind the band, where the toss leaves the water, or as near it as his whole body fits on screen', () => {
    const world = new LagoonWorld(defaultLook);
    const s0 = createSplash(splashLevel('w1-1'), splashLevel('w1-1').seeds[0], false), first = tossesOf(s0)[0];
    for (const d of devices) {
      const v = viewOf(d);
      for (const x of [-BAND_HALF + 0.12, 0, BAND_HALF - 0.12]) {
        const s = { ...s0, toss: [{ ...first, x0: x, launch: 0 }], tick: Math.round(0.5 * LEAP_SECONDS * TICKS_PER_SECOND) };
        world.update(splashFrame(s, v, 0, false));
        world.flipRoot.updateMatrixWorld(true);
        const c = new Vector3().setFromMatrixPosition(world.flipRoot.matrixWorld).project(world.camera);
        const at = screenToLagoon(v, ((c.x + 1) / 2) * v.width, ((1 - c.y) / 2) * v.height);
        // Since splash p1.26 a toss near the band's edge on a narrow upright screen has him leap a little in from it, so
        // his flukes are never cut by the screen's edge (tests/splash-flip-glide.test.ts): there he stands at the edge of
        // his room, nearer the middle than the toss, and anywhere else exactly where it leaves the water.
        const R = FLIP_REACH * FLIP_LENGTH, k = (CAMERA_DISTANCE - FLIP_Z - R) / CAMERA_DISTANCE, AT = (CAMERA_DISTANCE - FLIP_Z) / CAMERA_DISTANCE;
        const lo = (v.camera.left * k + R) / AT, hi = (v.camera.right * k - R) / AT;
        expect(Math.abs(at.x - Math.min(hi, Math.max(lo, x))), d.label).toBeLessThan(1e-9);
        expect(Math.abs(at.x), d.label).toBeLessThanOrEqual(Math.abs(x) + 1e-9);
        expect(Math.abs(at.x), d.label).toBeLessThan(BAND_HALF);
      }
    }
    world.dispose();
  });
});

describe('what Flip does', () => {
  it('flips each toss up as it leaves the water, and rests in the waves between tosses', () => {
    const s0 = createSplash(splashLevel('w1-4'), splashLevel('w1-4').seeds[1], false), v = viewOf(devices[2]);
    const tosses = new Map<number, number>();
    for (const o of tossesOf(s0)) if (!tosses.has(o.toss)) tosses.set(o.toss, o.launch);
    expect(tosses.size).toBeGreaterThan(20);
    let s = s0;
    for (const launch of tosses.values()) {
      s = runTo(s, launch + Math.round(0.45 * LEAP_SECONDS * TICKS_PER_SECOND), fixed(1 / 60));
      const mid = splashFrame(s, v, 0, false).flip;
      expect(mid.pose).toBe('flip');
      expect(mid.y).toBeGreaterThan(REST_Y + 0.2);
      s = runTo(s, launch + Math.round(1.2 * LEAP_SECONDS * TICKS_PER_SECOND), fixed(1 / 60));
      if (s.toss[0]?.launch === launch) expect(splashFrame(s, v, 0, false).flip.pose).toBe('rest');
    }
  });

  it('cheers a big splash, from its one bigSplash event, and the round\'s end', () => {
    const v = viewOf(devices[2]);
    let s = runTo(createSplash(splashLevel('w1-1'), splashLevel('w1-1').seeds[0], false), 20 * TICKS_PER_SECOND, fixed(1 / 60));
    s = bigSplash(s);
    expect(s.events.filter(e => e.kind === 'bigSplash')).toHaveLength(1);
    const cheering = runTo(s, s.tick + TICKS_PER_SECOND / 2, fixed(1 / 60));
    expect(splashFrame(cheering, v, 0, false).flip.pose).toBe('cheer');
    expect(splashFrame(cheering, v, 0, true).flip.pose).toBe('cheer');
    // No big splash, no cheer.
    expect(splashFrame({ ...cheering, events: cheering.events.filter(e => e.kind !== 'bigSplash') }, v, 0, false).flip.pose).not.toBe('cheer');
    const done = runTo(s, 2 ** 30, fixed(1 / 60));
    expect(done.phase).toBe('done');
    const ends = [0, 0.4, 0.8, 1.2].map(t => splashFrame(done, v, t, false).flip);
    expect(ends.every(f => f.pose === 'end')).toBe(true);
    expect(new Set(ends.map(f => f.y)).size).toBeGreaterThan(1);
  });

  it('can\'t be sliced: a swipe through him cuts nothing, and he is never in the round', () => {
    const v = viewOf(devices[2]), world = new LagoonWorld(defaultLook);
    const s0 = createSplash(splashLevel('w1-1'), splashLevel('w1-1').seeds[0], false), first = tossesOf(s0)[0];
    // Just before the first toss lands back: Flip mid-leap for a toss with nothing near him.
    let s = runTo(s0, first.land - 2, fixed(1 / 60));
    s = { ...s, toss: [{ ...first, x0: 0.25, launch: s.tick - Math.round(0.5 * LEAP_SECONDS * TICKS_PER_SECOND) }] };
    const f = splashFrame(s, v, 0, false);
    expect(f.flip.pose).toBe('flip');
    world.update(f);
    // Where he is drawn, as lagoon points, swiped straight through, end to end.
    const pts = worldPoints(world.flip).map(p => { const q = p.clone().project(world.camera); return screenToLagoon(v, ((q.x + 1) / 2) * v.width, ((1 - q.y) / 2) * v.height); });
    const left = pts.reduce((a, b) => (b.x < a.x ? b : a)), right = pts.reduce((a, b) => (b.x > a.x ? b : a));
    const before = s;
    let cut = splashReduce(s, down(7, left.x - 0.05, left.y));
    for (let k = 1; k <= 8; k++) cut = splashReduce(cut, move(7, left.x + ((right.x - left.x) * k) / 8, left.y + ((right.y - left.y) * k) / 8));
    cut = splashReduce(cut, up(7));
    const kinds = (st: SplashState) => st.events.map(e => e.kind).join();
    expect(kinds(cut)).toBe(kinds(before));
    expect([cut.score, cut.sliced, cut.puffed]).toEqual([before.score, before.sliced, before.puffed]);
    expect(Object.keys(f.flip).sort()).toEqual(['pitch', 'pose', 'roll', 'x', 'y', 'yaw', 'z']);
    world.dispose();
  });

  it('never looks upset: a sliced puffer fish changes nothing about him; one smiling body, nothing ever put on or near him', () => {
    const v = viewOf(devices[2]);
    let s = runTo(createSplash(splashLevel('w1-1'), splashLevel('w1-1').seeds[0], false), 12 * TICKS_PER_SECOND, fixed(1 / 60));
    s = withPuffer(s, 0, 0.5);
    // The same swipe through the puffer fish, and one that misses it, well below.
    const swipe = (st: SplashState, y: number) => splashReduce(splashReduce(splashReduce(st, down(2, -0.3, y)), move(2, 0.3, y)), up(2));
    const sliced = swipe(s, 0.5), missed = swipe(s, 0.12);
    expect([sliced.puffed, missed.puffed]).toEqual([1, 0]);
    for (const dt of [0, 0.2, 0.5, 1.5]) {
      const ticks = Math.round(dt * TICKS_PER_SECOND);
      const a = runTo(sliced, sliced.tick + ticks, fixed(1 / 60)), b = runTo(missed, missed.tick + ticks, fixed(1 / 60));
      for (const reduced of [false, true]) expect(splashFrame(a, v, dt, reduced).flip).toEqual(splashFrame(b, v, dt, reduced).flip);
    }
    // One body, his own: a smile and open eyes on each side, the same geometry in every pose and every look.
    const world = new LagoonWorld(defaultLook), geometry = world.flip.geometry;
    expect(world.flipRoot.children).toEqual([world.flip]);
    world.setLook({ ...defaultLook, hairStyle: 'afro-puffs', hat: 'captain-cap' });
    for (const { s: st, clock } of roundsOfFrames(240).slice(0, 40)) {
      world.update(splashFrame(st, v, clock, false));
      expect(world.flip.geometry).toBe(geometry);
      expect(world.flipRoot.children).toEqual([world.flip]);
      expect(world.flip.children).toEqual([]);
    }
    const colours = new Set<string>(), c = geometry.getAttribute('color');
    for (let i = 0; i < c.count; i++) colours.add([0, 1, 2].map(k => c.getComponent(i, k).toFixed(4)).join());
    expect(colours.size).toBe(Object.keys(FLIP_COLOURS).length);
    world.dispose();
    const made = dolphinGeometry();
    made.computeBoundingBox();
    // His body's line is x: every point within 0.25 of it, so turned any way he stays out in the waves.
    const p = made.getAttribute('position');
    for (let i = 0; i < p.count; i++) expect(Math.hypot(p.getY(i), p.getZ(i))).toBeLessThanOrEqual(0.25);
    made.dispose();
  });

  it('under Reduce Motion stays still in the waves between tosses; without it he bobs', () => {
    const s = createSplash(splashLevel('w1-1'), splashLevel('w1-1').seeds[0], false);
    const still = [0, 0.7, 1.9, 5.3].map(t => dolphinAt(s, t, null, true));
    expect(still.every(d => d.pose === 'rest')).toBe(true);
    expect(new Set(still.map(d => JSON.stringify(d))).size).toBe(1);
    const bobbing = [0, 0.7, 1.9, 5.3].map(t => dolphinAt(s, t, null, false));
    expect(new Set(bobbing.map(d => JSON.stringify(d))).size).toBe(4);
    // And at the round's end he holds one cheerful pose.
    const done = { ...s, phase: 'done' as const };
    expect(new Set([0, 0.5, 1.1].map(t => JSON.stringify(dolphinAt(done, t, null, true)))).size).toBe(1);
  });
});

describe('the sleepy puffer fish', () => {
  it('looks sleepy whole, and puffs up grumpy when sliced: open eyes under low brows, and a frown', () => {
    const colours = (g: ReturnType<typeof pufferGeometry>) => { const c = g.getAttribute('color'), out = new Set<string>(); for (let i = 0; i < c.count; i++) out.add([0, 1, 2].map(k => c.getComponent(i, k).toFixed(3)).join()); return out; };
    const sleepy = pufferGeometry(), puffed = puffedGeometry();
    // Whole, its eyes are closed lids: no white of the eye. Puffed, they are open, with the brows and frown.
    const white = new Color('#F4F8FA').toArray().map(x => x.toFixed(3)).join();
    expect(colours(sleepy).has(white)).toBe(false);
    expect(colours(puffed).has(white)).toBe(true);
    for (const g of [sleepy, puffed]) {
      const p = g.getAttribute('position');
      for (let i = 0; i < p.count; i++) expect(Math.hypot(p.getX(i), p.getY(i), p.getZ(i))).toBeLessThanOrEqual(1 + 1e-6);
      g.dispose();
    }
  });

  it('rolls back into the sea behind every whole object as the board shows its −3, the engine\'s own', () => {
    const world = new LagoonWorld(defaultLook), v = viewOf(devices[6]);
    let s = runTo(createSplash(splashLevel('w1-1'), splashLevel('w1-1').seeds[0], false), 12 * TICKS_PER_SECOND, fixed(1 / 60));
    // Earn some points first: a big splash of two fruit pays 2 and its bonus of 2.
    s = bigSplash(s);
    const before = s.score;
    expect(before).toBeGreaterThanOrEqual(PUFFER_COST);
    s = withPuffer(s, 0.1, 0.6);
    s = splashReduce(s, down(2, -0.3, 0.6)); s = splashReduce(s, move(2, 0.4, 0.6)); s = splashReduce(s, up(2));
    expect(s.score).toBe(before - PUFFER_COST);
    expect(PUFFER_COST).toBe(3);
    expect(hudOf(s).puff).not.toBeNull();
    expect(PUFFER_COST_WORDS).toBe('−3');
    const seen: { y: number; z: number; scale: number; turn: number }[] = [];
    for (const t of [0, 0.1, 0.25, 0.5, PUFF_SECONDS - 0.01]) {
      const at = runTo(s, s.tick + Math.round(t * TICKS_PER_SECOND), fixed(1 / 60));
      const f = splashFrame(at, v, t, false);
      world.update({ ...f, objects: [whole(1, 0, 0.1, 0.6, LARGEST_R)] });
      const slot = world.puffs[0];
      expect(slot.lit.visible && slot.ink.visible).toBe(true);
      // Behind every whole object: its nearest point on the halves' plane.
      const nearest = nearestOf([...worldPoints(slot.lit), ...worldPoints(slot.ink)]);
      expect(nearest).toBeLessThanOrEqual(DEPTH.halves + 1e-6);
      expect(nearest).toBeLessThan(Math.min(...worldPoints(world.whole[0].lit).map(p => p.z)));
      // And however it is turned: its whole drawn sphere (radius 1 at its scale, the ink outline 1 + INK) stays behind.
      expect(slot.ink.position.z + slot.ink.scale.x * (1 + INK)).toBeLessThanOrEqual(DEPTH.halves + 1e-9);
      seen.push({ y: slot.lit.position.y, z: slot.lit.position.z, scale: slot.lit.scale.x, turn: slot.lit.rotation.z });
    }
    // It puffs up, then rolls away, no more than PUFF_ROLL, and sinks below the water's surface.
    expect(seen[2].scale).toBeGreaterThan(seen[0].scale * (PUFF_GROW - 0.05));
    expect(seen[4].y).toBeLessThan(0);
    expect(Math.abs(seen[4].turn)).toBeGreaterThan(0.5);
    expect(Math.abs(seen[4].turn)).toBeLessThanOrEqual(PUFF_ROLL + 1e-9);
    expect(PUFF_SLOTS).toBeGreaterThanOrEqual(1);
    // Once its −3 has gone, it is gone too.
    world.update(splashFrame(runTo(s, s.tick + Math.round(PUFF_SECONDS * TICKS_PER_SECOND) + 1, fixed(1 / 60)), v, 1, false));
    expect(world.puffs[0].lit.visible).toBe(false);
    world.dispose();
  });
});
