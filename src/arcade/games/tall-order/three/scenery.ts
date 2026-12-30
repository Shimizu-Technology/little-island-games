/**
 * The play beach's scenery fitted to each screen (order p1.27b; spec-tall-order L93). Pure but for the shore's
 * geometry: no React.
 *
 * The camera only moves straight up and down, so what a screen shows across never changes in play. An upright phone
 * shows about 0.62 H across the fruit plane, and the play envelope takes 0.52 H of it, so scenery placed for a wide
 * screen (the stand and the two nearest palms at about ±0.5 H) was never in view on the main device: for most of a
 * climb the tower stood on plain sky. Here each screen places its own:
 *
 * - **The stand** stands on the sand behind the tray's far side, deep enough (STAND_Z) that it is drawn whole on the
 *   narrowest screen, as far out as that screen shows, but never further out than it stood for a wide screen.
 * - **The first palm** stands behind the Islander's side, its crown leaning in over the tower, deep enough that its
 *   crown is drawn whole on the narrowest screen. Its crown is in view from the start until the camera has climbed
 *   about 1.8 H, so the palm tops show through the middle of a climb.
 * - **The second palm** stands behind the stand where the screen is wide enough for both crowns side by side; on a
 *   narrower one it waits just past the left edge, for the end view. The four outer palms stand where they always did.
 * - **The far scenery is hazed** toward the sky's pale (HAZE) by its depth, as distance pales a real beach. This gives
 *   the scene depth, and keeps every fruit's dark outline at least 3:1 against the palms and the stand where they stand
 *   behind the play envelope (tests/order-sky.test.ts).
 * - **The shore**: a lighter band of shallows past the foam, fading into the sea, and a low green headland on the
 *   horizon. It is laid out across the view (as the end view's beach is, StandWorld `fitEndBeach`), so it reaches both
 *   of the screen's sides on every screen and in the end view.
 *
 * Every piece is drawn whole on screen or not at all (three/edges.ts): none is ever cut into a fragment in play.
 */
import { BufferGeometry, Color, Float32BufferAttribute } from 'three';
import { drawnSpan, EDGE_MARGIN, edgeShift } from './edges';
import { depthScale, HEADLAND_ACROSS, HEADLAND_HIGH, ISLET_ACROSS, SAND_FAR, SHALLOWS_FROM, SHALLOWS_OUT } from './view';

/** A palm: where it stands (x, z), how tall its crown is (y), and how far its crown leans sideways from its foot. */
export type ScenePalm = { readonly x: number; readonly z: number; readonly top: number; readonly lean: number };
/** A piece's points as (x, z), its outline included, as built at x = 0 and its own depth. */
export type Points = readonly (readonly [number, number])[];

/** The stand's depth behind the fruit plane, and the farthest out its middle is ever drawn (H from the envelope's middle). */
export const STAND_Z = -1.8;
export const STAND_REACH = 0.5;
/**
 * The palms, nearest first. The first two are placed for each screen (`side`: which side; `reach`: the farthest out
 * the crown's middle is drawn; `from`: the least half-width, in H across the fruit plane, a screen needs to show it).
 * The other four stand where they always did (x given). Every crown is at least 1 H up (PALM_TOPS).
 */
export const SCENE_PALMS: readonly ({ readonly z: number; readonly top: number; readonly lean: number } & ({ readonly side: -1 | 1; readonly reach: number; readonly from: number } | { readonly x: number }))[] = [
  { z: -2.1, top: 1.18, lean: -0.13, side: 1, reach: 0.5, from: 0 },
  { z: -2.2, top: 1.32, lean: 0.1, side: -1, reach: 0.64, from: 0.4 },
  { x: -0.95, z: -1.3, top: 1.28, lean: -0.08 }, { x: 1.0, z: -1.4, top: 1.02, lean: 0.1 },
  { x: -1.6, z: -1.6, top: 1.12, lean: -0.15 }, { x: 1.65, z: -1.5, top: 1.24, lean: 0.12 },
];
/** Where the palms stand before any screen places them: the placed two at their farthest out (for builds with no screen yet). */
export const PALMS_AT_REST: readonly ScenePalm[] = SCENE_PALMS.map(p => ('x' in p ? { x: p.x, z: p.z, top: p.top, lean: p.lean } : { x: (p.side * p.reach) / depthScale(p.z) - p.lean, z: p.z, top: p.top, lean: p.lean }));
/** How far inside the screen's edge a placed piece's outer point is drawn, in H across the fruit plane. */
export const INSIDE = 0.012;

