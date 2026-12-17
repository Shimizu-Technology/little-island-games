/**
 * Companion: Kiko hops along behind the Islander and to the side (spec: Kiko). The engine never
 * knows about him: he has no collision, and he is drawn from what the view and the world's own
 * lanes already give. The scene builds `Companion` with the 3D scene, the outfit chosen for the
 * round, the round's world and its ground mark, updates it every drawn frame and disposes it with
 * the round.
 *
 * One question decides everything he does: `kikoClear`, is there room for his real body along this
 * move, from now until then? He stands, hops and scuttles only where it says yes. It looks at the
 * place his body is (not a grid square), at every row it reaches, at every moment of the move and
 * of the wait after it: no car, bus or tram, no palm or boulder, inside the nine columns, all on a
 * log or all in open water, and off the squares the Islander is hopping to, or could hop to next.
 * He looks past the Islander's landing to every hop they could make next, so he is on his way before
 * they need the square. When nowhere beside them has room he makes for a step farther back; when
 * nowhere has room at all he tucks away over a few frames, and pops in again when there is room.
 * Only a hit or a jump back moves him without a hop. On water he goes with the water, as
 * logs do, so a log never runs into him.
 *
 * He cheers every 25 new rows, at the level's distance and when the child passes their own best.
 * He stays away from counting levels.
 */
import type { Scene } from 'three';
import type { OutfitId } from '../../../progress';
import type { CrossingView } from '../crossing/engine';
import { COLS, HELPER_PACE, HOP_SECONDS, PACE, type ThingKind } from '../crossing/tuning';
import { isSolid, thingX, tramBell, type Row, type World } from '../crossing/world';
import { CAMERA_COS_EL, CAMERA_COS_YAW, CAMERA_SIN_EL, CAMERA_SIN_YAW } from '../three/camera';
import { directionYaw, type HopDirection } from '../three/hop';
import { ROW_SURFACE_Y } from '../three/rows';
import { buildKiko, CLAW_SWING, KIKO_HALF, KIKO_ROLL, KIKO_SCALE, poseClaws, REACH_SIDES, type KikoMaterials, type KikoModel, type KikoReach } from './kiko';

/** Seconds Kiko waits before following a hop, so he feels alive rather than attached. None when he is in the way. */
export const KIKO_DELAY = 0.07;
/** Seconds one of his own hops takes: the Islander's, so he is out of the way when they land. Longer for a long one. */
export const KIKO_HOP = 0.15;
const LONG_HOP = 1.7;
const KIKO_ARC = 0.1;
const KIKO_ARC_REDUCED = 0.05;
/** Seconds a cheer lasts: claws up, a spin and two little bounces. */
export const CHEER_SECONDS = 1;
export const CHEER_EVERY = 25;
const CHEER_BOUNCE = 0.06;
/** Seconds for popping in, and for tucking away while there is still room to. */
const POP_SECONDS = 0.2;
const TUCK_SECONDS = 0.1;
/** Seconds he stays away at least, so he never flickers. */
const AWAY_SECONDS = 0.25;
/** Seconds between two looks for a place to come back to. */
const LOOK_AGAIN = 0.05;
/** Seconds of room he asks for where he is going, where he stands, and where he pops in. */
const ROOM_AHEAD = 0.45;
const ROOM_HERE = 0.3;
const ROOM_SOON = 0.2;
const ROOM_TO_POP = 0.7;
/** After this long in a farther place he goes back to a nearer one that has this much room. */
const SETTLE_SECONDS = 0.5;
const ROOM_TO_SETTLE = 1.2;
/** Space kept between his body and a bumper, beyond what either covers. */
const CLEARANCE = 0.12;
/** Half the depth of the row a vehicle, palm or log takes. */
const DEEP = 0.45;
/** Screen space, in squares, kept between him and the squares the Islander hops to: when he plans, and at the very last. */
const WAY_MARGIN = 0.03;
const LAST_MARGIN = 0.012;
/** Farther behind than this, mostly below the screen by then, he is left behind: he tucks away and pops in beside the Islander. */
const FAR_ROWS = 6.2;
/** Squares to the side on screen where he starts back, and where the narrowest phone no longer shows him. */
const WIDE = 2.4;
const OFF_SCREEN = 3.2;
const DECK_Y = 0.04;
/** Half the length he can sit on, as drawn: the log's bark, the raft's poles, the canoe's flat hull between its raised tips. */
export const DECK_HALF: Partial<Record<ThingKind, number>> = { log3: 1.42, log4: 1.92, raft: 0.92, canoe: 1.07 };
/** On open water his shell sits in the surface and his legs are under it. */
const PADDLE_Y = ROW_SURFACE_Y.lagoon - 0.12;

