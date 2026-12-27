import {
  BufferGeometry,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  Shape,
  type Material,
} from 'three';
import type { OutfitId } from '../../../progress';
import {
  ball,
  contactShadow,
  contactShadowDisc,
  cyl,
  inflate,
  merge,
  paint,
  type SceneMaterials,
} from '../../../kit3d/paint';
import { COS_PITCH, hexRgb, lathe, SIN_PITCH, surface, sweep, type V3 } from './shells3d';

/**
 * Mina the singing shell in 3D, matching SS1.15's 2D Mina design (PR #656, visual reference only)
 * so a child sees one Mina everywhere:
 * - a smooth, rounded purple body whorl (`#9A72D4`) with a soft pale-lavender top highlight;
 * - a stepped, seamed 4-tier tapering spire sitting top-left (`#B08FE2` with `#D9C8F6` bands and
 *   dark `#4D327A`/`#6E4CA8` creases in real stepped geometry so the ink outline shows each turn);
 * - a sleek crescent pink shell lip swept along and joined to her right edge (`#F6C9D6` with an
 *   inner `#F08FAE` crease line);
 * - a friendly face centred in the whorl as the 45° camera sees it: round dark eyes with crisp
 *   white catchlights, pink oval blush cheeks, and a warm small smile (closed happy arched eyes
 *   and an open beaming smile with pink tongue on `cheer`).
 *
 * Coordinates: model units, base resting on y = 0, facing +z toward the fixed 45° camera.
 * Every colour is `#RRGGBB` hex only.
 */

export type MinaPose = 'idle' | 'sing' | 'slip' | 'cheer';

export const MINA_COLOURS = {
  shell: '#9A72D4',
  spire: '#B08FE2',
  band: '#D9C8F6',
  seam: '#6E4CA8',
  seamDeep: '#4B3176',
  lip: '#F6C9D6',
  lipInner: '#F08FAE',
  eye: '#2B2238',
  shine: '#FFFFFF',
  cheek: '#F08FAE',
  mouth: '#5A2E46',
  tongue: '#F27E8E',
} as const;

export const MINA_OUTFIT_COLOURS = {
  straw: '#F1CF76',
  brim: '#D9A443',
  ribbon: '#E0745B',
  maskRim: '#2E6E73',
  maskLens: '#C9F2EC',
  maskGlint: '#FFFFFF',
  snorkel: '#F08A4B',
  snorkelOutline: '#3D2B24',
  crownGold: '#F4C04E',
  star: '#FFE49A',
  starEdge: '#996B30',
} as const;

/** Ink hull thickness in Mina's model units. */
export const MINA_INK = 0.022;
/** Vertical headroom (model units) reserved above Mina for her cheer hop so she never clips the strip. */
export const MINA_CHEER_HOP = 0.16;

export type MinaModel = {
  readonly root: Group;
  readonly body: Group;
  readonly shadow: Mesh;
  readonly outfit: OutfitId;
  readonly eyes: {
    readonly open: Mesh;
    readonly cheer: Mesh;
  };
  readonly mouths: {
    readonly idle: Mesh;
    readonly sing: Mesh;
    readonly slip: Mesh;
    readonly cheer: Mesh;
  };
  /** Extra materials this model created (e.g. the explorer mask's translucent lens). */
  readonly extraMaterials: readonly Material[];
  dispose(): void;
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

const lerpRgb = (a: V3, b: V3, t: number): V3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

const BODY_RX = 0.42;
const BODY_RY = 0.31;
const BODY_RZ = 0.34;
const BODY_CY = 0.31;

/** Plump 5-point star shape for the starlight crown. */
function starShape(outer: number, inner: number): Shape {
  const s = new Shape();
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 ? inner : outer;
    if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  s.closePath();
  return s;
}

/** One closed, cleanly bevelled 3D golden star (kept out of the inflated ink hull so zero ink whiskers). */
function star3D(outer: number, inner: number, depth: number, frontHex: string, edgeHex: string): BufferGeometry {
  const bevel = Math.min(outer * 0.09, depth * 0.28);
  const makeSolid = (oR: number, iR: number, d: number, b: number, hex: string) => {
    const raw = new ExtrudeGeometry(starShape(oR, iR), {
      depth: d,
      bevelEnabled: true,
      bevelThickness: b,
      bevelSize: b * 0.85,
      bevelSegments: 2,
      curveSegments: 1,
    });
    raw.translate(0, 0, -d / 2);
    if (raw.getAttribute('uv')) raw.deleteAttribute('uv');
    const nonIdx = raw.index ? raw.toNonIndexed() : raw;
    if (nonIdx !== raw) raw.dispose();
    nonIdx.computeVertexNormals();
    return paint(nonIdx, hex);
  };
  const front = makeSolid(outer * 0.94, inner * 0.94, depth * 0.72, bevel, frontHex);
  front.translate(0, 0, depth * 0.12);
  const back = makeSolid(outer * 1.05, inner * 1.05, depth * 0.72, bevel * 0.85, edgeHex);
  back.translate(0, 0, -depth * 0.14);
  const merged = merge([back, front]);
  front.dispose();
  back.dispose();
  return merged;
}

/** Smooth closed rounded disc/ring built by lathe so inflated ink outlines stay smooth with zero corner spikes. */
function smoothDisc(r: number, h: number, hex: string, around = 26): BufferGeometry {
  const rgb = hexRgb(hex);
  return lathe(around, 14, v => {
    const a = v * Math.PI;
    const flat = Math.sin(a);
    const rr = r * Math.pow(flat, 0.42);
    const yy = (h / 2) * Math.cos(a);
    return [rr, yy];
  }, () => rgb);
}

/** Connect 3D points with smooth tube segments (for smiles, happy closed eyes, glint). */
function stroke3D(pts: readonly V3[], r: number, color: string, seg = 7): BufferGeometry[] {
  const parts: BufferGeometry[] = [];
  for (let i = 0; i < pts.length; i++) {
    parts.push(ball(r, pts[i], color, seg));
    if (i === 0) continue;
    const a = pts[i - 1], b = pts[i];
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-5) continue;
    const g = cyl(r, r, len, [0, 0, 0], color, seg);
    const horiz = Math.hypot(dx, dz);
    g.rotateX(Math.atan2(horiz, dy));
    g.rotateY(Math.atan2(dx, dz));
    g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    parts.push(g);
  }
  return parts;
}

