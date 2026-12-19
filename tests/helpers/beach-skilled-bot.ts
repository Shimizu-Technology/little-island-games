/**
 * The skilled player for the new Beach Ball's 56-level sweep (spec-beach-ball: required target 6 under
 * "Child-like test bot definition & required build-test targets", and "Skilled bot check").
 *
 * It is a player, not a cheat:
 *   - It moves only through touches: it drags its finger at up to 560 u/s, or lifts it and puts it
 *     down somewhere else, after which the paddle glides there by itself as it does for any child.
 *     A lifted hand takes at least 0.05 s to land again.
 *   - Everything it knows comes from `look`, which copies only what the screen shows, and it acts on
 *     that picture 0.15 s late. The one thing it feels at once is its own paddle.
 *   - It never reads Bibi's state. Like a child who has played her often, it works out which ball
 *     she is after and how tired she is from what it has seen, and pictures where she will run from
 *     where her paddle stands.
 *   - It cannot know where the next serve will go until that serve moves.
 *
 * It aims for the open corner: the shot Bibi falls furthest short of. With two balls in play it also
 * keeps them from coming home to opposite corners at the same moment.
 */
import { bibiPace, bibiResting, bibiSpeed, bibiTarget, bibiTired, pickThreat, reactionTicks } from "../../src/arcade/games/beach-ball/play/bibi";
import {
  BEACH_CAP,
  BIBI_PATROL,
  BIBI_REST_SPEED,
  BREATH_TICKS,
  BREEZE_RATE,
  CAP_R,
  CAP_REACH,
  CONTACT_Y,
  FLICK_DEADZONE,
  GLIDE_SPEED,
  GOAL_TOP,
  GUST_RATE,
  HELPER_CAP,
  HELPER_SPEED,
  MAX_SIN,
  MID_X,
  PADDLE_W,
  PADDLE_Y,
  PVX_DECAY,
  PVX_MAX,
  RING_REACH,
  RING_Y,
  SPIN_DECAY,
  TICK,
  TIDE_RATE,
  WALL_HI,
  WALL_LO,
} from "../../src/arcade/games/beach-ball/play/constants";
import { clampRail } from "../../src/arcade/games/beach-ball/play/controls";
import { ringX, serveSpot, type Court } from "../../src/arcade/games/beach-ball/play/court";
import { bibiReturn, courtOf, paddleWidth, type BeachPlayInput, type BeachPlayState, type Strength } from "../../src/arcade/games/beach-ball/play/engine";
import { flickOf, humanReturn, returnSine, returnSpin, returned, ringBounce, ringTime, sweptCapsule, wallBounce } from "../../src/arcade/games/beach-ball/play/physics";

const E = (globalThis as any).process.env;
const env = (k: string, d: number) => Number(E[k] ?? d);

/** The bot plays at 60 frames a second, as a screen does. */
export const FRAME = 1 / 60;
/** It acts on what it saw this many frames ago: 0.15 s. */
export const REACTION_FRAMES = 9;
const REACTION = REACTION_FRAMES * FRAME;
/** Its finger drags at up to 560 u/s. */
export const DRAG_SPEED = 560;
export const DRAG_STEP = DRAG_SPEED * FRAME;
/** A lifted finger lands again after this many frames at the soonest. */
export const LIFT_FRAMES = 3;
const GLIDE_STEP = GLIDE_SPEED * FRAME;

/** What the screen shows of a ball. `wait` is the time left on its drop-in ring, and `up` whether its next serve goes to Bibi. */
type SeenBall = { x: number; y: number; vx: number; vy: number; spin: number; wait: number; serve: number; up: boolean };
/** What the screen shows: the balls, Bibi's paddle, and the clocks the wind streaks and the tide swing to. */
export type Sight = { balls: SeenBall[]; bibi: number; now: number; tide: number };

/** Everything the bot may see of a match. A waiting ball shows no direction, so its velocity reads 0. */
export function look(s: BeachPlayState): Sight {
  return {
    balls: s.balls.map((b, i) => {
      const live = b.wait === 0;
      return { x: b.x, y: b.y, vx: live ? b.vx : 0, vy: live ? b.vy : 0, spin: b.spin, wait: b.wait * TICK, serve: b.serve, up: b.point === null ? i === 1 : b.point.seat === 0 };
    }),
    bibi: s.paddles[1].x,
    now: s.tick * TICK,
    tide: s.tideClock * TICK,
  };
}

/** Where a pictured ball has got to: still flying, home at the bot's contact line, or past Bibi. */
const FLYING = 0;
const HOME = 1;
const SCORED = 2;
/** A pictured ball. `t` is when it came home or scored, `gap` how far short of it Bibi fell, and `met` how often she has sent it back. */
type Ball = { x: number; y: number; vx: number; vy: number; spin: number; wait: number; serve: number; end: number; t: number; gap: number; met: number };
/** What the bot pictures: the balls, Bibi as it has seen her play, and the clocks. */
type World = { balls: Ball[]; bibi: number; tracked: number | null; reaction: number; returns: number; now: number; tide: number };

/** A ball on its way to the bot's contact line: where and when it gets there, and how fast. */
type Arrival = { i: number; x: number; time: number; vx: number; vy: number };
/** A shot: strike ball `i` this far off the paddle's middle (in half-widths), sweeping `run` frames to one side. `lift` lets go just before the touch, to land under the next ball. */
type Shot = { i: number; offset: number; run: number; lift: boolean; value: number };