const FACING: Record<CrossingView['facing'], HopDirection> = { up: 'forward', down: 'back', left: 'left', right: 'right' };
/** Below the start the shore is plain sand. */
const SHORE: Row = { kind: 'rest', ground: 'sand', lane: null, blockers: [], solid: 0, shells: [] };
const rowAt = (world: World, r: number): Row => (r < 0 ? SHORE : world.row(r));
// Number Lagoon's stone rows are drawn as lagoon water (play/actors.ts).
const surfaceOf = (row: Row) => (row.kind === 'rest' ? 0 : ROW_SURFACE_Y[row.kind === 'water' || row.kind === 'stones' ? 'lagoon' : row.kind]);
/** Columns a lane-second that the water carries whoever stands at `row`; 0 on land and between two rows. */
function current(world: World, row: number): number {
  const at = Number.isInteger(row) ? rowAt(world, row) : null;
  return at?.kind === 'water' && at.lane ? at.lane.dir * at.lane.speed : 0;
}
/** The first and last place his whole body is on the field. */
const COL_LO = KIKO_HALF - 0.5;
const COL_HI = COLS - 0.5 - KIKO_HALF;

/**
 * Places beside the Islander he tries, nearest on screen first: rows from theirs, then the columns
 * from near to far on the left and on the right. The first is one row behind and one column to the
 * side, set back half a row so his eyes stay below the next squares on screen; the right side sits
 * a little farther out because the camera looks from the right. The others keep to the middle of
 * one row, so only that row's traffic matters: two rows behind, one behind, and the Islander's own.
 * The far ends stop where the narrowest phone would cut him off.
 */
const PLACES: readonly { readonly rows: number; readonly left: readonly [number, number]; readonly right: readonly [number, number] }[] = [
  { rows: -1.56, left: [1, 1.3], right: [1.25, 1.6] },
  { rows: -2, left: [1.1, 1.75], right: [1.3, 2.4] },
  { rows: -1, left: [2, 2.1], right: [2.3, 2.7] },
  { rows: 0, left: [2.1, 2.4], right: [2.3, 2.45] },
];
const PLACE_STEP = 0.1;
/**
 * Places for when none of those has room: the same rows farther out, then farther back, where he is
 * on his way. He gets out of the way to these, and catches up by them, rather than leave.
 * None is farther to the side on screen than the narrowest phone shows.
 */
const STEPS: typeof PLACES = [
  { rows: -1.56, left: [1.4, 2.1], right: [1.7, 3.1] },
  { rows: -2, left: [0.9, 1.9], right: [1, 3.2] },
  { rows: -1, left: [2, 2.3], right: [2.2, 2.9] },
  { rows: 0, left: [2, 2.6], right: [2.2, 2.6] },
  { rows: -2.5, left: [0, 1.7], right: [0.3, 3.2] },
  { rows: -3, left: [0, 1.5], right: [0.3, 3.2] },
  { rows: -3.5, left: [0, 1.3], right: [0.3, 3.2] },
  { rows: -4, left: [0, 1.2], right: [0.3, 3.2] },
];
const STEPS_STEP = 0.3;

/** Where Kiko stands: his middle, in rows and columns as drawn (halves are between two rows). */
export type KikoSpot = { row: number; col: number; side: 1 | -1; place: number };
export type KikoMark = { kind: 'best' | 'finish'; row: number } | null;
/** The square the Islander is on or hopping to, and the seconds until they land there (0 when they stand). `short` when the view is so short that two rows behind them soon drops off the screen. */
export type KikoIslander = { row: number; col: number; lands?: number; short?: boolean };
/**
 * One move: from where he is to where he will stand, taking `seconds`; 0 seconds is standing still.
 * `t` is how far into it he is, `carry` how high he was when it began.
 */
export type KikoMove = { fromRow: number; fromCol: number; toRow: number; toCol: number; seconds: number; t?: number; carry?: number };

const easeOut = (t: number) => 1 - (1 - t) * (1 - t);
const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t));

// --- Is he in the way on screen? ---

const SIDE_X = Float64Array.from({ length: REACH_SIDES }, (_, i) => Math.cos((i / REACH_SIDES) * Math.PI * 2));
const SIDE_Y = Float64Array.from({ length: REACH_SIDES }, (_, i) => Math.sin((i / REACH_SIDES) * Math.PI * 2));
/** The directions that point straight up and left. */
const UP = REACH_SIDES / 4;
const LEFT = REACH_SIDES / 2;
/** One row and one column on screen, right and up. The camera has no perspective, so this holds at every size and place. */
const ROW_X = CAMERA_SIN_YAW,
  ROW_Y = CAMERA_COS_YAW * CAMERA_SIN_EL,
  COL_X = CAMERA_COS_YAW,
  COL_Y = -CAMERA_SIN_YAW * CAMERA_SIN_EL;