/** Smooth Catmull-Rom / piecewise-linear sampling along `pts` for continuous `sweep()` tubes (zero cylinder seams). */
function samplePolyline(pts: readonly V3[], t: number): V3 {
  const n = pts.length - 1;
  const s = clamp(t, 0, 1) * n;
  const i = Math.min(n - 1, Math.floor(s));
  const f = s - i;
  const p0 = pts[Math.max(0, i - 1)];
  const p1 = pts[i];
  const p2 = pts[Math.min(n, i + 1)];
  const p3 = pts[Math.min(n, i + 2)];
  const f2 = f * f, f3 = f2 * f;
  const cr = (a: number, b: number, c: number, d: number) =>
    0.5 * (2 * b + (-a + c) * f + (2 * a - 5 * b + 4 * c - d) * f2 + (-a + 3 * b - 3 * c + d) * f3);
  return [cr(p0[0], p1[0], p2[0], p3[0]), cr(p0[1], p1[1], p2[1], p3[1]), cr(p0[2], p1[2], p2[2], p3[2])];
}

/** Smooth continuous tube swept along a Catmull-Rom curve with rounded hemispherical end caps. */
function smoothTube(pts: readonly V3[], radius: number, hex: string, around = 10, alongSteps = 28): BufferGeometry {
  const rgb = hexRgb(hex);
  const body = sweep(
    around,
    alongSteps,
    v => samplePolyline(pts, v),
    () => [0, 0, 1],
    () => radius,
    () => radius,
    () => rgb,
  );
  const capA = ball(radius, pts[0], hex, around);
  const capB = ball(radius, pts[pts.length - 1], hex, around);
  const merged = merge([body, capA, capB]);
  body.dispose();
  capA.dispose();
  capB.dispose();
  return merged;
}

/**
 * Mina's smooth, rounded purple body whorl (`#9A72D4`) resting flat on y = 0, with a soft gentle
 * pale-lavender top highlight, analytical smooth ellipsoid normals, and a finer grid across the
 * highlight dome so close-ups shade cleanly.
 */
function bodyWhorlGeometry(): BufferGeometry {
  const c = MINA_COLOURS;
  const colShell = hexRgb(c.shell);
  const colBand = hexRgb(c.band);
  const colSeam = hexRgb(c.seam);

  const g = surface(52, 34, (u, v) => {
    const phi = v * Math.PI; // 0 = top pole, PI = bottom pole
    const th = u * 2 * Math.PI; // PI/2 = +z (front), 0 = +x (right)
    const sinP = Math.sin(phi), cosP = Math.cos(phi);
    const x = BODY_RX * sinP * Math.cos(th);
    const z = BODY_RZ * sinP * Math.sin(th);
    const rawY = BODY_CY + BODY_RY * cosP;
    const y = Math.max(0, rawY < 0.055 ? rawY * 0.6 : rawY);
    return [x, y, z];
  }, (u, v): V3 => {
    const th = u * 2 * Math.PI;
    // Smooth, gentle glossy lavender highlight curving over the upper front dome above the eyes.
    const frontness = Math.max(0, Math.sin(th));
    const hiBand = Math.exp(-Math.pow((v - 0.22) / 0.105, 2)) * Math.pow(frontness, 1.35);
    let col = lerpRgb(colShell, colBand, hiBand * 0.52);
    if (v > 0.76) {
      const t = clamp((v - 0.76) / 0.24, 0, 1);
      col = lerpRgb(col, colSeam, t * t * 0.44);
    }
    return col;
  });
  const pos = g.getAttribute('position'), nrm = g.getAttribute('normal');
  for (let i = 0; i < pos.count; i++) {
    const nx = pos.getX(i) / (BODY_RX * BODY_RX);
    const ny = (pos.getY(i) - BODY_CY) / (BODY_RY * BODY_RY);
    const nz = pos.getZ(i) / (BODY_RZ * BODY_RZ);
    const len = Math.hypot(nx, ny, nz) || 1;
    nrm.setXYZ(i, nx / len, ny / len, nz / len);
  }
  nrm.needsUpdate = true;
  return g;
}

/**
 * Mina's stepped, turreted 4-tier tapering spire leaning up to the top-left (`-x`), matching PR #656:
 * real carved geometry steps between each whorl so the cartoon ink outline shows every tier, a crisp
 * pale lavender upper band on each turn, a dark purple seam in each crease, and a body-purple root
 * tucked deeply inside the body whorl with zero pale skirt.
 */
