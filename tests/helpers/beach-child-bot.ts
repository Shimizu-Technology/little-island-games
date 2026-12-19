/**
 * The child-like test bot (spec-beach-ball: "Child-like test bot definition & required build-test
 * targets"). It plays whole Beach Ball matches as a young child would, against the new pure 3D
 * engine and against today's 2D engine, over one fixed list of 40 seeds.
 *
 * The bot is a player, not a cheat. Its eyes are `Look`: the balls' places and speeds, whether each
 * ball is waiting to be served, and its own paddle. Nothing of Bibi's is in there, so it cannot read
 * her plans. Its hand is one finger: it touches down on its paddle as the match starts, only ever
 * drags, and never lifts. Both engines are driven at 60 Hz through the inputs their boards send.
 */
import { PADDLE_CONTACT } from "../../src/arcade/action/arena";
import { beachFrameStep } from "../../src/arcade/action/controls";
import { beachLevel, beachResult, createBeach, paddleWidth as width2D, type BeachState } from "../../src/arcade/games/beach-ball/engine";
import { CONTACT_Y, TICK } from "../../src/arcade/games/beach-ball/play/constants";
import { beachPlayReduce, beachPlayStep, createBeachPlay, paddleWidth as width3D, type BeachPlayState, type Strength } from "../../src/arcade/games/beach-ball/play/engine";
import { nextRandom, type LevelId } from "../../src/arcade/types";

/** The spec's fixed 40 seeds: 1001, 8920, 16839 and so on up to 309842. */
export const SEEDS = Array.from({ length: 40 }, (_, k) => (1001 + k * 7919) >>> 0);
/** The bot's own random state for a match, so its aim errors are the same in both engines. */
export const botSeed = (matchSeed: number) => (matchSeed ^ 0x9e3779b9) >>> 0;

/**
 * Both engines are stepped at 60 Hz, and a match still going after 240 s has timed out. The product
 * owner's decision on issue #274 set this and the 0.70 s between looks below, in place of the
 * spec's 180 s and 0.35 s.
 */
export const FRAME = 1 / 60;
export const TIMEOUT_FRAMES = 14_400;

/** The bot drags at up to 200 u/s, so a 60 Hz frame moves its finger at most 3.33 u. */
export const DRAG_SPEED = 200;
/** It looks again at where its ball is heading every 0.70 s, which is 42 frames. */
export const AIM_FRAMES = 42;
/** Each look is wrong by up to this much either way, evenly spread. */
export const AIM_ERROR = 24;
/** It holds completely still once its ball is this close in time to the contact line. */
export const FINAL_HOLD = 0.1;
/** Two balls this close in time are a tie. */
const TIE = 1e-9;
/** The height its finger rests at, on its own half of the court. */
const FINGER_Y = 535;

/** Everything the bot can see: what a child could see on the screen, and nothing of Bibi's. */
export type Look = {
  balls: readonly { x: number; y: number; vx: number; vy: number; wait: number }[];
  /** The centre of the bot's own paddle, and its width. */
  paddle: number;
  width: number;
  /** The line the ball's centre touches the front of the bot's paddle on: 511 u in 3D, 513 u in 2D. */
  contactY: number;
};

/** The bot between frames: its random state, where it is dragging to, and its 0.70 s clock. */
export type Child = { rng: number; target: number; frame: number };
export const newChild = (matchSeed: number): Child => ({ rng: botSeed(matchSeed), target: 180, frame: 0 });

/** A ball's time to the bot's contact line, or null when the ball is not one it may go for. */
const etaOf = (b: Look["balls"][number], contactY: number) => (b.wait === 0 && b.vy > 0 && b.y <= contactY ? (contactY - b.y) / b.vy : null);

/**
 * The ball the bot goes for: the live ball coming toward it that reaches its contact line soonest.
 * A tie goes to the ball nearer its paddle, and then to the lower index.
 */
export function pickBall(look: Look): { index: number; eta: number } | null {
  let best: { index: number; eta: number } | null = null;
  look.balls.forEach((b, index) => {
    const eta = etaOf(b, look.contactY);
    if (eta === null) return;
    const tie = best !== null && Math.abs(eta - best.eta) <= TIE,
      nearer = best !== null && Math.abs(b.x - look.paddle) < Math.abs(look.balls[best.index].x - look.paddle);
    if (best === null || (tie ? nearer : eta < best.eta)) best = { index, eta };
  });
  return best;
}

/**
 * Where the bot aims: the ball's straight crossing of the contact line, with no wall bounces, kept on
 * the paddle's rail, plus the aim error. The rail then stops a finger dragged past its end.
 */
export function straightAim(look: Look, index: number, error: number) {
  const b = look.balls[index],
    rail = (x: number) => Math.max(look.width / 2, Math.min(360 - look.width / 2, x));
  return rail(rail(b.x + (b.vx / b.vy) * (look.contactY - b.y)) + error);
}

/**
 * One frame of the bot: where its finger is now. The 0.70 s clock runs from the match's start
 * whatever happens, and a look that falls due with no ball to go for, or inside the final hold, is
 * skipped. With no ball to go for it stays where it is.
 */
