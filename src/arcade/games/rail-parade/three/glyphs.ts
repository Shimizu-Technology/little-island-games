/**
 * Numbers and letters for Clever Chicks' tiles, drawn as bold rounded strokes lying on the tile:
 * expo-gl has no 2D canvas to paint text into a texture, so each label is built once as geometry
 * and kept for the round. Glyphs are drawn on a 2 × 4 grid, y up; up on a glyph is away from the
 * camera, so labels read upright from the child's view.
 */
import type { BufferGeometry } from 'three';
import { box, cyl, merge } from '../../../kit3d/paint';

type Stroke = readonly (readonly [number, number])[];
const OVAL: Stroke = [[0.5, 0], [1.5, 0], [2, 0.7], [2, 3.3], [1.5, 4], [0.5, 4], [0, 3.3], [0, 0.7], [0.5, 0]];
const P_BOWL: Stroke = [[0, 0], [0, 4], [1.4, 4], [2, 3.4], [2, 2.5], [1.4, 1.9], [0, 1.9]];

export const GLYPHS: Readonly<Record<string, readonly Stroke[]>> = {
  '0': [OVAL],
  '1': [[[0.4, 3.2], [1.1, 4], [1.1, 0]], [[0.3, 0], [1.9, 0]]],
  '2': [[[0, 3.3], [0.5, 4], [1.5, 4], [2, 3.3], [2, 2.6], [0, 0], [2, 0]]],
  '3': [[[0, 3.6], [0.4, 4], [1.6, 4], [2, 3.5], [2, 2.6], [1.5, 2.1], [0.7, 2.1]], [[1.5, 2.1], [2, 1.6], [2, 0.5], [1.6, 0], [0.4, 0], [0, 0.4]]],
  '4': [[[1.5, 0], [1.5, 4], [0, 1.3], [2, 1.3]]],
  '5': [[[2, 4], [0.1, 4], [0, 2.2], [1.4, 2.4], [2, 1.8], [2, 0.6], [1.5, 0], [0.4, 0], [0, 0.4]]],
  '6': [[[1.8, 4], [0.8, 4], [0, 3], [0, 0.6], [0.5, 0], [1.5, 0], [2, 0.6], [2, 1.6], [1.5, 2.2], [0.5, 2.2], [0, 1.6]]],
  '7': [[[0, 4], [2, 4], [0.7, 0]]],
  '8': [[[1, 2.2], [0.3, 2.7], [0.3, 3.5], [0.8, 4], [1.2, 4], [1.7, 3.5], [1.7, 2.7], [1, 2.2], [0.1, 1.6], [0.1, 0.5], [0.6, 0], [1.4, 0], [1.9, 0.5], [1.9, 1.6], [1, 2.2]]],
  '9': [[[0.2, 0], [1.2, 0], [2, 1], [2, 3.4], [1.5, 4], [0.5, 4], [0, 3.4], [0, 2.4], [0.5, 1.8], [1.5, 1.8], [2, 2.4]]],
  A: [[[0, 0], [1, 4], [2, 0]], [[0.45, 1.5], [1.55, 1.5]]],
  B: [[[0, 0], [0, 4], [1.4, 4], [1.9, 3.5], [1.9, 2.6], [1.4, 2.1], [0, 2.1]], [[1.4, 2.1], [2, 1.6], [2, 0.5], [1.5, 0], [0, 0]]],
  C: [[[2, 3.4], [1.5, 4], [0.5, 4], [0, 3.3], [0, 0.7], [0.5, 0], [1.5, 0], [2, 0.6]]],
  D: [[[0, 0], [0, 4], [1.2, 4], [2, 3.1], [2, 0.9], [1.2, 0], [0, 0]]],
  E: [[[2, 4], [0, 4], [0, 0], [2, 0]], [[0, 2.1], [1.5, 2.1]]],
  F: [[[2, 4], [0, 4], [0, 0]], [[0, 2.1], [1.5, 2.1]]],
  G: [[[2, 3.4], [1.5, 4], [0.5, 4], [0, 3.3], [0, 0.7], [0.5, 0], [1.5, 0], [2, 0.6], [2, 1.8], [1.1, 1.8]]],
  H: [[[0, 0], [0, 4]], [[2, 0], [2, 4]], [[0, 2.1], [2, 2.1]]],
  I: [[[1, 0], [1, 4]], [[0.4, 4], [1.6, 4]], [[0.4, 0], [1.6, 0]]],
  J: [[[0.6, 4], [2, 4]], [[1.6, 4], [1.6, 0.6], [1.1, 0], [0.5, 0], [0, 0.6]]],
  K: [[[0, 0], [0, 4]], [[2, 4], [0, 1.6]], [[0.7, 2.3], [2, 0]]],
  L: [[[0, 4], [0, 0], [2, 0]]],
  M: [[[0, 0], [0, 4], [1, 1.8], [2, 4], [2, 0]]],
  N: [[[0, 0], [0, 4], [2, 0], [2, 4]]],
  O: [OVAL],
  P: [P_BOWL],
  Q: [OVAL, [[1.2, 0.8], [2.1, -0.2]]],
  R: [P_BOWL, [[0.9, 1.9], [2, 0]]],
  S: [[[2, 3.4], [1.5, 4], [0.5, 4], [0, 3.4], [0, 2.7], [0.5, 2.2], [1.5, 1.9], [2, 1.3], [2, 0.6], [1.5, 0], [0.5, 0], [0, 0.6]]],
  T: [[[0, 4], [2, 4]], [[1, 4], [1, 0]]],
  U: [[[0, 4], [0, 0.7], [0.5, 0], [1.5, 0], [2, 0.7], [2, 4]]],
  V: [[[0, 4], [1, 0], [2, 4]]],
  W: [[[0, 4], [0.5, 0], [1, 2.6], [1.5, 0], [2, 4]]],
  X: [[[0, 4], [2, 0]], [[0, 0], [2, 4]]],
  Y: [[[0, 4], [1, 2], [2, 4]], [[1, 2], [1, 0]]],
  Z: [[[0, 4], [2, 4], [0, 0], [2, 0]]],
};