const GRID = env("GRID", 9);
const OFFSETS = Array.from({ length: 2 * GRID + 1 }, (_, i) => (1.17 * (i - GRID)) / GRID);
const RUN = 8;
const RUNS = [0, -RUN, RUN];
/** The slants a coming serve is pictured at, as its sideways share. A real one is anywhere within 0.525. */
const SC = env("SC", 5);
const SLANTS = [0, ...Array.from({ length: SC }, (_, i) => (0.52 * (2 * i + 1 - SC)) / SC).filter((x) => Math.abs(x) > 1e-9)];
/** A shot is pictured again turned this much to either side, since a real one never goes exactly where it is meant to. */
const NUDGE = env("NUDGE", 0.015);
const STAND = env("STAND", 1);
const SP = env("SP", 10);
const SPOTS = [180 - SP, 180 + SP];
const EVERY = env("EVERY", 6), BADSTAND = env("BADSTAND", 0);
const TURNS = Array.from({ length: env("NT", 10) }, (_, i) => 6 * (i + 1));
const FINEGO = env("FINEGO", 1), GAPM = env("GAPM", 2), ROOM = env("ROOM", 0), ROOMW = env("ROOMW", 20), EDGEW = env("EDGEW", 0.1);
const ENDS = [1.2, 1.12, 1.04, 0.95, 0.8, 0.6, 0.3, 0];
const SSL = env("SSL", 7);
const STANCES = Array.from({ length: SSL }, (_, i) => (0.52 * (2 * i + 1 - SSL)) / SSL);
const KEEPB = env("KEEPB", 1);
const TIGHT = env("TIGHT", 90), PAIRM = env("PAIRM", -5);
const NARROW = env("NARROW", 12);
const TOP = env("TOP", 8);
/** A ball may still be reached this far past the contact line, on a paddle's rounded end. */
const LATE = 23;
const NS = env("NS", 12);
const PRACTICE_SLANTS = Array.from({ length: NS }, (_, i) => (0.52 * (2 * i + 1 - NS)) / NS);
const FINE = env("FINE", 16);
const PAIR = env("PAIR", 10000), AGAIN = env("AGAIN", 10000), CO = env("CO", 2), SW = env("SW", 1), BOTH = env("BOTH", 1), EASY = env("EASY", 120), LOST = env("LOST", 10), EARLY = env("EARLY", 0);
const TIDE_PERIOD = (2 * Math.PI) / TIDE_RATE;
const BREATH = BREATH_TICKS * TICK;

/** Hand speed as the paddle smooths it: what one frame leaves of it, and what one u of movement adds. */
const FADE = Math.exp(-PVX_DECAY * FRAME);
const JUMP = (1 - Math.exp(-PVX_DECAY * TICK)) / TICK;

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const toward = (from: number, to: number, step: number) => from + clamp(to - from, -step, step);
const inside = (x: number) => clamp(x, WALL_LO, WALL_HI);

/** How often two serves a given time apart come back too close together, learned once for each kind of match. */
const practised = new Map<string, Ball[]>();
const pairs = new Map<string, number>();

export class SkilledBot {
  private readonly court: Court;
  private readonly helper: boolean;
  private readonly strength: Strength;
  private readonly width: number;
  private readonly cap: number;
  private readonly top: number;
  private readonly pause: readonly [number, number];
  private readonly returnSpeed: number;

  /** Sights not yet acted on, and where its own paddle was at each, oldest first. */
  private sights: Sight[] = [];
  private trail: number[] = [];
  /** The last sight acted on, and the picture built up to it. */
  private last: Sight | null = null;
  private belief: World | null = null;
  private returns = 0;
  private heading = "";
  /** Which side of the middle it stands on, and the frames until it steps across. */
  private side = 1;
  private turn = 999;
  private kept: { at: number; frames: number } | null = null;
  private waited = 0;

  /** Where its paddle is, and how fast its hand is sweeping. */
  private at = MID_X;
  private hand = 0;
  private shot: Shot | null = null;
  /** Balls it has just struck but, 0.15 s behind, still sees coming. */
  private struck: boolean[] = [false, false];
  private first: Arrival | null = null;
  private second: Arrival | null = null;
  /** A lifted finger: the frames until it may land, where, and the ball it is waiting to see off first. */
  private lifted: { frames: number; x: number; after: number | null; pair: boolean } | null = null;
  private want: "save" | "switch" | "pair" | null = null;
  private saveAt = MID_X;
  /** How often it has lifted its finger to land elsewhere. */
  lifts = 0;

  constructor(s: BeachPlayState) {
    this.court = courtOf(s);
    this.helper = s.helper;
    this.strength = s.strength;
    this.width = paddleWidth(s, 0);
    this.cap = s.helper ? HELPER_CAP : BEACH_CAP;
    this.top = bibiSpeed(s.strength, s.helper);
    this.pause = [reactionTicks(s.strength, s.helper, false) * TICK, reactionTicks(s.strength, s.helper, true) * TICK];
    this.returnSpeed = bibiReturn(s.strength);
  }

