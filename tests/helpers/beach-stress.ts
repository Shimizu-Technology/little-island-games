/**
 * A stress driver for the new Beach Ball's world twists (spec-beach-ball: Testing Decisions item 5,
 * "Ball stuck sliding along a wall"). Two bot paddles chase the soonest ball and strike it with a
 * changing edge offset and fast flicks, so returns angle wide and carry the court's full spin, while
 * the wind, gusts and moving tide push the balls about. A match that ends is replaced by the next
 * seed, so the run always lasts the ticks asked for. It reports what it saw and asserts nothing;
 * tests/beach-play-twists.test.ts and scripts/arcade/beach-twist-sweep.ts read the report.
 *
 * It uses only the engine's public inputs and reads states, never its insides.
 */
import { CONTACT_Y, MIN_WALL_VX, RING_REACH, RING_Y, TICK, WALL_HI, WALL_INSET, WALL_LO } from "../../src/arcade/games/beach-ball/play/constants";
import type { Mode, Seat } from "../../src/arcade/games/beach-ball/play/controls";
import { ringX } from "../../src/arcade/games/beach-ball/play/court";
import { beachPlayReduce, beachPlayStep, courtOf, createBeachPlay, paddleWidth, validBeachPlay, type BeachPlayState } from "../../src/arcade/games/beach-ball/play/engine";
import { minVy } from "../../src/arcade/games/beach-ball/play/physics";
import type { LevelId } from "../../src/arcade/types";

export type StressReport = {
  /** Engine ticks played. */
  ticks: number;
  matches: number;
  /** Side-wall contacts seen, and those that left the wall slower than 24 u/s inward. */
  wallContacts: number;
  weakWalls: number;
  /** Float-ring bounces seen, and states with a ball closer to the ring's centre than 44 u. */
  ringBounces: number;
  ringOverlaps: number;
  /** Live-ball states moving along the court slower than 110 u/s, or 92 u/s with Helper. */
  slowAlong: number;
  /** States the engine's own validator refused. */
  invalid: number;
  /** The longest a ball stayed within 1 u of a side wall, in seconds. */
  longestOnWall: number;
  /** The longest a live ball went without turning along the court or ending a point, in seconds. */
  longestRun: number;
  /** The most spin any ball carried, in u/s². */
  maxSpin: number;
  /** The leftmost and rightmost the float ring stood. */
  ringSpan: [number, number];
};

const OFFSETS = [-0.95, -0.7, 0, 0.7, 0.95];

/** Where `seat` stands this frame: under its soonest ball, off-centre by a changing share of its paddle. */
function aimFor(s: BeachPlayState, seat: Seat, frame: number): number | null {
  const contact = CONTACT_Y[seat];
  let best: number | null = null,
    eta = Infinity;
  s.balls.forEach((b, i) => {
    if (b.wait !== 0 || (seat === 0 ? b.vy <= 0 || b.y > contact : b.vy >= 0 || b.y < contact)) return;
    const t = (contact - b.y) / b.vy;
    if (t < eta) {
      eta = t;
      best = i;
    }
  });
  if (best === null) return null;
  const b = s.balls[best],
    half = paddleWidth(s, seat) / 2 - 6,
    crossing = b.x + b.vx * eta,
    offset = OFFSETS[(Math.floor(frame / 40) + seat + best) % OFFSETS.length];
  // Close to contact the paddle sweeps across the ball, which is a flick.
  const sweep = eta < 0.06 ? (frame % 2 === 0 ? 40 : -40) : 0;
  return crossing - offset * half + sweep;
}

