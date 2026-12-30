/**
 * The order card's fruit pictures (order p1.16; spec-tall-order story 10, L123): one picture per kind, our own flat
 * drawing of its 3D fruit (three/pieces.ts `fruitGeometry`) in the same colours, so a child who can't read matches the
 * card to the falling fruit by shape as well as colour.
 *
 * - **Mango:** a plump oval leaning as the 3D mango does, its top to the right, with a rounded point at its foot down
 *   to the left and a leaf at its shoulder.
 * - **Banana:** three curved fingers held at a short stem: a bunch.
 * - **Papaya:** a long pear, a wide bottom and a small, narrow top, with a stem.
 * - **Starfruit:** the 3D starfruit's look (order p1.27a, `STARFRUIT_LOOK`): a cut slice, five broad soft lobes with a
 *   paler face and five seeds, or the whole fruit lying corner to corner with its ridges, a stem and a leaf. Never the
 *   app's reward star.
 * - **Breadfruit:** a big bumpy round with a short stalk.
 * - **Lime:** a smooth oval standing on its end, with a nub at its top and its foot (order p1.17).
 *
 * Each picture is a list of rounded boxes (`PictureBox`), drawn in plain views as Rio is (Rio.tsx), so it needs no SVG
 * renderer and draws the same on every platform. Each group is drawn first in ink, `CARD_OUTLINE` larger all round
 * (`inkOf`), then in its colour on top: the ink shows only round the group's edge, its one outline. Tests read the same lists to check that no two kinds share a silhouette
 * (tests/order-card-pictures.test.tsx).
 *
 * Plain numbers and colours only: no React, engine, save or sound.
 */
import type { FruitKind } from '../order/levels';

/** The card pictures are drawn in a box this many units square: one unit is one point at the card's 40 pt picture. */
export const CARD_UNITS = 40;
/** The outline's thickness all round each shape, in units. */
export const CARD_OUTLINE = 2;
/** The outline's ink: the board's own dark ink. */
export const CARD_INK = '#24414A';
/** The card's own background, under every Home sky: no sky or weather changes it. */
export const CARD_BACKGROUND = '#FFF8E4';
/** The counts and score ink on the card. */
export const CARD_TEXT = '#24414A';

/** Each kind's colour, as the 3D fruit's (three/pieces.ts `FRUIT_COLOURS`; tests keep them the same). */
export const CARD_FRUIT_COLOURS: Record<FruitKind, string> = {
  mango: '#F29B30', banana: '#FBEE4E', papaya: '#E8643C', starfruit: '#FFBE0B', breadfruit: '#7F8C38', lime: '#6FCF45',
};
/** The leaf and the stem, as the 3D fruit's. */
export const CARD_LEAF = '#2F7A3A', CARD_STEM = '#6B4A2B';

/** One rounded box of a picture: its middle (x, y), its size, its corner radius and its turn (degrees, clockwise), in units. */
export type PictureBox = { readonly x: number; readonly y: number; readonly w: number; readonly h: number; readonly r: number; readonly turn: number; readonly fill: string };

/** One part of a picture: a rounded box. */
export type PicturePart = PictureBox;

const part = (x: number, y: number, w: number, h: number, r: number, turn: number, fill: string): PictureBox => ({ x, y, w, h, r: Math.min(r, w / 2, h / 2), turn, fill });
const round = (x: number, y: number, d: number, fill: string) => part(x, y, d, d, d / 2, 0, fill);

