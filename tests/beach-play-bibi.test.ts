/**
 * BB1.04 (issue #272): Bibi's visible, deterministic miss model in the new Beach Ball's pure engine
 * (spec-beach-ball: "Computer opponent ("Bibi"): deterministic miss model, reach proof, and
 * tiring", "Swept-capsule miss & save fixtures", the replay check's tick order and targets, and
 * Testing Decisions item 7). Every test drives the engine through its public step and reads states.
 */
import { describe, expect, it } from "vitest";
import { bibiSpeed, pickThreat, reactionTicks, threatEta } from "../src/arcade/games/beach-ball/play/bibi";
import * as C from "../src/arcade/games/beach-ball/play/constants";
import { courtFor, type Court } from "../src/arcade/games/beach-ball/play/court";
import {
  beachPlayReduce,
  beachPlayStep,
  beachPlayStepOn,
  createBeachPlay,
  openingWait,
  validBeachPlay,
  type Ball,
  type BeachPlayState,
  type Strength,
} from "../src/arcade/games/beach-ball/play/engine";
import { idleBibi, idlePaddle } from "../src/arcade/games/beach-ball/play/shape";
import { FIXTURES, RATES, runFixture } from "./helpers/beach-bibi";
import { placedAt, play, rally, send, settled, start, tick, type Options } from "./helpers/beach-play";

const TICK = C.TICK;
const STRENGTHS = ["gentle", "steady", "zippy"] as const;
type Loose = Record<string, any>;
const clone = (s: BeachPlayState): Loose => JSON.parse(JSON.stringify(s));
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

/** A calm two-ball court: World 3's first court, float ring and all, with its wind set to 0. */
const CALM_PAIR: Court = { ...courtFor("w3-1", "solo"), wind: 0 };
const calm = (s: BeachPlayState, n = 1, court: Court = CALM_PAIR) => {
  for (let i = 0; i < n; i++) s = beachPlayStepOn(s, TICK, court);
  return s;
};

/**
 * The match facts for `returns` returns by Bibi on the first ball since the last point: that many
 * hits, that ball's rally, and their score and cues.
 */
const returned = (returns: number) => ({
  hits: returns,
  ballRally: returns,
  score: returns * C.HIT_POINTS,
  event: returns,
  cue: (returns > 0 ? "paddle" : "ready") as BeachPlayState["cue"],
  bibi: { ...idleBibi(), returns },
});

/** A one-ball match on World 1 with the ball as given, the paddles where given, and Bibi's returns so far. */
function single(ball: Partial<Ball>, o: Options = {}, at: [number, number] = [180, 180], returns = 0): BeachPlayState {
  const s = rally({ ...ball, rally: returns }, o, returned(returns));
  return placedAt(s, { ...s, paddles: [idlePaddle(at[0]), idlePaddle(at[1])] });
}

/** A two-ball match on World 3 with both balls as given, Bibi at `bibiX`, and her returns so far on Ball 2. */
function pair(b0: Partial<Ball>, b1: Partial<Ball>, bibiX = 180, o: Options = {}, returns = 0): BeachPlayState {
  const s = start({ level: "w3-1", ...o }),
    balls = [
      { ...s.balls[0], wait: 0, ...b0 },
      { ...s.balls[1], wait: 0, rally: returns, ...b1 },
    ];
  return placedAt(s, { ...s, tick: openingWait(1) + 10, balls, paddles: [idlePaddle(180), idlePaddle(bibiX)], ...returned(returns) });
}

/** Ticks until the score changes, returning the state on the tick the point landed. */
function untilPoint(s: BeachPlayState, step = (t: BeachPlayState) => tick(t)) {
  const was = s.points[0] + s.points[1];
  for (let i = 0; i < 3000; i++) {
    s = step(s);
    expect(validBeachPlay(s)).toBe(true);
    if (s.points[0] + s.points[1] !== was) return s;
  }
  throw new Error("no point was scored");
}

