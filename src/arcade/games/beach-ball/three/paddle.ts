import { CapsuleGeometry, Color, CylinderGeometry, Float32BufferAttribute, TorusGeometry, type BufferGeometry } from 'three';
import { ball, merge, paint } from '../../../kit3d/paint';
import type { OutfitId } from '../../../progress';
import { BEACH_ACTORS as A } from './look';
import { PADDLE_CAP_R, PADDLE_W_HELPER, PADDLE_W_NORMAL } from './view';

/**
 * The curved driftwood bumper paddle each seat slides along its rail. The four star unlocks are four
 * paddle designs (the family's answer to Q2), mapped one to one from the saved outfit ids so every unlock carries over.
 * Bibi stays the computer opponent's name on Seat 1's plain driftwood paddle: there is no Bibi model.
 *
 * Seen from straight above, every design is exactly the rules' capsule: `width` long and 20 u thick,
 * with 10 u round caps. Trims stay inside that outline (at most 0.8 u past it), so the drawn paddle
 * agrees with the collision shape within 1 u. Units are court units. The origin is the sand under the
 * paddle's centre, the length runs along x, and Seat 0's front faces -z (up the court).
 */
export type PaddleDesignId = OutfitId;

export type PaddleDesign = {
  readonly id: PaddleDesignId;
  readonly name: string;
  /** Driftwood body, its shaded underside and its grain. */
  readonly wood: string;
  readonly woodDeep: string;
  readonly grain: string;
  /** The design's trim: two tones, and an accent. */
  readonly trim: string;
  readonly trimDeep: string;
  readonly accent: string;
};

export const PADDLE_DESIGNS: Record<PaddleDesignId, PaddleDesign> = {
  // Woven driftwood: honey-brown wood lashed with woven coir cord.
  island: { id: 'island', name: 'Island paddle', wood: '#7A5535', woodDeep: '#5E4029', grain: '#93704B', trim: '#C9A66B', trimDeep: '#8F6A3C', accent: '#5DB147' },
  // Sun-straw trim: braided straw bands at both ends, tied with a coral ribbon.
  sunhat: { id: 'sunhat', name: 'Sun-hat paddle', wood: '#80592F', woodDeep: '#61421F', grain: '#9C7444', trim: '#E9C77B', trimDeep: '#C9A14F', accent: '#FF7A66' },
  // Sea-glass and compass trim: silver-grey driftwood set with sea-glass beads and a brass compass ring.
  explorer: { id: 'explorer', name: 'Explorer paddle', wood: '#6E6252', woodDeep: '#544A3E', grain: '#8A7E6C', trim: '#D8A845', trimDeep: '#A77E2C', accent: '#8FD9C8' },
  // Glowing star-shell trim: night-blue driftwood set with glowing star shells.
  starlight: { id: 'starlight', name: 'Starlight paddle', wood: '#3F3A72', woodDeep: '#2C2858', grain: '#5A54A0', trim: '#FFE27A', trimDeep: '#E0B94A', accent: '#9FE6FF' },
};

export const PADDLE_DESIGN_IDS = Object.keys(PADDLE_DESIGNS) as PaddleDesignId[];

export function paddleDesignFor(id: PaddleDesignId | undefined | null): PaddleDesign {
  return (id && PADDLE_DESIGNS[id]) || PADDLE_DESIGNS.island;
}

/** The two paddle widths a seat can show. */
export const PADDLE_WIDTHS: readonly [number, number] = [PADDLE_W_NORMAL, PADDLE_W_HELPER];

/** The paddle body's height off the sand, and how far its middle bows up (the curve of the driftwood). */
export const PADDLE_HEIGHT = 17;
export const PADDLE_BOW = 1.6;
/** Trims may reach this far past the 10 u capsule outline, seen from above. */
export const TRIM_REACH = 0.8;

const BODY_SQUASH = PADDLE_HEIGHT / (2 * PADDLE_CAP_R);

/** The height of the paddle's top ridge at a point along its length. */
export function paddleTopAt(x: number, width: number): number {
  const t = Math.min(1, Math.abs(x) / (width / 2));
  return PADDLE_HEIGHT + PADDLE_BOW * (1 - t * t);
}

/** Bow a geometry's vertices up along x, so the whole paddle arches gently in the middle. */
function bow(g: BufferGeometry, width: number): BufferGeometry {
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const t = Math.min(1, Math.abs(p.getX(i)) / (width / 2));
    p.setY(i, p.getY(i) + PADDLE_BOW * (1 - t * t));
  }
  p.needsUpdate = true;
  g.computeVertexNormals();
  return g;
}