/** A curved finger: capsules `thick` across, joined end to end along an arc round (cx, cy) of radius `R` from angle a0 to a1 (degrees). */
function finger(cx: number, cy: number, R: number, a0: number, a1: number, thick: number, fill: string, steps = 4): PictureBox[] {
  const at = (a: number) => ({ x: cx + R * Math.cos((a * Math.PI) / 180), y: cy + R * Math.sin((a * Math.PI) / 180) });
  const parts: PictureBox[] = [];
  for (let i = 0; i < steps; i++) {
    const p = at(a0 + ((a1 - a0) * i) / steps), q = at(a0 + ((a1 - a0) * (i + 1)) / steps);
    const len = Math.hypot(q.x - p.x, q.y - p.y) + thick, turn = (Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI;
    parts.push(part((p.x + q.x) / 2, (p.y + q.y) / 2, len, thick, thick / 2, turn, fill));
  }
  return parts;
}

/**
 * Which starfruit the game draws (order p1.27a), on the beach (three/pieces.ts) and on the card alike: `slice`, a cut
 * slice with a paler face and seeds, or `whole`, the whole fruit with soft ridges, a stem and a leaf. Both fill the same
 * square, so catching is the same with either. Fresh namers on the lead's picture set decide which stays.
 */
export type StarfruitLook = 'slice' | 'whole';
export const STARFRUIT_LOOK: StarfruitLook = 'slice';
/** The slice's paler face and its seeds, as the 3D slice's (three/pieces.ts `SLICE_FACE`, `SLICE_SEED`). */
export const CARD_SLICE_FACE = '#FFF0A0', CARD_SLICE_SEED = '#6E4524';

/**
 * Five soft lobes round (x, y), the first straight up, as the 3D slice's rim: each a broad capsule `thick` across from
 * the middle out to 0.72 of `reach`, then a narrower one, 0.55 as thick, out to `reach`, so the lobe tapers to a fully
 * rounded end, over a round in the middle 0.68 of the reach across: the soft notch between two lobes, as the 3D slice's
 * (three/pieces.ts `SLICE_LOBE_DEPTH`). Fleshy, never the reward star's narrow points.
 */
function lobes(x: number, y: number, reach: number, thick: number, fill: string): PictureBox[] {
  const capsule = (a: number, to: number, w: number) => {
    const along = to - w / 2;
    return part(x + (Math.cos(a) * along) / 2, y + (Math.sin(a) * along) / 2, along + w, w, w / 2, (a * 180) / Math.PI, fill);
  };
  return [round(x, y, reach * 1.36, fill), ...Array.from({ length: 5 }, (_, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
    return [capsule(a, reach * 0.72, thick), capsule(a, reach, thick * 0.55)];
  }).flat()];
}
/** The slice: its golden rind's lobes, its paler face's inside them, and five seeds pointing out toward the lobes. One group, so no ink runs between them. */
function slice(fill: string): PicturePart[] {
  const x = 20, y = 20.5, seeds = Array.from({ length: 5 }, (_, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
    return part(x + Math.cos(a) * 7, y + Math.sin(a) * 7, 4.6, 2.6, 1.3, (a * 180) / Math.PI, CARD_SLICE_SEED);
  });
  return [...lobes(x, y, 18.5, 15, fill), ...lobes(x, y, 14.6, 11.4, CARD_SLICE_FACE), ...seeds];
}
/** The whole fruit's ridge lines, a deeper gold than its body. */
export const CARD_WHOLE_RIDGE = '#E39A00';
/**
 * The whole fruit, lying corner to corner as the 3D one, its stem and leaf at its upper right: a long body tapering to
 * rounded ends (a long capsule with two shorter ones beside it), with two ridge lines along it.
 */
function whole(fill: string): CardPicture {
  // Each piece runs up to the right (turned 45° anticlockwise), `side` units across the body from its middle (19, 21.5).
  const along = (side: number, len: number, thick: number, colour: string) => part(19 + side * Math.SQRT1_2, 21.5 + side * Math.SQRT1_2, len, thick, thick / 2, -45, colour);
  return [
    [part(31.5, 8.5, 3.5, 5, 1, 45, CARD_STEM)],
    [along(0, 40, 11, fill), along(-3, 23, 9, fill), along(3, 23, 9, fill), along(-2.4, 22, 1.6, CARD_WHOLE_RIDGE), along(2.4, 22, 1.6, CARD_WHOLE_RIDGE)],
    [part(34.5, 11.5, 9, 4.4, 2.2, 20, CARD_LEAF)],
  ];
}

/** A big round with knobs all round its edge: breadfruit's bumpy skin. */
function bumpy(x: number, y: number, d: number, knob: number, count: number, fill: string): PictureBox[] {
  const knobs = Array.from({ length: count }, (_, i) => {
    const a = (i * 2 * Math.PI) / count, R = d / 2 - knob * 0.22;
    return round(x + R * Math.cos(a), y + R * Math.sin(a), knob, fill);
  });
  return [round(x, y, d, fill), ...knobs];
}

const C = CARD_FRUIT_COLOURS;

/**
 * A picture: its groups, drawn in order. Each group is drawn as one shape, its ink and then its colour, so a later group
 * (the next banana finger, the leaf) shows its own outline where it lies over an earlier one.
 */
export type CardPicture = readonly (readonly PicturePart[])[];

/** Each kind's picture. */
export const CARD_PICTURES: Readonly<Record<FruitKind, CardPicture>> = {
  mango: [
    [part(22, 18.5, 25, 26, 12.5, 22, C.mango), part(17, 28.5, 15, 19, 7.5, 22, C.mango)],
    [part(29, 6.5, 12, 5, 2.5, -28, CARD_LEAF)],
  ],
  banana: [
    [part(9, 6, 6, 5, 1.5, 35, CARD_STEM)],
    finger(38, 5, 29, 165, 100, 8, C.banana),
    finger(38, 5, 21.5, 172, 108, 7.5, C.banana),
    finger(38, 5, 14, 170, 118, 7, C.banana, 3),
  ],
  papaya: [
    [part(20, 4.5, 3.5, 5, 1, 0, CARD_STEM)],
    [part(20, 12.5, 11, 14, 5.5, 0, C.papaya), part(20, 19, 16, 14, 7, 0, C.papaya), part(20, 27, 22, 20, 10, 0, C.papaya)],
  ],
  starfruit: STARFRUIT_LOOK === 'slice' ? [slice(C.starfruit)] : whole(C.starfruit),
  breadfruit: [
    [part(20, 6, 3.5, 5, 1, 0, CARD_STEM)],
    bumpy(20, 22.5, 25, 10, 9, C.breadfruit),
  ],
  lime: [
    [part(20, 20.5, 17, 26, 8.5, 0, C.lime), part(20, 6.5, 5.5, 4.5, 2.25, 0, C.lime), part(20, 34.5, 5, 4, 2, 0, C.lime)],
  ],
};

/** Every part of a picture, all its groups together: its silhouette. */
export const pictureParts = (picture: CardPicture): PicturePart[] => picture.flat();

/** A part's ink, `grow` larger all round: the box grown on every side with its corners rounded to match. Drawn in ink under the part's group, it shows only round the group's edge. */
export function inkOf(p: PicturePart, grow: number, ink: string): PicturePart[] {
  return [{ ...p, w: p.w + 2 * grow, h: p.h + 2 * grow, r: p.r + grow, fill: ink }];
}

/** Whether a part, grown by `grow` all round as its ink is, covers the point (x, y), in units: the shape a part draws. */
export function partCovers(p: PicturePart, grow: number, x: number, y: number): boolean {
  const a = (-p.turn * Math.PI) / 180, dx = x - p.x, dy = y - p.y;
  const lx = Math.abs(dx * Math.cos(a) - dy * Math.sin(a)), ly = Math.abs(dx * Math.sin(a) + dy * Math.cos(a));
  const r = p.r + grow, qx = lx - (p.w / 2 + grow - r), qy = ly - (p.h / 2 + grow - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r <= 0;
}
