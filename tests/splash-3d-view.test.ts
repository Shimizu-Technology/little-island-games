/**
 * splash p1.14 (issue #482): the 3D lagoon's camera and what it shows, through a real three `PerspectiveCamera`, on
 * every device of the view seam (tests/helpers/splash-devices.ts), as tests/flight-world-view.test.ts checks Fruit Bat's.
 *
 * - The camera never moves, zooms or shakes: it stands straight in front of the launch plane, unturned, and changes
 *   only with the screen. Lagoon points on the launch plane project to the view's own `lagoonToScreen` within 1e-6 pt.
 * - Hit accuracy: where a fruit is drawn and where it can be cut agree within 1% of H. The largest Helper fruit (and
 *   every fruit look, and the puffer fish) drawn at the band's four corners has its drawn centre and radius, body and ink
 *   outline, within 0.01 H of its cut circle's centre and radius. The mango alone (splash p1.20, its own lopsided shape)
 *   may be drawn up to MANGO_INSIDE (0.025 H) inside its cut circle, never more than 0.01 H outside it.
 * - The lagoon's water and sky reach every edge of the screen.
 * - The waterline plane keeps exactly what is drawn on or above the screen's waterline.
 *
 * Planted faults (each fails here): tilt the camera 3° (the projection test); draw whole fruit 8% too big (the corner test);
 * draw the mango 15% too small (past its inside allowance);
 * shorten the water to stop short of the camera (the edges test); flip the waterline plane's sign (the plane test).
 */
