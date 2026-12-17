/**
 * Learning rows: Number Lagoon's walkways and numbered stepping stones (spec: Number Lagoon).
 *
 * Pure Three.js geometry (no HTML canvas dependency, so native expo-gl and WebGL draw the exact
 * same crisp vector numerals up to three digits). All meshes are lazily allocated on counting
 * levels only (0 draw calls on crossing/Endless) and fully disposed in `dispose()`.
 *
 * Visual distinctions never depend on colour alone:
 * - Row to answer: each number stands on a sign at its stone's back edge, above the Islander's head
 *   and square to the camera. Sign, post and the stone's rim share one edge colour.
 * - Rows ahead: plain blank stones, with no rim and no sign.
 * - Solved stone: settled slightly lower with a carved perimeter frame and raised checkmark badge;
 *   the two unchosen stones on that row settle lower and smaller. Only the last one answered keeps
 *   its number.
 * - Helper stone: a thicker double frame on the sign and the stone alike + a bold arrow hanging
 *   over the sign (never covering the digits) + water halo ring.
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
import { CAMERA_ELEVATION_DEG, CAMERA_YAW_DEG, gridToWorld, type VisibleRowBounds } from '../three/camera';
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

/** A bold arrow drawn flat like a sign, its point near the origin: it hangs over Helper's sign and points down at it (non-colour Helper cue). */
function helperArrowGeometry(): BufferGeometry {
  return merge([
    cone(0.36, 0.03, [0, 0, -0.27], HELPER_LINE, 3),
    box(0.26, 0.03, 0.28, [0, 0, -0.5], HELPER_LINE),
    cone(0.24, 0.05, [0, 0.04, -0.27], EDGE_HELPER, 3),
    box(0.16, 0.04, 0.2, [0, 0.03, -0.49], EDGE_HELPER),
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

/** One edge colour for the row to answer: a stone's rim, its post and its sign read as one thing. */
const EDGE_ANSWER = '#A5652B';
const EDGE_HELPER = '#F09A1A';
/** A dark line round Helper's sign and arrow, so they stand out from the sand without colour. */
const HELPER_LINE = '#3A2012';
const SIGN_WIDTH = 1.04;
const SIGN_HEIGHT = 0.76;
/** Just long enough that the tallest hat on the square in front stays under the board. */
const SIGN_POST = 0.2;
const SIGN_POST_WIDTH = 0.5;
/** How far the post runs on down into the stone, so no gap shows between them. */
const SIGN_ROOT = 0.1;
/** From the middle of a stone to the foot of its sign, at the back edge. */
const SIGN_BACK = STONE_DEPTH / 2 - 0.04;
/** The middle of a board, measured up the sign from its foot. */
const SIGN_MIDDLE = SIGN_POST + SIGN_HEIGHT / 2;
/** Turns a board drawn flat (like a stone's top) to face the camera squarely, so its number is never slanted. */
const SIGN_QUAT = new Quaternion().setFromEuler(new Euler(((90 - CAMERA_ELEVATION_DEG) * Math.PI) / 180, (CAMERA_YAW_DEG * Math.PI) / 180, 0, 'YXZ'));
const SIGN_UP = new Vector3(0, 0, -1).applyQuaternion(SIGN_QUAT);
const SIGN_RIGHT = new Vector3(1, 0, 0).applyQuaternion(SIGN_QUAT);
const SIGN_OUT = new Vector3(0, 1, 0).applyQuaternion(SIGN_QUAT);
/** How far a sign's digits stand off the middle of its board. */
const SIGN_FACE = 0.045;
const SIGN_DIGIT = 1.02;
/** Extra space between the digits on a sign, so 298 never runs together. */
const SIGN_DIGIT_GAP = 0.03;
/** The size of the answered stone's number, against a full-size one. */
const SOLVED_DIGIT = 0.82;

/** A sign drawn flat, its middle at the origin and its foot toward +z. Helper's has a thicker frame with a dark line round it. */
function signGeometry(face: string, edge: string, helper = false): BufferGeometry {
  const w = SIGN_WIDTH,
    h = SIGN_HEIGHT,
    t = helper ? 0.08 : 0.05,
    post = SIGN_POST + SIGN_ROOT;
  const parts: BufferGeometry[] = [
    box(SIGN_POST_WIDTH, 0.06, post, [0, -0.005, h / 2 + post / 2], edge),
    box(w, 0.06, h, [0, 0, 0], edge),
    box(w - t * 2, 0.03, h - t * 2, [0, 0.025, 0], face),
  ];
  if (helper) parts.push(box(w + 0.08, 0.05, h + 0.08, [0, -0.01, 0], HELPER_LINE));
  return merge(parts);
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

function pushMat(b: Batch, x: number, y: number, z: number, ry = 0, sx = 1, sy = 1, sz = 1, facing?: Quaternion): number {
  if (b.count >= b.capacity) return -1;
  const idx = b.count++;
  _pos.set(x, y, z);
  if (facing) _quat.copy(facing);
  else _quat.setFromEuler(_euler.set(0, ry, 0));
  _scale.set(sx, sy, sz);
  _mat.compose(_pos, _quat, _scale);
  b.mesh.setMatrixAt(idx, _mat);
  return idx;
}

function pushOut(b: Outlined, x: number, y: number, z: number, ry = 0, sx = 1, sy = 1, sz = 1, facing?: Quaternion) {
  pushMat(b.lit, x, y, z, ry, sx, sy, sz, facing);
  pushMat(b.ink, x, y, z, ry, sx, sy, sz, facing);
}

type StonePools = {
  readonly root: Group;
  readonly geometries: BufferGeometry[];
  readonly materials: Material[];
  readonly all: Batch[];
  readonly ahead: Outlined;
  readonly active: Outlined;
  readonly helper: Outlined;
  readonly solved: Outlined;
  readonly muted: Outlined;
  readonly badge: Batch;
  readonly beacon: Outlined;
  readonly sign: Outlined;
  readonly helperSign: Outlined;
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

    const makeBatch = (name: string, geo: BufferGeometry, mat: Material, capacity: number, renderOrder = 0): Batch => {
      geometries.push(geo);
      const mesh = new InstancedMesh(geo, mat, capacity);
      mesh.name = name;
      mesh.count = 0;
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = renderOrder;
      root.add(mesh);
      const batch: Batch = { mesh, capacity, count: 0 };
      all.push(batch);
      return batch;
    };
    const makeOutlined = (name: string, geo: BufferGeometry, capacity: number): Outlined => {
      const inkGeo = inflate(geo, INK_THICKNESS);
      return { lit: makeBatch(name, geo, lit, capacity), ink: makeBatch(`${name}-ink`, inkGeo, ink, capacity) };
    };

    const ahead = makeOutlined('ahead', stoneGeometry('#CDBE9F', '#EFE6CD'), MAX_STONES);
    const active = makeOutlined('active', stoneGeometry('#D8C7A4', '#FFF8E4', EDGE_ANSWER), 3);
    const helper = makeOutlined('helper', stoneGeometry('#E5A93A', '#FFF1B5', EDGE_HELPER, true), 4);
    const solved = makeOutlined('solved', stoneGeometry('#9ECBB3', '#E3F8EC', '#2A8F6B', false), MAX_STONES);
    const muted = makeOutlined('muted', stoneGeometry('#B2C4C1', '#DCE5E3'), MAX_STONES);
    const badge = makeBatch('badge', solvedBadgeGeometry(), lit, MAX_STONES, 1);
    const beacon = makeOutlined('beacon', helperArrowGeometry(), 2);
    const sign = makeOutlined('sign', signGeometry('#FFFDF4', EDGE_ANSWER), 3);
    const helperSign = makeOutlined('helperSign', signGeometry('#FFF6CF', EDGE_HELPER, true), 1);
    const helperHalo = makeBatch('helperHalo', waterHaloGeometry('#FFD45A'), lit, 2);
    const wrongHalo = makeBatch('wrongHalo', waterHaloGeometry('#FF856B'), lit, 2);
    const digits: Batch[] = [];
    for (let d = 0; d <= 9; d++) {
      const b = makeBatch(`digit-${d}`, digitGlyph(String(d)), digitMat, MAX_DIGITS_PER_GLYPH, 2);
      // Pre-allocate instanceColor buffer once so setColorAt never reallocates per frame.
      b.mesh.setColorAt(0, COLOR_DIGIT_ACTIVE);
      digits.push(b);
    }

    this.pools = { root, geometries, materials, all, ahead, active, helper, solved, muted, badge, beacon, sign, helperSign, helperHalo, wrongHalo, digits };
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

    const answeredRow = (lagoon.nextRow ?? lagoon.total * 2 + 1) - 2;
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

        if (st.solved && st.correct) {
          yOff = -0.015;
          pushOut(p.solved, wx, yOff, wz);
          pushMat(p.badge, wx + 0.33, STONE_TOP_Y + yOff + 0.004, wz - 0.25);
        } else if (st.solved) {
          yOff = -0.065;
          pushOut(p.muted, wx, yOff, wz, 0, 0.86, 1, 0.86);
        } else if (isHelper) {
          const pulse = reduced ? 0 : Math.sin(clock * 4.2) * 0.018;
          pushOut(p.helper, wx, yOff + pulse, wz);
          pushMat(p.helperHalo, wx, 0, wz, 0, 1 + (reduced ? 0 : Math.sin(clock * 4.2) * 0.04), 1, 1 + (reduced ? 0 : Math.sin(clock * 4.2) * 0.04));
          const bob = reduced ? 0 : Math.sin(clock * 5.0) * 0.07;
          // Over the sign's top edge, pointing down at it, never over the number.
          const up = SIGN_POST + SIGN_HEIGHT + 0.16 + bob;
          // From the stone just answered the next row is too far up: the arrow waits for the sand before it.
          if (view.row + 1 === sr.row) pushOut(p.beacon, wx + SIGN_UP.x * up, STONE_TOP_Y + SIGN_UP.y * up, wz - SIGN_BACK + SIGN_UP.z * up, 0, 1, 1, 1, SIGN_QUAT);
          yOff += pulse;
        } else {
          pushOut(sr.row === lagoon.nextRow ? p.active : p.ahead, wx, yOff, wz);
        }

        if (isBouncing) {
          const rippleScale = reduced ? 1.04 : 1 + (view.hop ? view.hop.progress * 0.14 : 0.05);
          pushMat(p.wrongHalo, wx, 0, wz, 0, rippleScale, 1, rippleScale);
        }

        if (sr.row === lagoon.nextRow) this.drawSign(p, st.value, isHelper, wx, STONE_TOP_Y + yOff, wz - SIGN_BACK);
        // The stone just answered keeps its number. Any other could be cut by the screen's edge or a
        // button and read as a different number; the pattern strip holds them all.
        else if (st.correct && sr.row === answeredRow) this.drawSolvedNumber(p, st.value, wx, STONE_TOP_Y + yOff + 0.004, wz);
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

  /** A number on its sign: the foot at (x, y, z) on the stone's back edge, the board above the Islander's head. */
  private drawSign(p: StonePools, value: number, helper: boolean, x: number, y: number, z: number) {
    const sx = x + SIGN_UP.x * SIGN_MIDDLE,
      sy = y + SIGN_UP.y * SIGN_MIDDLE,
      sz = z + SIGN_UP.z * SIGN_MIDDLE;
    pushOut(helper ? p.helperSign : p.sign, sx, sy, sz, 0, 1, 1, 1, SIGN_QUAT);
    const { digits, w, h, gap } = stoneDigitLayout(value),
      pitch = (w + gap + SIGN_DIGIT_GAP) * SIGN_DIGIT;
    for (let k = 0; k < digits.length; k++) {
      const u = (k - (digits.length - 1) / 2) * pitch;
      this.drawDigit(p, digits.charCodeAt(k) - 48, COLOR_DIGIT_ACTIVE,
        sx + SIGN_RIGHT.x * u + SIGN_OUT.x * SIGN_FACE, sy + SIGN_RIGHT.y * u + SIGN_OUT.y * SIGN_FACE, sz + SIGN_RIGHT.z * u + SIGN_OUT.z * SIGN_FACE,
        w * SIGN_DIGIT, h * SIGN_DIGIT, SIGN_QUAT);
    }
  }

  /** The answered stone's number, a little smaller and toward the front left, so the tick never covers a digit. */
  private drawSolvedNumber(p: StonePools, value: number, x: number, y: number, z: number) {
    const { digits, w, h, gap } = stoneDigitLayout(value);
    for (let k = 0; k < digits.length; k++) {
      const u = (k - (digits.length - 1) / 2) * (w + gap) * SOLVED_DIGIT;
      this.drawDigit(p, digits.charCodeAt(k) - 48, COLOR_DIGIT_SOLVED, x - 0.08 + u, y, z + 0.07, w * SOLVED_DIGIT, h * SOLVED_DIGIT);
    }
  }

  private drawDigit(p: StonePools, digit: number, color: Color, x: number, y: number, z: number, w: number, h: number, facing?: Quaternion) {
    const batch = p.digits[digit],
      idx = pushMat(batch, x, y, z, 0, w, 1, h, facing);
    if (idx >= 0) batch.mesh.setColorAt(idx, color);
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
    for (let i = 0; i < p.all.length; i++) p.all[i].mesh.dispose();
    for (let i = 0; i < p.geometries.length; i++) p.geometries[i].dispose();
    for (let i = 0; i < p.materials.length; i++) p.materials[i].dispose();
    this.pools = null;
  }
}
