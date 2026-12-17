/**
 * The pieces only one world has (spec: "What makes each world different"), and the glows that light
 * the night. Solids are whole and outlined in ink; everything else here stands outside the nine
 * columns a child hops on, lies flat on the ground, or is light.
 */
import { BufferGeometry, Color, Float32BufferAttribute } from 'three';
import { ball, box, cone, cyl, merge } from '../../../kit3d/paint';

type V3 = [number, number, number];

/** A round bar from `a` to `b`. */
function limb(a: V3, b: V3, r0: number, r1: number, color: string, seg = 4): BufferGeometry {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], len = Math.hypot(dx, dy, dz),
    tilt = Math.acos(dy / len), turn = Math.atan2(dx, dz);
  return cyl(r1, r0, len, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], color, seg, [tilt, turn, 0]);
}

/** One flat triangle seen from both sides. */
function flag(a: V3, b: V3, c: V3, color: string): BufferGeometry {
  const g = new BufferGeometry(), col = new Color(color);
  g.setAttribute('position', new Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...b], 3));
  g.setAttribute('color', new Float32BufferAttribute(Array.from({ length: 6 }, () => [col.r, col.g, col.b]).flat(), 3));
  g.computeVertexNormals();
  return g;
}

/**
 * Mangrove Channels' solid square: arched prop roots under a thick crown. The roots reach almost to
 * the edges of the square, so a row of them reads as one wall with two clear ways through.
 */
export function mangroveClump(): BufferGeometry {
  const parts: BufferGeometry[] = [cyl(0.07, 0.1, 0.34, [0, 0.53, 0], '#7A4B35', 5)];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3, c = Math.cos(a), s = Math.sin(a), tint = i % 2 ? '#8A563C' : '#9C6648';
    parts.push(limb([c * 0.03, 0.46, s * 0.03], [c * 0.3, 0.42, s * 0.3], 0.05, 0.048, tint));
    parts.push(limb([c * 0.29, 0.44, s * 0.29], [c * 0.44, -0.02, s * 0.44], 0.048, 0.036, tint));
  }
  parts.push(
    ball(0.36, [0, 0.74, 0], '#1F7A4A', 6, [1.34, 0.72, 1.28]),
    ball(0.27, [-0.19, 0.89, 0.1], '#2F9A58', 5, [1.15, 0.72, 1.1]),
    ball(0.25, [0.2, 0.91, -0.08], '#46B268', 5, [1.12, 0.7, 1.08]),
    box(0.035, 0.17, 0.035, [0.2, 0.56, 0.27], '#C7D65A'),
    box(0.035, 0.15, 0.035, [-0.25, 0.58, 0.22], '#C7D65A'),
  );
  return merge(parts);
}

/** A taller mangrove for the shaded banks beside the channels. */
export function mangroveTree(): BufferGeometry {
  const parts: BufferGeometry[] = [limb([0, 0.42, 0], [0.04, 1.02, 0], 0.11, 0.07, '#6A4030', 5)];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    parts.push(limb([c * 0.03, 0.62, s * 0.03], [c * 0.42, -0.02, s * 0.42], 0.055, 0.035, '#7A4B35'));
  }
  parts.push(
    ball(0.42, [0, 1.16, 0], '#175E3E', 6, [1.16, 0.62, 1.12]),
    ball(0.3, [-0.1, 1.36, 0.04], '#237A4C', 5, [1.15, 0.6, 1.1]),
  );
  return merge(parts);
}

