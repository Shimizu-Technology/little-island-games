import { describe, expect, it, vi } from 'vitest';
import { Box3, BufferGeometry, DataTexture, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, Quaternion, Raycaster, Vector2, Vector3, type InstancedMesh, type Material, type Object3D, type Texture } from 'three';
import { timesOfDay, weatherKinds, type Atmosphere } from '../src/home/atmosphere';
import { accessories, defaultLook, hairStyles, hats, outfits, type IslanderLook } from '../src/islander/look';
import { outfitIds } from '../src/arcade/progress';
import {
  BEETLE_HALF_H,
  BEETLE_HALF_W,
  CAMERA_TOWARD,
  CHEER_REASONS,
  CHEER_SECONDS,
  COS_EL,
  CROWN_HALF_H,
  CROWN_HALF_W,
  DEFENSE_Y,
  DRIFT_REACH,
  DRIFT_SPEED,
  driftShadowAt,
  GROVE_ACTORS,
  GROVE_ALT,
  GroveWorld,
  gpuResourcesOf,
  HUSK_RADIUS,
  ISLANDER_Y,
  LAUNCHER_DESIGNS,
  LAUNCHER_HANDLE,
  BARREL_SWEEP,
  CART_DECK_HALF_W,
  launcherCartGeometry,
  launcherCartParts,
  resolveGroveLook,
  SHIELD_HALF_W,
  SHIELD_XS,
  SHIELD_Y,
  SIN_EL,
  SPROUT_XS,
  STANCE_YAW,
  twinTossXs,
  worldToGrove,
  type GroveBeetle,
  type GroveSceneFrame,
} from '../src/arcade/games/palm-patrol/three';
import { contrast, hexOf, lightOn, lit, rgb, type Rgb } from './helpers/crossing-colour';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const DEVICES = [
  { label: '375x667', w: 375, h: 667, top: 20, bottom: 0 },
  { label: '667x375', w: 667, h: 375, top: 0, bottom: 0 },
  { label: '390x844', w: 390, h: 844, top: 47, bottom: 34 },
  { label: '844x390', w: 844, h: 390, top: 0, bottom: 21 },
  { label: '430x932', w: 430, h: 932, top: 59, bottom: 34 },
  { label: '932x430', w: 932, h: 430, top: 0, bottom: 21 },
  { label: '744x1133', w: 744, h: 1133, top: 24, bottom: 20 },
  { label: '1133x744', w: 1133, h: 744, top: 24, bottom: 20 },
  { label: '820x1180', w: 820, h: 1180, top: 24, bottom: 20 },
  { label: '1180x820', w: 1180, h: 820, top: 24, bottom: 20 },
] as const;

type Batch = { mesh: InstancedMesh };
type Outlined = { lit: Batch; ink: Batch };
type Internals = {
  sand: Mesh; sea: Mesh; strip: Mesh;
  beetles: Outlined; armored: Outlined; crownBeetles: Outlined; crownHats: Outlined; husks: Outlined;
  bubbles: Batch; goldens: Batch; fronds: Batch; rims: Batch; shadows: Batch; drift: Batch; weather: Batch; crowns: Batch; trunks: Batch;
  shields: Record<1 | 2 | 3, Outlined>; slots: Outlined; sprouts: Outlined;
  breeze: Mesh; swoops: [Mesh, Mesh]; launcher: Object3D; barrels: { group: Object3D; lit: Mesh; ink: Mesh }[];
  cart: { lit: Mesh; ink: Mesh; glow: Mesh };
};
const inside = (w: GroveWorld) => w as unknown as Internals;

function frame(d: { w: number; h: number; top: number; bottom: number }, extra: Partial<GroveSceneFrame> = {}): GroveSceneFrame {
  return { islander: { x: 180 }, beetles: [], husks: [], powerUps: [], shields: [{ wear: 3 }, { wear: 3 }, { wear: 3 }], width: d.w, height: d.h, insets: { top: d.top, bottom: d.bottom }, clock: 1, reducedMotion: true, ...extra };
}

/** Drawn outline of instance `i` of a mesh (or a plain mesh), in logical units, read through the real camera. */
function drawnBox(world: GroveWorld, mesh: Mesh | InstancedMesh, i = -1) {
  const m = new Matrix4(), v = new Vector3(), f = world.framing;
  mesh.updateMatrixWorld(true);
  if (i >= 0) (mesh as InstancedMesh).getMatrixAt(i, m); else m.identity();
  m.premultiply(mesh.matrixWorld);
  const p = mesh.geometry.getAttribute('position');
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let k = 0; k < p.count; k++) {
    v.fromBufferAttribute(p, k).applyMatrix4(m).project(world.camera);
    // NDC to screen points to logical units.
    const x = (((v.x + 1) / 2) * f.width - f.boxLeft) / f.scale, y = (((1 - v.y) / 2) * f.height - f.boxTop) / f.scale;
    minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  return { cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, hw: (maxX - minX) / 2, hh: (maxY - minY) / 2, minX, maxX, minY, maxY };
}

function instancePosition(mesh: InstancedMesh, i: number): Vector3 {
  const m = new Matrix4();
  mesh.getMatrixAt(i, m);
  return new Vector3().setFromMatrixPosition(m);
}

function triangles(g: BufferGeometry): number {
  return (g.index ? g.index.count : g.getAttribute('position').count) / 3;
}

