/**
 * PROTOTYPE (p1.21, design round only; never merges). World 1's raised look, added on top of today's
 * scene without touching the rules or the trees' counted shapes:
 *
 * - Light: a warmer, lower key light, a warm rim (back) light so edges glow against the haze, softer fill.
 * - Depth: two haze veils between the distance layers and slow warm light shafts through the canopy.
 * - Foliage: a hanging canopy band above the playfield, mid-ground bushes behind it, ferns in front of
 *   the leaf floor (all outside the playfield's band).
 * - Trees: leafy fringes and hanging vines round each opening's edges. They are soft edges (never counted)
 *   and flick when the ride's wing passes close, so a wing brushing a tree reads as meant.
 * - Golden fruit: a warm glow and a twinkle behind each one.
 * - Effects: a soft puff ring and sparkles on a hit, a golden burst on a golden fruit, small sparkles on
 *   trail fruit and a ring of dust and leaves on a landing.
 */
import {
  AdditiveBlending,
  CanvasTexture,
  Color,
  DirectionalLight,
  DoubleSide,
  Euler,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type HemisphereLight,
  type Texture,
} from 'three';
import { merge } from '../../../../kit3d/paint';
import type { FlightWorld } from '../FlightWorld';
import type { FlightSceneFrame } from '../frame';
import { noise, Sheet, softLeaf } from '../pieces';
import { WORLD_H } from '../view';

type P3 = [number, number, number];
const _m = new Matrix4(),
  _p = new Vector3(),
  _q = new Quaternion(),
  _s = new Vector3(),
  _e = new Euler();

/** A soft round glow (white centre fading out), drawn once on a small canvas. */
function glowTexture(inner = 'rgba(255,255,255,1)', mid = 'rgba(255,255,255,0.35)'): Texture | null {
  const doc = (globalThis as { document?: Document }).document;
  if (!doc) return null;
  const c = doc.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, inner);
  r.addColorStop(0.35, mid);
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  return new CanvasTexture(c);
}

/** A vertical veil: clear at the top, the haze colour at the bottom (an alpha gradient on a canvas). */
function veilTexture(color: string, top: number, bottom: number): Texture | null {
  const doc = (globalThis as { document?: Document }).document;
  if (!doc) return null;
  const c = doc.createElement('canvas');
  c.width = 4;
  c.height = 256;
  const g = c.getContext('2d')!;
  const col = new Color(color);
  const rgb = `${Math.round(col.r * 255)},${Math.round(col.g * 255)},${Math.round(col.b * 255)}`;
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, `rgba(${rgb},${top})`);
  grad.addColorStop(0.55, `rgba(${rgb},${(top + bottom) * 0.5})`);
  grad.addColorStop(1, `rgba(${rgb},${bottom})`);
  g.fillStyle = grad;
  g.fillRect(0, 0, 4, 256);
  return new CanvasTexture(c);
}

/** A light shaft: bright down its middle, soft at both sides and fading toward its foot. */
function shaftTexture(): Texture | null {
  const doc = (globalThis as { document?: Document }).document;
  if (!doc) return null;
  const c = doc.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const g = c.getContext('2d')!;
  for (let y = 0; y < 256; y++) {
    const fade = Math.pow(1 - y / 256, 1.4);
    const grad = g.createLinearGradient(0, 0, 64, 0);
    grad.addColorStop(0, 'rgba(255,240,200,0)');
    grad.addColorStop(0.5, `rgba(255,240,200,${0.9 * fade})`);
    grad.addColorStop(1, 'rgba(255,240,200,0)');
    g.fillStyle = grad;
    g.fillRect(0, y, 64, 1);
  }
  return new CanvasTexture(c);
}

/** One canopy clump: overlapping soft leaves, darker inside, lighter at the lit tips, hanging down. */
function canopyClump(seed: number, light: string, mid: string, deep: string): BufferGeometry {
  const s = new Sheet();
  for (let i = 0; i < 24; i++) {
    const a = noise(seed + i * 3.1),
      b = noise(seed + i * 5.7);
    const x = (a - 0.5) * 3.0,
      y = -b * 0.75 + Math.abs(a - 0.5) * 0.5;
    const tone = i < 8 ? deep : i < 16 ? mid : light;
    softLeaf(s, x, y, i * 0.012, 0.5 + b * 0.22, 0.32 + a * 0.14, Math.PI * (0.8 + 0.4 * noise(seed + i)), tone, deep, 10);
  }
  // Two short vines, leaves overlapping all the way down.
  for (let v = 0; v < 2; v++) {
    const vx = (noise(seed + 40 + v) - 0.5) * 2.2,
      len = 0.45 + noise(seed + 50 + v) * 0.3;
    for (let k = 0; k < 7; k++) {
      const y = -0.55 - (k / 7) * len;
      softLeaf(s, vx + Math.sin(k * 1.7 + v) * 0.04, y, 0.3, 0.11, 0.07, Math.PI * (k % 2 ? 0.75 : 1.25), k % 2 ? mid : light, deep, 7);
    }
  }
  return s.geometry();
}

