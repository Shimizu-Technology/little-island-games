/**
 * The skilled player for the new Beach Ball's 56-level sweep (spec-beach-ball: required target 6 under
 * "Child-like test bot definition & required build-test targets", and "Skilled bot check").
 *
 * It is a player, not a cheat:
 *   - It moves only through touches. It drags its finger at up to 560 u/s, or lifts it and lands it
 *     somewhere else, after which the paddle glides there by itself as it does for any child. A
 *     lifted hand takes at least 0.05 s to land again.
 *   - Everything it knows comes from `look`, which copies only what the screen shows, and it acts on
 *     that picture 0.15 s late. The one thing it feels at once is its own paddle.
 *   - It never reads Bibi's state. Like a player who knows her well, it works out which ball she is
 *     after and how tired she is from what it has seen, and pictures where she will run from where
 *     her paddle stands.
 *   - It cannot know where a serve will go until that serve moves.
 *
 * It aims for the open corner, with or without a flick: the shot Bibi falls furthest short of. With
 * two balls in play it also keeps them from coming home to opposite corners at the same moment, by
 * the shots it picks and by the side of the middle it waits on, since Bibi hits away from it. When
 * they do come together, it strikes the first with one end of its paddle and lands under the other.
 *
 * tests/helpers/beach-skilled-sweep.ts plays the matches.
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
  LOCK,
  MAX_SIN,
  MID_X,
  NEAR_TOUCH,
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
import { flickOf, humanReturn, returnSine, returnSpin, returned, ringBounce, ringTime, sidewaysLimit, sweptCapsule, wallBounce } from "../../src/arcade/games/beach-ball/play/physics";

/** The bot plays at 60 frames a second, as a screen does. */
export const FRAME = 1 / 60;
/** It acts on what it saw this many frames ago: 0.15 s. */
export const REACTION_FRAMES = 9;
const REACTION = REACTION_FRAMES * FRAME;
/** Its finger drags at up to 560 u/s. */
export const DRAG_STEP = 560 * FRAME;
/** A lifted finger lands again after this many frames at the soonest. */
export const LIFT_FRAMES = 3;
const GLIDE_STEP = GLIDE_SPEED * FRAME;

/** What the screen shows of a ball. `wait` is the time left on its drop-in ring, and `up` whether its next serve goes to Bibi. */
type SeenBall = { x: number; y: number; vx: number; vy: number; spin: number; wait: number; serve: number; up: boolean };
/** What the screen shows: the balls, Bibi's paddle, and the clocks the wind and the tide swing to. */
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
/** A shot: strike ball `i` this far off the paddle's middle (in half-widths), sweeping for `run` frames to one side. */
type Shot = { i: number; offset: number; run: number; value: number };
/** A shot as it leaves the paddle: from where, how fast, at what angle, and how long after the last whole frame. */
type Strike = { x: number; speed: number; sine: number; rest: number };
/** Where it means to wait: at `side`, and from the moment `turn` on the other side of the middle. */
type Wait = { side: number; turn: number };
/** One movement that meets two balls: stand at `at`, and land at `to` in `frames`. The closer meeting has `margin` u to spare. */
type Double = { at: number; to: number; frames: number; margin: number };

