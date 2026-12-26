import { Box3, Group, Mesh, Shape, ShapeGeometry, type BufferGeometry, type Material } from 'three';
import type { OutfitId } from '../../../progress';
import { ball, capsule, cyl, inflate, merge, paint } from '../../../kit3d/paint';
import { PROP_INK } from './pieces';

/**
 * Pip the reef fish in 3D: the same Pip as the painted companion (`Art.tsx`'s `ReefFish`): a round golden
 * body with two pale bands, a coral tail, orange fins, a big friendly eye and a blush, wearing each star
 * outfit: the island friend as Pip comes, a straw sun hat, an explorer's snorkel mask, and a starlight
 * crown. Pip faces -x (toward the Islander), its flank to the camera (+z); its belly is at y = 0.
 *
 * Built for the frame budget: one body mesh and its ink hull, and the outfit in the same mesh.
 */
export const PIP_COLOURS = {
  body: '#F0C36A',
  band: '#FFE2A0',
  tail: '#DA7C61',
  fin: '#D89843',
  eye: '#FFF9E8',
  pupil: '#234846',
  shine: '#FFFFFF',
  cheek: '#E6986B',
  mouth: '#8D5D37',
} as const;

export const PIP_OUTFIT_COLOURS = {
  straw: '#F1CF76', brim: '#D4A046', ribbon: '#CF785D',
  lens: '#C9F2EC', maskRim: '#294D58', snorkel: '#E18F55',
  star: '#FFE49A', starEdge: '#996B30', crown: '#F0C36A',
} as const;

function star(outer: number, inner: number): Shape {
  const s = new Shape();
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? inner : outer;
    if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r); else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  s.closePath();
  return s;
}

/** The body's centre: the belly is at y = 0. */
const CY = 0.34;

function outfitParts(outfit: OutfitId): { shape: BufferGeometry[]; detail: BufferGeometry[] } {
  const o = PIP_OUTFIT_COLOURS;
  switch (outfit) {
    case 'sunhat':
      // A straw sun hat with a coral ribbon, sitting on Pip's head.
      return {
        shape: [cyl(0.3, 0.3, 0.035, [-0.16, CY + 0.32, 0], o.brim, 18, [0, 0, -0.12]), cyl(0.15, 0.18, 0.17, [-0.17, CY + 0.42, 0], o.straw, 16, [0, 0, -0.12])],
        detail: [cyl(0.185, 0.185, 0.05, [-0.165, CY + 0.36, 0], o.ribbon, 16, [0, 0, -0.12])],
      };
    case 'explorer':
      // A snorkel mask over the eye and an orange snorkel up the side of the head.
      return {
        shape: [capsule(0.04, 0.26, [-0.1, CY + 0.38, 0.14], o.snorkel, [0, 0, -0.1], 8), ball(0.05, [-0.08, CY + 0.54, 0.14], o.snorkel, 8)],
        detail: [ball(1, [-0.3, CY + 0.06, 0.2], o.maskRim, 14, [0.16, 0.13, 0.05]), ball(1, [-0.3, CY + 0.06, 0.225], o.lens, 14, [0.13, 0.1, 0.04])],
      };
    case 'starlight': {
      // A gold crown band with three stars standing on it.
      const stars: BufferGeometry[] = [];
      for (const [x, y, s] of [[-0.32, 0.38, 0.1], [-0.12, 0.44, 0.12], [0.08, 0.38, 0.09]] as const) {
        stars.push(paint(new ShapeGeometry(star(s * 1.18, s * 0.55)).translate(x, CY + y, -0.005), o.starEdge));
        stars.push(paint(new ShapeGeometry(star(s, s * 0.46)).translate(x, CY + y, 0.012), o.star));
      }
      return { shape: [ball(1, [-0.12, CY + 0.3, 0], o.crown, 14, [0.24, 0.05, 0.2])], detail: stars };
    }
    case 'island':
      return { shape: [], detail: [] };
  }
}

export type PipModel = {
  root: Group;
  body: Group;
  /** Size of the model before scaling, outfit included. */
  length: number;
  height: number;
  /** How far the model reaches left of and above its origin, before scaling. */
  minX: number;
  minY: number;
  maxY: number;
  dispose(): void;
};

/** Build Pip in an outfit, sharing the scene's lit and ink materials. */
export function buildPip(outfit: OutfitId, materials: { lit: Material; ink: Material }): PipModel {
  const c = PIP_COLOURS, root = new Group(), body = new Group();
  root.add(body);
  const shape = [
    ball(1, [0, CY, 0], c.body, 18, [0.46, 0.33, 0.24]),
    ball(1, [0.6, CY, 0], c.tail, 12, [0.17, 0.27, 0.05]),
    ball(1, [0.02, CY + 0.31, 0], c.fin, 10, [0.2, 0.09, 0.04]),
    ball(1, [0.06, CY - 0.3, 0], c.fin, 10, [0.13, 0.07, 0.04]),
  ];
  const wear = outfitParts(outfit);
  const detail = [
    ball(1, [0.14, CY, 0], c.band, 14, [0.055, 0.315, 0.235]),
    ball(1, [0.32, CY, 0], c.band, 12, [0.045, 0.24, 0.175]),
    ball(1, [0.02, CY - 0.07, 0.22], c.fin, 10, [0.12, 0.07, 0.035]),
    ball(0.085, [-0.27, CY + 0.06, 0.18], c.eye, 12),
    ball(0.047, [-0.285, CY + 0.055, 0.25], c.pupil, 10),
    ball(0.017, [-0.3, CY + 0.075, 0.29], c.shine, 6),
    ball(1, [-0.24, CY - 0.12, 0.19], c.cheek, 8, [0.06, 0.035, 0.025]),
    ball(1, [-0.42, CY - 0.07, 0.1], c.mouth, 6, [0.045, 0.016, 0.03]),
  ];
  const lit = merge([...shape.map(g => g.clone()), ...wear.shape.map(g => g.clone()), ...detail, ...wear.detail]);
  const hull = merge([...shape, ...wear.shape]);
  const ink = inflate(hull, PROP_INK);
  hull.dispose();
  body.add(new Mesh(lit, materials.lit), new Mesh(ink, materials.ink));
  root.updateMatrixWorld(true);
  const b = new Box3().setFromObject(root);
  return {
    root, body, length: b.max.x - b.min.x, height: b.max.y - b.min.y, minX: b.min.x, minY: b.min.y, maxY: b.max.y,
    dispose() { lit.dispose(); ink.dispose(); },
  };
}