/** A fern frond fan for the foreground, leaves pointing up and out. */
function fernClump(seed: number, light: string, deep: string): BufferGeometry {
  const s = new Sheet();
  for (let f = 0; f < 7; f++) {
    const ang = (f / 6 - 0.5) * 1.9 + (noise(seed + f) - 0.5) * 0.2;
    const len = 1.1 + noise(seed + 10 + f) * 0.6;
    for (let k = 1; k <= 6; k++) {
      const u = k / 6;
      const x = Math.sin(ang) * len * u,
        y = Math.cos(ang) * len * u - u * u * 0.35;
      softLeaf(s, x, y, f * 0.01, 0.24 * (1.2 - u * 0.6), 0.12, ang + (k % 2 ? 0.9 : -0.9), k % 2 ? light : deep, deep, 8);
    }
  }
  return s.geometry();
}

/**
 * A leafy fringe for one opening edge, built with its edge at y = 0 and the trunk below (y < 0). Leaves
 * fan out sideways and down the trunk; a few short tips lean toward the opening (a soft edge, as today's
 * cuff). `hang` adds vines (the upper edge, mirrored, so they hang down into the light).
 */
function fringeGeometry(light: string, mid: string, deep: string, flower: string, hang: boolean, seed: number): BufferGeometry {
  const s = new Sheet();
  const leaves = 15;
  for (let i = 0; i < leaves; i++) {
    const side = i % 2 ? 1 : -1;
    const a = noise(seed + i * 1.7);
    const along = -0.05 - a * 0.55;
    const x = side * (0.42 + noise(seed + i * 2.3) * 0.32);
    const z = (noise(seed + i * 4.1) - 0.3) * 0.9;
    const tip = side > 0 ? -Math.PI * (0.35 + a * 0.3) : Math.PI * (0.35 + a * 0.3);
    softLeaf(s, x, along, z, 0.26 + a * 0.1, 0.12, tip, i % 3 === 0 ? light : i % 3 === 1 ? mid : deep, deep, 9);
  }
  // Short tips curling over the edge (soft, a little into the opening).
  for (let i = 0; i < 5; i++) {
    const x = (i / 4 - 0.5) * 0.8;
    softLeaf(s, x, 0.04, 0.5, 0.1, 0.16, (i / 4 - 0.5) * 1.2, light, mid, 7);
  }
  // Two small flowers tucked in.
  for (const [fx, fz] of [[-0.35, 0.55], [0.4, 0.5]] as const) {
    for (let k = 0; k < 5; k++) softLeaf(s, fx + Math.cos((k / 5) * Math.PI * 2) * 0.07, -0.12 + Math.sin((k / 5) * Math.PI * 2) * 0.07, fz, 0.06, 0.06, (k / 5) * Math.PI * 2, flower, flower, 6);
  }
  if (hang) {
    for (let v = 0; v < 2; v++) {
      const vx = (v ? 0.22 : -0.26) + (noise(seed + v) - 0.5) * 0.08;
      const len = 1.4 + noise(seed + 9 + v) * 1.0;
      // Down the trunk's face (the upper fringe is turned over, so this runs up the trunk, away from the opening).
      for (let k = 0; k < 13; k++) softLeaf(s, vx + Math.sin(k * 0.9 + v) * 0.05, -0.2 - (k / 13) * len, 0.52, 0.1, 0.065, Math.PI * (k % 2 ? 0.65 : 1.35), k % 2 ? mid : light, deep, 7);
    }
  }
  return s.geometry();
}

