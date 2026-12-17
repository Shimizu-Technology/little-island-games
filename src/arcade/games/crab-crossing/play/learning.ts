/**
 * Learning rows: Number Lagoon's walkways and numbered stepping stones (spec: Number Lagoon).
 *
 * Pure Three.js geometry (no HTML canvas dependency, so native expo-gl and WebGL draw the exact
 * same crisp vector numerals up to three digits). All meshes are lazily allocated on counting
 * levels only (0 draw calls on crossing/Endless) and fully disposed in `dispose()`.
 *
 * Visual distinctions never depend on colour alone:
 * - Active stone: warm ivory top, dark slate numerals, crisp ink outline.
 * - Solved stone: settled slightly lower with a carved perimeter frame and raised checkmark badge;
 *   the two unchosen stones on that row settle lower and smaller.
 * - Helper stone: raised double-border gold frame + floating downward chevron beacon above its
 *   far edge (never covering the digits) + water halo ring.
 * - Wrong stone bounce: gentle vertical dip + water ripple ring while the Islander bounces back.
 */
import {
  BackSide,
  BoxGeometry,
  Color,
  Euler,
  Group,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type Material,
  type Scene,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { box, cone, inflate, merge, paint } from '../../../kit3d/paint';
import type { CrossingView, StonePosition } from '../crossing/engine';
import type { CrabCue } from '../presentation';
import { gridToWorld, type VisibleRowBounds } from '../three/camera';
import type { CrossingSound } from './controller';

/** True on a counting level: no drift, no idle cue, no traffic. */
export const countingLevel = (view: Pick<CrossingView, 'counting'>) => view.counting;

/** Map Number Lagoon engine cues to the existing sound bank without touching play/sounds.ts. */
export function learningCues({ cue, streak }: CrossingSound): CrabCue[] | null {
  if (cue === 'correct') return [{ key: 'shell', combo: Math.min(7, streak) }];
  if (cue === 'wrong') return [{ key: 'shell-0' }];
  return null;
}

/**
 * Pure VoiceOver description of the current Number Lagoon step (spec: Controls and access; p1.11).
 * Exposes the pattern so far, the three stone numbers with their positions, and the number straight ahead.
 */
export function describeCountingStep(lagoon: {
  readonly numbers: readonly number[];
  readonly patternSoFar: readonly number[];
  readonly nextStones: readonly { readonly value: number; readonly position: StonePosition }[];
  readonly ahead: number | null;
  readonly solved: number;
  readonly total: number;
}): string {
  const parts: string[] = [];
  if (lagoon.solved >= lagoon.total) {
    parts.push(`Pattern complete: ${lagoon.patternSoFar.join(', ')}.`);
    return parts.join(' ');
  }
  if (lagoon.patternSoFar.length > 0) {
    parts.push(`Pattern so far: ${lagoon.patternSoFar.join(', ')}.`);
  } else if (lagoon.numbers.length > 0) {
    parts.push(`Start at ${lagoon.numbers[0]}.`);
  }
  if (lagoon.nextStones.length > 0) {
    const listed = lagoon.nextStones.map((s) => `${s.position} ${s.value}`).join(', ');
    parts.push(`Next stones: ${listed}.`);
  }
  if (lagoon.ahead !== null) {
    parts.push(`Straight ahead: ${lagoon.ahead}.`);
  }
  return parts.join(' ');
}

/** Top deck elevation matching CrossingWorld's lagoon support height (0.04) so Islander feet plant cleanly. */
export const STONE_TOP_Y = 0.04;
const STONE_WIDTH = 0.96;
const STONE_DEPTH = 0.8;
const STONE_HEIGHT = 0.24;
const INK_THICKNESS = 0.014;
/** Maximum stone rows in a counting level (9 in standard levels, headroom up to 24). */
const MAX_STONES = 72;
const MAX_DIGITS_PER_GLYPH = 96;

const _pos = new Vector3();
const _quat = new Quaternion();
const _euler = new Euler();
const _scale = new Vector3(1, 1, 1);
const _mat = new Matrix4();
const _pt: [number, number, number] = [0, 0, 0];

const COLOR_DIGIT_ACTIVE = new Color('#152D38');
const COLOR_DIGIT_SOLVED = new Color('#144A3D');
const COLOR_DIGIT_MUTED = new Color('#5A706E');

/**
 * Normalized stroke definitions for digits 0–9 in [-0.5, +0.5] × [-0.5, +0.5]
 * where u runs left-to-right (+x) and v runs top-to-bottom (+z, with -0.5 toward higher rows).
 */
type Stroke = readonly [number, number, number, number];
const DIGIT_STROKES: Record<string, readonly Stroke[]> = {
  '0': [
    [-0.42, -0.45, 0.42, -0.45],
    [0.42, -0.45, 0.42, 0.45],
    [0.42, 0.45, -0.42, 0.45],
    [-0.42, 0.45, -0.42, -0.45],
  ],
  '1': [
    [0.08, -0.45, 0.08, 0.45],
    [-0.3, -0.2, 0.08, -0.45],
    [-0.34, 0.45, 0.44, 0.45],
  ],
  '2': [
    [-0.42, -0.45, 0.42, -0.45],
    [0.42, -0.45, 0.42, 0.0],
    [0.42, 0.0, -0.42, 0.0],
    [-0.42, 0.0, -0.42, 0.45],
    [-0.42, 0.45, 0.44, 0.45],
  ],
  '3': [
    [-0.42, -0.45, 0.42, -0.45],
    [0.42, -0.45, 0.42, 0.45],
    [-0.24, 0.0, 0.42, 0.0],
    [-0.42, 0.45, 0.42, 0.45],
  ],
  '4': [
    [-0.42, -0.45, -0.42, 0.06],
    [-0.42, 0.06, 0.46, 0.06],
    [0.2, -0.45, 0.2, 0.45],
  ],
  '5': [
    [0.42, -0.45, -0.42, -0.45],
    [-0.42, -0.45, -0.42, -0.02],
    [-0.42, -0.02, 0.42, -0.02],
    [0.42, -0.02, 0.42, 0.45],
    [0.42, 0.45, -0.42, 0.45],
  ],
  '6': [
    [0.42, -0.45, -0.42, -0.45],
    [-0.42, -0.45, -0.42, 0.45],
    [-0.42, 0.45, 0.42, 0.45],
    [0.42, 0.45, 0.42, 0.0],
    [0.42, 0.0, -0.42, 0.0],
  ],
  '7': [
    [-0.44, -0.45, 0.44, -0.45],
    [0.44, -0.45, -0.08, 0.45],
  ],
  '8': [
    [-0.42, -0.45, 0.42, -0.45],
    [0.42, -0.45, 0.42, 0.45],
    [0.42, 0.45, -0.42, 0.45],
    [-0.42, 0.45, -0.42, -0.45],
    [-0.42, 0.0, 0.42, 0.0],
  ],
  '9': [
    [0.42, 0.45, 0.42, -0.45],
    [0.42, -0.45, -0.42, -0.45],
    [-0.42, -0.45, -0.42, 0.0],
    [-0.42, 0.0, 0.42, 0.0],
    [-0.42, 0.45, 0.42, 0.45],
  ],
};

/** Unit-sized crisp flat-bevel glyph lying on the XZ plane (height = 0.022), scaled per digit count at draw time. */
function digitGlyph(ch: string): BufferGeometry {
  const strokes = DIGIT_STROKES[ch] ?? DIGIT_STROKES['0'],
    thick = 0.22,
    parts: BufferGeometry[] = [];
  for (const [u1, v1, u2, v2] of strokes) {
    const du = u2 - u1,
      dv = v2 - v1,
      len = Math.hypot(du, dv) + thick * 0.92,
      cx = (u1 + u2) / 2,
      cz = (v1 + v2) / 2,
      angle = Math.atan2(du, dv);
    const seg = new BoxGeometry(thick, 0.022, len);
    seg.rotateY(angle);
    seg.translate(cx, 0.011, cz);
    const nonIdx = seg.index ? seg.toNonIndexed() : seg;
    if (nonIdx.getAttribute('uv')) nonIdx.deleteAttribute('uv');
    parts.push(nonIdx);
  }
  return merge(parts);
}

/** Soft-edged island stepping stone rising out of the lagoon water. */
function stoneGeometry(baseColor: string, topColor: string, rimColor?: string, doubleRim = false): BufferGeometry {
  const cy = STONE_TOP_Y - STONE_HEIGHT / 2;
  const base = new RoundedBoxGeometry(STONE_WIDTH, STONE_HEIGHT, STONE_DEPTH, 1, 0.07);
  base.translate(0, cy, 0);
  const parts: BufferGeometry[] = [
    paint(base, baseColor),
    // Crisp top inlay deck where the number sits.
    box(STONE_WIDTH - 0.1, 0.022, STONE_DEPTH - 0.1, [0, STONE_TOP_Y - 0.008, 0], topColor),
    // Gentle seafoam water ring hugging the submerged edge of the stone.
    box(STONE_WIDTH + 0.09, 0.014, STONE_DEPTH + 0.09, [0, -0.132, 0], '#EAFBFF'),
  ];
  if (rimColor) {
    const ry = STONE_TOP_Y + 0.008;
    const w = STONE_WIDTH - 0.04,
      d = STONE_DEPTH - 0.04,
      t = doubleRim ? 0.06 : 0.042;
    parts.push(
      box(w, 0.022, t, [0, ry, -d / 2 + t / 2], rimColor),
      box(w, 0.022, t, [0, ry, d / 2 - t / 2], rimColor),
      box(t, 0.022, d, [-w / 2 + t / 2, ry, 0], rimColor),
      box(t, 0.022, d, [w / 2 - t / 2, ry, 0], rimColor),
    );
    if (doubleRim) {
      // Extra outer bright notch corners for Helper (non-colour shape cue).
      const corner = 0.14;
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          parts.push(box(corner, 0.032, corner, [sx * (w / 2 - corner / 2), ry + 0.008, sz * (d / 2 - corner / 2)], '#FFFDF4'));
        }
      }
    }
  }
  return merge(parts);
}