/** `n` slants spread over every serve there is, each the sideways share of its speed. A serve's is at most 0.525. */
const spread = (n: number) => Array.from({ length: n }, (_, i) => (0.52 * (2 * i + 1 - n)) / n);
/** The places on its paddle it tries a shot off, and the sweeps it tries it with. */
const OFFSETS = Array.from({ length: 19 }, (_, i) => 0.13 * (i - 9));
const RUNS = [0, -8, 8];
/** The slants a coming serve is pictured at when it picks a shot, when it picks a side to wait on, and when it practises. */
const SHOT_SLANTS = [0, ...spread(5).filter((slant) => Math.abs(slant) > 0.01)];
const SIDE_SLANTS = spread(7);
const PRACTICE_SLANTS = spread(12);
/** Its best shots are pictured again turned this much to either side, since a real one never goes exactly where it is meant to. */
const NUDGE = 0.015;
/** How many shots it pictures against every slant, and how many of those again with a nudge. */
const LIKELY = 12;
const BEST = 8;
/** When neither side will do, it tries changing sides after each of these many seconds: Bibi runs for the other corner from then on. */
const TURNS = Array.from({ length: 16 }, (_, k) => 0.08 * (k + 1));
/** The two places it waits at, one on each side of the middle. */
const SIDES = [MID_X - 10, MID_X + 10];
/** It starts for a coming ball this long before the ball comes home. */
const START = 0.6;
/** A ball may still be met this far past the contact line, on a paddle's rounded end. */
const LATE = 23;
/** It counts a ball as struck only when the touch is this many u clear of a miss, and otherwise keeps after it. */
const SURE = 3;
/** Where on its paddle it tries to strike the first of two balls, in half-widths toward the far end. */
const ENDS = [1.3, 1.25, 1.2, 1.15, 1.1, 1.05, 1, 0.95, 0.9, 0.85, 0.8, 0.6, 0.3, 0];
/** It likes to have this many u to spare when it goes from one ball to the next: two frames of dragging. */
const EASE = 2 * DRAG_STEP;
/** It tries for two balls even when its picture falls this many u short, since the picture is not exact. */
const HOPE = -25;
/** The tide's swing is split into this many parts in what it remembers of its practice. */
const TIDE_PARTS = 16;
const TIDE_PERIOD = (2 * Math.PI) / TIDE_RATE;
const BREATH = BREATH_TICKS * TICK;
/** Two balls that leave it this many u to spare are no trouble, and two that leave it this many short are lost. */
const ROOM = 40;
/** What it costs, against 100 for a clean winner, when two balls come home together in its picture, and after serves it cannot see yet. */
const FEAR = 1000;
const SERVE_FEAR = 10000;

/** How far it can get in this long: by dragging, or by lifting its finger and landing it further on, if that is quicker. */
const reach = (seconds: number) => Math.max(seconds * (DRAG_STEP / FRAME), (seconds - LIFT_FRAMES * FRAME) * GLIDE_SPEED + LOCK);

/** Hand speed as the paddle smooths it: what one frame leaves of it, and what one u of movement adds. */
const FADE = Math.exp(-PVX_DECAY * FRAME);
const JUMP = (1 - Math.exp(-PVX_DECAY * TICK)) / TICK;

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const toward = (from: number, to: number, step: number) => from + clamp(to - from, -step, step);
const inside = (x: number) => clamp(x, WALL_LO, WALL_HI);
const copy = (w: World): World => ({ ...w, balls: w.balls.map((b) => ({ ...b })) });

