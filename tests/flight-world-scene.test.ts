import { describe, expect, it, vi } from 'vitest';
import { BufferGeometry, Color, Matrix4, Raycaster, Vector2, Vector3, type InstancedMesh, type Mesh, type Object3D } from 'three';
import { timesOfDay, weatherKinds } from '../src/home/atmosphere';
import { accessories, defaultLook, hairStyles, hats, outfits, type IslanderLook } from '../src/islander/look';
import { createMaterials } from '../src/arcade/kit3d/paint';
import {
  FLIGHT_POOL_CAPACITIES,
  FlightWorld,
  goldenFruitGeometry,
  ORB_CENTRE_Y_H,
  ORB_CORE_RADIUS_H,
  ORB_HALO_RATIO,
  trailFruitGeometry,
  TRUNK_VARIANTS,
  WORLD_H,
  type FlightFruitData,
  type FlightSceneFrame,
  type FlightTreeData,
} from '../src/arcade/games/fruit-bat-flight/three';
import { DEFAULT_GLIDER_DESIGN } from '../src/arcade/games/fruit-bat-flight/three/gliders';
import { buildRide } from '../src/arcade/games/fruit-bat-flight/three/ride';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const ALL_VIEWPORTS = [
  { label: '375x667', width: 375, height: 667 },
  { label: '390x844', width: 390, height: 844 },
  { label: '844x390', width: 844, height: 390 },
  { label: '932x430', width: 932, height: 430 },
  { label: '768x1024', width: 768, height: 1024 },
  { label: '1024x768', width: 1024, height: 768 },
] as const;

type Batch = { mesh: InstancedMesh };
type Internals = {
  trunks: { lit: Batch; ink: Batch }[];
  crowns: Batch;
  orbMesh: Mesh;
  goldenFruit: { lit: Batch };
};
const internals = (w: FlightWorld) => w as unknown as Internals;

function triangles(g: BufferGeometry): number {
  return (g.index ? g.index.count : g.getAttribute('position').count) / 3;
}

function riderTriangles(look: IslanderLook): number {
  const materials = createMaterials({ curved: false });
  const rig = buildRide(look, materials, DEFAULT_GLIDER_DESIGN);
  let t = 0;
  rig.root.traverse(o => {
    const m = o as Mesh;
    if (m.isMesh && m.visible) t += triangles(m.geometry);
  });
  rig.dispose();
  materials.dispose();
  return t;
}

/** The heaviest Islander a child can choose, one category at a time. */
function heaviestLook(): IslanderLook {
  let look: IslanderLook = { ...defaultLook };
  const pick = <K extends keyof IslanderLook>(key: K, options: readonly IslanderLook[K][]) => {
    let best = options[0];
    let most = -1;
    for (const option of options) {
      const t = riderTriangles({ ...look, [key]: option });
      if (t > most) {
        most = t;
        best = option;
      }
    }
    look = { ...look, [key]: best };
  };
  pick('outfit', outfits);
  pick('hairStyle', hairStyles);
  pick('hat', hats);
  pick('accessory', accessories);
  return look;
}

/** Closest legal spacing (1.15 s at 0.25 H/s), widest trunks, full five-fruit trails everywhere. */
function denseForest(): { trees: FlightTreeData[]; fruit: FlightFruitData[] } {
  const spacing = 0.2875;
  const trees: FlightTreeData[] = [];
  const fruit: FlightFruitData[] = [];
  for (let i = 0; i < 48; i++) {
    const x = -2 + i * spacing;
    const y = 0.25 + ((i * 3) % 6) * 0.1;
    trees.push({ x, width: 0.09, openingY: y, openingHeight: 0.28, id: i });
    fruit.push({ x, y, kind: 'golden' });
    for (let k = 1; k <= 5; k++) fruit.push({ x: x + (spacing * k) / 6, y: y + Math.sin(k) * 0.03, kind: 'trail' });
  }
  return { trees, fruit };
}

function treeFrame(width: number, height: number, islanderX: number, tree: FlightTreeData): FlightSceneFrame {
  return { islander: { x: islanderX, y: 0.5, secondsSinceLift: 0.3, hovering: false }, trees: [tree], fruit: [], width, height, clock: 1, reducedMotion: true };
}