  /** The touches for this frame. */
  act(s: BeachPlayState): BeachPlayInput[] {
    this.at = s.paddles[0].x;
    this.sights.push(look(s));
    this.trail.push(this.at);
    if (this.trail.length > REACTION_FRAMES + 1) this.trail.shift();
    if (this.sights.length <= REACTION_FRAMES) return [];
    const busy = this.lifted !== null || s.paddles[0].glide;
    this.want = null;
    const to = this.think(this.sights.shift()!, busy);
    if (this.lifted !== null) {
      const l = this.lifted;
      l.frames--;
      if (l.pair && this.first !== null && this.second !== null) {
        const plan = this.both(this.first, this.second, Math.max(0, l.frames), true);
        if (plan.frames > 0) return [];
        l.x = plan.to;
      } else if (l.pair && this.first !== null) l.x = clampRail(inside(this.first.x + (this.first.vx * LATE) / this.first.vy), this.width);
      if (l.frames > 0) return [];
      if (l.after !== null) {
        // The paddle stands under the first ball until it has struck, and then the hand lands under the other.
        const one = this.first !== null && this.first.i === l.after ? this.first : null,
          two = one === null ? this.first : this.second;
        l.x = two === null ? MID_X : clampRail(inside(two.x + (two.vx * LATE) / two.vy), this.width);
        if (one !== null && l.frames > -12 && !(EARLY && two !== null && this.sweeps(one, two, l.x))) return [];
      }
      this.lifted = null;
      return [{ type: "down", id: 1, x: l.x, y: PADDLE_Y[0] }];
    }
    if (busy) return [];
    if (this.want !== null) {
      this.lifted = { frames: LIFT_FRAMES, x: this.saveAt, after: this.want === "switch" ? this.shot!.i : null, pair: this.want === "pair" };
      this.lifts++;
      this.hand = 0;
      return [{ type: "up", id: 1 }];
    }
    this.hand = clamp(this.hand * FADE + (to - this.at) * JUMP, -PVX_MAX, PVX_MAX);
    this.at = to;
    return [{ type: "move", id: 1, x: to, y: PADDLE_Y[0] }];
  }

  /** Where its finger goes next. While `busy`, its paddle is standing or gliding and only its eyes work. */
  private think(v: Sight, busy: boolean): number {
    this.watch(v);
    const fresh = this.news(v),
      coming = this.read(v),
      ball = coming[0];
    this.first = ball ?? null;
    this.second = coming[1] ?? null;
    if (busy) this.hand = 0;
    const away = !ball || ball.time > 37 * FRAME;
    let to = away ? toward(this.at, this.stance(fresh), DRAG_STEP) : this.at;
    const plan = !busy && coming.length > 1 && ball.time > 0 && ball.time < 0.75 && this.tight(ball, coming[1]) ? this.both(ball, coming[1], LIFT_FRAMES, false) : null;
    if (plan === null) this.kept = null;
    if (!ball) this.shot = null;
    else if (plan !== null && plan.margin > PAIRM) {
      this.shot = null;
      to = toward(this.at, plan.at, DRAG_STEP);
      if (plan.frames === LIFT_FRAMES && Math.abs(plan.at - this.at) < 0.5) this.want = "pair";
    } else {
      if (!busy) this.rescue(ball);
      const frames = Math.floor(ball.time / FRAME);
      if (ball.time < 0)
        // The ball is past the paddle's face: hold still if a rounded end will still meet it, or else chase it.
        to = this.delay(ball, this.at) === Infinity ? toward(this.at, clampRail(inside(ball.x + (ball.vx * LATE) / ball.vy), this.width), DRAG_STEP) : this.at;
      else if (away) {
        if (!STAND || this.belief!.balls.length < 2) to = toward(this.at, clampRail(ball.x, this.width), DRAG_STEP);
      }
      else {
        const settle = this.shot === null || this.shot.i !== ball.i || frames === 24 || frames === 11 || (fresh && frames > 1);
        if (!busy && settle) this.shot = this.choose(ball, coming[1], frames > 14);
        if (this.shot !== null && this.shot.i === ball.i) {
          to = this.sweepTo(this.at, ball.x - (this.shot.offset * this.width) / 2, this.shot.run, frames);
          if (!busy && this.shot.lift && frames <= LIFT_FRAMES && Math.abs(to - this.at) < 0.5) this.want = "switch";
        }
      }
    }
    if (busy || this.want !== null) to = this.at;
    for (const a of coming) if (a.time + this.delay(a, to) < FRAME - 0.003) this.struck[a.i] = true;
    return to;
  }

  /** Lifts to land nearer the ball when dragging would be too late and landing would gain time. */
  private rescue(ball: Arrival) {
    const late = LATE / ball.vy,
      x = inside(ball.x + ball.vx * late),
      gap = Math.abs(x - this.at) - (this.width / 2 + CAP_R),
      frames = Math.floor((ball.time + late) / FRAME);
    if (Math.abs(x - this.at) <= 48 || frames * DRAG_STEP >= gap || (frames - LIFT_FRAMES) * GLIDE_STEP <= frames * DRAG_STEP) return;
    this.want = "save";
    this.saveAt = clampRail(x, this.width);
  }

  /** True when the hand must land before the first ball has struck to reach the second, and the gliding paddle will still meet the first. */
  private sweeps(one: Arrival, two: Arrival, x: number) {
    const left = Math.max(0, one.time) + this.delay(one, this.at),
      gap = Math.abs(inside(two.x + (two.vx * LATE) / two.vy) - this.at) - this.width / 2 - 13;
    if ((two.time + LATE / two.vy - left - FRAME) * GLIDE_SPEED > gap) return false;
    const there = toward(this.at, x, GLIDE_SPEED * left);
    return this.delay(one, there) < 0.02 && Math.abs(one.x - there) < (this.width / 2) * 1.12;
  }

  /** True when two balls come home so close together and so far apart that one hand can hardly cover both. */
  private tight(one: Arrival, two: Arrival) {
    const late = LATE / two.vy;
    return two.time - one.time < 0.4 && (two.time - one.time + late) * GLIDE_SPEED - (Math.abs(two.x + two.vx * late - one.x) - this.width) < TIGHT;
  }