/** The heaviest Islander a child can choose, one category at a time (as Fruit Bat Flight's test does). */
function heaviestLook(): IslanderLook {
  const count = (look: IslanderLook) => {
    const world = new GroveWorld(look);
    let t = 0;
    world.rig.root.traverse(o => { const m = o as Mesh; if (m.isMesh) t += triangles(m.geometry); });
    world.dispose();
    return t;
  };
  let look: IslanderLook = { ...defaultLook };
  const pick = <K extends keyof IslanderLook>(key: K, options: readonly IslanderLook[K][]) => {
    let best = options[0], most = -1;
    for (const option of options) { const t = count({ ...look, [key]: option }); if (t > most) { most = t; best = option; } }
    look = { ...look, [key]: best };
  };
  pick('hairStyle', hairStyles);
  pick('hat', hats);
  pick('outfit', outfits);
  pick('accessory', accessories);
  return look;
}

/** The spec's maximum load: 15 beetles (armored, a Crown, three warning to dive), 12 husks, 3 power-ups, 3 shields. */
function maxLoad(): Pick<GroveSceneFrame, 'beetles' | 'husks' | 'powerUps' | 'shields' | 'twinToss' | 'breezeShield' | 'swoopGlow'> {
  const beetles: GroveBeetle[] = [];
  for (let i = 0; i < 14; i++) beetles.push({ x: 76 + (i % 5) * 52, y: 93 + Math.floor(i / 5) * 56, kind: i % 3 === 0 ? 'armored' : 'standard', telegraph: i < 3 ? 0.4 : undefined });
  beetles.push({ x: 180, y: 77, kind: 'crown' });
  return {
    beetles,
    husks: Array.from({ length: 12 }, (_, i) => ({ x: 24 + i * 28, y: 120 + i * 30 })),
    powerUps: [{ x: 60, y: 300, kind: 'twin-toss' }, { x: 180, y: 360, kind: 'leaf-repair' }, { x: 300, y: 420, kind: 'twin-toss' }],
    shields: [{ wear: 3 }, { wear: 2 }, { wear: 1 }],
    twinToss: true,
    breezeShield: true,
    swoopGlow: 'both',
  };
}

describe('Palm Patrol grove: full-bleed Coconut Cove', () => {
  it('covers every screen edge to edge with sand and sea: no letterbox margins, no borders', () => {
    const world = new GroveWorld(defaultLook);
    const w = inside(world), ray = new Raycaster();
    for (const d of DEVICES) {
      world.update(frame(d));
      world.scene.updateMatrixWorld(true);
      for (let i = 0; i <= 10; i++) {
        for (let j = 0; j <= 10; j++) {
          const ndc = new Vector2(-1 + (2 * i) / 10, -1 + (2 * j) / 10);
          ray.setFromCamera(ndc, world.camera);
          const hit = ray.intersectObjects([w.sand, w.sea], false)[0];
          expect(hit, `${d.label} at ${ndc.x}, ${ndc.y}`).toBeDefined();
        }
      }
      // Some sunlit sea and the canopy both show on every screen.
      const f = world.framing;
      expect(f.viewBottom, d.label).toBeGreaterThan(574);
      expect(w.crowns.mesh.count, d.label).toBeGreaterThan(3);
    }
    world.dispose();
  });

  it('draws the palms at the defense line y = 500, and the sea and canopy clear of the play area', () => {
    const world = new GroveWorld(defaultLook);
    const w = inside(world);
    world.update(frame(DEVICES[7]));
    const strip = drawnBox(world, w.strip);
    expect(Math.abs(strip.cy - DEFENSE_Y)).toBeLessThanOrEqual(3);
    for (let i = 0; i < w.sprouts.lit.mesh.count; i++) {
      const p = instancePosition(w.sprouts.lit.mesh, i);
      expect(worldToGrove(p.x, p.y, p.z).y).toBeCloseTo(DEFENSE_Y, 3);
      expect(SPROUT_XS).toContain(p.x);
      // Outside the Islander's rail, so Coco never rolls through a young palm.
      expect(p.x < 28 - 18 || p.x > 332 + 18).toBe(true);
    }
    expect(w.sprouts.lit.mesh.count).toBeGreaterThan(0);
    // No canopy frond reaches down into the beetles' rows (the highest Crown edge is y = 42.5).
    for (let i = 0; i < w.crowns.mesh.count; i++) {
      const b = drawnBox(world, w.crowns.mesh, i);
      if (b.maxX > 0 && b.minX < 360) expect(b.maxY, `crown ${i}`).toBeLessThan(42.5);
    }
    world.dispose();
  });

  it('keeps every drifting shadow exactly as dark as the sky asks, overlapping lobes and neighbours included', () => {
    const world = new GroveWorld(defaultLook);
    const w = inside(world);
    // One geometry, lobes painted by their darkest (not summed): the peak alpha is exactly 1.
    const colour = w.drift.mesh.geometry.getAttribute('color');
    const alphas = Array.from({ length: colour.count }, (_, i) => colour.getW(i));
    expect(Math.max(...alphas)).toBeCloseTo(1, 9);
    expect(Math.min(...alphas)).toBeGreaterThanOrEqual(0);
    for (const timeOfDay of timesOfDay) {
      world.update(frame(DEVICES[2], { atmosphere: { timeOfDay, weather: 'clear' } }));
      const material = w.drift.mesh.material as MeshBasicMaterial;
      expect(material.opacity * Math.max(...alphas), timeOfDay).toBeCloseTo(resolveGroveLook({ timeOfDay, weather: 'clear' }).sky.driftShadow, 9);
    }
    // No two shadows ever overlap, at any moment of the wrap: sunlight is only blocked once.
    for (let t = 0; t < 1300 / DRIFT_SPEED; t += 0.5) {
      const all = Array.from({ length: 9 }, (_, i) => driftShadowAt(i, t, false));
      for (let i = 0; i < all.length; i++) {
        for (let j = i + 1; j < all.length; j++) {
          const a = all[i], b = all[j];
          // Reach is measured on the sand: logical y is world z × sin 70°.
          const apart = Math.hypot(a.x - b.x, (a.y - b.y) / SIN_EL);
          expect(apart, `shadows ${i} and ${j} at ${t}s`).toBeGreaterThan(DRIFT_REACH * (a.scale + b.scale));
        }
      }
    }
    // Every triangle that carries any shadow lies within DRIFT_REACH of the geometry's middle.
    const pos = w.drift.mesh.geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i += 3) {
      if (Math.max(colour.getW(i), colour.getW(i + 1), colour.getW(i + 2)) === 0) continue;
      for (let k = i; k < i + 3; k++) expect(Math.hypot(pos.getX(k), pos.getZ(k))).toBeLessThanOrEqual(DRIFT_REACH);
    }
    world.dispose();
  });

  it('drifts high cloud and leaf shadows down the beach at 3.0% H/s, and holds them still under Reduce Motion', () => {
    expect(DRIFT_SPEED).toBeCloseTo(18, 9);
    for (let i = 0; i < 9; i++) {
      const a = driftShadowAt(i, 2, false), b = driftShadowAt(i, 2.5, false);
      // Wrapping aside, every shadow moves 9 u (1.5% H) in half a second, straight down.
      if (b.y > a.y) expect(b.y - a.y).toBeCloseTo(9, 9);
      expect(b.x).toBe(a.x);
      expect(driftShadowAt(i, 2, true)).toEqual(driftShadowAt(i, 40, true));
    }
    // Read through the scene: the same shadow is drawn 18 u lower one second later.
    const world = new GroveWorld(defaultLook);
    const w = inside(world);
    const at = (clock: number, rm: boolean) => {
      world.update(frame(DEVICES[2], { clock, reducedMotion: rm }));
      return Array.from({ length: w.drift.mesh.count }, (_, i) => { const p = instancePosition(w.drift.mesh, i); return worldToGrove(p.x, p.y, p.z); });
    };
    const before = at(3, false), after = at(4, false);
    // Pair each shadow with itself one second later (same x), dropping any that wrapped to the top.
    const moved = before.flatMap(p => {
      const q = after.find(r => r.x === p.x);
      return q && q.y > p.y ? [q.y - p.y] : [];
    });
    expect(moved.length).toBeGreaterThan(0);
    for (const dy of moved) expect(dy).toBeCloseTo(18, 3);
    expect(at(3, true)).toEqual(at(9, true));
    // Canopy fronds stop swaying under Reduce Motion too.
    const crowns = (clock: number) => { world.update(frame(DEVICES[2], { clock, reducedMotion: true })); return Array.from(w.crowns.mesh.instanceMatrix.array); };
    expect(crowns(1)).toEqual(crowns(7));
    world.dispose();
  });
});