/** Where practised serves came home, and how often pairs of them clashed, learned once for each kind of match. */
const practised = new Map<string, readonly Ball[]>();
const clashed = new Map<string, number>();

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
  /** The last sight acted on, the picture built up to it, and how often Bibi has returned since the last point. */
  private last: Sight | null = null;
  private belief: World = { balls: [], bibi: MID_X, tracked: null, reaction: 0, returns: 0, now: 0, tide: 0 };
  private returns = 0;
  private heading = "";
  /** The side of the middle it waits on, and the frames since it last thought about that. */
  private wait: Wait = { side: SIDES[1], turn: Infinity };
  private waited = 0;

  /** Where its paddle is, and how fast its hand is sweeping. */
  private at = MID_X;
  private hand = 0;
  private shot: Shot | null = null;
  /** The balls coming home, soonest first. */
  private coming: Arrival[] = [];
  /** Balls it has just struck but, 0.15 s behind, still sees coming. */
  private struck: boolean[] = [false, false];
  /** Its plan for two balls, kept from frame to frame while it stays good. */
  private plan: Double | null = null;
  /** A lifted finger: the frames until it may land, where, and whether it is on its way from one ball to another. */
  private lifted: { frames: number; to: number; double: boolean } | null = null;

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
    // While its finger is up or its paddle is gliding, only its eyes work.
    const busy = this.lifted !== null || s.paddles[0].glide,
      up = this.lifted !== null,
      to = this.think(this.sights.shift()!, busy);
    if (up) return this.land();
    if (busy) return [];
    if (this.lifted !== null) {
      this.hand = 0;
      return [{ type: "up", id: 1 }];
    }
    this.hand = clamp(this.hand * FADE + (to - this.at) * JUMP, -PVX_MAX, PVX_MAX);
    this.at = to;
    return [{ type: "move", id: 1, x: to, y: PADDLE_Y[0] }];
  }

  /** Waits with its finger up, and lands it when the moment comes. */
  private land(): BeachPlayInput[] {
    const hand = this.lifted!,
      [one, two] = this.coming;
    hand.frames--;
    if (hand.double && two) {
      const plan = this.both(one, two, Math.max(0, hand.frames), true);
      if (plan.frames > 0) return [];
      hand.to = plan.to;
    } else if (hand.double && one) hand.to = this.under(one);
    if (hand.frames > 0) return [];
    this.lifted = null;
    return [{ type: "down", id: 1, x: hand.to, y: PADDLE_Y[0] }];
  }

  /** Where its finger goes next. It may also lift its finger. */
  private think(v: Sight, busy: boolean): number {
    this.watch(v);
    const fresh = this.news(v);
    this.coming = this.read(v);
    const [ball, next] = this.coming,
      near = ball !== undefined && ball.time <= START + FRAME,
      wait = near ? MID_X : this.stance(fresh);
    if (busy) this.hand = 0;
    let to = this.at;
    if (busy) {
      if (!ball) this.shot = null;
      this.plan = null;
    } else if (!this.saveBoth(ball, next)) {
      if (!ball) this.shot = null;
      else this.save(ball);
      // With one ball it goes straight under it, and with two it waits on the side it has picked.
      if (!near) to = toward(this.at, ball && this.belief.balls.length === 1 ? clampRail(ball.x, this.width) : wait, DRAG_STEP);
      else to = this.meet(ball, next, fresh);
      if (this.lifted !== null) to = this.at;
    } else if (this.lifted === null) to = toward(this.at, this.plan!.at, DRAG_STEP);
    for (const a of this.coming) if (a.time + this.delay(a, to, SURE) < FRAME - 0.003) this.struck[a.i] = true;
    return to;
  }

  /** Where its finger goes next to strike the ball that is nearly home. */
  private meet(ball: Arrival, next: Arrival | undefined, fresh: boolean): number {
    // A ball past the paddle's face may still meet a rounded end: it holds still for that, or else chases the ball.
    if (ball.time < 0) return this.delay(ball, this.at, SURE) === Infinity ? toward(this.at, this.under(ball), DRAG_STEP) : this.at;
    const frames = Math.floor(ball.time / FRAME);
    if ((frames <= 24 && this.shot?.i !== ball.i) || frames === 24 || frames === 11 || (fresh && frames > 1)) this.shot = this.choose(ball, next, frames > 14);
    if (this.shot?.i !== ball.i) return toward(this.at, clampRail(ball.x, this.width), DRAG_STEP);
    return this.sweep(this.at, ball.x - (this.shot.offset * this.width) / 2, this.shot.run, frames);
  }

  /** Where to land to meet a ball at the last moment it can be met. */
  private under(a: Arrival) {
    return clampRail(inside(a.x + (a.vx * LATE) / a.vy), this.width);
  }

  /** Lifts to land nearer the ball when dragging would be too late and landing gains time. */
  private save(ball: Arrival) {
    const late = LATE / ball.vy,
      x = inside(ball.x + ball.vx * late),
      gap = Math.abs(x - this.at) - (this.width / 2 + CAP_R),
      frames = Math.floor((ball.time + late) / FRAME);
    if (Math.abs(x - this.at) <= NEAR_TOUCH || frames * DRAG_STEP >= gap || reach(frames * FRAME) <= frames * DRAG_STEP) return;
    this.lifted = { frames: LIFT_FRAMES, to: this.under(ball), double: false };
  }

  /** Follows or makes a plan for two balls that come home too close together and too far apart to drag between. False when it has none. */
  private saveBoth(one: Arrival | undefined, two: Arrival | undefined): boolean {
    if (!one || !two || one.time <= 0 || one.time > 0.75 || two.time - one.time > 0.4) return this.drop();
    const late = LATE / two.vy,
      // What it would have to spare by dragging from one end of its paddle under the first ball to the other end under the second.
      room = ((two.time - one.time + late) / FRAME - 1) * DRAG_STEP - Math.max(0, Math.abs(inside(two.x + two.vx * late) - one.x) - this.width - CAP_R);
    if (room > EASE) return this.drop();
    const plan = this.both(one, two, LIFT_FRAMES, false);
    if (plan.margin <= HOPE) return false;
    this.shot = null;
    if (plan.frames === LIFT_FRAMES && Math.abs(plan.at - this.at) < 0.5) this.lifted = { frames: LIFT_FRAMES, to: plan.to, double: true };
    return true;
  }

  private drop() {
    this.plan = null;
    return false;
  }

  /**
   * Plans one movement that meets two balls: stand at a place, lift, and land under the other ball, so the paddle glides
   * from one to the other. A hand already lifted cannot move its paddle first, and lands after `soonest` frames or later.
   */
  private both(one: Arrival, two: Arrival, soonest: number, up: boolean): Double {
    const kept = this.plan,
      end = Math.max(one.time + LATE / one.vy, two.time + LATE / two.vy),
      // The frames it takes to drag to a place and lift there.
      ready = (at: number) => Math.ceil(Math.abs(at - this.at) / DRAG_STEP - 1e-6) + LIFT_FRAMES;
    let best: Double = { at: this.at, to: MID_X, frames: soonest, margin: -Infinity },
      score = -Infinity;
    const weigh = (a: Arrival, b: Arrival, at: number, to: number, frames: number, bonus: number) => {
      let first = -Infinity,
        second = -Infinity;
      for (let t = Math.max(0, one.time); t < end; t += TICK) {
        const me = this.glided(at, to, t - frames * FRAME);
        first = Math.max(first, this.spare(a, t, me));
        second = Math.max(second, this.spare(b, t, me));
      }
      const margin = Math.min(first, second, 12);
      if (margin + bonus <= score) return;
      score = margin + bonus;
      best = { at, to, frames, margin };
    };
    for (const [a, b] of [
      [one, two],
      [two, one],
    ]) {
      const far = this.under(b),
        way = Math.sign(far - a.x),
        meet = Math.max(0, Math.floor(a.time / FRAME));
      for (let n = Math.max(soonest, meet - 4); n <= Math.max(soonest, meet + 2); n++) {
        if (up) {
          for (const to of this.landings(this.at, far, b, n)) weigh(a, b, this.at, to, n, 0);
          continue;
        }
        for (const end of ENDS) {
          const at = clampRail(a.x + way * ((end * this.width) / 2 - GLIDE_SPEED * Math.max(0, a.time - n * FRAME)), this.width);
          if (ready(at) <= n) for (const to of this.landings(at, far, b, n)) weigh(a, b, at, to, n, 0);
        }
        // Once it has a plan it leans toward keeping it, so it does not waver between two that are equally good.
        if (kept !== null && kept.frames - 1 === n && ready(kept.at) <= n) for (const to of this.landings(kept.at, far, b, n)) weigh(a, b, kept.at, to, n, 1);
      }
    }
    return (this.plan = best);
  }

  /**
   * Where to land to go from `at` to ball `b`: right under it, or, when the glide would not get that far in time, just
   * as far as it does get. A paddle closer than 18 u to the finger locks onto it at once, so landing short gains those 18 u.
   */
  private landings(at: number, far: number, b: Arrival, frames: number) {
    const reach = Math.max(0, b.time + LATE / b.vy - frames * FRAME - 2 * TICK) * GLIDE_SPEED + LOCK;
    return Math.abs(far - at) <= reach || reach <= NEAR_TOUCH ? [far] : [toward(at, far, reach), far];
  }

  /** Where a paddle is `seconds` after a finger lands at `to`: there at once when that is near, and otherwise gliding until it locks on. */
  private glided(at: number, to: number, seconds: number) {
    if (seconds <= 0) return at;
    const me = toward(at, to, GLIDE_SPEED * seconds);
    return Math.abs(to - at) <= NEAR_TOUCH || Math.abs(to - me) <= LOCK ? to : me;
  }

  /** How many u a paddle at `me` has to spare as it meets ball `a` at time `t`. Below 0 it does not touch it. */
  private spare(a: Arrival, t: number, me: number) {
    const past = (t - a.time) * a.vy;
    if (past < 0 || past > LATE) return -Infinity;
    const up = CAP_REACH - past;
    return Math.sqrt(CAP_REACH * CAP_REACH - up * up) + this.width / 2 - CAP_R - Math.abs(inside(a.x + a.vx * (t - a.time)) - me);
  }

  /** The finger's next place on a sweep that meets the ball at `p` with `frames` whole frames left. */
  private sweep(from: number, p: number, run: number, frames: number) {
    return clampRail(toward(from, clampRail(p - Math.sign(run) * Math.min(Math.abs(run), frames) * DRAG_STEP, this.width), DRAG_STEP), this.width);
  }

  /** How long after crossing the contact line a ball will meet a paddle that is at `at` from now on: 0 on its flat face, later on a rounded end, and never if it is out of reach or within `sure` u of that. */
  private delay(a: Arrival, at: number, sure = 0) {
    const flat = this.width / 2 - CAP_R - sure;
    if (Math.abs(a.x - at) - flat > CAP_REACH + (Math.abs(a.vx) * CAP_REACH) / a.vy) return Infinity;
    for (let wait = Math.max(0, -a.time); wait * a.vy < CAP_REACH - 0.5; wait += TICK) {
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
      // It follows this ball alone, as if every other were out of play.
      const w = copy(this.belief),
        f = w.balls[i];
      w.balls.forEach((q, k) => (q.end = k === i ? FLYING : SCORED));
      for (let k = 0; k < 600 && f.end === FLYING && (f.vy > 0 || f.y > CONTACT_Y[1]); k++) this.advance(w, FRAME, MID_X);
      if (f.end !== HOME) return;
      const time = f.t - v.now - REACTION;
      if (time > 2 * FRAME) this.struck[i] = false;
      if (time + LATE / f.vy > 0 && !this.struck[i]) coming.push({ i, x: f.x, time, vx: f.vx, vy: f.vy });
    });
    return coming.sort((a, b) => a.time - b.time);
  }

  /** Follows Bibi from one sight to the next, so it knows which ball she is after and how many she has returned. */
  private watch(v: Sight) {
    const w = this.belief,
      last = this.last;
    if (last !== null) {
      for (let k = 0; k < 4; k++) this.advance(w, FRAME / 4, this.trail[0]);
      v.balls.forEach((b, i) => {
        const was = last.balls[i];
        if (b.wait > 0 && was.wait === 0) this.returns = 0;
        else if (was.vy < 0 && b.vy > 0 && b.y < 130) {
          this.returns++;
          if (bibiResting({ returns: this.returns })) w.tracked = null;
        }
      });
    }
    this.last = v;
    this.belief = {
      balls: v.balls.map((b) => ({ x: b.x, y: b.y, vx: b.vx, vy: b.vy, spin: b.spin, wait: b.wait, serve: b.serve, end: FLYING, t: 0, gap: Infinity, met: 0 })),
      bibi: v.bibi,
      tracked: w.tracked,
      reaction: w.reaction,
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
          speed = Math.sqrt(b.vx * b.vx + b.vy * b.vy),
          limit = sidewaysLimit(speed, this.helper);
        b.vx = clamp(b.vx + push * left, -limit, limit);
        b.vy = Math.sign(b.vy) * Math.sqrt(Math.max(1, speed * speed - b.vx * b.vx));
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

  /** The picture brought up to now from the old sight. A waiting ball's serve cannot be seen yet, so it is pictured at the given slant. */
  private ahead(slant: number): World {
    const w = copy(this.belief);
    w.balls.forEach((q, i) => {
      if (q.wait === 0) return;
      q.vx = slant * q.serve;
      q.vy = (this.last!.balls[i].up ? -1 : 1) * Math.sqrt(1 - slant * slant) * q.serve;
    });
    for (let k = 0; k < REACTION_FRAMES; k++) this.advance(w, FRAME, this.trail[k + 1] ?? this.at);
    return w;
  }

  /** Which side of the middle to wait on until the next ball is close. Bibi hits away from that side, so the right one keeps two balls from coming home together. */
  private stance(fresh: boolean): number {
    const balls = this.belief.balls;
    if (balls.length < 2) return MID_X;
    // On Gentle she does not aim, so either side will do.
    if (this.strength === "gentle") return SIDES[1];
    const now = this.last!.now + REACTION,
      kept = now < this.wait.turn ? this.wait : { side: 2 * MID_X - this.wait.side, turn: Infinity };
    this.wait = kept;
    if (!fresh && this.waited++ % REACTION_FRAMES !== 0) return kept.side;
    const unseen = balls.some((b) => b.wait > 0 && b.wait < 1.2),
      worlds = (unseen ? SIDE_SLANTS : [0]).map((slant) => this.ahead(slant)),
      // It stays with what it is doing when nothing else looks better.
      worth = (wait: Wait) => {
        let value = wait.side === kept.side && wait.turn === kept.turn ? 1 : 0;
        for (const from of worlds) {
          const w = copy(from);
          this.playOut(w, this.at, null, wait);
          for (const b of w.balls) if (b.end === SCORED) value += 10;
          value -= FEAR * this.clash(w.balls[0], w.balls[1]);
        }
        return value;
      };
    let best = -Infinity;
    const weigh = (wait: Wait) => {
      const value = worth(wait);
      if (value <= best) return;
      best = value;
      this.wait = wait;
    };
    weigh(kept);
    for (const side of SIDES) weigh({ side, turn: Infinity });
    if (best < 0) for (const side of SIDES) for (const turn of TURNS) weigh({ side, turn: now + turn });
    return this.wait.side;
  }

  /** Plays the picture on until every ball is home or has scored. Its own paddle starts at `at` and waits where `wait` says, except to go to a ball that is nearly home. `mine` is the ball it has just struck. */
  private playOut(w: World, at: number, mine: Ball | null, wait: Wait) {
    const span = WALL_HI - WALL_LO,
      dt = 2 * FRAME,
      seen = w.balls.map((b) => (b !== mine && b.vy > 0 ? 1 : 0));
    let me = at;
    for (let k = 0; k < 135; k++) {
      // With one ball there is nothing more to learn once Bibi has met it.
      if (w.balls.length === 1 && mine !== null && mine.met > 0) return;
      let soonest = START,
        to = w.now < wait.turn ? wait.side : 2 * MID_X - wait.side,
        flying = false;
      for (let i = 0; i < w.balls.length; i++) {
        const b = w.balls[i];
        if (b.end !== FLYING) continue;
        flying = true;
        if (b.vy <= 0 || b.wait > 0) {
          seen[i] = 0;
          continue;
        }
        seen[i] += dt;
        const eta = (CONTACT_Y[0] - b.y) / b.vy;
        if (seen[i] < REACTION || eta >= soonest) continue;
        soonest = eta;
        // It goes to where the ball's path leads, folded back at the side walls.
        const far = (((b.x + b.vx * eta - WALL_LO) % (2 * span)) + 2 * span) % (2 * span);
        to = clampRail(WALL_LO + (far > span ? 2 * span - far : far), this.width);
      }
      if (!flying) return;
      me = toward(me, to, 2 * DRAG_STEP);
      this.advance(w, dt, me);
    }
  }

  /** How badly two balls clash as they come home: 0 with time to spare for both, and 1 with no way to meet both. */
  private clash(a: Ball, b: Ball) {
    return a.end === HOME && b.end === HOME ? clamp((ROOM - this.leeway(a, b)) / (2 * ROOM), 0, 1) : 0;
  }

  /** How many u two balls coming home leave it to spare when it meets both. Below 0 it cannot meet both. */
  private leeway(a: Ball, b: Ball) {
    // It touches the first with one end of its paddle, glides, and catches the second as late as it can with the other end.
    const [one, two] = a.t <= b.t ? [a, b] : [b, a],
      late = LATE / two.vy;
    return (two.t - one.t + late - 2 * FRAME) * GLIDE_SPEED + LOCK + this.width + CAP_R - Math.abs(inside(two.x + two.vx * late) - one.x);
  }

  /** What it remembers of a kind of match, with the tide where it is. */
  private memory(tide: number, what: number) {
    const part = this.court.tide ? Math.floor((((tide / TIDE_PERIOD) % 1) + 1) * TIDE_PARTS) % TIDE_PARTS : 0;
    return { part, key: [this.court.serve, this.court.wind, this.court.spin, this.strength, this.helper, part, what].join() };
  }

  /** Where and when a fresh serve of ball `i` comes home, for every slant and from both sides. Its times count from the serve. */
  private serves(i: number, tide: number): readonly Ball[] {
    const { part, key } = this.memory(tide, i),
      known = practised.get(key);
    if (known !== undefined) return known;
    const now = ((part + 0.5) / TIDE_PARTS) * TIDE_PERIOD,
      serve = this.court.serve * 1.05 * (this.helper ? HELPER_SPEED : 1),
      [x, y] = serveSpot(this.court, i),
      back: Ball[] = [];
    for (const slant of PRACTICE_SLANTS)
      for (const side of SIDES) {
        const ball: Ball = { x, y, vx: slant * serve, vy: -Math.sqrt(1 - slant * slant) * serve, spin: 0, wait: 0, serve, end: FLYING, t: 0, gap: Infinity, met: 0 };
        this.playOut({ balls: [ball], bibi: MID_X, tracked: null, reaction: 0, returns: 0, now, tide: now }, side, null, { side, turn: Infinity });
        back.push({ ...ball, t: ball.t - now });
      }
    practised.set(key, back);
    return back;
  }

  /** How likely a serve of ball `i` at time `at` is to clash with `home`, a ball that comes home after it. */
  private serveRisk(i: number, at: number, home: Ball, tide: number): number {
    if (home.t - at < 0.2) return 0;
    const back = this.serves(i, tide),
      there = { ...home, t: home.t - at };
    let sum = 0;
    for (const b of back) sum += this.clash(b, there);
    return sum / back.length;
  }

  /** How likely two fresh serves are to clash, Ball 2 served `gap` seconds after Ball 1. `tide` is when the first of them goes. */
  private pairRisk(gap: number, tide: number): number {
    const slot = Math.round(gap * 20) / 20,
      { key } = this.memory(tide, 2 + slot),
      known = clashed.get(key);
    if (known !== undefined) return known;
    const ones = this.serves(0, tide + Math.max(0, -slot)),
      twos = this.serves(1, tide + Math.max(0, slot));
    let sum = 0;
    for (const b of twos) {
      const later = { ...b, t: b.t + slot };
      for (const a of ones) sum += this.clash(a, later);
    }
    const risk = sum / (ones.length * twos.length);
    clashed.set(key, risk);
    return risk;
  }

  /** How good a shot at ball `i` looks, played out in the picture from the moment it leaves the paddle at `at`. */
  private foresee(from: World, i: number, strike: Strike, at: number): number {
    const value = this.imagine(from, i, strike, at, SIDES[1]);
    // When that goes badly with two balls, waiting on the other side afterward may still save it.
    return value < 0 && from.balls.length > 1 && this.strength !== "gentle" ? Math.max(value, this.imagine(from, i, strike, at, SIDES[0])) : value;
  }

  private imagine(from: World, i: number, strike: Strike, at: number, side: number): number {
    const w = copy(from),
      mine = w.balls[i],
      start = w.now + strike.rest,
      tide = w.tide - w.now;
    mine.x = strike.x;
    mine.y = CONTACT_Y[0];
    mine.vx = strike.sine * strike.speed;
    mine.vy = -Math.sqrt(1 - strike.sine * strike.sine) * strike.speed;
    mine.spin = returnSpin(strike.sine, this.court.spin);
    mine.wait = strike.rest;
    mine.end = FLYING;
    this.playOut(w, at, mine, { side, turn: Infinity });
    // Best is a clean winner, the further out of her reach the better.
    let value = mine.end !== SCORED ? 0 : mine.met > 0 ? 50 : 100 + 2 * Math.min(30, mine.gap);
    if (w.balls.length < 2) return value;
    const other = w.balls[1 - i],
      [one, two] = w.balls;
    if (one.end === SCORED && two.end === SCORED) value -= SERVE_FEAR * this.pairRisk(two.t - one.t, tide + Math.min(one.t, two.t) + BREATH);
    else if (one.end === SCORED && two.end === HOME) value -= SERVE_FEAR * this.serveRisk(0, one.t + BREATH, two, tide + one.t + BREATH);
    else if (one.end === HOME && two.end === SCORED) value -= SERVE_FEAR * this.serveRisk(1, two.t + BREATH, one, tide + two.t + BREATH);
    else value -= FEAR * this.clash(one, two);
    if (other.end === HOME && other.t > start) {
      // The other ball must be within reach from where this shot leaves the paddle.
      const spare = Math.max(0, other.t + 0.05 - start - FRAME) * GLIDE_SPEED - Math.max(0, Math.abs(other.x - at) - this.width / 2 - 8);
      if (spare < 10) value -= FEAR - spare;
    }
    return value;
  }

  /** Picks its shot at `ball`. Far ahead a rough choice is enough, to be in about the right place. */
  private choose(ball: Arrival, next: Arrival | undefined, rough: boolean): Shot {
    const half = this.width / 2,
      frames = Math.floor(ball.time / FRAME),
      unseen = !rough && this.belief.balls.some((b) => b.wait > 0),
      worlds = (unseen ? SHOT_SLANTS : [0]).map((slant) => {
        const w = this.ahead(slant);
        for (let k = 0; k < frames; k++) this.advance(w, FRAME, this.at + ((ball.x - this.at) * k) / frames);
        return w;
      }),
      tried: { shot: Shot; strike: Strike | null; at: number; seen: number; cost: number }[] = [];
    for (const run of RUNS)
      for (let k = 0; k < OFFSETS.length; k += rough ? 3 : 1) {
        const offset = OFFSETS[k],
          p = ball.x - offset * half;
        // The sweep it would make from here, and how fast its hand is moving at the touch.
        let at = this.at,
          hand = this.hand;
        for (let f = frames; f >= 0; f--) {
          const to = this.sweep(at, p, run, f);
          hand = clamp(hand * FADE + (to - at) * JUMP, -PVX_MAX, PVX_MAX);
          at = to;
        }
        const wait = this.delay(ball, at),
          missed = wait === Infinity,
          rest = ball.time - frames * FRAME + (missed ? 0 : wait),
          x = inside(ball.x + (missed ? 0 : ball.vx * wait)),
          off = (x - at) / half;
        hand *= Math.exp(-PVX_DECAY * rest);
        const strike = missed
          ? null
          : {
              x,
              speed: Math.min(this.cap, Math.hypot(ball.vx, ball.vy) * humanReturn(hand)),
              sine: returnSine(clamp(off, -1, 1), Math.abs(hand) < FLICK_DEADZONE ? 0 : flickOf(hand)),
              rest,
            };
        // The very end of the paddle is for emergencies.
        let cost = 0.1 * Math.abs(offset) + (missed ? 5000 + Math.abs(ball.x - at) : 2000 * Math.max(0, Math.abs(off) - 0.75));
        if (next) {
          // The next ball is already in sight, so this shot must leave time to reach it, by dragging or by landing under it.
          const late = LATE / next.vy,
            turn = FRAME * (Math.floor((frames * FRAME + rest + 0.003) / FRAME) + 1),
            spare = reach(next.time + late - turn) - Math.max(0, Math.abs(inside(next.x + next.vx * late) - at) - half - CAP_R);
          if (spare < EASE) cost += (spare < 0 ? 1500 : 0) + 10 * (EASE - spare);
        }
        const seen = strike === null ? 0 : this.foresee(worlds[0], ball.i, strike, at);
        tried.push({ shot: { i: ball.i, offset, run, value: seen - cost }, strike, at, seen, cost });
      }
    const sort = () => tried.sort((a, b) => b.shot.value - a.shot.value);
    sort();
    if (rough || this.belief.balls.length === 1) return tried[0].shot;
    if (worlds.length > 1) {
      // The likeliest shots are pictured against the other slants the coming serve may take.
      tried.length = LIKELY;
      for (const c of tried) {
        if (c.strike === null) continue;
        for (let k = 1; k < worlds.length; k++) c.seen += this.foresee(worlds[k], ball.i, c.strike, c.at);
        c.seen /= worlds.length;
        c.shot.value = c.seen - c.cost;
      }
      sort();
    }
    tried.length = BEST;
    for (const c of tried) {
      if (c.strike === null) continue;
      let sum = c.seen;
      for (const w of worlds)
        for (const nudge of [-NUDGE, NUDGE]) sum += this.foresee(w, ball.i, { ...c.strike, sine: clamp(c.strike.sine + nudge, -MAX_SIN, MAX_SIN) }, c.at) / worlds.length;
      c.shot.value = sum / 3 - c.cost;
    }
    return sort()[0].shot;
  }
}
