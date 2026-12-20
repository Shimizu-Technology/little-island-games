/**
 * Lagoon Run feel constants. World units are metres; the track runs along +distance.
 * Every number a player can feel lives here so tuning never hunts through the engine.
 */
/** Kai's standing height. The genre reference is measured in runner heights (H). */
export const KAI_H = 1.55;
/** Lane spacing ≈ 2 H. */
export const LANE_WIDTH = 3.1;
export const LANES = 3;
/** Lane change: ease-out, 0.14 s at the start of a run, 0.12 s at top speed. */
export const LANE_SECONDS = .14, LANE_SECONDS_FAST = .12;
/** Kai's collision box. */
export const RUNNER_HALF_WIDTH = .38, RUNNER_HEIGHT = 1.55, ROLL_HEIGHT = .72, RUNNER_HALF_DEPTH = .3;

/**
 * A jump covers a constant distance, so airtime shrinks as the run speeds up
 * (≈0.8 s at the start, ≈0.42 s at top speed in the reference). Apex stays fixed.
 */
export const JUMP_APEX = 1.9, JUMP_METRES = 13.6, JUMP_MIN_SECONDS = .42, JUMP_MAX_SECONDS = .8;
export const SUPER_APEX = 4.4, SUPER_STRETCH = 1.7;
export const jumpSeconds = (speed: number, sandals = false) => Math.min(JUMP_MAX_SECONDS, Math.max(JUMP_MIN_SECONDS, JUMP_METRES / Math.max(1, speed))) * (sandals ? SUPER_STRETCH : 1);
export const jumpGravity = (seconds: number, apex: number) => 8 * apex / seconds ** 2;
/** Swipe down in the air slams Kai to the ground, then rolls. */
export const SLAM_VELOCITY = -26;
export const ROLL_SECONDS = .42;
export const INPUT_BUFFER = .16, COYOTE_SECONDS = .1;
/** Height Kai can step up without jumping (ramp seams, roof lips). */
export const STEP_UP = .35;

/** Obstacle heights. */
export const HURDLE_TOP = .95, BAR_BOTTOM = 1.1, BAR_TOP = 2.3, BLOCK_TOP = 2.6, TROLLEY_TOP = 3.1;
export const CAR_LENGTH = 11, RAMP_LENGTH = 8;

/** Forward speed, metres per second. */
/** Endless: ≈11 H/s at the start, ramping linearly to ≈1.9× in about 3.3 minutes, then flat. */
export const ENDLESS_START = 15.5, ENDLESS_MAX = 29, ENDLESS_RAMP_METRES = 4400;
export const LEARN_SPEED = 7.5;
export const HELPER_SPEED = .84;
/** Levels ramp from their base speed to this multiple over the course. */
export const LEVEL_RAMP = 1.2;
export const MARKER_METRES = 60;
/** Three stars: no hits and this many shells per trail marker (the 3D course's shell density). */
export const SHELLS_PER_MARKER = 6;

/** After a crash Kai keeps running through obstacles while blinking. */
export const CRASH_SECONDS = .55, RECOVER_SECONDS = 2.2;
/**
 * A hit slows Kai at once to this share of cruising speed: a side bump is a stagger, a head-on crash nearly a stop.
 * Speed then eases back by PACE_RECOVERY a second: 1.1 s after a bump, 1.9 s after a crash's stop, which is
 * before the blink ends.
 */
export const BUMP_PACE = .55, CRASH_PACE = .25, PACE_RECOVERY = .4;
/**
 * A slowed runner in the air may graze a top by this much. They cross it in shorter steps than at full speed, so a jump
 * that only just clears it unhit would otherwise touch its far edge. It is the most a runner falls in one step.
 */
export const SLOWED_GRAZE = .13;
/** After a hit the crab stays close for this long. A second hit inside it is a catch, and costs a heart. */
export const WOBBLE_SECONDS = 5;

export const POWER_SECONDS = { magnet: 10, kite: 7.5, sandals: 11 } as const;
export const KITE_HEIGHT = 6.2;
export const MAGNET_REACH = 18;

/** How far ahead the course is generated and drawn. */
export const VIEW_AHEAD = 190, KEEP_BEHIND = 16;
/** Shell lines at ≈2.3 H spacing. */
export const SHELL_SPACING = 3.6;
export const laneX = (lane: number) => (lane - 1) * LANE_WIDTH;
