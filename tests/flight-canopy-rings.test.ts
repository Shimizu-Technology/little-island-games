/**
 * p2.10 (issue #194): Number Canopy's rings in the flight scene, built and freed without a screen. The
 * rings stand where the rules put them (so the buttons over them, placed from the same view, match),
 * show their numbers, mark the chosen ring, pop gently when wrong, and stay within the drawing limits.
 */
import { describe, expect, it, vi } from 'vitest';
import { BufferGeometry, Vector3, type Group, type Mesh } from 'three';
import { defaultLook } from '../src/islander/look';
import { FlightWorld, projectFlightPoint, WORLD_H, type FlightRingsExtra, type FlightSceneFrame } from '../src/arcade/games/fruit-bat-flight/three';
import { createRingsSlot, RING_OUTER_H } from '../src/arcade/games/fruit-bat-flight/three/rings';
import { hoverX, RING_RADIUS, RING_Y, ringX } from '../src/arcade/games/fruit-bat-flight/flight/canopy';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const VIEWPORTS = [[375, 667], [390, 844], [844, 390], [768, 1024], [1024, 768], [1366, 768]] as const;
const rings = (over: Partial<FlightRingsExtra> = {}): FlightRingsExtra => ({ x: ringX(0), numbers: [7, 12, 6], heights: RING_Y as [number, number, number], chosen: null, result: null, ...over });
const frame = (w: number, h: number, extra: FlightRingsExtra | undefined, reducedMotion = false, clock = 1): FlightSceneFrame => ({
  islander: { x: hoverX(0), y: 0.5, secondsSinceLift: 0, hovering: true }, trees: [], fruit: [], width: w, height: h, clock, reducedMotion, rings: extra,
});
const group = (w: FlightWorld, i: number) => w.rings.root.getObjectByName(`flight-ring-${i}`) as Group;
const visibleMeshes = (g: Group) => {
  const out: Mesh[] = [];
  g.traverse((o) => { if ((o as Mesh).isMesh && o.visible) out.push(o as Mesh); });
  return out;
};

describe('Number Canopy\'s rings', () => {
  it('match the rules: radius, and each ring drawn where the rules and the buttons place it, on every screen', () => {
    expect(RING_OUTER_H).toBe(RING_RADIUS);
    const world = new FlightWorld('w1', defaultLook, { rings: createRingsSlot });
    const v = new Vector3();
    for (const [w, h] of VIEWPORTS) {
      world.update(frame(w, h, rings()), 1);
      const view = world.currentView;
      for (const i of [0, 1, 2]) {
        const g = group(world, i);
        expect([g.position.x, g.position.y, g.position.z]).toEqual([ringX(0) * WORLD_H, RING_Y[i] * WORLD_H, 0]);
        g.getWorldPosition(v).project(world.camera);
        const p = projectFlightPoint(view, hoverX(0), ringX(0), RING_Y[i]);
        // Within half a point on a 1000-point screen.
        expect(Math.abs((v.x + 1) / 2 - p.screenX), `${w}x${h} ${i}`).toBeLessThan(5e-4);
        expect(Math.abs((1 - v.y) / 2 - p.screenY), `${w}x${h} ${i}`).toBeLessThan(5e-4);
        // The ring is on screen while the glider waits in front of it.
        expect(p.screenX).toBeGreaterThan(view.islanderScreenX);
        expect(p.screenX + RING_RADIUS / view.visibleWidthH).toBeLessThan(1);
      }
    }
    world.dispose();
  });

  it('show each number, mark only the chosen ring, and glow for a right ring', () => {
    const world = new FlightWorld('w1', defaultLook, { rings: createRingsSlot });
    world.update(frame(390, 844, rings()), 1);
    const digits = (i: number) => group(world, i).children.filter((c) => c.visible && (c as Mesh).geometry !== undefined).length;
    // Face, rim and one digit for 7; face, rim and two digits for 12.
    expect([digits(0), digits(1), digits(2)]).toEqual([3, 4, 3]);
    const halos = () => [0, 1, 2].map((i) => visibleMeshes(group(world, i)).length);
    expect(halos()).toEqual([3, 4, 3]);
    world.update(frame(390, 844, rings({ chosen: 2 })), 1 / 60);
    expect(halos()).toEqual([3, 4, 4]);
    world.update(frame(390, 844, rings({ chosen: 2, result: { index: 2, right: true, clock: 0.2 } })), 1 / 60);
    expect(halos()).toEqual([3, 4, 4]);
    // A new question swaps the numbers without building anything.
    const made = vi.spyOn(BufferGeometry.prototype, 'computeBoundingSphere');
    world.update(frame(390, 844, rings({ x: ringX(1), numbers: [3, 4, 5] })), 1 / 60);
    expect([digits(0), digits(1), digits(2)]).toEqual([3, 3, 3]);
    expect(made).not.toHaveBeenCalled();
    made.mockRestore();
    world.dispose();
  });

  it('pop gently for a wrong ring, and only show a still halo under Reduce Motion', () => {
    for (const reduced of [false, true]) {
      const world = new FlightWorld('w1', defaultLook, { rings: createRingsSlot });
      world.update(frame(390, 844, rings(), reduced), 1);
      // Grown in.
      for (let i = 0; i < 30; i++) world.update(frame(390, 844, rings(), reduced), 1 / 30);
      const settled = group(world, 0).scale.x;
      expect(settled).toBe(1);
      world.update(frame(390, 844, rings({ chosen: 0, result: { index: 0, right: false, clock: 0.22 } }), reduced), 1 / 60);
      const popped = group(world, 0).scale.x;
      if (reduced) expect(popped).toBe(settled);
      else {
        expect(popped).toBeGreaterThan(settled);
        expect(popped).toBeLessThan(settled * 1.2);
      }
      world.dispose();
    }
  });

  it('draw nothing without rings, and stay within the drawing limits with them', () => {
    for (const [w, h] of VIEWPORTS) {
      const world = new FlightWorld('w1', defaultLook, { rings: createRingsSlot, atmosphere: { timeOfDay: 'night', weather: 'rain' } });
      world.update(frame(w, h, undefined), 1);
      expect(world.rings.root.visible).toBe(false);
      world.update(frame(w, h, rings({ chosen: 1, numbers: [18, 20, 19] })), 1);
      expect(world.rings.root.visible).toBe(true);
      const st = world.measureFrameStats();
      expect(st.drawCalls, `${w}x${h}`).toBeLessThanOrEqual(120);
      expect(st.triangles, `${w}x${h}`).toBeLessThanOrEqual(120_000);
      world.dispose();
    }
  });

  it('free every geometry they built', () => {
    const disposed = vi.spyOn(BufferGeometry.prototype, 'dispose');
    const world = new FlightWorld('w1', defaultLook, { rings: createRingsSlot });
    world.update(frame(390, 844, rings()), 1);
    const own = new Set<BufferGeometry>();
    world.rings.root.traverse((o) => { if ((o as Mesh).isMesh) own.add((o as Mesh).geometry); });
    world.dispose();
    const freed = new Set(disposed.mock.contexts as BufferGeometry[]);
    for (const g of own) expect(freed.has(g)).toBe(true);
    expect(world.rings.root.children).toHaveLength(0);
    disposed.mockRestore();
  });
});
