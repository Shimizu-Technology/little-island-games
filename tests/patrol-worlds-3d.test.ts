/**
 * PP1.12 (issue #236): Worlds 2 to 6 in real 3D. Each world has its own original Guam beach and canopy
 * scenery in its own palette, under every Home sky and weather; every wave shape, dive and W5–W6 shield gap
 * is drawn where the rules put it, within 3 u, on the proved seeds' replays; Endless eases to the next world
 * every 4 waves with no jump, no pause and no change of rules; and every world stays within the frame budget
 * and frees all it builds. The cycle is checked with a test's own set, whatever the exported PALM_3D holds
 * (World 1 and Endless since PP1.11).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { Color, Matrix4, Vector3, type BufferGeometry, type InstancedMesh, type Material, type Mesh, type Object3D, type Texture } from 'three';
import { timesOfDay, weatherKinds, type Atmosphere } from '../src/home/atmosphere';
import { accessories, defaultLook, hairStyles, hats, outfits, type IslanderLook } from '../src/islander/look';
import { outfitIds } from '../src/arcade/progress';
import { palmWorlds } from '../src/arcade/registry';
import type { WorldId } from '../src/arcade/types';
import { decodeInputs, replayInputs, type BotEngine } from '../src/arcade/games/palm-patrol/patrol/bot';
import { createPatrolIn, patrolEngine, type PatrolState } from '../src/arcade/games/palm-patrol/patrol/engine';
import { slotAt } from '../src/arcade/games/palm-patrol/patrol/grove';
import { courseFor, patrolLevels, type PatrolLevel } from '../src/arcade/games/palm-patrol/patrol/levels';
import { provedPatrol } from '../src/arcade/games/palm-patrol/patrol/proved';
import { BREAK_TICKS, TICKS_PER_SECOND } from '../src/arcade/games/palm-patrol/patrol/tuning';
import { viewIn } from '../src/arcade/games/palm-patrol/patrol/view';
import { groveFrameOf, PatrolStage, type StageView } from '../src/arcade/games/palm-patrol/play/scene';
import { sceneryAt, sceneryCycle, WAVES_PER_WORLD, worldForWave, type SceneryBlend, type SceneryWorld } from '../src/arcade/games/palm-patrol/play/scenery';
import { gpuResourcesOf, texturesOf } from '../src/arcade/games/palm-patrol/three/dispose';
import type { GroveBeetle, GroveBurst, GroveSceneFrame } from '../src/arcade/games/palm-patrol/three/frame';
import { GroveWorld } from '../src/arcade/games/palm-patrol/three/GroveWorld';
import { COCONUT_COVE, GROVE_ACTORS, resolveGroveLook, type GroveWorldId } from '../src/arcade/games/palm-patrol/three/look';
import { COS_EL, SHIELD_XS, SHIELD_Y, SIN_EL } from '../src/arcade/games/palm-patrol/three/view';
import { CROWN_SWAY, worldPropKinds } from '../src/arcade/games/palm-patrol/three/worldPieces';
import { GROVE_WORLDS, groveLookOf } from '../src/arcade/games/palm-patrol/three/worlds';
import { propShareIn, shareIn } from '../src/arcade/games/palm-patrol/three/worldScenery';
import { contrast, hexOf, lightOn, lit, rgb, type Rgb } from './helpers/crossing-colour';

// The Islander rig's look pulls in the 2D art module, which the node tests stand in for as PP1.05's tests do.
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
const LATER: readonly GroveWorldId[] = ['w2', 'w3', 'w4', 'w5', 'w6'];
/** A test's own switch with every world and Endless on, apart from the exported PALM_3D. */
const ALL_ON = new Set<WorldId | 'endless'>(['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'endless']);
const real: BotEngine = { step: patrolEngine.step!, reduce: patrolEngine.reduce };
const proofs = JSON.parse(readFileSync('tests/fixtures/patrol-proofs.json', 'utf8')) as {
  levels: Record<string, Record<string, { off: string; on: string }>>;
  endless: { waves: number; seeds: Record<string, { off: { end: number; inputs: string }; on: { end: number; inputs: string } }> };
};

type Batch = { mesh: InstancedMesh };
type Outlined = { lit: Batch; ink: Batch };
type Inside = {
  sand: Mesh; sea: Mesh; strip: Mesh; trunks: Batch; crowns: Batch; sprouts: Outlined; rims: Batch;
  shields: Record<1 | 2 | 3, Outlined>; slots: Outlined; hemi: { intensity: number; color: Color }; sun: { intensity: number; color: Color };
  props: { batches(): readonly { name: string; mesh: InstancedMesh; count: number }[] };
};
const inside = (w: GroveWorld) => w as unknown as Inside;
const scenery = (from: GroveWorldId, to = from, t = 0) => ({ from, to, t });

function frame(d: { w: number; h: number; top: number; bottom: number }, extra: Partial<GroveSceneFrame> = {}): GroveSceneFrame {
  return { islander: { x: 180 }, beetles: [], husks: [], powerUps: [], shields: [{ wear: 3 }, { wear: 3 }, { wear: 3 }], width: d.w, height: d.h, insets: { top: d.top, bottom: d.bottom }, clock: 1, reducedMotion: true, ...extra };
}
const stageAt = (o: Partial<StageView> = {}): StageView => ({ width: 390, height: 844, overlayTop: 95, clock: 1, reducedMotion: true, cheer: null, launcher: 'island', ...o });

/** A point of the 3D scene, through the real camera and framing, in logical units. */
function logical(world: GroveWorld, v: Vector3) {
  const f = world.framing;
  v.project(world.camera);
  return { x: (((v.x + 1) / 2) * f.width - f.boxLeft) / f.scale, y: (((1 - v.y) / 2) * f.height - f.boxTop) / f.scale };
}
/** Drawn outline of instance `i` of a mesh, in logical units, read through the real camera. */
function drawnBox(world: GroveWorld, mesh: InstancedMesh, i: number) {
  const m = new Matrix4(), v = new Vector3();
  mesh.updateMatrixWorld(true);
  mesh.getMatrixAt(i, m);
  m.premultiply(mesh.matrixWorld);
  const p = mesh.geometry.getAttribute('position');
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let k = 0; k < p.count; k++) {
    const q = logical(world, v.fromBufferAttribute(p, k).applyMatrix4(m));
    minX = Math.min(minX, q.x); maxX = Math.max(maxX, q.x); minY = Math.min(minY, q.y); maxY = Math.max(maxY, q.y);
  }
  return { cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, minX, maxX, minY, maxY };
}

/**
 * The drawn centre of a beetle instance: the middle of its drawn outline. An instance that is only moved and
 * puffed up (never turned, as every settled, swooping, warning and diving beetle is) keeps the same outermost
 * vertices, so those four are found once per model and projected; a turned instance projects every vertex.
 */
const extremes = new WeakMap<BufferGeometry, number[]>();
function outermost(g: BufferGeometry): number[] {
  let known = extremes.get(g);
  if (!known) {
    const p = g.getAttribute('position'), best = [0, 0, 0, 0], val = [Infinity, -Infinity, Infinity, -Infinity];
    for (let k = 0; k < p.count; k++) {
      const x = p.getX(k), y = p.getZ(k) * SIN_EL - p.getY(k) * COS_EL;
      if (x < val[0]) { val[0] = x; best[0] = k; }
      if (x > val[1]) { val[1] = x; best[1] = k; }
      if (y < val[2]) { val[2] = y; best[2] = k; }
      if (y > val[3]) { val[3] = y; best[3] = k; }
    }
    extremes.set(g, (known = best));
  }
  return known;
}
function drawnCentre(world: GroveWorld, mesh: InstancedMesh, i: number) {
  const m = new Matrix4(), v = new Vector3();
  mesh.getMatrixAt(i, m);
  const e = m.elements;
  if (Math.abs(e[1]) + Math.abs(e[2]) + Math.abs(e[4]) + Math.abs(e[6]) + Math.abs(e[8]) + Math.abs(e[9]) > 1e-9) {
    const b = drawnBox(world, mesh, i);
    return { x: b.cx, y: b.cy };
  }
  m.premultiply(mesh.matrixWorld);
  const p = mesh.geometry.getAttribute('position'), [a, b, c, d] = outermost(mesh.geometry).map(k => logical(world, v.fromBufferAttribute(p, k).applyMatrix4(m)));
  return { x: (a.x + b.x) / 2, y: (c.y + d.y) / 2 };
}
/** Every lit beetle model of a kind the grove may draw it with (a hit's flash or cracked armor included, once they exist). */
const BEETLE_MESHES: Record<GroveBeetle['kind'], RegExp> = {
  standard: /^(beetle\.lit|beetleFlash)$/,
  armored: /^(armored\.lit|armoredFlash|crackedArmor\.lit)$/,
  crown: /^(crownBeetle\.lit|crownFlash)$/,
};
function drawnBeetles(world: GroveWorld): Record<GroveBeetle['kind'], { x: number; y: number }[]> {
  const out: Record<GroveBeetle['kind'], { x: number; y: number }[]> = { standard: [], armored: [], crown: [] };
  world.scene.updateMatrixWorld(true);
  world.scene.traverse((o: Object3D) => {
    const mesh = o as InstancedMesh;
    if (!mesh.isInstancedMesh || !mesh.visible) return;
    for (const kind of ['standard', 'armored', 'crown'] as const) {
      if (!BEETLE_MESHES[kind].test(mesh.name)) continue;
      for (let i = 0; i < mesh.count; i++) out[kind].push(drawnCentre(world, mesh, i));
    }
  });
  return out;
}
const propsOf = (world: GroveWorld, w: GroveWorldId) => inside(world).props.batches().filter(b => b.name.startsWith(`${w}.`));

/** sRGB colour to CIELAB, for how far apart two colours look. */
function lab(hex: string): [number, number, number] {
  const [r, g, b] = new Color(hex).toArray() as [number, number, number];
  const X = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047, Y = 0.2126 * r + 0.7152 * g + 0.0722 * b, Z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))];
}
const deltaE = (a: string, b: string) => { const p = lab(a), q = lab(b); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };

