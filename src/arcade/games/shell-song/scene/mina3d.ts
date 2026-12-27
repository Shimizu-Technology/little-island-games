import {
  BufferGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  Shape,
  ShapeGeometry,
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
  rbox,
  type SceneMaterials,
} from '../../../kit3d/paint';
import { COS_PITCH, hexRgb, lathe, SIN_PITCH, surface, type V3 } from './shells3d';

/**
 * Mina the singing shell in 3D: our own original purple spiral shell with a face, sitting upright
 * on the wet sand beside the child's Islander and wearing the child's chosen star outfit
 * (`island`, `sunhat`, `explorer`, `starlight`).
 *
 * Coordinates: model units, base resting on y = 0, facing +z toward the fixed 45° camera.
 * Her silhouette is a plump upright lavender-purple spiral shell with a curling side whorl and a
 * warm pearly-cream front opening holding her face — distinct from all six playable shells on the
 * sand. Every colour is `#RRGGBB` hex only.
 *
 * Poses:
 * - `idle`: relaxed attentive listening pose on the child's turn (and on the picture screen), warm smile.
 * - `sing`: still singing pose taken BEFORE the 1.0 s rest and held completely still through rest
 *   and song playback (slightly lifted posture, open singing mouth, zero sway/bob/blink/notes).
 * - `slip`: gentle sympathetic head tilt on a slip (no shake or scold).
 * - `cheer`: joyful hop and beaming smile at the end of a song or level (still celebratory pose under
 *   Reduce Motion).
 */

export type MinaPose = 'idle' | 'sing' | 'slip' | 'cheer';

export const MINA_COLOURS = {
  shell: '#B38CE0',
  shellLight: '#D2B7F4',
  shellShade: '#8C62BE',
  shellDeep: '#7148A3',
  spiralRim: '#E9DAFA',
  lip: '#DFC9F7',
  belly: '#FFF2DF',
  bellyShade: '#F4DEC2',
  eyeWhite: '#FFFDF8',
  pupil: '#2E1E36',
  shine: '#FFFFFF',
  lid: '#3B2546',
  cheek: '#F28FA4',
  mouthDark: '#5E2753',
  tongue: '#F27D93',
  blossom: '#FF8C7A',
  blossomCore: '#FFE066',
} as const;

export const MINA_OUTFIT_COLOURS = {
  straw: '#FFD873',
  brim: '#E2AB42',
  ribbon: '#E8654B',
  maskRim: '#255A64',
  maskLens: '#8AE8DF',
  maskGlint: '#FFFFFF',
  snorkel: '#F2793B',
  snorkelTip: '#FFD65A',
  crownBand: '#6B47A6',
  crownGold: '#F2B738',
  star: '#FFE266',
  starEdge: '#C98A22',
} as const;

/** Ink hull thickness in Mina's model units. */
export const MINA_INK = 0.024;
/** Vertical headroom (model units) reserved above Mina for her cheer hop so she never clips the strip. */
export const MINA_CHEER_HOP = 0.16;

export type MinaModel = {
  readonly root: Group;
  readonly body: Group;
  readonly shadow: Mesh;
  readonly outfit: OutfitId;
  readonly mouths: {
    readonly idle: Mesh;
    readonly sing: Mesh;
    readonly slip: Mesh;
    readonly cheer: Mesh;
  };
  /** Extra materials this model created (e.g. the explorer mask's translucent aqua lens). */
  readonly extraMaterials: readonly Material[];
  dispose(): void;
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const frac = (x: number) => x - Math.floor(x);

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

/** A 3D thick star (front and back faces plus bevelled rim) so it reads from 45° above without vanishing. */
function star3D(outer: number, inner: number, depth: number, frontHex: string, edgeHex: string): BufferGeometry {
  const pts: [number, number][] = [];
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 ? inner : outer;
    pts.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  const front = paint(new ShapeGeometry(starShape(outer, inner)).translate(0, 0, depth / 2), frontHex);
  const back = paint(new ShapeGeometry(starShape(outer, inner)).rotateY(Math.PI).translate(0, 0, -depth / 2), edgeHex);
  // Build thick golden edge band by linking rim pairs with small capsules/bars.
  const rim: BufferGeometry[] = [front, back];
  const rimR = depth * 0.56;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
    const seg = cyl(rimR, rimR, len, [0, 0, 0], edgeHex, 6);
    seg.rotateZ(Math.atan2(dy, dx) - Math.PI / 2);
    seg.translate(mx, my, 0);
    rim.push(seg);
  }
  const merged = merge(rim);
  for (const g of rim) g.dispose();
  return merged;
}