describe('Palm Patrol grove: actors drawn where the rules count them', () => {
  it('centres every beetle, Crown, husk, power-up and shield within 3 u of its logical place, everywhere on screen, and fills its collision box', () => {
    const world = new GroveWorld(defaultLook);
    const w = inside(world);
    let worst = { centre: 0, box: 0 };
    const spots: [number, number][] = [];
    for (const x of [18, 100, 180, 260, 342]) for (const y of [21, 93, 149, 208, 330, 479, 579]) spots.push([x, y]);
    for (const d of DEVICES) {
      for (const [x, y] of spots) {
        world.update(frame(d, {
          beetles: [{ x, y, kind: 'standard' }, { x, y, kind: 'armored' }, { x, y, kind: 'crown' }],
          husks: [{ x, y }],
          powerUps: [{ x, y, kind: 'twin-toss' }, { x, y, kind: 'leaf-repair' }],
        }));
        const check = (mesh: InstancedMesh, i: number, hw: number | null, hh: number | null, tag: string) => {
          const b = drawnBox(world, mesh, i);
          const centre = Math.max(Math.abs(b.cx - x), Math.abs(b.cy - y));
          worst.centre = Math.max(worst.centre, centre);
          expect(centre, `${d.label} ${tag} centre at (${x}, ${y})`).toBeLessThanOrEqual(3);
          if (hw !== null && hh !== null) {
            const box = Math.max(Math.abs(b.hw - hw), Math.abs(b.hh - hh));
            worst.box = Math.max(worst.box, box);
            expect(box, `${d.label} ${tag} box`).toBeLessThanOrEqual(3);
          }
        };
        check(w.beetles.lit.mesh, 0, BEETLE_HALF_W, BEETLE_HALF_H, 'beetle');
        check(w.armored.lit.mesh, 0, BEETLE_HALF_W, BEETLE_HALF_H, 'armored');
        check(w.crownBeetles.lit.mesh, 0, CROWN_HALF_W, CROWN_HALF_H, 'crown');
        check(w.husks.lit.mesh, 0, HUSK_RADIUS, HUSK_RADIUS, 'husk');
        check(w.bubbles.mesh, 0, null, null, 'bubble');
        check(w.goldens.mesh, 0, null, null, 'golden coconut');
        check(w.fronds.mesh, 0, null, null, 'emerald frond');
      }
      // Shields at x = 72, 180, 288 on y = 450, as wide as the lane each one guards.
      for (const wear of [3, 2, 1] as const) {
        world.update(frame(d, { shields: [{ wear }, { wear }, { wear }] }));
        for (let i = 0; i < 3; i++) {
          const b = drawnBox(world, w.shields[wear].lit.mesh, i);
          expect(Math.abs(b.cx - SHIELD_XS[i]), `${d.label} shield ${wear}`).toBeLessThanOrEqual(3);
          expect(Math.abs(b.cy - SHIELD_Y), `${d.label} shield ${wear}`).toBeLessThanOrEqual(3);
          expect(Math.abs(b.hw - SHIELD_HALF_W), `${d.label} shield ${wear} width`).toBeLessThanOrEqual(3);
        }
      }
    }
    console.log('worst drawn-versus-counted difference (u):', worst);
    world.dispose();
  });

  it('drops every contact shadow straight down onto the sand, at y + alt·cos θ', () => {
    const world = new GroveWorld(defaultLook);
    const w = inside(world);
    world.update(frame(DEVICES[2], { beetles: [{ x: 90, y: 150, kind: 'standard' }], husks: [{ x: 200, y: 300 }], powerUps: [{ x: 270, y: 400, kind: 'leaf-repair' }] }));
    const want = [[90, 150 + GROVE_ALT.beetle * COS_EL], [200, 300 + GROVE_ALT.husk * COS_EL], [270, 400 + GROVE_ALT.powerUp * COS_EL]];
    const got = Array.from({ length: w.shadows.mesh.count }, (_, i) => instancePosition(w.shadows.mesh, i));
    for (const [x, y] of want) {
      const s = got.find(p => Math.abs(p.x - x) < 1e-9);
      expect(s, `shadow under ${x}`).toBeDefined();
      expect(s!.y).toBeLessThan(1);
      expect(worldToGrove(s!.x, 0, s!.z).y).toBeCloseTo(y, 3);
    }
    world.dispose();
  });

  it('puffs a warning beetle up only slightly, keeps it inside 3 u of its box, and rings it in gold', () => {
    const world = new GroveWorld(defaultLook);
    const w = inside(world);
    for (const t of [0, 0.2, 0.31, 0.6, 1]) {
      world.update(frame(DEVICES[2], { beetles: [{ x: 180, y: 208, kind: 'standard', telegraph: t }, { x: 100, y: 149, kind: 'crown', telegraph: t }] }));
      const b = drawnBox(world, w.beetles.lit.mesh, 0), c = drawnBox(world, w.crownBeetles.lit.mesh, 0);
      expect(Math.abs(b.hw - BEETLE_HALF_W)).toBeLessThanOrEqual(3);
      expect(Math.abs(b.hh - BEETLE_HALF_H)).toBeLessThanOrEqual(3);
      expect(Math.abs(c.cx - 100)).toBeLessThanOrEqual(3);
      expect(w.rims.mesh.count).toBe(2);
      const rim = drawnBox(world, w.rims.mesh, 0);
      expect(Math.abs(rim.cx - 180)).toBeLessThan(0.5);
      expect(rim.hw).toBeGreaterThan(BEETLE_HALF_W);
    }
    world.update(frame(DEVICES[2], { beetles: [{ x: 180, y: 208, kind: 'standard' }] }));
    expect(w.rims.mesh.visible).toBe(false);
    world.dispose();
  });
});

