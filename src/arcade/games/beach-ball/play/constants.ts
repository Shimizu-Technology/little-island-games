/**
 * Beach Ball's court in logical units (u) and seconds (spec-beach-ball: "One set of measurements"
 * and "Controls, touch ownership, and return physics"). Every device plays this same court.
 *
 * x grows to the right and y grows down the screen. Seat 0 (the child, or Player 1) defends the
 * bottom end near y = 600, and Seat 1 (Bibi, or Player 2) defends the top end near y = 0.
 *
 * Time runs in whole ticks of 1/500 s, so a match depends only on the total time and the inputs,
 * never on how the caller cuts that time into steps. 500 is the smallest rate at which every timer
 * the spec names is a whole number of ticks, Helper's longer reaction delays included.
 */
export const TICKS_PER_SECOND = 500;
export const TICK = 1 / TICKS_PER_SECOND;
/**
 * Two float sums of the same total time may differ in their last bits, so a total this close below
 * a whole tick counts as that tick. The signed remainder is kept, so no time is lost.
 */
export const TICK_SLACK = 1e-7;
/** The longest step taken at once. A hidden app pauses instead of catching up. */
export const MAX_STEP_SECONDS = 1;
export const ticksOf = (seconds: number) => Math.round(seconds * TICKS_PER_SECOND);

/** The court is 360 u wide and 600 u tall, with its middle line at y = 300. */
export const W = 360;
export const H = 600;
export const MID_X = W / 2;
export const MID_Y = H / 2;

/** The beach ball's radius is 14 u, so it is 28 u across. */
export const R = 14;

/** A paddle is 86 u wide, or 116 u with Helper on. Bibi's paddle is always 86 u. */
export const PADDLE_W = 86;
export const HELPER_PADDLE_W = 116;
/** A paddle is a capsule 20 u thick with 10 u round caps. */
export const PADDLE_T = 20;
export const CAP_R = PADDLE_T / 2;
/** The paddle centres, indexed by seat. */
export const PADDLE_Y = [535, 65] as const;
/** The paddles' front faces, indexed by seat. */
export const FACE_Y = [PADDLE_Y[0] - CAP_R, PADDLE_Y[1] + CAP_R] as const;
/** The planes the ball's centre touches the front faces on, indexed by seat. */
export const CONTACT_Y = [FACE_Y[0] - R, FACE_Y[1] + R] as const;
/** The ball travels 422 u between the two contact planes. */
export const SPAN = CONTACT_Y[0] - CONTACT_Y[1];
/** A cap's radius plus the ball's radius: the distance at which the ball touches a paddle. */
export const CAP_REACH = CAP_R + R;

/** The lowest and highest centre x a paddle of this width may take on its rail. */
export function railMin(width: number) {
  "worklet";
  return width / 2;
}
export function railMax(width: number) {
  "worklet";
  return W - width / 2;
}

/** A ball scores once its centre is past an end line by its radius. Seat 0 scores at the top. */
export const GOAL_TOP = -R;
export const GOAL_BOTTOM = H + R;

/** The ball's centre touches a side wall at these x values. */
export const WALL_LO = R;
export const WALL_HI = W - R;
/** After a wall hit the ball steps this far inside the wall. */
export const WALL_INSET = 0.5;
/** After a wall hit the ball moves inward at least this fast. */
export const MIN_WALL_VX = 24;
/** After a wall hit the ball moves along the court at least this fast, or slower with Helper on. */
export const MIN_VY = 110;
export const HELPER_MIN_VY = 92;
/** After a wall hit the ball keeps at least this share of its serve speed. */
export const WALL_SPEED_FLOOR = 0.85;

/** Seat ownership: a touch at or below this line claims Seat 0, a touch above it claims Seat 1. */
export const SEAT_LINE = MID_Y;
/** A touch this near the paddle centre tracks 1:1 at once. */
export const NEAR_TOUCH = 48;
/** A touch further away glides the paddle there at this speed, locking 1:1 once this near. */
export const GLIDE_SPEED = 1080;
export const LOCK = 18;
/** The smoothed paddle velocity stays within this, and decays at this rate when the paddle is still. */
export const PVX_MAX = 600;
export const PVX_DECAY = 20;

/** Below this paddle speed a return is a still block; above it, a flick. */
export const FLICK_DEADZONE = 40;
/** A flick reaches full strength this far above the dead zone (at 600 u/s). */
export const FLICK_RANGE = PVX_MAX - FLICK_DEADZONE;
/** How much the contact offset and the flick bend the return. */
export const OFFSET_BEND = 0.72;
export const FLICK_BEND = 0.3;
/** The sine of the widest return, 55.1° from straight along the court. */
export const MAX_SIN = 0.82;
/** A still block returns at the incoming speed; a flick at 1.04× rising to 1.22×. */
export const BLOCK_RETURN = 1;
export const FLICK_RETURN = 1.04;
export const FLICK_BOOST = 0.18;

/** No ball goes faster than this, or 0.84 of it with Helper on (378 u/s). */
export const BEACH_CAP = 450;
export const HELPER_SPEED = 0.84;
export const HELPER_CAP = BEACH_CAP * HELPER_SPEED;

/** Bibi's return speed by strength, in the order Gentle, Steady, Zippy. Her paddle never flicks. */
export const BIBI_RETURN = [1, 1.04, 1.08] as const;

