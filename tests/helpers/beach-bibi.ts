/**
 * The spec's ten named swept-capsule fixtures for Bibi (spec-beach-ball: "Swept-capsule miss & save
 * fixtures" and "Replay check and the targets the build must meet"), and a driver that plays one
 * from its exact starting state with tick-only input and measures how near the ball came to her
 * paddle. It uses only the engine's public step and reads states, never its insides.
 *
 * The open-court fixtures play World 1's first court. The ring fixtures play World 2's first court
 * with its wind set to 0 through `beachPlayStepOn`, since the spec sets them on a centred float ring
 * with no wind and no level has that court.
 */
import { CAP_REACH, CAP_R, PADDLE_W, PADDLE_Y, TICK, WALL_HI, WALL_INSET, WALL_LO } from "../../src/arcade/games/beach-ball/play/constants";
import { courtFor, type Court } from "../../src/arcade/games/beach-ball/play/court";
import { beachPlayStepOn, validBeachPlay, type BeachPlayState, type Strength } from "../../src/arcade/games/beach-ball/play/engine";
import { idlePaddle } from "../../src/arcade/games/beach-ball/play/shape";
import { rally } from "./beach-play";

export type Fixture = {
  name: string;
  strength: Strength;
  /** The shot plays on a centred float ring with no wind; otherwise on an open court with no wind. */
  ring: boolean;
  /** The child's paddle and Bibi's paddle at the start. */
  paddles: [number, number];
  /** The ball leaves the child's contact line, y = 511, from this x at this speed and angle. */
  x: number;
  vx: number;
  vy: number;
  /** A save fixture must touch Bibi's paddle; a miss must cross y < −14 untouched by this clearance. */
  save: boolean;
  clearance: number;
};

/** Each fixture's starting state, exactly as the spec's Bibi table gives it. */
export const FIXTURES: Fixture[] = [
  { name: "Gentle miss 1, direct wide shot", strength: "gentle", ring: false, paddles: [180, 180], x: 180, vx: 80.1, vy: -226.2, save: false, clearance: 10 },
  { name: "Gentle miss 2, late ring deflection", strength: "gentle", ring: true, paddles: [295, 180], x: 295, vx: -83.3, vy: -242.1, save: false, clearance: 10 },
  { name: "Steady miss 1, direct wide flick", strength: "steady", ring: false, paddles: [180, 180], x: 180, vx: 130.0, vy: -357.1, save: false, clearance: 2 },
  { name: "Steady miss 2, sharp wall bank", strength: "steady", ring: false, paddles: [60, 180], x: 60, vx: 323.6, vy: -235.1, save: false, clearance: 2 },
  { name: "Steady miss 3, pulled-wide counter", strength: "steady", ring: false, paddles: [120, 151.6], x: 120, vx: 149.1, vy: -305.6, save: false, clearance: 2 },
  { name: "Steady miss 4, late ring deflection", strength: "steady", ring: true, paddles: [295, 180], x: 295, vx: -104.2, vy: -302.6, save: false, clearance: 2 },
  { name: "Zippy save", strength: "zippy", ring: false, paddles: [180, 180], x: 180, vx: 150.5, vy: -413.5, save: true, clearance: 0 },
  { name: "Zippy miss 1, sharp wall bank", strength: "zippy", ring: false, paddles: [60, 180], x: 60, vx: 356.0, vy: -258.6, save: false, clearance: 10 },
  { name: "Zippy miss 2, pulled-wide counter", strength: "zippy", ring: false, paddles: [80, 120], x: 80, vx: 220.0, vy: -381.1, save: false, clearance: 10 },
  { name: "Zippy miss 3, late ring deflection", strength: "zippy", ring: true, paddles: [295, 180], x: 295, vx: -130.2, vy: -378.2, save: false, clearance: 10 },
];

/** The spec's three rates: 60 Hz, 120 Hz and the fine 1/6000 s step. */
export const RATES = [1 / 60, 1 / 120, 1 / 6000];

/** The court a fixture's balls move on. */
export function fixtureCourt(f: Pick<Fixture, "ring">): Court {
  return { ...courtFor(f.ring ? "w2-1" : "w1-1", "solo"), wind: 0 };
}

/** A fixture's starting state: tick-only input from here, Helper off, and Bibi with no returns yet. */
export function fixtureStart(f: Fixture): BeachPlayState {
  const s = rally({ x: f.x, y: 511, vx: f.vx, vy: f.vy }, { level: f.ring ? "w2-1" : "w1-1", strength: f.strength });
  return { ...s, paddles: [idlePaddle(f.paddles[0]), idlePaddle(f.paddles[1])] };
}