/** Paint each triangle by its centre, so stripes and weaves stay crisp. */
function paintFaces(g: BufferGeometry, colour: (x: number, y: number, z: number, face: number) => string): BufferGeometry {
  const geo = g.index ? g.toNonIndexed() : g;
  const p = geo.getAttribute('position'), cols = new Float32Array(p.count * 3), c = new Color();
  for (let f = 0; f < p.count / 3; f++) {
    let x = 0, y = 0, z = 0;
    for (let k = 0; k < 3; k++) { x += p.getX(f * 3 + k); y += p.getY(f * 3 + k); z += p.getZ(f * 3 + k); }
    c.set(colour(x / 3, y / 3, z / 3, f));
    for (let k = 0; k < 3; k++) { cols[(f * 3 + k) * 3] = c.r; cols[(f * 3 + k) * 3 + 1] = c.g; cols[(f * 3 + k) * 3 + 2] = c.b; }
  }
  geo.setAttribute('color', new Float32BufferAttribute(cols, 3));
  if (geo.getAttribute('uv')) geo.deleteAttribute('uv');
  return geo;
}

/** The driftwood capsule: weathered grain along its length on top, a darker underside. */
function bodyGeometry(d: PaddleDesign, width: number): BufferGeometry {
  const g = new CapsuleGeometry(PADDLE_CAP_R, width - 2 * PADDLE_CAP_R, 6, 20, 10).rotateZ(Math.PI / 2);
  g.scale(1, BODY_SQUASH, 1).translate(0, PADDLE_HEIGHT / 2, 0);
  bow(g, width);
  return paintFaces(g, (x, y, z) => {
    if (y < PADDLE_HEIGHT * 0.3) return d.woodDeep;
    const grain = Math.sin(z * 0.85 + Math.sin(x * 0.09) * 1.8);
    return grain > 0.72 ? d.grain : d.wood;
  });
}

/** A cord, band or ring wrapped right round the paddle at a point along its length. */
function wrap(x: number, width: number, tube: number, colour: (face: number) => string): BufferGeometry {
  const g = new TorusGeometry(PADDLE_CAP_R - tube * 0.2, tube, 6, 24).rotateY(Math.PI / 2);
  g.scale(1, BODY_SQUASH, 1).translate(x, PADDLE_HEIGHT / 2, 0);
  bow(g, width);
  return paintFaces(g, (_x, _y, _z, f) => colour(f));
}

/** A small flat five-point star lying on the paddle's top, `r` across its points. */
function star(r: number, at: [number, number, number], colour: string, turn = 0): BufferGeometry {
  const g = new CylinderGeometry(r, r, 0.8, 10, 1);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    // A cylinder's rim point sits at angle a with x = sin(a) and z = cos(a).
    const a = Math.atan2(p.getX(i), p.getZ(i)), len = Math.hypot(p.getX(i), p.getZ(i));
    if (len < 1e-6) continue;
    // Every other rim point pulls in, so the ten-sided disc becomes a five-point star.
    const k = Math.round(((a + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 5)) % 2;
    const s = k ? 0.45 : 1;
    p.setX(i, Math.sin(a) * len * s);
    p.setZ(i, Math.cos(a) * len * s);
  }
  g.rotateY(turn).translate(at[0], at[1], at[2]);
  g.computeVertexNormals();
  return paint(g, colour);
}

/**
 * Two driftwood grip knobs rise from the paddle's back half, where the Islander's hands hold it. They
 * sit inside the capsule's outline, so from straight above they never widen the drawn paddle.
 */
export const GRIP_X = 15.5;
export const GRIP_Z = 7;
export const GRIP_TOP = 33;
const GRIP_R = 2.6, KNOB_R = 3.2;
function gripParts(d: PaddleDesign, width: number): BufferGeometry[] {
  const parts: BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const x = side * GRIP_X, base = paddleTopAt(x, width) - 2, h = GRIP_TOP - KNOB_R - base;
    parts.push(paint(new CylinderGeometry(GRIP_R, GRIP_R + 0.6, h, 8).translate(x, base + h / 2, GRIP_Z), d.woodDeep));
    parts.push(ball(KNOB_R, [x, GRIP_TOP - KNOB_R, GRIP_Z], d.wood, 8));
  }
  return parts;
}

