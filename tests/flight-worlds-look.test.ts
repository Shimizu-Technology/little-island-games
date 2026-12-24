/**
 * p2.07 (issue #191): six worlds on screen, at the scene seam (no screen). Each world has its own
 * original scenery in its own palette, so no two look alike; trees, fruit and the Islander stay easy to
 * see under every Home sky (a measured colour difference); every world stays inside the drawing limits
 * and frees everything it built; trees still end in their leaves and the leaf floor stays soft at y = 0;
 * and each world's decoration stays far behind the playfield and keeps still under Reduce Motion.
 */
import { describe, expect, it, vi } from 'vitest';
import { Color, Matrix4, Raycaster, Vector2, Vector3, type BufferGeometry, type InstancedMesh, type Material, type Mesh, type Object3D } from 'three';
import { timesOfDay, weatherKinds } from '../src/home/atmosphere';
import { accessories, defaultLook, hairStyles, hats, outfits, type IslanderLook } from '../src/islander/look';
import { flightWorlds } from '../src/arcade/registry';
import { worldPalettes } from '../src/arcade/worlds';
import { DEFAULT_GLIDER_DESIGN, FLIGHT_GLIDERS } from '../src/arcade/games/fruit-bat-flight/three/gliders';
import {
  FLIGHT_LOOKS,
  FlightWorld,
  resolveFlightLook,
  WORLD_H,
  type FlightSceneFrame,
  type FlightTreeData,
  type FlightFruitData,
  type FlightWorldLook,
  type SkyMoodLook,
} from '../src/arcade/games/fruit-bat-flight/three';
import { buildRide } from '../src/arcade/games/fruit-bat-flight/three/ride';
import { createMaterials } from '../src/arcade/kit3d/paint';
import { FLYING_WORLDS } from '../src/arcade/games/fruit-bat-flight/flight/levels';
import { fallsOf } from '../src/arcade/games/fruit-bat-flight/three/worldLooks';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const WORLDS = FLYING_WORLDS;
const looks = () => WORLDS.map(w => FLIGHT_LOOKS[w]!);

type Batch = { mesh: InstancedMesh };
type Internals = { trunks: { lit: Batch; ink: Batch }[]; crowns: Batch; decor: Batch; floorA: Batch; floorB: Batch };
const internals = (w: FlightWorld) => w as unknown as Internals;