function spireGeometry(): BufferGeometry {
  const c = MINA_COLOURS;
  const colSpire = hexRgb(c.spire);
  const colBand = hexRgb(c.band);
  const colSeam = hexRgb(c.seamDeep);
  const colShell = hexRgb(c.shell);

  const HEIGHT = 0.5;
  // Four distinct rounded whorl tiers along v ∈ [0, 1] (0 = tip, 1 = root embedded inside body).
  // Real stepped radii pinch sharply inward at each seam (v = 0.19, 0.43, 0.69) and swell out on each belly.
  const TIERS: readonly { v0: number; v1: number; rMid: number; rPinch: number }[] = [
    { v0: 0.0, v1: 0.19, rMid: 0.068, rPinch: 0.044 },
    { v0: 0.19, v1: 0.43, rMid: 0.122, rPinch: 0.078 },
    { v0: 0.43, v1: 0.69, rMid: 0.178, rPinch: 0.118 },
    { v0: 0.69, v1: 1.0, rMid: 0.228, rPinch: 0.165 },
  ];

  const evalTier = (v: number): { r: number; t: number; idx: number } => {
    for (let i = 0; i < TIERS.length; i++) {
      const tr = TIERS[i];
      if (v <= tr.v1 || i === TIERS.length - 1) {
        const t = clamp((v - tr.v0) / Math.max(1e-6, tr.v1 - tr.v0), 0, 1);
        if (i === 0) {
          // Rounded apex cap pinching into the first seam.
          const r = t < 0.72
            ? tr.rMid * Math.pow(Math.sin((t / 0.72) * (Math.PI / 2)), 0.75)
            : tr.rMid - (tr.rMid - tr.rPinch) * Math.pow((t - 0.72) / 0.28, 1.4);
          return { r, t, idx: i };
        }
        const prevPinch = TIERS[i - 1].rPinch;
        // Steep step outward from previous seam -> plump rounded whorl belly -> sharp tuck into next seam.
        let r: number;
        if (t < 0.24) {
          const k = t / 0.24;
          r = prevPinch + (tr.rMid - prevPinch) * Math.sin(k * (Math.PI / 2));
        } else if (t < 0.76) {
          const k = (t - 0.24) / 0.52;
          r = tr.rMid * (1 + 0.08 * Math.sin(k * Math.PI));
        } else {
          const k = (t - 0.76) / 0.24;
          const endR = i === TIERS.length - 1 ? tr.rMid * 0.78 : tr.rPinch;
          r = tr.rMid - (tr.rMid - endR) * (1 - Math.cos(k * (Math.PI / 2)));
        }
        return { r, t, idx: i };
      }
    }
    return { r: 0.15, t: 1, idx: 3 };
  };

  const smooth = (a: number, b: number, x: number) => {
    const k = clamp((x - a) / (b - a), 0, 1);
    return k * k * (3 - 2 * k);
  };
  const g = lathe(36, 56, v => [evalTier(v).r, HEIGHT * (1 - v)], (_u, v): V3 => {
    const { t, idx } = evalTier(v);
    // Deep dark seam line tucked smoothly into every crease between whorls.
    let col = colSpire;
    const bandFade = idx === 3 ? 1 - smooth(0.42, 0.64, t) : 1;
    // Smooth pale-lavender band along the upper shoulder of each whorl turn (smoothstep prevents triangle teeth).
    const band = smooth(0.18, 0.32, t) * (1 - smooth(0.46, 0.60, t)) * bandFade;
    col = lerpRgb(col, colBand, band * 0.78);
    if (idx > 0 && t < 0.15) {
      col = lerpRgb(col, colSeam, (1 - smooth(0, 0.15, t)) * 0.9);
    } else if (idx < 3 && t > 0.82) {
      col = lerpRgb(col, colSeam, smooth(0.82, 1.0, t) * 0.9);
    }
    // Very bottom root blends smoothly into pure body purple before entering the body whorl (zero pale skirt).
    if (idx === 3 && t > 0.56) {
      col = lerpRgb(col, colShell, smooth(0.56, 0.84, t));
    }
    return col;
  });

  // Smooth radial normals along the lathe profile before leaning to top-left.
  const pos = g.getAttribute('position'), nrm = g.getAttribute('normal');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const r = Math.hypot(x, z);
    const vEst = clamp(1 - y / HEIGHT, 0.005, 0.995);
    const dr = (evalTier(Math.min(1, vEst + 0.008)).r - evalTier(Math.max(0, vEst - 0.008)).r) / (0.016 * HEIGHT);
    const nx = r > 1e-5 ? x / r : 0, nz = r > 1e-5 ? z / r : 0, ny = r < 0.015 ? 1 : dr;
    const len = Math.hypot(nx, ny, nz) || 1;
    nrm.setXYZ(i, nx / len, ny / len, nz / len);
  }
  nrm.needsUpdate = true;

  // Seat deeply into the upper-left (-x) shoulder of the purple body whorl, leaned ~40° left like #656.
  g.rotateZ(0.68);
  g.rotateX(-0.18);
  g.translate(-0.14, 0.4, -0.05);
  return g;
}

/**
 * Mina's sleek crescent pink shell lip swept tightly along and JOINED to the right edge (`+x`) of
 * her body whorl, tapering into the upper-right and lower-right body contour with a rosy inner line
 * (matches #656's crescent flare — never a detached oval paddle/ear).
 */