describe('Palm Patrol grove: the Islander behind Coco', () => {
  it('stands every saved Islander (face on, every hairstyle, hat and outfit) centred on (x, 515), behind the launcher, hands on the push bar', () => {
    const looks: IslanderLook[] = [
      ...hairStyles.map(hairStyle => ({ ...defaultLook, hairStyle })),
      ...hats.map(hat => ({ ...defaultLook, hat })),
      ...outfits.map(outfit => ({ ...defaultLook, outfit })),
    ];
    let worst = 0;
    for (const look of looks) {
      const world = new GroveWorld(look);
      const rig = world.rig;
      // The storybook face is on: the head carries its face mesh after the lit part and its ink.
      expect(rig.head.children.length).toBe(3);
      for (const x of [28, 180, 332]) {
        world.update(frame(DEVICES[2], { islander: { x } }));
        world.scene.updateMatrixWorld(true);
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        rig.root.traverse(o => {
          const m = o as Mesh;
          if (!m.isMesh || m === rig.shadow || m.material === world.materials.ink) return;
          const b = drawnBox(world, m);
          minX = Math.min(minX, b.minX); maxX = Math.max(maxX, b.maxX); minY = Math.min(minY, b.minY); maxY = Math.max(maxY, b.maxY);
        });
        const off = Math.max(Math.abs((minX + maxX) / 2 - x), Math.abs((minY + maxY) / 2 - ISLANDER_Y));
        worst = Math.max(worst, off);
        expect(off, `${JSON.stringify(look)} at ${x}`).toBeLessThanOrEqual(3);
        // Behind Coco: the cart is between the Islander and the canopy.
        const launcher = inside(world).launcher;
        expect(rig.root.position.z).toBeGreaterThan(launcher.position.z);
        const bar = new Vector3(...LAUNCHER_HANDLE).add(launcher.position);
        for (const fore of [rig.foreL, rig.foreR]) {
          const hand = new Vector3(0, -0.28, 0).applyMatrix4(fore.matrixWorld);
          expect(Math.abs(hand.z - bar.z), 'hand over the bar').toBeLessThan(4);
          expect(Math.abs(hand.y - bar.y), 'hand at bar height').toBeLessThan(10);
        }
      }
      world.dispose();
    }
    console.log('Islander centre, worst over every look (u):', worst);
  });

  it('stands in a 3/4 stance facing the canopy, and glances back to smile and cheer for each reason', () => {
    const world = new GroveWorld(defaultLook);
    const rig = world.rig;
    const toCamera = new Vector3(...CAMERA_TOWARD);
    const facing = () => {
      world.scene.updateMatrixWorld(true);
      return new Vector3(0, 0, -1).applyQuaternion(rig.head.getWorldQuaternion(new Quaternion())).normalize();
    };
    world.update(frame(DEVICES[2]));
    expect(facing().dot(toCamera)).toBeLessThan(0);
    expect(rig.root.rotation.y).toBeCloseTo(STANCE_YAW, 9);
    expect(STANCE_YAW).toBeGreaterThan((20 * Math.PI) / 180);
    expect(STANCE_YAW).toBeLessThan((45 * Math.PI) / 180);
    for (const reason of CHEER_REASONS) {
      const d = CHEER_SECONDS[reason];
      world.update(frame(DEVICES[2], { islander: { x: 180, cheer: { reason, t: d / 2 } }, reducedMotion: false }));
      expect(facing().dot(toCamera), reason).toBeGreaterThan(0.6);
      // Both arms up.
      expect(new Vector3(0, -0.28, 0).applyMatrix4(rig.foreL.matrixWorld).y).toBeGreaterThan(55);
      world.update(frame(DEVICES[2], { islander: { x: 180, cheer: { reason, t: d + 0.01 } } }));
      expect(rig.root.rotation.y, `${reason} ends back in stance`).toBeCloseTo(STANCE_YAW, 9);
    }
    world.dispose();
  });

  it('shows both eyes to the camera at the peak of a cheer, for every hairstyle and hat', () => {
    // Matches the head ellipsoid in src/arcade/kit3d/islander.ts.
    const RX = 0.2, RY = 0.204, RZ = 0.196, CY = 0.16, EYE_X = 0.072, EYE_Y = 0.148;
    const facePoint = (x: number, y: number) => {
      const dx = x / RX, dy = (y - CY) / RY, z = -RZ * Math.sqrt(Math.max(0.02, 1 - dx * dx - dy * dy));
      const n = new Vector3(x / (RX * RX), (y - CY) / (RY * RY), z / (RZ * RZ)).normalize();
      return new Vector3(x, y, z).addScaledVector(n, 0.012);
    };
    const toCamera = new Vector3(...CAMERA_TOWARD), ray = new Raycaster();
    const blocked: string[] = [];
    for (const hairStyle of hairStyles) {
      for (const hat of hats) {
        const world = new GroveWorld({ ...defaultLook, hairStyle, hat, accessory: 'none' });
        const rig = world.rig;
        world.update(frame(DEVICES[2], { islander: { x: 180, cheer: { reason: 'wave-clear', t: 0.6 } } }));
        world.scene.updateMatrixWorld(true);
        const [headLit, headInk, face] = rig.head.children as Mesh[];
        for (const side of [-1, 1]) {
          for (const [dx, dy] of [[0, 0], [0, 0.02], [0.016 * side, 0.008]]) {
            const p = facePoint(side * EYE_X + dx, EYE_Y + dy).applyMatrix4(rig.head.matrixWorld);
            ray.set(p.clone().addScaledVector(toCamera, 400), toCamera.clone().negate());
            const hit = ray.intersectObjects([headLit, headInk, face], false)[0];
            if (hit?.object !== face) blocked.push(`${hairStyle} + ${hat} eye ${side}`);
          }
        }
        world.dispose();
      }
    }
    expect(blocked).toEqual([]);
  });
});