/* Colour science: CIE L*a*b* from sRGB hex, and the plain (CIE76) difference between two colours. */
function lab(hex: string): [number, number, number] {
  const c = new Color(hex);
  // three's Color holds linear RGB once the colour management is on; read sRGB back explicitly.
  const { r, g, b } = c.clone().convertLinearToSRGB();
  const lin = (u: number) => (u <= 0.04045 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4);
  const [R, G, B] = [lin(r), lin(g), lin(b)];
  const x = (0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047;
  const y = 0.2126 * R + 0.7152 * G + 0.0722 * B;
  const z = (0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883;
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (t * 24389) / 27 / 116 + 16 / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}
const deltaE = (a: string, b: string) => {
  const [p, q] = [lab(a), lab(b)];
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
};
const mean = (hexes: readonly string[]) => {
  const c = new Color(0, 0, 0);
  for (const h of hexes) c.add(new Color(h));
  return `#${c.multiplyScalar(1 / hexes.length).getHexString()}`;
};

/** Everything a playfield tree, fruit or the Islander's glider can be seen against: the sky and the far land, Rainforest Falls' water too. */
const backdrop = (look: FlightWorldLook, sky: SkyMoodLook) => [
  sky.skyTop, sky.skyMid, sky.skyHorizon, sky.ridgeFar, sky.ridgeFarHaze, sky.ridgeNear, sky.ridgeNearHaze, sky.farTree, sky.farTreeHaze, sky.fogColor,
  ...(look.id === 'w5' ? [fallsOf(sky.ridgeFar, sky.ridgeFarHaze), fallsOf(sky.ridgeNear, sky.ridgeNearHaze)] : []),
];
/**
 * What must stay easy to see: a tree's bark, the golden fruit, and every glider's weave. (The pale rim is
 * measured against its own bark below: it marks the opening edge on the trunk, inside the ink outline.)
 */
const foreground = (look: FlightWorldLook): Record<string, string> => ({
  bark: mean(look.bark),
  golden: '#FFD54F',
  ...Object.fromEntries(Object.values(FLIGHT_GLIDERS).map(g => [`glider ${g.id}`, mean([g.weaveLight, g.weaveDeep])])),
});
/**
 * The least difference anything in the foreground has from anything behind it. Sunset Forest's day
 * sky, already played at the checkpoint, sets the bar every world and sky must clear.
 */
function leastContrast(look: FlightWorldLook, sky: SkyMoodLook): { value: number; what: string } {
  let least = { value: Infinity, what: '' };
  for (const [name, fg] of Object.entries(foreground(look)))
    for (const bg of backdrop(look, sky)) {
      const d = deltaE(fg, bg);
      if (d < least.value) least = { value: d, what: `${name} ${fg} on ${bg}` };
    }
  return least;
}
/** The rim and bark of the playfield trees against each other: the opening edge stands out from its trunk. */
const rimOnBark = (look: FlightWorldLook) => Math.min(...look.bark.map(b => deltaE(look.rim, b)));

/** How far apart two worlds must be in at least one large part of the picture (CIE76). */
const GLANCE_BAR = 18;
/**
 * A world's colour at a glance under one sky: the sky, the land behind and the floor, averaged by area. The
 * crowns are left out: they sit above the playfield, off the screen in landscape.
 */
function glance(look: FlightWorldLook, sky: SkyMoodLook) {
  return {
    sky: mean([sky.skyTop, sky.skyMid, sky.skyHorizon]),
    land: mean([sky.ridgeFar, sky.ridgeNear, sky.farTree]),
    floor: mean(look.floor.flat()),
  };
}

const VIEWPORTS = [
  { label: '320x568', width: 320, height: 568 },
  { label: '390x844', width: 390, height: 844 },
  { label: '844x390', width: 844, height: 390 },
  { label: '1024x1366', width: 1024, height: 1366 },
  { label: '1366x1024', width: 1366, height: 1024 },
] as const;

function heaviestLook(): IslanderLook {
  let look: IslanderLook = { ...defaultLook };
  const tri = (l: IslanderLook) => {
    const m = createMaterials({ curved: false });
    const rig = buildRide(l, m, DEFAULT_GLIDER_DESIGN);
    let t = 0;
    rig.root.traverse(o => {
      const mesh = o as Mesh;
      if (mesh.isMesh && mesh.visible) t += (mesh.geometry.index ? mesh.geometry.index.count : mesh.geometry.getAttribute('position').count) / 3;
    });
    rig.dispose();
    m.dispose();
    return t;
  };
  for (const [key, options] of [['outfit', outfits], ['hairStyle', hairStyles], ['hat', hats], ['accessory', accessories]] as const) {
    let best = look;
    for (const o of options) {
      const next = { ...look, [key]: o };
      if (tri(next) > tri(best)) best = next;
    }
    look = best;
  }
  return look;
}

/** Closest legal spacing, widest trunks, full five-fruit trails everywhere. */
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

const frameAt = (over: Partial<FlightSceneFrame> = {}): FlightSceneFrame => ({
  islander: { x: 3, y: 0.5, secondsSinceLift: 0.3, hovering: false },
  trees: [],
  fruit: [],
  width: 390,
  height: 844,
  clock: 1,
  reducedMotion: false,
  ...over,
});

describe('each world has its own look', () => {
  it('keeps every world\'s name and id, and leads every sky with the world\'s own palette', () => {
    for (const [i, w] of WORLDS.entries()) {
      const look = FLIGHT_LOOKS[w]!;
      expect(look.id).toBe(w);
      expect(look.name).toBe(flightWorlds.find(x => x.id === w)!.name);
      expect(looks()[i]).toBe(look);
    }
    // The world's own colours (arcade/worlds.ts) are unchanged.
    expect(worldPalettes.w3).toEqual({ top: '#163F70', water: '#688FB9', sand: '#D9CCAD', ink: '#FFF8E4', accent: '#E6D9FF' });
  });

  it('draws every world from its own scenery: no two worlds share a tree, crown, floor, land, far tree, cloud or decoration', () => {
    const parts = ['trunk', 'crown', 'floor', 'farHill', 'nearHill', 'farTree', 'cloud'] as const;
    for (const part of parts) {
      const seen = new Map<unknown, string>();
      for (const look of looks()) {
        const f = look.scenery[part];
        expect(seen.get(f), `${look.id} shares its ${part} with ${seen.get(f)}`).toBeUndefined();
        seen.set(f, look.id);
      }
    }
    // Sunset Forest has no decoration; every other world has its own kind.
    const decor = looks().map(l => l.scenery.decor);
    expect(decor[0]).toBeNull();
    expect(new Set(decor.slice(1).map(d => d!.geometry)).size).toBe(5);
  });

  it('builds different shapes for every world: trunks, crowns and floors differ in size and outline', () => {
    const sig = (g: BufferGeometry) => {
      g.computeBoundingBox();
      const s = g.boundingBox!.getSize(new Vector3());
      return `${g.getAttribute('position').count}:${s.x.toFixed(2)}x${s.y.toFixed(2)}`;
    };
    for (const part of ['trunk', 'crown', 'floor'] as const) {
      const sigs = looks().map(l => {
        const g = part === 'trunk' ? l.scenery.trunk(l, 0) : part === 'crown' ? l.scenery.crown!(l) : l.scenery.floor(l, 0);
        const out = sig(g);
        g.dispose();
        return out;
      });
      expect(new Set(sigs).size, `${part}: ${sigs.join(' | ')}`).toBe(WORLDS.length);
    }
  });

  it('can be told apart at a glance: under every Home sky, any two worlds differ clearly in a large part of the picture on every screen (sky, far land or floor)', () => {
    const report: Record<string, string> = {};
    const close: string[] = [];
    for (const t of timesOfDay)
      for (let i = 0; i < WORLDS.length; i++)
        for (let j = i + 1; j < WORLDS.length; j++) {
          const [a, b] = [looks()[i], looks()[j]];
          const [ga, gb] = [glance(a, a.skies[t]), glance(b, b.skies[t])];
          // Only parts that fill a large area count: thin trunks can't tell two worlds apart at a glance.
          // The biggest of the three differences: one whole large part of the picture is clearly another colour.
          const parts = (['sky', 'land', 'floor'] as const).map(k => [k, deltaE(ga[k], gb[k])] as const);
          const apart = Math.max(...parts.map(([, d]) => d));
          report[`${t} ${a.id}/${b.id}`] = parts.map(([k, d]) => `${k} ${Math.round(d)}`).join(' ');
          if (apart < GLANCE_BAR) close.push(`${t}: ${a.name} and ${b.name}: ${report[`${t} ${a.id}/${b.id}`]}`);
        }
    console.log('worlds apart at a glance (each large part, CIE76):', report);
    expect(close).toEqual([]);
  });
});

describe('trees, fruit and the Islander stay easy to see in every world under every Home sky', () => {
  it('measures at least Sunset Forest\'s day contrast between everything in the playfield and everything behind it', () => {
    const bar = leastContrast(FLIGHT_LOOKS.w1!, FLIGHT_LOOKS.w1!.skies.day).value;
    const report: Record<string, string> = {};
    for (const look of looks())
      for (const t of timesOfDay) {
        const least = leastContrast(look, look.skies[t]);
        report[`${look.id} ${t}`] = `${least.value.toFixed(1)} (${least.what})`;
        if (look.id !== 'w1') expect(least.value, `${look.name}, ${t}: ${least.what}`).toBeGreaterThanOrEqual(bar - 1e-9);
      }
    console.log(`least contrast, bar ${bar.toFixed(1)}:`, report);
  });

  it('keeps Rainforest Falls\' waterfalls far off: softer against their cliff than any trunk, fading into its mist', () => {
    const look = FLIGHT_LOOKS.w5!;
    for (const t of timesOfDay) {
      const sky = look.skies[t];
      for (const [hill, cliff, haze] of [['farHill', sky.ridgeFar, sky.ridgeFarHaze], ['nearHill', sky.ridgeNear, sky.ridgeNearHaze]] as const) {
        const water = fallsOf(cliff, haze);
        const trunk = Math.min(...look.bark.map(b => deltaE(b, cliff)));
        expect(deltaE(water, cliff), `${t} ${hill}: water ${water} on ${cliff}, trunks at least ${trunk.toFixed(1)}`).toBeLessThan(trunk);
        // The falls (just in front of the cliff, z 0.05) are their water colour at the top and the cliff's mist at the foot.
        const g = look.scenery[hill](sky);
        const pos = g.getAttribute('position');
        const col = g.getAttribute('color');
        const falls = Array.from({ length: pos.count }, (_, i) => i).filter(i => Math.abs(pos.getZ(i) - 0.05) < 1e-6);
        expect(falls.length, hill).toBeGreaterThan(0);
        const at = (i: number) => `#${new Color(col.getX(i), col.getY(i), col.getZ(i)).getHexString()}`;
        const foot = falls.filter(i => pos.getY(i) < -8);
        const head = falls.reduce((a, i) => (pos.getY(i) > pos.getY(a) ? i : a));
        for (const i of foot) expect(deltaE(at(i), haze), `${t} ${hill} foot`).toBeLessThan(1);
        expect(deltaE(at(head), haze), `${t} ${hill} head`).toBeGreaterThan(deltaE(at(foot[0]), haze));
        g.dispose();
      }
    }
  });

  it('keeps each opening\'s pale rim clearly lighter than its trunk in every world', () => {
    const bar = rimOnBark(FLIGHT_LOOKS.w1!);
    for (const look of looks()) expect(rimOnBark(look), look.name).toBeGreaterThanOrEqual(Math.min(bar, 40));
  });

  it('shows every Home sky and weather in every world, with the trees, fruit and Islander still drawn', () => {
    for (const w of WORLDS) {
      const world = new FlightWorld(w, defaultLook);
      const b = world as unknown as Record<string, Batch>;
      for (const timeOfDay of timesOfDay)
        for (const weather of weatherKinds) {
          world.update(frameAt({
            trees: [{ x: 3.4, width: 0.075, openingY: 0.5, openingHeight: 0.34 }],
            fruit: [{ x: 3.4, y: 0.5, kind: 'golden' }],
            atmosphere: { timeOfDay, weather },
          }));
          expect(world.look.sky).toBe(world.look.skies[timeOfDay]);
          expect(b.starBatch.mesh.count > 0).toBe(timeOfDay === 'night');
          expect(b.weatherRain.mesh.count > 0).toBe(weather === 'rain');
          expect(internals(world).trunks.reduce((n, t) => n + t.lit.mesh.count, 0)).toBe(2);
          expect((b.goldenFruit as unknown as { lit: Batch }).lit.mesh.count).toBe(1);
          expect(world.rider.root.visible).toBe(true);
        }
      world.dispose();
    }
  });
});

describe('every world inside the drawing limits', () => {
  it('peaks at most 120 draw calls and 120,000 triangles in the densest forest, at every size, with the heaviest Islander, wind and tailwind', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const look = heaviestLook();
    const { trees, fruit } = denseForest();
    const peaks: Record<string, string> = {};
    for (const w of WORLDS)
      for (const vp of [...VIEWPORTS, { label: '932x430', width: 932, height: 430 }]) {
        const world = new FlightWorld(w, look, { atmosphere: { timeOfDay: 'night', weather: 'rain' } });
        let peak = { drawCalls: 0, triangles: 0 };
        for (let s = 0; s <= 48; s++) {
          world.update(
            frameAt({
              islander: { x: 0.6 + s * 0.024, y: 0.5, secondsSinceLift: 0.3, hovering: false },
              trees,
              fruit,
              wind: { direction: 1, state: 'blowing', secondsRemaining: 2 },
              tailwind: { share: 0.035, amp: 0.035 },
              width: vp.width,
              height: vp.height,
              clock: 4 + s / 60,
            }),
            0.5,
          );
          const st = world.measureFrameStats();
          peak = { drawCalls: Math.max(peak.drawCalls, st.drawCalls), triangles: Math.max(peak.triangles, st.triangles) };
        }
        peaks[`${w} ${vp.label}`] = `${peak.drawCalls} / ${peak.triangles}`;
        expect(peak.drawCalls, `${w} ${vp.label} draw calls`).toBeLessThanOrEqual(120);
        expect(peak.triangles, `${w} ${vp.label} triangles`).toBeLessThanOrEqual(120_000);
        world.dispose();
      }
    console.log('peak draw calls / triangles per world and size:', peaks);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('frees everything it built: changing through all six worlds, prepared ahead or not, then leaving', () => {
    const live = { geometries: new Set<BufferGeometry>(), materials: new Set<Material>() };
    const watch = (root: Object3D) =>
      root.traverse(o => {
        const m = o as Mesh;
        if (!m.isMesh) return;
        if (!live.geometries.has(m.geometry)) {
          const g = m.geometry;
          live.geometries.add(g);
          g.addEventListener('dispose', () => live.geometries.delete(g));
        }
        for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
          if (live.materials.has(mat)) continue;
          live.materials.add(mat);
          mat.addEventListener('dispose', () => live.materials.delete(mat));
        }
      });
    for (let round = 0; round < 3; round++) {
      const world = new FlightWorld('w1', defaultLook, { atmosphere: { timeOfDay: 'day', weather: 'clear' } });
      watch(world.scene);
      for (const [k, w] of [...WORLDS.slice(1), 'w1' as const].entries()) {
        if (k % 2 === 0) {
          // Prepared ahead, a piece a frame, then swapped in.
          world.prepareWorld(w);
          for (let f = 0; f < 40; f++) world.update(frameAt({ clock: 1 + f / 60 }), 1 / 60);
          expect(world.preparedWorld).toBe(w);
        }
        world.setWorld(w);
        world.update(frameAt({ clock: 2 }), 1 / 60);
        watch(world.scene);
      }
      // Left mid-preparation: the half-built world is freed too.
      world.prepareWorld('w4');
      world.update(frameAt({ clock: 3 }), 1 / 60);
      world.dispose();
      expect(live.geometries.size, `geometries left after round ${round + 1}`).toBe(0);
      expect(live.materials.size, `materials left after round ${round + 1}`).toBe(0);
    }
  });
});

describe('every world keeps the forest\'s rules of drawing', () => {
  it('draws every trunk side and opening edge within 1% of H of where it counts', () => {
    const m = new Matrix4();
    const v = new Vector3();
    for (const w of WORLDS) {
      const world = new FlightWorld(w, defaultLook);
      const w3 = internals(world);
      for (const vp of VIEWPORTS)
        for (const c of [
          { width: 0.06, openingY: 0.25, openingHeight: 0.27 },
          { width: 0.09, openingY: 0.7, openingHeight: 0.34 },
        ]) {
          const x = 3.3;
          world.update(frameAt({ width: vp.width, height: vp.height, trees: [{ x, ...c }], reducedMotion: true }));
          const project = (wx: number, wy: number) => v.set(wx, wy, 0).project(world.camera).clone();
          const L = project((x - c.width / 2) * WORLD_H, 0.5 * WORLD_H);
          const R = project((x + c.width / 2) * WORLD_H, 0.5 * WORLD_H);
          const low = project(x * WORLD_H, (c.openingY - c.openingHeight / 2) * WORLD_H);
          const high = project(x * WORLD_H, (c.openingY + c.openingHeight / 2) * WORLD_H);
          let [minX, maxX, lowTop, highBottom] = [Infinity, -Infinity, -Infinity, Infinity];
          for (const t of w3.trunks)
            for (const mesh of [t.lit.mesh, t.ink.mesh]) {
              const pos = mesh.geometry.getAttribute('position');
              for (let i = 0; i < mesh.count; i++) {
                mesh.getMatrixAt(i, m);
                const upper = m.elements[5] < 0;
                for (let j = 0; j < pos.count; j++) {
                  v.fromBufferAttribute(pos, j).applyMatrix4(m).project(world.camera);
                  minX = Math.min(minX, v.x);
                  maxX = Math.max(maxX, v.x);
                  if (upper) highBottom = Math.min(highBottom, v.y);
                  else lowTop = Math.max(lowTop, v.y);
                }
              }
            }
          const view = world.currentView;
          const xH = (d: number) => (Math.abs(d) * view.visibleWidthH) / 2;
          const yH = (d: number) => (Math.abs(d) * view.visibleHeightH) / 2;
          const tag = `${w} ${vp.label} w=${c.width}`;
          expect(Math.max(xH(minX - L.x), xH(maxX - R.x)), `${tag} side`).toBeLessThan(0.01);
          expect(Math.max(yH(lowTop - low.y), yH(highBottom - high.y)), `${tag} opening edge`).toBeLessThan(0.01);
        }
      world.dispose();
    }
  });

  it('ends every tree in its leaves on every portrait screen: no trunk shows above its crown', () => {
    const ray = new Raycaster();
    const ndc = new Vector3();
    for (const w of WORLDS)
      for (const { label, width, height } of VIEWPORTS.filter(x => x.height > x.width))
        for (const treeWidth of [0.066, 0.09]) {
          const world = new FlightWorld(w, defaultLook);
          const trees = Array.from({ length: 8 }, (_, i) => ({ x: 1.2 + i * 0.37, width: treeWidth, openingY: 0.6, openingHeight: 0.34 }));
          let seen = 0;
          for (const tree of trees.slice(0, 4)) {
            world.update(frameAt({ islander: { x: tree.x - 0.2, y: 0.5, secondsSinceLift: 0.3, hovering: false }, trees, width, height, reducedMotion: true }), 0);
            world.scene.updateMatrixWorld(true);
            const wi = internals(world);
            const trunkMeshes = new Set<Object3D>(wi.trunks.flatMap(t => [t.lit.mesh, t.ink.mesh]));
            for (const mesh of [...trunkMeshes, wi.crowns.mesh]) (mesh as InstancedMesh).computeBoundingSphere();
            for (const side of [-0.48, 0, 0.48])
              for (let y = WORLD_H + 1.6; ; y += 0.15) {
                ndc.set((tree.x + side * treeWidth) * WORLD_H, y, 0).project(world.camera);
                if (ndc.y > 1) break;
                ray.setFromCamera(new Vector2(ndc.x, ndc.y), world.camera);
                const hit = ray.intersectObjects([...trunkMeshes, wi.crowns.mesh], false)[0];
                expect(hit && trunkMeshes.has(hit.object), `${w} ${label} width ${treeWidth} side ${side} y ${y.toFixed(1)}`).toBeFalsy();
                seen++;
              }
          }
          expect(seen, `${w} ${label}`).toBeGreaterThan(5);
          world.dispose();
        }
  });

  it('keeps the leaf floor soft at y = 0 and every crown above the play ceiling, in every world', () => {
    const v = new Vector3();
    for (const look of looks()) {
      for (const variant of [0, 1]) {
        const g = look.scenery.floor(look, variant);
        g.computeBoundingBox();
        expect(g.boundingBox!.max.y, `${look.id} floor ${variant}`).toBeCloseTo(0, 6);
        g.dispose();
      }
      const crown = look.scenery.crown!(look);
      const pos = crown.getAttribute('position');
      for (let i = 0; i < pos.count; i++) expect(v.fromBufferAttribute(pos, i).y, look.id).toBeGreaterThan(0);
      crown.dispose();
    }
  });
});

describe('each world\'s decoration', () => {
  it('stays far behind the playfield, and keeps still or goes under Reduce Motion', () => {
    const m = new Matrix4();
    const at = (b: Batch) => Array.from({ length: b.mesh.count }, (_, i) => (b.mesh.getMatrixAt(i, m), m.elements.slice()));
    for (const w of WORLDS) {
      const world = new FlightWorld(w, defaultLook);
      const decor = FLIGHT_LOOKS[w]!.scenery.decor;
      const d = internals(world).decor;
      world.update(frameAt({ clock: 1 }));
      const a = at(d);
      world.update(frameAt({ clock: 1.4 }));
      const b = at(d);
      if (!decor) {
        expect(d.mesh.count, w).toBe(0);
      } else {
        expect(d.mesh.count, w).toBeGreaterThan(5);
        expect(decor.z, w).toBeLessThanOrEqual(-9);
        for (const e of a) expect(e[14], w).toBeLessThanOrEqual(-9);
        // It moves when motion is allowed.
        expect(JSON.stringify(a), w).not.toBe(JSON.stringify(b));
      }
      world.update(frameAt({ clock: 2, reducedMotion: true }));
      const still = at(d);
      world.update(frameAt({ clock: 2.6, reducedMotion: true }));
      if (decor?.motion === 'twinkle') {
        expect(still.length, w).toBeGreaterThan(5);
        expect(JSON.stringify(at(d)), `${w} keeps still`).toBe(JSON.stringify(still));
      } else expect(d.mesh.count, `${w} removed`).toBe(0);
      world.dispose();
    }
  });

  it('is resolved from the look with the world\'s own sky, for every world and Home sky', () => {
    for (const w of WORLDS) for (const t of timesOfDay) expect(resolveFlightLook(w, { timeOfDay: t, weather: 'clear' }).sky).toBe(FLIGHT_LOOKS[w]!.skies[t]);
  });
});