function pinkLipGeometry(): BufferGeometry {
  const c = MINA_COLOURS;
  const colLip = hexRgb(c.lip);
  const colInner = hexRgb(c.lipInner);

  // Follow the right perimeter of the body ellipsoid so the inner edge embeds seamlessly inside the
  // purple body whorl while the outer edge flares cleanly out as a thin crescent rim. Keep a non-zero
  // tip radius tucked inside the body so the inflated ink outline stays smooth with zero wisps.
  const lip = surface(24, 28, (u, v) => {
    const a = u * 2 * Math.PI; // cross-section angle around the crescent tube
    const t = v; // 0 = upper tip tucked into top-right of body, 1 = lower tip tucked into bottom-right
    const phi = 0.28 * Math.PI + t * 0.54 * Math.PI;
    const sinP = Math.sin(phi), cosP = Math.cos(phi);
    const bell = Math.sin(t * Math.PI);
    const taper = 0.16 + 0.84 * Math.pow(bell, 0.72);
    // Spine embeds smoothly inside the right flank at both tips and flares out in the middle.
    const cx = BODY_RX * sinP - 0.072 + 0.084 * Math.pow(bell, 0.85);
    const cy = BODY_CY + BODY_RY * cosP;
    const cz = 0.015 + 0.06 * Math.pow(bell, 0.85);
    const rx = 0.048 * taper;
    const rz = 0.11 * taper;
    return [cx + rx * Math.cos(a), cy, cz + rz * Math.sin(a)];
  }, (u, v): V3 => {
    // Crisp rosy-pink inner crease running down the middle front of the crescent lip (matches #656).
    const a = u * 2 * Math.PI;
    const crease = Math.exp(-Math.pow(Math.sin(a - 0.55) / 0.28, 2)) * (Math.cos(a - 0.55) > 0 ? 1 : 0);
    const mid = Math.sin(v * Math.PI);
    return lerpRgb(colLip, colInner, crease * mid * 0.85);
  });

  const pos = lip.getAttribute('position'), nrm = lip.getAttribute('normal');
  for (let i = 0; i < pos.count; i++) {
    const nx = (pos.getX(i) - 0.36) / 0.08;
    const ny = (pos.getY(i) - BODY_CY) / 0.28;
    const nz = (pos.getZ(i) - 0.05) / 0.14;
    const len = Math.hypot(nx, ny, nz) || 1;
    nrm.setXYZ(i, nx / len, ny / len, nz / len);
  }
  nrm.needsUpdate = true;
  return lip;
}

/** Point on Mina's smooth front purple body whorl (facing +z toward the 45° camera). */
function minaFaceAt(x: number, y: number, out = 0.01): V3 {
  const dx = x / BODY_RX, dy = (y - BODY_CY) / BODY_RY;
  const z = BODY_RZ * Math.sqrt(Math.max(0.04, 1 - dx * dx - dy * dy));
  const nx = x / (BODY_RX * BODY_RX), ny = (y - BODY_CY) / (BODY_RY * BODY_RY), nz = z / (BODY_RZ * BODY_RZ);
  const len = Math.hypot(nx, ny, nz) || 1;
  return [x + (nx / len) * out, y + (ny / len) * out, z + (nz / len) * out];
}

/** Solve exact point on Mina's upper front dome that projects to `(x, targetSy)` from the 45° camera. */
function minaDomeAtScreen(x: number, targetSy: number, out = 0.014): V3 {
  // Solve z(x, y) - y = targetSy / SIN_PITCH via bisection on y ∈ [0.31, 0.615].
  const want = targetSy / SIN_PITCH;
  let lo = BODY_CY, hi = BODY_CY + BODY_RY * Math.sqrt(Math.max(0.02, 1 - (x / BODY_RX) ** 2)) - 0.004;
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) / 2;
    const dx = x / BODY_RX, dy = (mid - BODY_CY) / BODY_RY;
    const z = BODY_RZ * Math.sqrt(Math.max(0.01, 1 - dx * dx - dy * dy));
    if (z - mid > want) lo = mid;
    else hi = mid;
  }
  return minaFaceAt(x, (lo + hi) / 2, out);
}

// Face raised into the visual middle of the body whorl as the 45° camera sees it!
const EYE_X = 0.112;
const EYE_Y = 0.468;
const CHEEK_Y = 0.378;
const MOUTH_Y = 0.348;

/** Open round dark eyes with crisp white catchlights (used in `idle`, `sing`, `slip` — NO stern brows!). */
function openEyesGeometry(): BufferGeometry {
  const c = MINA_COLOURS;
  const parts: BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const cx = side * EYE_X;
    const eyePos = minaFaceAt(cx, EYE_Y, 0.008);
    parts.push(ball(1, eyePos, c.eye, 14, [0.048, 0.056, 0.022]));
    // Push the white catchlight clearly forward along the 45° camera view axis so BOTH eyes show a crisp glint.
    const shineBase = minaFaceAt(cx - 0.015, EYE_Y + 0.017, 0.022);
    const shinePos: V3 = [shineBase[0], shineBase[1] + 0.014, shineBase[2] + 0.014];
    parts.push(ball(1, shinePos, c.shine, 10, [0.019, 0.019, 0.014]));
  }
  const merged = merge(parts);
  for (const g of parts) g.dispose();
  return merged;
}

/** Closed happy smiling eyes `∩ ∩` (smooth 7-point rounded arcs used in `cheer`, matching #656). */
function cheerEyesGeometry(): BufferGeometry {
  const c = MINA_COLOURS;
  const parts: BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const cx = side * EYE_X;
    const pts: V3[] = [];
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      const dx = side * (-0.05 + t * 0.1);
      const arch = Math.sin(t * Math.PI) * 0.05 + (1 - t) * 0.016 - 0.014;
      pts.push(minaFaceAt(cx + dx, EYE_Y + arch, 0.016));
    }
    parts.push(...stroke3D(pts, 0.014, c.eye, 7));
  }
  const merged = merge(parts);
  for (const g of parts) g.dispose();
  return merged;
}

