import { describe, expect, it, vi } from 'vitest';
import { BackSide, BufferGeometry, Color, DataTexture, FrontSide, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, Raycaster, Vector2, Vector3, type InstancedMesh, type Material, type Object3D, type Texture } from 'three';
import { timesOfDay, weatherKinds, type Atmosphere } from '../src/home/atmosphere';
import { accessories, defaultLook, hairStyles, hats, outfitPalettes, outfits, type IslanderLook } from '../src/islander/look';
import { islanderStyle } from '../src/arcade/kit3d/islander';
import { outfitIds } from '../src/arcade/progress';
import { courtToScreen, type BeachMode } from '../src/arcade/games/beach-ball/play/framing';
import {
  alignmentError,
  ballCues,
  ballShadowGeometry,
  beachBallGeometry,
  bounceAltitude,
  confettiStarGeometry,
  dropRingGeometry,
  fireflyGeometry,
  floatRingGeometry,
  lagoonGeometry,
  leafGeometry,
  paddleDesignFor,
  paddleGeometry,
  PADDLE_WIDTHS,
  palmCrownGeometry,
  palmTrunkGeometry,
  PALM_REACH,
  railsGeometry,
  rainGeometry,
  rippleGeometry,
  sandGeometry,
  seaTurtleGeometry,
  sideDressingGeometry,
  snowGeometry,
  SUNNY_SANDS,
  surfSplashGeometry,
  trailGeometry,
  TRAIL_WIDTH,
  wallFlareGeometry,
  windStreakGeometry,
  writeTrail,
  BALL_R,
  BALL_SLOTS,
  BEACH_ACTORS,
  BEACH_WEATHER_COLOURS,
  BeachWorld,
  centreError,
  COURT_CLEAR,
  gpuResourcesOf,
  ndcToCourt,
  PADDLE_BACK_Y,
  PADDLE_DESIGN_IDS,
  PADDLE_DESIGNS,
  PADDLE_FRONT_Y,
  PADDLE_W_HELPER,
  PADDLE_W_NORMAL,
  PADDLE_Y,
  paddleHitbox,
  GRIP_TOP,
  GRIP_X,
  resolveBeachLook,
  RING_INNER_R,
  RING_HIT_R,
  RING_R,
  RING_Y,
  SWING_SECONDS,
  TRAIL_POINTS,
  TURTLE_REACH,
  type BeachBallFrame,
  type BeachEffectKind,
  type BeachSceneFrame,
  type DrawnBounds,
  type PaddleDesignId,
} from '../src/arcade/games/beach-ball/three';
import { contrast, hexOf, laid, lightOn, lit, rgb, type Rgb } from './helpers/crossing-colour';
import { BEACH_DEVICES } from './helpers/beach-devices';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

type Internals = {
  sand: Mesh; lagoon: Mesh; rails: { lit: Mesh; ink: Mesh };
  crowns: { mesh: InstancedMesh }; trunks: { mesh: InstancedMesh }; ripples: { mesh: InstancedMesh }; weather: { mesh: InstancedMesh };
  ring: Object3D;
  balls: { group: Object3D; lit: Mesh; ink: Mesh; shadow: Mesh; shadowMat: MeshBasicMaterial; trail: Mesh }[];
  paddles: { group: Object3D; lit: Mesh; ink: Mesh; glow: Mesh }[];
};
const inside = (w: BeachWorld) => w as unknown as Internals;

const MODES: readonly BeachMode[] = ['solo', 'together'];
type Device = (typeof BEACH_DEVICES)[number];

function frame(d: Device, extra: Partial<BeachSceneFrame> = {}): BeachSceneFrame {
  return { seats: [{ x: 180 }, { x: 180 }], balls: [], width: d.w, height: d.h, insets: { top: d.top, bottom: d.bottom }, clock: 1, reducedMotion: true, ...extra };
}

/** Drawn bounds of a mesh (or instance `i` of one), in court units, read through the real camera and framing. */
function drawn(world: BeachWorld, mesh: Mesh | InstancedMesh, i = -1): DrawnBounds {
  const m = new Matrix4(), v = new Vector3(), f = world.framing;
  mesh.updateWorldMatrix(true, false);
  if (i >= 0) (mesh as InstancedMesh).getMatrixAt(i, m); else m.identity();
  m.premultiply(mesh.matrixWorld);
  const p = mesh.geometry.getAttribute('position');
  const range = mesh.geometry.drawRange, idx = mesh.geometry.getIndex();
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  const visit = (k: number) => {
    v.fromBufferAttribute(p, k).applyMatrix4(m).project(world.camera);
    const c = ndcToCourt(f, v.x, v.y);
    minX = Math.min(minX, c.x); maxX = Math.max(maxX, c.x); minY = Math.min(minY, c.y); maxY = Math.max(maxY, c.y);
  };
  if (idx) for (let k = range.start; k < Math.min(idx.count, range.start + range.count); k++) visit(idx.getX(k));
  else for (let k = 0; k < p.count; k++) visit(k);
  return { minX, maxX, minY, maxY };
}

/** The union of drawn bounds of every lit (non-ink) mesh under a rig root. */
function drawnRig(world: BeachWorld, root: Object3D, skip: Object3D): DrawnBounds {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  root.traverse(o => {
    const m = o as Mesh;
    if (!m.isMesh || m === skip || m.material === world.materials.ink) return;
    const b = drawn(world, m);
    minX = Math.min(minX, b.minX); maxX = Math.max(maxX, b.maxX); minY = Math.min(minY, b.minY); maxY = Math.max(maxY, b.maxY);
  });
  return { minX, maxX, minY, maxY };
}

const triangles = (g: BufferGeometry) => (g.index ? g.index.count : g.getAttribute('position').count) / 3;

/**
 * How much of a geometry faces the straight-down camera, as projected areas seen from above. A face whose
 * (b - a) x (c - a) points up is drawn; one pointing down is culled. A closed solid shows equal areas both ways,
 * so a piece is wound for the camera when nothing faces down beyond what its solids hide underneath.
 */
function facing(g: BufferGeometry, only: (face: number, colour: string | null) => boolean = () => true): { up: number; down: number; worst: number } {
  const p = g.getAttribute('position'), c = g.getAttribute('color'), idx = g.getIndex();
  const range = g.drawRange, start = idx ? range.start : 0;
  const n = idx ? Math.min(idx.count, range.start + range.count) : p.count;
  let up = 0, down = 0, worst = Infinity;
  for (let k = start, face = 0; k + 2 < n; k += 3, face++) {
    const [a, b, d] = idx ? [idx.getX(k), idx.getX(k + 1), idx.getX(k + 2)] : [k, k + 1, k + 2];
    if (!only(face, c ? hexOf([c.getX(a), c.getY(a), c.getZ(a)]) : null)) continue;
    const ax = p.getX(b) - p.getX(a), az = p.getZ(b) - p.getZ(a), bx = p.getX(d) - p.getX(a), bz = p.getZ(d) - p.getZ(a);
    const y = (az * bx - ax * bz) / 2;
    if (y > 0) up += y; else down -= y;
    worst = Math.min(worst, y);
  }
  return { up, down, worst };
}

