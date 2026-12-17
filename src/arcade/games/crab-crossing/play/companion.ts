/**
 * Companion: Kiko hops a row behind the Islander and one column to the side (spec: Kiko). The
 * engine never knows about him: he has no collision, and he is drawn from what the view and the
 * world's own lanes already give. The scene builds `Companion` with the 3D scene, the outfit chosen
 * for the round, the round's world and its ground mark, updates it every drawn frame and disposes it
 * with the round.
 *
 * Where he stands (`kikoSpot`): one row behind the square the Islander is on or hopping to, one
 * column to his side. At the field's edge, on a palm or boulder, or where a car, bus or tram is about
 * to pass, he takes the other side, or a row further back. On water he paddles on the surface. He
 * never stands on or in front of the square the Islander is hopping to. After a hit or any jump of
 * more than a square he pops in beside the Islander. He cheers every 25 new rows, at the level's
 * distance and when the child passes their own best. He stays away from counting levels.
 */
import type { Scene } from 'three';
import type { OutfitId } from '../../../progress';
import type { CrossingView } from '../crossing/engine';
import { COLS } from '../crossing/tuning';
import { isSolid, rideAt, thingX, tramBell, type Row, type World } from '../crossing/world';
import { directionYaw, type HopDirection } from '../three/hop';
import { ROW_SURFACE_Y } from '../three/rows';
import { buildKiko, CLAW_PIVOT, KIKO_HALF_WIDTH, KIKO_SCALE, type KikoMaterials, type KikoModel } from './kiko';

/** Seconds Kiko waits before following a hop, so he feels alive rather than attached. */
export const KIKO_DELAY = 0.07;
/** Seconds one of his own hops takes. */
export const KIKO_HOP = 0.16;
const KIKO_ARC = 0.1;
const KIKO_ARC_REDUCED = 0.05;
/** Seconds a cheer lasts: claws up, a spin and two little bounces. */
export const CHEER_SECONDS = 1;
export const CHEER_EVERY = 25;
const CHEER_BOUNCE = 0.06;
/** Seconds for popping in after a hit or a jump. */
const POP_SECONDS = 0.24;
/** Lane-seconds ahead he checks a road or tram row before standing on it. */
const LOOK_AHEAD = 0.8;
const LOOK_STEP = 0.1;
/** Space kept between his claws and a vehicle's bumper. */
const CLEARANCE = 0.12;
/**
 * He sits toward the back of his square and a little away from the Islander's column, so from the
 * game camera his eyes and claws stay clear of every square the Islander can hop to next.
 */
export const KIKO_BACK = 0.42;
export const KIKO_OUT = 0.18;
const DECK_Y = 0.04;
/** On open water his shell sits in the surface and his legs are under it. */
const PADDLE_Y = ROW_SURFACE_Y.lagoon - 0.12;
/** Beyond this many squares from his spot he pops in rather than hop all the way. */
const FAR = 2.5;

const FACING: Record<CrossingView['facing'], HopDirection> = { up: 'forward', down: 'back', left: 'left', right: 'right' };
/** Below the start the shore is plain sand. */
const SHORE: Row = { kind: 'rest', ground: 'sand', lane: null, blockers: [], solid: 0, shells: [] };
const rowAt = (world: World, r: number): Row => (r < 0 ? SHORE : world.row(r));

/** Places he tries, in order, as [rows back, columns toward his side]; a negative column is the other side. */
const OFFSETS: readonly (readonly [number, number])[] = [
  [-1, 1],
  [-1, -1],
  [-2, 1],
  [-2, -1],
  [-1, 2],
  [-1, -2],
  [-3, 1],
  [-3, -1],
];

export type KikoSpot = { row: number; col: number; side: 1 | -1 };
export type KikoMark = { kind: 'best' | 'finish'; row: number } | null;

/** True when a car, bus or tram on `row` is within `reach` of column `c` now or in the next moment. */
function traffic(row: Row, c: number, tau: number, reach: number): boolean {
  if (!row.lane || row.kind === 'water') return false;
  if (row.kind === 'tram' && tramBell(row, tau)) return true;
  const l = row.lane;
  for (const t of l.things)
    for (let s = 0; s <= LOOK_AHEAD + 1e-9; s += LOOK_STEP)
      if (Math.abs(thingX(l, t, tau + s) - c) < t.length / 2 + reach) return true;
  return false;
}

/**
 * True when Kiko can stand on square (r, c) for the next moment: on the field, not solid, and no
 * vehicle coming along his row, nor along the row behind, which the back of his shell reaches.
 */