/** Soft pink oval blush cheeks (shared across all poses). */
function cheeksGeometry(): BufferGeometry {
  const c = MINA_COLOURS;
  const parts: BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    parts.push(ball(1, minaFaceAt(side * 0.21, CHEEK_Y, 0.006), c.cheek, 12, [0.058, 0.034, 0.015]));
  }
  const merged = merge(parts);
  for (const g of parts) g.dispose();
  return merged;
}

/** Mina's four pose-specific mouths (only one is visible at a time), well clear of the explorer mask. */
function buildMouths(): { idle: BufferGeometry; sing: BufferGeometry; slip: BufferGeometry; cheer: BufferGeometry } {
  const c = MINA_COLOURS;
  const pack = (parts: BufferGeometry[]) => { const m = merge(parts); for (const g of parts) g.dispose(); return m; };

  // Idle / listening: sweet small curved smile matching #656.
  const idle = pack(stroke3D([
    minaFaceAt(-0.064, MOUTH_Y + 0.022, 0.014),
    minaFaceAt(-0.032, MOUTH_Y - 0.001, 0.014),
    minaFaceAt(0, MOUTH_Y - 0.009, 0.014),
    minaFaceAt(0.032, MOUTH_Y - 0.001, 0.014),
    minaFaceAt(0.064, MOUTH_Y + 0.022, 0.014),
  ], 0.014, c.mouth, 7));

  // Singing (held still during rest and playback): sweet soft rounded singing "o".
  const sing = pack([
    ball(1, minaFaceAt(0, MOUTH_Y + 0.002, 0.012), c.mouth, 14, [0.044, 0.048, 0.02]),
    ball(1, minaFaceAt(0, MOUTH_Y - 0.015, 0.026), c.tongue, 10, [0.025, 0.016, 0.012]),
  ]);

  // Slip ("hmm" with head tilt): clear gentle curious mouth.
  const slip = pack([
    ...stroke3D([
      minaFaceAt(-0.044, MOUTH_Y + 0.002, 0.014),
      minaFaceAt(0, MOUTH_Y + 0.012, 0.014),
      minaFaceAt(0.044, MOUTH_Y - 0.002, 0.014),
    ], 0.013, c.mouth, 6),
  ]);

  // Cheer: joyful wide open "D" smile with flat/gently curved top edge, rounded bottom, and bright
  // pink tongue in the lower half (matching #656's cheer, clearly wider than tall and wider than sing).
  const dPatch = (
    halfW: number,
    yTopFn: (s: number) => number,
    yBotFn: (s: number) => number,
    outBase: number,
    outFront: number,
    hex: string,
  ): BufferGeometry => {
    const rgb = hexRgb(hex);
    return surface(20, 12, (u, v) => {
      // Polar-like smooth grid over the D-shape: u sweeps left..right (-1..+1), v sweeps top..bottom.
      const s = Math.sin((u - 0.5) * Math.PI); // denser near left/right corners for silky curves
      const x = s * halfW;
      const yt = yTopFn(s);
      const yb = yBotFn(s);
      const y = yt + (yb - yt) * v;
      // Smooth cushion depth: tucks neatly into the dome at the perimeter (no jagged rim), proud across the face.
      const edge = Math.sin(u * Math.PI) * Math.sin(v * Math.PI);
      const out = outBase + (outFront - outBase) * Math.pow(Math.max(0, edge), 0.32);
      return minaFaceAt(x, y, out);
    }, () => rgb);
  };
  const cheerCavity = dPatch(
    0.092,
    s => MOUTH_Y + 0.02 + 0.008 * s * s,
    s => MOUTH_Y + 0.02 - 0.078 * Math.sqrt(Math.max(0, 1 - s * s)),
    0.006,
    0.023,
    c.mouth,
  );
  const cheerTongue = dPatch(
    0.058,
    s => MOUTH_Y - 0.014 - 0.011 * s * s,
    s => MOUTH_Y + 0.016 - 0.072 * Math.sqrt(Math.max(0, 1 - Math.pow(s * 0.68, 2))),
    0.015,
    0.031,
    c.tongue,
  );
  const cheer = pack([cheerCavity, cheerTongue]);

  return { idle, sing, slip, cheer };
}

type OutfitBuilt = {
  /** Parts included in both the lit body and its cartoon ink hull. */
  shape: BufferGeometry[];
  /** Crisp accent details drawn on the lit mesh without inflating dark ink over them. */
  detail: BufferGeometry[];
  /** Optional translucent lens mesh (explorer dive mask) so both eyes shine clearly through it. */
  lens?: { geometry: BufferGeometry; material: Material };
};