/**
 * Mina's sculpted purple spiral shell body: a plump upright lavender shell with fluted spiral ribs,
 * resting flat on y = 0, with a warm pearly-cream front opening tilted gently toward the 45° camera.
 */
function shellBodyGeometry(): BufferGeometry {
  const c = MINA_COLOURS;
  const colShell = hexRgb(c.shell);
  const colLight = hexRgb(c.shellLight);
  const colShade = hexRgb(c.shellShade);
  const colDeep = hexRgb(c.shellDeep);

  const RX = 0.37, RY = 0.37, RZ = 0.32, CY = 0.37;
  const main = surface(36, 26, (u, v) => {
    const phi = v * Math.PI; // 0 = top pole, PI = bottom pole
    const th = u * 2 * Math.PI; // 0 = +x, PI/2 = +z (front!)
    const sinP = Math.sin(phi), cosP = Math.cos(phi);
    // Subtle spiral fluting around the back and sides; smooth across the front opening.
    const frontFace = Math.max(0, Math.sin(th) * sinP);
    const flute = (1 - Math.pow(frontFace, 1.4)) * 0.032 * Math.sin(th * 9 + v * 7);
    // Slight asymmetry hinting at the coiled spiral shell pulling toward +x.
    const swell = 1 + 0.05 * Math.cos(th - 0.35) * sinP;
    const x = RX * (1 + flute) * swell * sinP * Math.cos(th);
    const z = RZ * (1 + flute) * sinP * Math.sin(th);
    // Flatten the very bottom slightly so Mina sits solidly on the wet sand at y = 0.
    const rawY = CY + RY * cosP;
    const y = Math.max(0, rawY < 0.06 ? rawY * 0.65 : rawY);
    return [x, y, z];
  }, (u, v): V3 => {
    // Pure lavender-purple spiral stripes across the shell body; the pearly face cushion is its own smooth mesh.
    const band = frac(v * 5 + u * 2);
    if (band < 0.22) return colLight;
    if (band > 0.72) return colShade;
    if (v > 0.82) return colDeep;
    return colShell;
  });

  // Coiled spiral apex emerging cleanly from Mina's upper-right side (+x, slightly back),
  // stepped tapering whorls that make her unmistakably a purple spiral shell!
  const whorlParts: BufferGeometry[] = [main];
  const tiers: readonly [number, number, number, number, string][] = [
    [0.32, 0.44, -0.04, 0.17, c.shell],
    [0.42, 0.48, -0.06, 0.12, c.shellLight],
    [0.49, 0.51, -0.08, 0.075, c.shellShade],
    [0.54, 0.53, -0.09, 0.04, c.spiralRim],
  ];
  for (const [x, y, z, r, hex] of tiers) {
    whorlParts.push(ball(r, [x, y, z], hex, 12, [0.92, 1.05, 0.92]));
  }
  const merged = merge(whorlParts);
  for (const g of whorlParts) g.dispose();
  return merged;
}

/** Smooth rounded pearly-cream face cushion and soft lavender lip ring (zero triangle zigzags). */
function faceCushionGeometry(): BufferGeometry {
  const c = MINA_COLOURS;
  const lip = ball(1, [0, 0, 0], c.spiralRim, 26, [0.326, 0.282, 0.236]).translate(0, 0.39, 0.09);
  const belly = ball(1, [0, 0, 0], c.belly, 28, [0.31, 0.265, 0.235]).translate(0, 0.39, 0.094);
  const merged = merge([lip, belly]);
  lip.dispose();
  belly.dispose();
  return merged;
}