/** Raised checkmark medallion sitting on the back-right corner of solved stones (non-colour solved cue). */
function solvedBadgeGeometry(): BufferGeometry {
  const parts: BufferGeometry[] = [
    box(0.24, 0.036, 0.24, [0, 0.018, 0], '#1F8A65'),
    box(0.19, 0.04, 0.19, [0, 0.02, 0], '#FFFDF4'),
    // Crisp checkmark (✓): short down-right stroke to bottom vertex (+z), long up-right stroke to top-right (-z).
    box(0.042, 0.046, 0.082, [-0.036, 0.025, 0.022], '#146E4E', [0, 0.72, 0]),
    box(0.042, 0.046, 0.135, [0.024, 0.025, -0.004], '#146E4E', [0, -0.72, 0]),
  ];
  return merge(parts);
}

/** Floating downward chevron/arrow beacon above the Helper stone's far edge (non-colour Helper cue). */
function helperBeaconGeometry(): BufferGeometry {
  return merge([
    cone(0.2, 0.32, [0, 0.16, 0], '#F5A623', 4, [Math.PI, Math.PI / 4, 0]),
    box(0.14, 0.18, 0.14, [0, 0.38, 0], '#FFF4C7', [0, Math.PI / 4, 0]),
  ]);
}

/** Water-surface halo ring used for Helper highlight and gentle wrong-stone ripple (fits inside the 1-row water channel). */
function waterHaloGeometry(color: string): BufferGeometry {
  const w = STONE_WIDTH + 0.24,
    d = 0.94,
    t = 0.06;
  return merge([
    box(w, 0.016, t, [0, -0.125, -d / 2 + t / 2], color),
    box(w, 0.016, t, [0, -0.125, d / 2 - t / 2], color),
    box(t, 0.016, d, [-w / 2 + t / 2, -0.125, 0], color),
    box(t, 0.016, d, [w / 2 - t / 2, -0.125, 0], color),
  ]);
}