describe('six worlds apart at a glance', () => {
  it('gives Worlds 2 to 6 their own palettes under every Home sky, named as the level map names them, in hex only', () => {
    expect(groveLookOf('w1')).toBe(COCONUT_COVE);
    for (const w of GROVE_WORLDS) {
      const look = groveLookOf(w);
      expect(look.id).toBe(w);
      expect(look.name).toBe(palmWorlds.find(x => x.id === w)!.name);
      expect(groveLookOf(w), 'built once').toBe(look);
      for (const time of timesOfDay) for (const [k, v] of Object.entries(look.skies[time])) if (typeof v === 'string') expect(v, `${w} ${time} ${k}`).toMatch(/^#[0-9A-F]{6}$/i);
    }
    expect(GROVE_WORLDS).toEqual(['w1', 'w2', 'w3', 'w4', 'w5', 'w6']);
  });

  it('tells every pair of the six worlds apart by sand, sea and canopy under every Home sky', () => {
    const gaps: Record<string, number> = {};
    for (const time of timesOfDay) {
      for (let i = 0; i < GROVE_WORLDS.length; i++) for (let j = i + 1; j < GROVE_WORLDS.length; j++) {
        const a = groveLookOf(GROVE_WORLDS[i]).skies[time], b = groveLookOf(GROVE_WORLDS[j]).skies[time];
        const sand = deltaE(a.sand, b.sand), sea = deltaE(a.sea, b.sea), canopy = deltaE(a.frond, b.frond);
        const key = `${time} ${GROVE_WORLDS[i]}/${GROVE_WORLDS[j]}`;
        gaps[key] = Math.round(sand + sea + canopy);
        // Two worlds' grounds, water and leaves together look clearly apart (a CIELAB distance of 10 is plain to see).
        expect(sand + sea + canopy, key).toBeGreaterThanOrEqual(25);
        expect(Math.max(sand, sea, canopy), key).toBeGreaterThanOrEqual(10);
      }
    }
    console.log('closest pairs of worlds (sum of sand, sea and canopy CIELAB distances):', Object.entries(gaps).sort((a, b) => a[1] - b[1]).slice(0, 5));
  });

  it('builds each later world\'s own scenery pieces, shared with no other world, and none in Coconut Cove', () => {
    expect(worldPropKinds('w1')).toEqual([]);
    const seen = new Map<string, GroveWorldId>();
    for (const w of LATER) {
      const kinds = worldPropKinds(w);
      expect(kinds.length, w).toBeGreaterThanOrEqual(2);
      for (const k of kinds) {
        expect(seen.has(k.name), `${k.name} in ${w} and ${seen.get(k.name)}`).toBe(false);
        seen.set(k.name, w);
        const g = k.build();
        expect(g.getAttribute('position').count, `${w} ${k.name}`).toBeGreaterThan(0);
        expect(g.getAttribute('color'), `${w} ${k.name}`).toBeDefined();
        g.dispose();
      }
    }
    // Breezy Palms' crowns toss furthest in the sea breeze.
    expect(Math.max(...GROVE_WORLDS.map(w => CROWN_SWAY[w]))).toBe(CROWN_SWAY.w2);
  });

  it('draws each world\'s own pieces on every screen, clear of the beetles\' sky, the rail and the Islander', () => {
    for (const w of LATER) {
      const world = new GroveWorld(defaultLook, { world: w });
      for (const d of DEVICES) {
        world.update(frame(d, { scenery: scenery(w) }));
        let shown = 0;
        for (const b of propsOf(world, w)) {
          for (let i = 0; i < b.mesh.count; i++) {
            shown++;
            const box = drawnBox(world, b.mesh, i);
            // Inside the playfield's columns a piece stays above the top Crown edge (y 42.5) or below the rail (y 545).
            if (box.maxX > 0 && box.minX < 360) expect(box.maxY < 42.5 || box.minY > 545, `${w} ${b.name} ${i} on ${d.label}: y ${box.minY.toFixed(1)} to ${box.maxY.toFixed(1)}`).toBe(true);
          }
        }
        expect(shown, `${w} on ${d.label}`).toBeGreaterThan(0);
        // No other world's pieces show.
        for (const other of GROVE_WORLDS) if (other !== w) expect(propsOf(world, other).every(b => b.mesh.count === 0)).toBe(true);
      }
      world.dispose();
    }
  });
});

/** The tones a built model shows the camera and how much of its drawn area each covers (as palm-grove-scene measures). */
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
    const rgbv: [number, number, number] = [c.getX(i), c.getY(i), c.getZ(i)];
    const key = rgbv.map(v => v.toFixed(5)).join();
    const t = tones.get(key) ?? { rgb: rgbv, n: 0 };
    t.n++; tones.set(key, t); total++;
  }
  if (geo !== g) geo.dispose();
  return [...tones.values()].map(t => ({ rgb: t.rgb, share: t.n / total })).sort((a, b) => b.share - a.share);
}

