/**
 * Tavi the Mariana fruit bat in the forest (spec: Tavi; p2.09, issue #193). He flies a little behind
 * and above the Islander, his centre more than a glider length from theirs, and never touches them. He
 * moves aside so he never covers the next opening, its golden fruit or a trail the child can still
 * collect, nor, in Number Canopy, an answer ring, on every screen size. He can't be hit and changes nothing in the game: he only reads the
 * frame he is given, and the rules never see him. He wears no hat.
 *
 * Where he sits: a place around the Islander, given as an angle from straight above them, turning
 * back behind them (0 above, 90 straight behind, 180 below), and a distance. His home is a little
 * behind and above them: up to 32 degrees back on the circle, less where the screen shows less behind
 * the Islander (a tall phone), and high enough to clear them; below, mirrored, when the Islander flies
 * too high for him to fit above. When his home would
 * cover something, or the Islander, he takes the nearest place that covers nothing, keeping to the
 * screen when he can; he moves round the back of the circle, never across the Islander, and a place
 * that would cover something is never drawn. Far straight behind is always clear, because everything
 * he must not cover lies at or ahead of the Islander's back edge.
 *
 * Number Canopy's three rings stand one above another, a wall the whole playfield high. On a tall phone the
 * screen shows too little behind the Islander for him to wait behind it while they fly through, so there he
 * hops ahead of the wall instead, keeping to the screen and clear of every ring, and comes back behind once
 * the Islander is through (#195). Where the screen shows more behind them he waits behind, as before.
 */
import { ExtrudeGeometry, Group, Shape, type BufferGeometry } from 'three';
import { ball, cone, merge, outlined, paint, type SceneMaterials } from '../../../kit3d/paint';
import type { FlightCompanionExtra, FlightCompanionSlot, FlightNextOpening } from './companion';
import type { FlightFruitData } from './frame';
import { RING_OUTER_H, type FlightRingsExtra } from './rings';
import { TAVI_COLOURS as C } from './taviLook';
import { ISLANDER_OVAL_W, WORLD_H } from './view';

/** One glider length (world units): the woven leaf, tip to tail, ink included (tests/flight-tavi.test.ts measures it). */
export const GLIDER_LENGTH = 2.12;
/** Tavi's drawn size: about half the glider's length, wing tip to wing tip. */
export const TAVI_SIZE = 0.8;
/** Tavi's home distance from the Islander's drawn centre (world units): more than a glider length, bob and all. */
export const TAVI_RADIUS = 2.4;
/**
 * Further places he may take to keep clear (world units added to the radius). The last reaches behind
 * Number Canopy's rings while the Islander flies through them: 0.3 for the Islander's back edge, a
 * ring's 3 across and Tavi's own 0.74, so 4.04 behind.
 */
const FURTHER = [0, 0.5, 1, 1.5, 2] as const;
/** Every part of Tavi, flapping, bobbing aside, and cheering, stays within this square around his centre. */
export const TAVI_REACH = 0.62;
/** Behind the rider's plane, so trunks, fruit and the Islander always draw in front of him. */
export const TAVI_Z = -0.6;
/** His home angle at most (degrees from straight above, turning back), and the least he ever takes. */
export const TAVI_ABOVE_DEG = 32;
const LEAST_DEG = 8;
/** Room kept clear of the playfield's top and bottom, and of the screen's left edge (world units). */
const EDGE_ROOM = 0.1;
/** Room kept between Tavi and anything he must not cover (world units): his bob is inside it. */
export const TAVI_CLEARANCE = 0.12;
/**
 * The Islander and their glider as drawn, around the drawn centre (world units), ink, nose turns and
 * wobble included, measured across every look a child can choose (tests/flight-tavi.test.ts).
 */
export const RIDER_BOX = { back: 1.45, front: 1.5, below: 1.05, above: 1.62 } as const;
/** A Number Canopy ring as drawn, from its centre (world units): rim, ink and its grow, glow and pop included. */
const RING_REACH = 1.5 * RING_OUTER_H * WORLD_H;
/** A cheer lasts this long (seconds). */
export const CHEER_SECONDS = 0.9;

/** A rectangle in world units (x along the flight, y up). */
export type TaviBox = { minX: number; maxX: number; minY: number; maxY: number };
/** A place on the circle: angle (degrees from straight above, turning back) and distance (world units). */
export type TaviPlace = { deg: number; r: number };

const rad = (deg: number) => (deg * Math.PI) / 180;
/** Tavi's centre for a place on the circle around the Islander's drawn centre (world units). */
export function taviCentre(riderX: number, riderY: number, deg: number, out: { x: number; y: number } = { x: 0, y: 0 }, r: number = TAVI_RADIUS) {
  out.x = riderX - r * Math.sin(rad(deg));
  out.y = riderY + r * Math.cos(rad(deg));
  return out;
}