/** Digit sizing for 1-, 2-, and 3-digit numbers so every value up to 999 reads crisply on a phone. */
export function stoneDigitLayout(value: number): { readonly digits: string; readonly w: number; readonly h: number; readonly gap: number; readonly totalWidth: number } {
  const digits = String(Math.max(0, Math.min(999, Math.round(value))));
  const len = digits.length;
  const w = len === 1 ? 0.34 : len === 2 ? 0.27 : 0.205;
  const h = len === 1 ? 0.5 : len === 2 ? 0.46 : 0.4;
  const gap = len === 1 ? 0 : len === 2 ? 0.08 : 0.055;
  return { digits, w, h, gap, totalWidth: len * w + (len - 1) * gap };
}

type Batch = { readonly mesh: InstancedMesh; readonly capacity: number; count: number };
type Outlined = { readonly lit: Batch; readonly ink: Batch };

function pushMat(b: Batch, x: number, y: number, z: number, ry = 0, sx = 1, sy = 1, sz = 1): number {
  if (b.count >= b.capacity) return -1;
  const idx = b.count++;
  _pos.set(x, y, z);
  _euler.set(0, ry, 0);
  _quat.setFromEuler(_euler);
  _scale.set(sx, sy, sz);
  _mat.compose(_pos, _quat, _scale);
  b.mesh.setMatrixAt(idx, _mat);
  return idx;
}

