/**
 * Tavi the Mariana fruit bat in the forest (spec: Tavi; p2.09, issue #193). He flies a little behind
 * and above the Islander, on a circle around them a glider length and more away, so the two never
 * touch. He moves aside so he never covers the next opening, its golden fruit or a trail the child can
 * still collect, on every screen size. He can't be hit and changes nothing in the game: he only reads
 * the frame he is given, and the rules never see him. He wears no hat.
 *
 * Where he sits: an angle on that circle, measured from straight above the Islander and turning back
 * behind them (0 above, 90 straight behind, 180 below). He prefers 32 (behind and above), or 148
 * (behind and below) when the Islander flies too high for him to fit above. On his way he glides round
 * the back of the circle, never across the Islander. A place that would cover the next opening or a
 * fruit still to collect is never drawn: he swings further back until it is clear. Straight behind is
 * always clear, because all of those lie at or ahead of the Islander's back edge.
 */
import { ExtrudeGeometry, Group, Shape, type BufferGeometry } from 'three';
import { ball, cone, merge, outlined, paint, type SceneMaterials } from '../../../kit3d/paint';
import type { FlightCompanionExtra, FlightCompanionSlot, FlightNextOpening } from './companion';
import type { FlightFruitData } from './frame';
import { TAVI_COLOURS as C } from './taviLook';
import { ISLANDER_OVAL_W, WORLD_H } from './view';

/** One glider length (world units): the woven leaf runs from about -1.0 to +1.06 along the flight. */
export const GLIDER_LENGTH = 2.06;
/** Tavi's distance from the Islander's body centre (world units): more than a glider length. */
export const TAVI_RADIUS = 2.5;
/** Every part of Tavi, flapping, bobbing and cheering, stays within this square around his centre. */
export const TAVI_REACH = 0.62;
/** Behind the rider's plane, so trunks, fruit and the Islander always draw in front of him. */
export const TAVI_Z = -0.6;
/** Preferred angles on the circle (degrees from straight above, turning back). */
export const TAVI_ABOVE_DEG = 32;
export const TAVI_BELOW_DEG = 180 - TAVI_ABOVE_DEG;
/** Room kept clear of the playfield's top and bottom (world units). */
const EDGE_ROOM = 0.1;
/** Room kept between Tavi and anything he must not cover (world units). */
export const TAVI_CLEARANCE = 0.12;
/** A cheer lasts this long (seconds). */
export const CHEER_SECONDS = 0.9;

/** A rectangle in world units (x along the flight, y up). */
export type TaviBox = { minX: number; maxX: number; minY: number; maxY: number };

const rad = (deg: number) => (deg * Math.PI) / 180;
/** Tavi's centre for an angle on the circle around the Islander's drawn body centre (world units). */
export function taviCentre(riderX: number, riderY: number, deg: number, out: { x: number; y: number } = { x: 0, y: 0 }) {
  out.x = riderX - TAVI_RADIUS * Math.sin(rad(deg));
  out.y = riderY + TAVI_RADIUS * Math.cos(rad(deg));
  return out;
}

/**
 * What Tavi must never cover, in world units: the next opening (its whole height, tree width wide),
 * its golden fruit, and every fruit still to collect, at or ahead of the Islander's back edge. Fruit
 * already behind the Islander can't be collected and isn't listed. `out` is filled and returned.
 */
export function taviKeepOut(next: FlightNextOpening | null | undefined, fruit: readonly FlightFruitData[], riderFlightX: number, out: TaviBox[]): TaviBox[] {
  let n = 0;
  const put = (minX: number, maxX: number, minY: number, maxY: number) => {
    const b = out[n] ?? (out[n] = { minX: 0, maxX: 0, minY: 0, maxY: 0 });
    b.minX = minX;
    b.maxX = maxX;
    b.minY = minY;
    b.maxY = maxY;
    n++;
  };
  if (next) {
    const half = next.width * 0.5 * WORLD_H,
      x = next.x * WORLD_H;
    put(x - half, x + half, (next.openingY - next.openingHeight / 2) * WORLD_H, (next.openingY + next.openingHeight / 2) * WORLD_H);
  }
  const back = riderFlightX - ISLANDER_OVAL_W / 2;
  for (const f of fruit) {
    if (f.taken || f.fading || f.x < back) continue;
    // A drawn fruit, bobbing, is well inside this square (the golden mango is the larger).
    const r = f.kind === 'golden' ? 0.34 : 0.26;
    put(f.x * WORLD_H - r, f.x * WORLD_H + r, f.y * WORLD_H - r, f.y * WORLD_H + r);
  }
  out.length = n;
  return out;
}