/** The seat's emblem on the paddle's top: Seat 0's Lagoon teal circle, Seat 1's Coral diamond. */
export const EMBLEM_R = 6;
function emblemParts(seat: 0 | 1, width: number): BufferGeometry[] {
  const top = paddleTopAt(0, width);
  const ring = paint(new CylinderGeometry(EMBLEM_R + 1.6, EMBLEM_R + 1.6, 0.6, 20).translate(0, top + 0.1, 0), A.emblemRing);
  const mark = seat === 0
    ? paint(new CylinderGeometry(EMBLEM_R, EMBLEM_R, 0.8, 20).translate(0, top + 0.35, 0), A.emblemTeal)
    : paint(new CylinderGeometry(EMBLEM_R * 1.12, EMBLEM_R * 1.12, 0.8, 4).translate(0, top + 0.35, 0), A.emblemCoral);
  return [ring, mark];
}

export type PaddleModel = {
  /** Lit, vertex-coloured body with its trims and emblem. */
  readonly body: BufferGeometry;
  /** Self-lit trim pieces (the Starlight paddle's star shells), or null. */
  readonly glow: BufferGeometry | null;
};

/** One paddle for a seat, design and width. The caller owns and frees both geometries. */
export function paddleGeometry(design: PaddleDesign, seat: 0 | 1, width: number): PaddleModel {
  const inner = width / 2 - PADDLE_CAP_R;
  const parts: BufferGeometry[] = [bodyGeometry(design, width), ...emblemParts(seat, width), ...gripParts(design, width)];
  const glow: BufferGeometry[] = [];
  const along = (t: number) => t * inner;
  switch (design.id) {
    case 'island': {
      // Woven coir lashings near both caps and either side of the emblem, in a two-tone weave.
      for (const t of [-0.78, -0.3, 0.3, 0.78]) parts.push(wrap(along(t), width, 0.8, f => ((f >> 2) % 2 ? design.trim : design.trimDeep)));
      // A little green leaf tucked into each outer lashing.
      for (const t of [-0.78, 0.78]) parts.push(ball(1, [along(t), paddleTopAt(along(t), width) + 0.6, 0], design.accent, 6, [4, 0.6, 1.6]));
      break;
    }
    case 'sunhat': {
      // Wide braided straw bands next to both caps, each tied with a coral ribbon band.
      for (const t of [-0.82, -0.68, 0.68, 0.82]) parts.push(wrap(along(t), width, 0.8, f => ((f >> 1) % 3 ? design.trim : design.trimDeep)));
      for (const t of [-0.75, 0.75]) parts.push(wrap(along(t), width, 0.7, () => design.accent));
      break;
    }
    case 'explorer': {
      // A brass compass ring round the emblem, its four points, and sea-glass beads along the ridge.
      const top = paddleTopAt(0, width);
      parts.push(paint(new TorusGeometry(EMBLEM_R + 2.4, 0.7, 6, 24).rotateX(Math.PI / 2).translate(0, top + 0.4, 0), design.trim));
      for (let k = 0; k < 4; k++) {
        const a = (k * Math.PI) / 2;
        parts.push(paint(new CylinderGeometry(0, 1.3, 2.2, 4).rotateX(Math.PI / 2).rotateY(-a).translate(Math.sin(a) * (EMBLEM_R + 3.6), top + 0.5, Math.cos(a) * Math.min(EMBLEM_R + 3.2, 8.6)), design.trimDeep));
      }
      const glass = [design.accent, '#9ED8F0', '#B7E3B0'];
      for (const t of [-0.85, -0.62, -0.4, 0.4, 0.62, 0.85]) {
        const x = along(t);
        parts.push(ball(2, [x, paddleTopAt(x, width) + 0.4, 0], glass[Math.round(Math.abs(t) * 10) % glass.length], 8, [1, 0.7, 1]));
      }
      break;
    }
    case 'starlight': {
      // Glowing star shells along the ridge and a pale glowing rim on each cap.
      for (const t of [-0.8, -0.45, 0.45, 0.8]) {
        const x = along(t);
        glow.push(star(4.2, [x, paddleTopAt(x, width) + 0.3, 0], Math.abs(t) > 0.6 ? design.trim : design.accent, t * 2));
      }
      for (const t of [-1, 1]) parts.push(wrap(along(t) * 0.98, width, 0.7, () => design.trimDeep));
      break;
    }
  }
  return { body: merge(parts), glow: glow.length ? merge(glow) : null };
}