/** Fills `out[i]`, making it only the first time: this runs every frame. */
function put(out: TaviBox[], i: number, minX: number, maxX: number, minY: number, maxY: number): void {
  const b = out[i] ?? (out[i] = { minX: 0, maxX: 0, minY: 0, maxY: 0 });
  b.minX = minX;
  b.maxX = maxX;
  b.minY = minY;
  b.maxY = maxY;
}

/**
 * What Tavi must never cover, in world units: the Islander and glider, the next opening (its whole
 * height, tree width wide), its golden fruit, every fruit still to collect, at or ahead of the
 * Islander's back edge, and Number Canopy's answer rings until the Islander has flown past them.
 * Fruit and rings already behind the Islander's back edge are done with and aren't listed.
 * `riderFlightX` is the rules' x (H); `riderX`, `riderY` the drawn centre (world). `out` is filled and returned.
 */
export function taviKeepOut(
  next: FlightNextOpening | null | undefined,
  fruit: readonly FlightFruitData[],
  riderFlightX: number,
  riderX: number,
  riderY: number,
  out: TaviBox[],
  rings?: FlightRingsExtra | null,
): TaviBox[] {
  let n = 0;
  put(out, n++, riderX - RIDER_BOX.back, riderX + RIDER_BOX.front, riderY - RIDER_BOX.below, riderY + RIDER_BOX.above);
  if (next) {
    const half = next.width * 0.5 * WORLD_H,
      x = next.x * WORLD_H;
    put(out, n++, x - half, x + half, (next.openingY - next.openingHeight / 2) * WORLD_H, (next.openingY + next.openingHeight / 2) * WORLD_H);
  }
  const back = riderFlightX - ISLANDER_OVAL_W / 2;
  for (const f of fruit) {
    if (f.taken || f.fading || f.x < back) continue;
    // A drawn fruit, ink and bob included, fits in this square (the golden mango is the larger).
    const r = f.kind === 'golden' ? 0.4 : 0.3;
    put(out, n++, f.x * WORLD_H - r, f.x * WORLD_H + r, f.y * WORLD_H - r, f.y * WORLD_H + r);
  }
  if (rings && rings.x * WORLD_H + RING_REACH >= back * WORLD_H) for (const h of rings.heights) put(out, n++, rings.x * WORLD_H - RING_REACH, rings.x * WORLD_H + RING_REACH, h * WORLD_H - RING_REACH, h * WORLD_H + RING_REACH);
  out.length = n;
  return out;
}

/** True when Tavi centred at (x, y) covers none of `keepOut`. */
export function taviClear(x: number, y: number, keepOut: readonly TaviBox[]): boolean {
  const r = TAVI_REACH + TAVI_CLEARANCE;
  for (const b of keepOut) if (x - r < b.maxX && x + r > b.minX && y - r < b.maxY && y + r > b.minY) return false;
  return true;
}

/** Room between Tavi's home and the Islander's box, his bob included (world units). */
const HOME_GAP = TAVI_REACH + TAVI_CLEARANCE + 0.06;
/** How far back his home is: 32 degrees round the circle, or less where the screen shows less behind the Islander (a tall phone). */
function homeBack(behind: number): number {
  return Math.max(0.3, Math.min(TAVI_RADIUS * Math.sin(rad(TAVI_ABOVE_DEG)), behind - TAVI_REACH - EDGE_ROOM));
}
/** How far above (or below) the Islander his home is: on or beyond the circle, and clear of their box. */
function homeRise(back: number, side: 'above' | 'below'): number {
  const onCircle = Math.sqrt(Math.max(0, TAVI_RADIUS * TAVI_RADIUS - back * back));
  return Math.max(onCircle, (side === 'above' ? RIDER_BOX.above : RIDER_BOX.below) + HOME_GAP);
}

/**
 * Tavi's home for the room the screen shows behind the Islander (world units) and his side: a little
 * behind and above (or below), clear of the Islander's box, at least the circle's distance away.
 */
export function taviHome(behind: number, side: 'above' | 'below', out: TaviPlace = { deg: 0, r: 0 }): TaviPlace {
  const back = homeBack(behind),
    rise = homeRise(back, side);
  out.r = Math.hypot(back, rise);
  const deg = (Math.atan2(back, rise) * 180) / Math.PI;
  out.deg = side === 'above' ? deg : 180 - deg;
  return out;
}