/** True when Tavi centred at (x, y) covers none of `keepOut`. */
export function taviClear(x: number, y: number, keepOut: readonly TaviBox[]): boolean {
  const r = TAVI_REACH + TAVI_CLEARANCE;
  for (const b of keepOut) if (x - r < b.maxX && x + r > b.minX && y - r < b.maxY && y + r > b.minY) return false;
  return true;
}

/** The side Tavi prefers for the Islander's height: above unless he can't fit, then below. Keeps `was` while both fit. */
export function taviSide(riderY: number, was: 'above' | 'below'): 'above' | 'below' {
  const lift = TAVI_RADIUS * Math.cos(rad(TAVI_ABOVE_DEG)) + TAVI_REACH;
  const fitsAbove = riderY + lift <= WORLD_H - EDGE_ROOM,
    fitsBelow = riderY - lift >= EDGE_ROOM;
  if (was === 'above') return fitsAbove || !fitsBelow ? 'above' : 'below';
  // Back above as soon as there is room again, with a little margin so he doesn't swap back and forth.
  return riderY + lift <= WORLD_H - EDGE_ROOM - 0.4 || !fitsBelow ? 'above' : 'below';
}

/**
 * The nearest clear angle from `deg` toward straight behind (90), in small steps. Straight behind is
 * always clear (see the file's note), so this always finds one.
 */
export function taviClearAngle(riderX: number, riderY: number, deg: number, keepOut: readonly TaviBox[], at = { x: 0, y: 0 }): number {
  const step = deg < 90 ? 1 : -1;
  for (let d = deg; step > 0 ? d < 90 : d > 90; d += step) {
    taviCentre(riderX, riderY, d, at);
    if (taviClear(at.x, at.y, keepOut)) return d;
  }
  return 90;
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
  // A cheer: one happy roll about his own body (Reduce Motion: wings spread wide and held).
  rig.body.rotation.x = 0.42 + (reduced ? 0 : Math.sin(u * Math.PI) * 0.6);
  const grow = cheering ? 1 + 0.08 * Math.sin(u * Math.PI) : 1;
  rig.root.scale.setScalar(grow);
}

/**
 * Tavi's slot (FlightWorldOptions.companion). The frame's companion field brings the next opening
 * and his latest cheer; trees, fruit and the Islander's drawn place come with every frame.
 */
export function createTaviSlot(materials: SceneMaterials): FlightCompanionSlot {
  const rig = buildTavi(materials);
  const keepOut: TaviBox[] = [];
  const at = { x: 0, y: 0 };
  let deg = TAVI_ABOVE_DEG,
    side: 'above' | 'below' = 'above',
    placed = false,
    lastClock = 0,
    cheerStart: number | null = null,
    cheerClock: number | null = null;
  return {
    root: rig.root,
    update(ctx) {
      const { frame, rider, step } = ctx;
      const extra: FlightCompanionExtra | undefined = ctx.extra;
      if (placed && frame.clock < lastClock) placed = false;
      lastClock = frame.clock;
      // A new cheer begins when its clock is new.
      if (extra?.cheer && extra.cheer.clock !== cheerClock) {
        cheerClock = extra.cheer.clock;
        cheerStart = frame.clock;
      }
      side = taviSide(rider.worldY, placed ? side : 'above');
      const want = side === 'above' ? TAVI_ABOVE_DEG : TAVI_BELOW_DEG;
      // Glide round the back of the circle toward the side he wants, never across the Islander.
      if (!placed) deg = want;
      else if (step > 0) deg += (want - deg) * (1 - Math.exp(-step / 0.3));
      if (Math.abs(want - deg) < 0.05) deg = want;
      taviKeepOut(extra?.next, frame.fruit, rider.x, keepOut);
      deg = taviClearAngle(rider.worldX, rider.worldY, deg, keepOut, at);
      taviCentre(rider.worldX, rider.worldY, deg, at);
      const bob = frame.reducedMotion ? 0 : Math.sin(frame.clock * 3.1 + 1.3) * 0.05;
      rig.root.position.set(at.x, at.y + bob, TAVI_Z);
      const age = cheerStart === null ? null : frame.clock - cheerStart;
      poseTavi(rig, frame.clock, rider.hovering, frame.reducedMotion, age);
      rig.root.visible = true;
      placed = true;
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