/*
 * Bibi's visible, deterministic miss model (spec-beach-ball: "Computer opponent ("Bibi"):
 * deterministic miss model, reach proof, and tiring"). Each list below is indexed by strength in
 * the order Gentle, Steady, Zippy, and none of them has any random wobble.
 */
/** Bibi's top paddle speed in u/s. Helper on slows her to 0.85 of it. */
export const BIBI_SPEED = [76, 135, 180] as const;
export const BIBI_HELPER_SPEED = 0.85;
/** The time in seconds she holds still on seeing a ball, switching balls, or after her ball bounces. Helper on makes it 1.20 times as long. */
export const BIBI_REACTION = [0.3, 0.22, 0.2] as const;
export const BIBI_HELPER_REACTION = 1.2;
/** How far past her contact line she sees a ball coming, in u. */
export const BIBI_SIGHT = [260, 310, 350] as const;
/** How far ahead along the ball's straight path she looks, in u. She never reflects that path off a wall. */
export const BIBI_LOOK = [60, 140, 220] as const;
/** The share of her flat half-width she shifts by to angle a return toward the open corner. */
export const BIBI_ATTACK = [0, 0.7, 0.95] as const;
/** The open corners she aims for: the right one while the child is left of the middle, else the left one. */
export const BIBI_RIGHT_CORNER = 325;
export const BIBI_LEFT_CORNER = 35;
/** With no ball to watch she drifts back to the middle at this share of her top speed. */
export const BIBI_PATROL = 0.35;
/** From this many returns since the last point she is tired: she stops drifting and reacts more slowly. */
export const BIBI_TIRED = 6;
export const BIBI_TIRED_REACTION = 0.2;
/** Tired, she moves at 0.70 of her speed going for return 7 and 0.40 going for return 8. */
export const BIBI_TIRED_PACE = [0.7, 0.4] as const;
/** From this many returns she rests until the next point: she drifts to the middle and lets every ball through. */
export const BIBI_REST = 8;
export const BIBI_REST_SPEED = 0.55;
/** Two balls this close in time to her contact line are a tie, broken by the nearer ball and then the lower index. */
export const BIBI_TIE = 1e-9;

/**
 * The drop-in ring: a ball shrinks onto its serve spot for this long before it moves, and cannot be
 * touched until then. The opening faceoff is just this ring (spec: "Serve flow, point breath, Match
 * Point, and match-end celebration").
 */
export const SERVE_WAIT_TICKS = ticksOf(0.8);
/** The drop-in ring starts at three times the ball's size and shrinks to its true size. */
export const RING_SCALE = 3;
/** On a two-ball court, Ball 2's opening drop-in starts this long after Ball 1's. */
export const STAGGER_TICKS = ticksOf(0.6);
/** After a point the scoring ball waits this long before it is served again (the point breath). */
export const BREATH_TICKS = ticksOf(1.8);
/**
 * When Free Play steps up to its first two-ball tier, the new Ball 2 waits this long: its drop-in
 * ring starts 0.60 s after the ring of the ball that has just scored.
 */
export const JOIN_TICKS = BREATH_TICKS + STAGGER_TICKS;
/** Within the breath, the edge splash shows from its start for this long. */
export const SPLASH_TICKS = ticksOf(0.8);
/** Within the breath, the score pop shows from its start for this long. */
export const POP_TICKS = ticksOf(0.85);
/** Within the breath, the Match point ribbon starts this long in, 0.05 s after the pop clears. */
export const RIBBON_TICKS = ticksOf(0.9);
/** The winning point starts an on-court celebration this long before the result is final. */
export const PARTY_TICKS = ticksOf(1.6);
/** Coming back to a live rally runs a calm 3, 2, 1 count this long before play resumes. */
export const COUNT_TICKS = ticksOf(1.5);
/** The middle serve spot on an open court. */
export const SERVE_SPOT = [MID_X, MID_Y] as const;
/** The two serve lanes on a tide-pool or two-ball court, by ball: Ball 1 on the first, Ball 2 on the second. */
export const SERVE_LANES = [
  [132, 250],
  [228, 350],
] as const;
/** A serve's sideways share of its speed is at most half of this. */
export const SERVE_SPREAD = 1.05;

/**
 * The protective float ring around the tide pool, from World 2 (spec: "Protective tide-pool float
 * ring"). The ring is 30 u across its radius, and the napping turtle lies inside it. A ball touches
 * the ring once its centre is 30 + 14 = 44 u from the ring's centre, and never comes closer.
 */
export const RING_Y = MID_Y;
export const RING_R = 30;
export const RING_REACH = RING_R + R;
/** A ball leaving the ring moves away from it at least this fast, so it can never touch it twice at once. */
export const RING_LEAVE = 1;
/** In World 6 the ring glides x = 180 + sin(tideClock × 0.65) × 64, from 116 to 244 u. */
export const TIDE_SWING = 64;
export const TIDE_RATE = 0.65;
/** The sea breeze turns over as sin(t × 0.8 + ball), and World 5's gusts reverse together as sin(t × 1.3). */
export const BREEZE_RATE = 0.8;
export const GUST_RATE = 1.3;
/** An edge or flick return's spin fades by exp(−1.8 × dt). */
export const SPIN_DECAY = 1.8;

export const MAX_SCORE = 99999999;
export const HIT_POINTS = 10;
export const GOAL_POINTS = 100;
/** A match ends by itself long before this; it bounds the tick counter. */
export const MAX_TICKS = ticksOf(60 * 60);