/** The side Tavi prefers for the Islander's height: above unless he can't fit, then below. Keeps `was` while both fit. */
export function taviSide(riderY: number, was: 'above' | 'below', behind: number): 'above' | 'below' {
  const back = homeBack(behind);
  const fitsAbove = riderY + homeRise(back, 'above') + TAVI_REACH <= WORLD_H - EDGE_ROOM,
    fitsBelow = riderY - homeRise(back, 'below') - TAVI_REACH >= EDGE_ROOM;
  if (was === 'above') return fitsAbove || !fitsBelow ? 'above' : 'below';
  // Back above as soon as there is room again, with a little margin so he doesn't swap back and forth.
  return riderY + homeRise(back, 'above') + TAVI_REACH <= WORLD_H - EDGE_ROOM - 0.4 || !fitsBelow ? 'above' : 'below';
}

/**
 * What a place that leaves the playfield (up into the header, or below it) or the screen's sides costs, and a place
 * ahead of the Islander (Number Canopy only). The playfield comes first, then the screen, then being behind.
 */
const OUT_OF_BAND = 200;
const PAST_LEFT = 100;
const PAST_RIGHT = 100;
const AHEAD = 50;
/** Within the playfield's height: under the header and above the bottom. */
export const inBand = (p: { y: number }) => p.y - TAVI_REACH >= EDGE_ROOM && p.y + TAVI_REACH <= WORLD_H - EDGE_ROOM;
/** Inside the screen's left edge. */
const insideLeft = (p: { x: number }, leftEdge: number) => p.x - TAVI_REACH >= leftEdge + EDGE_ROOM;
/** Inside the screen's right edge (none given: no edge). */
const insideRight = (p: { x: number }, rightEdge: number) => p.x + TAVI_REACH <= rightEdge - EDGE_ROOM;
/** In the playfield and inside both of the screen's edges. */
export const taviShows = (p: { x: number; y: number }, leftEdge: number, rightEdge = Infinity) => inBand(p) && insideLeft(p, leftEdge) && insideRight(p, rightEdge);
/** Scratch places for `taviPlace`, which runs every frame and must make nothing. */
const _c = { x: 0, y: 0 },
  _h = { x: 0, y: 0 },
  _n = { x: 0, y: 0 };

/**
 * Where Tavi should be: `home` when it covers nothing and shows, else the place that covers nothing
 * nearest to where he is now (`now`), leaning toward home, keeping to the playfield and the screen
 * when he can. When he can't do both, he slips past the left edge rather than up into the header. `leftEdge` and
 * `rightEdge` are the screen's edges (world x). With `ahead` (Number Canopy's ring wall), places ahead of the
 * Islander count too, after every place behind that shows: so he hops over the wall rather than leave the screen.
 * Far straight behind always covers nothing, so there is always an answer. `out` is filled and returned.
 */
export function taviPlace(
  riderX: number,
  riderY: number,
  home: TaviPlace,
  now: TaviPlace,
  keepOut: readonly TaviBox[],
  leftEdge: number,
  out: TaviPlace = { deg: 0, r: 0 },
  rightEdge = Infinity,
  ahead = false,
): TaviPlace {
  const c = _c,
    h = taviCentre(riderX, riderY, home.deg, _h, home.r),
    n = taviCentre(riderX, riderY, now.deg, _n, now.r);
  if (taviClear(h.x, h.y, keepOut) && taviShows(h, leftEdge, rightEdge)) {
    out.deg = home.deg;
    out.r = home.r;
    return out;
  }
  let best = Infinity;
  out.deg = 90;
  out.r = TAVI_RADIUS + FURTHER[FURTHER.length - 1];
  for (const more of FURTHER) {
    for (let deg = ahead ? LEAST_DEG - 180 : LEAST_DEG; deg <= 180 - LEAST_DEG; deg += 2) {
      // Straight above and below: over the Islander, never a place.
      if (deg > -LEAST_DEG && deg < LEAST_DEG) continue;
      taviCentre(riderX, riderY, deg, c, TAVI_RADIUS + more);
      if (!taviClear(c.x, c.y, keepOut)) continue;
      const cost =
        Math.hypot(c.x - n.x, c.y - n.y) + 0.5 * Math.hypot(c.x - h.x, c.y - h.y) + (inBand(c) ? 0 : OUT_OF_BAND) + (insideLeft(c, leftEdge) ? 0 : PAST_LEFT) +
        (insideRight(c, rightEdge) ? 0 : PAST_RIGHT) + (deg < 0 ? AHEAD : 0);
      if (cost < best) {
        best = cost;
        out.deg = deg;
        out.r = TAVI_RADIUS + more;
      }
    }
  }
  return out;
}