/** How a fixture ended. `clearance` is the closest the ball's centre came to touching her paddle's front half. */
export type FixtureRun = {
  outcome: "miss" | "save" | "neither";
  /** The closest approach to touching the front half of her capsule, in u (negative would be a touch). */
  clearance: number;
  /** The same, to her whole capsule, the back half included. */
  fullClearance: number;
  /** Every state the run saw, one per frame. */
  frames: BeachPlayState[];
  /** Every state of the same fixture played one tick at a time, by tick from its start. */
  ticks: BeachPlayState[];
  /** Every state refused by the validator. */
  refused: number;
};

/** The ball's distance from touching Bibi's capsule centred at `centre`, measured from its centre. */
export function capsuleGap(x: number, y: number, centre: number) {
  const half = PADDLE_W / 2 - CAP_R,
    nearX = Math.max(centre - half, Math.min(centre + half, x));
  return Math.hypot(x - nearX, y - PADDLE_Y[1]) - CAP_REACH;
}

/**
 * The closest the ball came to Bibi's paddle over one tick, from its place at the tick's start to
 * its place at the tick's end, against her paddle where the tick left it, as the engine checks.
 * A tick that bounced the ball off a side wall is split at that wall. Points behind her paddle's
 * centre line count only toward `full`.
 */
function tickGap(a: BeachPlayState, b: BeachPlayState) {
  const p = a.balls[0],
    q = b.balls[0],
    centre = b.paddles[1].x,
    legs: [number, number, number, number][] = [];
  if (Math.sign(p.vx) !== Math.sign(q.vx) && (q.x < WALL_LO + 2 || q.x > WALL_HI - 2)) {
    const wall = q.x < WALL_LO + 2 ? WALL_LO : WALL_HI,
      t = (wall - p.x) / p.vx,
      y = p.y + p.vy * t;
    // The engine moves the ball half a unit off the wall before it travels the rest of the tick.
    const off = wall === WALL_LO ? wall + WALL_INSET : wall - WALL_INSET;
    legs.push([p.x, p.y, wall, y], [off, y, q.x, q.y]);
  } else legs.push([p.x, p.y, q.x, q.y]);
  let front = Infinity,
    full = Infinity;
  for (const [x0, y0, x1, y1] of legs)
    for (let k = 0; k <= 16; k++) {
      const x = x0 + ((x1 - x0) * k) / 16,
        y = y0 + ((y1 - y0) * k) / 16,
        g = capsuleGap(x, y, centre);
      full = Math.min(full, g);
      if (y >= PADDLE_Y[1]) front = Math.min(front, g);
    }
  return { front, full };
}

/** One step of a fixture at `frame` seconds, on the fixture's court. */
const stepOf = (court: Court) => (s: BeachPlayState, frame: number) => beachPlayStepOn(s, frame, court);

/**
 * Plays a fixture tick by tick for its clearance, and at `frame` for its outcome and states. The
 * run at `frame` ends on the first paddle touch or point, or after 4 s.
 */
export function runFixture(f: Fixture, frame: number): FixtureRun {
  const court = fixtureCourt(f),
    step = stepOf(court);
  let s = fixtureStart(f),
    clearance = Infinity,
    fullClearance = Infinity,
    refused = 0;
  const ticks: BeachPlayState[] = [s],
    open = (t: BeachPlayState) => t.hits === 0 && t.points[0] + t.points[1] === 0;
  // The engine plays whole 1/500 s ticks whatever the frame, so the ticks themselves are measured.
  // They run 10 ticks past the touch or point, so every frame of a run below has its tick here.
  for (let k = 0, after = 0; k < 2000 && after < 10; k++) {
    const next = step(s, TICK);
    ticks.push(next);
    if (open(next)) {
      const g = tickGap(s, next);
      clearance = Math.min(clearance, g.front);
      fullClearance = Math.min(fullClearance, g.full);
    } else after++;
    s = next;
  }
  let t = fixtureStart(f);
  const frames: BeachPlayState[] = [t];
  for (let k = 0; k < Math.ceil(4 / frame) && open(t); k++) {
    t = step(t, frame);
    frames.push(t);
    if (!validBeachPlay(t)) refused++;
  }
  const outcome = t.hits === 1 && t.cue === "paddle" && t.balls[0].vy > 0 ? "save" : t.hits === 0 && t.points[0] === 1 ? "miss" : "neither";
  return { outcome, clearance, fullClearance, frames, ticks, refused };
}