/** Canoe Lagoon: an outrigger at its mooring, sail up. It floats with its waterline at y = 0. */
export function mooredOutrigger(): BufferGeometry {
  return merge([
    box(1.9, 0.2, 0.34, [0, 0.1, -0.16], '#B4542F'),
    box(1.94, 0.05, 0.37, [0, 0.21, -0.16], '#FFF2D6'),
    cone(0.17, 0.42, [1.14, 0.16, -0.16], '#B4542F', 4, [0, 0, -Math.PI / 2 + 0.2]),
    cone(0.17, 0.42, [-1.14, 0.16, -0.16], '#B4542F', 4, [0, 0, Math.PI / 2 - 0.2]),
    box(0.06, 0.05, 0.6, [-0.45, 0.23, 0.12], '#7A4E2E'),
    box(0.06, 0.05, 0.6, [0.45, 0.23, 0.12], '#7A4E2E'),
    cyl(0.06, 0.06, 1.5, [0, 0.06, 0.36], '#E3B468', 5, [0, 0, Math.PI / 2]),
    limb([0.1, 0.2, -0.16], [-0.06, 1.52, -0.16], 0.035, 0.025, '#7A4E2E'),
    limb([0.86, 0.34, -0.15], [-0.5, 1.62, -0.15], 0.025, 0.02, '#D9A75E'),
    flag([0.86, 0.34, -0.14], [-0.5, 1.62, -0.14], [-0.62, 0.42, -0.14], '#FFF6DF'),
    flag([0.3, 0.385, -0.12], [-0.09, 1.23, -0.12], [-0.56, 0.86, -0.12], '#F0654F'),
    // Foam where the hull and the float meet the water.
    box(2.0, 0.02, 0.46, [0, 0.0, -0.16], '#E9FFFA'),
  ]);
}

/** Canoe Lagoon: a head of reef coral breaking the water, out past every log and canoe. */
export function coralHead(): BufferGeometry {
  return merge([
    ball(0.3, [-0.1, 0.06, 0], '#F0809A', 5, [1.2, 0.62, 1.05]),
    ball(0.2, [0.22, 0.05, 0.14], '#FFB056', 5, [1.1, 0.7, 1]),
    cone(0.07, 0.3, [0.16, 0.16, -0.16], '#A678D8', 4, [0.2, 0, -0.25]),
    cone(0.06, 0.26, [0.05, 0.16, -0.22], '#B98AE4', 4, [-0.1, 0, 0.2]),
  ]);
}

/** Moonlit Tide: a lantern post for the edge of the sand. Its flame is `lanternFlame`. */
export function lanternPost(): BufferGeometry {
  return merge([
    cyl(0.13, 0.16, 0.1, [0, 0.05, 0], '#7E8496', 6),
    cyl(0.04, 0.05, 1.0, [0, 0.56, 0], '#4A3A34', 5),
    box(0.26, 0.04, 0.26, [0, 1.04, 0], '#3A2E2B'),
    box(0.035, 0.28, 0.035, [-0.11, 1.18, -0.11], '#3A2E2B'),
    box(0.035, 0.28, 0.035, [0.11, 1.18, 0.11], '#3A2E2B'),
    box(0.035, 0.28, 0.035, [-0.11, 1.18, 0.11], '#3A2E2B'),
    box(0.035, 0.28, 0.035, [0.11, 1.18, -0.11], '#3A2E2B'),
    cone(0.24, 0.18, [0, 1.41, 0], '#5A443C', 4, [0, Math.PI / 4, 0]),
  ]);
}
export const lanternFlame = () => merge([box(0.18, 0.25, 0.18, [0, 1.19, 0], '#FFD873'), box(0.1, 0.14, 0.2, [0, 1.17, 0], '#FFF6CF')]);

/** Rainy Coast: a roadside shelter with a bench and a red umbrella left open beside it. */
export function rainShelter(): BufferGeometry {
  return merge([
    ...[-0.78, 0.5].flatMap((x) => [-0.27, 0.27].map((z) => box(0.07, 1.0, 0.07, [x, 0.5, z], '#6E5140'))),
    box(1.28, 0.6, 0.05, [-0.14, 0.6, -0.28], '#5E93A0'),
    box(1.1, 0.07, 0.24, [-0.14, 0.32, -0.12], '#C88B54'),
    box(1.62, 0.09, 0.44, [-0.14, 1.08, 0.18], '#F0B33F', [0.34, 0, 0]),
    box(1.62, 0.09, 0.44, [-0.14, 1.08, -0.18], '#DE9C2C', [-0.34, 0, 0]),
    // The umbrella rests on the ground, handle up the bank.
    cone(0.36, 0.22, [0.92, 0.33, 0.12], '#E4483F', 8, [0.5, 0, -0.25]),
    cone(0.2, 0.125, [0.935, 0.405, 0.165], '#FFF1DC', 8, [0.5, 0, -0.25]),
    limb([0.9, 0.3, 0.08], [0.78, 0.02, -0.12], 0.02, 0.02, '#4A3A34'),
  ]);
}