describe('Palm Patrol grove: models', () => {
  it('builds all four Coco launcher and basket designs, and a second parallel barrel only during Twin Toss', () => {
    expect(Object.keys(LAUNCHER_DESIGNS).sort()).toEqual([...outfitIds].sort());
    const bodies = outfitIds.map(id => launcherCartGeometry(LAUNCHER_DESIGNS[id]));
    // Each design is its own model, not a recolour of one shape.
    const sizes = new Set(bodies.map(b => b.body.getAttribute('position').count));
    expect(sizes.size).toBe(4);
    expect(bodies.filter(b => b.glow).length).toBe(1);
    for (const b of bodies) { b.body.dispose(); b.glow?.dispose(); }

    const world = new GroveWorld(defaultLook);
    const w = inside(world);
    for (const id of outfitIds) {
      for (const x of [28, 180, 332]) {
        world.update(frame(DEVICES[0], { islander: { x }, launcher: id, twinToss: false }));
        expect(world.launcherDesign).toBe(id);
        expect(w.barrels.map(b => b.group.visible)).toEqual([true, false]);
        world.update(frame(DEVICES[0], { islander: { x }, launcher: id, twinToss: true }));
        expect(w.barrels.map(b => b.group.visible)).toEqual([true, true]);
        // The barrels sit right under where the pair of nets launches.
        const xs = w.barrels.map(b => w.launcher.position.x + b.group.position.x);
        expect(xs).toEqual(twinTossXs(x));
      }
      expect(w.cart.glow.visible).toBe(id === 'starlight');
    }
    world.dispose();
  });

  it('keeps both Twin Toss barrels mounted on Coco along the whole rail, clear of every design\'s trimmings', () => {
    const world = new GroveWorld(defaultLook);
    const w = inside(world);
    const box = new Box3();
    // Cart-space extent of a barrel mesh as drawn (its group sits at the barrel's offset).
    const extent = (m: Mesh, dx: number) => { m.geometry.computeBoundingBox(); return box.copy(m.geometry.boundingBox!).translate(new Vector3(dx, 0, 0)).clone(); };
    for (const id of outfitIds) {
      // No trimming of this design reaches into the space the barrels and their arms sweep.
      const { decor, glow } = launcherCartParts(LAUNCHER_DESIGNS[id]);
      for (const part of [...decor, ...glow]) {
        part.computeBoundingBox();
        const b = part.boundingBox!;
        const clear = b.min.z >= BARREL_SWEEP.z[1] || b.max.z <= BARREL_SWEEP.z[0] || b.min.y >= BARREL_SWEEP.y[1] || b.max.x <= BARREL_SWEEP.x[0] || b.min.x >= BARREL_SWEEP.x[1];
        expect(clear, `${id} trimming at z ${b.min.z.toFixed(1)}..${b.max.z.toFixed(1)}, y ${b.min.y.toFixed(1)}..${b.max.y.toFixed(1)}`).toBe(true);
        part.dispose();
      }
      for (let x = 28; x <= 332; x += 2) {
        world.update(frame(DEVICES[0], { islander: { x }, launcher: id, twinToss: false }));
        // One barrel: plain, on the middle of the deck.
        const solo = extent(w.barrels[0].lit, w.barrels[0].group.position.x);
        expect(solo.min.x).toBeGreaterThanOrEqual(-CART_DECK_HALF_W);
        expect(solo.max.x).toBeLessThanOrEqual(CART_DECK_HALF_W);
        world.update(frame(DEVICES[0], { islander: { x }, launcher: id, twinToss: true }));
        const pair = twinTossXs(x);
        expect(w.barrels.map(b => w.launcher.position.x + b.group.position.x)).toEqual(pair);
        w.barrels.forEach((b, i) => {
          const offset = b.group.position.x, lit = extent(b.lit, offset), ink = extent(b.ink, offset);
          const at = `${id} x ${x} barrel ${i} at ${offset.toFixed(1)}`;
          // Its crossbar arm runs at least 8 u into the deck, toward the middle and not past it.
          const into = offset < 0 ? lit.max.x : -lit.min.x;
          expect(into, at).toBeGreaterThanOrEqual(-CART_DECK_HALF_W + 8);
          expect(Math.abs(offset < 0 ? lit.max.x : lit.min.x), at).toBeLessThanOrEqual(CART_DECK_HALF_W - 2);
          // Past the deck's edge, it stands on its own outrigger wheel.
          if (Math.abs(offset) > CART_DECK_HALF_W) expect(lit.min.y, at).toBeLessThanOrEqual(0.01);
          // And the whole barrel, outline included, stays inside the sweep the trimmings keep clear of.
          expect(ink.min.z, at).toBeGreaterThanOrEqual(BARREL_SWEEP.z[0]);
          expect(ink.max.z, at).toBeLessThanOrEqual(BARREL_SWEEP.z[1]);
          expect(ink.max.y, at).toBeLessThanOrEqual(BARREL_SWEEP.y[1]);
          expect(ink.min.x, at).toBeGreaterThanOrEqual(BARREL_SWEEP.x[0]);
          expect(ink.max.x, at).toBeLessThanOrEqual(BARREL_SWEEP.x[1]);
        });
      }
    }
    world.dispose();
  });

  it('shows three wear states and the empty slot for the leaf shields', () => {
    const world = new GroveWorld(defaultLook);
    const w = inside(world);
    world.update(frame(DEVICES[2], { shields: [{ wear: 3 }, { wear: 1 }, { wear: 0, gap: true }] }));
    expect([w.shields[3].lit.mesh.count, w.shields[2].lit.mesh.count, w.shields[1].lit.mesh.count, w.slots.lit.mesh.count]).toEqual([1, 0, 1, 1]);
    world.update(frame(DEVICES[2], { shields: [{ wear: 2 }, { wear: 0 }, { wear: 2 }] }));
    expect([w.shields[3].lit.mesh.count, w.shields[2].lit.mesh.count, w.shields[1].lit.mesh.count, w.slots.lit.mesh.count]).toEqual([0, 2, 0, 1]);
    // Wear shows as chewed cells: fewer pieces each step.
    const verts = ([3, 2, 1] as const).map(k => w.shields[k].lit.mesh.geometry.getAttribute('position').count);
    expect(verts[0]).toBeGreaterThan(verts[1]);
    expect(verts[1]).toBeGreaterThan(verts[2]);
    world.dispose();
  });

  it('shows the breeze shield, swoop glows and the Crown spinning only when asked, and spins the crown only with motion on', () => {
    const world = new GroveWorld(defaultLook);
    const w = inside(world);
    world.update(frame(DEVICES[2]));
    expect([w.breeze.visible, w.swoops[0].visible, w.swoops[1].visible]).toEqual([false, false, false]);
    world.update(frame(DEVICES[2], { breezeShield: true, swoopGlow: 'left' }));
    expect([w.breeze.visible, w.swoops[0].visible, w.swoops[1].visible]).toEqual([true, true, false]);
    // The breeze shield stands along the palm defense line, across the whole screen.
    const breeze = drawnBox(world, w.breeze);
    expect(breeze.maxY).toBeLessThanOrEqual(DEFENSE_Y + 1);
    expect(breeze.minX).toBeLessThan(world.framing.viewLeft);
    expect(breeze.maxX).toBeGreaterThan(world.framing.viewRight);
    // The swoop glows sit at the upper sides of the canopy.
    world.update(frame(DEVICES[2], { swoopGlow: 'both' }));
    for (const [i, x] of [[0, 0], [1, 360]] as const) {
      const b = drawnBox(world, w.swoops[i]);
      expect(Math.abs(b.cx - x)).toBeLessThan(10);
      expect(b.cy).toBeLessThan(150);
    }
    const crownAt = (clock: number, rm: boolean) => {
      world.update(frame(DEVICES[2], { clock, reducedMotion: rm, beetles: [{ x: 180, y: 141, kind: 'crown' }] }));
      return Array.from(w.crownHats.lit.mesh.instanceMatrix.array.slice(0, 16));
    };
    expect(crownAt(1, false)).not.toEqual(crownAt(1.5, false));
    expect(crownAt(1, true)).toEqual(crownAt(1.5, true));
    world.dispose();
  });
});