function pushOut(b: Outlined, x: number, y: number, z: number, ry = 0, sx = 1, sy = 1, sz = 1) {
  pushMat(b.lit, x, y, z, ry, sx, sy, sz);
  pushMat(b.ink, x, y, z, ry, sx, sy, sz);
}

type StonePools = {
  readonly root: Group;
  readonly geometries: BufferGeometry[];
  readonly materials: Material[];
  readonly all: Batch[];
  readonly active: Outlined;
  readonly helper: Outlined;
  readonly solved: Outlined;
  readonly muted: Outlined;
  readonly badge: Batch;
  readonly beacon: Outlined;
  readonly helperHalo: Batch;
  readonly wrongHalo: Batch;
  readonly digits: readonly Batch[];
};

export class LearningRows {
  private pools: StonePools | null = null;
  constructor(protected readonly scene: Scene) {}

  private ensurePools(): StonePools {
    if (this.pools) return this.pools;
    const root = new Group();
    root.name = 'number-lagoon-stones';
    this.scene.add(root);
    const geometries: BufferGeometry[] = [];
    const lit = new MeshLambertMaterial({ vertexColors: true });
    const ink = new MeshBasicMaterial({ color: '#2E211B', side: BackSide });
    const digitMat = new MeshBasicMaterial({ color: '#FFFFFF' });
    const materials: Material[] = [lit, ink, digitMat];
    const all: Batch[] = [];

    const makeBatch = (geo: BufferGeometry, mat: Material, capacity: number, renderOrder = 0): Batch => {
      geometries.push(geo);
      const mesh = new InstancedMesh(geo, mat, capacity);
      mesh.count = 0;
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = renderOrder;
      root.add(mesh);
      const batch: Batch = { mesh, capacity, count: 0 };
      all.push(batch);
      return batch;
    };
    const makeOutlined = (geo: BufferGeometry, capacity: number): Outlined => {
      const inkGeo = inflate(geo, INK_THICKNESS);
      return { lit: makeBatch(geo, lit, capacity), ink: makeBatch(inkGeo, ink, capacity) };
    };

    const active = makeOutlined(stoneGeometry('#D8C7A4', '#FFF8E4'), MAX_STONES);
    const helper = makeOutlined(stoneGeometry('#E5A93A', '#FFF1B5', '#F09A1A', true), 4);
    const solved = makeOutlined(stoneGeometry('#9ECBB3', '#E3F8EC', '#2A8F6B', false), MAX_STONES);
    const muted = makeOutlined(stoneGeometry('#B2C4C1', '#DCE5E3'), MAX_STONES);
    const badge = makeBatch(solvedBadgeGeometry(), lit, MAX_STONES, 1);
    const beacon = makeOutlined(helperBeaconGeometry(), 2);
    const helperHalo = makeBatch(waterHaloGeometry('#FFD45A'), lit, 2);
    const wrongHalo = makeBatch(waterHaloGeometry('#FF856B'), lit, 2);
    const digits: Batch[] = [];
    for (let d = 0; d <= 9; d++) {
      const b = makeBatch(digitGlyph(String(d)), digitMat, MAX_DIGITS_PER_GLYPH, 2);
      // Pre-allocate instanceColor buffer once so setColorAt never reallocates per frame.
      b.mesh.setColorAt(0, COLOR_DIGIT_ACTIVE);
      digits.push(b);
    }

    this.pools = { root, geometries, materials, all, active, helper, solved, muted, badge, beacon, helperHalo, wrongHalo, digits };
    return this.pools;
  }