/** Plays `ticks` engine ticks of `level`, stepping `frame` seconds at a time. */
export function stressTwists(level: LevelId | "endless", helper: boolean, mode: Mode, ticks: number, frame = TICK): StressReport {
  const report: StressReport = { ticks: 0, matches: 0, wallContacts: 0, weakWalls: 0, ringBounces: 0, ringOverlaps: 0, slowAlong: 0, invalid: 0, longestOnWall: 0, longestRun: 0, maxSpin: 0, ringSpan: [Infinity, -Infinity] };
  let seed = 101,
    s = createBeachPlay(level, seed, helper, mode),
    frames = 0;
  const onWall = [0, 0],
    run = [0, 0],
    begin = () => {
      report.matches++;
      s = createBeachPlay(level, seed++, helper, mode);
      s = beachPlayReduce(s, { type: "down", id: 1, x: 180, y: 520 });
      if (mode === "together") s = beachPlayReduce(s, { type: "down", id: 2, x: 180, y: 80 });
      onWall.fill(0);
      run.fill(0);
    };
  begin();
  const floor = minVy(helper);
  while (report.ticks < ticks) {
    if (s.phase !== "play") begin();
    frames++;
    for (const seat of [0, 1] as const) {
      const x = aimFor(s, seat, frames);
      if (x === null) continue;
      if (seat === 0 || mode === "together") s = beachPlayReduce(s, { type: "move", id: seat + 1, x, y: seat === 0 ? 520 : 80 });
      else s = beachPlayReduce(s, { type: "bibi", x });
    }
    const before = s,
      tickBefore = s.tick;
    s = beachPlayStep(s, { type: "tick" }, frame);
    report.ticks += Math.max(0, s.tick - tickBefore);
    if (!validBeachPlay(s)) report.invalid++;
    // Free Play changes its court as it steps up its tiers.
    const court = courtOf(s),
      cx = ringX(court, s.tideClock);
    if (court.pool) report.ringSpan = [Math.min(report.ringSpan[0], cx), Math.max(report.ringSpan[1], cx)];
    if (s.phase !== "play" || s.tick === tickBefore) continue;
    const elapsed = (s.tick - tickBefore) * TICK;
    s.balls.forEach((b, i) => {
      const a = before.balls[i];
      // Free Play's second ball has only just joined, and is still waiting.
      if (!a) return;
      report.maxSpin = Math.max(report.maxSpin, Math.abs(b.spin));
      if (b.wait !== 0) {
        onWall[i] = run[i] = 0;
        return;
      }
      if (Math.abs(b.vy) < floor - 1e-9) report.slowAlong++;
      if (court.pool && Math.hypot(b.x - cx, b.y - RING_Y) < RING_REACH - 1e-9) report.ringOverlaps++;
      // A ball that was live before and after, on the same point, with no turn along the court.
      const same = a.wait === 0 && a.goals === b.goals,
        turned = same && Math.sign(a.vy) !== Math.sign(b.vy);
      run[i] = turned || !same ? 0 : run[i] + elapsed;
      report.longestRun = Math.max(report.longestRun, run[i]);
      if (turned && b.y > 150 && b.y < 450) report.ringBounces++;
      // A side-wall contact: the ball turned around sideways right by a wall, without a paddle or ring hit.
      // Wind alone can only turn a ball crawling sideways, at under 2 u/s.
      const reach = WALL_INSET + 1 + Math.max(Math.abs(a.vx), Math.abs(b.vx)) * elapsed,
        left = b.x <= WALL_LO + reach && a.vx < 0 && b.vx > 0,
        right = b.x >= WALL_HI - reach && a.vx > 0 && b.vx < 0;
      if (same && !turned && (left || right) && Math.max(Math.abs(a.vx), Math.abs(b.vx)) > 2) {
        report.wallContacts++;
        // The bounce itself sends the ball off at 24 u/s or more. When a frame holds more than one
        // tick, the wind and spin may have turned it a little since, by at most their push over those ticks.
        if (Math.abs(b.vx) < MIN_WALL_VX - (court.wind + court.spin) * (elapsed - TICK) - 1e-9) report.weakWalls++;
      }
      onWall[i] = b.x < WALL_LO + 1 || b.x > WALL_HI - 1 ? onWall[i] + elapsed : 0;
      report.longestOnWall = Math.max(report.longestOnWall, onWall[i]);
    });
  }
  return report;
}