/** Sunrise Sandbar: white terns. `wings` up for the ones that hover over the bar's ends. */
export function seaBird(wings: boolean): BufferGeometry {
  const parts = [
    ball(0.15, [0, 0.26, 0], '#FFFDF6', 6, [1.5, 0.86, 0.86]),
    ball(0.1, [0.2, 0.4, 0], '#FFFDF6', 6),
    ball(0.085, [0.195, 0.455, 0], '#2C2A33', 5, [1.12, 0.6, 1.08]),
    cone(0.035, 0.16, [0.34, 0.385, 0], '#FF8A2B', 4, [0, 0, -Math.PI / 2]),
    cone(0.07, 0.24, [-0.29, 0.28, 0], '#E7EBF0', 4, [0, 0, Math.PI / 2]),
  ];
  if (wings)
    for (const s of [-1, 1]) {
      parts.push(box(0.2, 0.03, 0.34, [0.0, 0.37, s * 0.26], '#F4F6F8', [s * -0.42, 0, 0]));
      parts.push(box(0.15, 0.025, 0.32, [-0.06, 0.45, s * 0.55], '#B9C4D0', [s * 0.12, s * 0.25, 0]));
    }
  else
    parts.push(
      box(0.36, 0.05, 0.07, [-0.07, 0.31, 0.11], '#C3CDD8', [0, 0, 0.1]),
      box(0.36, 0.05, 0.07, [-0.07, 0.31, -0.11], '#C3CDD8', [0, 0, 0.1]),
      box(0.025, 0.16, 0.025, [0.02, 0.08, 0.05], '#FF8A2B'),
      box(0.025, 0.16, 0.025, [0.02, 0.08, -0.05], '#FF8A2B'),
    );
  return merge(parts);
}

// --- Light ---------------------------------------------------------------------------------------

/** Headlights, tail lights and cabin windows, laid just outside each vehicle's own (direction +x). */
export const carLamps = () =>
  merge([
    box(0.05, 0.11, 0.15, [0.9, 0.32, -0.23], '#FFF9D6'),
    box(0.05, 0.11, 0.15, [0.9, 0.32, 0.23], '#FFF9D6'),
    box(0.03, 0.1, 0.15, [-0.885, 0.32, -0.24], '#FF4B3E'),
    box(0.03, 0.1, 0.15, [-0.885, 0.32, 0.24], '#FF4B3E'),
    box(0.26, 0.15, 0.68, [-0.32, 0.6, 0], '#FFDF8C'),
    box(0.26, 0.15, 0.68, [0.12, 0.6, 0], '#FFDF8C'),
  ]);
export const busLamps = () =>
  merge([
    box(0.05, 0.13, 0.16, [1.43, 0.36, -0.26], '#FFF9D6'),
    box(0.05, 0.13, 0.16, [1.43, 0.36, 0.26], '#FFF9D6'),
    box(0.03, 0.13, 0.13, [-1.415, 0.36, -0.28], '#FF4B3E'),
    box(0.03, 0.13, 0.13, [-1.415, 0.36, 0.28], '#FF4B3E'),
    ...[-0.92, -0.32, 0.28, 0.88].map((x) => box(0.42, 0.24, 0.82, [x, 0.84, 0], '#FFDF8C')),
    box(0.035, 0.05, 0.42, [1.405, 1.03, 0], '#FFE9A0'),
  ]);
/** Warm light in every window bay of a tram `cars` cars long, and the lamp on its nose. */
export function tramLamps(cars: 1 | 3): BufferGeometry {
  const nose = cars === 3 ? 4.39 : 1.39,
    parts = [cyl(0.12, 0.12, 0.06, [nose + 0.03, 0.42, 0], '#FFF9D6', 6, [0, 0, Math.PI / 2]), box(0.04, 0.22, 0.54, [nose + 0.035, 0.79, 0], '#FFDF8C')];
  for (const c of cars === 3 ? [-3, 0, 3] : [0])
    for (const x of [-0.82, 0, 0.82]) for (const z of [-0.335, 0.335]) parts.push(box(0.66, 0.2, 0.02, [c + x, 0.84, z], '#FFD77A'));
  return merge(parts);
}