/** How far a square reaches from its middle in each direction. */
const SQUARE = Float64Array.from({ length: REACH_SIDES }, (_, i) => (Math.abs(SIDE_X[i] * ROW_X + SIDE_Y[i] * ROW_Y) + Math.abs(SIDE_X[i] * COL_X + SIDE_Y[i] * COL_Y)) / 2);

/** True when he covers some of a square, seen from the game camera: rows, columns and height from his feet to its middle. `size` is how big he is drawn, 1 for all of him. */
function covers(reach: KikoReach, rows: number, cols: number, up: number, size = 1, margin = WAY_MARGIN): boolean {
  const x = rows * ROW_X + cols * COL_X,
    y = rows * ROW_Y + cols * COL_Y + up * CAMERA_COS_EL;
  // He is mostly below the square, so look for a gap straight up first.
  for (let k = 0; k < REACH_SIDES; k++) {
    const i = (k + UP) % REACH_SIDES;
    if (x * SIDE_X[i] + y * SIDE_Y[i] - SQUARE[i] - reach[i] * size > margin) return false;
  }
  return true;
}

/** True when he covers the square the Islander is on or hopping to, or the next one forward. */
function coversHop(world: World, reach: KikoReach, row: number, col: number, y: number, toRow: number, toCol: number, size = 1, margin = WAY_MARGIN): boolean {
  return (
    covers(reach, toRow - row, toCol - col, surfaceOf(rowAt(world, toRow)) - y, size, margin) ||
    covers(reach, toRow + 1 - row, toCol - col, surfaceOf(rowAt(world, toRow + 1)) - y, size, margin)
  );
}

/**
 * The column a hop from `col` onto `row` lands on, as it stands at `tau`, by the engine's own rules:
 * on land the nearest whole column, on a log its nearest square, which moves on with the log.
 */
function landing(world: World, row: number, col: number, tau: number, pace: number): number {
  const on = rowAt(world, row),
    l = on.lane;
  if (on.kind !== 'water' || !l) return Math.max(0, Math.min(COLS - 1, Math.round(col)));
  for (let i = 0; i < l.things.length; i++) {
    const t = l.things[i],
      from = col - thingX(l, t, tau + HOP_SECONDS * pace),
      half = (t.length - 1) / 2;
    if (Math.abs(from) < t.length / 2) return thingX(l, t, tau) + Math.max(-half, Math.min(half, Math.round(from + half) - half));
  }
  return col;
}

/** The same for wherever the Islander could be hopping once they are at (toRow, toCol) at `tau`: staying, or any of the four ways. */
function coversAnyHop(world: World, reach: KikoReach, row: number, col: number, y: number, toRow: number, toCol: number, tau: number, pace: number): boolean {
  // Below them all, or past them all to one side, as he mostly is: one look each instead of ten. A hop
  // forward or back lands within half a column, and what the fastest water carries it; on nothing lower than the lagoon.
  const x = (toRow - row) * ROW_X + (toCol - col) * COL_X,
    low = (toRow - 1 - row) * ROW_Y + (toCol + 0.75 - col) * COL_Y + (ROW_SURFACE_Y.lagoon - y) * CAMERA_COS_EL;
  if (low - SQUARE[UP] - reach[UP] > WAY_MARGIN) return false;
  if (x - COL_X - ROW_X - SQUARE[0] - reach[0] > WAY_MARGIN || -x - COL_X - 2 * ROW_X - SQUARE[LEFT] - reach[LEFT] > WAY_MARGIN) return false;
  return (
    coversHop(world, reach, row, col, y, toRow, toCol) ||
    coversHop(world, reach, row, col, y, toRow + 1, landing(world, toRow + 1, toCol, tau, pace)) ||
    coversHop(world, reach, row, col, y, toRow - 1, landing(world, toRow - 1, toCol, tau, pace)) ||
    coversHop(world, reach, row, col, y, toRow, toCol - 1) ||
    coversHop(world, reach, row, col, y, toRow, toCol + 1)
  );
}

// --- Is there room for his body? ---

/** The first and last row his body touches; standing in the middle of a row, only that one. */
const firstRow = (row: number) => Math.ceil(row - KIKO_HALF - 0.5 + 1e-6);
const lastRow = (row: number) => Math.floor(row + KIKO_HALF + 0.5 - 1e-6);

/** True when a car, bus or tram is within `pad` of his body at (row, col); with `bell`, a ringing tram line counts too. */
function inTraffic(world: World, row: number, col: number, tau: number, pad: number, bell: boolean, size = 1): boolean {
  const half = KIKO_HALF * size;
  for (let r = Math.ceil(row - half - DEEP); r <= row + half + DEEP; r++) {
    const near = rowAt(world, r),
      l = near.lane;
    if (!l || near.kind === 'water') continue;
    if (bell && near.kind === 'tram' && tramBell(near, tau)) return true;
    for (let i = 0; i < l.things.length; i++) if (Math.abs(thingX(l, l.things[i], tau) - col) < l.things[i].length / 2 + half + pad) return true;
  }
  return false;
}