/** The middle of a piece's drawn span, moved `dx`. */
const drawnMiddle = (points: Points, dx: number, poseX: number) => { const [a, b] = drawnSpan(points, dx, poseX); return (a + b) / 2; };
/** The least share a step `dx` moves a drawn point across the screen: the deepest point's. */
const leastShare = (points: Points) => Math.min(...points.map(([, z]) => depthScale(z)));

/** Moves a piece until `measure` of its drawn span reaches `target` (it moves with dx, at least `share` of each step). */
function moveUntil(points: Points, poseX: number, dx: number, measure: (dx: number) => number, target: number): number {
  const share = leastShare(points);
  for (let i = 0; i < 24; i++) {
    const gap = target - measure(dx);
    if (Math.abs(gap) < 1e-7) break;
    dx += gap / share;
  }
  return dx;
}

/**
 * How far to move a piece built at x = 0 (its `points`) sideways on a screen `half` H either side of the camera's axis
 * (`poseX`), on `side` of the envelope's middle: its drawn middle `reach` out, or nearer in where the screen is
 * narrower, so it is drawn whole with its outer point INSIDE the edge. A piece too wide for the screen, or one the
 * screen is too narrow to `show`, is put just past the edge on its side instead. Never a fragment (edges.ts).
 */
export function placeAcross(points: Points, poseX: number, half: number, side: -1 | 1, reach: number, show = true): number {
  const lo = poseX - half, hi = poseX + half;
  const [a0, b0] = drawnSpan(points, 0, poseX);
  const out = () => side < 0
    ? moveUntil(points, poseX, 0, dx => drawnSpan(points, dx, poseX)[1], lo - EDGE_MARGIN)
    : moveUntil(points, poseX, 0, dx => drawnSpan(points, dx, poseX)[0], hi + EDGE_MARGIN);
  if (!show || b0 - a0 > hi - lo - 2 * INSIDE) return out();
  let dx = moveUntil(points, poseX, 0, d => drawnMiddle(points, d, poseX), side * reach);
  const [a, b] = drawnSpan(points, dx, poseX);
  if (side > 0 && b > hi - INSIDE) dx = moveUntil(points, poseX, dx, d => drawnSpan(points, d, poseX)[1], hi - INSIDE);
  if (side < 0 && a < lo + INSIDE) dx = moveUntil(points, poseX, dx, d => drawnSpan(points, d, poseX)[0], lo + INSIDE);
  // Whole by now; edgeShift only ever moves a piece that is still cut.
  return dx + edgeShift(points.map(([x, z]) => [x + dx, z] as const), poseX, half, side);
}

/** The pale the far scenery is hazed toward, under every sky (the sky's own tint is laid over it with the scenery's). */
export const HAZE = '#E4F2F0';
/** How much a piece `z` behind the fruit plane is hazed: none near the fruit, up to HAZE_MOST far back. */
export const HAZE_MOST = 0.55;
export const hazeAt = (z: number) => Math.max(0, Math.min(HAZE_MOST, (-z - 0.9) * 0.42));

const hazeColour = new Color(), mixed = new Color();
/** Hazes a geometry's vertex colours toward HAZE by `amount`, in place, and returns it. */
export function hazed(g: BufferGeometry, amount: number): BufferGeometry {
  if (amount <= 0) return g;
  const c = g.getAttribute('color');
  hazeColour.set(HAZE);
  for (let i = 0; i < c.count; i++) {
    mixed.setRGB(c.getX(i), c.getY(i), c.getZ(i)).lerp(hazeColour, amount);
    c.setXYZ(i, mixed.r, mixed.g, mixed.b);
  }
  c.needsUpdate = true;
  return g;
}