/** Adds an alpha to each colour, so light can fade out at its edge. */
function fading(verts: readonly { at: V3; alpha: number }[], color: string): BufferGeometry {
  const g = new BufferGeometry(), c = new Color(color);
  g.setAttribute('position', new Float32BufferAttribute(verts.flatMap((v) => v.at), 3));
  g.setAttribute('color', new Float32BufferAttribute(verts.flatMap((v) => [c.r, c.g, c.b, v.alpha]), 4));
  return g;
}
/** A pool of light on the ground, radius 1, brightest in the middle. */
export function lightPool(color: string, alpha: number, seg = 14): BufferGeometry {
  const rings = [{ r: 0, a: alpha }, { r: 0.45, a: alpha * 0.62 }, { r: 1, a: 0 }],
    at = (i: number, k: number) => ({ at: [Math.cos((i / seg) * Math.PI * 2) * rings[k].r, 0, -Math.sin((i / seg) * Math.PI * 2) * rings[k].r] as V3, alpha: rings[k].a }),
    verts = [];
  for (let i = 0; i < seg; i++) verts.push(at(i, 0), at(i, 1), at(i + 1, 1), at(i, 1), at(i, 2), at(i + 1, 2), at(i, 1), at(i + 1, 2), at(i + 1, 1));
  return fading(verts, color);
}
/** Headlight beams on the road, from the bumper at x = 0 out to x = 1.5. */
export function headlightBeam(): BufferGeometry {
  const verts: { at: V3; alpha: number }[] = [];
  const v = (x: number, z: number, alpha: number) => ({ at: [x, 0, z] as V3, alpha });
  for (const z of [-0.23, 0.23])
    verts.push(v(0, z + 0.07, 0.6), v(1.5, z + 0.2, 0), v(1.5, z - 0.2, 0), v(0, z + 0.07, 0.6), v(1.5, z - 0.2, 0), v(0, z - 0.07, 0.6));
  return fading(verts, '#FFE7A0');
}
/** The moon in the water: a bright disc, its halo, and the broken light below it. It lies just above the lagoon and under the land. */
export function moonOnWater(): BufferGeometry {
  const disc: { at: V3; alpha: number }[] = [], seg = 20;
  for (let i = 0; i < seg; i++) {
    const a = (i / seg) * Math.PI * 2, b = ((i + 1) / seg) * Math.PI * 2;
    disc.push({ at: [0, 0.004, 0], alpha: 0.95 }, { at: [Math.cos(a) * 0.95, 0.004, -Math.sin(a) * 0.95], alpha: 0.9 }, { at: [Math.cos(b) * 0.95, 0.004, -Math.sin(b) * 0.95], alpha: 0.9 });
  }
  const glints = [1.35, 1.75, 2.2, 2.7, 3.25].flatMap((z, i) => {
    const w = 0.85 - i * 0.12, x = (i % 2 ? 0.16 : -0.14), d = 0.07;
    return [[-w, d], [w, d], [w, -d], [-w, d], [w, -d], [-w, -d]].map(([dx, dz]) => ({ at: [x + dx, 0.004, z + dz] as V3, alpha: 0.6 - i * 0.09 }));
  });
  return merge([lightPool('#CFE4FF', 0.5, 20).scale(3.6, 1, 3.6), fading(disc, '#FFF9E2'), fading(glints, '#E6F1FF')]);
}