/** Her place on each of the next `n` ticks, and the state after them. */
function trail(s: BeachPlayState, n: number, step = (t: BeachPlayState) => tick(t)) {
  const xs: number[] = [];
  for (let i = 0; i < n; i++) {
    s = step(s);
    xs.push(s.paddles[1].x);
  }
  return { xs, s };
}

describe("Bibi's three strengths", () => {
  it("move slower than today with no random wobble, and keep their sight, look-ahead, attack and return pace", () => {
    expect(C.BIBI_SPEED).toEqual([76, 135, 180]);
    expect(C.BIBI_REACTION).toEqual([0.3, 0.22, 0.2]);
    expect(C.BIBI_SIGHT).toEqual([260, 310, 350]);
    expect(C.BIBI_LOOK).toEqual([60, 140, 220]);
    expect(C.BIBI_ATTACK).toEqual([0, 0.7, 0.95]);
    expect(C.BIBI_RETURN).toEqual([1, 1.04, 1.08]);
    expect([C.BIBI_PATROL, C.BIBI_TIRED, C.BIBI_TIRED_REACTION, C.BIBI_REST, C.BIBI_REST_SPEED]).toEqual([0.35, 6, 0.2, 8, 0.55]);
    expect(C.BIBI_TIRED_PACE).toEqual([0.7, 0.4]);
    const helped = STRENGTHS.map((k) => bibiSpeed(k, true));
    // The spec rounds Steady's 135 × 0.85 = 114.75 u/s to 114.8.
    [64.6, 114.75, 153.0].forEach((v, i) => expect(helped[i]).toBeCloseTo(v, 9));
    // Each delay in seconds: off, with Helper, tired, and tired with Helper.
    const delays = STRENGTHS.map((k) => [false, true].flatMap((tired) => [false, true].map((helper) => reactionTicks(k, helper, tired) * TICK)));
    expect(delays.map((row) => row.map((t) => Number(t.toFixed(3))))).toEqual([
      [0.3, 0.36, 0.5, 0.56],
      [0.22, 0.264, 0.42, 0.464],
      [0.2, 0.24, 0.4, 0.44],
    ]);
    // Her sight zone ends at y = 349, 399 and 439.
    for (const [k, line] of [["gentle", 349], ["steady", 399], ["zippy", 439]] as [Strength, number][]) {
      expect(threatEta({ x: 180, y: line, vx: 0, vy: -300, wait: 0 }, k)).toBeCloseTo((line - 89) / 300, 12);
      expect(threatEta({ x: 180, y: line + 1e-9, vx: 0, vy: -300, wait: 0 }, k)).toBeNull();
    }
  });

  it("holds still for exactly her reaction delay on seeing a ball, then moves at her top speed, for every strength with Helper off and on", () => {
    for (const k of STRENGTHS)
      for (const helper of [false, true]) {
        // The ball is just inside her sight zone, far to her right, and comes slowly.
        const s = single({ x: 300, y: 89 + C.BIBI_SIGHT[STRENGTHS.indexOf(k)] - 1, vx: 0, vy: -210 }, { strength: k, helper }, [180, 80]),
          hold = reactionTicks(k, helper, false),
          { xs, s: after } = trail(s, hold + 3);
        expect(after.bibi.tracked, k).toBe(0);
        expect(xs.slice(0, hold).every((x) => x === 80), `${k} holds ${hold} ticks`).toBe(true);
        const speed = bibiSpeed(k, helper) * TICK;
        expect(xs[hold] - 80, `${k} Helper ${helper}`).toBeCloseTo(speed, 9);
        expect(xs[hold + 2] - xs[hold + 1]).toBeCloseTo(speed, 9);
      }
  });
});

