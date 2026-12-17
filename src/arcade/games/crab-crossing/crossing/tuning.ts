/**
 * Crossing rules in seconds and squares (spec: World, Hits, Helper; shared p1.02/p1.03 contract).
 * One square is one unit. Columns 0..8 left to right facing forward, column 4 in the middle.
 * Rows count up going forward; row 0 is the start row.
 *
 * Time is simulated in whole ticks of 1/240 s, so the outcome depends only on the total time and
 * the inputs, never on how the caller cuts that time into steps. Lane travel is counted in integer
 * units of 1/1200 s of lane movement: a tick adds 5 units, or 4 with Helper (0.8 of the speed).
 */
export const COLS = 9;
export const MID = 4;
/** The playfield's outer edges: a centre beyond these is off the field. */
export const EDGE_LO = -0.5;
export const EDGE_HI = 8.5;

export const TICKS_PER_SECOND = 240;
export const TICK = 1 / TICKS_PER_SECOND;
export const TRAVEL_PER_SECOND = 1200;
export const PACE = 5;
export const HELPER_PACE = 4;
export const HELPER_SPEED = HELPER_PACE / PACE;

/** Hop time 0.15 s, progress linear in time; the view applies the ease-out. */
export const HOP_SECONDS = 0.15;
export const HOP_TICKS = 36;
/** Mid-hop the Islander counts as on the row they are hopping to from this tick on. */
export const HOP_SWITCH_TICKS = HOP_TICKS / 2;
export const QUEUE_MAX = 2;

/** A hit protects for 1.2 s; the last hit plays about a second before the round ends. */
export const PROTECT_TICKS = 288;
export const ENDING_TICKS = 240;
export const HEARTS = 3;
export const HELPER_HEARTS = 5;

/** A child can hop back as far as this many rows behind the furthest row reached. */
export const BACK_ROWS = 8;
export const POINTS_PER_ROW = 10;
export const STRETCH_ROWS = 10;

/** The Islander's half width, less the 0.15 a drawn vehicle may be shorter at each end. */
export const HIT_PAD = 0.15;

/** Tram bell lead in lane-travel seconds: 1.6 s real, or 2.05 / 0.8 = 2.56 s real with Helper. */
export const TRAM_LEAD = 1.6;
export const HELPER_TRAM_LEAD = 2.05;
export const TRAM_CARS = 3;
export const TRAM_CAR = 3;
export const TRAM_LENGTH = TRAM_CARS * TRAM_CAR;

/** Lengths along the lane in whole squares (shared contract). */
export const LENGTHS = { car: 2, bus: 3, tram: TRAM_LENGTH, raft: 2, log3: 3, log4: 4, canoe: 3 } as const;
export type ThingKind = keyof typeof LENGTHS;
export type RideKind = "raft" | "log3" | "log4" | "canoe";
export type VehicleKind = "car" | "bus";

/** Fairness (spec: World, Fairness). */
export const REACTION_SECONDS = 0.35;
export const REACTION_TICKS = 84;
export const WAIT_EDGE_SECONDS = 1.25;
export const WAIT_UP_SECONDS = 3;

/** Bounds that keep a saved state small and finite. */
export const MAX_TICKS = TICKS_PER_SECOND * 60 * 60 * 6;
export const MAX_ROW = 100000;
