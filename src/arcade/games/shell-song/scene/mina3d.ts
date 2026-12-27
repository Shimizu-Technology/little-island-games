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
 * Mina the singing shell in 3D, matching SS1.15's 2D Mina design (PR #656) so a child sees the
 * same companion everywhere:
 * - a smooth, rounded purple body whorl (`#9A72D4`) with a soft pale-lavender top highlight;
 * - a striped tapering spire sitting top-left (`#B08FE2` with `#D9C8F6` bands and `#6E4CA8` seams);
 * - a flared pink shell lip along her right side (`#F6C9D6`);
 * - a friendly face directly on her purple body: round dark eyes with crisp white catchlights,
 *   pink oval blush cheeks, and a warm small smile (closed happy eyes and an open smile on `cheer`).
 *
 * Coordinates: model units, base resting on y = 0, facing +z toward the fixed 45° camera.
 * Every colour is `#RRGGBB` hex only.
 *
 * Poses:
 * - `idle`: relaxed attentive listening pose on the child's turn (and on the picture screen), warm smile.
 * - `sing`: still singing pose taken BEFORE the 1.0 s rest and held completely still through rest
 *   and song playback (slightly lifted posture, soft singing "o" mouth, zero sway/bob/blink/notes).
 * - `slip`: gentle sympathetic head tilt on a slip (no shake or scold).
 * - `cheer`: joyful hop, closed happy eyes, and open beaming smile at the end of a song or level
 *   (still celebratory pose under Reduce Motion).
 */

export type MinaPose = 'idle' | 'sing' | 'slip' | 'cheer';