/** The tones of a geometry the straight-down camera sees most of: upward faces weighted by their area from above. */
function topTones(g: BufferGeometry): { hex: string; share: number; rgb: Rgb }[] {
  const p = g.getAttribute('position'), c = g.getAttribute('color'), idx = g.getIndex();
  const area = new Map<string, number>();
  const n = idx ? idx.count : p.count;
  let total = 0;
  for (let k = 0; k < n; k += 3) {
    const [a, b, d] = idx ? [idx.getX(k), idx.getX(k + 1), idx.getX(k + 2)] : [k, k + 1, k + 2];
    const ax = p.getX(b) - p.getX(a), az = p.getZ(b) - p.getZ(a), bx = p.getX(d) - p.getX(a), bz = p.getZ(d) - p.getZ(a);
    const s = Math.abs(ax * bz - az * bx) / 2;
    const e1 = new Vector3().fromBufferAttribute(p, b).sub(new Vector3().fromBufferAttribute(p, a));
    const e2 = new Vector3().fromBufferAttribute(p, d).sub(new Vector3().fromBufferAttribute(p, a));
    if (e1.cross(e2).normalize().y < 0.3) continue;
    const hex = hexOf([c.getX(a), c.getY(a), c.getZ(a)]);
    area.set(hex, (area.get(hex) ?? 0) + s);
    total += s;
  }
  return [...area.entries()].sort((x, y) => y[1] - x[1]).map(([hex, s]) => ({ hex, share: s / total, rgb: rgb(hex) }));
}

/** The sample points from `from` to `to` at `step`, built by the same repeated addition as a `for (v += step)` loop. */
function steps(from: number, to: number, step: number): number[] {
  const out: number[] = [];
  for (let v = from; v <= to; v += step) out.push(v);
  return out;
}

/** The first index of a sorted list whose value is at least `v`, or, when `above` is set, greater than `v`. */
function firstIndex(sorted: readonly number[], v: number, above = false): number {
  let lo = 0, hi = sorted.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (sorted[mid] < v || (above && sorted[mid] === v)) lo = mid + 1; else hi = mid; }
  return lo;
}

type TopHit = { distance: number; object: Mesh; a: number };

/**
 * The nearest hit of a straight-down ray from y = `height` at every grid point (xs[i], ys[j]), stored at i * ys.length + j.
 * It gives the same answer as `Raycaster.intersectObjects(meshes, false)[0]` at each point, by the same rules: three's own
 * `Ray.intersectTriangle`, the material's side for culling, the draw range, and on equal distances the earlier mesh, then
 * the earlier face. It walks each triangle once and tests only the grid points under its footprint, instead of testing
 * every triangle of every mesh for every point, so one rig costs milliseconds rather than seconds.
 */
function topDownHits(meshes: readonly Mesh[], xs: readonly number[], ys: readonly number[], height = 500): (TopHit | undefined)[] {
  const best: (TopHit | undefined)[] = new Array(xs.length * ys.length);
  const ray = new Raycaster().ray;
  ray.direction.set(0, -1, 0);
  const pa = new Vector3(), pb = new Vector3(), pc = new Vector3(), point = new Vector3();
  for (const mesh of meshes) {
    const material = mesh.material;
    // Every Islander part has one material and plain positions; anything else would need three's other raycast paths.
    if (Array.isArray(material)) throw new Error('topDownHits handles one material per mesh');
    if (mesh.geometry.morphAttributes.position || (mesh as { isSkinnedMesh?: boolean }).isSkinnedMesh) throw new Error('topDownHits handles plain positions only');
    mesh.updateWorldMatrix(true, false);
    const m = mesh.matrixWorld;
    // A mirrored transform flips each triangle's winding in world space, while three culls in the mesh's own space.
    const mirrored = m.determinant() < 0;
    const p = mesh.geometry.getAttribute('position'), idx = mesh.geometry.getIndex(), range = mesh.geometry.drawRange;
    const start = Math.max(0, range.start);
    const end = Math.min(idx ? idx.count : p.count, range.start + range.count);
    for (let k = start; k + 2 < end; k += 3) {
      const a = idx ? idx.getX(k) : k, b = idx ? idx.getX(k + 1) : k + 1, c = idx ? idx.getX(k + 2) : k + 2;
      pa.fromBufferAttribute(p, a).applyMatrix4(m);
      pb.fromBufferAttribute(p, b).applyMatrix4(m);
      pc.fromBufferAttribute(p, c).applyMatrix4(m);
      const [q, r] = mirrored ? [pc, pb] : [pb, pc];
      const i0 = firstIndex(xs, Math.min(pa.x, pb.x, pc.x)), i1 = firstIndex(xs, Math.max(pa.x, pb.x, pc.x), true);
      const j0 = firstIndex(ys, Math.min(pa.z, pb.z, pc.z)), j1 = firstIndex(ys, Math.max(pa.z, pb.z, pc.z), true);
      for (let i = i0; i < i1; i++) {
        for (let j = j0; j < j1; j++) {
          ray.origin.set(xs[i], height, ys[j]);
          const hit = material.side === BackSide
            ? ray.intersectTriangle(r, q, pa, true, point)
            : ray.intersectTriangle(pa, q, r, material.side === FrontSide, point);
          if (!hit) continue;
          const distance = ray.origin.distanceTo(point), at = i * ys.length + j, held = best[at];
          if (!held || distance < held.distance) best[at] = { distance, object: mesh, a };
        }
      }
    }
  }
  return best;
}