/** Build Mina's chosen star outfit matching PR #656's four outfits (`island`, `sunhat`, `explorer`, `starlight`). */
function outfitParts(outfit: OutfitId): OutfitBuilt {
  const o = MINA_OUTFIT_COLOURS;
  switch (outfit) {
    case 'island':
      // Natural island Mina: smooth purple shell, stepped top-left spire, and crescent pink right lip.
      return { shape: [], detail: [] };

    case 'sunhat': {
      // Straw sun hat with coral-red ribbon band matching #656, shifted right & tilted gently so its
      // left brim clears the stepped top-left spire cleanly with zero ink notch (N3).
      const brim = smoothDisc(0.275, 0.04, o.brim, 26);
      const crown = lathe(24, 16, v => {
        if (v <= 0.78) {
          const t = v / 0.78;
          const a = t * (Math.PI / 2);
          return [0.182 * Math.pow(Math.sin(a), 0.56), 0.165 * Math.cos(a) + 0.015];
        }
        const t = (v - 0.78) / 0.22;
        return [0.182 * (1 - t), 0.015 * (1 - t)];
      }, () => hexRgb(o.straw));
      const ribbon = smoothDisc(0.194, 0.048, o.ribbon, 24).translate(0, 0.042, 0);
      for (const g of [brim, crown, ribbon]) {
        g.rotateX(-0.14);
        g.rotateZ(-0.25);
        g.translate(0.215, 0.625, -0.022);
      }
      return { shape: [brim, crown], detail: [ribbon] };
    }

    case 'explorer': {
      // SF4 + N1 + N2:
      // - Smooth 48-point closed superellipse mask frame with a soft Gaussian nose notch (in `detail`,
      //   no corners, no ink whiskers), sitting comfortably around the raised eyes (`EYE_Y = 0.468`)
      //   so Mina's mouth (`MOUTH_Y = 0.348`) is completely clear below the frame even at 320×568!
      // - Clear pale-aqua lens (`opacity: 0.28`) with a tilted 20° white glint tucked into the top-left corner.
      // - Smooth continuous `sweep()` teal strap routed cleanly BEHIND the pink lip with zero poke-through
      //   and rounded ends tucked inside the frame (in `detail`, zero ink whiskers!).
      // - Smooth continuous `sweep()` orange snorkel on the right, outside the pink lip, with its own
      //   clean thin dark backing tube (kept out of inflated hull -> zero ink whiskers or spikes!).
      const ey = EYE_Y + 0.008;
      const rimCurve = (t: number): V3 => {
        const a = t * 2 * Math.PI;
        const ca = Math.cos(a), sa = Math.sin(a);
        // Rounded superellipse (power 0.62) for silky smooth corners matching #656's goggle mask.
        const sx = Math.sign(ca) * Math.pow(Math.abs(ca), 0.62);
        const sy = Math.sign(sa) * Math.pow(Math.abs(sa), 0.62);
        const x = sx * 0.205;
        let y = ey + sy * 0.072;
        // Soft nose notch on the bottom center of the mask rim.
        if (sy < 0) y += Math.exp(-Math.pow(x / 0.052, 2)) * 0.024 * (-sy);
        return minaFaceAt(x, y, 0.03);
      };
      const rimRgb = hexRgb(o.maskRim);
      const maskFrame = sweep(10, 48, rimCurve, () => [0, 0, 1], () => 0.016, () => 0.016, () => rimRgb);

      // Smooth horizontal teal side straps hugging the body contour straight back from the mask sides
      // and tucking cleanly behind the silhouette (matching #656's side straps — never floating above
      // the head and never crossing over the pink right lip!).
      const leftStrap = smoothTube([
        minaFaceAt(-0.202, ey + 0.004, 0.024),
        [-0.31, ey - 0.012, 0.20],
        [-0.375, ey - 0.028, 0.07],
        [-0.39, ey - 0.036, -0.06],
      ], 0.017, o.maskRim, 8, 16);
      const rightStrap = smoothTube([
        minaFaceAt(0.202, ey + 0.004, 0.024),
        [0.30, ey - 0.010, 0.20],
        [0.352, ey - 0.020, 0.09],
        [0.356, ey - 0.026, 0.01],
      ], 0.017, o.maskRim, 8, 16);
      const strap = merge([leftStrap, rightStrap]);
      leftStrap.dispose();
      rightStrap.dispose();

      // Smooth continuous curved orange snorkel rising outside the pink right lip (`x >= 0.48`),
      // kept in `detail` (with a crisp smooth dark backing tube directly behind along -cameraDir, NOT inflated ink!).
      const snorkelPts: V3[] = [
        [0.44, ey - 0.06, 0.14],
        [0.49, ey - 0.02, 0.1],
        [0.5, ey + 0.11, 0.06],
        [0.5, ey + 0.22, 0.04],
        [0.56, ey + 0.25, 0.03],
      ];
      const snorkel = smoothTube(snorkelPts, 0.036, o.snorkel, 12, 24);
      const snorkelBack = smoothTube(
        snorkelPts.map(([x, y, z]): V3 => [x, y - 0.020, z - 0.020]),
        0.046,
        o.snorkelOutline,
        12,
        24,
      );

      // N2: short crisp white glint tucked inside the lens's top-left corner, tilted ~20° away from the eye!
      const glint = stroke3D([
        minaFaceAt(-0.168, ey + 0.026, 0.044),
        minaFaceAt(-0.128, ey + 0.040, 0.044),
      ], 0.007, o.maskGlint, 6);

      // Curved clear pale-aqua glass pane following the front dome so both eyes shine clearly through it.
      const lensGeo = surface(20, 10, (u, v) => {
        const x = -0.192 + u * 0.384;
        const yBot = ey - 0.064 + Math.exp(-Math.pow(x / 0.052, 2)) * 0.024;
        const yTop = ey + 0.066 - Math.pow(x / 0.24, 2) * 0.012;
        const y = yBot + v * (yTop - yBot);
        return minaFaceAt(x, y, 0.03);
      }, () => hexRgb(o.maskLens));
      const lensMat = new MeshBasicMaterial({ color: o.maskLens, transparent: true, opacity: 0.26, depthWrite: false });

      return {
        shape: [],
        detail: [maskFrame, strap, snorkelBack, snorkel, ...glint],
        lens: { geometry: lensGeo, material: lensMat },
      };
    }

    case 'starlight': {
      // SF3 + N5: a clear, symmetric golden ARC across the upper front of the dome as seen from 45°
      // (computed via `minaDomeAtScreen` so it reads as a gentle crown arc, never an upside-down "V"),
      // with three plump bevelled 3D golden stars perched right along the arc (all in `detail`, zero ink whiskers).
      const goldRgb = hexRgb(o.crownGold);
      const bandCurve = (t: number): V3 => {
        const x = -0.09 + t * 0.38; // spans cleanly beside the top-left spire across the crown
        const sy = -0.295 - Math.sin(t * Math.PI) * 0.048; // gentle symmetric upward arch from 45°!
        return minaDomeAtScreen(x, sy, 0.018);
      };
      const band = sweep(
        12,
        24,
        bandCurve,
        () => [0, 0, 1],
        t => 0.022 * Math.pow(Math.sin(Math.PI * clamp(t, 0.04, 0.96)), 0.3),
        t => 0.032 * Math.pow(Math.sin(Math.PI * clamp(t, 0.04, 0.96)), 0.3),
        () => goldRgb,
      );
      const pLeft = bandCurve(0.2);
      const pMid = bandCurve(0.5);
      const pRight = bandCurve(0.8);
      const big = star3D(0.132, 0.066, 0.038, o.star, o.starEdge)
        .rotateX(-0.34).rotateZ(-0.04)
        .translate(pMid[0], pMid[1] + 0.09, pMid[2] - 0.03);
      const left = star3D(0.09, 0.045, 0.032, o.star, o.starEdge)
        .rotateX(-0.32).rotateZ(0.2)
        .translate(pLeft[0] - 0.015, pLeft[1] + 0.072, pLeft[2] - 0.02);
      const right = star3D(0.09, 0.045, 0.032, o.star, o.starEdge)
        .rotateX(-0.32).rotateZ(-0.22)
        .translate(pRight[0] + 0.015, pRight[1] + 0.072, pRight[2] - 0.02);
      return { shape: [], detail: [band, big, left, right] };
    }
  }
}