export const MINA_COLOURS = {
  shell: '#9A72D4',
  spire: '#B08FE2',
  band: '#D9C8F6',
  seam: '#6E4CA8',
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

/** Connect 3D points with smooth tube segments (for smiles, happy closed eyes, straps, mask rim, snorkel). */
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

/**
 * Mina's smooth, rounded purple body whorl (`#9A72D4`) resting flat on y = 0, with a soft pale
 * lavender highlight curving across the upper front dome, a gentle darker seam low down, and
 * smooth analytical ellipsoid normals so there is zero polygonal faceting even in close-up.
 */
function bodyWhorlGeometry(): BufferGeometry {
  const c = MINA_COLOURS;
  const colShell = hexRgb(c.shell);
  const colBand = hexRgb(c.band);
  const colSeam = hexRgb(c.seam);

  const g = surface(44, 28, (u, v) => {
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
    // Soft pale-lavender glossy highlight band across the upper front of the body whorl (matches 2D Mina).
    const frontness = Math.max(0, Math.sin(th));
    const hiBand = Math.exp(-Math.pow((v - 0.28) / 0.095, 2)) * Math.pow(frontness, 1.3);
    let col = lerpRgb(colShell, colBand, hiBand * 0.62);
    // Gentle darker lavender seam low down along the belly underside.
    if (v > 0.74) {
      const t = clamp((v - 0.74) / 0.26, 0, 1);
      col = lerpRgb(col, colSeam, t * t * 0.48);
    }
    return col;
  });
  // Analytical smooth outward normals on the ellipsoid eliminate flat-triangle faceting at close-up.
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
 * Mina's striped tapering spire leaning up to the top-left (`-x`), built as one continuous smooth
 * multi-turn lathe with pale lavender stripes and soft purple seams aligned cleanly along rings `v`.
 */
function spireGeometry(): BufferGeometry {
  const c = MINA_COLOURS;
  const colSpire = hexRgb(c.spire);
  const colBand = hexRgb(c.band);
  const colSeam = hexRgb(c.seam);

  const HEIGHT = 0.48;
  const BASE_R = 0.21;
  const radiusAt = (v: number) => {
    if (v <= 0.05) return 0.05 * Math.sin(((v / 0.05) * Math.PI) / 2);
    const taper = 0.045 + (BASE_R - 0.045) * Math.pow(v, 0.88);
    const tierPhase = Math.sin(clamp((v - 0.05) / 0.9, 0, 1) * Math.PI * 3);
    const bulge = 1 + 0.14 * Math.pow(Math.max(0, tierPhase), 1.3) - 0.08 * Math.pow(Math.max(0, -tierPhase), 1.6);
    return taper * bulge;
  };
  const g = lathe(32, 36, v => {
    if (v <= 0.05) {
      const t = v / 0.05;
      return [radiusAt(v), HEIGHT - 0.025 * (1 - Math.cos((t * Math.PI) / 2))];
    }
    return [radiusAt(v), HEIGHT * (1 - v)];
  }, (_u, v): V3 => {
    // Smooth pale band on each turn's upper bulge, soft dark purple seam in each crease (aligned strictly to v!).
    const s = Math.sin(clamp((v - 0.05) / 0.9, 0, 1) * Math.PI * 3);
    if (s > 0.35) {
      const t = clamp((s - 0.35) / 0.65, 0, 1);
      return lerpRgb(colSpire, colBand, t * t * 0.72);
    }
    if (s < -0.45) {
      const t = clamp((-s - 0.45) / 0.55, 0, 1);
      return lerpRgb(colSpire, colSeam, t * t * 0.65);
    }
    return colSpire;
  });
  // Smooth radial lathe normals before rotating/placing the spire.
  const pos = g.getAttribute('position'), nrm = g.getAttribute('normal');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const r = Math.hypot(x, z);
    const vEst = clamp(1 - y / HEIGHT, 0.01, 0.99);
    const dr = (radiusAt(Math.min(1, vEst + 0.01)) - radiusAt(Math.max(0, vEst - 0.01))) / (0.02 * HEIGHT);
    const nx = r > 1e-5 ? x / r : 0, nz = r > 1e-5 ? z / r : 0, ny = r < 0.02 ? 1 : dr;
    const len = Math.hypot(nx, ny, nz) || 1;
    nrm.setXYZ(i, nx / len, ny / len, nz / len);
  }
  nrm.needsUpdate = true;
  // Lean the spire up to Mina's top-left (-x) matching 2D Mina's `translate(35 52) rotate(-40)`.
  g.rotateZ(0.68);
  g.rotateX(-0.14);
  g.translate(-0.17, 0.44, -0.04);
  return g;
}

/**
 * Mina's flared pink shell lip hugging her viewer-right side (`+x`), matching 2D Mina's graceful
 * crescent opening flare on the right edge of her purple shell.
 */
function pinkLipGeometry(): BufferGeometry {
  const c = MINA_COLOURS;
  const colLip = hexRgb(c.lip);
  const colInner = hexRgb(c.lipInner);
  const lip = surface(24, 24, (u, v) => {
    const a = u * 2 * Math.PI;
    const phi = v * Math.PI; // 0 = top tip of flare, PI = bottom tip
    const sinP = Math.sin(phi), cosP = Math.cos(phi);
    // Sleek crescent shell lip hugging the right flank (+x) of the body whorl.
    const cx = 0.36 + 0.045 * sinP;
    const cy = 0.3 + 0.255 * cosP;
    const cz = 0.04 + 0.025 * sinP;
    const rx = 0.068 * Math.pow(sinP, 0.65);
    const rz = 0.145 * Math.pow(sinP, 0.65);
    return [cx + rx * Math.cos(a), cy, cz + rz * Math.sin(a)];
  }, (u): V3 => {
    const t = Math.pow(Math.max(0, Math.cos(u * 2 * Math.PI - 0.45)), 3);
    return lerpRgb(colLip, colInner, t * 0.36);
  });
  // Smooth outward normals around the lip's spine so the pink lip shades smoothly.
  const pos = lip.getAttribute('position'), nrm = lip.getAttribute('normal');
  for (let i = 0; i < pos.count; i++) {
    const nx = (pos.getX(i) - 0.34) / 0.08;
    const ny = (pos.getY(i) - 0.3) / 0.26;
    const nz = (pos.getZ(i) - 0.04) / 0.15;
    const len = Math.hypot(nx, ny, nz) || 1;
    nrm.setXYZ(i, nx / len, ny / len, nz / len);
  }
  nrm.needsUpdate = true;
  return lip;
}

/** Point on Mina's smooth front purple body whorl (facing +z toward the 45° camera). */
function minaFaceAt(x: number, y: number, out = 0.01): V3 {
  const dx = x / BODY_RX, dy = (y - BODY_CY) / BODY_RY;
  const z = BODY_RZ * Math.sqrt(Math.max(0.06, 1 - dx * dx - dy * dy));
  const nx = x / (BODY_RX * BODY_RX), ny = (y - BODY_CY) / (BODY_RY * BODY_RY), nz = z / (BODY_RZ * BODY_RZ);
  const len = Math.hypot(nx, ny, nz) || 1;
  return [x + (nx / len) * out, y + (ny / len) * out, z + (nz / len) * out];
}

/** Open round dark eyes with crisp white catchlights (used in `idle`, `sing`, `slip` — NO stern brows!). */
function openEyesGeometry(): BufferGeometry {
  const c = MINA_COLOURS;
  const parts: BufferGeometry[] = [];
  const eyeX = 0.115, eyeY = 0.372;
  for (const side of [-1, 1]) {
    const cx = side * eyeX;
    parts.push(ball(1, minaFaceAt(cx, eyeY, 0.008), c.eye, 14, [0.05, 0.058, 0.022]));
    parts.push(ball(1, minaFaceAt(cx - 0.017, eyeY + 0.021, 0.024), c.shine, 10, [0.02, 0.02, 0.012]));
  }
  const merged = merge(parts);
  for (const g of parts) g.dispose();
  return merged;
}

/** Closed happy smiling eyes `∩ ∩` (smooth 7-point rounded arcs used in `cheer`, matching #656). */
function cheerEyesGeometry(): BufferGeometry {
  const c = MINA_COLOURS;
  const parts: BufferGeometry[] = [];
  const eyeX = 0.115, eyeY = 0.372;
  for (const side of [-1, 1]) {
    const cx = side * eyeX;
    const pts: V3[] = [];
    for (let i = 0; i <= 6; i++) {
      const t = i / 6; // 0 = inner end, 1 = outer end
      const dx = side * (-0.054 + t * 0.108);
      // Smooth sinusoidal arch with gentle inner lift compensating for the dome's 45° z curve.
      const arch = Math.sin(t * Math.PI) * 0.054 + (1 - t) * 0.018 - 0.016;
      pts.push(minaFaceAt(cx + dx, eyeY + arch, 0.016));
    }
    parts.push(...stroke3D(pts, 0.015, c.eye, 7));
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
    parts.push(ball(1, minaFaceAt(side * 0.215, 0.27, 0.006), c.cheek, 12, [0.06, 0.035, 0.016]));
  }
  const merged = merge(parts);
  for (const g of parts) g.dispose();
  return merged;
}

/** Mina's four pose-specific mouths (only one is visible at a time). */
function buildMouths(): { idle: BufferGeometry; sing: BufferGeometry; slip: BufferGeometry; cheer: BufferGeometry } {
  const c = MINA_COLOURS;
  const pack = (parts: BufferGeometry[]) => { const m = merge(parts); for (const g of parts) g.dispose(); return m; };

  // Idle / listening: sweet small curved smile matching #656.
  const idle = pack(stroke3D([
    minaFaceAt(-0.068, 0.27, 0.014),
    minaFaceAt(-0.034, 0.246, 0.014),
    minaFaceAt(0, 0.238, 0.014),
    minaFaceAt(0.034, 0.246, 0.014),
    minaFaceAt(0.068, 0.27, 0.014),
  ], 0.014, c.mouth, 7));

  // Singing (held still during rest and playback): sweet soft rounded singing "o".
  const sing = pack([
    ball(1, minaFaceAt(0, 0.25, 0.012), c.mouth, 14, [0.045, 0.05, 0.02]),
    ball(1, minaFaceAt(0, 0.232, 0.026), c.tongue, 10, [0.026, 0.017, 0.012]),
  ]);

  // Slip ("hmm" with head tilt): tiny gentle sideways-curious mouth.
  const slip = pack([
    ...stroke3D([
      minaFaceAt(-0.044, 0.25, 0.014),
      minaFaceAt(0, 0.258, 0.014),
      minaFaceAt(0.044, 0.246, 0.014),
    ], 0.012, c.mouth, 6),
  ]);

  // Cheer: joyful open happy D-smile with bright pink tongue clearly visible on the front (matching #656).
  const cheer = pack([
    ball(1, minaFaceAt(0, 0.245, 0.012), c.mouth, 14, [0.072, 0.052, 0.02]),
    ...stroke3D([
      minaFaceAt(-0.068, 0.274, 0.016),
      minaFaceAt(0, 0.271, 0.016),
      minaFaceAt(0.068, 0.274, 0.016),
    ], 0.011, c.mouth, 6),
    ball(1, minaFaceAt(0, 0.224, 0.028), c.tongue, 10, [0.048, 0.024, 0.015]),
  ]);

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
      // Natural island Mina: smooth purple shell, top-left striped spire, and pink right lip (matches #656).
      return { shape: [], detail: [] };

    case 'sunhat': {
      // Wide straw sun hat with coral-red ribbon band, perched on the top-right of the body whorl
      // and tipped gently right away from the top-left spire (matches #656's `rotate(8 63 37)`).
      const brim = smoothDisc(0.35, 0.046, o.brim, 26);
      const crown = lathe(24, 16, v => {
        if (v <= 0.78) {
          const t = v / 0.78;
          const a = t * (Math.PI / 2);
          return [0.22 * Math.pow(Math.sin(a), 0.7), 0.21 * Math.cos(a) + 0.018];
        }
        const t = (v - 0.78) / 0.22;
        return [0.22 * (1 - t), 0.018 * (1 - t)];
      }, () => hexRgb(o.straw));
      const ribbon = smoothDisc(0.232, 0.058, o.ribbon, 24).translate(0, 0.048, 0);
      for (const g of [brim, crown, ribbon]) {
        g.rotateX(-0.18);
        g.rotateZ(-0.16);
        g.translate(0.14, 0.625, -0.01);
      }
      return { shape: [brim, crown], detail: [ribbon] };
    }

    case 'explorer': {
      // Clear blue-grey/aqua dive mask over BOTH eyes (open wide single-window frame with no center
      // nose bar blocking eyes, slender teal rim in `detail`, light translucent lens so both eyes
      // and glints shine clearly through at phone size, mouth 100% open below) + orange snorkel curving
      // cleanly OUTSIDE the pink shell lip on her right side with zero clipping!
      const ey = 0.375;
      const rimPts: V3[] = [
        minaFaceAt(-0.195, ey + 0.076, 0.032),
        minaFaceAt(-0.08, ey + 0.09, 0.032),
        minaFaceAt(0.08, ey + 0.09, 0.032),
        minaFaceAt(0.195, ey + 0.076, 0.032),
        minaFaceAt(0.22, ey + 0.008, 0.032),
        minaFaceAt(0.195, ey - 0.056, 0.032),
        minaFaceAt(0.075, ey - 0.064, 0.032),
        minaFaceAt(0, ey - 0.036, 0.032), // gentle nose notch matching #656
        minaFaceAt(-0.075, ey - 0.064, 0.032),
        minaFaceAt(-0.195, ey - 0.056, 0.032),
        minaFaceAt(-0.22, ey + 0.008, 0.032),
        minaFaceAt(-0.195, ey + 0.076, 0.032),
      ];
      const rimParts = stroke3D(rimPts, 0.019, o.maskRim, 7);

      // Teal head strap wrapping snugly around both sides of Mina's purple shell.
      const strapL = stroke3D([
        minaFaceAt(-0.215, ey + 0.008, 0.024),
        [-0.36, ey + 0.008, 0.16],
        [-0.41, ey + 0.008, -0.06],
        [-0.3, ey + 0.008, -0.26],
        [0, ey + 0.008, -0.34],
      ], 0.021, o.maskRim, 6);
      const strapR = stroke3D([
        minaFaceAt(0.215, ey + 0.008, 0.024),
        [0.37, ey + 0.008, 0.21],
        [0.45, ey + 0.008, 0.14],
        [0.46, ey + 0.008, -0.06],
        [0.32, ey + 0.008, -0.26],
        [0, ey + 0.008, -0.34],
      ], 0.021, o.maskRim, 6);

      // Chunky curved orange snorkel rising cleanly OUTSIDE the pink right lip (+x >= 0.50) with zero clipping!
      const snorkelParts = stroke3D([
        [0.44, ey - 0.05, 0.2],
        [0.51, ey - 0.01, 0.16],
        [0.52, ey + 0.14, 0.1],
        [0.51, ey + 0.29, 0.06],
        [0.59, ey + 0.33, 0.05],
      ], 0.04, o.snorkel, 8);

      // Crisp small white glint streak on the upper-left corner of the lens (matching #656).
      const glint = stroke3D([
        minaFaceAt(-0.155, ey + 0.046, 0.044),
        minaFaceAt(-0.108, ey + 0.06, 0.044),
      ], 0.009, o.maskGlint, 6);

      // Curved clear pale-aqua glass pane following the front dome so both eyes shine brightly through it.
      const lensGeo = surface(18, 10, (u, v) => {
        const x = -0.195 + u * 0.39;
        const yBot = ey - 0.056 + Math.exp(-Math.pow(x / 0.045, 2)) * 0.022;
        const yTop = ey + 0.082 - Math.pow(x / 0.24, 2) * 0.012;
        const y = yBot + v * (yTop - yBot);
        return minaFaceAt(x, y, 0.032);
      }, () => hexRgb(o.maskLens));
      const lensMat = new MeshBasicMaterial({ color: o.maskLens, transparent: true, opacity: 0.28, depthWrite: false });

      return {
        shape: [...strapL, ...strapR, ...snorkelParts],
        detail: [...rimParts, ...glint],
        lens: { geometry: lensGeo, material: lensMat },
      };
    }

    case 'starlight': {
      // One smooth continuous curved golden headband swept across the top of the body whorl beside
      // the top-left spire (in `detail` so no inflated ink ever stripes it), topped with three plump
      // bevelled 3D golden stars (also in `detail`, zero ink whiskers).
      const goldRgb = hexRgb(o.crownGold);
      const along = (v: number): V3 => {
        const x = -0.14 + v * 0.44;
        const arc = Math.sin(v * Math.PI);
        const y = 0.505 + arc * 0.1;
        const dx = x / BODY_RX, dy = (y - BODY_CY) / BODY_RY;
        const z = BODY_RZ * Math.sqrt(Math.max(0.05, 1 - dx * dx - dy * dy)) + 0.014;
        return [x, y, z];
      };
      const band = sweep(
        14,
        24,
        along,
        () => [0, 0, 1],
        v => 0.024 * Math.pow(Math.sin(Math.PI * clamp(v, 0.02, 0.98)), 0.35),
        v => 0.036 * Math.pow(Math.sin(Math.PI * clamp(v, 0.02, 0.98)), 0.35),
        () => goldRgb,
      );
      const tiltX = -0.22, tiltZ = -0.1, cx = 0.08, cy = 0.568, cz = 0.055;
      const big = star3D(0.14, 0.07, 0.04, o.star, o.starEdge).rotateX(-0.18).translate(0, 0.145, 0.06);
      const left = star3D(0.095, 0.048, 0.032, o.star, o.starEdge).rotateX(-0.16).rotateZ(0.24).translate(-0.185, 0.09, 0.045);
      const right = star3D(0.095, 0.048, 0.032, o.star, o.starEdge).rotateX(-0.16).rotateZ(-0.24).translate(0.185, 0.09, 0.045);
      const stars = [big, left, right];
      for (const g of stars) {
        g.rotateX(tiltX);
        g.rotateZ(tiltZ);
        g.translate(cx, cy, cz);
      }
      return { shape: [], detail: [band, ...stars] };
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
    // Still singing posture: gently lifted chin toward the camera, zero motion.
    mina.body.position.set(0, 0.018, 0);
    mina.body.rotation.set(-0.14, 0, 0);
    mina.body.scale.set(1, 1.03, 1);
    return;
  }

  if (pose === 'slip') {
    // Clear sympathetic tilt to the side (visible without sound, even at 320×568 phone size).
    mina.body.position.set(0, 0, 0);
    mina.body.rotation.set(0.04, -0.06, 0.34);
    mina.body.scale.set(1, 1, 1);
    return;
  }

  if (pose === 'cheer') {
    if (reducedMotion) {
      // Still celebratory pose under Reduce Motion.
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

  // `idle`: calm seated listening pose on the child's turn.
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