/** The heaviest Islander a child can choose, one category at a time. */
function heaviestLook(): IslanderLook {
  const count = (look: IslanderLook) => {
    const world = new BeachWorld(look, null);
    let t = 0;
    world.rig(0)!.root.traverse(o => { const m = o as Mesh; if (m.isMesh) t += triangles(m.geometry); });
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

/** Two balls with full ribbon trails mid-rally. */
function rallyBalls(): BeachBallFrame[] {
  const trail = (x: number, y: number, dy: number) => Array.from({ length: TRAIL_POINTS }, (_, i) => ({ x: x - i * 3, y: y - i * dy }));
  return [
    { x: 120, y: 250, spin: 1.2, trail: trail(120, 250, -9) },
    { x: 250, y: 400, spin: -0.4, trail: trail(250, 400, 9) },
  ];
}

describe('Beach Ball 3D: full-bleed Sunny Sands', () => {
  it('covers every screen edge to edge with sand and lagoon, shows the lagoon on every screen, and keeps the rails on the walls', () => {
    const world = new BeachWorld(defaultLook, defaultLook);
    const w = inside(world), ray = new Raycaster();
    for (const d of BEACH_DEVICES) {
      for (const mode of MODES) {
        world.update(frame(d, { mode }));
        world.scene.updateMatrixWorld(true);
        let water = 0;
        for (let i = 0; i <= 16; i++) {
          for (let j = 0; j <= 16; j++) {
            const ndc = new Vector2(-1 + (2 * i) / 16, -1 + (2 * j) / 16);
            ray.setFromCamera(ndc, world.camera);
            const hit = ray.intersectObjects([w.sand, w.lagoon], false)[0];
            expect(hit, `${d.label} ${mode} at ${ndc.x}, ${ndc.y}`).toBeDefined();
            if (hit.object === w.lagoon) water++;
          }
        }
        expect(water, `${d.label} ${mode} shows the lagoon`).toBeGreaterThan(0);
      }
    }
    // The ground pieces leave no gap: every sampled ray across the goal lines hits sand or water.
    world.update(frame(BEACH_DEVICES[1]));
    world.scene.updateMatrixWorld(true);
    for (let x = -20; x <= 380; x += 0.5) {
      for (const y of [-0.01, 0, 0.01, 599.99, 600, 600.01]) {
        ray.set(new Vector3(x, 100, y), new Vector3(0, -1, 0));
        expect(ray.intersectObjects([w.sand, w.lagoon], false).length, `${x}, ${y}`).toBeGreaterThan(0);
      }
    }
    world.dispose();
  });

  it('draws the rail logs with their inner faces exactly on the walls', () => {
    const world = new BeachWorld(defaultLook, null);
    const p = inside(world).rails.lit.geometry.getAttribute('position');
    let leftInner = -Infinity, rightInner = Infinity;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      if (x < 180) leftInner = Math.max(leftInner, x); else rightInner = Math.min(rightInner, x);
    }
    expect(Math.abs(leftInner - 0)).toBeLessThanOrEqual(1);
    expect(Math.abs(rightInner - 360)).toBeLessThanOrEqual(1);
    world.dispose();
  });

  it('keeps every palm frond outside the court, shows fronds on wide screens, and sways them only with motion on', () => {
    const world = new BeachWorld(defaultLook, null);
    const w = inside(world);
    for (const d of BEACH_DEVICES) {
      world.update(frame(d, { reducedMotion: false, clock: 3.3 }));
      for (let i = 0; i < w.crowns.mesh.count; i++) {
        const b = drawn(world, w.crowns.mesh, i);
        const overlaps = b.maxX > COURT_CLEAR.minX && b.minX < COURT_CLEAR.maxX && b.maxY > COURT_CLEAR.minY && b.minY < COURT_CLEAR.maxY;
        // A crown's drawn box can reach a corner diagonally; check its fronds' actual points.
        if (overlaps) {
          const m = new Matrix4(), v = new Vector3(), pos = w.crowns.mesh.geometry.getAttribute('position');
          w.crowns.mesh.getMatrixAt(i, m);
          for (let k = 0; k < pos.count; k++) {
            v.fromBufferAttribute(pos, k).applyMatrix4(m);
            const inCourt = v.x > COURT_CLEAR.minX && v.x < COURT_CLEAR.maxX && v.z > COURT_CLEAR.minY && v.z < COURT_CLEAR.maxY;
            expect(inCourt, `${d.label} crown ${i}`).toBe(false);
          }
        }
      }
    }
    world.update(frame(BEACH_DEVICES[3]));
    expect(w.crowns.mesh.count).toBeGreaterThan(3);
    const crowns = (clock: number, rm: boolean) => { world.update(frame(BEACH_DEVICES[3], { clock, reducedMotion: rm })); return Array.from(w.crowns.mesh.instanceMatrix.array.slice(0, w.crowns.mesh.count * 16)); };
    expect(crowns(1, true)).toEqual(crowns(7, true));
    expect(crowns(1, false)).not.toEqual(crowns(7, false));
    // Tide ripples spread with motion on and hold still under Reduce Motion.
    const ripples = (clock: number, rm: boolean) => { world.update(frame(BEACH_DEVICES[1], { clock, reducedMotion: rm })); return Array.from(w.ripples.mesh.instanceMatrix.array.slice(0, w.ripples.mesh.count * 16)); };
    expect(w.ripples.mesh.count).toBeGreaterThan(0);
    expect(ripples(1, true)).toEqual(ripples(5, true));
    expect(ripples(1, false)).not.toEqual(ripples(1.7, false));
    world.dispose();
  });

  it('winds every piece the camera sees from above toward it, so nothing is culled away', () => {
    const pieces: [string, BufferGeometry][] = [];
    for (const [time, sky] of Object.entries(SUNNY_SANDS.skies)) {
      pieces.push([`${time} sand`, sandGeometry(sky)], [`${time} lagoon`, lagoonGeometry(sky)], [`${time} side dressing`, sideDressingGeometry(sky)]);
      pieces.push([`${time} palm trunk`, palmTrunkGeometry(sky)], [`${time} palm crown`, palmCrownGeometry(sky)], [`${time} ripple`, rippleGeometry(sky)]);
    }
    pieces.push(['rails', railsGeometry()], ['float ring', floatRingGeometry()], ['turtle', seaTurtleGeometry()]);
    pieces.push(['ball', beachBallGeometry()], ['ball shadow', ballShadowGeometry()]);
    const trail = trailGeometry();
    writeTrail(trail, Array.from({ length: TRAIL_POINTS }, (_, i) => ({ x: 180 - i * 3, y: 300 - i * 9 })), BALL_R + 1);
    pieces.push(['trail moving down the court', trail]);
    const back = trailGeometry();
    writeTrail(back, Array.from({ length: TRAIL_POINTS }, (_, i) => ({ x: 180 + i * 3, y: 300 + i * 9 })), BALL_R + 1);
    pieces.push(['trail moving up the court', back]);
    for (const design of PADDLE_DESIGN_IDS) {
      for (const seat of [0, 1] as const) {
        for (const width of PADDLE_WIDTHS) {
          const { body, glow } = paddleGeometry(paddleDesignFor(design), seat, width);
          pieces.push([`${design} paddle seat ${seat} ${width} u`, body]);
          if (glow) pieces.push([`${design} paddle glow seat ${seat} ${width} u`, glow]);
        }
      }
    }
    pieces.push(['drop ring', dropRingGeometry()], ['wall flare', wallFlareGeometry()], ['surf splash', surfSplashGeometry()], ['confetti', confettiStarGeometry()], ['wind streak', windStreakGeometry()]);
    for (const [kind, colour] of Object.entries(BEACH_WEATHER_COLOURS)) {
      pieces.push([kind, kind === 'rain' ? rainGeometry(colour) : kind === 'snow' ? snowGeometry(colour) : kind === 'leaves' ? leafGeometry(colour) : fireflyGeometry(colour)]);
    }
    for (const [name, g] of pieces) {
      const { up, down } = facing(g);
      expect(up, `${name} shows the camera something`).toBeGreaterThan(0);
      // A flipped sheet adds area facing down that nothing facing up matches.
      expect(down, `${name} faces down`).toBeLessThanOrEqual(up * 1.001 + 1e-6);
      g.dispose();
    }
  });

  it('turns every palm frond up toward the camera, so a straight-down ray finds a frond, not only coconuts', () => {
    const ray = new Raycaster();
    for (const [time, sky] of Object.entries(SUNNY_SANDS.skies)) {
      const g = palmCrownGeometry(sky);
      const coconut = hexOf(rgb(sky.coconut));
      // No frond triangle faces down; edge slivers that are flat from above have no area either way.
      const fronds = facing(g, (_face, colour) => colour !== coconut);
      expect(fronds.up, `${time} fronds`).toBeGreaterThan(0);
      expect(fronds.worst, `${time} worst frond`).toBeGreaterThanOrEqual(0);
      // The crown's material culls back faces, as the scene's lit material does.
      const crown = new Mesh(g, new MeshBasicMaterial());
      crown.updateMatrixWorld(true);
      for (let f = 0; f < 7; f++) {
        const a = (f / 7) * Math.PI * 2 + 0.3, r = PALM_REACH * 0.5;
        ray.set(new Vector3(Math.cos(a) * r, 500, Math.sin(a) * r), new Vector3(0, -1, 0));
        const hit = ray.intersectObject(crown, false)[0];
        expect(hit, `${time} frond ${f}`).toBeDefined();
      }
      (crown.material as Material).dispose();
      g.dispose();
    }
  });
});

describe('Beach Ball 3D: drawn where the rules count', () => {
  it('draws every paddle design, both seats and both widths within 1 u of the rules\' capsule, everywhere on screen', () => {
    let worst = 0;
    for (const design of PADDLE_DESIGN_IDS) {
      const world = new BeachWorld(defaultLook, defaultLook, { designs: [design, design] });
      const w = inside(world);
      for (const d of BEACH_DEVICES) {
        for (const helper of [false, true]) {
          const width = helper ? PADDLE_W_HELPER : PADDLE_W_NORMAL;
          for (const t of [0, 0.5, 1]) {
            const x = width / 2 + t * (360 - width);
            world.update(frame(d, { seats: [{ x, helper, design }, { x: 360 - x, helper, design }] }));
            for (const seat of [0, 1] as const) {
              const px = seat === 0 ? x : 360 - x;
              const e = alignmentError(drawn(world, w.paddles[seat].lit), paddleHitbox(seat, px, width));
              worst = Math.max(worst, e);
              expect(e, `${design} seat ${seat} ${d.label} width ${width} at ${px}`).toBeLessThanOrEqual(1);
            }
          }
        }
      }
      world.dispose();
    }
    console.log('worst paddle drawn-versus-hitbox error (u):', worst);
  });

  it('locks each ball\'s shadow on its exact (x, y) at every altitude, everywhere on screen, and shows the three cues together', () => {
    const world = new BeachWorld(defaultLook, null);
    const w = inside(world);
    let worst = 0;
    for (const d of BEACH_DEVICES) {
      for (const [x, y] of [[14, 89], [180, 300], [346, 511], [60, 160], [300, 450], [14, 14], [346, 586]]) {
        for (const alt of [0, 9, 18]) {
          for (const rm of [false, true]) {
            world.update(frame(d, { balls: [{ x, y, alt }, { x: 360 - x, y: 600 - y, alt }], reducedMotion: rm }));
            for (let i = 0; i < BALL_SLOTS; i++) {
              const bx = i ? 360 - x : x, by = i ? 600 - y : y;
              const slot = w.balls[i];
              const shadow = drawn(world, slot.shadow);
              const e = centreError(shadow, bx, by);
              worst = Math.max(worst, e);
              expect(e, `${d.label} shadow at (${bx}, ${by}) alt ${alt}`).toBeLessThanOrEqual(1);
              const t = rm ? 0 : alt / 18;
              // The shadow shrinks 1.00x to 0.82x, the ball grows 1.00x to 1.16x and shifts 0 to 6 u.
              expect((shadow.maxX - shadow.minX) / 2).toBeCloseTo(BALL_R * (1 - 0.18 * t), 1);
              const ball = drawn(world, slot.lit);
              expect((ball.maxX - ball.minX) / 2).toBeCloseTo(BALL_R * (1 + 0.16 * t), 1);
              const shift = Math.hypot((ball.minX + ball.maxX) / 2 - bx, (ball.minY + ball.maxY) / 2 - by);
              expect(shift).toBeCloseTo(6 * t, 1);
              if (rm) expect(centreError(ball, bx, by)).toBeLessThan(1e-3);
            }
          }
        }
      }
    }
    // At paddle contact the ball sits right on its shadow, with no height cue at all.
    world.update(frame(BEACH_DEVICES[1], { balls: [{ x: 180, y: 511 }], reducedMotion: false }));
    expect(centreError(drawn(world, w.balls[0].lit), 180, 511)).toBeLessThan(1e-3);
    expect(w.balls[1].group.visible).toBe(false);
    console.log('worst shadow drawn-versus-centre error (u):', worst);
    world.dispose();
  });

  it('draws the ribbon trail behind a fast ball only with motion on, and spins the ball only with motion on', () => {
    const world = new BeachWorld(defaultLook, null);
    const w = inside(world);
    const balls = rallyBalls();
    world.update(frame(BEACH_DEVICES[1], { balls, reducedMotion: false }));
    // Each slot draws its ink then its ball, wholly above the slot before it, and every trail stays under every ball.
    for (let i = 0; i < BALL_SLOTS; i++) {
      expect([w.balls[i].ink.renderOrder, w.balls[i].lit.renderOrder]).toEqual([10 + 2 * i, 11 + 2 * i]);
      expect(w.balls[i].trail.renderOrder).toBeLessThan(w.balls[0].ink.renderOrder);
    }
    for (let i = 0; i < 2; i++) {
      expect(w.balls[i].trail.visible).toBe(true);
      const b = drawn(world, w.balls[i].trail);
      expect(b.maxY - b.minY).toBeGreaterThan(80);
      expect(w.balls[i].group.rotation.x).toBe(balls[i].spin);
    }
    world.update(frame(BEACH_DEVICES[1], { balls, reducedMotion: true }));
    for (let i = 0; i < 2; i++) {
      expect(w.balls[i].trail.visible).toBe(false);
      expect(w.balls[i].group.rotation.x).toBe(0);
    }
    world.update(frame(BEACH_DEVICES[1], { balls: [{ x: 100, y: 200 }], reducedMotion: false }));
    expect(w.balls[0].trail.visible).toBe(false);
    world.dispose();
  });

  it('keeps the ribbon trail full width at the ball, even when its newest sample repeats the ball at contact', () => {
    const world = new BeachWorld(defaultLook, null);
    const w = inside(world);
    // The newest sample sits exactly on the ball, as a rules tick that has not moved yet gives.
    const trail = Array.from({ length: TRAIL_POINTS }, (_, i) => ({ x: 180 - i * 3, y: 511 - i * 9 }));
    world.update(frame(BEACH_DEVICES[1], { balls: [{ x: 180, y: 511, trail }], reducedMotion: false }));
    const pos = w.balls[0].trail.geometry.getAttribute('position');
    const width = (i: number) => Math.hypot(pos.getX(2 * i) - pos.getX(2 * i + 1), pos.getZ(2 * i) - pos.getZ(2 * i + 1));
    expect(width(0)).toBeCloseTo(2 * BALL_R * TRAIL_WIDTH, 3);
    for (let i = 0; i < w.balls[0].trail.geometry.drawRange.count / 6; i++) expect(width(i), `point ${i}`).toBeGreaterThan(0);
    world.dispose();
  });

  it('bends the ribbon trail no more than the drawn ball itself turns, at the top of the arc and at contact', () => {
    const world = new BeachWorld(defaultLook, null);
    const w = inside(world);
    const drawnAt = (x: number, y: number) => { const c = ballCues(bounceAltitude(y), false); return { x: x + c.offsetX, y: y + c.offsetY }; };
    const angle = (a: { x: number; y: number }, b: { x: number; y: number }, c: { x: number; y: number }) => {
      const t0 = Math.atan2(b.y - a.y, b.x - a.x), t1 = Math.atan2(c.y - b.y, c.x - b.x);
      return Math.abs(Math.atan2(Math.sin(t1 - t0), Math.cos(t1 - t0)));
    };
    for (const [x, y, dy] of [[180, 300, 9], [180, 300, -9], [180, 511, 9], [180, 89, -9]] as const) {
      for (const repeat of [false, true]) {
        // Samples go back along the ball's path, newest first; some feeds repeat the ball as the newest sample.
        const trail = Array.from({ length: TRAIL_POINTS }, (_, i) => ({ x: x - (i + (repeat ? 0 : 1)) * 3, y: y - (i + (repeat ? 0 : 1)) * dy }));
        world.update(frame(BEACH_DEVICES[1], { balls: [{ x, y, trail }], reducedMotion: false }));
        const pos = w.balls[0].trail.geometry.getAttribute('position');
        const mid = (i: number) => ({ x: (pos.getX(2 * i) + pos.getX(2 * i + 1)) / 2, y: (pos.getZ(2 * i) + pos.getZ(2 * i + 1)) / 2 });
        const own = angle(drawnAt(x, y), drawnAt(x - 3, y - dy), drawnAt(x - 6, y - 2 * dy));
        const bend = angle(mid(0), mid(1), mid(2));
        expect(bend, `y ${y} dy ${dy} repeat ${repeat}`).toBeLessThanOrEqual(own + 1e-3);
        // The ribbon starts on the ball as drawn.
        expect(mid(0).x).toBeCloseTo(w.balls[0].group.position.x, 4);
        expect(mid(0).y).toBeCloseTo(w.balls[0].group.position.z, 4);
      }
    }
    world.dispose();
  });

  it('reuses the tangent before a point with no length of its own, so a stalled trail never pinches', () => {
    const g = trailGeometry();
    const points = [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 9 }, { x: 0, y: 9 }, { x: 0, y: 9 }, { x: 0, y: 18 }];
    expect(writeTrail(g, points, 1)).toBe(points.length - 1);
    const pos = g.getAttribute('position');
    for (let i = 0; i < points.length; i++) {
      const width = Math.hypot(pos.getX(2 * i) - pos.getX(2 * i + 1), pos.getZ(2 * i) - pos.getZ(2 * i + 1));
      expect(width, `point ${i}`).toBeGreaterThan(0);
      expect(Number.isFinite(pos.getX(2 * i)) && Number.isFinite(pos.getZ(2 * i))).toBe(true);
    }
    g.dispose();
  });

  it('rings the tide pool at exactly 30 u, with the napping turtle well inside, never reached by a drawn ball', () => {
    const world = new BeachWorld(defaultLook, null);
    const w = inside(world);
    const [ringLit] = w.ring.children as Mesh[];
    const turtle = w.ring.children[2];
    world.update(frame(BEACH_DEVICES[1]));
    expect(w.ring.visible).toBe(false);
    for (const d of BEACH_DEVICES) {
      for (const x of [116, 180, 244]) {
        world.update(frame(d, { ring: { x }, reducedMotion: false, clock: 2.2 }));
        expect(alignmentError(drawn(world, ringLit), { cx: x, cy: RING_Y, halfW: RING_R, halfH: RING_R })).toBeLessThanOrEqual(1);
        // Every drawn turtle point lies within TURTLE_REACH of the pool's centre, inside the ring's hole.
        let far = 0;
        turtle.updateMatrixWorld(true);
        turtle.traverse(o => {
          const m = o as Mesh;
          if (!m.isMesh) return;
          const p = m.geometry.getAttribute('position'), v = new Vector3();
          for (let k = 0; k < p.count; k++) {
            v.fromBufferAttribute(p, k).applyMatrix4(m.matrixWorld);
            far = Math.max(far, Math.hypot(v.x - x, v.z - RING_Y));
          }
        });
        expect(far).toBeLessThanOrEqual(TURTLE_REACH + 0.9);
        expect(far).toBeLessThan(RING_INNER_R);
        expect(far).toBeLessThan(RING_R);
      }
    }
    // A ball bouncing at 44 u, drawn at its largest and shifted toward the turtle, stays clear of it.
    expect(RING_HIT_R - (BALL_R * 1.16 + 6)).toBeGreaterThan(TURTLE_REACH + 0.9);
    world.dispose();
  });

  it('builds every effect mesh once, keeps each hidden until placed, and draws placed pieces where asked', () => {
    const world = new BeachWorld(defaultLook, null);
    const pools = world.effectPools;
    const kinds = Object.keys(pools) as BeachEffectKind[];
    // BB1.15 added the spark and float ring ripple pools to BB1.09's five.
    expect(kinds.length).toBe(7);
    world.update(frame(BEACH_DEVICES[1]));
    for (const k of kinds) {
      expect(pools[k].mesh.visible, k).toBe(false);
      expect(triangles(pools[k].mesh.geometry), k).toBeGreaterThan(0);
    }
    const geometryBefore = kinds.map(k => pools[k].mesh.geometry);
    world.update(frame(BEACH_DEVICES[1], { effects: kinds.map((kind, i) => ({ kind, x: 60 + i * 50, y: 300, scale: kind === 'drop-ring' ? 3 : 1 })) }));
    kinds.forEach((k, i) => {
      expect(pools[k].mesh.count, k).toBe(1);
      const b = drawn(world, pools[k].mesh, 0);
      if (k !== 'wall-flare') expect(centreError(b, 60 + i * 50, 300), k).toBeLessThanOrEqual(1);
    });
    // The drop-in ring is one ball wide at scale 1, so a later ticket shrinks it from 3x to 1x.
    expect(drawn(world, pools['drop-ring'].mesh, 0).maxX - drawn(world, pools['drop-ring'].mesh, 0).minX).toBeCloseTo(6 * BALL_R, 1);
    expect(kinds.map(k => pools[k].mesh.geometry)).toEqual(geometryBefore);
    world.dispose();
  });
});

