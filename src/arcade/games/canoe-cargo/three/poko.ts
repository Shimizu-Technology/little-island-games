import { Box3, Group, Mesh, Shape, ShapeGeometry, type BufferGeometry, type Material } from 'three';
import type { OutfitId } from '../../../progress';
import { ball, cone, cyl, inflate, merge, paint } from '../../../kit3d/paint';

/**
 * Poko the cargo captain in 3D: Canoe Cargo's own chunky island seabird, the same Poko as the
 * painted captain (`Art.tsx`): cream body and head, grey-green wings, a hooked golden beak, orange
 * feet, a captain's coat with gold buttons, and a hat for each star outfit.
 *
 * Built for the frame budget: one body mesh with its ink hull, and one mesh (plus ink) per wing so
 * the wings can flap when Poko cheers (CC1.09). Faces +z, toward the harbor camera; feet at y = 0;
 * about 1 unit tall before the hat.
 */
export const POKO_COLOURS = {
  body: '#FBF1CF',
  head: '#FFF5DA',
  wing: '#C4D6CF',
  wingTip: '#9FB8B0',
  beak: '#E8B35C',
  beakHook: '#BF7A40',
  feet: '#DFA751',
  eye: '#FFFFFF',
  pupil: '#304553',
  cheek: '#E8AC87',
  trim: '#F4BE68',
} as const;

/** The coat for each outfit, from the closet's painted Poko. */
export const POKO_COATS: Record<OutfitId, string> = { island: '#327A82', sunhat: '#327A82', explorer: '#899C67', starlight: '#635E9A' };

const HATS = {
  navy: '#29475A', visor: '#304553', gold: '#F0C36A',
  straw: '#F6D786', brim: '#D3A151', ribbon: '#CF7C54',
  helmet: '#9DAA71', helmetBrim: '#304553',
  star: '#FFE5A1', starEdge: '#E3B25C',
} as const;

const INK = 0.022;

function star(outer: number, inner: number): Shape {
  const s = new Shape();
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? inner : outer;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    if (i === 0) s.moveTo(x, y); else s.lineTo(x, y);
  }
  s.closePath();
  return s;
}

function hatParts(outfit: OutfitId): BufferGeometry[] {
  switch (outfit) {
    case 'island':
      // Navy captain's cap with a gold band, a dark visor and a small gold anchor.
      return [
        cyl(0.19, 0.22, 0.16, [0, 1.06, -0.01], HATS.navy, 14),
        cyl(0.225, 0.225, 0.04, [0, 0.995, -0.01], HATS.gold, 14),
        ball(1, [0, 0.985, 0.19], HATS.visor, 10, [0.17, 0.03, 0.11]),
        cyl(0.012, 0.012, 0.07, [0, 1.07, 0.21], HATS.gold, 4),
        cyl(0.012, 0.012, 0.07, [0, 1.045, 0.21], HATS.gold, 4, [0, 0, Math.PI / 2]),
      ];
    case 'sunhat':
      return [
        cyl(0.36, 0.36, 0.03, [0, 1.0, 0], HATS.brim, 16),
        cyl(0.17, 0.2, 0.17, [0, 1.1, 0], HATS.straw, 14),
        cyl(0.205, 0.205, 0.045, [0, 1.04, 0], HATS.ribbon, 14),
      ];
    case 'explorer':
      return [
        ball(0.235, [0, 0.98, 0], HATS.helmet, 14, [1, 0.78, 1]),
        cyl(0.31, 0.31, 0.025, [0, 0.97, 0], HATS.helmetBrim, 16),
      ];
    case 'starlight':
      return [
        paint(new ShapeGeometry(star(0.2, 0.085)).translate(0, 1.18, 0.02), HATS.star),
        paint(new ShapeGeometry(star(0.225, 0.1)).translate(0, 1.18, 0.01), HATS.starEdge),
        ball(0.04, [0.34, 1.12, 0.02], HATS.star, 6),
        ball(0.03, [-0.32, 0.98, 0.02], HATS.star, 6),
      ];
  }
}