  /** One drawn frame: the view, the visible row bounds, the scene clock, and Reduce Motion. */
  update(view: CrossingView, rows: Readonly<VisibleRowBounds>, clock = 0, reduced = false): void {
    const lagoon = view.lagoon;
    if (!view.counting || !lagoon) {
      if (this.pools) this.hideAll(this.pools);
      return;
    }
    const p = this.ensurePools();
    for (let i = 0; i < p.all.length; i++) p.all[i].count = 0;

    const bounce = lagoon.bounceStone;
    const bounceDip = bounce && view.hop ? -0.055 * Math.sin(view.hop.progress * Math.PI) : 0;

    for (let rIdx = 0; rIdx < lagoon.stoneRows.length; rIdx++) {
      const sr = lagoon.stoneRows[rIdx];
      if (sr.row < rows.minRow - 1 || sr.row > rows.maxRow + 1) continue;
      for (let sIdx = 0; sIdx < sr.stones.length; sIdx++) {
        const st = sr.stones[sIdx];
        gridToWorld(sr.row, st.col, 0, _pt);
        const wx = _pt[0],
          wz = _pt[2];
        const isHelper = view.helper && sr.row === lagoon.nextRow && st.correct;
        const isBouncing = bounce !== null && bounce.row === sr.row && bounce.col === st.col;

        let yOff = isBouncing && !reduced ? bounceDip : 0;
        let stoneScale = 1;
        let digitColor = COLOR_DIGIT_ACTIVE;

        if (st.solved && st.correct) {
          yOff = -0.015;
          digitColor = COLOR_DIGIT_SOLVED;
          pushOut(p.solved, wx, yOff, wz);
          pushMat(p.badge, wx + 0.33, STONE_TOP_Y + yOff + 0.004, wz - 0.25);
        } else if (st.solved) {
          yOff = -0.065;
          stoneScale = 0.86;
          digitColor = COLOR_DIGIT_MUTED;
          pushOut(p.muted, wx, yOff, wz, 0, stoneScale, 1, stoneScale);
        } else if (isHelper) {
          const pulse = reduced ? 0 : Math.sin(clock * 4.2) * 0.018;
          pushOut(p.helper, wx, yOff + pulse, wz);
          pushMat(p.helperHalo, wx, 0, wz, 0, 1 + (reduced ? 0 : Math.sin(clock * 4.2) * 0.04), 1, 1 + (reduced ? 0 : Math.sin(clock * 4.2) * 0.04));
          const bob = reduced ? 0 : Math.sin(clock * 5.0) * 0.07;
          // Hover beacon above the far edge of the stone so it never obscures the numerals.
          pushOut(p.beacon, wx, STONE_TOP_Y + 0.34 + bob, wz - 0.38);
          yOff += pulse;
        } else {
          pushOut(p.active, wx, yOff, wz);
        }

        if (isBouncing) {
          const rippleScale = reduced ? 1.04 : 1 + (view.hop ? view.hop.progress * 0.14 : 0.05);
          pushMat(p.wrongHalo, wx, 0, wz, 0, rippleScale, 1, rippleScale);
        }

        // Lay out crisp vector digits on top of the stone face.
        const layout = stoneDigitLayout(st.value);
        const digitY = STONE_TOP_Y + yOff + 0.004;
        const leftStart = wx - (layout.totalWidth * stoneScale) / 2 + (layout.w * stoneScale) / 2;
        for (let k = 0; k < layout.digits.length; k++) {
          const code = layout.digits.charCodeAt(k) - 48;
          if (code < 0 || code > 9) continue;
          const batch = p.digits[code];
          const dx = leftStart + k * (layout.w + layout.gap) * stoneScale;
          const idx = pushMat(batch, dx, digitY, wz, 0, layout.w * stoneScale, 1, layout.h * stoneScale);
          if (idx >= 0) batch.mesh.setColorAt(idx, digitColor);
        }
      }
    }

    for (let i = 0; i < p.all.length; i++) {
      const b = p.all[i];
      b.mesh.count = b.count;
      b.mesh.visible = b.count > 0;
      b.mesh.boundingSphere = null;
      b.mesh.boundingBox = null;
      if (b.count > 0) {
        b.mesh.instanceMatrix.needsUpdate = true;
        if (b.mesh.instanceColor) b.mesh.instanceColor.needsUpdate = true;
      }
    }
  }

  private hideAll(p: StonePools) {
    for (let i = 0; i < p.all.length; i++) {
      p.all[i].count = 0;
      p.all[i].mesh.count = 0;
      p.all[i].mesh.visible = false;
    }
  }

  dispose(): void {
    const p = this.pools;
    if (!p) return;
    p.root.removeFromParent();
    for (let i = 0; i < p.geometries.length; i++) p.geometries[i].dispose();
    for (let i = 0; i < p.materials.length; i++) p.materials[i].dispose();
    this.pools = null;
  }
}