export function kikoCanStand(world: World, r: number, c: number, tau: number): boolean {
  if (c < -1e-6 || c > COLS - 1 + 1e-6) return false;
  const row = rowAt(world, r);
  if (row.kind === 'rest') {
    for (let k = Math.ceil(c - 0.45); k <= Math.floor(c + 0.45); k++) if (isSolid(row, k)) return false;
  } else if (traffic(row, c, tau, KIKO_HALF_WIDTH + CLEARANCE)) return false;
  return !traffic(rowAt(world, r - 1), c, tau, KIKO_HALF_WIDTH);
}

/** True when nothing drives along any row Kiko would hop over between `fromRow` and `toRow`. */
export function kikoPathClear(world: World, fromRow: number, fromCol: number, toRow: number, toCol: number, tau: number): boolean {
  const lo = Math.min(fromRow, toRow),
    hi = Math.max(fromRow, toRow),
    mid = (fromCol + toCol) / 2,
    reach = KIKO_HALF_WIDTH + CLEARANCE + Math.abs(toCol - fromCol) / 2;
  for (let r = Math.floor(lo) + 1; r < hi - 1e-6; r++) if (traffic(rowAt(world, r), mid, tau, reach)) return false;
  return true;
}

/**
 * Where Kiko stands for an Islander on or hopping to (row, col): one row behind and one column
 * toward `side`, else the first place in `OFFSETS` he can stand. Null when there is nowhere.
 */
export function kikoSpot(world: World, row: number, col: number, side: 1 | -1, tau: number, out: KikoSpot = { row: 0, col: 0, side: 1 }): KikoSpot | null {
  for (let i = 0; i < OFFSETS.length; i++) {
    const dr = OFFSETS[i][0],
      dc = OFFSETS[i][1],
      r = row + dr,
      c = col + dc * side;
    if (kikoCanStand(world, r, c, tau)) {
      out.row = r;
      out.col = c;
      out.side = dc > 0 ? side : side > 0 ? -1 : 1;
      return out;
    }
  }
  return null;
}

/** Shortest turn from `a` toward `b`, by at most `step` radians. */
function turnToward(a: number, b: number, step: number) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d) <= step ? b : a + Math.sign(d) * step;
}
const easeOut = (t: number) => 1 - (1 - t) * (1 - t);
const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t));

export class Companion {
  readonly kiko: KikoModel;
  /** The square he is heading for, or null when he has stepped out of sight. */
  get spot(): Readonly<KikoSpot> | null {
    return this.placed ? this.home : null;
  }
  /** Cheers started this round. */
  cheers = 0;
  /** Where he is drawn, in squares. */
  readonly at = { row: 0, col: 0 };
  private side: 1 | -1 = 1;
  private started = false;
  private readonly last = { row: 0, col: 0 };
  private furthest = 0;
  /** Where he is heading, and the spot found this frame; rewritten in place. */
  private readonly home: KikoSpot = { row: 0, col: 0, side: 1 };
  private readonly found: KikoSpot = { row: 0, col: 0, side: 1 };
  private placed = false;
  /** His own hop or scuttle under way; `hopping` says whether it is. */
  private readonly hop = { fromRow: 0, fromCol: 0, toRow: 0, toCol: 0, t: 0, arc: 0 };
  private hopping = false;
  private wait = -1;
  private pop = 1;
  private hidden = 0;
  private cheer = -1;
  private y = 0;
  private snap = true;
  private yaw = 0;

  constructor(
    protected readonly scene: Scene,
    protected readonly outfit: OutfitId,
    private readonly world: World,
    materials: KikoMaterials,
    private readonly mark: KikoMark = null,
  ) {
    this.kiko = buildKiko(outfit, materials);
    this.kiko.root.visible = false;
    scene.add(this.kiko.root);
  }

  /** True while a cheer plays. */
  get cheering() {
    return this.cheer >= 0;
  }

