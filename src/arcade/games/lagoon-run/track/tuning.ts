/**
 * Lagoon Run feel constants. World units are metres; the track runs along +distance.
 * Every number a player can feel lives here so tuning never hunts through the engine.
 */
export const LANE_WIDTH = 2.5;
export const LANES = 3;
/** Lane change: ease-out over this many seconds. */
export const LANE_SECONDS = .17;
/** Kai's collision box. */
export const RUNNER_HALF_WIDTH = .38, RUNNER_HEIGHT = 1.55, ROLL_HEIGHT = .72, RUNNER_HALF_DEPTH = .3;

export const JUMP_APEX = 1.45, JUMP_SECONDS = .62;
export const SUPER_APEX = 3.9, SUPER_SECONDS = 1.02;
export const GRAVITY = 8 * JUMP_APEX / JUMP_SECONDS ** 2;
export const JUMP_VELOCITY = GRAVITY * JUMP_SECONDS / 2;
/** Spring Sandals keep normal gravity feel by using their own arc. */
export const SUPER_GRAVITY = 8 * SUPER_APEX / SUPER_SECONDS ** 2;
export const SUPER_VELOCITY = SUPER_GRAVITY * SUPER_SECONDS / 2;
/** Swipe down in the air slams Kai to the ground, then rolls. */
export const SLAM_VELOCITY = -26;
export const ROLL_SECONDS = .58;
export const INPUT_BUFFER = .16, COYOTE_SECONDS = .1;
/** Height Kai can step up without jumping (ramp seams, roof lips). */
export const STEP_UP = .35;

/** Obstacle heights. */
export const HURDLE_TOP = .95, BAR_BOTTOM = 1.1, BAR_TOP = 2.3, BLOCK_TOP = 2.6, TROLLEY_TOP = 3.1;
export const CAR_LENGTH = 11, RAMP_LENGTH = 8;

/** Forward speed, metres per second. */
export const ENDLESS_START = 12.5, ENDLESS_MAX = 25, ENDLESS_RAMP_METRES = 3200;
export const LEARN_SPEED = 7.5;
export const HELPER_SPEED = .84;
/** Levels ramp from their base speed to this multiple over the course. */
export const LEVEL_RAMP = 1.22;
export const MARKER_METRES = 50;

/** After a crash Kai keeps running through obstacles while blinking. */
export const CRASH_SECONDS = .55, RECOVER_SECONDS = 2.2;
/** A second side bump inside this window costs a heart. */
export const WOBBLE_SECONDS = 3.5;

export const POWER_SECONDS = { magnet: 10, kite: 7.5, sandals: 11 } as const;
export const KITE_HEIGHT = 6.2;
export const MAGNET_REACH = 18;

/** How far ahead the course is generated and drawn. */
export const VIEW_AHEAD = 190, KEEP_BEHIND = 16;
export const SHELL_SPACING = 2.6;
export const laneX = (lane: number) => (lane - 1) * LANE_WIDTH;