/** Rounding, when asking whether he touches something he may stand right beside. */
const HAIR = 1e-3;
const TOUCH = 0.5 + KIKO_HALF - HAIR;

/** True when his body stays on the field and touches no palm, bush or boulder all the way in a straight line from one place to another. */
function onOpenGround(world: World, row: number, col: number, toRow = row, toCol = col): boolean {
  if (Math.min(col, toCol) < COL_LO - HAIR || Math.max(col, toCol) > COL_HI + HAIR) return false;
  for (let r = firstRow(Math.min(row, toRow)); r <= lastRow(Math.max(row, toRow)); r++) {
    const near = rowAt(world, r);
    if (!near.solid) continue;
    for (let c = 0; c < COLS; c++) {
      if (!isSolid(near, c)) continue;
      // The part of the way, 0 to 1, during which he overlaps it in rows, then in columns.
      let from = 0,
        to = 1;
      for (let k = 0; k < 2 && from < to; k++) {
        const start = k ? col - c : row - r,
          go = k ? toCol - col : toRow - row;
        if (Math.abs(go) < 1e-9) {
          if (Math.abs(start) >= TOUCH) to = -1;
        } else {
          from = Math.max(from, (-Math.sign(go) * TOUCH - start) / go);
          to = Math.min(to, (Math.sign(go) * TOUCH - start) / go);
        }
      }
      if (from < to) return false;
    }
  }
  return true;
}

/** What is under him on a water row: 1 all of him on a log, raft or canoe, 0 open water, -1 half on one. */
function afloat(row: Row, col: number, tau: number): 1 | 0 | -1 {
  const l = row.lane!;
  for (let i = 0; i < l.things.length; i++) {
    const off = Math.abs(thingX(l, l.things[i], tau) - col),
      half = l.things[i].length / 2;
    if (off <= (DECK_HALF[l.things[i].kind] ?? half) - KIKO_HALF) return 1;
    if (off < half + KIKO_HALF) return -1;
  }
  return 0;
}

/** The height he stands at (row, col): the highest thing under any part of him. */
function floorUnder(world: World, row: number, col: number, tau: number): number {
  let y = PADDLE_Y;
  for (let r = firstRow(row); r <= lastRow(row); r++) {
    const near = rowAt(world, r);
    if (near.kind !== 'water') y = Math.max(y, surfaceOf(near));
    else if (afloat(near, col, tau) !== 0) y = Math.max(y, DECK_Y);
  }
  return y;
}

/** True when he can stand at (row, col) at all: on land, or squarely on one water row, all on a log or all in the open. */
function footing(world: World, row: number, col: number, tau: number): boolean {
  if (!onOpenGround(world, row, col)) return false;
  for (let r = firstRow(row); r <= lastRow(row); r++) {
    const near = rowAt(world, r);
    if (near.kind === 'water' && (r !== row || afloat(near, col, tau) < 0)) return false;
  }
  return true;
}

/** Seconds between two looks at a hop (he is quick) and at a place he stands. */
const HOP_LOOK = 0.0125;
/** The moments of a hop he looks at, in seconds: twice as close together at first, while he is fastest. */
const lookAt = (n: number) => (n < 8 ? n * 0.5 : n - 4) * HOP_LOOK;
const STAND_LOOK = 0.05;

/**
 * Is Kiko's real footprint clear along what is left of `move`, from now until `hold` seconds after
 * it ends? The lanes are read at `tau` lane-seconds and run `pace` lane-seconds a second, so this is
 * what will happen, not a guess. `islander` is where they are or are hopping to. Until they land he
 * keeps off that hop. From then on they may hop again at any moment, and a child who chains hops
 * does, so he keeps off every hop they could make next. On water he is carried with it.
 */