describe('FlightWorld forest', () => {
  it('draws every trunk side and opening edge within 1% of H of where it counts, for trees across the whole screen', () => {
    const world = new FlightWorld('w1', defaultLook);
    const w = internals(world);
    const m = new Matrix4();
    const v = new Vector3();
    const islanderX = 3;
    const cases = [
      { width: 0.06, openingY: 0.25, openingHeight: 0.27 },
      { width: 0.09, openingY: 0.5, openingHeight: 0.34 },
      { width: 0.075, openingY: 0.79, openingHeight: 0.3 },
      { width: 0.09, openingY: 0.21, openingHeight: 0.38 },
    ];
    const worst = { side: 0, edge: 0 };
    for (const vp of ALL_VIEWPORTS) {
      for (const c of cases) {
        for (let k = 0; k <= 6; k++) {
          world.update(treeFrame(vp.width, vp.height, islanderX, { x: islanderX, ...c }));
          const view = world.currentView;
          const x = islanderX - view.behindH + c.width + (k / 6) * (view.behindH + view.aheadH - 2 * c.width);
          world.update(treeFrame(vp.width, vp.height, islanderX, { x, ...c }));
          const project = (wx: number, wy: number) => v.set(wx, wy, 0).project(world.camera).clone();
          const logL = project((x - c.width / 2) * WORLD_H, 0.5 * WORLD_H);
          const logR = project((x + c.width / 2) * WORLD_H, 0.5 * WORLD_H);
          const logLow = project(x * WORLD_H, (c.openingY - c.openingHeight / 2) * WORLD_H);
          const logHigh = project(x * WORLD_H, (c.openingY + c.openingHeight / 2) * WORLD_H);
          let minX = Infinity;
          let maxX = -Infinity;
          let lowTop = -Infinity;
          let highBottom = Infinity;
          let halves = 0;
          for (const t of w.trunks) {
            for (const mesh of [t.lit.mesh, t.ink.mesh]) {
              const pos = mesh.geometry.getAttribute('position');
              for (let i = 0; i < mesh.count; i++) {
                mesh.getMatrixAt(i, m);
                const upper = m.elements[5] < 0;
                halves++;
                for (let j = 0; j < pos.count; j++) {
                  v.fromBufferAttribute(pos, j).applyMatrix4(m).project(world.camera);
                  minX = Math.min(minX, v.x);
                  maxX = Math.max(maxX, v.x);
                  if (upper) highBottom = Math.min(highBottom, v.y);
                  else lowTop = Math.max(lowTop, v.y);
                }
              }
            }
          }
          expect(halves, `${vp.label} drawn`).toBe(4);
          // NDC to H: x spans visibleWidthH over 2, y spans visibleHeightH over 2.
          const xH = (d: number) => (Math.abs(d) * view.visibleWidthH) / 2;
          const yH = (d: number) => (Math.abs(d) * view.visibleHeightH) / 2;
          const tag = `${vp.label} x=${x.toFixed(2)} w=${c.width} y=${c.openingY}`;
          const side = Math.max(xH(minX - logL.x), xH(maxX - logR.x));
          const edge = Math.max(yH(lowTop - logLow.y), yH(highBottom - logHigh.y));
          worst.side = Math.max(worst.side, side);
          worst.edge = Math.max(worst.edge, edge);
          expect(side, `${tag} side`).toBeLessThan(0.01);
          expect(edge, `${tag} opening edge`).toBeLessThan(0.01);
        }
      }
    }
    // Recorded for the PR: the worst drawn-versus-counted difference anywhere on screen.
    console.log('trunk edge error, worst over every size and position (H):', worst);
    world.dispose();
  });

  it('ends every tree in its leaves: no trunk shows above the crown on any portrait screen, or at any tree width', () => {
    const ray = new Raycaster();
    const ndc = new Vector3();
    for (const { label, width, height } of [...ALL_VIEWPORTS.filter(v => v.height > v.width), { label: '360x800', width: 360, height: 800 }]) {
      for (const treeWidth of [0.066, 0.075, 0.09]) {
        const world = new FlightWorld('w1', defaultLook);
        const trees = Array.from({ length: 12 }, (_, i) => ({ x: 1.2 + i * 0.37, width: treeWidth, openingY: 0.6, openingHeight: 0.34 }));
        const seen = new Set<number>();
        for (const tree of trees) {
          world.update({ islander: { x: tree.x - 0.2, y: 0.5, secondsSinceLift: 0.3, hovering: false }, trees, fruit: [], width, height, clock: 1, reducedMotion: true }, 0);
          world.scene.updateMatrixWorld(true);
          const w = internals(world);
          const trunkMeshes = new Set<Object3D>(w.trunks.flatMap(t => [t.lit.mesh, t.ink.mesh]));
          for (const mesh of [...trunkMeshes, w.crowns.mesh]) (mesh as InstancedMesh).computeBoundingSphere();
          for (const side of [-0.48, 0, 0.48]) {
            for (let y = WORLD_H + 1.6; ; y += 0.1) {
              ndc.set((tree.x + side * treeWidth) * WORLD_H, y, 0).project(world.camera);
              if (ndc.y > 1) break;
              ray.setFromCamera(new Vector2(ndc.x, ndc.y), world.camera);
              const hit = ray.intersectObjects([...trunkMeshes, w.crowns.mesh], false)[0];
              expect(hit && trunkMeshes.has(hit.object), `${label} width ${treeWidth} side ${side} y ${y.toFixed(1)}`).toBeFalsy();
              seen.add(y);
            }
          }
        }
        expect(seen.size, label).toBeGreaterThan(5);
        world.dispose();
      }
    }
  });

  it('keeps each tree crown above the cloud line and every trunk unstretched (trees vary by shape and turn, not draw calls)', () => {
    const world = new FlightWorld('w1', defaultLook);
    const w = internals(world);
    const m = new Matrix4();
    const v = new Vector3();
    const { trees } = denseForest();
    world.update({ islander: { x: 1, y: 0.5, secondsSinceLift: 0.3, hovering: false }, trees, fruit: [], width: 932, height: 430, clock: 1, reducedMotion: false });
    const pos = w.crowns.mesh.geometry.getAttribute('position');
    expect(w.crowns.mesh.count).toBeGreaterThan(4);
    for (let i = 0; i < w.crowns.mesh.count; i++) {
      w.crowns.mesh.getMatrixAt(i, m);
      for (let j = 0; j < pos.count; j++) {
        v.fromBufferAttribute(pos, j).applyMatrix4(m);
        expect(v.y).toBeGreaterThan(WORLD_H);
      }
    }
    const yaws = new Set<number>();
    let used = 0;
    for (const t of w.trunks) {
      if (t.lit.mesh.count > 0) used++;
      for (let i = 0; i < t.lit.mesh.count; i++) {
        t.lit.mesh.getMatrixAt(i, m);
        // Never stretched along the trunk: the y axis keeps unit length.
        expect(Math.hypot(m.elements[4], m.elements[5], m.elements[6])).toBeCloseTo(1, 6);
        yaws.add(Math.round(Math.atan2(m.elements[8], m.elements[10]) * 100));
      }
    }
    expect(used).toBe(TRUNK_VARIANTS);
    expect(yaws.size).toBeGreaterThan(8);
    world.dispose();
  });

  it('keeps the sun and moon round, small and clear of every golden fruit and of the Islander', () => {
    for (const timeOfDay of timesOfDay) {
      const world = new FlightWorld('w1', defaultLook, { atmosphere: { timeOfDay, weather: 'clear' } });
      const w = internals(world);
      for (const vp of ALL_VIEWPORTS) {
        world.update({ islander: { x: 2, y: 0.97, secondsSinceLift: 0.3, hovering: false }, trees: [], fruit: [], width: vp.width, height: vp.height, clock: 1, reducedMotion: false });
        const view = world.currentView;
        const centre = w.orbMesh.position.clone().project(world.camera);
        const edge = w.orbMesh.position.clone().add(new Vector3(w.orbMesh.scale.x * ORB_HALO_RATIO, 0, 0)).project(world.camera);
        const haloH = ((edge.x - centre.x) * view.visibleWidthH) / 2;
        const centreYH = ((centre.y + 1) / 2) * view.visibleHeightH - (1 - view.playfieldBottomScreenY) * view.visibleHeightH;
        expect(centreYH, `${timeOfDay} ${vp.label} height`).toBeCloseTo(ORB_CENTRE_Y_H, 3);
        expect(haloH, `${timeOfDay} ${vp.label} size`).toBeCloseTo(ORB_CORE_RADIUS_H * ORB_HALO_RATIO, 3);
        // Golden fruit sit at opening middles (0.21..0.79 H with drift) and are 0.02 H tall each way.
        expect(centreYH - haloH, `${timeOfDay} ${vp.label} above fruit`).toBeGreaterThan(0.79 + 0.025);
        // The Islander (glider 1.1 units ahead and behind) never reaches the sun's column.
        const sunX = ((centre.x + 1) / 2) * view.visibleWidthH;
        const riderRight = view.islanderScreenX * view.visibleWidthH + 0.13;
        expect(sunX - haloH, `${timeOfDay} ${vp.label} clear of the Islander`).toBeGreaterThan(riderRight);
      }
      world.dispose();
    }
  });

  it('draws golden fruit (about 300 triangles) and trail fruit with clearly different shapes and colours', () => {
    const golden = goldenFruitGeometry();
    const trail = trailFruitGeometry();
    expect(triangles(golden)).toBeGreaterThan(240);
    expect(triangles(golden)).toBeLessThanOrEqual(320);
    golden.computeBoundingBox();
    trail.computeBoundingBox();
    const g = golden.boundingBox!.getSize(new Vector3());
    const t = trail.boundingBox!.getSize(new Vector3());
    expect(g.y / g.x).toBeGreaterThan(1.05);
    expect(t.z).toBeLessThan(g.z * 0.7);
    const avg = (geo: BufferGeometry) => {
      const c = geo.getAttribute('color');
      const s = [0, 0, 0];
      for (let i = 0; i < c.count; i++) {
        s[0] += c.getX(i);
        s[1] += c.getY(i);
        s[2] += c.getZ(i);
      }
      return s.map(n => n / c.count);
    };
    const [a, b] = [avg(golden), avg(trail)];
    expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])).toBeGreaterThan(0.25);
    golden.dispose();
    trail.dispose();
  });

  it('peaks at most 120,000 triangles and 120 draw calls while scrolling the densest forest, at every size, with the heaviest Islander', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const look = heaviestLook();
    const { trees, fruit } = denseForest();
    const peaks: Record<string, { drawCalls: number; triangles: number }> = {};
    for (const vp of [...ALL_VIEWPORTS, { label: '1366x768', width: 1366, height: 768 }]) {
      const world = new FlightWorld('w1', look, { atmosphere: { timeOfDay: 'night', weather: 'rain' } });
      let peak = { drawCalls: 0, triangles: 0 };
      for (let s = 0; s <= 48; s++) {
        world.update(
          {
            islander: { x: 0.6 + s * 0.024, y: 0.5, secondsSinceLift: 0.3, hovering: false },
            trees,
            fruit,
            wind: { direction: 1, state: 'blowing', secondsRemaining: 2 },
            width: vp.width,
            height: vp.height,
            clock: 4 + s / 60,
            reducedMotion: false,
          },
          0.5,
        );
        const st = world.measureFrameStats();
        if (st.triangles > peak.triangles) peak = st;
      }
      peaks[vp.label] = peak;
      expect(peak.drawCalls, `${vp.label} draw calls`).toBeLessThanOrEqual(120);
      // 120,000 is the ceiling for the whole raised world with the ride on it (p1.13b: the ride is always there).
      expect(peak.triangles, `${vp.label} triangles`).toBeLessThanOrEqual(120_000);
      world.dispose();
    }
    console.log('heaviest look', look, 'peak while scrolling', peaks);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('warns once in development when a pool overflows', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const world = new FlightWorld('w1', defaultLook);
    const trees: FlightTreeData[] = Array.from({ length: 60 }, (_, i) => ({ x: 0.5 + i * 0.005, width: 0.07, openingY: 0.5, openingHeight: 0.34, id: i }));
    world.update({ islander: { x: 0.5, y: 0.5, secondsSinceLift: 0, hovering: true }, trees, fruit: [], width: 844, height: 390, clock: 0, reducedMotion: false });
    expect(warn.mock.calls.some(args => String(args[0]).includes('[FlightWorld] Pool'))).toBe(true);
    expect(FLIGHT_POOL_CAPACITIES.trunkHalvesPerVariant).toBeGreaterThanOrEqual(48);
    warn.mockRestore();
    world.dispose();
  });

  it('shows every Home sky and weather', () => {
    const world = new FlightWorld('w1', defaultLook);
    const batches = world as unknown as Record<string, Batch>;
    for (const timeOfDay of timesOfDay) {
      for (const weather of weatherKinds) {
        world.update({
          islander: { x: 1, y: 0.5, secondsSinceLift: 0.2, hovering: false },
          trees: [{ x: 1.4, width: 0.075, openingY: 0.5, openingHeight: 0.34 }],
          fruit: [{ x: 1.4, y: 0.5, kind: 'golden' }],
          width: 390,
          height: 844,
          clock: 1,
          reducedMotion: false,
          atmosphere: { timeOfDay, weather },
        });
        expect(batches.starBatch.mesh.count > 0).toBe(timeOfDay === 'night');
        expect(batches.weatherLeaves.mesh.count > 0).toBe(weather === 'leaves');
        expect(batches.weatherSnow.mesh.count > 0).toBe(weather === 'snow');
        expect(batches.weatherRain.mesh.count > 0).toBe(weather === 'rain');
        expect(batches.weatherFireflies.mesh.count > 0).toBe(weather === 'fireflies');
      }
    }
    expect(world.materials.bend.value).toBe(0);
    world.dispose();
  });

  it('paints distant hills and far trees unlit from their own top colour down to their haze', () => {
    const world = new FlightWorld('w1', defaultLook, { atmosphere: { timeOfDay: 'sunset', weather: 'clear' } });
    const sky = world.look.sky;
    const batches = world as unknown as Record<string, Batch>;
    expect(sky.ridgeFar).toBe('#B9709F');
    expect(sky.ridgeFarHaze).toBe('#F2A08F');
    expect(sky.ridgeNear).toBe('#7F559E');
    expect(sky.ridgeNearHaze).toBe('#C97F9F');
    expect(sky.farTree).toBe('#53408A');
    expect(sky.farTreeHaze).toBe('#93659F');
    expect([sky.skyTop, sky.skyMid, sky.skyHorizon]).toEqual(['#5B54A8', '#F08A93', '#FFD892']);
    expect([sky.cloudLit, sky.cloudShade]).toEqual(['#FFF0DC', '#F6BDB4']);
    for (const name of ['ridgeFar', 'ridgeNear', 'farTreesA', 'farTreesB', 'cloudsA', 'cloudsB']) {
      expect(batches[name].mesh.material, name).toBe(world.materials.glowFlat);
    }
    const hill = batches.ridgeFar.mesh.geometry;
    const pos = hill.getAttribute('position');
    const col = hill.getAttribute('color');
    let top = 0;
    let bottom = 0;
    for (let i = 1; i < pos.count; i++) {
      if (pos.getY(i) > pos.getY(top)) top = i;
      if (pos.getY(i) < pos.getY(bottom)) bottom = i;
    }
    const hex = (i: number) => `#${new Color().setRGB(col.getX(i), col.getY(i), col.getZ(i)).getHexString()}`.toUpperCase();
    expect(hex(bottom)).toBe('#F2A08F');
    // Near the peak the colour is the hill's own top colour.
    const near = (a: string, b: string) => Math.max(...[0, 2, 4].map(k => Math.abs(parseInt(a.slice(1 + k, 3 + k), 16) - parseInt(b.slice(1 + k, 3 + k), 16))));
    expect(near(hex(top), '#B9709F')).toBeLessThan(12);
    world.dispose();
  });
});