describe('every Home sky and weather, in every world', () => {
  it('keeps the beetles, husks, leaf shields and outlines high-contrast on every world\'s lit sand, and on the sand of every ease between two', () => {
    const probe = new GroveWorld(defaultLook);
    type Kind = 'beetles' | 'armored' | 'crownBeetles' | 'husks';
    const w = probe as unknown as Record<Kind, Outlined> & Inside;
    const bodies = (['beetles', 'armored', 'crownBeetles', 'husks'] as Kind[]).map(k => [k, visibleTones(w[k].lit.mesh.geometry)[0].rgb] as const);
    const shieldTones = ([1, 2, 3] as const).flatMap(wear => visibleTones(w.shields[wear].lit.mesh.geometry).map(t => [`shield wear ${wear} ${hexOf(t.rgb)}`, t.rgb] as const));
    const ink = rgb(`#${probe.materials.ink.color.getHexString()}`);
    probe.dispose();
    const report: Record<string, number> = {};
    const states: SceneryBlend[] = [...LATER.map(x => scenery(x)), ...GROVE_WORLDS.map((x, i) => scenery(x, GROVE_WORLDS[(i + 1) % GROVE_WORLDS.length], 0.5))];
    for (const s of states) {
      const world = new GroveWorld(defaultLook, { world: s.from, worlds: [s.from, s.to] });
      for (const timeOfDay of timesOfDay) for (const weather of weatherKinds) {
        const atmosphere: Atmosphere = { timeOfDay, weather };
        world.update(frame(DEVICES[2], { atmosphere, scenery: s }));
        const tag = `${s.from}${s.to !== s.from ? `→${s.to}` : ''} ${timeOfDay}/${weather}`;
        expect(inside(world).sand.visible).toBe(true);
        // The sand as the scene paints it now (an ease mixes it in place) under the scene's own lights.
        const a = rgb(resolveGroveLook(atmosphere, groveLookOf(s.from)).sky.sand), b = rgb(resolveGroveLook(atmosphere, groveLookOf(s.to)).sky.sand);
        const paint: Rgb = [0, 1, 2].map(i => a[i] + (b[i] - a[i]) * s.t) as unknown as Rgb;
        const light = lightOn(world.scene), sand = lit(paint, light);
        const check = (name: string, colour: Rgb, lighting: Rgb | null = light) => {
          const c = contrast(lighting ? lit(colour, lighting) : colour, sand);
          report[`${tag} ${name}`] = Math.round(c * 100) / 100;
          expect(c, `${name} on ${tag} sand`).toBeGreaterThanOrEqual(3);
        };
        for (const [name, colour] of bodies) check(`${name} body`, colour);
        for (const [name, colour] of shieldTones) check(name, colour);
        check('ink outline', ink, null);
        check('number badge rim', rgb(GROVE_ACTORS.badgeRim));
      }
      world.dispose();
    }
    console.log('lowest actor contrast on any world\'s lit sand:', Object.entries(report).sort((a, b) => a[1] - b[1]).slice(0, 6));
  });
});