describe("which ball Bibi watches", () => {
  it("drifts back to the middle at 0.35 of her speed until a ball enters her sight zone, then holds still for her delay", () => {
    // Gentle sees to y = 349. The ball starts at y = 360 and comes at 250 u/s, so it is seen on tick 23.
    let s = single({ x: 250, y: 360, vx: 0, vy: -250 }, {}, [180, 100]);
    const patrol = C.BIBI_PATROL * 76 * TICK;
    for (let k = 1; k <= 22; k++) {
      s = tick(s);
      expect(s.bibi.tracked).toBeNull();
      expect(s.bibi.aim).toBe(180);
      expect(s.paddles[1].x).toBeCloseTo(100 + k * patrol, 9);
    }
    const seen = s.paddles[1].x;
    s = tick(s);
    expect(s.bibi.tracked).toBe(0);
    // The delay restarted at 150 ticks, and this tick is its first held tick.
    expect(s.bibi.reaction).toBe(149);
    const { xs, s: after } = trail(s, 150);
    expect(xs.slice(0, 149).every((x) => x === seen)).toBe(true);
    expect(xs[149]).toBeGreaterThan(seen);
    // Gentle has no attack, so she heads straight for the ball's straight crossing.
    expect(after.bibi.aim).toBe(250);
  });

  it("stops drifting back once tired, from her 6th return", () => {
    const five = trail(single({ x: 250, y: 300, vx: 0, vy: 250 }, {}, [250, 100], 5), 50).s,
      six = trail(single({ x: 250, y: 300, vx: 0, vy: 250 }, {}, [250, 100], 6), 50).s;
    expect(five.paddles[1].x).toBeCloseTo(100 + 50 * C.BIBI_PATROL * 76 * TICK, 9);
    expect(six.paddles[1].x).toBe(100);
    expect(six.bibi.aim).toBe(100);
  });

  it("watches the soonest of two balls, breaking a tie within 1e-9 s by the nearer ball and then the lower index", () => {
    // Ball 2 reaches her line in 0.644 s and Ball 1 in 0.803 s.
    expect(tick(pair({ x: 100, y: 330, vx: 0, vy: -300 }, { x: 260, y: 250, vx: 0, vy: -250 })).bibi.tracked).toBe(1);
    const tied = (bibiX: number, lead = 0) => tick(pair({ x: 100, y: 300, vx: 0, vy: -300 }, { x: 260, y: 300 - lead * 300, vx: 0, vy: -300 }, bibiX)).bibi.tracked;
    // An exact tie goes to the ball nearer her paddle, and with both 80 u away to Ball 1.
    expect([tied(170), tied(190), tied(180)]).toEqual([0, 1, 0]);
    // Ball 2 sooner by 5e-10 s is still a tie, so the nearer Ball 1 wins; sooner by 3e-9 s, Ball 2 is the soonest.
    expect(tied(170, 5e-10)).toBe(0);
    expect(tied(170, 3e-9)).toBe(1);
  });

  it("switches only when another ball becomes the soonest, restarting her delay, and keeps her ball on a tie", () => {
    // She watches Ball 1. A slow Ball 2 enters her sight later than Ball 1 will arrive, and changes nothing.
    let s = calm(pair({ x: 100, y: 330, vx: 0, vy: -240 }, { x: 260, y: 360, vx: 0, vy: -240 }));
    expect([s.bibi.tracked, s.bibi.reaction]).toEqual([0, 149]);
    s = calm(s, 100);
    expect(s.balls[1].y).toBeLessThan(349);
    expect([s.bibi.tracked, s.bibi.reaction]).toEqual([0, 49]);
    // A fast Ball 2 enters her sight sooner than Ball 1: she switches on the tick she sees it.
    s = calm(pair({ x: 100, y: 330, vx: 0, vy: -240 }, { x: 260, y: 360, vx: 0, vy: -400 }));
    let switched = -1;
    for (let k = 2; k <= 40 && switched < 0; k++) {
      s = calm(s);
      if (s.bibi.tracked === 1) switched = k;
    }
    // Ball 2 is first seen at a tick's start after 14 ticks, at 360 − 14 × 0.8 = 348.8.
    expect(switched).toBe(15);
    expect(s.bibi.reaction).toBe(149);
    // A tie keeps the ball she already watches, even when the other is nearer.
    const even = [
      { x: 100, y: 300, vx: 0, vy: -300, wait: 0 },
      { x: 175, y: 300, vx: 0, vy: -300, wait: 0 },
    ];
    expect(pickThreat(even, "gentle", 0, 180)).toBe(0);
    expect(pickThreat(even, "gentle", null, 180)).toBe(1);
    // Her ball gone past her line, she takes the other one.
    expect(pickThreat([{ ...even[0], y: 88 }, even[1]], "gentle", 0, 180)).toBe(1);
  });

  it("restarts her delay when her ball bounces off a side wall, and ends the hold once it passes her line", () => {
    // Gentle watches a ball that banks off the right wall at y = 268.
    let s = single({ x: 330, y: 300, vx: 200, vy: -250 }, {}, [180, 180]),
      bounce = -1;
    for (let k = 1; k <= 80 && bounce < 0; k++) {
      const was = s.balls[0].vx;
      s = tick(s);
      if (was > 0 && s.balls[0].vx < 0) bounce = k;
    }
    expect(bounce).toBeGreaterThan(0);
    expect([s.bibi.tracked, s.bibi.reaction]).toEqual([0, 150]);
    // It held 150 ticks from the bounce: then she moves.
    const held = trail(s, 151);
    expect(held.xs.slice(0, 150).every((x) => x === s.paddles[1].x)).toBe(true);
    expect(held.xs[150]).not.toBe(s.paddles[1].x);
  });

  it("restarts her delay on a float-ring bounce and on a side-wall bounce of her ball, and drifts back once it passes her line", () => {
    // The Gentle late ring deflection: the ring sends the ball up and right, and it banks off the right wall at y = 92.5.
    const f = FIXTURES[1],
      run = runFixture(f, TICK).ticks;
    const turned = (k: number) => Math.sign(run[k - 1].balls[0].vx) !== Math.sign(run[k].balls[0].vx);
    const turns = run.map((_, k) => k).filter((k) => k > 0 && run[k].points[0] === 0 && turned(k));
    expect(turns).toHaveLength(2);
    for (const k of turns) expect([run[k].bibi.tracked, run[k].bibi.reaction]).toEqual([0, 150]);
    // The ring bounce was 0.854 s in, about y = 304; the wall bounce came just before her line.
    expect(run[turns[0]].balls[0].y).toBeCloseTo(304.2, 0);
    expect(run[turns[1]].balls[0].y).toBeGreaterThan(89);
    // The tick after the ball's tick-start place passes y < 89 she watches nothing and drifts back.
    const past = run.findIndex((t, k) => k > 0 && run[k - 1].balls[0].y < 89);
    expect(run[past].bibi).toMatchObject({ tracked: null, reaction: 0, aim: 180 });
    expect(run[past].paddles[1].x).toBeLessThan(run[past - 1].paddles[1].x);
    expect(run[past].paddles[1].x).toBeCloseTo(run[past - 1].paddles[1].x - C.BIBI_PATROL * 76 * TICK, 9);
  });

  it("is never disturbed by a bounce of a ball she is not watching", () => {
    // Ball 2 banks off the right wall while she watches Ball 1, first out of her sight and then inside it but later.
    for (const b1 of [
      { x: 330, y: 500, vx: 220, vy: -180 },
      { x: 330, y: 340, vx: 220, vy: -180 },
    ]) {
      let s = calm(pair({ x: 100, y: 330, vx: 0, vy: -240 }, b1)),
        bounced = false;
      for (let k = 2; k <= 60; k++) {
        const was = s.bibi.reaction,
          vx = s.balls[1].vx;
        s = calm(s);
        bounced ||= vx > 0 && s.balls[1].vx < 0;
        expect(s.bibi.tracked).toBe(0);
        expect(s.bibi.reaction).toBe(was - 1);
      }
      expect(bounced).toBe(true);
    }
  });
});