  /** One drawn frame: where the Islander is, seconds since the last frame (0 while paused), the scene's clock and Reduce Motion. */
  update(view: CrossingView, dt: number, clock: number, reduced: boolean): void {
    const k = this.kiko;
    // Counting levels are p1.10's; Kiko stays away until it asks for him.
    if (view.counting) {
      k.root.visible = false;
      return;
    }
    const tau = view.laneSeconds,
      destRow = view.hop ? view.hop.toRow : view.row,
      destCol = view.hop ? view.hop.toColumn : view.column,
      jumped = !this.started || (!view.hop && (Math.abs(destRow - this.last.row) > 1.01 || Math.abs(destCol - this.last.col) > 1.01));
    this.last.row = destRow;
    this.last.col = destCol;
    this.cheerFor(view.furthestRow, !this.started);
    this.started = true;

    const spot = kikoSpot(this.world, destRow, destCol, this.side, tau, this.found);
    this.follow(spot, jumped, dt, reduced, tau);
    this.pose(view, dt, clock, reduced, tau);
  }

  /** Start a cheer when the furthest row passes a multiple of 25, the level's distance or the child's own best. */
  private cheerFor(furthest: number, first: boolean) {
    const before = this.furthest;
    this.furthest = furthest;
    if (first || furthest <= before) return;
    const m = this.mark;
    const due =
      Math.floor(furthest / CHEER_EVERY) > Math.floor(before / CHEER_EVERY) ||
      (m?.kind === 'finish' && before < m.row && furthest >= m.row) ||
      (m?.kind === 'best' && before <= m.row && furthest > m.row);
    if (due) {
      this.cheer = 0;
      this.cheers++;
    }
  }

  /** Move toward `spot`: a short wait, then a hop; a slide when the spot only drifts with the water. */
  private follow(spot: KikoSpot | null, jumped: boolean, dt: number, reduced: boolean, tau: number) {
    const at = this.at,
      home = this.home;
    if (!spot) {
      // Nowhere safe: he ducks out of sight until there is.
      this.hidden = Math.min(1, this.hidden + dt / POP_SECONDS);
      this.placed = false;
      return;
    }
    this.side = spot.side;
    // Drawn a little outward from the Islander's column (KIKO_OUT), so the shift moves with him.
    const tr = spot.row,
      tc = spot.col + spot.side * KIKO_OUT,
      far = Math.abs(tr - at.row) > FAR || Math.abs(tc - at.col) > FAR,
      // Waiting where traffic is coming, with no clear way to his spot: he pops over instead.
      stuck = !this.hopping && !kikoCanStand(this.world, Math.round(at.row), Math.max(0, Math.min(COLS - 1, at.col)), tau) && !this.clear(tr, tc, tau);
    const moved = !this.placed || home.row !== spot.row || home.side !== spot.side || Math.abs(home.col - spot.col) > 0.35;
    home.row = spot.row;
    home.col = spot.col;
    home.side = spot.side;
    this.placed = true;
    if (jumped || far || stuck || this.hidden >= 1) {
      // Pop in beside the Islander.
      at.row = tr;
      at.col = tc;
      this.hopping = false;
      this.wait = -1;
      this.pop = reduced ? 1 : 0;
      this.hidden = 0;
      this.snap = true;
      return;
    }
    this.hidden = Math.max(0, this.hidden - dt / POP_SECONDS);
    const h = this.hop;
    if (this.hopping) {
      // He never hops across a lane while something drives along it: he waits for it to pass.
      if (moved || h.toRow !== tr || Math.abs(h.toCol - tc) > 0.35) {
        if (this.clear(tr, tc, tau)) this.startHop(tr, tc, reduced);
        else if (this.wait < 0) this.wait = KIKO_DELAY;
      } else h.toCol = tc;
    } else if (moved && this.wait < 0) this.wait = KIKO_DELAY;

    if (this.hopping) {
      h.t = Math.min(1, h.t + dt / KIKO_HOP);
      const e = easeOut(h.t);
      at.row = h.fromRow + (h.toRow - h.fromRow) * e;
      at.col = h.fromCol + (h.toCol - h.fromCol) * e;
      if (h.t >= 1) this.hopping = false;
    } else if (this.wait >= 0) {
      this.wait -= dt;
      if (this.wait < 0) {
        if (this.clear(tr, tc, tau)) this.startHop(tr, tc, reduced);
        else this.wait = 0;
      }
    } else if (Math.abs(tr - at.row) > 0.5 || Math.abs(tc - at.col) > 0.5) {
      // Still away from his spot (he waited for traffic): hop there as soon as the way is clear.
      this.wait = 0;
    } else {
      // Drift with the water the Islander rides, and settle exactly on his square.
      const f = dt > 0 ? 1 - Math.exp(-dt / 0.06) : 0;
      at.row += (tr - at.row) * f;
      at.col += (tc - at.col) * f;
    }
    this.pop = Math.min(1, this.pop + dt / POP_SECONDS);
  }