/** Connect 3D points with smooth tube segments (for smile / lid arcs). */
function stroke3D(pts: readonly V3[], r: number, color: string, seg = 6): BufferGeometry[] {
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

/** Point on Mina's front pearly face dome (facing +z and slightly up toward the 45° camera). */
function minaFaceAt(x: number, y: number, out = 0.012): V3 {
  const RX = 0.37, RY = 0.37, RZ = 0.32, CY = 0.37;
  const dx = x / RX, dy = (y - CY) / RY;
  const z = RZ * Math.sqrt(Math.max(0.05, 1 - dx * dx - dy * dy));
  const nx = x / (RX * RX), ny = (y - CY) / (RY * RY), nz = z / (RZ * RZ);
  const len = Math.hypot(nx, ny, nz) || 1;
  const lift = out + 0.012;
  return [x + (nx / len) * lift, y + (ny / len) * lift, z + (nz / len) * lift];
}

/** Mina's eyes, upper lids, catchlights, and rosy cheeks (shared across all poses). */
function faceBaseGeometry(): BufferGeometry {
  const c = MINA_COLOURS;
  const parts: BufferGeometry[] = [];
  const eyeX = 0.115, eyeY = 0.445;

  for (const side of [-1, 1]) {
    const cx = side * eyeX;
    // Crisp warm sclera, big espresso iris/pupil, and twin white catchlights.
    parts.push(ball(1, minaFaceAt(cx, eyeY, 0.01), c.eyeWhite, 12, [0.058, 0.064, 0.024]));
    parts.push(ball(1, minaFaceAt(cx, eyeY - 0.002, 0.022), c.pupil, 12, [0.042, 0.048, 0.022]));
    parts.push(ball(1, minaFaceAt(cx - 0.016, eyeY + 0.02, 0.036), c.shine, 8, [0.017, 0.017, 0.012]));
    parts.push(ball(1, minaFaceAt(cx + 0.014, eyeY - 0.016, 0.035), c.shine, 6, [0.009, 0.009, 0.008]));
    // Soft upper lash arc framing the top of each eye.
    parts.push(...stroke3D([
      minaFaceAt(cx - side * 0.054, eyeY + 0.02, 0.028),
      minaFaceAt(cx - side * 0.022, eyeY + 0.055, 0.028),
      minaFaceAt(cx + side * 0.022, eyeY + 0.055, 0.028),
      minaFaceAt(cx + side * 0.058, eyeY + 0.022, 0.028),
    ], 0.011, c.lid, 6));
    // Rosy oval cheeks below and outward of the eyes.
    parts.push(ball(1, minaFaceAt(side * 0.175, 0.355, 0.008), c.cheek, 10, [0.052, 0.032, 0.016]));
  }
  const merged = merge(parts);
  for (const g of parts) g.dispose();
  return merged;
}

/** Mina's four pose-specific mouths (only one is visible at a time). */
function buildMouths(): { idle: BufferGeometry; sing: BufferGeometry; slip: BufferGeometry; cheer: BufferGeometry } {
  const c = MINA_COLOURS;
  const pack = (parts: BufferGeometry[]) => { const m = merge(parts); for (const g of parts) g.dispose(); return m; };

  // Idle / listening: warm curved smile.
  const idle = pack(stroke3D([
    minaFaceAt(-0.072, 0.335, 0.02),
    minaFaceAt(-0.036, 0.312, 0.02),
    minaFaceAt(0, 0.305, 0.02),
    minaFaceAt(0.036, 0.312, 0.02),
    minaFaceAt(0.072, 0.335, 0.02),
  ], 0.013, c.lid, 6));

  // Singing (held still during rest and playback): distinct rounded "O" singing mouth.
  const sing = pack([
    ball(1, minaFaceAt(0, 0.315, 0.016), c.lid, 12, [0.054, 0.062, 0.022]),
    ball(1, minaFaceAt(0, 0.315, 0.026), c.mouthDark, 12, [0.042, 0.05, 0.018]),
    ball(1, minaFaceAt(0, 0.288, 0.034), c.tongue, 8, [0.026, 0.018, 0.012]),
  ]);

  // Slip ("hmm" with head tilt): tiny gentle sideways-curious mouth.
  const slip = pack([
    ...stroke3D([
      minaFaceAt(-0.044, 0.315, 0.02),
      minaFaceAt(0, 0.324, 0.02),
      minaFaceAt(0.044, 0.312, 0.02),
    ], 0.012, c.lid, 6),
    ball(1, minaFaceAt(0.02, 0.314, 0.018), c.mouthDark, 8, [0.02, 0.018, 0.012]),
  ]);

  // Cheer (end of song or level): joyful upward-curved beaming smile with happy cheeks and bright tongue!
  const cheer = pack([
    ...stroke3D([
      minaFaceAt(-0.088, 0.344, 0.024),
      minaFaceAt(-0.048, 0.312, 0.024),
      minaFaceAt(0, 0.3, 0.024),
      minaFaceAt(0.048, 0.312, 0.024),
      minaFaceAt(0.088, 0.344, 0.024),
    ], 0.015, c.lid, 6),
    ...stroke3D([
      minaFaceAt(-0.076, 0.338, 0.022),
      minaFaceAt(0, 0.334, 0.022),
      minaFaceAt(0.076, 0.338, 0.022),
    ], 0.011, c.lid, 6),
    ball(1, minaFaceAt(0, 0.318, 0.024), c.mouthDark, 10, [0.056, 0.022, 0.014]),
    ball(1, minaFaceAt(0, 0.308, 0.03), c.tongue, 8, [0.038, 0.015, 0.011]),
  ]);

  return { idle, sing, slip, cheer };
}

type OutfitBuilt = {
  /** Parts included in both the lit body and its cartoon ink hull. */
  shape: BufferGeometry[];
  /** Flush accent details (ribbons, glints, blossoms) drawn on the lit mesh without inflating ink over them. */
  detail: BufferGeometry[];
  /** Optional transparent lens mesh (explorer dive mask) so Mina's eyes stay clearly visible. */
  lens?: { geometry: BufferGeometry; material: Material };
};

/** Smooth closed rounded disc/ring built by lathe so inflated ink outlines stay smooth with zero corner spikes. */
function smoothDisc(r: number, h: number, hex: string, around = 24): BufferGeometry {
  const rgb = hexRgb(hex);
  return lathe(around, 14, v => {
    const a = v * Math.PI;
    const flat = Math.sin(a);
    const rr = r * Math.pow(flat, 0.42);
    const yy = (h / 2) * Math.cos(a);
    return [rr, yy];
  }, () => rgb);
}

/** Build Mina's chosen star outfit so every outfit reads unmistakably as itself even at phone size. */
function outfitParts(outfit: OutfitId): OutfitBuilt {
  const o = MINA_OUTFIT_COLOURS;
  const c = MINA_COLOURS;
  switch (outfit) {
    case 'island': {
      // A charming 5-petal coral plumeria tucked snugly on Mina's upper-left shell rim:
      // one smooth backing dome in `shape` (clean outer outline) and crisp sculpted petals in `detail`.
      const cx = -0.24, cy = 0.64, cz = 0.14;
      const backing = ball(1, [cx, cy, cz + 0.008], c.blossom, 12, [0.105, 0.098, 0.032]);
      const petals: BufferGeometry[] = [];
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * 2 * Math.PI + 0.3;
        petals.push(ball(1, [cx + Math.cos(a) * 0.066, cy + Math.sin(a) * 0.062, cz + 0.02], c.blossom, 8, [0.048, 0.044, 0.026]));
      }
      petals.push(ball(0.036, [cx, cy, cz + 0.036], c.blossomCore, 8));
      return { shape: [backing], detail: petals };
    }
    case 'sunhat': {
      // Wide woven straw sun hat perched atop Mina's shell, tilted gently back (-rotX lifts +z brim)
      // with a smooth rounded lathe brim so inflated ink has zero corner wisps and her eyes stay clear.
      const tilt = -0.22, hy = 0.745, hz = -0.02;
      const brim = smoothDisc(0.47, 0.056, o.brim, 24);
      const crown = lathe(22, 16, v => {
        if (v <= 0.78) {
          const t = v / 0.78;
          const a = t * (Math.PI / 2);
          return [0.29 * Math.pow(Math.sin(a), 0.72), 0.25 * Math.cos(a) + 0.02];
        }
        const t = (v - 0.78) / 0.22;
        return [0.29 * (1 - t), 0.02 * (1 - t)];
      }, () => hexRgb(o.straw));
      const ribbon = smoothDisc(0.305, 0.07, o.ribbon, 22).translate(0, 0.058, 0);
      const knot = ball(0.052, [-0.302, 0.064, 0.05], o.ribbon, 8, [0.8, 0.9, 1.1]);
      for (const g of [brim, crown, ribbon, knot]) { g.rotateX(tilt); g.translate(0, hy, hz); }
      return { shape: [brim, crown], detail: [ribbon, knot] };
    }
    case 'explorer': {
      // Sea-teal diving mask framing Mina's eyes, with a translucent aqua lens and white glint,
      // plus a chunky curved orange-coral snorkel rising up her right side with a yellow tip.
      const my = 0.445, mz = 0.325;
      // Outer mask frame: top bar, bottom bar, left/right sides, and nose bridge.
      const frameParts: BufferGeometry[] = [
        rbox(0.42, 0.042, 0.075, [0, my + 0.092, mz], o.maskRim, 0.018),
        rbox(0.42, 0.042, 0.075, [0, my - 0.092, mz], o.maskRim, 0.018),
        rbox(0.045, 0.21, 0.075, [-0.195, my, mz - 0.012], o.maskRim, 0.018),
        rbox(0.045, 0.21, 0.075, [0.195, my, mz - 0.012], o.maskRim, 0.018),
        rbox(0.036, 0.18, 0.068, [0, my, mz + 0.008], o.maskRim, 0.014),
        // Teal head strap hugging cleanly around Mina's shell behind the mask.
        ...stroke3D([
          [-0.2, my, mz - 0.02],
          [-0.35, my + 0.01, 0.12],
          [-0.36, my + 0.01, -0.14],
          [0, my + 0.01, -0.33],
          [0.36, my + 0.01, -0.14],
          [0.35, my + 0.01, 0.12],
          [0.2, my, mz - 0.02],
        ], 0.024, o.maskRim, 6),
      ];
      // Snorkel tube: curves from mask's viewer-left side (-x, opposite the spiral apex so both read cleanly!)
      // outward and straight up past her crown, with a bright yellow mouthpiece/top tip!
      const snorkelParts: BufferGeometry[] = [
        ...stroke3D([
          [-0.22, my - 0.04, mz - 0.04],
          [-0.36, my - 0.02, 0.18],
          [-0.4, my + 0.14, 0.12],
          [-0.4, my + 0.36, 0.06],
          [-0.36, my + 0.44, 0.05],
        ], 0.046, o.snorkel, 8),
        ball(0.056, [-0.35, my + 0.45, 0.05], o.snorkelTip, 8),
      ];
      // Specular glint bar on the glass lens (opaque white strip in detail).
      const glint = [
        rbox(0.058, 0.018, 0.012, [-0.12, my + 0.048, mz + 0.036], o.maskGlint, 0.006, [0, 0, 0.42]),
        rbox(0.052, 0.016, 0.012, [0.095, my + 0.048, mz + 0.036], o.maskGlint, 0.006, [0, 0, 0.42]),
      ];
      // Translucent aqua lens sitting inside the mask frame so Mina's eyes shine right through it.
      const lensGeo = rbox(0.36, 0.155, 0.022, [0, my, mz + 0.022], o.maskLens, 0.01);
      const lensMat = new MeshBasicMaterial({ color: o.maskLens, transparent: true, opacity: 0.38, depthWrite: false });
      return { shape: [...frameParts, ...snorkelParts], detail: glint, lens: { geometry: lensGeo, material: lensMat } };
    }
    case 'starlight': {
      // Royal twilight-purple smooth base band + gleaming golden circlet + three plump 3D golden stars!
      const tilt = -0.2, cy = 0.72, cz = -0.01;
      const band = smoothDisc(0.3, 0.082, o.crownBand, 22);
      const circlet = smoothDisc(0.292, 0.072, o.crownGold, 22).translate(0, 0.056, 0);
      const big = star3D(0.16, 0.076, 0.048, o.star, o.starEdge).rotateX(-0.22).translate(0, 0.2, 0.06);
      const left = star3D(0.105, 0.05, 0.038, o.star, o.starEdge).rotateX(-0.2).rotateZ(0.24).translate(-0.22, 0.14, 0.04);
      const right = star3D(0.105, 0.05, 0.038, o.star, o.starEdge).rotateX(-0.2).rotateZ(-0.24).translate(0.22, 0.14, 0.04);
      const parts = [band, circlet, big, left, right];
      for (const g of parts) { g.rotateX(tilt); g.translate(0, cy, cz); }
      return { shape: parts, detail: [] };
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

  const shell = shellBodyGeometry();
  const cushion = faceCushionGeometry();
  const wear = outfitParts(outfit);
  const hullParts = [shell, ...wear.shape];
  const litParts = [...hullParts.map(g => g.clone()), cushion, ...wear.detail];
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

  const faceGeo = faceBaseGeometry();
  const faceMesh = new Mesh(faceGeo, materials.lit);
  faceMesh.name = 'mina.face';
  body.add(faceMesh);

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
  const builtGeos: BufferGeometry[] = [litGeo, inkGeo, faceGeo, mouthGeos.idle, mouthGeos.sing, mouthGeos.slip, mouthGeos.cheer];

  if (wear.lens) {
    const lensMesh = new Mesh(wear.lens.geometry, wear.lens.material);
    lensMesh.name = 'mina.outfit.lens';
    lensMesh.renderOrder = 4;
    body.add(lensMesh);
    extraMaterials.push(wear.lens.material);
    builtGeos.push(wear.lens.geometry);
  }

  const shadowGeo = contactShadowDisc(0.42, 20);
  const shadow = contactShadow(shadowGeo, materials.shadow);
  shadow.name = 'mina.shadow';
  shadow.position.set(0.05, 0.002, 0.02);
  shadow.renderOrder = 1;
  root.add(shadow);
  builtGeos.push(shadowGeo);

  root.traverse(o => { if ((o as Mesh).isMesh) o.frustumCulled = false; });

  return {
    root, body, shadow, outfit, mouths, extraMaterials,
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
 * - `cheer`: joyful hop and wiggle at the end of a song or level; under Reduce Motion a still
 *   beaming celebratory pose (zero oscillation).
 */
export function poseMina(mina: MinaModel, input: MinaPoseInput): void {
  const { pose, reducedMotion } = input;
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
    // Clear sympathetic tilt to the side (visible without sound).
    mina.body.position.set(0, 0, 0);
    mina.body.rotation.set(0.04, -0.08, 0.28);
    mina.body.scale.set(1, 1, 1);
    return;
  }

  if (pose === 'cheer') {
    if (reducedMotion) {
      // Still celebratory pose under Reduce Motion.
      mina.body.position.set(0, 0.04, 0);
      mina.body.rotation.set(-0.12, 0, -0.1);
      mina.body.scale.set(1.03, 1.05, 1.03);
      return;
    }
    const t = Math.max(0, input.cheerTime);
    const hop = Math.abs(Math.sin(t * Math.PI * 2.2)) * MINA_CHEER_HOP;
    const wiggle = Math.sin(t * Math.PI * 4.4) * 0.14;
    const stretch = 1 + (hop / MINA_CHEER_HOP) * 0.05;
    mina.body.position.set(0, hop, 0);
    mina.body.rotation.set(-0.1, 0, wiggle);
    mina.body.scale.set(1 / Math.sqrt(stretch), stretch, 1 / Math.sqrt(stretch));
    return;
  }

  // `idle`: calm seated listening pose on the child's turn.
  mina.body.position.set(0, 0, 0);
  mina.body.rotation.set(0, -0.06, 0);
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
 * Fitting Mina by this union guarantees she never touches the bar, shells, or Islander in any pose.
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
