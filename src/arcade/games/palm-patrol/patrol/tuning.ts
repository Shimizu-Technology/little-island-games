/**
 * Palm Patrol's arcade rules in playfield units (u) and seconds (spec-palm-patrol: "One set of
 * measurements", "Movement, thumb clearance and touch rules", "Weapons", "Formations", "Dive
 * telegraph", "Hit, capture", "Pausing and Helper mid-round").
 *
 * The playfield is 360 × 600 u. x grows to the right, y grows down the screen: the canopy is near
 * y = 0 and the beach near y = 600.
 *
 * Time is simulated in whole ticks of 1/300 s, so the round depends only on the total time and the
 * inputs, never on how the caller cuts that time into steps. 300 is the smallest rate at which
 * every timer in the spec is a whole number of ticks (0.22 s toss, 0.60 / 0.75 s telegraph,
 * 1.5 / 1.8 s entry, 5.85 s breathing).
 */
export const TICKS_PER_SECOND = 300;
/**
 * Two float sums of the same total time may differ in their last bits; a total this close below a
 * whole tick counts as that tick. The remainder is kept, signed, so nothing is lost.
 */
export const TICK_SLACK = 1e-7;
/** The longest step taken at once; a hidden app pauses instead of catching up. */
export const MAX_STEP_SECONDS = 1;
export const ticksOf = (seconds: number) => Math.round(seconds * TICKS_PER_SECOND);

export const FIELD_W = 360;
export const FIELD_H = 600;
export const MID_X = FIELD_W / 2;

/** The Islander's beach rail. */
export const RAIL_Y = 515;
export const RAIL_MIN = 28;
export const RAIL_MAX = 332;
/** A touch this near the Islander tracks 1:1; further away the Islander sprints to it. */
export const NEAR_TOUCH = 36;
/** A sprint locks to the finger once this near, and tossing may start. */
export const LOCK = 18;
export const SPRINT_SPEED = 960;

/** One volley every 0.22 s (4.55 a second), climbing at 560 u/s from y = 495 (0.884 s to the top). */
export const FIRE_TICKS = ticksOf(0.22);
export const HUSK_SPEED = 560;
export const HUSK_START_Y = 495;
/** A husk is gone once its centre reaches the top of the playfield. */
export const HUSK_TOP = 0;
export const HUSK_RADIUS = 6;
export const MAX_VOLLEYS = 5;
export const MAX_HUSKS = 12;
/** The most husks in one volley: 1, or 2 while Twin Toss runs. */
export const VOLLEY_HUSKS = 2;
export const POINTS_PER_BEETLE = 40;
export const MAX_SCORE = 99999999;

/** Beetle half sizes: standard 36 × 42 u, Crown 1.5× (54 × 63 u). */
export const BEETLE_RX = 18;
export const BEETLE_RY = 21;
export const CROWN_RX = 27;
export const CROWN_RY = 31.5;
/** Outer beetle edges stay inside these margins. */
export const EDGE_LO = 10;
export const EDGE_HI = 350;

/** Formation rows and spacing. Standard: 93/149/205, 52 u columns ±12%. Crown: 77/141/205, 56 u ±10%. */
export const STANDARD_ROWS = [93, 149, 205] as const;
export const STANDARD_PITCH = 52;
export const STANDARD_BREATH = 0.12;
export const CROWN_ROWS = [77, 141, 205] as const;
export const CROWN_PITCH = 56;
export const CROWN_BREATH = 0.1;
/** Columns breathe at 0.171 Hz (a 5.85 s period); rows bob ±3 u three times a breath. */
export const BREATH_TICKS = ticksOf(5.85);
export const BOB = 3;
export const BOB_TICKS = BREATH_TICKS / 3;
/** The lowest base row a living beetle may stand on, and its centre with bob. */
export const FLOOR = 205;
export const FLOOR_TOP = FLOOR + BOB;

/** A wave swoops in over 1.5 s (1.8 s with Helper); side arcs wait 0.5 s behind a canopy glow. */
export const ENTRY_TICKS = ticksOf(1.5);
export const HELPER_ENTRY_TICKS = ticksOf(1.8);
export const GLOW_SHARE = 1 / 3;

