/**
 * The order card's fruit pictures (order p1.16; spec-tall-order story 10, L123): one picture per kind, our own flat
 * drawing of its 3D fruit (three/pieces.ts `fruitGeometry`) in the same colours, so a child who can't read matches the
 * card to the falling fruit by shape as well as colour.
 *
 * - **Mango:** a plump oval leaning as the 3D mango does, its top to the right, with a rounded point at its foot down
 *   to the left and a leaf at its shoulder.
 * - **Banana:** three curved fingers held at a short stem: a bunch.
 * - **Papaya:** a long pear, a wide bottom and a small, narrow top, with a stem.
 * - **Starfruit:** a five-pointed star, end on.
 * - **Breadfruit:** a big bumpy round with a short stalk.
 * - **Lime:** a smooth oval standing on its end, with a nub at its top and its foot (order p1.17).
 *
 * Each picture is a list of rounded boxes (`PictureBox`), drawn in plain views as Rio is (Rio.tsx), so it needs no SVG
 * renderer and draws the same on every platform. Each group of boxes is drawn first in ink, `CARD_OUTLINE` larger all
 * round, then in its colour on top: the ink shows only round the group's edge, its one outline. Tests read the same
 * lists to check that no two kinds share a silhouette (tests/order-card-pictures.test.tsx).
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
  mango: '#F29B30', banana: '#F2D33A', papaya: '#E8643C', starfruit: '#B8F060', breadfruit: '#4B8D2F', lime: '#0D3D15',
};
/** The leaf and the stem, as the 3D fruit's. */
export const CARD_LEAF = '#2F7A3A', CARD_STEM = '#6B4A2B';

/** One rounded box of a picture: its middle (x, y), its size, its corner radius and its turn (degrees, clockwise), in units. */
export type PictureBox = { readonly x: number; readonly y: number; readonly w: number; readonly h: number; readonly r: number; readonly turn: number; readonly fill: string };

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

/** The five points of a star round (x, y), `long` from the middle to each tip: each point wide at its foot and narrow at its tip. */
function star(x: number, y: number, long: number, foot: number, fill: string): PictureBox[] {
  const arms = Array.from({ length: 5 }, (_, i) => {
    const a = -90 + i * 72, cos = Math.cos((a * Math.PI) / 180), sin = Math.sin((a * Math.PI) / 180);
    // Four boxes, each longer and narrower than the one before: together a point that tapers to its tip.
    return ([[0.42, 1], [0.6, 0.8], [0.8, 0.56], [1, 0.34]] as const).map(([reach, across]) =>
      part(x + ((reach * long) / 2) * cos, y + ((reach * long) / 2) * sin, reach * long, across * foot, across * foot * 0.5, a, fill));
  });
  return [round(x, y, foot * 1.3, fill), ...arms.flat()];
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
export type CardPicture = readonly (readonly PictureBox[])[];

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
  starfruit: [star(20, 21.5, 18.5, 12, C.starfruit)],
  breadfruit: [
    [part(20, 6, 3.5, 5, 1, 0, CARD_STEM)],
    bumpy(20, 22.5, 25, 10, 9, C.breadfruit),
  ],
  lime: [
    [part(20, 20.5, 17, 26, 8.5, 0, C.lime), part(20, 6.5, 5.5, 4.5, 2.25, 0, C.lime), part(20, 34.5, 5, 4, 2, 0, C.lime)],
  ],
};

/** Every box of a picture, all its groups together: its silhouette. */
export const pictureParts = (picture: CardPicture): PictureBox[] => picture.flat();
