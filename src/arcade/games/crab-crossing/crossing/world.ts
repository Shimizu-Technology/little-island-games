/**
 * The crossing world as pure data and the few questions the rules ask of it. The engine, the
 * planning bot and the fairness checks all ask these same questions, so a rule cannot differ
 * between what a child meets and what was proved.
 */
import { EDGE_HI, EDGE_LO, HIT_PAD, LENGTHS, MID, PACE, TRAM_LEAD, TRAVEL_PER_SECOND, type ThingKind } from "./tuning";

/** One moving thing. `at` is its centre's lane coordinate at travel 0. */
export type Thing = { readonly kind: ThingKind; readonly length: number; readonly at: number };
/**
 * A moving lane. Things travel `speed` squares per lane-second along `dir` (+1 toward higher
 * columns) and wrap every `period` squares, so the lane repeats every `loop` lane-seconds.
 */
export type Lane = { readonly dir: 1 | -1; readonly speed: number; readonly period: number; readonly loop: number; readonly things: readonly Thing[] };
export type BlockerKind = "palm" | "hibiscus" | "boulder";
export type Blocker = { readonly col: number; readonly kind: BlockerKind };
/** One numbered stepping stone in Number Lagoon. */
export type Stone = { readonly col: number; readonly value: number; readonly correct: boolean };
export type RowKind = "rest" | "road" | "tram" | "water" | "stones";
export type Row = {
  readonly kind: RowKind;
  /** Rest strips only. */
  readonly ground: "sand" | "grass" | null;
  readonly lane: Lane | null;
  /** Solid squares on a rest strip; hopping into one is a soft bump with no penalty. */
  readonly blockers: readonly Blocker[];
  /** Bit c set when column c is solid. */
  readonly solid: number;
  /** Columns holding a shell, only on rest strips and roads. */
  readonly shells: readonly number[];
  /** Three numbered stepping stones on Number Lagoon stone rows. */
  readonly stones?: readonly Stone[];
};
export type World = {
  readonly key: string;
  /** The row a level is won on; Infinity in Endless. */
  readonly finish: number;
  readonly row: (r: number) => Row;
};

export const restRow = (ground: "sand" | "grass", blockers: readonly Blocker[] = [], shells: readonly number[] = []): Row => ({
  kind: "rest",
  ground,
  lane: null,
  blockers,
  solid: blockers.reduce((m, b) => m | (1 << b.col), 0),
  shells,
});
export const laneRow = (kind: "road" | "tram" | "water", lane: Lane, shells: readonly number[] = []): Row => ({
  kind,
  ground: null,
  lane,
  blockers: [],
  solid: 0,
  shells,
});
export const stoneRow = (stones: readonly Stone[]): Row => ({
  kind: "stones",
  ground: null,
  lane: null,
  blockers: [],
  solid: 0,
  shells: [],
  stones,
});
export const stoneAt = (row: Row, col: number): Stone | null => row.stones?.find((s) => s.col === col) ?? null;
export const thing = (kind: ThingKind, at: number): Thing => ({ kind, length: LENGTHS[kind], at });
export const lane = (dir: 1 | -1, speed: number, period: number, things: readonly Thing[]): Lane => ({ dir, speed, period, loop: period / speed, things });
export const scaleLane = (l: Lane, scale: number): Lane => ({ ...l, speed: l.speed * scale, loop: l.loop / scale });

export const travelSeconds = (travel: number) => travel / TRAVEL_PER_SECOND;
const wrap = (v: number, p: number) => ((v % p) + p) % p;
/** Signed distance along the lane's direction from the middle column, in (-period/2, period/2]. */
export const laneS = (l: Lane, t: Thing, tau: number) => wrap(t.at + l.speed * tau + l.period / 2, l.period) - l.period / 2;
/** A thing's centre column, as a decimal, at `tau` lane-seconds. */
export const thingX = (l: Lane, t: Thing, tau: number) => MID + l.dir * laneS(l, t, tau);

export const isSolid = (row: Row, col: number) => (row.solid & (1 << col)) !== 0;
export const onField = (x: number) => x >= EDGE_LO && x <= EDGE_HI;

/** What hits an Islander standing at x on this row, if anything. Rides are never hits. */
export function hitAt(row: Row, x: number, tau: number): "car" | "tram" | null {
  if (!row.lane || row.kind === "water") return null;
  const l = row.lane;
  for (const t of l.things) if (Math.abs(x - thingX(l, t, tau)) < t.length / 2 + HIT_PAD) return row.kind === "tram" ? "tram" : "car";
  return null;
}

export type Ride = { readonly item: number; readonly offset: number };
/** Squares on a ride sit at whole-square offsets from its centre. */
export const rideSlots = (length: number) => Array.from({ length }, (_, k) => k - (length - 1) / 2);
/** The ride under x and the nearest square on it, or null over open water. */
export function rideAt(row: Row, x: number, tau: number): Ride | null {
  if (row.kind !== "water" || !row.lane) return null;
  const l = row.lane;
  for (let i = 0; i < l.things.length; i++) {
    const t = l.things[i],
      c = thingX(l, t, tau);
    if (Math.abs(x - c) < t.length / 2) {
      const half = (t.length - 1) / 2,
        offset = Math.max(-half, Math.min(half, Math.round(x - c + half) - half));
      return { item: i, offset };
    }
  }
  return null;
}
export const rideX = (row: Row, ride: Ride, tau: number) => thingX(row.lane!, row.lane!.things[ride.item], tau) + ride.offset;
/** Lane-seconds until a rider at x is carried past the edge (Infinity on still water). */
export const edgeTravel = (row: Row, x: number) => {
  const l = row.lane!;
  return l.dir > 0 ? (EDGE_HI - x) / l.speed : (x - EDGE_LO) / l.speed;
};

/** How far a tram's centre can be from the middle and still touch a square of the playfield. */
export const tramReach = (t: Thing) => EDGE_HI - MID + t.length / 2 + HIT_PAD;
/** The bell's lead, plus one tick of travel so a child who sees time only in ticks still gets all of it. */
export const BELL_LEAD = TRAM_LEAD + PACE / TRAVEL_PER_SECOND;
/**
 * The tram's bell. It rings from TRAM_LEAD lane-seconds before a tram can touch any square until
 * that tram has passed. It reads lane time only, so switching Helper never cuts a bell short.
 */
export function tramBell(row: Row, tau: number): boolean {
  if (row.kind !== "tram" || !row.lane) return false;
  const l = row.lane;
  // A loop, not `some`: views ask this many times a frame, and a callback would be made each time.
  for (let i = 0; i < l.things.length; i++) {
    const s = laneS(l, l.things[i], tau),
      reach = tramReach(l.things[i]);
    // Distance still to go before the tram can reach the playfield, measured around the loop.
    if ((s > -reach && s < reach) || wrap(-reach - s, l.period) <= l.speed * BELL_LEAD) return true;
  }
  return false;
}

/** Everything a view draws on one row at this moment: centre column, length and direction. */
export type Visible = { kind: ThingKind; length: number; x: number; dir: 1 | -1 };
export function visibleThings(row: Row, tau: number): Visible[] {
  if (!row.lane) return [];
  const l = row.lane;
  return l.things
    .map((t) => ({ kind: t.kind, length: t.length, x: thingX(l, t, tau), dir: l.dir }))
    .filter((v) => v.x + v.length / 2 > EDGE_LO - 1 && v.x - v.length / 2 < EDGE_HI + 1);
}