/** Rain as drawn: streaks in the camera's own plane that repeat every `RAIN_PERIOD` up the screen. */
export const RAIN_PERIOD = 4;
export const RAIN_WIDTH = 20;
export const RAIN_HEIGHT = 18;
const STREAK = { width: 0.026, length: 0.52, lean: 0.13, perTile: 64 } as const;
/** Share of the screen the streaks cover: so little that nothing is ever hidden behind them. */
export const RAIN_COVER = (STREAK.perTile * STREAK.width * STREAK.length) / (RAIN_WIDTH * RAIN_PERIOD);
export function rainStreaks(): BufferGeometry {
  const verts: { at: V3; alpha: number }[] = [];
  for (let tile = 0; tile * RAIN_PERIOD < RAIN_HEIGHT; tile++)
    for (let i = 0; i < STREAK.perTile; i++) {
      // Spread evenly: one streak to each slot across, at a height that steps by the golden ratio.
      const x = ((i + 0.5) / STREAK.perTile - 0.5) * RAIN_WIDTH,
        y = (((i * 0.618034) % 1) + tile) * RAIN_PERIOD - RAIN_HEIGHT / 2,
        w = STREAK.width / 2, top = 0.1 + ((i * 7) % 5) * 0.03, bottom = 0.5 + ((i * 7) % 5) * 0.06,
        a = { at: [x - w, y, 0] as V3, alpha: bottom }, b = { at: [x + w, y, 0] as V3, alpha: bottom },
        c = { at: [x + w + STREAK.lean, y + STREAK.length, 0] as V3, alpha: top }, d = { at: [x - w + STREAK.lean, y + STREAK.length, 0] as V3, alpha: top };
      verts.push(a, b, c, a, c, d);
    }
  return fading(verts, '#F1F8FF');
}
/**
 * Rainy Coast's puddles: one wet patch on each row of road, sand or grass, and one to each side of the
 * playfield. They are quiet, with a soft uneven edge, and each row's lies at least three squares along
 * from the row before, so they never line up like stepping stones.
 */
export const PUDDLE_ALPHA = 0.42;
export const PUDDLES_PER_ROW = 3;
export type Puddle = { x: number; z: number; size: number };
/** Puddle `i` of a row, written into `out`: 0 is the one on the nine columns. */
export function puddleAt(row: number, i: number, out: Puddle): Puddle {
  const along = (((row * 0.618034) % 1) + 1) % 1;
  out.x = i === 0 ? along * 8 - 4 : (i === 1 ? -1 : 1) * (5.6 + ((along * 7 + i * 0.4) % 1) * 4);
  out.z = (((Math.abs(row) * 5 + i * 3) % 5) - 2) * 0.05;
  out.size = 0.44 + ((Math.abs(row) * 3 + i) % 4) * 0.05;
  return out;
}
/** A wet patch: its middle about a square wide at size 0.5, fading to nothing at the edge. */
export function puddle(color: string, seg = 16): BufferGeometry {
  const verts: { at: V3; alpha: number }[] = [],
    p = (i: number, r: number, alpha: number) => {
      const a = (i / seg) * Math.PI * 2, uneven = 1 + 0.16 * Math.sin(2 * a + 0.7) + 0.12 * Math.sin(3 * a + 2.1);
      return { at: [Math.cos(a) * r * uneven, 0, -Math.sin(a) * r * uneven * 0.5] as V3, alpha };
    };
  for (let i = 0; i < seg; i++) {
    const a = p(i, 0.76, PUDDLE_ALPHA), b = p(i + 1, 0.76, PUDDLE_ALPHA), c = p(i + 1, 1, 0), d = p(i, 1, 0);
    verts.push({ at: [0, 0, 0], alpha: PUDDLE_ALPHA }, a, b, a, d, c, a, c, b);
  }
  return fading(verts, color);
}
export const RING = { color: '#DCE9F2', alpha: 0.15 } as const;
/** A ring where a drop lands in a puddle, radius 1. */
export function puddleRing(seg = 12): BufferGeometry {
  const verts: { at: V3; alpha: number }[] = [],
    p = (i: number, r: number) => ({ at: [Math.cos((i / seg) * Math.PI * 2) * r, 0, -Math.sin((i / seg) * Math.PI * 2) * r] as V3, alpha: RING.alpha });
  for (let i = 0; i < seg; i++) verts.push(p(i, 0.78), p(i, 1), p(i + 1, 1), p(i, 0.78), p(i + 1, 1), p(i + 1, 0.78));
  return fading(verts, RING.color);
}