describe("where Bibi moves", () => {
  /** The spec's straight look-ahead and signed open-corner offset, written out here on their own. */
  function expected(s: BeachPlayState, strength: Strength) {
    const i = STRENGTHS.indexOf(strength),
      b = s.balls[s.bibi.tracked!],
      predX = clamp(b.x + (b.vx / Math.abs(b.vy)) * Math.min(Math.max(0, b.y - 89), C.BIBI_LOOK[i]), 14, 346),
      goal = s.paddles[0].x < 180 ? 325 : 35,
      slope = (goal - predX) / 422,
      sinWant = slope / Math.sqrt(1 + slope * slope),
      attackOffset = -clamp(sinWant / 0.72, -1, 1) * 33 * C.BIBI_ATTACK[i];
    return { predX, attackOffset, aim: clamp(predX + attackOffset, 43, 317) };
  }

  it("aims along the ball's straight path, never reflected off a wall, shifted toward the open corner", () => {
    const cases: [Strength, Partial<Ball>, number][] = [
      // The look-ahead cap holds: 211 u to go, Steady looks 140 u ahead.
      ["steady", { x: 100, y: 300, vx: 60, vy: -300 }, 180],
      // With the child left of the middle, she aims at the right corner instead.
      ["steady", { x: 100, y: 300, vx: 60, vy: -300 }, 120],
      // A bank shot: the straight path runs into the left wall, so she is pulled to her rail's end.
      ["zippy", { x: 60, y: 300, vx: -100, vy: -300 }, 180],
      ["zippy", { x: 300, y: 420, vx: 100, vy: -250 }, 100],
      // Closer to her line than Zippy's 220 u look-ahead, she looks the distance left.
      ["zippy", { x: 200, y: 330, vx: -90, vy: -300 }, 180],
      // Gentle has no attack, so she stands on the straight crossing itself.
      ["gentle", { x: 200, y: 340, vx: -90, vy: -300 }, 180],
    ];
    for (const [k, ball, child] of cases) {
      let s = single(ball, { strength: k }, [child, 180]);
      s = tick(s, reactionTicks(k, false, false));
      expect(s.bibi.reaction).toBe(0);
      const want = expected(s, k),
        next = tick(s);
      expect(next.bibi.aim, `${k} ${ball.x}`).toBeCloseTo(want.aim, 9);
      expect(Math.abs(want.attackOffset)).toBeLessThanOrEqual(33 * 0.95 + 1e-12);
      if (k === "gentle") expect(Math.abs(want.attackOffset)).toBe(0);
      if (k === "zippy" && ball.x === 60) expect(next.bibi.aim).toBe(43);
    }
  });

  it("angles a straight shot she reaches toward the open corner, away from the child", () => {
    for (const [child, side] of [
      [100, 1],
      [250, -1],
    ]) {
      let s = single({ x: 150, y: 300, vx: 0, vy: -300 }, { strength: "zippy" }, [child, 180]);
      while (s.hits === 0) s = tick(s);
      expect(Math.sign(s.balls[0].vx), `child at ${child}`).toBe(side);
      expect(s.balls[0].vy).toBeGreaterThan(0);
    }
  });
});