  /**
   * Plans one movement that meets two balls: stand at a place, lift, and land `frames` from now under the other ball, so
   * the paddle glides from one to the other. `margin` is how many u the closer of the two meetings has to spare. A hand
   * already lifted cannot move its paddle first, and lands after `soonest` frames or later.
   */
  private both(one: Arrival, two: Arrival, soonest: number, lifted: boolean) {
    const flat = this.width / 2 - CAP_R,
      end = Math.max(one.time + LATE / one.vy, two.time + LATE / two.vy),
      kept = this.kept;
    let best = { at: this.at, to: MID_X, frames: soonest, margin: -Infinity };
    let score = -Infinity;
    const weigh = (a: Arrival, b: Arrival, at: number, to: number, n: number, bonus: number) => {
      let first = -Infinity,
        second = -Infinity;
      for (let t = Math.max(0, one.time); t < end; t += 2 * TICK) {
        const me = toward(at, to, GLIDE_SPEED * Math.max(0, t - n * FRAME));
        first = Math.max(first, this.spare(a, t, me, flat));
        second = Math.max(second, this.spare(b, t, me, flat));
      }
      const margin = Math.min(first, second, 12);
      if (margin + bonus > score) {
        score = margin + bonus;
        best = { at, to, frames: n, margin };
      }
    };
    for (const [a, b] of [
      [one, two],
      [two, one],
    ]) {
      const to = clampRail(inside(b.x + (b.vx * LATE) / b.vy), this.width),
        way = Math.sign(to - a.x),
        meet = Math.max(0, Math.floor(a.time / FRAME));
      for (let n = Math.max(soonest, meet - 4); n <= Math.max(soonest, meet + 2); n++) {
        if (lifted) {
          weigh(a, b, this.at, to, n, 0);
          continue;
        }
        for (const o of ENDS) {
          const at = clampRail(a.x + way * ((o * this.width) / 2 - GLIDE_SPEED * Math.max(0, a.time - n * FRAME)), this.width);
          if (Math.ceil(Math.abs(at - this.at) / DRAG_STEP - 1e-6) + LIFT_FRAMES <= n) weigh(a, b, at, to, n, 0);
        }
        // Once it has a plan, it keeps it while it stays good.
        if (kept !== null && kept.frames - 1 === n && Math.ceil(Math.abs(kept.at - this.at) / DRAG_STEP - 1e-6) + LIFT_FRAMES <= n) weigh(a, b, kept.at, to, n, KEEPB);
      }
    }
    return (this.kept = best);
  }

  /** How many u a paddle at `me` has to spare as it meets ball `a` at time `t`; below 0 it does not touch it. */
  private spare(a: Arrival, t: number, me: number, flat: number) {
    const past = (t - a.time) * a.vy;
    if (past < 0 || past > LATE) return -Infinity;
    const up = CAP_REACH - past;
    return Math.sqrt(CAP_REACH * CAP_REACH - up * up) + flat - Math.abs(inside(a.x + a.vx * (t - a.time)) - me);
  }

  /** The finger's next place on a sweep that meets the ball at `p` with `frames` whole frames left. */
  private sweepTo(from: number, p: number, run: number, frames: number) {
    return clampRail(toward(from, clampRail(p - Math.sign(run) * Math.min(Math.abs(run), frames) * DRAG_STEP, this.width), DRAG_STEP), this.width);
  }

  /** How long after crossing the contact line at `a.x` a ball meets a paddle at `at`: 0 on its flat face, later on a rounded end, and never if it is out of reach. */
  private delay(a: Pick<Arrival, "x" | "vx" | "vy">, at: number) {
    const flat = this.width / 2 - CAP_R;
    if (Math.abs(a.x - at) - flat > CAP_REACH + (Math.abs(a.vx) * CAP_REACH) / a.vy) return Infinity;
    for (let wait = 0; wait * a.vy < CAP_REACH - 0.5; wait += TICK) {
      const d = Math.max(0, Math.abs(inside(a.x + a.vx * wait) - at) - flat),
        up = CAP_REACH - wait * a.vy;
      if (d * d + up * up <= CAP_REACH * CAP_REACH) return wait;
    }
    return Infinity;
  }

  /** True when a ball has been served or has turned around since the last sight, so a choice made before it may be stale. */
  private news(v: Sight) {
    const now = v.balls.map((b) => Math.sign(b.vy)).join(),
      fresh = now !== this.heading;
    this.heading = now;
    return fresh;
  }

  /** The balls coming down to the contact line, soonest first, with their times from now. */
  private read(v: Sight): Arrival[] {
    const coming: Arrival[] = [];
    v.balls.forEach((b, i) => {
      if (b.wait > 0 || b.y > CONTACT_Y[0] || b.y < CONTACT_Y[1]) return;
      const w = this.alone(i);
      for (let k = 0; k < 600 && w.balls[i].end === FLYING && (w.balls[i].vy > 0 || w.balls[i].y > CONTACT_Y[1]); k++) this.advance(w, FRAME, MID_X);
      const f = w.balls[i];
      if (f.end !== HOME) return;
      const time = f.t - v.now - REACTION;
      if (time > 2 * FRAME) this.struck[i] = false;
      if (time + LATE / f.vy > 0 && !this.struck[i]) coming.push({ i, x: f.x, time, vx: f.vx, vy: f.vy });
    });
    return coming.sort((a, b) => a.time - b.time);
  }