/** Build 3D Mina in `outfit`, sharing the shore's lit, ink and shadow materials. */
export function buildMina(outfit: OutfitId, materials: Pick<SceneMaterials, 'lit' | 'ink' | 'shadow'>): MinaModel {
  const root = new Group();
  root.name = 'mina';
  const body = new Group();
  body.name = 'mina.body';
  root.add(body);

  const whorl = bodyWhorlGeometry();
  const spire = spireGeometry();
  const lip = pinkLipGeometry();
  const wear = outfitParts(outfit);

  const hullParts = [whorl, spire, lip, ...wear.shape];
  const litParts = [...hullParts.map(g => g.clone()), ...wear.detail];
  const litGeo = merge(litParts);
  const hullGeo = merge(hullParts);
  const inkGeo = inflate(hullGeo, MINA_INK);
  for (const g of [...hullParts, ...litParts]) g.dispose();
  hullGeo.dispose();

  const bodyMesh = new Mesh(litGeo, materials.lit);
  bodyMesh.name = 'mina.shell';
  const inkMesh = new Mesh(inkGeo, materials.ink);
  inkMesh.name = 'mina.ink';
  body.add(bodyMesh, inkMesh);

  const cheeksGeo = cheeksGeometry();
  const cheeksMesh = new Mesh(cheeksGeo, materials.lit);
  cheeksMesh.name = 'mina.cheeks';
  body.add(cheeksMesh);

  const openEyesGeo = openEyesGeometry();
  const cheerEyesGeo = cheerEyesGeometry();
  const openEyesMesh = new Mesh(openEyesGeo, materials.lit);
  openEyesMesh.name = 'mina.eyes.open';
  const cheerEyesMesh = new Mesh(cheerEyesGeo, materials.lit);
  cheerEyesMesh.name = 'mina.eyes.cheer';
  cheerEyesMesh.visible = false;
  body.add(openEyesMesh, cheerEyesMesh);
  const eyes = { open: openEyesMesh, cheer: cheerEyesMesh };

  const mouthGeos = buildMouths();
  const makeMouth = (key: MinaPose, g: BufferGeometry) => {
    const m = new Mesh(g, materials.lit);
    m.name = `mina.mouth.${key}`;
    m.visible = key === 'idle';
    body.add(m);
    return m;
  };
  const mouths = {
    idle: makeMouth('idle', mouthGeos.idle),
    sing: makeMouth('sing', mouthGeos.sing),
    slip: makeMouth('slip', mouthGeos.slip),
    cheer: makeMouth('cheer', mouthGeos.cheer),
  };

  const extraMaterials: Material[] = [];
  const builtGeos: BufferGeometry[] = [
    litGeo, inkGeo, cheeksGeo, openEyesGeo, cheerEyesGeo,
    mouthGeos.idle, mouthGeos.sing, mouthGeos.slip, mouthGeos.cheer,
  ];

  if (wear.lens) {
    const lensMesh = new Mesh(wear.lens.geometry, wear.lens.material);
    lensMesh.name = 'mina.outfit.lens';
    lensMesh.renderOrder = 4;
    body.add(lensMesh);
    extraMaterials.push(wear.lens.material);
    builtGeos.push(wear.lens.geometry);
  }

  const shadowGeo = contactShadowDisc(0.45, 20);
  const shadow = contactShadow(shadowGeo, materials.shadow);
  shadow.name = 'mina.shadow';
  shadow.position.set(0.04, 0.002, 0.02);
  shadow.renderOrder = 1;
  root.add(shadow);
  builtGeos.push(shadowGeo);

  root.traverse(o => { if ((o as Mesh).isMesh) o.frustumCulled = false; });

  return {
    root, body, shadow, outfit, eyes, mouths, extraMaterials,
    dispose() {
      for (const g of builtGeos) g.dispose();
      for (const m of extraMaterials) m.dispose();
    },
  };
}