/** One wing: a scalloped membrane between three fingers, spanning up from the shoulder and back. */
function wingGeometry(): BufferGeometry {
  const s = new Shape();
  // Leading edge from the shoulder up and forward to the wrist, then the fingertip; scallops back to the body.
  s.moveTo(0.02, 0);
  s.quadraticCurveTo(0.14, 0.26, 0.08, 0.5);
  s.quadraticCurveTo(-0.02, 0.44, -0.08, 0.42);
  s.quadraticCurveTo(-0.1, 0.3, -0.2, 0.3);
  s.quadraticCurveTo(-0.22, 0.17, -0.32, 0.12);
  s.quadraticCurveTo(-0.24, 0.02, -0.16, -0.02);
  s.lineTo(0.02, 0);
  const g = new ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: false, curveSegments: 4 });
  g.translate(0, 0, -0.015);
  const membrane = paint(g, C.wing);
  // Two finger bones along the membrane, a shade darker.
  const finger = (x: number, y: number, len: number, tilt: number) => {
    const f = cone(0.012, len, [0, 0, 0], C.finger, 4);
    f.rotateZ(tilt);
    f.translate(x, y, 0.018);
    return f;
  };
  return merge([membrane, finger(-0.04, 0.24, 0.42, 0.45), finger(-0.1, 0.18, 0.34, 0.95)]);
}

/** Body, mantle, head, ears, muzzle and eyes: one merged shape, turned a little toward the child. */
function bodyGeometry(): BufferGeometry {
  return merge([
    ball(0.17, [0, 0, 0], C.body, 12, [1.35, 0.95, 0.95]),
    ball(0.14, [0.13, 0.05, 0], C.mantle, 12, [1.05, 1, 1.05]),
    ball(0.13, [0.29, 0.08, 0], C.face, 12),
    cone(0.07, 0.13, [0.41, 0.06, 0], C.muzzle, 8, [0, 0, -Math.PI / 2]),
    ball(0.026, [0.475, 0.07, 0], C.nose, 6),
    // Big ears with pink insides.
    cone(0.065, 0.16, [0.25, 0.25, 0.07], C.ear, 6, [0.3, 0, 0.15]),
    cone(0.065, 0.16, [0.25, 0.25, -0.07], C.ear, 6, [-0.3, 0, 0.15]),
    cone(0.038, 0.1, [0.262, 0.235, 0.105], C.earInner, 6, [0.3, 0, 0.15]),
    // Big dark eyes with a spot of light, on the side the child sees.
    ball(0.034, [0.35, 0.13, 0.095], C.eye, 8),
    ball(0.034, [0.35, 0.13, -0.095], C.eye, 8),
    ball(0.011, [0.37, 0.145, 0.125], C.shine, 4),
    ball(0.022, [0.33, 0.06, 0.11], C.cheek, 6),
    // Little feet tucked under.
    ball(0.035, [-0.18, -0.12, 0.05], C.wingDeep, 6),
    ball(0.035, [-0.18, -0.12, -0.05], C.wingDeep, 6),
  ]);
}

export type TaviRig = {
  readonly root: Group;
  /** Turned toward the child; rolls during a cheer. */
  readonly body: Group;
  readonly nearWing: Group;
  readonly farWing: Group;
};

/** Tavi's model: two wings and one body, each with its ink outline (six draw calls in all). */
export function buildTavi(materials: Pick<SceneMaterials, 'lit' | 'ink'>): TaviRig {
  const root = new Group();
  root.name = 'flight-tavi';
  const body = new Group();
  root.add(body);
  // Three quarters toward the child, his back a little toward the sky, so both wings and his face read.
  body.rotation.set(0.42, -0.5, 0);
  outlined(body, bodyGeometry(), materials, 0.012);
  const wing = wingGeometry();
  const nearWing = new Group(),
    farWing = new Group();
  nearWing.position.set(0.05, 0.06, 0.1);
  farWing.position.set(0.05, 0.06, -0.1);
  outlined(nearWing, wing, materials, 0.01);
  outlined(farWing, wing.clone(), materials, 0.01);
  body.add(nearWing, farWing);
  return { root, body, nearWing, farWing };
}