  private clear(toRow: number, toCol: number, tau: number) {
    return kikoPathClear(this.world, this.at.row, this.at.col, toRow, toCol, tau);
  }

  /** A hop to another row, or a flat sideways scuttle along his own row, as crabs do. */
  private startHop(row: number, col: number, reduced: boolean) {
    const h = this.hop;
    this.wait = -1;
    this.hopping = true;
    h.fromRow = this.at.row;
    h.fromCol = this.at.col;
    h.toRow = row;
    h.toCol = col;
    h.t = 0;
    h.arc = Math.abs(row - this.at.row) < 0.5 ? 0 : reduced ? KIKO_ARC_REDUCED : KIKO_ARC;
  }

  /** Lay Kiko out for the frame: height on land, deck or water, facing, the cheer and the claws. */
  private pose(view: CrossingView, dt: number, clock: number, reduced: boolean, tau: number) {
    const k = this.kiko,
      at = this.at,
      row = rowAt(this.world, Math.round(at.row));
    k.root.visible = this.hidden < 1;
    const onWater = row.kind === 'water',
      paddling = onWater && !rideAt(row, at.col, tau),
      support = onWater ? (paddling ? PADDLE_Y : DECK_Y) : row.kind === 'rest' ? 0 : ROW_SURFACE_Y[row.kind];
    if (this.snap || Math.abs(this.y - support) > 0.5) this.y = support;
    else this.y += (support - this.y) * (dt > 0 ? 1 - Math.exp(-dt / 0.05) : 0);

    const h = this.hop,
      arc = this.hopping ? Math.sin(Math.PI * h.t) * h.arc : 0;
    let spin = 0,
      bounce = 0,
      up = 0;
    if (this.cheer >= 0) {
      this.cheer += dt;
      const t = Math.min(1, this.cheer / CHEER_SECONDS);
      up = Math.min(1, Math.min(t, 1 - t) * 6);
      if (!reduced) {
        spin = easeInOut(Math.min(1, t * 1.4)) * Math.PI * 2;
        bounce = Math.abs(Math.sin(t * Math.PI * 2)) * CHEER_BOUNCE;
      }
      if (t >= 1) this.cheer = -1;
    }
    const bob = paddling && !reduced ? Math.sin(clock * 4.2) * 0.012 : 0;
    k.root.position.set(at.col - 4, this.y + arc + bounce + bob, -(at.row - KIKO_BACK));
    const s = reduced ? 1 : this.pop < 1 ? 1 + Math.sin(this.pop * Math.PI) * 0.18 - (1 - this.pop) * 0.9 : 1;
    k.root.scale.setScalar(Math.max(0.01, KIKO_SCALE * s * (1 - this.hidden)));

    // He looks where the Islander looks.
    const look = directionYaw(FACING[view.facing]);
    this.yaw = this.snap ? look : turnToward(this.yaw, look, dt * 14);
    this.snap = false;
    k.body.rotation.set(0, this.yaw + spin, this.hopping && !reduced ? Math.sin(Math.PI * h.t) * 0.12 : 0);

    // Claws: resting forward, paddling on water, up for a cheer.
    const idle = reduced ? 0 : Math.sin(clock * 2.3) * 0.05,
      paddle = paddling && !reduced ? Math.sin(clock * 7) * 0.35 : 0;
    // For a cheer the shoulders lift and widen so both claws clear the shell from the camera.
    const lift = CLAW_PIVOT.y + up * 0.15,
      out = CLAW_PIVOT.x + up * 0.06,
      fore = CLAW_PIVOT.z + up * 0.05;
    k.clawL.position.set(-out, lift, fore);
    k.clawR.position.set(out, lift, fore);
    k.clawL.rotation.set(0.15 + idle + paddle + up * 1.2, 0, up * 0.25);
    k.clawR.rotation.set(0.15 - idle - paddle + up * 1.2, 0, up * -0.25);

    // A shadow on land, a ripple on water.
    k.shadow.visible = !paddling;
    k.ripple.visible = paddling;
    k.shadow.position.y = 0.012 - (arc + bounce);
    k.shadow.scale.setScalar(Math.max(0.6, 1 - (arc + bounce) * 1.5));
    k.ripple.position.y = ROW_SURFACE_Y.lagoon + 0.008 - this.y - bob;
    k.ripple.scale.setScalar(reduced ? 1 : 0.92 + ((clock * 0.9) % 1) * 0.3);
  }

  dispose(): void {
    this.kiko.dispose();
  }
}