describe('Beach Ball 3D: Islanders at their paddles', () => {
  const looks: IslanderLook[] = [
    ...hairStyles.map(hairStyle => ({ ...defaultLook, hairStyle })),
    ...hats.map(hat => ({ ...defaultLook, hat })),
    ...outfits.map(outfit => ({ ...defaultLook, outfit })),
    ...(Object.keys(outfitPalettes) as (keyof typeof outfitPalettes)[]).map(palette => ({ ...defaultLook, palette })),
  ];

  it('stands every saved Islander (face on, every hairstyle, hat, outfit and palette) at both seats, behind the paddle, hands on its back edge', () => {
    let worst = 0;
    for (const look of looks) {
      const world = new BeachWorld(look, look);
      for (const seat of [0, 1] as const) {
        const rig = world.rig(seat)!;
        // The storybook face is on: the head carries its face mesh after the lit part and its ink.
        expect(rig.head.children.length).toBe(3);
        for (const x of [43, 180, 317]) {
          world.update(frame(BEACH_DEVICES[1], { seats: [{ x }, { x }], mode: 'together' }));
          world.scene.updateMatrixWorld(true);
          // Seat 0 faces up the court (-z), and Seat 1 faces down it (+z).
          const forward = new Vector3(0, 0, -1).transformDirection(rig.root.matrixWorld);
          expect(forward.z, `${JSON.stringify(look)} seat ${seat}`).toBeCloseTo(seat === 0 ? -1 : 1, 6);
          const b = drawnRig(world, rig.root, rig.shadow);
          expect(Math.abs((b.minX + b.maxX) / 2 - x), 'centred on the paddle').toBeLessThanOrEqual(3);
          // The Islander stands behind the paddle: never over its front half, and inside the court.
          if (seat === 0) { expect(b.minY).toBeGreaterThanOrEqual(PADDLE_Y[0]); expect(b.maxY).toBeLessThanOrEqual(600); }
          else { expect(b.maxY).toBeLessThanOrEqual(PADDLE_Y[1]); expect(b.minY).toBeGreaterThanOrEqual(0); }
          for (const fore of [rig.foreL, rig.foreR]) {
            const hand = new Vector3(0, -0.28, 0).applyMatrix4(fore.matrixWorld);
            const gap = Math.abs(hand.z - PADDLE_BACK_Y[seat]);
            worst = Math.max(worst, gap);
            expect(gap, 'hand on the back edge').toBeLessThan(4);
            // The hands hold the paddle's grip knobs.
            expect(Math.abs(hand.y - GRIP_TOP), 'hand on the grip').toBeLessThan(6);
            expect(Math.abs(Math.abs(hand.x - x) - GRIP_X), 'hand over a grip').toBeLessThan(3);
          }
          // The feet stay on the sand.
          let lowest = Infinity;
          rig.root.traverse(o => {
            const m = o as Mesh;
            if (!m.isMesh || m === rig.shadow || m.material === world.materials.ink) return;
            const p = m.geometry.getAttribute('position'), v = new Vector3();
            for (let k = 0; k < p.count; k++) lowest = Math.min(lowest, v.fromBufferAttribute(p, k).applyMatrix4(m.matrixWorld).y);
          });
          expect(Math.abs(lowest), 'soles on the sand').toBeLessThan(1.5);
        }
      }
      world.dispose();
    }
    console.log('worst hand-to-back-edge distance over every look (u):', worst);
  });

  it('shows hat or hair, the top of the head, shoulders and outfit colours from straight above, for every look on both seats', () => {
    // Every look and seat is measured in plain code and every miss is listed, so one run names every failing look at once.
    const ray = new Raycaster();
    const failures: string[] = [];
    const fewest = { head: Infinity, shoulders: Infinity, armL: Infinity, armR: Infinity };
    for (const look of looks) {
      const world = new BeachWorld(look, look);
      world.update(frame(BEACH_DEVICES[1], { seats: [{ x: 180 }, { x: 180 }], mode: 'together' }));
      world.scene.updateMatrixWorld(true);
      const style = islanderStyle(look);
      const skin = `#${new Color(style.skin).getHexString()}`;
      const outfit = [style.shirt, style.shirtShade, style.trim, style.sleeveColor].map(h => `#${new Color(h).getHexString()}`);
      for (const seat of [0, 1] as const) {
        const rig = world.rig(seat)!;
        const meshes: Mesh[] = [];
        rig.root.traverse(o => { const m = o as Mesh; if (m.isMesh && m !== rig.shadow) meshes.push(m); });
        const owner = (m: Object3D) => { for (let o: Object3D | null = m; o; o = o.parent) if (o === rig.head || o === rig.spine || o === rig.armL || o === rig.armR) return o; return null; };
        const seen = new Map<Object3D, number>();
        const tones = new Set<string>();
        // One straight-down ray every 0.75 u across the rig's drawn bounds, each keeping only its nearest hit.
        const b = drawnRig(world, rig.root, rig.shadow);
        for (const hit of topDownHits(meshes, steps(b.minX, b.maxX, 0.75), steps(b.minY, b.maxY, 0.75))) {
          if (!hit || hit.object.material === world.materials.ink) continue;
          const o = owner(hit.object);
          if (o) seen.set(o, (seen.get(o) ?? 0) + 1);
          const c = hit.object.geometry.getAttribute('color');
          if (c) tones.add(hexOf([c.getX(hit.a), c.getY(hit.a), c.getZ(hit.a)]));
        }
        const label = `${JSON.stringify(look)} seat ${seat}`;
        const head = seen.get(rig.head) ?? 0, armL = seen.get(rig.armL) ?? 0, armR = seen.get(rig.armR) ?? 0;
        // The shoulders show: the torso and the tops of both arms, where the sleeves sit (long hair can cover the back).
        const shoulders = (seen.get(rig.spine) ?? 0) + armL + armR;
        fewest.head = Math.min(fewest.head, head); fewest.shoulders = Math.min(fewest.shoulders, shoulders);
        fewest.armL = Math.min(fewest.armL, armL); fewest.armR = Math.min(fewest.armR, armR);
        if (!(head > 20)) failures.push(`${label}: head seen at ${head} samples from above, needs more than 20`);
        if (!(shoulders > 8)) failures.push(`${label}: shoulders seen at ${shoulders} samples from above, needs more than 8`);
        if (!(armL > 0)) failures.push(`${label}: left arm not seen from above`);
        if (!(armR > 0)) failures.push(`${label}: right arm not seen from above`);
        // The very top of the head shows hair or a hat, never bare skin.
        const top = new Vector3(0, 0.4, 0).applyMatrix4(rig.head.matrixWorld);
        ray.set(new Vector3(top.x, 500, top.z), new Vector3(0, -1, 0));
        const crown = ray.intersectObjects(meshes, false).find(h => (h.object as Mesh).material !== world.materials.ink);
        const cc = crown && (crown.object as Mesh).geometry.getAttribute('color');
        const crownTone = crown && cc ? hexOf([cc.getX(crown.face!.a), cc.getY(crown.face!.a), cc.getZ(crown.face!.a)]) : null;
        if (!crown) failures.push(`${label}: nothing but outline over the top of the head`);
        else if (!crownTone) failures.push(`${label}: top of the head has no vertex colour`);
        else if (crownTone === skin) failures.push(`${label}: top of the head shows bare skin ${skin}`);
        // The outfit's colours show from above.
        if (!outfit.some(h => tones.has(h))) failures.push(`${label}: none of the outfit colours ${outfit.join(', ')} seen from above`);
      }
      world.dispose();
    }
    console.log('fewest samples seen from above over every look and seat:', fewest);
    expect(failures, `${failures.length} look and seat checks failed from straight above`).toEqual([]);
  });

  it('swings both arms toward the hit side, readable from straight above, on both seats', () => {
    const world = new BeachWorld(defaultLook, defaultLook);
    for (const seat of [0, 1] as const) {
      const rig = world.rig(seat)!;
      const hands = () => {
        world.scene.updateMatrixWorld(true);
        return [rig.foreL, rig.foreR].map(f => new Vector3(0, -0.28, 0).applyMatrix4(f.matrixWorld));
      };
      world.update(frame(BEACH_DEVICES[1], { mode: 'together' }));
      const rest = hands();
      for (const dir of [-1, 1] as const) {
        const seats: BeachSceneFrame['seats'] = seat === 0 ? [{ x: 180, swing: { t: SWING_SECONDS / 2, dir } }, { x: 180 }] : [{ x: 180 }, { x: 180, swing: { t: SWING_SECONDS / 2, dir } }];
        world.update(frame(BEACH_DEVICES[1], { seats, mode: 'together' }));
        const peak = hands();
        for (let i = 0; i < 2; i++) expect((peak[i].x - rest[i].x) * dir, `seat ${seat} hand ${i} swings toward ${dir}`).toBeGreaterThan(6);
        const done: BeachSceneFrame['seats'] = seat === 0 ? [{ x: 180, swing: { t: SWING_SECONDS + 0.01, dir } }, { x: 180 }] : [{ x: 180 }, { x: 180, swing: { t: SWING_SECONDS + 0.01, dir } }];
        world.update(frame(BEACH_DEVICES[1], { seats: done, mode: 'together' }));
        const after = hands();
        for (let i = 0; i < 2; i++) expect(after[i].distanceTo(rest[i])).toBeLessThan(1e-6);
      }
    }
    world.dispose();
  });

  it('cheers with both arms up and a hop, and claps with the hands meeting, standing on the sand', () => {
    const world = new BeachWorld(defaultLook, defaultLook);
    const rig = world.rig(0)!;
    const head = () => new Vector3(0, 0.2, 0).applyMatrix4(rig.head.matrixWorld);
    const hand = (f: Object3D) => new Vector3(0, -0.28, 0).applyMatrix4(f.matrixWorld);
    world.update(frame(BEACH_DEVICES[1], { seats: [{ x: 180, celebrate: { kind: 'cheer', t: 0.8 } }, { x: 180 }], mode: 'together', reducedMotion: false }));
    world.scene.updateMatrixWorld(true);
    expect(hand(rig.foreL).y).toBeGreaterThan(head().y);
    expect(hand(rig.foreR).y).toBeGreaterThan(head().y);
    // In a clap the hands meet at the beat and part a moment later.
    const gap = (t: number) => {
      world.update(frame(BEACH_DEVICES[1], { seats: [{ x: 180, celebrate: { kind: 'clap', t } }, { x: 180 }], mode: 'together', reducedMotion: false }));
      world.scene.updateMatrixWorld(true);
      return hand(rig.foreL).distanceTo(hand(rig.foreR));
    };
    const gaps = Array.from({ length: 20 }, (_, i) => gap(0.4 + i * 0.03));
    expect(Math.min(...gaps)).toBeLessThan(6);
    expect(Math.max(...gaps)).toBeGreaterThan(Math.min(...gaps) + 4);
    world.dispose();
  });

  it('leaves Seat 1 to Bibi in solo play: no Islander, the plain driftwood paddle at 86 u with the Coral diamond', () => {
    const world = new BeachWorld(defaultLook, null, { designs: ['starlight', 'starlight'] });
    const w = inside(world);
    world.update(frame(BEACH_DEVICES[1], { seats: [{ x: 180, helper: true, design: 'starlight' }, { x: 180, helper: true, design: 'explorer' }] }));
    expect(world.rig(1)).toBeNull();
    expect(world.paddleDesign(1)).toBe('island');
    expect(world.paddleDesign(0)).toBe('starlight');
    expect(alignmentError(drawn(world, w.paddles[1].lit), paddleHitbox(1, 180, 86))).toBeLessThanOrEqual(1);
    expect(alignmentError(drawn(world, w.paddles[0].lit), paddleHitbox(0, 180, 116))).toBeLessThanOrEqual(1);
    const hexes = (m: Mesh) => new Set(topTones(m.geometry).map(t => t.hex));
    expect(hexes(w.paddles[1].lit).has(BEACH_ACTORS.emblemCoral.toLowerCase())).toBe(true);
    expect(hexes(w.paddles[1].lit).has(BEACH_ACTORS.emblemTeal.toLowerCase())).toBe(false);
    expect(hexes(w.paddles[0].lit).has(BEACH_ACTORS.emblemTeal.toLowerCase())).toBe(true);
    expect(hexes(w.paddles[0].lit).has(BEACH_ACTORS.emblemCoral.toLowerCase())).toBe(false);
    // The scene holds exactly one Islander.
    let rigs = 0;
    world.scene.traverse(o => { if (o === world.rig(0)!.root) rigs++; });
    expect(rigs).toBe(1);
    world.dispose();
  });

  it('builds all four paddle designs, each with its own trim, and the Starlight paddle\'s glowing star shells', () => {
    const world = new BeachWorld(defaultLook, defaultLook);
    const w = inside(world);
    const palettes: string[] = [];
    for (const design of outfitIds) {
      world.update(frame(BEACH_DEVICES[1], { seats: [{ x: 180, design }, { x: 180, design }], mode: 'together' }));
      expect(world.paddleDesign(0)).toBe(design);
      expect(world.paddleDesign(1)).toBe(design);
      const tones = topTones(w.paddles[0].lit.geometry).map(t => t.hex);
      const glow = w.paddles[0].glow.visible ? topTones(w.paddles[0].glow.geometry).map(t => t.hex) : [];
      expect(tones).toContain(PADDLE_DESIGNS[design].wood.toLowerCase());
      expect([...tones, ...glow]).toContain(PADDLE_DESIGNS[design].trim.toLowerCase());
      expect(w.paddles[0].glow.visible).toBe(design === 'starlight');
      palettes.push(tones.slice().sort().join());
    }
    expect(new Set(palettes).size).toBe(4);
    world.dispose();
  });
});