/**
 * The tones a built model shows the camera and how much of its drawn area each covers: its
 * triangles rasterised straight down the 70° view at a quarter unit, nearest face winning.
 */
function visibleTones(g: BufferGeometry): { rgb: [number, number, number]; share: number }[] {
  const geo = g.index ? g.toNonIndexed() : g;
  const p = geo.getAttribute('position'), c = geo.getAttribute('color'), res = 4;
  const pts: [number, number, number][] = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    pts.push([x * res, (z * SIN_EL - y * COS_EL) * res, y * SIN_EL + z * COS_EL]);
  }
  const x0 = Math.min(...pts.map(q => q[0])), y0 = Math.min(...pts.map(q => q[1]));
  const W = Math.ceil(Math.max(...pts.map(q => q[0])) - x0) + 2, H = Math.ceil(Math.max(...pts.map(q => q[1])) - y0) + 2;
  const depth = new Float32Array(W * H).fill(-Infinity), owner = new Int32Array(W * H).fill(-1);
  for (let i = 0; i < p.count; i += 3) {
    const [a, b, d] = [pts[i], pts[i + 1], pts[i + 2]];
    const area = (b[0] - a[0]) * (d[1] - a[1]) - (d[0] - a[0]) * (b[1] - a[1]);
    if (Math.abs(area) < 1e-9) continue;
    for (let py = Math.floor(Math.min(a[1], b[1], d[1]) - y0); py <= Math.ceil(Math.max(a[1], b[1], d[1]) - y0); py++) {
      for (let px = Math.floor(Math.min(a[0], b[0], d[0]) - x0); px <= Math.ceil(Math.max(a[0], b[0], d[0]) - x0); px++) {
        const X = px + x0 + 0.5, Y = py + y0 + 0.5;
        const w0 = ((b[0] - X) * (d[1] - Y) - (d[0] - X) * (b[1] - Y)) / area, w1 = ((d[0] - X) * (a[1] - Y) - (a[0] - X) * (d[1] - Y)) / area, w2 = 1 - w0 - w1;
        if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        const z = w0 * a[2] + w1 * b[2] + w2 * d[2], k = py * W + px;
        if (z > depth[k]) { depth[k] = z; owner[k] = i; }
      }
    }
  }
  const tones = new Map<string, { rgb: [number, number, number]; n: number }>();
  let total = 0;
  for (const i of owner) {
    if (i < 0) continue;
    const rgb: [number, number, number] = [c.getX(i), c.getY(i), c.getZ(i)];
    const key = rgb.map(v => v.toFixed(5)).join();
    const t = tones.get(key) ?? { rgb, n: 0 };
    t.n++; tones.set(key, t); total++;
  }
  if (geo !== g) geo.dispose();
  return [...tones.values()].map(t => ({ rgb: t.rgb, share: t.n / total })).sort((a, b) => b.share - a.share);
}

