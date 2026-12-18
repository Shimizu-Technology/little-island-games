/**
 * One hop, simulated one tick at a time. The engine, the planning bot and the fairness checks all
 * move the Islander through these functions, so what was proved is exactly what a child plays.
 */
import { delta, type Direction } from "../../grid/rules";
import { BACK_ROWS, COLS, HOP_SWITCH_TICKS, HOP_TICKS, MAX_ROW } from "./tuning";
import { hitAt, isSolid, onField, rideAt, rideX, stoneAt, travelSeconds, type Ride, type World } from "./world";

export type CrossingHop = {
  dir: Direction;
  fromRow: number;
  fromX: number;
  toRow: number;
  toX: number;
  /** Ticks into the hop, 0 to HOP_TICKS - 1. */
  t: number;
  /** Lane travel when the hop began; a sideways hop on water moves with the water. */
  travel0: number;
  /** Present and true only on a gentle bounce back from a wrong Number Lagoon stone. */
  bounce?: true;
};
export type HitKind = "car" | "tram" | "splash";
/** Where the Islander is after a tick, and what happened to them there. */
export type Moment = { row: number; x: number; ride: Ride | null; landed: boolean; hit: HitKind | null };

export const backLimit = (furthest: number) => Math.max(0, furthest - BACK_ROWS);
const column = (x: number) => Math.max(0, Math.min(COLS - 1, Math.round(x)));

/** A sideways hop on water moves with the water under it. */
export function hopCarry(world: World, hop: CrossingHop, travel: number) {
  const from = world.row(hop.fromRow);
  return hop.fromRow === hop.toRow && from.kind === "water" ? from.lane!.dir * from.lane!.speed * travelSeconds(travel - hop.travel0) : 0;
}
/** Where a hop is at tick t of it, before any landing: the row it counts on and the centre column. */
export function hopPoint(world: World, hop: CrossingHop, t: number, travel: number): { row: number; x: number } {
  const carry = hopCarry(world, hop, travel);
  return { row: t >= HOP_SWITCH_TICKS ? hop.toRow : hop.fromRow, x: (t >= HOP_TICKS ? hop.toX : hop.fromX + ((hop.toX - hop.fromX) * t) / HOP_TICKS) + carry };
}

/** The hop a direction asks for from here, or null when it is refused with a soft bump. */
export function planHop(world: World, s: { row: number; x: number; furthest: number; travel: number }, dir: Direction): CrossingHop | null {
  const d = delta[dir],
    toRow = s.row - d.y,
    here = world.row(s.row);
  // On a solved Number Lagoon stone: only a forward hop onto the next walkway is allowed;
  // sideways or back hops off a stone are a soft bump with no cost.
  if (here.kind === "stones") {
    if (dir !== "up" || toRow > MAX_ROW) return null;
    const target = world.row(toRow),
      toX = column(s.x);
    if (isSolid(target, toX)) return null;
    return { dir, fromRow: s.row, fromX: s.x, toRow, toX, t: 0, travel0: s.travel };
  }
  if (toRow < backLimit(s.furthest) || toRow > MAX_ROW) return null;
  const target = world.row(toRow);
  // Entering a Number Lagoon stone row: only a forward hop onto a stone answers;
  // water beside the stones and backward hops from a walkway are a soft bump.
  if (target.kind === "stones") {
    if (dir !== "up") return null;
    const toX = column(s.x);
    if (!stoneAt(target, toX)) return null;
    return { dir, fromRow: s.row, fromX: s.x, toRow, toX, t: 0, travel0: s.travel };
  }
  let toX: number;
  if (d.x !== 0) {
    toX = s.x + d.x;
    if (here.kind === "water") {
      if (!onField(toX)) return null;
    } else if (toX < 0 || toX > COLS - 1 || isSolid(here, toX)) return null;
  } else if (target.kind === "water") toX = s.x;
  else {
    toX = column(s.x);
    if (isSolid(target, toX)) return null;
  }
  return { dir, fromRow: s.row, fromX: s.x, toRow, toX, t: 0, travel0: s.travel };
}

/**
 * Tick t (1 to HOP_TICKS) of a hop, with the lanes at `travel`. On the last tick the Islander
 * lands: on water they take the nearest square of the ride under them, and a landing whose square
 * is off the field, or with no ride under it, is a splash.
 */
export function hopTick(world: World, hop: CrossingHop, t: number, travel: number): Moment {
  const p = hopPoint(world, hop, t, travel),
    tau = travelSeconds(travel),
    row = world.row(p.row);
  if (t < HOP_TICKS || row.kind !== "water") {
    const hit = onField(p.x) ? hitAt(row, p.x, tau) : "splash";
    return { row: p.row, x: p.x, ride: null, landed: t >= HOP_TICKS, hit };
  }
  const ride = onField(p.x) ? rideAt(row, p.x, tau) : null;
  if (!ride) return { row: p.row, x: p.x, ride: null, landed: true, hit: "splash" };
  const x = rideX(row, ride, tau);
  return { row: p.row, x, ride, landed: true, hit: onField(x) ? null : "splash" };
}

/** One tick standing still, or riding, with the lanes at `travel`. */
export function standTick(world: World, at: { row: number; x: number; ride: Ride | null }, travel: number): Moment {
  const row = world.row(at.row),
    tau = travelSeconds(travel),
    x = at.ride ? rideX(row, at.ride, tau) : at.x;
  return { row: at.row, x, ride: at.ride, landed: false, hit: onField(x) ? hitAt(row, x, tau) : "splash" };
}