describe("Bibi tiring and resting", () => {
  it("counts her returns across both balls", () => {
    let s = pair({ x: 150, y: 140, vx: 0, vy: -300 }, { x: 210, y: 260, vx: 0, vy: -300 });
    for (let k = 0; k < 400 && s.hits < 2; k++) s = calm(s);
    expect(s.hits).toBe(2);
    expect(s.balls.map((b) => b.rally)).toEqual([1, 1]);
    expect(s.bibi.returns).toBe(2);
  });

  it("starts her count again at once on a point on either ball, and the other ball's rally carries on", () => {
    for (const b0 of [
      { x: 60, y: 600, vx: 0, vy: 300 },
      { x: 60, y: -10, vx: 0, vy: -300 },
    ]) {
      const s = untilPoint(pair(b0, { x: 250, y: 450, vx: 0, vy: 250 }, 300, {}, 5), (t) => calm(t));
      expect(s.bibi.returns).toBe(0);
      expect(s.balls[1].rally).toBe(5);
    }
  });

  it("slows to 0.70 going for return 7 and 0.40 going for return 8, reacting 0.20 s more slowly", () => {
    for (const [returns, pace, hold] of [
      [5, 1, 150],
      [6, 0.7, 250],
      [7, 0.4, 250],
    ]) {
      const { xs } = trail(single({ x: 300, y: 340, vx: 0, vy: -210 }, {}, [180, 80], returns), hold + 2);
      expect(xs.slice(0, hold).every((x) => x === 80), `${returns} returns hold ${hold}`).toBe(true);
      expect(xs[hold] - 80).toBeCloseTo(pace * 76 * TICK, 9);
    }
  });

  it("rests from her 8th return: she lets go of her ball and drifts to the middle at 0.55 of her speed", () => {
    // Her 8th return, on a ball straight at her.
    let s = single({ x: 180, y: 200, vx: 0, vy: -300 }, {}, [180, 180], 7);
    while (s.hits === 7) s = tick(s);
    expect(s.bibi).toMatchObject({ returns: 8, tracked: null, reaction: 0 });
    // Resting, she drifts from x = 100 to the middle and parks there while the ball heads to the child.
    const { xs, s: after } = trail(single({ x: 300, y: 120, vx: 0, vy: 210 }, {}, [180, 100], 8), 1000);
    expect(xs[499]).toBeCloseTo(100 + C.BIBI_REST_SPEED * 76, 9);
    expect(xs[999]).toBe(180);
    expect(after.bibi).toMatchObject({ returns: 8, tracked: null });
  });

  it("lets a wide ball score untouched while she stays parked in the middle, and her rest ends with that point", () => {
    // Aimed to cross y = 65 at x = 300.
    let s = single({ x: 300, y: 500, vx: 0, vy: -300 }, {}, [180, 180], 8);
    for (let k = 0; k < 2000 && s.points[0] === 0; k++) {
      s = tick(s);
      expect(s.paddles[1].x).toBe(180);
      expect(s.hits).toBe(8);
    }
    expect(s.points).toEqual([1, 0]);
    expect(s.bibi.returns).toBe(0);
  });

  it("lets a ball returned straight at her dimmed paddle pass through and score, then defends the next ball", () => {
    // (180, 511) to (180, 89), straight at her paddle's middle.
    let s = single({ x: 180, y: 511, vx: 0, vy: -300 }, {}, [180, 180], 8);
    s = untilPoint(s);
    expect(s.points).toEqual([1, 0]);
    expect(s.hits).toBe(8);
    expect(s.balls[0].x).toBe(180);
    expect(s.bibi.returns).toBe(0);
    // The point's ball is served back toward her, and this time she watches it and returns it.
    while (s.hits === 8 && s.points[1] === 0) s = tick(s);
    expect(s.hits).toBe(9);
    expect(s.bibi.returns).toBe(1);
  });

  it("rests across both balls, and on a two-ball court a point on one ball ends her rest so she defends the other", () => {
    let s = pair({ x: 60, y: 560, vx: 0, vy: 300 }, { x: 250, y: 330, vx: 0, vy: -260 }, 180, {}, 8);
    s = calm(s);
    expect(s.bibi.tracked).toBeNull();
    s = untilPoint(s, (t) => calm(t));
    expect(s.points).toEqual([0, 1]);
    expect(s.bibi.returns).toBe(0);
    s = calm(s);
    expect([s.bibi.tracked, s.bibi.reaction]).toEqual([1, 149]);
  });
});

