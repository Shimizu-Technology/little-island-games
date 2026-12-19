/**
 * The known 20-point solo Free Play match (spec-beach-ball: "user journey 3"), as one finger that watches the
 * court and slides the child's paddle. It only ever makes the touches a child could make, so the engine's own
 * rules score every point, move every tier on and start the moving tide. The same player drives the rules
 * tests (tests/helpers/beach-free.ts) and the watchable fixture on the Pause sheet of a test build.
 */
import { CONTACT_Y, PADDLE_Y, TICKS_PER_SECOND, TIDE_RATE, WALL_HI, WALL_LO } from './constants';
import { FREE_TIERS } from './court';
import type { BeachDriverRun, DeepReadonly } from './run';
import { live, type Ball, type BeachPlayState } from './state';

/** The fixture's start: this seed, with a gentle Bibi, no Helper and the first serve to the child. */
export const LADDER_START = { level: 'endless', seed: 20, helper: false, mode: 'solo', strength: 'gentle', opening: 0 } as const;
/** How far off the ball's path the paddle stands, which sends the ball to the side Bibi is not on. */
const ASIDE = 26;

/** Where a ball will cross Seat 0's contact line, with its side-wall bounces folded in. */
function crossing(b: DeepReadonly<Ball>) {
  const span = WALL_HI - WALL_LO,
    flat = b.x + (b.vx * (CONTACT_Y[0] - b.y)) / b.vy - WALL_LO,
    folded = ((flat % (2 * span)) + 2 * span) % (2 * span);
  return WALL_LO + (folded > span ? 2 * span - folded : folded);
}

/**
 * Where the finger goes now, or null to leave it where it is. The child stands off-centre to send each ball
 * toward the side Bibi is not on. Once for every three of the child's points, they stand aside and let Bibi
 * score one in between.
 */
export function ladderTarget(s: DeepReadonly<BeachPlayState>): number | null {
  const soonest = s.balls
    .filter(b => live(b) && b.vy > 0 && b.y <= CONTACT_Y[0])
    .sort((a, b) => (CONTACT_Y[0] - a.y) / a.vy - (CONTACT_Y[0] - b.y) / b.vy)[0];
  if (!soonest) return null;
  const x = crossing(soonest),
    giving = s.points[1] < Math.floor((s.points[0] + 1) / 3),
    // Standing left of the ball sends it right, and the other way round.
    aside = s.paddles[1].x < 180 ? -ASIDE : ASIDE,
    target = giving ? (x < 180 ? 310 : 50) : x + aside;
  return Math.round(target * 10) / 10;
}

/** The fixture's finger. No touch, key or reader uses this id. */
const FINGER = -4;
/** The moving tide plays for one whole swing of the float ring before the fixture finishes. */
export const TIDE_SHOWN_TICKS = Math.ceil(((2 * Math.PI) / TIDE_RATE) * TICKS_PER_SECOND);

/**
 * Plays the fixture on a running match, once before each drawn frame. It puts its finger down, taps when
 * "Tap to continue" waits after a pause, and presses Finish after the last beach's tide has swung once.
 */
export class LadderPlayer {
  private finishing = false;
  play(run: BeachDriverRun) {
    const s = run.state;
    if (!run.active || s.phase !== 'play') return;
    if (s.hold === 'tap') run.readerTap();
    if (s.hold !== 'none' || this.finishing) return;
    if (s.paddles[0].finger === null) run.touchDown(FINGER, s.paddles[0].x, PADDLE_Y[0]);
    const x = ladderTarget(s);
    if (x !== null) run.touchMove(FINGER, x, PADDLE_Y[0]);
    if (s.tier === FREE_TIERS - 1 && s.tideClock >= TIDE_SHOWN_TICKS) {
      this.finishing = true;
      run.finish();
    }
  }
}