export function kikoClear(world: World, reach: KikoReach, move: KikoMove, islander: KikoIslander, tau: number, pace: number, hold: number): boolean {
  const drift = current(world, move.toRow) * pace,
    theirs = current(world, islander.row) * pace,
    free = (islander.lands ?? 0) - HOP_LOOK,
    gone = move.t ?? 0,
    left = Math.max(0, move.seconds - gone);
  if (!footing(world, move.toRow, move.toCol + drift * left, tau + left * pace)) return false;
  const floor = floorUnder(world, move.toRow, move.toCol + drift * left, tau + left * pace);
  for (let t = left; ; t = Math.min(left + hold, t + STAND_LOOK)) {
    const col = move.toCol + drift * t;
    if (!onOpenGround(world, move.toRow, col) || inTraffic(world, move.toRow, col, tau + t * pace, CLEARANCE, true)) return false;
    const me = islander.col + theirs * t;
    if (t < free ? coversHop(world, reach, move.toRow, col, floor, islander.row, me) : coversAnyHop(world, reach, move.toRow, col, floor, islander.row, me, tau + t * pace, pace)) return false;
    if (t >= left + hold - 1e-9) break;
  }
  if (left <= 0) return true;
  const arc = Math.abs(move.toRow - move.fromRow) < 0.5 ? 0 : KIKO_ARC,
    start = Math.max(floor, floorUnder(world, move.fromRow, move.fromCol, tau));
  // His way there is a straight line unless the water moves where he lands; then it is taken piece by piece.
  if (!drift) {
    const e = easeOut(gone / move.seconds);
    if (!onOpenGround(world, move.fromRow + (move.toRow - move.fromRow) * e, move.fromCol + (move.toCol - move.fromCol) * e, move.toRow, move.toCol)) return false;
  }
  // Every fourth moment first, then the rest: a way that is blocked mostly shows it at once.
  for (let pass = 0; pass < 2; pass++)
    for (let n = 0, t = 0; t < left; t = lookAt(++n)) {
      if ((n % 4 === 0) !== (pass === 0)) continue;
      const part = (gone + t) / move.seconds,
        e = easeOut(part),
        row = move.fromRow + (move.toRow - move.fromRow) * e,
        col = move.fromCol + (move.toCol + drift * t - move.fromCol) * e,
        me = islander.col + theirs * t;
      if (drift) {
        const u = Math.min(left, lookAt(n + 1)),
          f = easeOut((gone + u) / move.seconds);
        if (!onOpenGround(world, row, col, move.fromRow + (move.toRow - move.fromRow) * f, move.fromCol + (move.toCol + drift * u - move.fromCol) * f)) return false;
      }
      // Where he starts he may already be near something; from the first step on he keeps clear.
      if (inTraffic(world, row, col, tau + t * pace, t > 0.03 ? CLEARANCE : 0.07, t > 0.1)) return false;
      const y = Math.max(start, floorUnder(world, row, col, tau + t * pace)) + height(part, arc, move.carry ?? 0);
      if (t < free ? coversHop(world, reach, row, col, y, islander.row, me) : coversAnyHop(world, reach, row, col, y, islander.row, me, tau + t * pace, pace)) return false;
    }
  return true;
}

/** How high he is off the floor a `part` of the way through a hop that he began `carry` high. */
const height = (part: number, arc: number, carry: number) => Math.sin(Math.PI * part) * arc + carry * (1 - part) * (1 - part);
const hopSeconds = (rows: number, cols: number) => KIKO_HOP * Math.max(1, Math.min(3, Math.hypot(rows, cols) / LONG_HOP));

/**
 * The nearest place beside the Islander that has room for `hold` seconds and, from `at`, a clear way
 * there; null when there is none. Without `at` he pops in; `carry` is how high he is at `at`. Keeps
 * to `side` (1 right, -1 left) when it can. Looks at places `from` up to `before`: those beside the
 * Islander, then the steps on the way (with `closer`, only steps that bring him nearer). With `soon`,
 * a place with room for only that long will do when none has room for `hold`.
 */
export function kikoSpot(
  world: World,
  reach: KikoReach,
  islander: KikoIslander,
  side: 1 | -1,
  tau: number,
  pace = 1,
  hold = ROOM_AHEAD,
  at: { readonly row: number; readonly col: number } | null = null,
  carry = 0,
  before = PLACES.length,
  from = 0,
  closer = false,
  soon = 0,
  out: KikoSpot = { row: 0, col: 0, side: 1, place: 0 },
): KikoSpot | null {
  let found = false;
  for (let p = from; p < before; p++)
    for (let k = 0; k < 2; k++) {
      const s = k ? -side : side,
        // In a short view two rows behind comes last.
        place = p >= PLACES.length ? STEPS[p - PLACES.length] : PLACES[p && islander.short ? (p % 3) + 1 : p],
        near = s > 0 ? place.right : place.left;
      // With room where he is, a step is only worth it when it brings him closer.
      if (p >= PLACES.length && closer && at && islander.row + place.rows < at.row + 0.4) break;
      for (let d = near[0]; d <= near[1] + 1e-9; d += p < PLACES.length ? PLACE_STEP : STEPS_STEP) {
        const row = islander.row + place.rows,
          col = islander.col + s * d;
        MOVE.toRow = row;
        MOVE.toCol = col;
        MOVE.fromRow = at ? at.row : row;
        MOVE.fromCol = at ? at.col : col;
        MOVE.carry = carry;
        MOVE.seconds = at ? hopSeconds(row - at.row, col - at.col) : 0;
        // Room for a moment will do when nowhere has room for longer.
        const enough = !soon || found || p >= PLACES.length ? hold : soon;
        if (!kikoClear(world, reach, MOVE, islander, tau, pace, enough)) continue;
        out.row = row;
        out.col = col;
        out.side = s > 0 ? 1 : -1;
        out.place = p;
        if (enough === hold || kikoClear(world, reach, MOVE, islander, tau, pace, hold)) return out;
        found = true;
      }
    }
  return found ? out : null;
}
const MOVE = { fromRow: 0, fromCol: 0, toRow: 0, toCol: 0, seconds: 0, t: 0, carry: 0 };