export function childFrame(child: Child, look: Look, hold = FINAL_HOLD): number {
  const due = child.frame++ % AIM_FRAMES === 0,
    ball = pickBall(look);
  if (ball === null || ball.eta <= hold) {
    child.target = look.paddle;
    return look.paddle;
  }
  if (due) {
    const [rng, r] = nextRandom(child.rng);
    child.rng = rng;
    child.target = straightAim(look, ball.index, (r * 2 - 1) * AIM_ERROR);
  }
  const step = DRAG_SPEED * FRAME;
  return look.paddle + Math.max(-step, Math.min(step, child.target - look.paddle));
}

/** One finished match, or one that timed out. */
export type MatchRun = {
  seed: number;
  won: boolean;
  timedOut: boolean;
  /** The points the child scored and the points it let in. */
  scored: number;
  conceded: number;
  /** The longest rally of one ball. */
  rally: number;
  seconds: number;
  /** How fast the child's paddle was moving at each of its touches, in u/s, for the 3D engine only. */
  touches: number[];
};
export type MatchSetup = { level?: LevelId; strength: Strength; helper?: boolean };

/** Watches a 3D match: every state before a frame, and the state after it. */
export type Watch = (before: BeachPlayState, after: BeachPlayState) => void;

/**
 * How fast the child's paddle was moving on the tick it struck a ball, when it did this frame. The
 * frame is played again a tick at a time from its start, since the speed fades within a frame.
 */
function touchSpeeds(moved: BeachPlayState, after: BeachPlayState): number[] {
  if (after.hits === moved.hits) return [];
  const speeds: number[] = [];
  for (let s = moved; s.tick < after.tick; ) {
    const next = beachPlayStep(s, { type: "tick" }, TICK);
    // A child's return turns a ball that was coming down back up the court, and adds to its rally.
    next.balls.forEach((b, i) => {
      if (b.rally > s.balls[i].rally && s.balls[i].vy > 0) speeds.push(Math.abs(next.paddles[0].pvx));
    });
    s = next;
  }
  return speeds;
}

/** One whole match against the new Bibi, played by touch. */
export function play3D(seed: number, o: MatchSetup, watch?: Watch, hold = FINAL_HOLD): MatchRun {
  const child = newChild(seed);
  const touches: number[] = [];
  let s = createBeachPlay(o.level ?? "w1-1", seed, o.helper ?? false, "solo", o.strength),
    frames = 0;
  const look = (): Look => ({ balls: s.balls, paddle: s.paddles[0].x, width: width3D(s, 0), contactY: CONTACT_Y[0] });
  s = beachPlayReduce(s, { type: "down", id: 1, x: 180, y: FINGER_Y });
  while (s.phase === "play" && frames < TIMEOUT_FRAMES) {
    const before = s,
      x = childFrame(child, look(), hold);
    if (x !== s.paddles[0].x) s = beachPlayReduce(s, { type: "move", id: 1, x, y: FINGER_Y });
    const moved = s;
    s = beachPlayStep(s, { type: "tick" }, FRAME);
    frames++;
    touches.push(...touchSpeeds(moved, s));
    watch?.(before, s);
  }
  return { seed, won: s.winner === 0, timedOut: s.phase === "play", scored: s.points[0], conceded: s.points[1], rally: s.ballRally, seconds: frames * FRAME, touches };
}

/**
 * One whole match against today's 2D Bibi, from the same seed, with the same bot, errors and
 * timeout. Each frame goes through the step today's board runs, which puts the paddle under the
 * finger and then plays one 60 Hz tick.
 */
export function play2D(seed: number, o: MatchSetup): MatchRun {
  const child = newChild(seed),
    helper = o.helper ?? false;
  let s: BeachState = createBeach(beachLevel(o.level ?? "w1-1"), seed, helper, "solo", o.strength),
    frames = 0;
  const look = (): Look => ({ balls: s.balls, paddle: s.paddles[0], width: width2D(s, 0), contactY: PADDLE_CONTACT[0] });
  while (s.phase === "play" && frames < TIMEOUT_FRAMES) {
    s = beachFrameStep(s, { x: [childFrame(child, look()), null], helper, finish: false }, FRAME);
    frames++;
  }
  return { seed, won: beachResult(s)?.cleared === true, timedOut: s.phase === "play", scored: s.points[0], conceded: s.points[1], rally: s.ballRally, seconds: frames * FRAME, touches: [] };
}

/** The 40 matches of one setup, added up. */
export type Series = { runs: MatchRun[]; wins: number; timeouts: number; scored: number; conceded: number; longestRally: number; longestMatch: number };
export function series(play: (seed: number) => MatchRun, seeds: readonly number[] = SEEDS): Series {
  const runs = seeds.map(play),
    sum = (of: (r: MatchRun) => number) => runs.reduce((n, r) => n + of(r), 0);
  return {
    runs,
    wins: sum((r) => Number(r.won)),
    timeouts: sum((r) => Number(r.timedOut)),
    scored: sum((r) => r.scored),
    conceded: sum((r) => r.conceded),
    longestRally: Math.max(...runs.map((r) => r.rally)),
    longestMatch: Math.max(...runs.map((r) => r.seconds)),
  };
}