/** A sparkle star (four points), flat, for effects and the golden fruit's twinkle. */
function sparkleGeometry(color: string): BufferGeometry {
  const s = new Sheet();
  const pts = 8;
  for (let k = 0; k < pts; k++) {
    const a0 = (k / pts) * Math.PI * 2,
      a1 = ((k + 1) / pts) * Math.PI * 2;
    const r0 = k % 2 ? 0.07 : 0.22,
      r1 = (k + 1) % 2 ? 0.07 : 0.22;
    s.front([0, 0, 0], [Math.cos(a0) * r0, Math.sin(a0) * r0, 0], [Math.cos(a1) * r1, Math.sin(a1) * r1, 0], color);
  }
  return s.geometry();
}

type Burst = { kind: 'hit' | 'golden' | 'trail' | 'land'; t0: number; x: number; y: number };

export function createRaisedLook(world: FlightWorld): { update(frame: FlightSceneFrame, step: number): void; dispose(): void } {
  const w = world as unknown as {
    scene: FlightWorld['scene'];
    sunLight: DirectionalLight;
    hemiLight: HemisphereLight;
    ambientLight: { intensity: number };
    look: FlightWorld['look'];
    materials: FlightWorld['materials'];
    camera: FlightWorld['camera'];
  };
  const L = w.look;
  const night = L.sky.isMoon;
  const sunset = L.atmosphere.timeOfDay === 'sunset';
  const root = new Group();
  root.name = 'proto-raised';
  w.scene.add(root);
  const geos: BufferGeometry[] = [];
  const mats: MeshBasicMaterial[] = [];
  const texs: Texture[] = [];
  const keep = <T extends BufferGeometry>(g: T) => (geos.push(g), g);

  // ---- Light: warm low key from the front-left, warm rim from behind-right, a slightly cooler fill.
  // Set every frame: the world re-applies its own lights when the Home sky changes.
  const relight = () => {
    const key = w.sunLight;
    key.position.set(-16, 11, 24);
    key.color.set(night ? '#CFE0FF' : sunset ? '#FFC27A' : '#FFE2B0');
    key.intensity = night ? 2.3 : 2.75;
    w.hemiLight.color.set(night ? '#AFC8F2' : sunset ? '#FFD9C2' : '#DDF0FF');
    w.hemiLight.groundColor.set(night ? '#4E5A78' : '#8C7A52');
    w.hemiLight.intensity = night ? 1.15 : 1.0;
    w.ambientLight.intensity = night ? 0.22 : 0.1;
  };
  relight();
  const rim = new DirectionalLight(night ? '#9FC0FF' : sunset ? '#FF9F7A' : '#FFD38A', night ? 1.2 : 1.7);
  rim.position.set(14, 9, -20);
  root.add(rim);

  // ---- Depth: haze veils between the distance layers, and light shafts.
  const veilGeo = keep(new PlaneGeometry(1, 1));
  const veil = (z: number, top: number, bottom: number, color: string, height: number, y: number) => {
    const t = veilTexture(color, top, bottom);
    if (!t) return null;
    texs.push(t);
    const m = new MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, fog: false });
    mats.push(m);
    const mesh = new Mesh(veilGeo, m);
    mesh.position.set(0, y, z);
    mesh.scale.set(400, height, 1);
    mesh.renderOrder = -8;
    root.add(mesh);
    return mesh;
  };
  const haze = night ? '#4B6690' : sunset ? '#F3B08E' : '#E6F2DC';
  const veils = [veil(-40, 0.0, 0.55, haze, 26, 5), veil(-20, 0.0, 0.42, haze, 18, 2.5), veil(-7, 0.0, 0.18, haze, 10, 0.5)].filter(Boolean) as Mesh[];

  const shaftTex = shaftTexture();
  const shafts: Mesh[] = [];
  if (shaftTex && !night) {
    texs.push(shaftTex);
    const sm = new MeshBasicMaterial({ map: shaftTex, transparent: true, depthWrite: false, blending: AdditiveBlending, opacity: sunset ? 0.22 : 0.16, fog: false, side: DoubleSide });
    mats.push(sm);
    for (let i = 0; i < 4; i++) {
      const m = new Mesh(veilGeo, sm);
      m.renderOrder = -5;
      m.scale.set(2.2 + noise(i) * 2, 22, 1);
      root.add(m);
      shafts.push(m);
    }
  }

  // ---- Foliage: canopy band above the playfield, bushes behind it, ferns in front of the leaf floor.
  const crown = L.crown;
  const canopyGeos = [0, 1, 2].map(k => keep(canopyClump(k * 17 + 3, crown[3], crown[2], crown[0])));
  const canopy = canopyGeos.map(g => {
    const m = new InstancedMesh(g, w.materials.lit, 40);
    m.frustumCulled = false;
    m.renderOrder = -2;
    root.add(m);
    return m;
  });
  const bushGeo = keep(canopyClump(91, crown[2], crown[1], crown[0]));
  const bushes = new InstancedMesh(bushGeo, w.materials.lit, 40);
  bushes.frustumCulled = false;
  root.add(bushes);
  const fernGeo = keep(fernClump(5, L.floor[0][0], L.floor[1][0]));
  const ferns = new InstancedMesh(fernGeo, w.materials.lit, 40);
  ferns.frustumCulled = false;
  ferns.renderOrder = 6;
  root.add(ferns);

  // ---- Opening fringes: one shape for lower edges, one (with vines) for upper edges.
  const fringeLow = keep(fringeGeometry(L.cuffLight, L.cuffMid, L.cuffShade, L.floorFlower, false, 7));
  const fringeHigh = keep(fringeGeometry(L.cuffLight, L.cuffMid, L.cuffShade, L.floorFlower, true, 13));
  const lows = new InstancedMesh(fringeLow, w.materials.lit, 24),
    highs = new InstancedMesh(fringeHigh, w.materials.lit, 24);
  for (const m of [lows, highs]) {
    m.frustumCulled = false;
    root.add(m);
  }
  /** Each tree's flick: when it started (scene clock), keyed by the tree's x. */
  const flicks = new Map<number, { t0: number; dir: number }>();

  // ---- Golden fruit glow and twinkle.
  const glowTex = glowTexture('rgba(255,236,150,1)', 'rgba(255,200,90,0.45)');
  const glowMat = new MeshBasicMaterial({ map: glowTex ?? undefined, color: '#FFD27A', transparent: true, depthWrite: false, blending: AdditiveBlending, opacity: 0.85, fog: false });
  mats.push(glowMat);
  if (glowTex) texs.push(glowTex);
  const glows = new InstancedMesh(veilGeo, glowMat, 16);
  glows.frustumCulled = false;
  glows.renderOrder = -1;
  root.add(glows);
  const sparkGold = keep(sparkleGeometry('#FFF6C8'));
  const sparkWhite = keep(sparkleGeometry('#FFFFFF'));
  const twinkles = new InstancedMesh(sparkGold, w.materials.glow, 16);
  twinkles.frustumCulled = false;
  twinkles.renderOrder = 8;
  root.add(twinkles);

  // ---- Effects: sparkles, puff rings and dust.
  const sparks = new InstancedMesh(sparkWhite, w.materials.glow, 120);
  sparks.frustumCulled = false;
  sparks.renderOrder = 9;
  root.add(sparks);
  const ringTex = glowTexture('rgba(255,255,255,0)', 'rgba(255,255,255,0.9)');
  const puffMat = new MeshBasicMaterial({ map: ringTex ?? undefined, transparent: true, depthWrite: false, opacity: 0.8, fog: false });
  mats.push(puffMat);
  if (ringTex) texs.push(ringTex);
  const puffs = new InstancedMesh(veilGeo, puffMat, 24);
  puffs.frustumCulled = false;
  puffs.renderOrder = 9;
  root.add(puffs);
  const bursts: Burst[] = [];
  let lastHit = Number.NaN,
    lastSoft = Number.NaN,
    lastClock = 0;
  const seenCollect = new Set<string>();

  const put = (m: InstancedMesh, i: number, x: number, y: number, z: number, rz: number, sx: number, sy = sx, rx = 0, ry = 0) => {
    _p.set(x, y, z);
    _e.set(rx, ry, rz);
    _q.setFromEuler(_e);
    _s.set(sx, sy, sx);
    _m.compose(_p, _q, _s);
    m.setMatrixAt(i, _m);
  };
  const hash = (n: number) => noise(n * 0.731 + 0.11);

  return {
    update(frame, step) {
      const clock = frame.clock;
      const reduced = frame.reducedMotion;
      relight();
      if (clock < lastClock) {
        bursts.length = 0;
        flicks.clear();
        seenCollect.clear();
      }
      lastClock = clock;
      const camX = w.camera.position.x;
      const viewW = (world.currentView.visibleWorldWidth || 20) + 8;
      for (const v of veils) v.position.x = camX;

      // Shafts sway slowly from the top-left.
      shafts.forEach((m, i) => {
        const x = camX - viewW * 0.35 + (((i * 7.3 + camX * 0.15) % viewW) + viewW) % viewW;
        m.position.set(x, WORLD_H * 0.55, -12 - i * 2);
        m.rotation.set(0, 0, -0.42 + (reduced ? 0 : Math.sin(clock * 0.3 + i) * 0.03));
        (m.material as MeshBasicMaterial).opacity = (sunset ? 0.22 : 0.16) * (0.8 + 0.2 * Math.sin(clock * 0.5 + i * 2));
      });

      // Canopy band: clumps every ~2.4 units, hung above the playfield top; parallax a little.
      const counts = [0, 0, 0];
      const left = camX - viewW / 2 - 3,
        right = camX + viewW / 2 + 3;
      const spacing = 2.3;
      for (let slot = Math.floor(left / spacing); slot <= Math.ceil(right / spacing); slot++) {
        const h = hash(slot);
        const k = Math.floor(h * 3) % 3;
        const sway = reduced ? 0 : Math.sin(clock * 0.8 + slot) * 0.03;
        if (counts[k] < 40) put(canopy[k], counts[k]++, slot * spacing + (h - 0.5), WORLD_H + 1.0 + hash(slot + 5) * 0.4, -1.6 - hash(slot + 9) * 0.8, sway, 0.95 + hash(slot + 3) * 0.3);
      }
      canopy.forEach((m, k) => {
        m.count = counts[k];
        m.instanceMatrix.needsUpdate = true;
      });
      let nb = 0,
        nf = 0;
      for (let slot = Math.floor(left / 3.1); slot <= Math.ceil(right / 3.1); slot++) {
        const h = hash(slot + 300);
        if (nb < 40) put(bushes, nb++, slot * 3.1 + h, -0.75 - h * 0.3, -5.5 - h * 1.5, Math.PI + (h - 0.5) * 0.3, 0.9 + h * 0.3, 0.7);
      }
      for (let slot = Math.floor(left / 2.7); slot <= Math.ceil(right / 2.7); slot++) {
        const h = hash(slot + 600);
        if (h < 0.6) continue;
        const sway = reduced ? 0 : Math.sin(clock * 1.1 + slot) * 0.04;
        if (nf < 40) put(ferns, nf++, slot * 2.7 + h, -1.35 - h * 0.3, 1.5, sway, 0.95 + h * 0.4);
      }
      bushes.count = nb;
      ferns.count = nf;
      bushes.instanceMatrix.needsUpdate = ferns.instanceMatrix.needsUpdate = true;

      // Opening fringes, with a flick when the ride's wing passes close.
      const rider = world.riderPlacementNow;
      let nl = 0,
        nh = 0;
      for (const t of frame.trees) {
        const x = t.x * WORLD_H;
        if (x < left || x > right) continue;
        const wdt = t.width * WORLD_H;
        const half = t.openingHeight * 0.5 * WORLD_H;
        const lowY = t.openingY * WORLD_H - half,
          highY = t.openingY * WORLD_H + half;
        // A wing reaches about 1.4 ahead and behind the oval and 1 up or down: a near pass flicks the nearer edge.
        const dx = Math.abs(rider.worldX - x);
        if (dx < 1.2 && !reduced) {
          const nearLow = rider.worldY - lowY < 1.0,
            nearHigh = highY - rider.worldY < 1.0;
          const f = flicks.get(t.x);
          if ((nearLow || nearHigh) && (!f || clock - f.t0 > 0.6)) flicks.set(t.x, { t0: clock, dir: nearLow ? -1 : 1 });
        }
        const f = flicks.get(t.x);
        const age = f ? clock - f.t0 : 9;
        const flick = age < 0.9 ? Math.sin(age * 22) * Math.exp(-age * 5) * 0.28 : 0;
        const breeze = reduced ? 0 : Math.sin(clock * 1.3 + x) * 0.02;
        const sc = wdt / 0.75;
        if (nl < 24) put(lows, nl++, x, lowY, 0.1, breeze + (f && f.dir < 0 ? flick : 0), sc, Math.max(0.9, sc), f && f.dir < 0 ? flick * 0.6 : 0);
        if (nh < 24) put(highs, nh++, x, highY, 0.1, Math.PI + breeze + (f && f.dir > 0 ? flick : 0), sc, Math.max(0.9, sc), f && f.dir > 0 ? flick * 0.6 : 0);
      }
      lows.count = nl;
      highs.count = nh;
      lows.instanceMatrix.needsUpdate = highs.instanceMatrix.needsUpdate = true;

      // Golden fruit glow and twinkle.
      let ng = 0;
      for (const f of frame.fruit) {
        if (f.kind !== 'golden' || f.taken || f.fading) continue;
        const x = f.x * WORLD_H,
          y = f.y * WORLD_H;
        if (x < left || x > right || ng >= 16) continue;
        const pulse = reduced ? 1 : 1 + Math.sin(clock * 3 + x) * 0.1;
        put(glows, ng, x, y, -0.3, 0, 1.5 * pulse);
        const tw = reduced ? 0.6 : Math.max(0, Math.sin(clock * 2.3 + x * 1.7));
        put(twinkles, ng, x + 0.2, y + 0.24, 0.6, clock * 0.8, 0.2 + tw * 0.7);
        ng++;
      }
      glows.count = twinkles.count = ng;
      glows.instanceMatrix.needsUpdate = twinkles.instanceMatrix.needsUpdate = true;

      // New effects from the frame.
      const fx = frame.effects;
      if (!reduced && fx) {
        if (fx.hit && fx.hit.clock !== lastHit) {
          lastHit = fx.hit.clock;
          bursts.push({ kind: 'hit', t0: fx.hit.clock, x: fx.hit.x * WORLD_H, y: fx.hit.y * WORLD_H });
        }
        for (const c of fx.collected) {
          const key = `${c.clock}:${c.x}:${c.y}`;
          if (seenCollect.has(key)) continue;
          seenCollect.add(key);
          bursts.push({ kind: c.kind === 'golden' ? 'golden' : 'trail', t0: c.clock, x: c.x * WORLD_H, y: c.y * WORLD_H });
        }
        if (fx.soft && fx.soft.clock !== lastSoft) {
          lastSoft = fx.soft.clock;
          if (fx.soft.kind === 'landing') bursts.push({ kind: 'land', t0: fx.soft.clock, x: fx.soft.x * WORLD_H, y: fx.soft.y * WORLD_H - 0.3 });
        }
      }
      let ns = 0,
        np = 0;
      for (let i = bursts.length - 1; i >= 0; i--) {
        const b = bursts[i];
        const age = clock - b.t0;
        const life = b.kind === 'golden' ? 0.9 : b.kind === 'trail' ? 0.45 : b.kind === 'land' ? 1.0 : 0.6;
        if (age > life || age < 0) {
          if (age > life) bursts.splice(i, 1);
          continue;
        }
        const u = age / life;
        // A ring: grows and fades.
        if (b.kind !== 'trail' && np < 24) {
          const r = (b.kind === 'golden' ? 1.6 : b.kind === 'land' ? 2.2 : 1.3) * (0.3 + 0.9 * Math.sqrt(u));
          put(puffs, np++, b.x, b.y, 0.8, 0, r * (1 - u * 0.2), b.kind === 'land' ? r * 0.35 : r);
        }
        const n = b.kind === 'golden' ? 12 : b.kind === 'hit' ? 8 : b.kind === 'land' ? 10 : 4;
        for (let k = 0; k < n && ns < 120; k++) {
          const a = (k / n) * Math.PI * 2 + hash(b.t0 * 10 + k) * 0.5;
          const sp = (b.kind === 'golden' ? 2.4 : b.kind === 'land' ? 1.8 : 1.6) * (0.6 + hash(k + b.t0) * 0.6);
          const up = b.kind === 'land' ? Math.abs(Math.sin(a)) * 0.6 + 0.2 : Math.sin(a);
          const x = b.x + Math.cos(a) * sp * age;
          const y = b.y + up * sp * age - (b.kind === 'land' ? 1.5 * age * age : 0);
          const size = (b.kind === 'trail' ? 0.6 : 1) * (1 - u) * (0.8 + 0.4 * Math.sin(age * 20 + k));
          put(sparks, ns++, x, y, 0.9, age * 4 + k, Math.max(0.01, size));
        }
      }
      sparks.count = ns;
      puffs.count = np;
      sparks.instanceMatrix.needsUpdate = puffs.instanceMatrix.needsUpdate = true;
      puffMat.opacity = 0.75;
      void step;
    },
    dispose() {
      w.scene.remove(root);
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
      for (const t of texs) t.dispose();
      root.traverse(o => {
        const im = o as InstancedMesh;
        if (im.isInstancedMesh) im.dispose();
      });
      root.clear();
      void merge;
    },
  };
}