  /** The picture with every other ball left out. */
  private alone(i: number): World {
    const b = this.belief!;
    return { ...b, balls: b.balls.map((q, k) => ({ ...q, end: k === i ? FLYING : SCORED })) };
  }

  /** Follows Bibi from one sight to the next, so it knows which ball she is after and how many she has returned. */
  private watch(v: Sight) {
    const w = this.belief,
      last = this.last;
    let tracked: number | null = null,
      reaction = 0;
    if (w !== null && last !== null) {
      for (let k = 0; k < 4; k++) this.advance(w, FRAME / 4, this.trail[0]);
      tracked = w.tracked;
      reaction = w.reaction;
      v.balls.forEach((b, i) => {
        const was = last.balls[i];
        if (b.wait > 0 && was.wait === 0) this.returns = 0;
        else if (was.vy < 0 && b.vy > 0 && b.y < 130) {
          this.returns++;
          if (bibiResting({ returns: this.returns })) tracked = null;
        }
      });
    }
    this.last = v;
    this.belief = {
      balls: v.balls.map((b) => ({ x: b.x, y: b.y, vx: b.vx, vy: b.vy, spin: b.spin, wait: b.wait, serve: b.serve, end: FLYING, t: 0, gap: Infinity, met: 0 })),
      bibi: v.bibi,
      tracked,
      reaction,
      returns: this.returns,
      now: v.now,
      tide: v.tide,
    };
  }

  /** Moves the picture on by `dt` seconds, with its own paddle at `child`: Bibi first, and then the balls, as in play. */
  private advance(w: World, dt: number, child: number) {
    const c = this.court,
      resting = bibiResting(w),
      tired = bibiTired(w),
      pause = this.pause[tired ? 1 : 0],
      next = resting ? null : pickThreat(w.balls, this.strength, w.tracked, w.bibi),
      from = w.bibi;
    if (next !== w.tracked) {
      w.tracked = next;
      w.reaction = next === null ? 0 : pause;
    }
    let aim = MID_X,
      run = (resting ? BIBI_REST_SPEED : tired ? 0 : BIBI_PATROL) * this.top * dt;
    if (w.tracked !== null) {
      aim = bibiTarget(w.balls[w.tracked], child, this.strength);
      run = bibiPace(w.returns) * this.top * Math.max(0, dt - w.reaction);
      w.reaction = Math.max(0, w.reaction - dt);
    }
    w.bibi = clampRail(toward(from, aim, run), PADDLE_W);
    for (let i = 0; i < w.balls.length; i++) {
      const b = w.balls[i];
      if (b.end !== FLYING) continue;
      let left = dt;
      if (b.wait > 0) {
        left = dt - b.wait;
        b.wait = Math.max(0, -left);
        if (left <= 0) continue;
      }
      if (c.wind > 0 || b.spin !== 0) {
        const t = w.now + dt / 2,
          push = (c.wind === 0 ? 0 : c.wind * Math.sin(c.gust ? t * GUST_RATE : t * BREEZE_RATE + i)) + b.spin,
          speed = b.vx * b.vx + b.vy * b.vy;
        b.vx += push * left;
        b.vy = Math.sign(b.vy) * Math.sqrt(Math.max(1, speed - b.vx * b.vx));
        if (b.spin !== 0) b.spin *= Math.exp(-SPIN_DECAY * left);
      }
      for (let k = 0; k < 6 && left > 1e-9; k++) {
        let t = left,
          ring = false,
          cx = MID_X,
          cv = 0;
        const wall = b.vx < 0 ? (WALL_LO - b.x) / b.vx : b.vx > 0 ? (WALL_HI - b.x) / b.vx : Infinity,
          banks = wall <= t;
        if (banks) t = Math.max(0, wall);
        if (c.pool && Math.abs(b.y - RING_Y) < RING_REACH + Math.abs(b.vy) * left) {
          if (c.tide) {
            const at = (w.tide + dt - left) / TICK;
            cx = ringX(c, at);
            cv = (ringX(c, at + 2) - cx) / (2 * TICK);
          }
          const hit = ringTime(b.x, b.y, b.vx, b.vy, t, cx, cv);
          if (hit !== null) {
            t = hit;
            ring = true;
          }
        }
        const x = b.x + b.vx * t,
          y = b.y + b.vy * t;
        if (b.vy < 0 && b.y >= PADDLE_Y[1] && y < CONTACT_Y[1] + 1) {
          // Bibi is still running within this step, so she is met where she is as the ball arrives.
          const share = clamp((dt - left + Math.max(0, (CONTACT_Y[1] - b.y) / b.vy)) / dt, 0, 1),
            there = from + (w.bibi - from) * share,
            met = resting ? null : sweptCapsule(b.x, b.y, x, y, there, 1, PADDLE_W);
          if (met !== null) {
            const hitX = b.x + (x - b.x) * met,
              sine = returnSine(clamp((hitX - there) / (PADDLE_W / 2), -1, 1), 0),
              out = returned(1, Math.hypot(b.vx, b.vy), sine, this.returnSpeed, this.cap);
            b.y += (y - b.y) * met;
            b.x = hitX;
            b.vx = out.vx;
            b.vy = out.vy;
            b.spin = returnSpin(sine, c.spin);
            b.met++;
            left -= t * met;
            w.returns++;
            continue;
          }
          if (y < CONTACT_Y[1]) b.gap = Math.min(b.gap, Math.abs(x - there) - PADDLE_W / 2 - CAP_R);
        }
        b.x = x;
        b.y = y;
        left -= t;
        if (ring) {
          const out = ringBounce(x, y, b.vx, b.vy, cx + cv * t, cv, b.serve, this.helper);
          b.x = out.x;
          b.y = out.y;
          b.vx = out.vx;
          b.vy = out.vy;
        } else if (banks) {
          const out = wallBounce(b.vx < 0 ? -1 : 1, b.vx, b.vy, b.serve, this.helper);
          b.x = out.x;
          b.vx = out.vx;
          b.vy = out.vy;
        }
        if ((ring || banks) && w.tracked === i) w.reaction = pause;
      }
      if (b.vy > 0 && b.y >= CONTACT_Y[0]) {
        // It crossed the contact line a little before this step ended.
        const over = (b.y - CONTACT_Y[0]) / b.vy;
        b.end = HOME;
        b.t = w.now + dt - over;
        b.x = inside(b.x - b.vx * over);
      } else if (b.y < GOAL_TOP) {
        b.end = SCORED;
        b.t = w.now + dt;
        w.returns = 0;
      }
    }
    w.now += dt;
    w.tide += dt;
  }

