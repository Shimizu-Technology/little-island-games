/**
 * The order card's fruit pictures (order p1.16; spec-tall-order story 10, L123): one picture per kind, our own flat
 * drawing of its 3D fruit (three/pieces.ts `fruitGeometry`) in the same colours, so a child who can't read matches the
 * card to the falling fruit by shape as well as colour.
 *
 * - **Mango:** a plump oval leaning as the 3D mango does, its top to the right, with a rounded point at its foot down
 *   to the left and a leaf at its shoulder.
 * - **Banana:** three curved fingers held at a short stem: a bunch.
 * - **Papaya:** a long pear, a wide bottom and a small, narrow top, with a stem.
 * - **Starfruit:** a crisp five-pointed star, end on (order p1.23): the 3D starfruit's own rim, its points sharp and its
 *   sides straight, filling the same square box as the 3D fruit does.
 * - **Breadfruit:** a big bumpy round with a short stalk.
 * - **Lime:** a smooth oval standing on its end, with a nub at its top and its foot (order p1.17).
 *
 * Each picture is a list of rounded boxes (`PictureBox`) and, for the star's sharp points, triangles (`PictureTriangle`),
 * drawn in plain views as Rio is (Rio.tsx), so it needs no SVG renderer and draws the same on every platform. Each group
 * is drawn first in ink, `CARD_OUTLINE` larger all round (`inkOf`), then in its colour on top: the ink shows only round
 * the group's edge, its one outline. Tests read the same lists to check that no two kinds share a silhouette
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
  mango: '#F29B30', banana: '#F2D33A', papaya: '#E8643C', starfruit: '#FFBE0B', breadfruit: '#7F8C38', lime: '#6FCF45',
};
/** The leaf and the stem, as the 3D fruit's. */
export const CARD_LEAF = '#2F7A3A', CARD_STEM = '#6B4A2B';

/** One rounded box of a picture: its middle (x, y), its size, its corner radius and its turn (degrees, clockwise), in units. */
export type PictureBox = { readonly x: number; readonly y: number; readonly w: number; readonly h: number; readonly r: number; readonly turn: number; readonly fill: string };

/** A point of a picture, in units: x across, y down. */
export type PicturePoint = readonly [number, number];
/** One filled triangle of a picture, its corners in units: a sharp point no rounded box can draw. */
export type PictureTriangle = { readonly points: readonly [PicturePoint, PicturePoint, PicturePoint]; readonly fill: string };
/** One part of a picture: a rounded box or a triangle. */
export type PicturePart = PictureBox | PictureTriangle;
export const isTriangle = (p: PicturePart): p is PictureTriangle => 'points' in p;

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

/** The card star's deep points, as a share of its tips' reach: the 3D starfruit's (three/pieces.ts `STAR_INNER`). */
export const CARD_STAR_INNER = 0.55;
/** The card star's box: as wide as it is tall, this many units, centred in the picture, as the 3D fruit fills its square. */
export const CARD_STAR_SIZE = 35;
/**
 * The card star's ten rim points, in units, going round from the top tip: every even one a tip, every odd one a deep
 * point at CARD_STAR_INNER, as the 3D starfruit's rim (three/pieces.ts `starPrism`), stretched to fill a square
 * CARD_STAR_SIZE across as the 3D fruit is fitted to its square. Its middle (the rim's own middle) comes last.
 */
export function starRim(): { rim: PicturePoint[]; middle: PicturePoint } {
  const unit = Array.from({ length: 10 }, (_, i) => {
    const a = Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 === 0 ? 1 : CARD_STAR_INNER;
    return [Math.cos(a) * r, Math.sin(a) * r] as const;
  });
  const xs = unit.map(p => p[0]), ys = unit.map(p => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), half = CARD_UNITS / 2;
  // y turned down for the card.
  const at = (x: number, y: number): PicturePoint => [half + ((x - (x0 + x1) / 2) / (x1 - x0)) * CARD_STAR_SIZE, half - ((y - (y0 + y1) / 2) / (y1 - y0)) * CARD_STAR_SIZE];
  return { rim: unit.map(([x, y]) => at(x, y)), middle: at(0, 0) };
}
/**
 * The crisp star (order p1.23): five triangles, one for each point, each running from its tip along the point's two
 * straight sides past the deep points to a line through the star's middle, and a round over the middle. The parts
 * overlap inside the star, so no part's edge lies inside the star uncovered and no seam of ink shows through; together
 * they fill the star's rim exactly (tests/order-card-pictures.test.tsx).
 */