describe("the ten swept-capsule fixtures", () => {
  it("are the spec's ten starting states", () => {
    expect(FIXTURES).toHaveLength(10);
    expect(FIXTURES.filter((f) => f.save).map((f) => f.name)).toEqual(["Zippy save"]);
    for (const f of FIXTURES) expect(Math.hypot(f.vx, f.vy), f.name).toBeLessThanOrEqual(C.BEACH_CAP);
  });

  for (const f of FIXTURES)
    it(`${f.name}: ${f.save ? "saves" : `crosses y < −14 untouched with at least ${f.clearance} u to spare`} at 60 Hz, 120 Hz and 1/6000 s`, () => {
      for (const frame of RATES) {
        const r = runFixture(f, frame),
          first = r.ticks[0].tick;
        expect(r.refused).toBe(0);
        expect(r.outcome, `${f.name} at ${1 / frame} Hz`).toBe(f.save ? "save" : "miss");
        if (!f.save) expect(r.clearance).toBeGreaterThanOrEqual(f.clearance);
        // The engine plays whole 1/500 s ticks, so every frame at every rate lands exactly on the tick-by-tick run.
        for (const t of r.frames) expect(settled(t)).toEqual(settled(r.ticks[t.tick - first]));
        if (process.env.BIBI_TABLE) console.log(`| ${f.name} | ${Math.round(1 / frame)} Hz | ${r.outcome} | ${f.save ? "touch" : `${r.clearance.toFixed(2)} u (${r.fullClearance.toFixed(2)} u to the whole capsule)`} |`);
      }
    });
});

