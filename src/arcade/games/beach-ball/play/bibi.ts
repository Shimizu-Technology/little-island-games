/**
 * Bibi's visible, deterministic miss model (spec-beach-ball: "Computer opponent ("Bibi"):
 * deterministic miss model, reach proof, and tiring"). Every function here is pure. The rules call
 * them in the tick order the spec sets, and the validator and the tests read the same functions,
 * so the rules and the checks can never disagree.
 *
 * Bibi watches one ball at a time: the soonest one coming toward her inside her sight zone. On
 * seeing it, on switching to another ball, and whenever her ball bounces off a side wall or the
 * float ring, she holds still for her reaction delay. Then she moves toward where the ball's straight
 * path will cross her contact line, shifted toward the open corner. She never reflects that path off
 * a wall, so a bank shot pulls her the wrong way first. After 6 returns since the last point she
 * tires, and after 8 she rests in the middle until the next point, letting every ball through.
 */
import {
  BIBI_ATTACK,
  BIBI_HELPER_REACTION,
  BIBI_HELPER_SPEED,
  BIBI_LEFT_CORNER,
  BIBI_LOOK,
  BIBI_REACTION,
  BIBI_REST,
  BIBI_RIGHT_CORNER,
  BIBI_SIGHT,
  BIBI_SPEED,
  BIBI_TIE,
  BIBI_TIRED,
  BIBI_TIRED_PACE,
  BIBI_TIRED_REACTION,
  CAP_R,
  CONTACT_Y,
  MID_X,
  OFFSET_BEND,
  PADDLE_W,
  SPAN,
  WALL_HI,
  WALL_LO,
  railMax,
  railMin,
  ticksOf,
} from "./constants";
import type { Bibi, Strength } from "./state";

/** The position of a strength in Bibi's lists: 0 for Gentle, 1 for Steady and 2 for Zippy. */
export const strengthIndex = (strength: Strength) => (strength === "gentle" ? 0 : strength === "steady" ? 1 : 2);

/** The parts of a ball Bibi looks at. */
export type Seen = { x: number; y: number; vx: number; vy: number; wait: number };

/** Her contact line: the ball's centre touches her paddle's front face at y = 89. */
const LINE = CONTACT_Y[1];
/** Her flat half-width, 33 u: the distance from her paddle's centre to either cap's centre. */
const HALF = PADDLE_W / 2 - CAP_R;

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

/** Her top speed in u/s for this strength, slower with Helper on. */
export function bibiSpeed(strength: Strength, helper: boolean) {
  return BIBI_SPEED[strengthIndex(strength)] * (helper ? BIBI_HELPER_SPEED : 1);
}

/** Her reaction delay in whole ticks, longer with Helper on and longer again once she is tired. */
export function reactionTicks(strength: Strength, helper: boolean, tired: boolean) {
  return ticksOf(BIBI_REACTION[strengthIndex(strength)] * (helper ? BIBI_HELPER_REACTION : 1) + (tired ? BIBI_TIRED_REACTION : 0));
}

/** She is tired from her 6th return since the last point. */
export const bibiTired = (b: Pick<Bibi, "returns">) => b.returns >= BIBI_TIRED;
/** She rests from her 8th return since the last point, until the next point on either ball. */
export const bibiResting = (b: Pick<Bibi, "returns">) => b.returns >= BIBI_REST;

/** The share of her top speed she moves at: all of it, then 0.70 going for return 7 and 0.40 going for return 8. */
export function bibiPace(returns: number) {
  return returns < BIBI_TIRED ? 1 : BIBI_TIRED_PACE[Math.min(BIBI_TIRED_PACE.length - 1, returns - BIBI_TIRED)];
}

/**
 * A ball is a threat to Bibi when it is live, moving toward her, not yet past her contact line, and
 * inside her sight zone. Its time to her contact line is then `(y − 89) / (−vy)`; otherwise null.
 */
export function threatEta(b: Seen, strength: Strength): number | null {
  if (b.wait !== 0 || !(b.vy < 0) || b.y < LINE || b.y > LINE + BIBI_SIGHT[strengthIndex(strength)]) return null;
  return (b.y - LINE) / -b.vy;
}

/**
 * The ball Bibi tracks this tick, from the balls at the tick's start. She keeps her ball while no
 * other threat is sooner than it by more than 1e-9 s. Otherwise she takes the soonest threat; two
 * within 1e-9 s of each other go to the one nearer her paddle, and then to the lower index. With no
 * threat she tracks nothing.
 */
export function pickThreat(balls: readonly Seen[], strength: Strength, current: number | null, paddleX: number): number | null {
  let best: number | null = null,
    bestEta = Infinity;
  for (let i = 0; i < balls.length; i++) {
    const eta = threatEta(balls[i], strength);
    if (eta === null) continue;
    const sooner = eta < bestEta - BIBI_TIE,
      tie = !sooner && eta <= bestEta + BIBI_TIE,
      nearer = best !== null && Math.abs(balls[i].x - paddleX) < Math.abs(balls[best].x - paddleX);
    // A tie keeps the lower index unless the later ball is strictly nearer her paddle.
    if (sooner || (tie && nearer)) {
      best = i;
      bestEta = eta;
    }
  }
  if (current === null || best === current || current >= balls.length) return best;
  const kept = threatEta(balls[current], strength);
  // Her own ball stays hers unless another threat is now clearly sooner.
  return kept !== null && bestEta >= kept - BIBI_TIE ? current : best;
}

/**
 * Where she expects her ball to cross her contact line: straight along its current path, looking
 * at most `lookAhead` along the court, and never reflected off a wall.
 */
export function predictX(b: Seen, strength: Strength) {
  const along = Math.min(Math.max(0, b.y - LINE), BIBI_LOOK[strengthIndex(strength)]);
  return clamp(b.x + (b.vx / Math.abs(b.vy)) * along, WALL_LO, WALL_HI);
}

/**
 * Her signed shift from the predicted crossing, which angles her return toward the open corner
 * away from the child's paddle. Aiming right, she stands left of the ball so it strikes her right
 * half, and the other way round; it never exceeds her 33 u flat half-width.
 */
export function attackOffset(predX: number, childX: number, strength: Strength) {
  const goal = childX < MID_X ? BIBI_RIGHT_CORNER : BIBI_LEFT_CORNER,
    slope = (goal - predX) / SPAN,
    sinWant = slope / Math.sqrt(1 + slope * slope);
  return -clamp(sinWant / OFFSET_BEND, -1, 1) * HALF * BIBI_ATTACK[strengthIndex(strength)];
}

/** Where she moves to for her ball, on her own rail. */
export function bibiTarget(b: Seen, childX: number, strength: Strength) {
  const predX = predictX(b, strength);
  return clamp(predX + attackOffset(predX, childX, strength), railMin(PADDLE_W), railMax(PADDLE_W));
}