  /** The picture as `ball` is about to be struck. A waiting ball's serve cannot be seen yet, so it is pictured at the given slant. */
  private picture(ball: Arrival, slant: number): World {
    const w = this.ahead(slant),
      frames = Math.floor(ball.time / FRAME);
    for (let k = 0; k < frames; k++) this.advance(w, FRAME, this.at + ((ball.x - this.at) * k) / frames);
    return w;
  }

  /** The picture brought up to now from the old sight. */
  private ahead(slant: number): World {
    const b = this.belief!,
      w: World = { ...b, balls: b.balls.map((q) => ({ ...q })) };
    w.balls.forEach((q, i) => {
      if (q.wait === 0) return;
      q.vx = slant * q.serve;
      q.vy = (this.last!.balls[i].up ? -1 : 1) * Math.sqrt(1 - slant * slant) * q.serve;
    });
    for (let k = 0; k < REACTION_FRAMES; k++) this.advance(w, FRAME, this.trail[k + 1] ?? this.at);
    return w;
  }

  /** Where to stand until the next ball is close. Bibi hits away from the side of the middle the bot stands on, so stepping across at the right moment steers where two balls come home. */
  private stance(fresh: boolean) {
    const b = this.belief!;
    if (!STAND || b.balls.length < 2) return MID_X;
    this.turn--;
    const side = () => SPOTS[this.turn > 0 ? this.side : 1 - this.side];
    if (!fresh && this.waited++ % EVERY !== 0) return side();
    if (this.strength === "gentle") return SPOTS[1];
    const waits = b.balls.some((q) => q.wait > 0 && q.wait < 1.2),
      slants = waits ? STANCES : [0],
      worlds = slants.map((slant) => this.ahead(slant));
    let best = -Infinity,
      pick = [this.side, this.turn];
    const weigh = (first: number, turn: number, bonus: number) => {
      let value = bonus;
      for (const from of worlds) {
        const w: World = { ...from, balls: from.balls.map((q) => ({ ...q })) };
        this.playOut(w, this.at, null, SPOTS[first], SPOTS[1 - first], turn);
        const [one, two] = w.balls;
        if (one.end === HOME && two.end === HOME) value -= 1000 * this.clash(one, two);
        value += (one.end === SCORED ? 10 : 0) + (two.end === SCORED ? 10 : 0);
      }
      if (value > best) {
        best = value;
        pick = [first, turn];
      }
    };
    weigh(this.side, this.turn, 1);
    weigh(0, 999, 0);
    weigh(1, 999, 0);
    if (best < BADSTAND * worlds.length) for (const turn of TURNS) for (const first of [0, 1]) weigh(first, turn, 0);
    [this.side, this.turn] = pick;
    return side();
  }

  /** Plays the picture on until every ball is home or has scored. Its own paddle starts at `at` and goes to the next ball coming down once it has seen it turn, or back to the middle. */
  private playOut(w: World, at: number, mine: Ball | null, stand: number | null = null, then: number | null = stand, turn = 999) {
    const down = w.balls.map((b) => (b !== mine && b.vy > 0 ? 1 : 0)),
      span = WALL_HI - WALL_LO;
    let me = at;
    for (let k = 0; k < 270; k += CO) {
      if (k >= turn) stand = then;
      let soonest = Infinity,
        to = stand ?? MID_X,
        flying = false;
      for (let i = 0; i < w.balls.length; i++) {
        const b = w.balls[i];
        if (b.end !== FLYING) continue;
        flying = true;
        if (b.vy <= 0 || b.wait > 0) {
          down[i] = 0;
          continue;
        }
        down[i] += FRAME * CO;
        const eta = (CONTACT_Y[0] - b.y) / b.vy;
        if (down[i] < REACTION || eta >= soonest || (stand !== null && eta > 0.6)) continue;
        soonest = eta;
        // Straight on, folded back at the side walls.
        const far = (((b.x + b.vx * eta - WALL_LO) % (2 * span)) + 2 * span) % (2 * span);
        to = clampRail(WALL_LO + (far > span ? 2 * span - far : far), this.width);
      }
      if (!flying) return;
      me = toward(me, to, DRAG_STEP * CO);
      this.advance(w, FRAME * CO, me);
    }
  }

  /** How badly two balls coming home at these places and times clash: 0 with time to spare for both, and 1 with none. */
  private clash(a: Ball, b: Ball) {
    const spare = (Math.abs(a.t - b.t) + 0.03) * GLIDE_SPEED - Math.max(0, Math.abs(a.x - b.x) - this.width - CAP_R);
    return clamp((EASY - spare) / (EASY - 25), 0, 1);
  }