describe('Palm Patrol grove: every Home sky and weather', () => {
  it('applies each sky and weather while the built beetles, husks, shields and outlines stay high-contrast on the lit sand', () => {
    const world = new GroveWorld(defaultLook);
    const w = inside(world);
    // Colours read from the geometries the scene actually draws, not from the palette.
    const bodies = { beetle: w.beetles, armored: w.armored, crown: w.crownBeetles, husk: w.husks };
    const shields = ([1, 2, 3] as const).map(wear => [`shield wear ${wear}`, visibleTones(w.shields[wear].lit.mesh.geometry)] as const);
    const shieldTones = new Set(shields.flatMap(([, tones]) => tones.map(t => hexOf(t.rgb))));
    // Every leaf tone shows in some wear state, and wear 1 is olive and dried brown, no fresh green.
    for (const leaf of [GROVE_ACTORS.shieldDeep, GROVE_ACTORS.shieldMid, GROVE_ACTORS.shieldLight, GROVE_ACTORS.shieldWorn]) expect(shieldTones.has(leaf.toLowerCase()), leaf).toBe(true);
    expect(shields[0][1].map(t => hexOf(t.rgb))).not.toContain(GROVE_ACTORS.shieldDeep.toLowerCase());
    const sands = new Set<string>();
    const report: Record<string, number> = {};
    for (const timeOfDay of timesOfDay) {
      for (const weather of weatherKinds) {
        const atmosphere: Atmosphere = { timeOfDay, weather };
        world.update(frame(DEVICES[2], { atmosphere }));
        const look = resolveGroveLook(atmosphere);
        expect(world.currentLook.sky).toBe(look.sky);
        expect(w.weather.mesh.visible, `${timeOfDay} ${weather}`).toBe(weather !== 'clear');
        sands.add(look.sky.sand);
        // Colours as the scene's own lights show them on an upward face (the camera looks down at 70°).
        const light = lightOn(world.scene);
        const sand = lit(look.sky.sand, light);
        const check = (name: string, colour: Rgb, lighting: Rgb | null = light) => {
          const c = contrast(lighting ? lit(colour, lighting) : colour, sand);
          report[`${timeOfDay}/${weather} ${name}`] = Math.round(c * 100) / 100;
          expect(c, `${name} on ${timeOfDay} ${weather} sand`).toBeGreaterThanOrEqual(3);
        };
        // Each actor's body: the tone covering most of what the camera sees of it.
        for (const [name, b] of Object.entries(bodies)) check(`${name} body ${hexOf(visibleTones(b.lit.mesh.geometry)[0].rgb)}`, visibleTones(b.lit.mesh.geometry)[0].rgb);
        // Shields: every tone of every wear state (leaves, coir cord and stakes), since wear shows by tone.
        for (const [name, tones] of shields) for (const t of tones) check(`${name} ${hexOf(t.rgb)} (${Math.round(t.share * 100)}%)`, t.rgb);
        // Smaller accents (eyes, wings, the husk's net) sit inside the dark outline every actor wears.
        check('ink outline', rgb(`#${world.materials.ink.color.getHexString()}`), null);
        // Number Grove badges have no geometry yet (they arrive with the overlay): their palette.
        check('number badge rim', rgb(GROVE_ACTORS.badgeRim));
        expect(contrast(rgb(GROVE_ACTORS.badgeDigit), rgb(GROVE_ACTORS.badge))).toBeGreaterThanOrEqual(7);
      }
    }
    expect(sands.size).toBe(timesOfDay.length);
    const lowest = Object.entries(report).sort((a, b) => a[1] - b[1]).slice(0, 6);
    console.log('lowest actor contrast on the lit sand:', lowest);
    world.dispose();
  });
});