/** The shallows' colour by the foam and the sea's own (pieces.ts, sandGeometry); where they lie is view.ts's. */
export const SHALLOWS = '#8AD4D2', SEA = '#4FB3C9';
/** The shallows lie just over the sea (which lies 0.001 over the sand). */
export const SHALLOWS_LIFT = 0.0025;
/** The headland's greens, its foot and its top; its height and place are view.ts's. */
export const HEADLAND = '#86BE8E', HEADLAND_TOP = '#A9D3A6';

/**
 * The shore as a template across the view (as pieces.ts `endBeachTemplate`): each vertex holds where it sits across
 * the view (u), its height over the sand and its depth as built. StandWorld fits it to the camera's view with
 * `fitEndBeach`, in play and in the end view alike. One flat-coloured geometry: one draw.
 */
export function shoreTemplate(): BufferGeometry {
  const pos: number[] = [], col: number[] = [], c = new Color();
  const tri = (v: readonly (readonly [number, number, number, string])[]) => { for (const [x, y, z, colour] of v) { pos.push(x, y, z); c.set(colour); col.push(c.r, c.g, c.b); } };
  // The shallows: rows from the foam out, each a little nearer the sea's colour.
  const rows = 6, across = 16, near = new Color(SHALLOWS), far = new Color(SEA);
  const tone = (k: number) => `#${near.clone().lerp(far, k / rows).getHexString()}`;
  for (let r = 0; r < rows; r++) {
    const z0 = SHALLOWS_FROM - (SHALLOWS_OUT * r) / rows, z1 = SHALLOWS_FROM - (SHALLOWS_OUT * (r + 1)) / rows, c0 = tone(r), c1 = tone(r + 1);
    for (let i = 0; i < across; i++) {
      const u0 = -0.5 + i / across, u1 = -0.5 + (i + 1) / across;
      // Facing up: seen from above, (u0, z0) → (u1, z0) → (u1, z1) runs anticlockwise.
      tri([[u0, SHALLOWS_LIFT, z0, c0], [u1, SHALLOWS_LIFT, z0, c0], [u1, SHALLOWS_LIFT, z1, c1]]);
      tri([[u0, SHALLOWS_LIFT, z0, c0], [u1, SHALLOWS_LIFT, z1, c1], [u0, SHALLOWS_LIFT, z1, c1]]);
    }
  }
  // The headland and the islet: low rounded hills standing on the sea's far edge, facing the beach.
  const hills = (from: number, to: number, high: number, steps: number) => {
    const z = SAND_FAR + 0.01, h = (u: number) => {
      const t = (u - from) / (to - from);
      // Two soft humps, highest a third of the way along, rounding down to the sea at both ends.
      return high * Math.sin(Math.PI * t) ** 0.7 * (0.78 + 0.22 * Math.sin(Math.PI * 3 * t + 0.6));
    };
    for (let i = 0; i < steps; i++) {
      const u0 = from + ((to - from) * i) / steps, u1 = from + ((to - from) * (i + 1)) / steps, h0 = h(u0), h1 = h(u1);
      tri([[u0, 0, z, HEADLAND], [u1, 0, z, HEADLAND], [u1, h1, z, HEADLAND_TOP]]);
      tri([[u0, 0, z, HEADLAND], [u1, h1, z, HEADLAND_TOP], [u0, h0, z, HEADLAND_TOP]]);
    }
  };
  hills(HEADLAND_ACROSS[0], HEADLAND_ACROSS[1], HEADLAND_HIGH, 24);
  hills(ISLET_ACROSS[0], ISLET_ACROSS[1], HEADLAND_HIGH * 0.4, 8);
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}