  /** A serve of ball `i` from the table's own spot, waiting `wait` first. */
  private toss(i: number, slant: number, wait: number): Ball {
    const c = this.court,
      serve = c.serve * 1.05 * (this.helper ? HELPER_SPEED : 1),
      [x, y] = serveSpot(c, i);
    return { x, y, vx: slant * serve, vy: -Math.sqrt(1 - slant * slant) * serve, spin: 0, wait, serve, end: FLYING, t: 0, gap: Infinity, met: 0 };
  }

  /** Where and when a fresh serve of ball `i` comes home, for serves of every slant and for both sides the bot may stand on. It is learned by practice, once for each kind of match. */
  private serves(i: number, tide: number): readonly Ball[] {
    const phase = this.court.tide ? Math.floor(((((tide / TIDE_PERIOD) % 1) + 1) % 1) * FINE) : 0,
      key = `${this.court.serve} ${this.court.wind} ${this.court.spin} ${this.strength} ${this.helper} ${i} ${phase}`;
    let back = practised.get(key);
    if (back === undefined) {
      const at = ((phase + 0.5) / FINE) * TIDE_PERIOD;
      back = [];
      for (const slant of PRACTICE_SLANTS)
        for (const spot of this.strength === "gentle" ? [MID_X] : SPOTS) {
          const w: World = { balls: [this.toss(i, slant, 0)], bibi: MID_X, tracked: null, reaction: 0, returns: 0, now: at, tide: at };
          this.playOut(w, spot, null, spot);
          back.push({ ...w.balls[0], t: w.balls[0].t - at });
        }
      practised.set(key, back);
    }
    return back;
  }

  /** How likely ball `i`, served `lead` seconds before `home` comes home, is to clash with it. */
  private again(i: number, home: Ball, lead: number, tide: number): number {
    if (lead < 0.2) return 0;
    const back = this.serves(i, tide),
      there = { ...home, t: lead };
    let sum = 0;
    for (const b of back) if (b.end === HOME) sum += this.clash(b, there);
    return sum / back.length;
  }

  /** How likely two fresh serves are to come home in a clash, Ball 2 served `gap` seconds after Ball 1. */
  private practice(gap: number, tide: number): number {
    const slot = Math.round(gap * 20) / 20,
      phase = this.court.tide ? Math.floor(((((tide / TIDE_PERIOD) % 1) + 1) % 1) * FINE) : 0,
      key = `${this.court.serve} ${this.court.wind} ${this.court.spin} ${this.strength} ${this.helper} ${slot} ${phase}`,
      known = pairs.get(key);
    if (known !== undefined) return known;
    const ones = this.serves(0, tide + Math.max(0, -slot)),
      twos = this.serves(1, tide + Math.max(0, slot));
    let sum = 0;
    for (const a of ones) for (const b of twos) if (a.end === HOME && b.end === HOME) sum += this.clash(a, { ...b, t: b.t + slot });
    const risk = sum / (ones.length * twos.length);
    pairs.set(key, risk);
    return risk;
  }

  /** How good a shot looks: struck off `from` with the paddle at `at`, and played out in the picture. */
  private foresee(from: World, i: number, shot: { x: number; speed: number; sine: number; rest: number }, at: number): number {
    const value = this.imagine(from, i, shot, at, BOTH ? SPOTS[1] : null);
    return BOTH && this.strength !== "gentle" && from.balls.length > 1 && value < 0 ? Math.max(value, this.imagine(from, i, shot, at, SPOTS[0])) : value;
  }

  private imagine(from: World, i: number, shot: { x: number; speed: number; sine: number; rest: number }, at: number, stand: number | null): number {
    const w: World = { ...from, balls: from.balls.map((b) => ({ ...b })) },
      mine = w.balls[i],
      start = w.now + shot.rest;
    mine.x = shot.x;
    mine.y = CONTACT_Y[0];
    mine.vx = shot.sine * shot.speed;
    mine.vy = -Math.sqrt(1 - shot.sine * shot.sine) * shot.speed;
    mine.spin = returnSpin(shot.sine, this.court.spin);
    mine.wait = shot.rest;
    mine.end = FLYING;
    this.playOut(w, at, mine, stand);
    this.lastW = w;
    // Best is a clean winner, the further out of her reach the better.
    let value = mine.end !== SCORED ? 0 : mine.met > 0 ? 50 : 100 + 2 * Math.min(30, mine.gap);
    for (const b of w.balls) {
      if (b === mine) continue;
      if (b.end === SCORED && mine.end === SCORED) {
        const [one, two] = i === 0 ? [mine, b] : [b, mine];
        value -= PAIR * this.practice(two.t - one.t, w.tide - w.now + Math.min(one.t, two.t) + BREATH);
      }
      if (AGAIN > 0) {
        const k = mine.end === SCORED && b.end === HOME ? 1 : mine.end === HOME && b.end === SCORED ? -1 : 0;
        if (k !== 0) {
          const s = k > 0 ? mine : b, h = k > 0 ? b : mine;
          value -= AGAIN * this.again(k > 0 ? i : 1 - i, h, h.t - s.t - BREATH, w.tide - w.now + s.t + BREATH);
        }
      }
      if (b.end === HOME && b.t > start) {
        // The other ball must be within reach from where this shot leaves the paddle.
        const spare = Math.max(0, b.t + 0.05 - start - FRAME) * GLIDE_SPEED - Math.max(0, Math.abs(b.x - at) - this.width / 2 - 8);
        if (spare < 10) value -= 1000 - spare;
        if (mine.end === HOME) value -= 1000 * this.clash(mine, b) + 40 * Math.max(0, 1 - Math.abs(b.t - mine.t) / 0.5);
      }
    }
    return value;
  }