describe('Beach Ball 3D: every Home sky and weather', () => {
  it('applies each sky and weather while the ball, paddles, drop-in ring and side rails stay high-contrast on the lit sand', () => {
    const world = new BeachWorld(defaultLook, null);
    const w = inside(world);
    const report: Record<string, number> = {};
    const sands = new Set<string>();
    for (const timeOfDay of timesOfDay) {
      for (const weather of weatherKinds) {
        const atmosphere: Atmosphere = { timeOfDay, weather };
        world.update(frame(BEACH_DEVICES[1], { atmosphere }));
        const look = resolveBeachLook(atmosphere);
        expect(world.currentLook.sky).toBe(look.sky);
        expect(w.weather.mesh.visible, `${timeOfDay} ${weather}`).toBe(weather !== 'clear');
        sands.add(look.sky.sand);
        const light = lightOn(world.scene);
        const sand = lit(look.sky.sand, light);
        const check = (name: string, colour: Rgb, lighting: Rgb | null = light) => {
          const c = contrast(lighting ? lit(colour, lighting) : colour, sand);
          report[`${timeOfDay}/${weather} ${name}`] = Math.round(c * 100) / 100;
          expect(c, `${name} on ${timeOfDay} ${weather} sand`).toBeGreaterThanOrEqual(3);
        };
        // The ball's checks cover every gore the camera sees, and its ink line.
        for (const t of topTones(w.balls[0].lit.geometry).filter(t => t.share > 0.1)) check(`ball ${t.hex}`, t.rgb);
        check('ink outline', rgb(`#${world.materials.ink.color.getHexString()}`), null);
        // Each paddle design's body is checked in the tone the camera sees most of.
        for (const design of PADDLE_DESIGN_IDS) {
          world.update(frame(BEACH_DEVICES[1], { atmosphere, seats: [{ x: 180, design }, { x: 180 }] }));
          const t = topTones(w.paddles[0].lit.geometry)[0];
          check(`${design} paddle ${t.hex}`, t.rgb);
        }
        // The side rails' main tone is checked too.
        const rail = topTones(w.rails.lit.geometry)[0];
        check(`rail ${rail.hex}`, rail.rgb);
        // The drop-in ring is drawn unlit (a basic material), so its own colour is laid over the lit sand at its own alpha.
        const pool = world.effectPools['drop-ring'].mesh;
        expect((pool.material as Material).type).toBe('MeshBasicMaterial');
        const ring = pool.geometry.getAttribute('color');
        const alpha = ring.getW(0);
        const c = contrast(laid(rgb(BEACH_ACTORS.dropRing), sand, alpha), sand);
        report[`${timeOfDay}/${weather} drop ring`] = Math.round(c * 100) / 100;
        expect(c, `drop ring on ${timeOfDay} ${weather}`).toBeGreaterThanOrEqual(3);
      }
    }
    expect(sands.size).toBe(timesOfDay.length);
    console.log('lowest actor contrast on the lit sand:', Object.entries(report).sort((a, b) => a[1] - b[1]).slice(0, 6));
    world.dispose();
  });
});