const GLYPH_W = 2, GLYPH_H = 4, GAP = 0.8, STROKE = 0.62;
/** The widest a label may be on its tile, and the tallest a single glyph stands, in squares. */
export const LABEL_MAX_WIDTH = 0.64;
export const LABEL_HEIGHT = 0.46;

/** Characters a label can draw: digits and letters (any case). */
export const drawable = (label: string) => [...label.toUpperCase()].every(ch => ch in GLYPHS);

/**
 * One label as a single merged geometry centred on the origin, lying flat at height `y`, in the
 * tile ink colour. Unknown characters are left out.
 */
export function labelGeometry(label: string, color: string, y: number): BufferGeometry {
  const chars = [...label.toUpperCase()].filter(ch => ch in GLYPHS);
  const n = Math.max(1, chars.length);
  const span = n * GLYPH_W + (n - 1) * GAP;
  const s = Math.min(LABEL_HEIGHT / GLYPH_H, LABEL_MAX_WIDTH / (span + STROKE));
  const t = STROKE * s, h = 0.018;
  const parts: BufferGeometry[] = [];
  const at = (ci: number, gx: number, gy: number): [number, number] =>
    [(ci * (GLYPH_W + GAP) + gx - span / 2) * s, -(gy - GLYPH_H / 2) * s];
  chars.forEach((ch, ci) => {
    for (const stroke of GLYPHS[ch]) {
      for (let i = 0; i < stroke.length; i++) {
        const [x, z] = at(ci, stroke[i][0], stroke[i][1]);
        parts.push(cyl(t / 2, t / 2, h, [x, y, z], color, 10));
        if (i === 0) continue;
        const [px, pz] = at(ci, stroke[i - 1][0], stroke[i - 1][1]);
        const dx = x - px, dz = z - pz, len = Math.hypot(dx, dz);
        if (len < 1e-6) continue;
        parts.push(box(len, h, t, [(x + px) / 2, y, (z + pz) / 2], color, [0, Math.atan2(-dz, dx), 0]));
      }
    }
  });
  if (parts.length === 0) parts.push(cyl(t / 2, t / 2, h, [0, y, 0], color, 10));
  return merge(parts);
}