  /** Picks its shot at `ball`. Far ahead a rough choice is enough, to be in about the right place. */
  private choose(ball: Arrival, next: Arrival | undefined, rough: boolean): Shot {
    const half = this.width / 2,
      frames = Math.floor(ball.time / FRAME),
      serves = this.belief!.balls.some((b) => b.wait > 0),
      worlds = (serves && !rough ? SLANTS : [0]).map((slant) => this.picture(ball, slant)),
      incoming = Math.hypot(ball.vx, ball.vy),
      tried: { shot: Shot; see: ((world: World, nudge: number) => number) | null; seen: number; extra: number }[] = [];
    for (const run of RUNS)
      for (let k = 0; k < OFFSETS.length; k += rough ? 2 : 1) {
        const offset = OFFSETS[k],
          p = ball.x - offset * half;
        // The sweep it would make from here, and how fast its hand is moving at the touch.
        let at = this.at,
          hand = this.hand;
        for (let f = frames; f >= 0; f--) {
          const to = this.sweepTo(at, p, run, f);
          hand = clamp(hand * FADE + (to - at) * JUMP, -PVX_MAX, PVX_MAX);
          at = to;
        }
        const wait = this.delay(ball, at),
          rest = ball.time - frames * FRAME + (wait === Infinity ? 0 : wait),
          there = at;
        hand *= Math.exp(-PVX_DECAY * rest);
        let edge = 0,
          extra = -0.1 * Math.abs(offset),
          lift = false,
          see: ((world: World, nudge: number) => number) | null = null;
        if (wait === Infinity) extra -= 5000 + Math.abs(ball.x - at);
        else {
          const x = inside(ball.x + ball.vx * wait),
            off = clamp((x - at) / half, -1, 1),
            speed = Math.min(this.cap, incoming * humanReturn(hand)),
            sine = returnSine(off, Math.abs(hand) < FLICK_DEADZONE ? 0 : flickOf(hand));
          // The very end of the paddle is for emergencies.
          edge = 2000 * Math.max(0, Math.abs((x - at) / half) - 0.75);
          extra -= edge;
          see = (world, nudge) => this.foresee(world, ball.i, { x, speed, sine: clamp(sine + nudge, -MAX_SIN, MAX_SIN), rest }, there);
        }
        if (next) {
          // The next ball is already in sight, so this shot must leave time to reach it, by dragging or by landing under it.
          const late = LATE / next.vy,
            from = FRAME * (Math.floor((frames * FRAME + rest + 0.003) / FRAME) + 1),
            moves = Math.floor((next.time + late) / FRAME) - Math.floor((frames * FRAME + rest + 0.003) / FRAME),
            land = (next.time + late - from) * GLIDE_SPEED,
            gap = Math.max(0, Math.abs(inside(next.x + next.vx * late) - at) - (half + 13)) + 6,
            drag = Math.max(moves * DRAG_STEP, (moves - LIFT_FRAMES - 1) * GLIDE_STEP) - gap,
            settled = run === 0 && Math.abs(this.at - clampRail(p, this.width)) <= (frames - LIFT_FRAMES) * DRAG_STEP,
            spare = settled ? Math.max(drag, FINEGO ? land - gap + GAPM : (moves - 1) * GLIDE_STEP - gap) : drag;
          lift = settled && drag < 0;
          if (spare < 0) extra += LOST * spare - 1500;
          if (spare < ROOM) extra -= ROOMW * (ROOM - Math.max(0, spare));
          if (edge > 0) extra += Math.abs(drag) < 0 || drag < 0 ? edge * (1 - EDGEW) : 0;
        }
        const seen = see === null ? 0 : see(worlds[0], 0);
        tried.push({ shot: { i: ball.i, offset, run, lift, value: seen + extra }, see, seen, extra });
      }
    const better = (a: { shot: Shot }, b: { shot: Shot }) => b.shot.value - a.shot.value;
    tried.sort(better);
    if (rough) return tried[0].shot;
    if (worlds.length > 1) {
      // The likeliest shots are pictured against the other slants the coming serve may take.
      tried.length = Math.min(tried.length, NARROW);
      for (const c of tried) {
        if (c.see === null) continue;
        for (let k = 1; k < worlds.length; k++) c.seen += c.see(worlds[k], 0);
        c.seen /= worlds.length;
        c.shot.value = c.seen + c.extra;
      }
      tried.sort(better);
    }
    tried.length = Math.min(tried.length, TOP);
    for (const c of tried) {
      if (c.see === null) continue;
      let sum = c.seen;
      for (const w of worlds) sum += (c.see(w, -NUDGE) + c.see(w, NUDGE)) / worlds.length;
      c.shot.value = sum / 3 + c.extra;
    }
    tried.sort(better);
    if (E.DBG) {
      const c = tried[0];
      this.pred = `n${tried.length} extra ${c.extra.toFixed(0)} ` + (c.see === null ? "MISS" : worlds.map((w) => { const v = c.see!(w, 0); return v.toFixed(0) + "[" + this.lastW!.balls.map((b) => (b.end === SCORED ? `S${b.t.toFixed(2)}` : b.end === HOME ? `H${b.t.toFixed(2)}@${b.x.toFixed(0)}` : "F") + "m" + b.met).join(" ") + "]"; }).join(" "));
    }
    return tried[0].shot;
  }
  lastW: World | null = null;
  pred = "";
}