describe('Palm Patrol grove: budget and disposal', () => {
  it('stays within 120 draw calls and 120,000 triangles at maximum load, on every screen, with the heaviest Islander', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const look = heaviestLook();
    const peaks: Record<string, { drawCalls: number; triangles: number }> = {};
    for (const atmosphere of [{ timeOfDay: 'night', weather: 'fireflies' }, { timeOfDay: 'day', weather: 'rain' }, { timeOfDay: 'sunset', weather: 'leaves' }] as Atmosphere[]) {
      for (const launcher of outfitIds) {
        const world = new GroveWorld(look, { launcher, atmosphere });
        for (const d of DEVICES) {
          for (const x of [28, 180, 332]) {
            world.update(frame(d, { ...maxLoad(), islander: { x, cheer: { reason: 'power-up', t: 0.5 } }, launcher, atmosphere, reducedMotion: false, clock: 6 }));
            const st = world.measureFrameStats();
            const key = `${d.label}`;
            if (!peaks[key] || st.triangles > peaks[key].triangles) peaks[key] = st;
            expect(st.drawCalls, `${key} ${launcher} draw calls`).toBeLessThanOrEqual(120);
            expect(st.triangles, `${key} ${launcher} triangles`).toBeLessThanOrEqual(120_000);
          }
        }
        world.dispose();
      }
    }
    console.log('heaviest look', look, 'peak at maximum load', peaks);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('frees every geometry, material and texture, recursively, on dispose', () => {
    const world = new GroveWorld(defaultLook, { launcher: 'starlight', atmosphere: { timeOfDay: 'night', weather: 'snow' } });
    world.update(frame(DEVICES[3], { ...maxLoad(), atmosphere: { timeOfDay: 'night', weather: 'snow' } }));
    // A textured piece nested deep in the graph proves textures are freed too.
    const texture = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    const holder = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: texture }));
    world.rig.head.add(holder);
    const { geometries, materials, textures } = gpuResourcesOf(world.scene);
    const owned = world.ownedResources();
    for (const g of owned.geometries) geometries.add(g);
    for (const m of owned.materials) materials.add(m);
    expect(textures.has(texture)).toBe(true);
    const freed = new Set<BufferGeometry | Material | Texture>();
    const all = [...geometries, ...materials, ...textures];
    for (const r of all) r.addEventListener('dispose', () => freed.add(r));
    world.dispose();
    const missed = all.filter(r => !freed.has(r));
    expect(missed.map(r => (r as { type?: string }).type)).toEqual([]);
    expect(geometries.size).toBeGreaterThan(40);
  });

  it('frees what it replaces and grows nothing over ten rounds of changing skies, launchers and looks', () => {
    const world = new GroveWorld(defaultLook);
    const live = new Set<BufferGeometry>();
    const created = new Set<BufferGeometry>();
    const watch = () => {
      const { geometries } = gpuResourcesOf(world.scene);
      for (const g of [...geometries, ...world.ownedResources().geometries]) {
        if (created.has(g)) continue;
        created.add(g);
        live.add(g);
        g.addEventListener('dispose', () => live.delete(g));
      }
    };
    watch();
    const sizes: number[] = [];
    for (let round = 0; round < 10; round++) {
      const atmosphere: Atmosphere = { timeOfDay: timesOfDay[round % 3], weather: weatherKinds[round % weatherKinds.length] };
      world.update(frame(DEVICES[round % DEVICES.length], { ...maxLoad(), atmosphere, launcher: outfitIds[round % 4], clock: round }));
      world.setIslanderLook({ ...defaultLook, hairStyle: hairStyles[round % hairStyles.length] });
      watch();
      // Only what the world currently holds is alive.
      const held = new Set([...gpuResourcesOf(world.scene).geometries, ...world.ownedResources().geometries]);
      expect([...live].filter(g => !held.has(g))).toEqual([]);
      sizes.push(held.size);
    }
    expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(2);
    world.dispose();
    expect(live.size).toBe(0);
  });
});

it('keeps logical altitudes consistent with the camera (sanity)', () => {
  expect(SIN_EL ** 2 + COS_EL ** 2).toBeCloseTo(1, 12);
});