function star(fill: string): PicturePart[] {
  const { rim, middle: [mx, my] } = starRim();
  const tips = Array.from({ length: 5 }, (_, k): PictureTriangle => {
    const [tx, ty] = rim[2 * k], l = rim[(2 * k + 9) % 10], r = rim[2 * k + 1];
    const len = Math.hypot(tx - mx, ty - my), ux = (tx - mx) / len, uy = (ty - my) / len;
    // Along the side from the tip through a deep point, as far as the line through the middle across the tip's direction.
    const past = ([qx, qy]: PicturePoint): PicturePoint => {
      const vx = qx - tx, vy = qy - ty, s = ((mx - tx) * ux + (my - ty) * uy) / (vx * ux + vy * uy);
      return [tx + s * vx, ty + s * vy];
    };
    return { points: [[tx, ty], past(l), past(r)], fill };
  });
  return [...tips, round(mx, my, 12, fill)];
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
  starfruit: [star(C.starfruit)],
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

/**
 * A part's ink, `grow` larger all round: a box grown on every side with its corners rounded to match, or a triangle
 * with a band `grow` wide along each side and a round at each corner, so the ink round a sharp point is the same width
 * all round it. Drawn in ink under the part's group, it shows only round the group's edge.
 */
export function inkOf(p: PicturePart, grow: number, ink: string): PicturePart[] {
  if (!isTriangle(p)) return [{ ...p, w: p.w + 2 * grow, h: p.h + 2 * grow, r: p.r + grow, fill: ink }];
  const sides = p.points.map((a, i) => {
    const b = p.points[(i + 1) % 3];
    return part((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.hypot(b[0] - a[0], b[1] - a[1]), 2 * grow, 0, (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI, ink);
  });
  return [{ points: p.points, fill: ink }, ...sides, ...p.points.map(([x, y]) => round(x, y, 2 * grow, ink))];
}

/**
 * A length in points rounded to whole device pixels at `scale` pixels a point, as React Native's
 * PixelRatio.roundToNearestPixel rounds. A scale that is missing, 0, negative or not finite counts as 1, so a host
 * that reports none still draws whole points, never NaN.
 */
export const toDevicePixels = (points: number, scale: number | undefined) => {
  const s = typeof scale === 'number' && Number.isFinite(scale) && scale > 0 ? scale : 1;
  return Math.round(points * s) / s;
};

/**
 * A triangle's view on a picture drawn `k` points a unit, on a screen of `scale` pixels a point (order p1.23 review): a
 * box with no content (width and height 0) whose bottom border is the colour and whose left and right borders are
 * clear, so the box is only its borders. Every border is a whole number of device pixels, so the web and iOS draw the
 * same triangle and iOS never stretches a fractional border. The box is placed so its middle stays the triangle view's
 * middle, and it turns about that middle.
 */
export function triangleStyle(t: PictureTriangle, k: number, scale: number | undefined): { left: number; top: number; bottomWidth: number; leftWidth: number; rightWidth: number; turn: number } {
  const v = triangleView(t), bottomWidth = toDevicePixels(v.height * k, scale), leftWidth = toDevicePixels(v.left * k, scale), rightWidth = toDevicePixels(v.right * k, scale);
  const cx = (v.x + v.width / 2) * k, cy = (v.y + v.height / 2) * k;
  return { left: cx - (leftWidth + rightWidth) / 2, top: cy - bottomWidth / 2, bottomWidth, leftWidth, rightWidth, turn: v.turn };
}

/** Whether a part, grown by `grow` all round as its ink is, covers the point (x, y), in units: the shape a part draws. */
export function partCovers(p: PicturePart, grow: number, x: number, y: number): boolean {
  if (!isTriangle(p)) {
    const a = (-p.turn * Math.PI) / 180, dx = x - p.x, dy = y - p.y;
    const lx = Math.abs(dx * Math.cos(a) - dy * Math.sin(a)), ly = Math.abs(dx * Math.sin(a) + dy * Math.cos(a));
    const r = p.r + grow, qx = lx - (p.w / 2 + grow - r), qy = ly - (p.h / 2 + grow - r);
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r <= 0;
  }
  const [a, b, c] = p.points, side = (u: PicturePoint, v: PicturePoint) => (v[0] - u[0]) * (y - u[1]) - (v[1] - u[1]) * (x - u[0]);
  const s = [side(a, b), side(b, c), side(c, a)];
  if (s.every(v => v >= 0) || s.every(v => v <= 0)) return true;
  // Outside: within `grow` of a side.
  return [[a, b], [b, c], [c, a]].some(([u, v]) => {
    const ex = v[0] - u[0], ey = v[1] - u[1], t = Math.max(0, Math.min(1, ((x - u[0]) * ex + (y - u[1]) * ey) / (ex * ex + ey * ey)));
    return Math.hypot(x - u[0] - t * ex, y - u[1] - t * ey) <= grow;
  });
}

/**
 * How a plain view draws a triangle: a box `width` × `height` whose bottom border is the triangle's colour and whose
 * left and right borders (`left` and `right` wide) are clear, so only a triangle shows, its base along the box's
 * bottom and its top corner `left` in from the box's left. The box sits at (x, y) and turns `turn` degrees clockwise
 * about its middle. The base is the triangle's longest side, so the top corner always falls over it.
 */
export function triangleView(t: PictureTriangle): { x: number; y: number; width: number; height: number; left: number; right: number; turn: number } {
  const [p0, p1, p2] = t.points, sides = [[p1, p2, p0], [p2, p0, p1], [p0, p1, p2]] as const;
  let [b, c, a] = sides.reduce((m, s) => (Math.hypot(s[1][0] - s[0][0], s[1][1] - s[0][1]) > Math.hypot(m[1][0] - m[0][0], m[1][1] - m[0][1]) ? s : m));
  // The base runs left to right with the top corner above it once turned: up is the base's direction turned a
  // quarter anticlockwise on screen.
  const up = (from: PicturePoint, to: PicturePoint) => { const l = Math.hypot(to[0] - from[0], to[1] - from[1]); return [(to[1] - from[1]) / l, -(to[0] - from[0]) / l] as const; };
  if ((a[0] - b[0]) * up(b, c)[0] + (a[1] - b[1]) * up(b, c)[1] < 0) [b, c] = [c, b];
  const width = Math.hypot(c[0] - b[0], c[1] - b[1]), ux = (c[0] - b[0]) / width, uy = (c[1] - b[1]) / width, [nx, ny] = up(b, c);
  const left = (a[0] - b[0]) * ux + (a[1] - b[1]) * uy, height = (a[0] - b[0]) * nx + (a[1] - b[1]) * ny;
  const mx = b[0] + (ux * width) / 2 + (nx * height) / 2, my = b[1] + (uy * width) / 2 + (ny * height) / 2;
  return { x: mx - width / 2, y: my - height / 2, width, height, left, right: width - left, turn: (Math.atan2(uy, ux) * 180) / Math.PI };
}