function bodyParts(outfit: OutfitId): BufferGeometry[] {
  const c = POKO_COLOURS, coat = POKO_COATS[outfit];
  return [
    // Feet and legs.
    ...[-0.12, 0.12].map(x => ball(1, [x, 0.03, 0.07], c.feet, 8, [0.08, 0.03, 0.12])),
    ...[-0.1, 0.1].map(x => cyl(0.03, 0.03, 0.14, [x, 0.1, 0.02], c.feet, 6)),
    // Round body, captain's coat with a gold collar and buttons.
    ball(0.34, [0, 0.42, 0], c.body, 14, [1, 0.95, 0.9]),
    cyl(0.3, 0.33, 0.3, [0, 0.33, 0.01], coat, 14),
    cyl(0.22, 0.27, 0.06, [0, 0.52, 0.01], c.trim, 14),
    ...[0.42, 0.3].map(y => ball(0.03, [0, y, 0.32], c.trim, 6)),
    // A small tail behind.
    cone(0.1, 0.22, [0, 0.36, -0.33], c.wingTip, 6, [-Math.PI / 2 - 0.4, 0, 0]),
    // Head, eyes, cheeks.
    ball(0.25, [0, 0.8, 0.02], c.head, 14),
    ...[-0.1, 0.1].map(x => ball(0.068, [x, 0.86, 0.2], c.eye, 8)),
    ...[-0.1, 0.1].map(x => ball(0.037, [x * 1.04, 0.855, 0.26], c.pupil, 6)),
    ...[-0.1, 0.1].map(x => ball(0.013, [x * 1.04 + 0.012, 0.872, 0.292], c.eye, 4)),
    ...[-0.16, 0.16].map(x => ball(1, [x, 0.75, 0.18], c.cheek, 8, [0.05, 0.03, 0.02])),
    // The hooked beak: a golden upper beak, a darker hook turned down at its tip, and a small lower beak.
    cone(0.085, 0.26, [0, 0.78, 0.34], c.beak, 8, [Math.PI / 2, 0, 0]),
    cone(0.04, 0.09, [0, 0.725, 0.46], c.beakHook, 6, [Math.PI, 0, 0]),
    cone(0.05, 0.14, [0, 0.72, 0.3], c.beakHook, 6, [Math.PI / 2 + 0.25, 0, 0]),
    ...hatParts(outfit),
  ];
}

function wingGeometry(side: number): BufferGeometry {
  const c = POKO_COLOURS;
  return merge([
    ball(1, [side * 0.04, -0.16, 0], c.wing, 10, [0.1, 0.24, 0.19]),
    ball(1, [side * 0.06, -0.33, -0.02], c.wingTip, 8, [0.07, 0.09, 0.12]),
  ]);
}

export type PokoModel = {
  root: Group;
  body: Group;
  wingL: Group;
  wingR: Group;
  /** Height of the model before scaling, hat included. */
  height: number;
  dispose(): void;
};

/** Build Poko in an outfit, sharing the scene's lit and ink materials. */
export function buildPoko(outfit: OutfitId, materials: { lit: Material; ink: Material }): PokoModel {
  const root = new Group(), body = new Group();
  root.add(body);
  const built: BufferGeometry[] = [];
  const outlined = (parent: Group, g: BufferGeometry) => {
    const ink = inflate(g, INK);
    built.push(g, ink);
    parent.add(new Mesh(g, materials.lit), new Mesh(ink, materials.ink));
  };
  outlined(body, merge(bodyParts(outfit)));
  const wing = (side: number) => {
    const g = new Group();
    g.position.set(side * 0.33, 0.56, 0);
    g.rotation.z = side * 0.25;
    outlined(g, wingGeometry(side));
    body.add(g);
    return g;
  };
  const wingL = wing(-1), wingR = wing(1);
  root.updateMatrixWorld(true);
  const height = new Box3().setFromObject(root).max.y;
  return { root, body, wingL, wingR, height, dispose() { for (const g of built) g.dispose(); } };
}