describe('Beach Ball 3D: budget and disposal', () => {
  it('stays within 120 draw calls and 120,000 triangles at maximum load, on every screen, with the heaviest Islanders', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const look = heaviestLook();
    const peak = { drawCalls: 0, triangles: 0 };
    for (const atmosphere of [{ timeOfDay: 'night', weather: 'fireflies' }, { timeOfDay: 'day', weather: 'rain' }, { timeOfDay: 'sunset', weather: 'leaves' }] as Atmosphere[]) {
      for (const design of outfitIds) {
        const world = new BeachWorld(look, look, { atmosphere, designs: [design, design] });
        for (const d of BEACH_DEVICES) {
          for (const withEffects of [false, true]) {
            // Filling every effect pool to capacity still leaves room for the later effects ticket.
            const effects = withEffects
              ? (Object.entries(world.effectPools) as [BeachEffectKind, { capacity: number }][]).flatMap(([kind, pool]) => Array.from({ length: pool.capacity }, (_, i) => ({ kind, x: 20 + (i * 37) % 320, y: 40 + (i * 53) % 520 })))
              : [];
            world.update(frame(d, {
              mode: 'together', atmosphere, reducedMotion: false, clock: 6, ring: { x: 180 }, balls: rallyBalls(), effects,
              seats: [{ x: 120, helper: true, design, swing: { t: 0.1, dir: 1 } }, { x: 240, helper: true, design, celebrate: { kind: 'clap', t: 0.5 } }],
            }));
            const st = world.measureFrameStats();
            if (st.triangles > peak.triangles) Object.assign(peak, st);
            expect(st.drawCalls, `${d.label} ${design} draw calls`).toBeLessThanOrEqual(120);
            expect(st.triangles, `${d.label} ${design} triangles`).toBeLessThanOrEqual(120_000);
            // Everything the maximum load asks for is on screen.
            const w = inside(world);
            expect(w.balls.every(b => b.group.visible && b.trail.visible)).toBe(true);
            expect(w.ring.visible && w.paddles.every(p => p.group.visible)).toBe(true);
          }
        }
        world.dispose();
      }
    }
    console.log('heaviest look', look, 'peak at maximum load', peak);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('frees every geometry, material and texture it made, recursively, each exactly once', () => {
    const world = new BeachWorld(defaultLook, defaultLook, { designs: ['starlight', 'explorer'], atmosphere: { timeOfDay: 'night', weather: 'snow' } });
    world.update(frame(BEACH_DEVICES[3], { mode: 'together', ring: { x: 180 }, balls: rallyBalls(), reducedMotion: false, seats: [{ x: 100, helper: true, design: 'starlight' }, { x: 260, design: 'explorer' }] }));
    // A textured piece nested deep in the graph proves that textures are freed too.
    const texture = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    const holder = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: texture }));
    world.rig(1)!.head.add(holder);
    const { geometries, materials, textures, instanced } = gpuResourcesOf(world.scene);
    const owned = world.ownedResources();
    for (const g of owned.geometries) geometries.add(g);
    for (const m of owned.materials) materials.add(m);
    expect(textures.has(texture)).toBe(true);
    const freed = new Map<object, number>();
    const all: (BufferGeometry | Material | Texture | InstancedMesh)[] = [...geometries, ...materials, ...textures, ...instanced];
    type Disposable = { addEventListener(type: 'dispose', listener: () => void): void };
    for (const r of all) (r as unknown as Disposable).addEventListener('dispose', () => freed.set(r, (freed.get(r) ?? 0) + 1));
    world.dispose();
    expect(all.filter(r => freed.get(r) !== 1).map(r => `${(r as { type?: string }).type} x${freed.get(r) ?? 0}`)).toEqual([]);
    expect(geometries.size).toBeGreaterThan(40);
  });

  it('frees only what it replaces: a new look frees just the old rig, and one world never frees another\'s', () => {
    const a = new BeachWorld(defaultLook, defaultLook), b = new BeachWorld(defaultLook, null);
    a.update(frame(BEACH_DEVICES[1], { mode: 'together' }));
    b.update(frame(BEACH_DEVICES[1]));
    const watch = (world: BeachWorld) => {
      const { geometries, materials } = gpuResourcesOf(world.scene);
      const all = [...geometries, ...materials, ...world.ownedResources().geometries, ...world.ownedResources().materials];
      const freed = new Set<object>();
      for (const r of all) r.addEventListener('dispose', () => freed.add(r));
      return { all, freed };
    };
    const wa = watch(a), wb = watch(b);
    const oldRig = new Set<BufferGeometry>();
    a.rig(1)!.root.traverse(o => { const m = o as Mesh; if (m.isMesh) oldRig.add(m.geometry); });
    a.setSeatLook(1, { ...defaultLook, hairStyle: 'afro-puffs', hat: 'captain-cap' });
    // Only the old rig's own geometry is freed: no material, no paddle and no other rig.
    expect([...wa.freed].every(r => oldRig.has(r as BufferGeometry))).toBe(true);
    expect([...oldRig].every(g => wa.freed.has(g))).toBe(true);
    expect(wa.freed.has(a.materials.lit) || wa.freed.has(a.materials.ink) || wa.freed.has(a.materials.shadow)).toBe(false);
    a.dispose();
    expect(wb.freed.size).toBe(0);
    b.update(frame(BEACH_DEVICES[1], { balls: rallyBalls(), reducedMotion: false }));
    b.dispose();
    expect(wb.all.every(r => wb.freed.has(r))).toBe(true);
  });

  it('frees what it replaces and grows nothing over ten rounds of changing skies, designs, widths and looks', () => {
    const world = new BeachWorld(defaultLook, defaultLook);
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
      const design = outfitIds[round % 4] as PaddleDesignId;
      world.update(frame(BEACH_DEVICES[round % BEACH_DEVICES.length], {
        mode: 'together', atmosphere, ring: round % 2 ? { x: 180 } : null, balls: rallyBalls(), clock: round, reducedMotion: false,
        seats: [{ x: 150, design, helper: round % 2 === 0 }, { x: 210, design: outfitIds[(round + 1) % 4] }],
      }));
      world.setSeatLook(round % 2 as 0 | 1, { ...defaultLook, hairStyle: hairStyles[round % hairStyles.length] });
      watch();
      const held = new Set([...gpuResourcesOf(world.scene).geometries, ...world.ownedResources().geometries]);
      expect([...live].filter(g => !held.has(g))).toEqual([]);
      sizes.push(held.size);
    }
    // Only the Starlight paddle's glow models (one per width, per seat) come and go with the design.
    expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(4);
    world.dispose();
    expect(live.size).toBe(0);
  });
});

it('maps the court the same way in the scene as on screen (sanity)', () => {
  const world = new BeachWorld(defaultLook, null);
  world.update(frame(BEACH_DEVICES[1]));
  const v = new Vector3(123, 40, 456).project(world.camera);
  const s = courtToScreen(world.framing, 123, 456);
  expect(((v.x + 1) / 2) * world.framing.width).toBeCloseTo(s.x, 3);
  expect(PADDLE_FRONT_Y[0]).toBe(525);
  world.dispose();
});
