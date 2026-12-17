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
export const TRAVEL_PER_SECOND = 1200;
export const PACE = 5;
export const HELPER_PACE = 4;
/**
 * Two float sums of the same total time may differ in their last bits; a total this close below a
 * whole tick counts as that tick. The remainder is kept, signed, so nothing is lost.
 */
export const TICK_SLACK = 1e-7;

/** Hop time 0.15 s, progress linear in time; the view applies the ease-out. */
export const HOP_SECONDS = 0.15;
export const HOP_TICKS = Math.round(HOP_SECONDS * TICKS_PER_SECOND);
/** Mid-hop the Islander counts as on the row they are hopping to from this tick on. */
export const HOP_SWITCH_TICKS = HOP_TICKS / 2;
export const QUEUE_MAX = 2;

/** A hit protects for 1.2 s; the last hit plays about a second before the round ends. */
export const PROTECT_TICKS = 288;
export const ENDING_TICKS = 240;
export const HEARTS = 3;
export const HELPER_HEARTS = 5;
export const heartsFor = (helper: boolean) => (helper ? HELPER_HEARTS : HEARTS);

/** A child can hop back as far as this many rows behind the furthest row reached. */
export const BACK_ROWS = 8;
export const POINTS_PER_ROW = 10;
export const STRETCH_ROWS = 10;

/** The Islander's half width, less the 0.15 a drawn vehicle may be shorter at each end. */
export const HIT_PAD = 0.15;

/**
 * Tram bell, in lane-seconds, the same for both Helper settings: it starts this long before the
 * tram can touch any square and rings until the tram has passed. That is 2.05 s of real time, or
 * 2.05 / 0.8 = 2.56 s with Helper, however Helper is switched during the approach.
 */
export const TRAM_LEAD = 2.05;
/** Lane-seconds of silence between two trams' bells: at least 3 s of real time at any pace. */
export const TRAM_QUIET = 3;
/** A tram is 3 cars of 3 squares (shared contract). */
export const TRAM_LENGTH = 3 * 3;

/** Lengths along the lane in whole squares (shared contract). */
export const LENGTHS = { car: 2, bus: 3, tram: TRAM_LENGTH, raft: 2, log3: 3, log4: 4, canoe: 3 } as const;
export type ThingKind = keyof typeof LENGTHS;
export type RideKind = "raft" | "log3" | "log4" | "canoe";
export type VehicleKind = "car" | "bus";

/** Band sizes (spec: World): rest strips 1–2 rows, roads and lagoons 1–4, a tram crossing 1. */
export const REST_BAND_MAX = 2;
export const LANE_BAND_MAX = 4;
/**
 * Every water lane repeats in one of these whole numbers of lane-seconds before its speed scale,
 * so two neighbouring water rows repeat together within 60 and the waiting rule can be checked at
 * every moment of their joint loop.
 */
export const WATER_LOOPS = [20, 30] as const;

/** About one shell for every three rows (spec: Goals). */
export const ROWS_PER_SHELL = 3;

/** Fairness (spec: World, Fairness). */
export const REACTION_TICKS = Math.round(0.35 * TICKS_PER_SECOND);
export const WAIT_EDGE_SECONDS = 1.25;
export const WAIT_UP_SECONDS = 3;

/** Bounds that keep a saved state small and finite. */
export const MAX_TICKS = TICKS_PER_SECOND * 60 * 60 * 6;
export const MAX_ROW = 100000;