/** Shortest turn from `a` toward `b`, by at most `step` radians. */
function turnToward(a: number, b: number, step: number) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d) <= step ? b : a + Math.sign(d) * step;
}

export class Companion {
  readonly kiko: KikoModel;
  /** Where he stands or is heading, or null while he is tucked away. */
  get spot(): Readonly<KikoSpot> | null {
    return this.away ? null : this.home;
  }
  /** Cheers started this round. */
  cheers = 0;
  /** Where he is drawn, in rows and columns. */
  readonly at = { row: 0, col: 0 };
  private side: 1 | -1 = 1;
  private started = false;
  /** The square the Islander is on or hopping to, this frame and last. */
  private readonly islander = { row: 0, col: 0, lands: 0, short: false };
  private furthest = 0;
  /** Where he is heading, and the spot found this frame; rewritten in place. */
  private readonly home: KikoSpot = { row: 0, col: 0, side: 1, place: 0 };
  private readonly found: KikoSpot = { row: 0, col: 0, side: 1, place: 0 };
  /** His own hop or scuttle under way, `t` seconds in; `hopping` says whether it is. */
  private readonly hop = { fromRow: 0, fromCol: 0, toRow: 0, toCol: 0, seconds: 0, t: 0, arc: 0, carry: 0 };
  private hopping = false;
  private arc = 0;
  /** Standing where he is, as a move. */
  private readonly rest = { fromRow: 0, fromCol: 0, toRow: 0, toCol: 0, seconds: 0, t: 0, carry: 0 };
  /** The Islander has moved on and he has not followed yet; `wait` is what is left of his delay. */
  private behind = false;
  /** They have hopped since he last chose where to go. */
  private moved = false;
  private wait = 0;
  private stood = 0;
  private away = true;
  private awayFor = 0;
  /** Popping in, 0 to 1, and tucking away, 0 to 1; `ducking` while there is nowhere for him to go. */
  private pop = 1;
  private tuck = 0;
  private ducking = false;
  /** The places beside the Islander had no room a moment ago: look at the steps on the way next. */
  private steps = false;
  private cheer = -1;
  private up = 0;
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