describe("Bibi's replays and validation", () => {
  it("plays the same two-ball match however time is cut into steps, Helper switched midway", () => {
    const script: [number, Parameters<typeof beachPlayReduce>[1]][] = [[0, { type: "down", id: 1, x: 180, y: 520 }]];
    for (let k = 1; k < 90; k++) script.push([k * 0.13, { type: "move", id: 1, x: 180 + Math.sin(k * 0.7) * 130, y: 520 }]);
    script.push([5.3, { type: "helper", on: true }]);
    const runs = [[TICK], [1 / 60], [1 / 120], [1 / 6000], [0.013, 0.004, 0.021, 0.0005]].map((pattern) =>
      settled(play(createBeachPlay("w3-4", 9, false, "solo", "zippy"), script, 12, pattern))
    );
    for (const r of runs.slice(1)) expect(r).toEqual(runs[0]);
    expect(runs[0].hits).toBeGreaterThan(0);
  });

  it("passes validation in every state a child-like player and Bibi reach, tired, resting, holding and watching", () => {
    const seen = { watching: 0, holding: 0, tired: 0, resting: 0, two: 0 };
    let most = 0;
    for (const [level, strength, helper] of [
      ["w1-1", "gentle", false],
      ["w1-1", "zippy", true],
      ["w3-4", "steady", false],
      ["w6-8", "zippy", false],
      ["endless", "gentle", true],
      ["learn-2", "steady", false],
    ] as [BeachPlayState["level"], Strength, boolean][]) {
      let seed = 3,
        s = createBeachPlay(level, seed, helper, "solo", strength);
      s = send(s, { type: "down", id: 1, x: 180, y: 520 });
      for (let frame = 0; frame < 3600; frame++) {
        if (s.phase !== "play") s = send(createBeachPlay(level, ++seed, helper, "solo", strength), { type: "down", id: 1, x: 180, y: 520 });
        // The child follows the soonest ball coming down, folding its path off the walls, and holds still near contact.
        let best: Ball | null = null;
        for (const b of s.balls) if (b.wait === 0 && b.vy > 0 && b.y <= 511 && (!best || (511 - b.y) / b.vy < (511 - best.y) / best.vy)) best = b;
        if (best && (511 - best.y) / best.vy > 0.1) {
          let x = best.x + (best.vx / best.vy) * (511 - best.y);
          while (x < 14 || x > 346) x = x < 14 ? 28 - x : 692 - x;
          s = send(s, { type: "move", id: 1, x: s.paddles[0].x + clamp(x - s.paddles[0].x, -3.3, 3.3), y: 520 });
        }
        if (frame % 997 === 500) s = send(s, { type: "pause" }, { type: "resume" }, { type: "down", id: 9, x: 10, y: 10 });
        // A pause lets go of the paddle, so the child puts a finger back on it once play runs.
        if (s.hold === "none" && s.paddles[0].finger === null) s = send(s, { type: "down", id: 1, x: s.paddles[0].x, y: 520 });
        s = beachPlayStep(s, { type: "tick" }, 1 / 60);
        expect(validBeachPlay(s), `${level} frame ${frame}`).toBe(true);
        if (s.bibi.tracked !== null) seen.watching++;
        if (s.bibi.reaction > 0) seen.holding++;
        if (s.bibi.returns >= 6) seen.tired++;
        if (s.bibi.returns >= 8) seen.resting++;
        most = Math.max(most, s.bibi.returns);
        if (s.bibi.tracked === 1) seen.two++;
      }
    }
    for (const [k, n] of Object.entries(seen)) expect(n, `${k}, most returns ${most}`).toBeGreaterThan(0);
  });

  /** Steady holding still for a ball she has just seen. */
  const holding = () => tick(single({ x: 200, y: 300, vx: 0, vy: -300 }, { strength: "steady" }, [180, 100]));
  /** Gentle drifting back with no ball to watch, before the opening drop-in ends. */
  const patrolling = () => tick(start(), 5);
  /** Resting after 8 returns, with 9 hits on the ball in play. */
  const resting = () => {
    const s = single({ x: 300, y: 500, vx: 0, vy: 300 }, {}, [180, 180], 8);
    return tick(placedAt(s, { ...s, hits: 9, ballRally: 9, score: 90, event: 9, balls: [{ ...s.balls[0], rally: 9 }] }));
  };
  /** A scripted Bibi with one hit in the rally. */
  const scripted = () => {
    const s = single({ x: 300, y: 500, vx: 0, vy: 300 }, {}, [180, 180], 1);
    return tick(send(placedAt(s, { ...s, bibi: { ...s.bibi, returns: 0 } }), { type: "bibi", x: 100 }));
  };
  const together = () => tick(rally({ x: 180, y: 300, vx: 0, vy: -300, rally: 1 }, { mode: "together" }, { ...returned(1), bibi: idleBibi() }));

  type Break = [string, () => BeachPlayState, (v: Loose) => void];
  const BREAKS: Break[] = [
    ["Bibi's script mark not a boolean", patrolling, (v) => (v.bibi.scripted = 0)],
    ["more than 8 returns between points", resting, (v) => (v.bibi.returns = 9)],
    ["a fractional return count", resting, (v) => (v.bibi.returns = 7.5)],
    ["a hold longer than her longest delay", holding, (v) => (v.bibi.reaction = reactionTicks("steady", false, true) + 1)],
    ["a watched ball that is not there", holding, (v) => (v.bibi.tracked = 1)],
    ["a fractional watched ball", holding, (v) => (v.bibi.tracked = 0.5)],
    ["Bibi watching a ball in a two-player match", together, (v) => (v.bibi.tracked = 0)],
    ["Bibi scripted in a two-player match", together, (v) => (v.bibi.scripted = true)],
    ["Bibi counting returns in a two-player match", together, (v) => (v.bibi.returns = 1)],
    ["Bibi holding still in a two-player match", together, (v) => (v.bibi.reaction = 5)],
    ["a scripted Bibi watching a ball", scripted, (v) => (v.bibi.tracked = 0)],
    ["a scripted Bibi counting returns", scripted, (v) => (v.bibi.returns = 1)],
    ["a scripted Bibi holding still for no ball", scripted, (v) => (v.bibi.reaction = 5)],
    ["Bibi holding still for no ball", patrolling, (v) => (v.bibi.reaction = 5)],
    ["a resting Bibi watching a ball", resting, (v) => (v.bibi.tracked = 0)],
    ["more returns than hits still in play", patrolling, (v) => (v.bibi.returns = 1)],
  ];

  it("starts every damaged state from a valid one", () => {
    for (const make of [holding, patrolling, resting, scripted, together]) expect(validBeachPlay(make()), make.name).toBe(true);
    expect(holding().bibi).toMatchObject({ tracked: 0, reaction: 109 });
    expect(resting().bibi).toMatchObject({ returns: 8, tracked: null });
    expect(scripted().bibi).toMatchObject({ scripted: true, aim: 100 });
  });

  for (const [name, make, damage] of BREAKS)
    it(`refuses ${name}`, () => {
      const v = clone(make());
      damage(v);
      expect(validBeachPlay(v)).toBe(false);
    });
});