/** Wings, bob and cheer for one moment. `cheerAge` is seconds since a cheer began, or null. */
export function poseTavi(rig: TaviRig, clock: number, hovering: boolean, reduced: boolean, cheerAge: number | null): void {
  const cheering = cheerAge !== null && cheerAge >= 0 && cheerAge < CHEER_SECONDS;
  const u = cheering ? cheerAge! / CHEER_SECONDS : 0;
  let flap: number;
  if (reduced) flap = cheering ? 1.15 : 0.75;
  else {
    const rate = cheering ? 4.4 : hovering ? 2.2 : 2.8;
    flap = 0.55 + 0.7 * Math.sin(clock * Math.PI * 2 * rate);
  }
  rig.nearWing.rotation.set(flap, 0, 0);
  rig.farWing.rotation.set(-flap, 0, 0);
  // A cheer: one happy roll about his own body and a little swell (Reduce Motion: wings spread wide and held, his size steady).
  rig.body.rotation.x = 0.42 + (reduced ? 0 : Math.sin(u * Math.PI) * 0.6);
  const grow = cheering && !reduced ? 1 + 0.08 * Math.sin(u * Math.PI) : 1;
  rig.root.scale.setScalar(TAVI_SIZE * grow);
}

/**
 * Tavi's slot (FlightWorldOptions.companion). The frame's companion field brings the next opening
 * and his latest cheer; trees, fruit and the Islander's drawn place come with every frame.
 */
export function createTaviSlot(materials: SceneMaterials): FlightCompanionSlot {
  const rig = buildTavi(materials);
  const keepOut: TaviBox[] = [];
  const at = { x: 0, y: 0 },
    goal = { x: 0, y: 0 };
  const now: TaviPlace = { deg: TAVI_ABOVE_DEG, r: TAVI_RADIUS },
    home: TaviPlace = { deg: TAVI_ABOVE_DEG, r: TAVI_RADIUS },
    want: TaviPlace = { deg: TAVI_ABOVE_DEG, r: TAVI_RADIUS };
  let side: 'above' | 'below' = 'above',
    placed = false,
    lastClock = 0,
    cheerStart: number | null = null,
    cheerClock: number | null = null;
  return {
    root: rig.root,
    update(ctx) {
      const { frame, rider, step, view } = ctx;
      const extra: FlightCompanionExtra | undefined = ctx.extra;
      // The clock went back: a new flight on the same scene. He starts from home, and the old flight's cheer is over.
      if (placed && frame.clock < lastClock) {
        placed = false;
        cheerStart = cheerClock = null;
      }
      lastClock = frame.clock;
      // A new cheer begins when its clock is new.
      if (extra?.cheer && extra.cheer.clock !== cheerClock) {
        cheerClock = extra.cheer.clock;
        cheerStart = frame.clock;
      }
      const behind = view.behindH * WORLD_H;
      const left = rider.worldX - behind,
        right = rider.worldX + view.aheadH * WORLD_H,
        rings = frame.rings ?? null;
      side = taviSide(rider.worldY, placed ? side : 'above', behind);
      taviHome(behind, side, home);
      taviKeepOut(extra?.next, frame.fruit, rider.x, rider.worldX, rider.worldY, keepOut, rings);
      taviPlace(rider.worldX, rider.worldY, home, placed ? now : home, keepOut, left, want, right, rings !== null);
      if (!placed) {
        now.deg = want.deg;
        now.r = want.r;
      } else if (step > 0) {
        // Round the back of the circle (by angle), never across the Islander.
        const k = 1 - Math.exp(-step / 0.25);
        now.deg += (want.deg - now.deg) * k;
        now.r += (want.r - now.r) * k;
      }
      taviCentre(rider.worldX, rider.worldY, now.deg, at, now.r);
      // On the way, a place that would cover something is never drawn, nor one that leaves the playfield or the
      // screen while where he is going shows: he goes straight to where he is going.
      const shows = taviShows(at, left, right);
      if (!taviClear(at.x, at.y, keepOut) || (!shows && taviShows(taviCentre(rider.worldX, rider.worldY, want.deg, goal, want.r), left, right))) {
        now.deg = want.deg;
        now.r = want.r;
        taviCentre(rider.worldX, rider.worldY, now.deg, at, now.r);
      }
      const bob = frame.reducedMotion ? 0 : Math.sin(frame.clock * 3.1 + 1.3) * 0.05;
      rig.root.position.set(at.x, at.y + bob, TAVI_Z);
      const age = cheerStart === null ? null : frame.clock - cheerStart;
      poseTavi(rig, frame.clock, rider.hovering, frame.reducedMotion, age);
      rig.root.visible = true;
      placed = true;
    },
    drawnAt() {
      return placed && rig.root.visible ? rig.root.position : null;
    },
    dispose() {
      rig.root.traverse(o => {
        const m = o as { isMesh?: boolean; geometry?: BufferGeometry };
        if (m.isMesh) m.geometry!.dispose();
      });
      rig.root.clear();
    },
  };
}