  /** One drawn frame: where the Islander is, seconds since the last frame (0 while paused), the scene's clock, Reduce Motion, and whether the view is a short (landscape) one. */
  update(view: CrossingView, dt: number, clock: number, reduced: boolean, short = false): void {
    const k = this.kiko;
    // Counting levels are p1.10's; Kiko stays away until it asks for him.
    if (view.counting) {
      k.root.visible = false;
      return;
    }
    // Paused: nothing moves, and what happened is taken up with the next frame that does.
    if (dt <= 0 && this.started) {
      this.pose(view, 0, clock, reduced);
      return;
    }
    const me = this.islander,
      row = view.hop ? view.hop.toRow : view.row,
      col = view.hop ? view.hop.toColumn : view.column,
      rows = Math.abs(row - me.row),
      cols = Math.abs(col - me.col),
      jumped = !this.started || rows > 1.01 || cols > 1.5 || (!view.hop && rows > 0.5);
    me.row = row;
    me.col = col;
    // A turned screen ranks the places anew, so one he settled on before is looked at again.
    if (short !== me.short && this.home.place > 0) this.home.place = PLACES.length;
    me.short = short;
    me.lands = view.hop ? (1 - view.hop.progress) * HOP_SECONDS : 0;
    if (!jumped && (rows > 0.5 || cols > 0.5)) {
      if (!this.behind) this.wait = KIKO_DELAY;
      this.behind = this.moved = true;
    }
    this.cheerFor(view.furthestRow, !this.started);
    this.follow(jumped, dt, reduced, view.laneSeconds, view.helper ? HELPER_PACE / PACE : 1);
    this.started = true;
    this.pose(view, dt, clock, reduced);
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

  /** Decide what he does this frame, move him, and take him away if where he is has no room after all. */
  private follow(jumped: boolean, dt: number, reduced: boolean, tau: number, pace: number) {
    const at = this.at,
      h = this.hop;
    if (jumped) {
      this.leave();
      this.awayFor = AWAY_SECONDS;
    }
    if (this.away) {
      this.awayFor += dt;
      if (this.awayFor >= AWAY_SECONDS) this.popIn(tau, pace, reduced);
      return;
    }
    if (this.hopping) {
      h.t = Math.min(h.seconds, h.t + dt);
      const e = easeOut(h.t / h.seconds);
      // The place he is going to moves with the water.
      h.toCol += current(this.world, h.toRow) * pace * dt;
      at.row = h.fromRow + (h.toRow - h.fromRow) * e;
      at.col = h.fromCol + (h.toCol - h.fromCol) * e;
      if (h.t >= h.seconds) {
        at.row = h.toRow;
        at.col = h.toCol;
        this.hopping = false;
        this.stood = 0;
        if (this.behind) this.wait = 0;
      }
    } else {
      at.col += current(this.world, at.row) * pace * dt;
      this.stood += dt;
      this.wait -= dt;
    }
    this.home.col = this.hopping ? h.toCol : at.col;
    this.think(tau, pace, reduced);
    this.pop = Math.min(1, this.pop + dt / POP_SECONDS);
    this.tuck = Math.max(0, this.ducking ? (reduced ? 1 : this.tuck + dt / TUCK_SECONDS) : this.tuck - dt / TUCK_SECONDS);
    this.rise(dt, tau);
    if (this.tuck >= 1 || this.lost(tau, reduced)) this.leave();
  }

  /** Whether he should go somewhere else now, and the way there. */
  private think(tau: number, pace: number, reduced: boolean) {
    const at = this.at,
      r = this.rest;
    // A hop is planned to its end. Only a new hop by the Islander can spoil it, and then he looks again at once.
    if (this.hopping && !this.moved && !this.ducking) return;
    r.fromRow = r.toRow = at.row;
    r.fromCol = r.toCol = at.col;
    const now = this.hopping ? this.hop : r;
    if ((this.hopping || !this.far()) && this.clear(now, tau, pace, ROOM_HERE)) {
      this.ducking = false;
      if (this.hopping) return;
      if (!this.behind) this.steps = false;
      if (Math.abs(this.aside()) > WIDE) this.behind = true;
      if (this.behind) {
        if (this.wait <= 0 && !this.go(tau, pace, reduced, true)) this.wait = this.steps ? 0 : LOOK_AGAIN;
      } else if (this.home.place > 0 && this.stood > SETTLE_SECONDS) {
        this.stood = 0;
        this.go(tau, pace, reduced, true, ROOM_TO_SETTLE, this.home.place);
      }
      return;
    }
    this.ducking = !this.go(tau, pace, reduced, false) && (this.ducking || this.far() || !this.clear(now, tau, pace, TUCK_SECONDS + 0.02));
  }

  private clear(move: KikoMove, tau: number, pace: number, hold: number) {
    return kikoClear(this.world, this.kiko.reach.walk, move, this.islander, tau, pace, hold);
  }
  /** Squares to the right of the Islander on screen. */
  private aside() {
    return (this.at.row - this.islander.row) * ROW_X + (this.at.col - this.islander.col) * COL_X;
  }
  private far() {
    return Math.abs(this.islander.row - this.at.row) > FAR_ROWS || Math.abs(this.aside()) > OFF_SCREEN;
  }

  /** Start a hop to the nearest place with room and a clear way there. False when there is none. */
  private go(tau: number, pace: number, reduced: boolean, closer: boolean, hold = ROOM_AHEAD, before = PLACES.length + STEPS.length): boolean {
    // The places beside the Islander in one frame, the steps on the way in the next, so no frame has to look at them all.
    const steps = before > PLACES.length && this.steps,
      to = kikoSpot(this.world, this.kiko.reach.walk, this.islander, this.side, tau, pace, hold, this.at, this.arc, steps ? before : Math.min(before, PLACES.length), steps ? PLACES.length : 0, closer, before > PLACES.length && !steps ? ROOM_SOON : 0, this.found);
    this.steps = !to && before > PLACES.length && !steps;
    if (!to) return false;
    const h = this.hop,
      at = this.at;
    this.settle(to);
    this.hopping = true;
    h.fromRow = at.row;
    h.fromCol = at.col;
    h.toRow = to.row;
    h.toCol = to.col;
    h.t = 0;
    h.seconds = hopSeconds(to.row - at.row, to.col - at.col);
    // A hop to another row, or a flat sideways scuttle along his own, as crabs do.
    h.arc = Math.abs(to.row - at.row) < 0.5 ? 0 : reduced ? KIKO_ARC_REDUCED : KIKO_ARC;
    h.carry = this.arc;
    return true;
  }
  private settle(to: KikoSpot) {
    const home = this.home;
    home.row = to.row;
    home.col = to.col;
    home.side = this.side = to.side;
    home.place = to.place;
    // From a step on the way he goes on at once.
    this.behind = to.place >= PLACES.length;
    this.moved = false;
    this.wait = 0;
    this.stood = 0;
  }

  /** Pop in beside the Islander, if there is room for a while. */
  private popIn(tau: number, pace: number, reduced: boolean) {
    const to = kikoSpot(this.world, this.kiko.reach.walk, this.islander, this.side, tau, pace, ROOM_TO_POP, null, 0, PLACES.length, 0, false, 0, this.found);
    if (!to) {
      // Nowhere yet: look again in a moment, not every frame.
      this.awayFor = AWAY_SECONDS - LOOK_AGAIN;
      return;
    }
    this.settle(to);
    this.at.row = to.row;
    this.at.col = to.col;
    this.away = false;
    // In the round's first picture, which may be a still one behind a sheet, he is simply there.
    this.pop = reduced || !this.started ? 1 : 0;
    this.tuck = 0;
    this.ducking = false;
    this.snap = true;
    this.rise(0, tau);
  }
  private leave() {
    this.away = true;
    this.awayFor = 0;
    this.hopping = false;
    this.behind = false;
    this.steps = false;
    this.arc = 0;
  }

  /** How high he is this frame: the floor under him and his hop. He leaps out of the water at once and drops in only when all of him is past the bank. */
  private rise(dt: number, tau: number) {
    const floor = floorUnder(this.world, this.at.row, this.at.col, tau),
      h = this.hop;
    this.y = this.snap || this.y < floor ? floor : this.y + (floor - this.y) * (1 - Math.exp(-dt / 0.03));
    if (Math.abs(this.y - floor) < 0.002) this.y = floor;
    this.arc = this.hopping ? height(h.t / h.seconds, h.arc, h.carry) : 0;
  }
  /** How big he is drawn, 1 for all of him. */
  private size(reduced: boolean) {
    return (reduced ? 1 : 0.1 + 0.9 * easeOut(this.pop)) * Math.max(0, 1 - this.tuck);
  }

  /** The last word, on him as he is about to be drawn: in traffic, on something solid, off the field or over the hop. */
  private lost(tau: number, reduced: boolean): boolean {
    const at = this.at,
      me = this.islander,
      size = this.size(reduced);
    return (
      inTraffic(this.world, at.row, at.col, tau, 0.02, false, size) ||
      !onOpenGround(this.world, at.row, at.col) ||
      coversHop(this.world, this.kiko.reach.walk, at.row, at.col, this.y + this.arc, me.row, me.col, size, LAST_MARGIN)
    );
  }

  /** Lay Kiko out for the frame: height on land, deck or water, facing, the cheer and the claws. */
  private pose(view: CrossingView, dt: number, clock: number, reduced: boolean) {
    const k = this.kiko,
      at = this.at,
      h = this.hop;
    k.root.visible = !this.away;
    if (this.away) {
      if (this.cheer >= 0 && (this.cheer += dt) >= CHEER_SECONDS) this.cheer = -1;
      this.up = 0;
      return;
    }
    const part = this.hopping ? h.t / h.seconds : 1;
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
      // Raised claws reach higher: they come down while they would cover the Islander's next square.
      if (coversHop(this.world, k.reach.cheer, at.row, at.col, this.y + this.arc + CHEER_BOUNCE, this.islander.row, this.islander.col)) up = bounce = 0;
      if (t >= 1) this.cheer = -1;
    }
    // Claws go up over a moment, and come down at once.
    this.up = up = Math.min(up, this.up + dt * 8);
    const paddling = this.y < ROW_SURFACE_Y.lagoon,
      bob = paddling && !reduced ? Math.sin(clock * 4.2) * 0.012 : 0,
      air = this.arc + bounce;
    k.root.position.set(at.col - 4, this.y + air + bob, -at.row);
    k.root.scale.setScalar(Math.max(0.01, KIKO_SCALE * this.size(reduced)));

    // He looks where the Islander looks.
    const look = directionYaw(FACING[view.facing]);
    this.yaw = this.snap ? look : turnToward(this.yaw, look, dt * 14);
    this.snap = false;
    k.body.rotation.set(0, this.yaw + spin, this.hopping && !reduced ? Math.sin(Math.PI * part) * KIKO_ROLL : 0);

    // Claws: resting forward, paddling on water, up for a cheer.
    poseClaws(k, up, reduced ? 0 : paddling ? Math.sin(clock * 7) * CLAW_SWING : Math.sin(clock * 2.3) * 0.05);

    // A shadow on land, a ripple on water.
    k.shadow.visible = !paddling;
    k.ripple.visible = paddling;
    k.shadow.position.y = 0.012 - air;
    k.shadow.scale.setScalar(Math.max(0.6, 1 - air * 1.5));
    k.ripple.position.y = ROW_SURFACE_Y.lagoon + 0.008 - this.y - bob;
    k.ripple.scale.setScalar(reduced ? 1 : 0.92 + ((clock * 0.9) % 1) * 0.3);
  }

  dispose(): void {
    this.kiko.dispose();
  }
}