export type MinaPoseInput = {
  readonly pose: MinaPose;
  /** Seconds into a cheer (ignored outside `cheer` and ignored under Reduce Motion). */
  readonly cheerTime: number;
  readonly reducedMotion: boolean;
};

/**
 * Pose Mina for this frame.
 * - `idle`: upright, relaxed, warm smile.
 * - `sing`: taken BEFORE the 1.0 s rest and held completely STILL through rest and playback
 *   (no sway, no blink, no nod, no bob).
 * - `slip`: gentle sympathetic head tilt so a child who can't hear still sees a slip.
 * - `cheer`: joyful hop, closed happy eyes, and open beaming smile at the end of a song or level;
 *   under Reduce Motion a still celebratory pose (zero oscillation).
 */
export function poseMina(mina: MinaModel, input: MinaPoseInput): void {
  const { pose, reducedMotion } = input;
  mina.eyes.open.visible = pose !== 'cheer';
  mina.eyes.cheer.visible = pose === 'cheer';
  mina.mouths.idle.visible = pose === 'idle';
  mina.mouths.sing.visible = pose === 'sing';
  mina.mouths.slip.visible = pose === 'slip';
  mina.mouths.cheer.visible = pose === 'cheer';

  if (pose === 'sing') {
    mina.body.position.set(0, 0.018, 0);
    mina.body.rotation.set(-0.14, 0, 0);
    mina.body.scale.set(1, 1.03, 1);
    return;
  }

  if (pose === 'slip') {
    mina.body.position.set(0, 0, 0);
    mina.body.rotation.set(0.04, -0.06, 0.34);
    mina.body.scale.set(1, 1, 1);
    return;
  }

  if (pose === 'cheer') {
    if (reducedMotion) {
      mina.body.position.set(0, 0.04, 0);
      mina.body.rotation.set(-0.12, 0, -0.08);
      mina.body.scale.set(1.03, 1.05, 1.03);
      return;
    }
    const t = Math.max(0, input.cheerTime);
    const hop = Math.abs(Math.sin(t * Math.PI * 2.2)) * MINA_CHEER_HOP;
    const wiggle = Math.sin(t * Math.PI * 4.4) * 0.13;
    const stretch = 1 + (hop / MINA_CHEER_HOP) * 0.05;
    mina.body.position.set(0, hop, 0);
    mina.body.rotation.set(-0.1, 0, wiggle);
    mina.body.scale.set(1 / Math.sqrt(stretch), stretch, 1 / Math.sqrt(stretch));
    return;
  }

  mina.body.position.set(0, 0, 0);
  mina.body.rotation.set(0, -0.05, 0);
  mina.body.scale.set(1, 1, 1);
}

export type MinaLocalBounds = {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  readonly width: number;
  readonly height: number;
  readonly cx: number;
};

/**
 * Projected screen-space bounds of Mina across every pose (idle, sing, slip, and peak cheer)
 * in her own model units, using the fixed 45° orthographic projection `(x, z * sin 45° - y * cos 45°)`.
 * Fitting Mina by this union guarantees she never touches the bar, shells, palms, or Islander in any pose.
 */
export function measureMinaBounds(mina: MinaModel): MinaLocalBounds {
  const poses: readonly MinaPoseInput[] = [
    { pose: 'idle', cheerTime: 0, reducedMotion: true },
    { pose: 'sing', cheerTime: 0, reducedMotion: true },
    { pose: 'slip', cheerTime: 0, reducedMotion: true },
    { pose: 'cheer', cheerTime: 0, reducedMotion: true },
    { pose: 'cheer', cheerTime: 1 / (4 * 2.2), reducedMotion: false },
    { pose: 'cheer', cheerTime: 1 / (2 * 2.2), reducedMotion: false },
    { pose: 'cheer', cheerTime: 3 / (4 * 2.2), reducedMotion: false },
  ];
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  const savedPos = mina.body.position.clone(), savedRot = mina.body.rotation.clone(), savedScale = mina.body.scale.clone();
  for (const p of poses) {
    poseMina(mina, p);
    mina.root.updateMatrixWorld(true);
    mina.root.traverseVisible(o => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      const pos = mesh.geometry.getAttribute('position');
      if (!pos) return;
      const e = mesh.matrixWorld.elements;
      for (let i = 0; i < pos.count; i++) {
        const lx = pos.getX(i), ly = pos.getY(i), lz = pos.getZ(i);
        const wx = e[0] * lx + e[4] * ly + e[8] * lz + e[12];
        const wy = e[1] * lx + e[5] * ly + e[9] * lz + e[13];
        const wz = e[2] * lx + e[6] * ly + e[10] * lz + e[14];
        const sx = wx;
        const sy = wz * SIN_PITCH - wy * COS_PITCH;
        if (sx < minX) minX = sx;
        if (sx > maxX) maxX = sx;
        if (sy < minY) minY = sy;
        if (sy > maxY) maxY = sy;
      }
    });
  }
  mina.body.position.copy(savedPos);
  mina.body.rotation.copy(savedRot);
  mina.body.scale.copy(savedScale);
  poseMina(mina, { pose: 'idle', cheerTime: 0, reducedMotion: true });
  return { minX, maxX, minY, maxY, width: maxX - minX, height: maxY - minY, cx: (minX + maxX) / 2 };
}

/** Clamp helper exported for tests if needed. */
export { clamp as clampMina };