/** The heaviest Islander a child can choose, one category at a time (as palm-grove-scene's budget test does). */
function heaviestLook(): IslanderLook {
  const count = (look: IslanderLook) => {
    const world = new GroveWorld(look);
    let t = 0;
    world.rig.root.traverse(o => { const m = o as Mesh; if (m.isMesh) t += (m.geometry.index ? m.geometry.index.count : m.geometry.getAttribute('position').count) / 3; });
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
/**
 * The spec's maximum load: 15 beetles (armored, a Crown, three warning to dive), 12 husks, 3 power-ups and 3
 * shields, with PP1.09's effects at their true peak on top. Twin Toss can net 6 beetles inside one net's
 * 0.45 s, so 6 are netted (the Crown among them), each with its own ring and hit sparkle. Three armored
 * beetles are cracked with their pip bars, a beetle of every kind flashes, and the Crown's confetti, both
 * catch sparkles, a rustle on every leaf shield, the dip and the dizzy ending stars all run at once.
 */
function maxLoad(): Pick<GroveSceneFrame, 'beetles' | 'husks' | 'powerUps' | 'shields' | 'twinToss' | 'breezeShield' | 'swoopGlow' | 'bursts' | 'islander'> {
  const beetles: GroveBeetle[] = [];
  let armored = 0;
  for (let i = 0; i < 14; i++) {
    const kind = i % 3 === 0 ? 'armored' : 'standard';
    const cracked = kind === 'armored' && armored++ < 3;
    beetles.push({
      x: 76 + (i % 5) * 52, y: 93 + Math.floor(i / 5) * 56, kind, telegraph: i < 3 ? 0.4 : undefined,
      flash: i % 2 === 0,
      ...(cracked ? { cracked: true, pips: { on: 1, of: 2 } } : {}),
      ...(i % 3 === 1 && i < 14 ? { netted: 0.2 + (i % 4) * 0.1 } : {}),
    });
  }
  beetles.push({ x: 180, y: 77, kind: 'crown', flash: true, netted: 0.3 });
  const bursts: GroveBurst[] = [];
  beetles.forEach((b, i) => {
    if (b.netted === undefined) return;
    bursts.push({ kind: 'ring', x: b.x, y: b.y, t: 0.1, seed: i }, { kind: 'hit', x: b.x, y: b.y, t: 0.05, seed: 40 + i });
  });
  bursts.push(
    { kind: 'confetti', x: 180, y: 77, t: 0.2, seed: 90 },
    { kind: 'catch-twin', x: 150, y: 560, t: 0.1, seed: 91 },
    { kind: 'catch-repair', x: 210, y: 560, t: 0.1, seed: 92 },
    ...[0, 1, 2].map(k => ({ kind: 'rustle' as const, x: 60 + k * 120, y: 500, t: 0.1, seed: 93 + k })),
  );
  return {
    beetles,
    husks: Array.from({ length: 12 }, (_, i) => ({ x: 24 + i * 28, y: 120 + i * 30 })),
    powerUps: [{ x: 60, y: 300, kind: 'twin-toss' }, { x: 180, y: 360, kind: 'leaf-repair' }, { x: 300, y: 420, kind: 'twin-toss' }],
    shields: [{ wear: 3, rustle: 0.4 }, { wear: 2, rustle: 0.3 }, { wear: 1, rustle: 0.2 }],
    twinToss: true,
    breezeShield: true,
    swoopGlow: 'both',
    bursts,
    islander: { x: 180, cheer: { reason: 'power-up', t: 0.5 }, dip: 0.5, sit: 0.5 },
  };
}

describe('budget and GPU memory, world by world', () => {
  it('stays within 120 draw calls and 120,000 triangles at maximum load in every world and every ease, on every screen', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    // The load itself: 6 netted (with 6 rings and 6 hits), 3 cracked with pips, a flash on every kind, every burst kind.
    const load = maxLoad();
    expect(load.beetles).toHaveLength(15);
    expect(load.beetles.filter(b => b.netted !== undefined)).toHaveLength(6);
    expect(load.beetles.filter(b => b.cracked && b.pips)).toHaveLength(3);
    expect(new Set(load.beetles.filter(b => b.flash).map(b => b.kind))).toEqual(new Set(['standard', 'armored', 'crown']));
    expect(new Set(load.bursts!.map(b => b.kind))).toEqual(new Set(['hit', 'ring', 'confetti', 'catch-twin', 'catch-repair', 'rustle']));
    expect(load.bursts!.filter(b => b.kind === 'ring')).toHaveLength(6);
    const look = heaviestLook();
    const peaks: Record<string, { drawCalls: number; triangles: number }> = {};
    // Each ease is measured a quarter of the way in (the old world's pieces still standing) and three quarters (the next world's).
    const states: SceneryBlend[] = [...GROVE_WORLDS.map(x => scenery(x)), ...[0.25, 0.75].flatMap(t => GROVE_WORLDS.map((x, i) => scenery(x, GROVE_WORLDS[(i + 1) % GROVE_WORLDS.length], t)))];
    for (const s of states) {
      const key = s.from === s.to ? s.from : `${s.from}→${s.to} ${s.t}`;
      for (const atmosphere of [{ timeOfDay: 'night', weather: 'fireflies' }, { timeOfDay: 'day', weather: 'rain' }, { timeOfDay: 'sunset', weather: 'leaves' }] as Atmosphere[]) {
        for (const launcher of outfitIds) {
          const world = new GroveWorld(look, { launcher, atmosphere, world: s.from, worlds: [s.from, s.to] });
          for (const d of DEVICES) {
            world.update(frame(d, { ...maxLoad(), launcher, atmosphere, reducedMotion: false, clock: 6, scenery: s }));
            const st = world.measureFrameStats();
            if (!peaks[key] || st.drawCalls > peaks[key].drawCalls || st.triangles > peaks[key].triangles) peaks[key] = { drawCalls: Math.max(st.drawCalls, peaks[key]?.drawCalls ?? 0), triangles: Math.max(st.triangles, peaks[key]?.triangles ?? 0) };
            expect.soft(st.drawCalls, `${key} ${d.label} ${launcher} draw calls`).toBeLessThanOrEqual(120);
            expect.soft(st.triangles, `${key} ${d.label} ${launcher} triangles`).toBeLessThanOrEqual(120_000);
          }
          world.dispose();
        }
      }
    }
    console.log('peak draw calls and triangles at maximum load, by world and ease:', peaks);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('frees every geometry, material and texture of a grove that showed all six worlds and every ease between them', () => {
    const world = new GroveWorld(defaultLook, { worlds: GROVE_WORLDS, atmosphere: { timeOfDay: 'sunset', weather: 'rain' } });
    const seen = new Set<BufferGeometry | Material | Texture>();
    const collect = () => {
      const { geometries, materials, textures } = gpuResourcesOf(world.scene), owned = world.ownedResources();
      for (const r of [...geometries, ...materials, ...textures, ...owned.geometries, ...owned.materials, ...owned.materials.flatMap(m => texturesOf(m))]) seen.add(r);
    };
    for (let i = 0; i < GROVE_WORLDS.length; i++) {
      const from = GROVE_WORLDS[i], to = GROVE_WORLDS[(i + 1) % GROVE_WORLDS.length];
      for (const t of [0, 0.5, 1]) { world.update(frame(DEVICES[7], { ...maxLoad(), scenery: scenery(from, to, t) })); collect(); }
    }
    const freed = new Set<unknown>();
    for (const r of seen) r.addEventListener('dispose', () => freed.add(r));
    world.dispose();
    expect([...seen].filter(r => !freed.has(r)).map(r => (r as { type?: string }).type)).toEqual([]);
  });

  it('keeps no GPU memory from one Endless round to the next, over ten rounds that each ease through the worlds', () => {
    const live = new Set<BufferGeometry | Material | Texture>();
    const held: number[] = [];
    const cycle = sceneryCycle('endless', ALL_ON) as readonly GroveWorldId[];
    for (let round = 0; round < 10; round++) {
      const stage = new PatrolStage(defaultLook, { launcher: outfitIds[round % 4], atmosphere: { timeOfDay: timesOfDay[round % 3], weather: weatherKinds[round % weatherKinds.length] }, worlds: cycle });
      const from = cycle[round % cycle.length], to = cycle[(round + 1) % cycle.length];
      const base = viewIn(courseFor('endless', 3), createPatrolIn(courseFor('endless', 3), 'endless', 3, false));
      for (const t of [0, 0.3, 0.7, 1]) stage.update(base, stageAt({ scenery: { from, to, t } }));
      stage.update(base, stageAt({ scenery: { from: to, to, t: 0 } }));
      const { geometries, materials, textures } = gpuResourcesOf(stage.grove.scene), owned = stage.grove.ownedResources();
      const mine = new Set<BufferGeometry | Material | Texture>([...geometries, ...materials, ...textures, ...owned.geometries, ...owned.materials]);
      for (const r of mine) { live.add(r); r.addEventListener('dispose', () => live.delete(r)); }
      held.push(mine.size);
      stage.dispose();
      expect(live.size, `round ${round + 1}`).toBe(0);
    }
    expect(Math.max(...held) - Math.min(...held)).toBeLessThanOrEqual(4);
  });
});

describe('Endless cycles through the worlds every 4 waves', () => {
  it('cycles only the worlds a test\'s own switch plays in 3D, Coconut Cove first, and repeats after World 6', () => {
    expect(sceneryCycle('endless', ALL_ON)).toEqual(['w1', 'w2', 'w3', 'w4', 'w5', 'w6']);
    // The exported switch ships every world on for the gate build (PP1.16), so Endless moves through all six; the
    // checkpoint build's set keeps Endless in Coconut Cove.
    expect(sceneryCycle('endless')).toEqual(['w1', 'w2', 'w3', 'w4', 'w5', 'w6']);
    expect(sceneryCycle('endless', new Set<WorldId | 'endless'>(['w1', 'endless']))).toEqual(['w1']);
    expect(sceneryCycle('endless', new Set<WorldId | 'endless'>(['endless', 'w3', 'w5']))).toEqual(['w1', 'w3', 'w5']);
    const all = sceneryCycle('endless', ALL_ON);
    expect(WAVES_PER_WORLD).toBe(4);
    for (let wave = 1; wave <= 52; wave++) expect(worldForWave(all, wave), `wave ${wave}`).toBe(all[Math.floor((wave - 1) / 4) % 6]);
    expect([1, 4, 5, 8, 9, 21, 24, 25, 28, 29].map(wave => worldForWave(all, wave))).toEqual(['w1', 'w1', 'w2', 'w2', 'w3', 'w6', 'w6', 'w1', 'w1', 'w2']);
    // A level plays in its own world from start to end, whatever the wave.
    for (const level of patrolLevels) expect(sceneryCycle(level, ALL_ON)).toEqual([level.world]);
  });

  it('eases across the 2.0 s break after every fourth wave, smoothly, with no jump, pause or change to the round', () => {
    const cycle = sceneryCycle('endless', ALL_ON);
    const seed = provedPatrol.endless.seeds[0], run = proofs.endless.seeds[seed].off;
    const course = courseFor('endless', seed), start = createPatrolIn(course, 'endless', seed, false), inputs = decodeInputs(run.inputs);
    // The round with nothing drawn, for comparison.
    const alone = replayInputs(real, start, inputs, { until: s => s.tick >= run.end });
    const stage = new PatrolStage(defaultLook, { launcher: 'island', worlds: cycle });
    const at = (b: SceneryBlend) => cycle.indexOf(b.from) + (b.to === b.from ? 0 : b.t);
    let prev: SceneryBlend | null = null, eases = 0, breakTicks = 0, waves = 0;
    const breaks: number[] = [];
    const drawn = replayInputs(real, start, inputs, {
      until: s => s.tick >= run.end,
      onState: (s: PatrolState, before: PatrolState) => {
        const v = viewIn(course, s), b = sceneryAt(v, cycle);
        if (s.wave !== before.wave) { waves++; expect(b, `wave ${s.wave} starts in its world`).toEqual({ from: worldForWave(cycle, s.wave), to: worldForWave(cycle, s.wave), t: 0 }); }
        if (s.tick === before.tick) { /* An input on the same tick moves no time on. */ }
        else if (s.stage === 'break') breakTicks++;
        else if (breakTicks) { breaks.push(breakTicks); breakTicks = 0; }
        if (prev && s.tick !== before.tick) {
          // From tick to tick the scenery moves on by at most the smooth ease's steepest step over a 2 s break.
          const step = (at(b) - at(prev) + cycle.length) % cycle.length;
          expect(step, `tick ${s.tick}`).toBeLessThanOrEqual((1.5 / BREAK_TICKS) * 1.0001);
          if (b.to !== b.from) eases = Math.max(eases, s.wave);
        }
        // Draw the grove now and then, and every few ticks of each ease, through the real board's frame.
        if (s.tick !== before.tick && (s.tick % (b.to !== b.from ? 10 : 600) === 0)) stage.update(v, stageAt({ scenery: b }));
        prev = b;
      },
    });
    expect(drawn.wave).toBeGreaterThanOrEqual(17);
    // The breaks after waves 4, 8, 12 and 16 eased into Worlds 2, 3, 4 and 5.
    expect(eases).toBe(16);
    expect(stage.grove.scenery.from).toBe('w5');
    // Every break is the same 2.0 s (in ticks), and the round is the same tick for tick as one with nothing drawn.
    for (const n of breaks) expect(n).toBe(BREAK_TICKS);
    expect(breaks.length).toBeGreaterThanOrEqual(waves - 1);
    expect(JSON.stringify(drawn)).toBe(JSON.stringify(alone));
    expect(BREAK_TICKS / TICKS_PER_SECOND).toBe(2);
    stage.dispose();
  });

  it('mixes the sand, sea and palms, the lights and each world\'s pieces in place, so the last frame of an ease is the next world, after World 6 too', () => {
    const world = new GroveWorld(defaultLook, { worlds: GROVE_WORLDS });
    const w = inside(world);
    const targets = () => [w.sand.geometry, w.sea.geometry, w.strip.geometry, w.trunks.mesh.geometry, w.crowns.mesh.geometry, w.sprouts.lit.mesh.geometry];
    const colours = () => targets().map(g => Float32Array.from(g.getAttribute('color').array as Float32Array));
    const lights = () => [w.hemi.intensity, w.sun.intensity, w.hemi.color.getHex(), w.sun.color.getHex()];
    const fresh = (x: GroveWorldId) => {
      const f = new GroveWorld(defaultLook, { world: x });
      f.update(frame(DEVICES[2], { scenery: scenery(x) }));
      const fi = inside(f), out = { colours: [fi.sand.geometry, fi.sea.geometry, fi.strip.geometry, fi.trunks.mesh.geometry, fi.crowns.mesh.geometry, fi.sprouts.lit.mesh.geometry].map(g => Float32Array.from(g.getAttribute('color').array as Float32Array)), lights: [fi.hemi.intensity, fi.sun.intensity, fi.hemi.color.getHex(), fi.sun.color.getHex()] };
      f.dispose();
      return out;
    };
    world.update(frame(DEVICES[2], { scenery: scenery('w1') }));
    for (let i = 0; i < GROVE_WORLDS.length; i++) {
      const from = GROVE_WORLDS[i], to = GROVE_WORLDS[(i + 1) % GROVE_WORLDS.length];
      const geometries = targets(), start = colours(), next = fresh(to);
      let last = start, counts: number[] = [];
      for (const t of [0.1, 0.25, 0.5, 0.75, 0.9, 1]) {
        world.update(frame(DEVICES[2], { scenery: scenery(from, to, t), clock: 2 }));
        // Nothing is rebuilt while it eases: the same pieces, their colours mixed in place.
        expect(targets(), `${from}→${to} at ${t}`).toEqual(geometries);
        targets().forEach((g, k) => expect(g).toBe(geometries[k]));
        const now = colours();
        now.forEach((c, k) => { for (let j = 0; j < c.length; j += 97) expect(c[j]).toBeCloseTo(start[k][j] + (next.colours[k][j] - start[k][j]) * t, 5); });
        last = now;
        counts = [propsOf(world, from).reduce((n, b) => n + b.mesh.count, 0), propsOf(world, to).reduce((n, b) => n + b.mesh.count, 0)];
        // The old world's pieces shrink away over the first half and the next world's grow over the second, never both at once.
        if (from !== 'w1' && t < 0.5) expect(counts[0], `${from} pieces still show at ${t}`).toBeGreaterThan(0);
        if (to !== 'w1' && t > 0.5) expect(counts[1], `${to} pieces show at ${t}`).toBeGreaterThan(0);
        expect(counts[0] > 0 && counts[1] > 0, `${from}→${to} at ${t}`).toBe(false);
        expect(propShareIn(scenery(from, to, t), from) + propShareIn(scenery(from, to, t), to)).toBeCloseTo(Math.abs(1 - 2 * t), 9);
        expect(shareIn(scenery(from, to, t), to)).toBeCloseTo(t, 9);
      }
      // The next wave starts in the next world: the very same picture as the ease's last frame, nothing rebuilt.
      world.update(frame(DEVICES[2], { scenery: scenery(to), clock: 2 }));
      targets().forEach((g, k) => expect(g).toBe(geometries[k]));
      colours().forEach((c, k) => {
        let gap = 0;
        for (let j = 0; j < c.length; j++) gap = Math.max(gap, Math.abs(c[j] - last[k][j]), Math.abs(c[j] - next.colours[k][j]));
        expect(gap, `${from}→${to} piece ${k}`).toBeLessThan(1e-6);
      });
      const [hemi, sun, hemiColour, sunColour] = lights();
      expect(hemi).toBeCloseTo(next.lights[0], 9);
      expect(sun).toBeCloseTo(next.lights[1], 9);
      expect([hemiColour, sunColour]).toEqual([next.lights[2], next.lights[3]]);
      expect(propsOf(world, from).every(b => b.mesh.count === 0) || from === to).toBe(true);
      expect(world.currentLook.id).toBe(to);
    }
    world.dispose();
  });
});

describe('every wave shape, dive and shield gap drawn where the rules put it', () => {
  it('draws every beetle of Worlds 2 to 6 within 3 u of the rules, through each proved seed\'s whole replay', () => {
    const report: Record<string, { worst: number; samples: number; dives: number; aimed: number; telegraphs: number; entering: number; shapes: number }> = {};
    const worlds = new Map<GroveWorldId, GroveWorld>();
    for (const level of patrolLevels.filter(l => l.world !== 'w1')) {
      const id = level.id, world = level.world as GroveWorldId;
      const grove = worlds.get(world) ?? worlds.set(world, new GroveWorld(defaultLook, { world })).get(world)!;
      const seed = provedPatrol.levels[id][0], proof = proofs.levels[id][seed];
      expect(proof, `${id} has a saved proof for its first proved seed`).toBeDefined();
      const course = courseFor(level, seed), start = createPatrolIn(course, level as PatrolLevel, seed, false);
      const r = (report[world] ??= { worst: 0, samples: 0, dives: 0, aimed: 0, telegraphs: 0, entering: 0, shapes: 0 });
      const settled = new Set<number>();
      let gapChecked = level.shieldGap < 0;
      const end = replayInputs(real, start, decodeInputs(proof.off), {
        onState: (s, before) => {
          if (s.tick === before.tick || s.tick % 15) return;
          const v = viewIn(course, s);
          grove.update(groveFrameOf(v, stageAt({ scenery: { from: world, to: world, t: 0 } })) as GroveSceneFrame);
          const drawn = drawnBeetles(grove), wave = course.wave(s.wave);
          r.samples++;
          // Exactly one drawn beetle for every beetle of each kind the rules have, so no miss hides behind a near neighbour.
          for (const kind of ['standard', 'armored', 'crown'] as const) {
            expect(drawn[kind].length, `${id} tick ${s.tick} ${kind} count`).toBe(v.beetles.filter(b => (b.kind === 'beetle' ? 'standard' : b.kind) === kind).length);
          }
          for (const b of v.beetles) {
            if (b.mode === 'net') continue;
            const kind = b.kind === 'beetle' ? 'standard' : b.kind;
            const near = Math.min(...drawn[kind].map(p => Math.hypot(p.x - b.x, p.y - b.y)));
            r.worst = Math.max(r.worst, near);
            expect(near, `${id} wave ${s.wave} beetle ${b.id} (${b.mode}) at ${b.x.toFixed(1)}, ${b.y.toFixed(1)}`).toBeLessThanOrEqual(3);
            if (b.mode === 'slot') {
              // The wave's authored shape (rows, arch, V, twin wings or diamond), as the rules lay out its slot.
              const st = s.beetles.find(x => x.id === b.id)!, at = slotAt(wave, wave.slots[b.id], s.form, s.marchX, s.marchY);
              expect(Math.hypot(at.x - st.x, at.y - st.y), `${id} slot`).toBeLessThan(1e-6);
              settled.add(s.wave);
            }
            if (b.mode === 'dive') { r.dives++; if (wave.dives?.aimed) r.aimed++; }
            if (b.telegraph !== null) r.telegraphs++;
            if (b.entering) r.entering++;
          }
          // One golden rim for every beetle warning before a dive.
          expect(inside(grove).rims.mesh.count, `${id} rims`).toBe(v.beetles.filter(b => b.mode !== 'net' && b.telegraph !== null).length);
          if (!gapChecked) {
            // W5–W6: the missing leaf shield's empty slot stands where the rules leave the gap, and the other two stand fresh.
            const slots = inside(grove).slots.lit.mesh, gap = level.shieldGap as 0 | 1 | 2;
            const boxes = Array.from({ length: slots.count }, (_, i) => drawnBox(grove, slots, i));
            expect(boxes.some(b => Math.abs(b.cx - SHIELD_XS[gap]) <= 3 && Math.abs(b.cy - SHIELD_Y) <= 3), `${id} gap ${gap}`).toBe(true);
            expect(v.shields[gap].gap).toBe(true);
            expect(slots.count, `${id} one empty slot`).toBe(1);
            // The other two leaf shields stand fresh in their own places.
            const fresh = inside(grove).shields[3].lit.mesh;
            for (const i of [0, 1, 2].filter(k => k !== gap)) {
              expect(v.shields[i].gap, `${id} shield ${i}`).toBeFalsy();
              expect(v.shields[i].bumps, `${id} shield ${i}`).toBe(3);
              const drawnAt = Array.from({ length: fresh.count }, (_, k) => drawnBox(grove, fresh, k));
              expect(drawnAt.some(b => Math.abs(b.cx - SHIELD_XS[i]) <= 3 && Math.abs(b.cy - SHIELD_Y) <= 3), `${id} shield ${i} drawn fresh`).toBe(true);
            }
            gapChecked = true;
          }
        },
      });
      expect(end.phase, id).toBe('cleared');
      // Every wave of the level was seen settled in its shape.
      for (let wv = 1; wv <= level.waves; wv++) expect(settled.has(wv), `${id} wave ${wv} settled`).toBe(true);
      r.shapes += settled.size;
    }
    for (const g of worlds.values()) g.dispose();
    console.log('drawn beetles against the rules, by world (worst miss in u):', report);
    for (const w of LATER) {
      const r = report[w];
      expect(r.worst, w).toBeLessThanOrEqual(3);
      expect(r.dives, `${w} dives drawn`).toBeGreaterThan(0);
      expect(r.telegraphs, `${w} telegraphs drawn`).toBeGreaterThan(0);
      expect(r.entering, `${w} swoops drawn`).toBeGreaterThan(0);
      // Dives aim at the Islander from World 4.
      if (w >= 'w4') expect(r.aimed, `${w} aimed dives drawn`).toBeGreaterThan(0);
      else expect(r.aimed, w).toBe(0);
    }
    // W5 and W6 rotate the missing shield through all three slots, level by level.
    for (const world of ['w5', 'w6'] as const) expect(new Set(patrolLevels.filter(l => l.world === world).map(l => l.shieldGap))).toEqual(new Set([0, 1, 2]));
  });
});

/** A scenery value of the pure cycle is one the grove takes as it is. */
const _check: SceneryWorld = 'w6' satisfies GroveWorldId;
void _check;