import { Euler, Mesh, Quaternion, Raycaster, Vector2, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { defaultLook } from '../src/islander/look';
import { lagoonToScreen } from '../src/arcade/games/fruit-splash/play/view';
import { aboveWaterline, CAMERA_DISTANCE, EYE_Y, splashCamera } from '../src/arcade/games/fruit-splash/three/camera';
import { LagoonWorld } from '../src/arcade/games/fruit-splash/three/LagoonWorld';
import { FRUIT_BODY, MANGO_INSIDE } from '../src/arcade/games/fruit-splash/three/pieces';
import { BAND_HALF, REACH_TOP } from '../src/arcade/games/fruit-splash/splash/tuning';
import { devices, viewOf } from './helpers/splash-devices';
import { frameOn, LARGEST_R, screenBox, toScreen, whole } from './helpers/splash-3d';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

/** The issue's numbers. */
const HIT = 0.01;
/** The mango's look number (three/pieces.ts): its own shape may fall a little inside the cut circle, never outside. */
const MANGO_LOOK = 1;

describe('the 3D lagoon camera', () => {
  it('projects the launch plane exactly where the view maps it, on every device', () => {
    const world = new LagoonWorld(defaultLook);
    for (const d of devices) {
      const v = viewOf(d);
      world.update(frameOn(v));
      let worst = 0;
      for (const [x, y] of [[0, 0], [-BAND_HALF, 0], [BAND_HALF, REACH_TOP], [-BAND_HALF, REACH_TOP], [0.3, 0.5], [v.camera.left, v.camera.top], [v.camera.right, v.camera.bottom]]) {
        const got = toScreen(world, v, new Vector3(x, y, 0)), want = lagoonToScreen(v, x, y);
        worst = Math.max(worst, Math.abs(got.x - want.x), Math.abs(got.y - want.y));
      }
      expect(worst, d.label).toBeLessThan(1e-6);
    }
    world.dispose();
  });

  it('stands straight in front of the launch plane at (0, 0.42 H), at least 6 H away, and never moves, zooms or shakes', () => {
    expect(CAMERA_DISTANCE).toBeGreaterThanOrEqual(6);
    expect(EYE_Y).toBe(0.42);
    const world = new LagoonWorld(defaultLook), v = viewOf(devices[2]);
    const seen = new Set<string>();
    // A whole round's worth of frames: fruit, halves and trails come and go; the camera stays put.
    for (let t = 0; t < 120; t++) {
      world.update(frameOn(v, { objects: t % 3 ? [whole(1, 0, 0.1 * Math.sin(t), 0.4 + 0.3 * Math.cos(t))] : [], trails: t % 2 ? [{ finger: 1, points: [{ x: 0, y: 0.3, age: 0.1 }, { x: 0.2, y: 0.4, age: 0 }] }] : [] }));
      const c = world.camera;
      seen.add(JSON.stringify([c.position.toArray(), c.quaternion.toArray(), c.fov, c.zoom, c.projectionMatrix.elements]));
    }
    expect(seen.size).toBe(1);
    expect(world.camera.position.toArray()).toEqual([0, EYE_Y, CAMERA_DISTANCE]);
    expect(world.camera.quaternion.equals(new Quaternion())).toBe(true);
    world.dispose();
  });

  it('fails the projection test when the camera is tilted 3° (planted fault, checked here)', () => {
    const world = new LagoonWorld(defaultLook), v = viewOf(devices[2]);
    world.update(frameOn(v));
    world.camera.quaternion.setFromEuler(new Euler((3 * Math.PI) / 180, 0, 0));
    world.camera.updateMatrixWorld(true);
    const got = toScreen(world, v, new Vector3(-BAND_HALF, REACH_TOP, 0)), want = lagoonToScreen(v, -BAND_HALF, REACH_TOP);
    expect(Math.abs(got.y - want.y)).toBeGreaterThan(1);
    world.dispose();
  });
});

describe('hit accuracy: drawn where it can be cut', () => {
  /** A drawn object's centre and radius on screen, in H: the middle of its outline's box and its half-size. */
  const drawnCircle = (box: { minX: number; maxX: number; minY: number; maxY: number }, H: number) => ({
    x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2, rx: (box.maxX - box.minX) / 2 / H, ry: (box.maxY - box.minY) / 2 / H,
  });

  it('agrees within 1% of H at the band\'s four corners on every device, for the largest Helper fruit, every fruit look and the puffer fish', () => {
    const world = new LagoonWorld(defaultLook);
    const worst = { centre: 0, radius: 0, mangoInside: 0, where: '' };
    for (const d of devices) {
      const v = viewOf(d);
      for (const [kind, look, r] of [['fruit', 0, LARGEST_R], ['fruit', 1, LARGEST_R], ['fruit', 2, LARGEST_R], ['fruit', 3, LARGEST_R], ['puffer', 0, 0.08]] as const) {
        // Each object at each corner of the band, its whole body inside it, turned partway through its tumble.
        const corners = [[-1, 0], [1, 0], [-1, 1], [1, 1]].map(([sx, top]) => ({ x: sx * (BAND_HALF - r), y: top ? REACH_TOP - r : r }));
        world.update(frameOn(v, { objects: corners.map((c, i) => whole(i, 0, c.x, c.y, r, kind, look, 1.3 + i)) }));
        corners.forEach((c, i) => {
          const slot = world.whole[i], want = lagoonToScreen(v, c.x, c.y);
          for (const [part, mesh] of [['body', slot.lit], ['ink', slot.ink]] as const) {
            // The cut test uses the engine's circle at the object's centre; the drawn outline is the mesh on screen.
            const got = drawnCircle(screenBox(world, v, [mesh]), v.H);
            const centre = Math.hypot(got.x - want.x, got.y - want.y) / v.H, radius = Math.max(Math.abs(got.rx - r), Math.abs(got.ry - r));
            const tag = `${d.label} ${kind} ${look} ${part} at (${c.x.toFixed(3)}, ${c.y.toFixed(3)})`;
            expect(centre, tag).toBeLessThanOrEqual(HIT);
            // Never drawn more than 1% of H outside the cut circle. Inside it, within 1% of H, but the mango (splash p1.20,
            // its own lopsided shape) up to MANGO_INSIDE: a swipe that touches the drawn mango still cuts it.
            const mango = kind === 'fruit' && look === MANGO_LOOK;
            for (const drawn of [got.rx, got.ry]) {
              expect(drawn - r, tag).toBeLessThanOrEqual(HIT);
              expect(r - drawn, tag).toBeLessThanOrEqual(mango ? MANGO_INSIDE : HIT);
            }
            if (centre > worst.centre) Object.assign(worst, { centre, where: tag });
            if (mango) worst.mangoInside = Math.max(worst.mangoInside, r - Math.min(got.rx, got.ry));
            else worst.radius = Math.max(worst.radius, radius);
          }
        });
      }
    }
    console.log('hit accuracy, worst drawn-vs-cut (H):', worst);
    world.dispose();
  });

  it('fails when whole fruit are drawn 8% too big (planted fault, checked here)', () => {
    const world = new LagoonWorld(defaultLook), v = viewOf(devices[2]);
    world.update(frameOn(v, { objects: [whole(0, 0, 0, 0.5)] }));
    // 8% bigger than the engine's circle as drawn: the body is FRUIT_BODY of it (splash p1.20), so it is scaled by 1.08 / FRUIT_BODY.
    world.whole[0].lit.scale.multiplyScalar(1.08 / FRUIT_BODY);
    const box = screenBox(world, v, [world.whole[0].lit]);
    expect(Math.abs((box.maxX - box.minX) / 2 / v.H - LARGEST_R)).toBeGreaterThan(HIT);
    world.dispose();
  });

  it('fails when the mango is drawn 15% too small, past its inside allowance (planted fault, checked here)', () => {
    const world = new LagoonWorld(defaultLook), v = viewOf(devices[2]);
    world.update(frameOn(v, { objects: [whole(0, 0, 0, 0.5, LARGEST_R, 'fruit', MANGO_LOOK)] }));
    world.whole[0].lit.scale.multiplyScalar(0.85);
    const box = screenBox(world, v, [world.whole[0].lit]);
    expect(LARGEST_R - Math.min(box.maxX - box.minX, box.maxY - box.minY) / 2 / v.H).toBeGreaterThan(MANGO_INSIDE);
    world.dispose();
  });
});

describe('the lagoon reaches every edge', () => {
  it('draws water or sky at every point along every edge of the screen, and water along the bottom and the sides below the horizon, on every device', () => {
    const world = new LagoonWorld(defaultLook), ray = new Raycaster();
    for (const d of devices) {
      const v = viewOf(d);
      world.update(frameOn(v));
      const backdrop = [world.water, world.sky];
      const hit = (px: number, py: number) => {
        ray.setFromCamera(new Vector2((px / v.width) * 2 - 1, 1 - (py / v.height) * 2), world.camera);
        return ray.intersectObjects(backdrop, false)[0]?.object as Mesh | undefined;
      };
      const edge: [number, number][] = [];
      for (let k = 0; k <= 20; k++) {
        const u = k / 20;
        edge.push([u * v.width, 0.5], [u * v.width, v.height - 0.5], [0.5, u * v.height], [v.width - 0.5, u * v.height]);
      }
      for (const [px, py] of edge) expect(hit(px, py), `${d.label} at (${px.toFixed(0)}, ${py.toFixed(0)})`).toBeDefined();
      // The bottom edge and the sides at and below the waterline are water.
      for (let k = 0; k <= 20; k++) expect(hit((k / 20) * v.width, v.height - 0.5), d.label).toBe(world.water);
      for (const px of [0.5, v.width - 0.5]) for (const py of [v.origin.y, (v.origin.y + v.height) / 2, v.height - 0.5]) expect(hit(px, py), d.label).toBe(world.water);
    }
    world.dispose();
  });
});

describe('the waterline plane', () => {
  it('keeps exactly the points drawn on or above the screen\'s waterline, in front of and behind the launch plane', () => {
    const world = new LagoonWorld(defaultLook), v = viewOf(devices[2]);
    world.update(frameOn(v));
    const cam = splashCamera(v);
    expect(cam.z).toBe(CAMERA_DISTANCE);
    let checked = 0;
    for (const z of [-0.3, -0.16, 0, 0.1474, 0.3]) for (const y of [-0.05, -0.01, -0.001, 0.001, 0.01, 0.05]) for (const x of [-0.4, 0, 0.4]) {
      const p = new Vector3(x, y, z), drawnAbove = toScreen(world, v, p).y <= v.origin.y + 1e-9;
      expect(aboveWaterline(x, y, z), `(${x}, ${y}, ${z})`).toBe(drawnAbove);
      // The world's own plane, the one on its materials, says the same.
      expect(world.waterline.distanceToPoint(p) >= -1e-12).toBe(drawnAbove);
      checked++;
    }
    expect(checked).toBe(90);
    world.dispose();
  });
});