/** AR-05: 15 s of active play (entry included) at most, then a 2 s breather; 2 s between waves. */
export const BURST_TICKS = ticksOf(15);
export const BREATHER_TICKS = ticksOf(2);
export const BREAK_TICKS = ticksOf(2);

/** Dive telegraph: 0.60 s (0.75 s with Helper), looping up and outward 24 u. */
export const TELEGRAPH_TICKS = ticksOf(0.6);
export const HELPER_TELEGRAPH_TICKS = ticksOf(0.75);
export const LOOP = 24;
/** Helper slows sway and dives to 0.82 of their speed, and spaces dives by 1 / 0.82. */
export const HELPER_SPEED = 0.82;
/** An S-curve dive weaves ±30 u every 240 u of descent; an aimed dive's drift is at most 0.6 u per u. */
export const S_AMP = 30;
export const S_WAVE = 240;
export const AIM_SLOPE_MAX = 0.6;
/** A beetle sent back flies straight to its own slot at 260 u/s. */
export const RETURN_SPEED = 260;

/** Three leaf shields of 3 bumps, touched by a diving beetle's bottom edge. */
export const SHIELD_Y = 450;
export const SHIELD_X = [72, 180, 288] as const;
export const SHIELD_BUMPS = 3;
export const SHIELD_REACH = 38;
/** The palms: a beetle's centre crossing here costs a heart. A beetle at or below ZONE_Y overlaps them. */
export const PALM_Y = 500;
export const ZONE_Y = PALM_Y - BEETLE_RY;

/** Breeze shields: 2.0 s at the start of a round, 1.8 s after a lost heart. */
export const START_BREEZE_TICKS = ticksOf(2);
export const HEART_BREEZE_TICKS = ticksOf(1.8);
export const HEARTS = 3;
export const HELPER_HEARTS = 5;
export const heartsFor = (helper: boolean) => (helper ? HELPER_HEARTS : HEARTS);

/** Back from a pause: a 3, 2, 1 count of 1.5 s. */
export const COUNT_TICKS = ticksOf(1.5);
/**
 * The beats that end a round: 0.6 s while a cleared level's falling bubbles glide to the Islander, 1.2 s
 * when the level's last beetle was the Crown, so its whole celebration plays, and 1.0 s on the sand when
 * the hearts are gone. All ignore play input.
 */
export const CLEAR_BEAT_TICKS = ticksOf(0.6);
export const CROWN_BEAT_TICKS = ticksOf(1.2);
export const END_BEAT_TICKS = ticksOf(1);

/**
 * Power-up bubbles (spec-palm-patrol: "Power-ups"). One drops on a wave's third netted beetle (from
 * Endless Wave 4), falls straight down at 42 u/s and is caught by the Islander while its centre is in
 * y 485–540 and within 40 u of the launcher. Below y 540 it is gone.
 */
export const DROP_ON = 3;
export const ENDLESS_FIRST_DROP = 4;
export const BUBBLE_SPEED = 42;
export const CATCH_TOP = 485;
export const CATCH_BOTTOM = 540;
export const CATCH_REACH = 40;
/** The highest a bubble can start: a beetle netted just inside the top edge (a Crown's half-height above y = 0, less a husk step). */
export const BUBBLE_TOP = -40;
/** Twin Toss: 8.0 s of entry and fight play, two husks 14 u either side of clamp(launcher, 38, 322). */
export const TWIN_TICKS = ticksOf(8);
export const TWIN_GAP = 14;
export const TWIN_MIN = 38;
export const TWIN_MAX = 322;
/** Every husk starts inside [24, 336]: on the rail, or one side of a Twin Toss pair. */
export const HUSK_MIN = TWIN_MIN - TWIN_GAP;
export const HUSK_MAX = TWIN_MAX + TWIN_GAP;
/** Leaf Repair with every active shield full: a 3.0 s breeze shield over the palms. */
export const REPAIR_BREEZE_TICKS = ticksOf(3);
/** A netted beetle floats up for 0.45 s at 170 u/s. */
export const NET_TICKS = ticksOf(0.45);
export const NET_RISE = 170;

export const ARMOR_HP = 2;
export const CROWN_HP = 5;
export const MAX_BEETLES = 15;
/** Six hours of play keeps a state small and finite. */
export const MAX_TICKS = TICKS_PER_SECOND * 60 * 60 * 6;
