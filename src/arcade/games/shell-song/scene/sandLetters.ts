import { BufferGeometry, Float32BufferAttribute } from 'three';
import { hexRgb, SIN_PITCH } from './shells3d';

type Point = readonly [number, number];
type Stroke = readonly Point[];

// Lowercase strokes on a grid. The baseline is y=0, x-height is y=6 and ascenders reach y=9.
const LETTERS: Readonly<Record<string, readonly Stroke[]>> = {
  a: [[[6, 5], [4, 6], [2, 6], [1, 5], [0, 3], [1, 1], [2, 0], [4, 0], [6, 2]], [[6, 6], [6, 0]]],
  b: [[[0, 9], [0, 0]], [[0, 4], [2, 6], [4, 6], [6, 5], [7, 3], [6, 1], [4, 0], [2, 0], [0, 2]]],
  c: [[[6, 5], [4, 6], [2, 6], [0, 4], [0, 2], [2, 0], [4, 0], [6, 1]]],
  d: [[[6, 9], [6, 0]], [[6, 5], [4, 6], [2, 6], [0, 4], [0, 2], [2, 0], [4, 0], [6, 2]]],
  e: [[[0, 3], [6, 3], [6, 4], [5, 6], [2, 6], [0, 4], [0, 2], [2, 0], [5, 0], [6, 1]]],
  f: [[[2, 0], [2, 7], [3, 9], [5, 9]], [[0, 6], [5, 6]]],
  g: [[[6, 5], [4, 6], [2, 6], [0, 4], [0, 2], [2, 0], [4, 0], [6, 2]], [[6, 6], [6, -1], [5, -2], [2, -2], [0, -1]]],
  h: [[[0, 9], [0, 0]], [[0, 4], [2, 6], [4, 6], [6, 4], [6, 0]]],
  i: [[[3, 6], [3, 0]], [[3, 9]]],
  j: [[[4, 6], [4, 0], [3, -2], [1, -2]], [[4, 9]]],
  k: [[[0, 9], [0, 0]], [[6, 6], [1, 3], [6, 0]]],
  l: [[[3, 9], [3, 0]]],
  m: [[[0, 0], [0, 6]], [[0, 4], [1, 6], [3, 6], [4, 4], [4, 0]], [[4, 4], [5, 6], [7, 6], [8, 4], [8, 0]]],
  n: [[[0, 0], [0, 6]], [[0, 4], [2, 6], [4, 6], [6, 4], [6, 0]]],
  o: [[[2, 0], [0, 2], [0, 4], [2, 6], [4, 6], [6, 4], [6, 2], [4, 0], [2, 0]]],
  p: [[[0, -2], [0, 6]], [[0, 4], [2, 6], [4, 6], [6, 4], [6, 2], [4, 0], [2, 0], [0, 2]]],
  q: [[[6, -2], [6, 6]], [[6, 4], [4, 6], [2, 6], [0, 4], [0, 2], [2, 0], [4, 0], [6, 2]]],
  r: [[[1, 0], [1, 6]], [[1, 3], [2, 5], [4, 6], [5, 6]]],
  s: [[[6, 5], [4, 6], [2, 6], [0, 5], [1, 4], [5, 2], [6, 1], [4, 0], [2, 0], [0, 1]]],
  t: [[[3, 9], [3, 2], [4, 0], [6, 0]], [[0, 6], [6, 6]]],
  u: [[[0, 6], [0, 2], [2, 0], [4, 0], [6, 2]], [[6, 6], [6, 0]]],
  v: [[[0, 6], [3, 0], [6, 6]]],
  w: [[[0, 6], [2, 0], [4, 4], [6, 0], [8, 6]]],
  x: [[[0, 6], [6, 0]], [[6, 6], [0, 0]]],
  y: [[[0, 6], [3, 0]], [[6, 6], [2, -2]]],
  z: [[[0, 6], [6, 6], [0, 0], [6, 0]]],
};

const STROKE_RADIUS = 0.059;
const letterY = (up: number) => (up - 3.5) / 14;

/** The top of each unit-size letter, including the round ends of its ridge. */
export function sandLetterTops(ridge: number): Readonly<Record<string, number>> {
  return Object.fromEntries(Object.entries(LETTERS).map(([letter, strokes]) => [
    letter, Math.max(...strokes.flatMap(stroke => stroke.map(([, up]) => letterY(up)))) + STROKE_RADIUS * ridge,
  ]));
}

/** A round-ended letter groove, projected into the same sand plane as the other shell marks. */
export function sandLetterGeometry(letter: string, size: number, y: number, colour: string, grow: number): BufferGeometry {
  const positions: number[] = [], normals: number[] = [], colours: number[] = [];
  const rgb = hexRgb(colour);
  const radius = size * STROKE_RADIUS * grow;
  const vertex = ([x, up]: Point) => {
    positions.push(x, y, -up / SIN_PITCH);
    normals.push(0, 1, 0);
    colours.push(...rgb);
  };
  const offset = ([x, up]: Point, dx: number, dy: number): Point => [x + dx, up + dy];
  for (const stroke of LETTERS[letter] ?? []) {
    const points = stroke.map(([x, up]): Point => [(x - 3.5) * size / 12, letterY(up) * size]);
    points.forEach((p, i) => {
      // The discs cover the joins as well as the endpoints and dots.
      for (let j = 0; j < 8; j++) {
        const a = j * Math.PI / 4, b = (j + 1) * Math.PI / 4;
        vertex(p);
        vertex(offset(p, radius * Math.cos(a), radius * Math.sin(a)));
        vertex(offset(p, radius * Math.cos(b), radius * Math.sin(b)));
      }
      const q = points[i + 1];
      if (!q) return;
      const dx = q[0] - p[0], dy = q[1] - p[1], scale = radius / Math.hypot(dx, dy);
      const a = offset(p, dy * scale, -dx * scale), b = offset(q, dy * scale, -dx * scale);
      const c = offset(q, -dy * scale, dx * scale), d = offset(p, -dy * scale, dx * scale);
      [a, b, c, a, c, d].forEach(vertex);
    });
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(positions, 3));
  g.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  g.setAttribute('color', new Float32BufferAttribute(colours, 3));
  return g;
}
