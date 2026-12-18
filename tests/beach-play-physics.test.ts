/**
 * BB1.01 (issue #269): paddle returns, swept capsule contact before goals, and the anti-wall-slide
 * rule (spec-beach-ball: "Controls, touch ownership, and return physics", "Goal boundaries",
 * "Anti-wall-slide guarantee"; Testing Decisions items 1, 5 and 6).
 */
import { describe, expect, it } from "vitest";
import { BREATH_TICKS, HELPER_CAP, TICK, WALL_HI, WALL_LO } from "../src/arcade/games/beach-ball/play/constants";
import { stepPaddle } from "../src/arcade/games/beach-ball/play/controls";
import { beachPlayStep, validBeachPlay, type BeachPlayState } from "../src/arcade/games/beach-ball/play/engine";
import { contactOffset, flickOf, humanReturn, returned, returnSine, sweptCapsule, wallBounce, wallTime } from "../src/arcade/games/beach-ball/play/physics";
import { rally, send, start, tick } from "./helpers/beach-play";

const idle = { x: 180, pvx: 0, finger: null, glide: false };
const held = (x: number) => ({ x, pvx: 0, finger: { id: 1, x }, glide: false });
const speed = (b: { vx: number; vy: number }) => Math.hypot(b.vx, b.vy);
/** Ticks until the ball's sideways or along-court direction flips, returning the state just before and just after. */
function untilHit(s: BeachPlayState, each: (s: BeachPlayState) => BeachPlayState = (x) => x) {
  for (let i = 0; i < 5000; i++) {
    const before = each(s),
      after = tick(before);
    if (Math.sign(after.balls[0].vy) !== Math.sign(before.balls[0].vy)) return { before, after };
    s = after;
  }
  throw new Error("no hit");
}

describe("the return formulas", () => {
  it("bends by the contact offset and the flick, never past 55.1°", () => {
    expect(contactOffset(180 + 43, 180, 86)).toBe(1);
    expect(contactOffset(100, 180, 86)).toBe(-1);
    expect(contactOffset(180 + 21.5, 180, 86)).toBe(0.5);
    expect(returnSine(1, 0)).toBeCloseTo(0.72, 12);
    expect(returnSine(1, 1)).toBe(0.82);
    expect(returnSine(-1, -1)).toBe(-0.82);
    expect(returnSine(0, 1)).toBeCloseTo(0.3, 12);
    for (let o = -1; o <= 1; o += 0.25)
      for (let f = -1; f <= 1; f += 0.25) {
        const v = returned(0, 300, returnSine(o, f), 1, 450);
        expect(Math.abs(v.vy)).toBeGreaterThanOrEqual(0.572 * speed(v));
        expect(v.vy).toBeLessThan(0);
      }
  });

  it("reads a still block below 40 u/s and a flick from 40 u/s up", () => {
    expect([flickOf(0), flickOf(39.99), flickOf(-39.99)]).toEqual([0, 0, 0]);
    expect(flickOf(40)).toBe(0);
    expect(flickOf(320)).toBeCloseTo(0.5, 12);
    expect([flickOf(600), flickOf(-600)]).toEqual([1, -1]);
    expect([humanReturn(0), humanReturn(39.99)]).toEqual([1, 1]);
    expect(humanReturn(40)).toBeCloseTo(1.04, 12);
    expect(humanReturn(-320)).toBeCloseTo(1.13, 12);
    expect(humanReturn(600)).toBeCloseTo(1.22, 12);
  });

  it("caps the return at 450 u/s, or 378 u/s with Helper on", () => {
    expect(speed(returned(0, 440, 0.5, 1.22, 450))).toBeCloseTo(450, 9);
    expect(speed(returned(1, 370, 0.5, 1.22, HELPER_CAP))).toBeCloseTo(378, 9);
    expect(speed(returned(1, 300, 0, 1.04, 450))).toBeCloseTo(312, 9);
  });
});

describe("a human paddle's return", () => {
  it("sends a still block back at 1.00× with no flick", () => {
    const s = rally({ x: 180 + 21.5, y: 480, vx: 0, vy: 300 });
    const { after } = untilHit(s);
    expect(speed(after.balls[0])).toBeCloseTo(300, 9);
    expect(after.balls[0].vx / speed(after.balls[0])).toBeCloseTo(0.36, 9);
    expect(after.hits).toBe(1);
    expect(after.balls[0].rally).toBe(1);
  });

  it("blocks at 1.00× once a drag has stopped well over 0.10 s before the touch", () => {
    let s = send(rally({ x: 200, y: 100, vx: 0, vy: 300 }), { type: "down", id: 1, x: 60, y: 520 });
    s = tick(s, 70);
    // Drag at 200 u/s for 0.6 s, then hold still: the ball arrives later than 0.10 s after the stop.
    for (let i = 1; i <= 300; i++) s = tick(send(s, { type: "move", id: 1, x: 60 + (200 * i) / 500, y: 520 }));
    const { before, after } = untilHit(s);
    expect(Math.abs(stepPaddle(before.paddles[0]).pvx)).toBeLessThan(40);
    expect(speed(after.balls[0])).toBeCloseTo(300, 9);
  });

  it("speeds a flick up by 1.04× to 1.22× and bends it toward the swipe", () => {
    let s = rally({ x: 180, y: 380, vx: 0, vy: 300 }, {}, { paddles: [held(50), idle] });
    let x = 50;
    // Swipe right at 300 u/s through the contact.
    const swipe = (t: BeachPlayState) => send(t, { type: "move", id: 1, x: (x += 300 * TICK), y: 520 });
    const { before, after } = untilHit(s, swipe);
    const paddle = stepPaddle(before.paddles[0]);
    expect(paddle.pvx).toBeGreaterThan(250);
    const b = after.balls[0];
    expect(speed(b) / 300).toBeCloseTo(1.04 + 0.18 * ((paddle.pvx - 40) / 560), 9);
    expect(speed(b) / 300).toBeGreaterThan(1.04);
    // The swipe adds its bend on top of the contact offset.
    const contactX = before.balls[0].x + before.balls[0].vx * TICK;
    expect(b.vx / speed(b)).toBeGreaterThan(returnSine(contactOffset(contactX, paddle.x, 86), 0));
    expect(b.vx).toBeGreaterThan(0);
  });

  it("reaches 1.22× at a full 600 u/s swipe, capped at 450 u/s", () => {
    let s = send(rally({ x: 150, y: 330, vx: 0, vy: 400 }), { type: "down", id: 1, x: 60, y: 520 });
    let x = 60;
    const swipe = (t: BeachPlayState) => send(t, { type: "move", id: 1, x: (x = Math.min(317, x + 700 * TICK)), y: 520 });
    // Start the swipe so the paddle meets the ball mid-swipe at full speed.
    for (let i = 0; i < 150; i++) s = tick(s);
    const { before, after } = untilHit(s, swipe);
    expect(stepPaddle(before.paddles[0]).pvx).toBe(600);
    expect(speed(after.balls[0])).toBeCloseTo(450, 9);
    expect(Math.abs(after.balls[0].vy)).toBeGreaterThanOrEqual(0.572 * 450);
  });

  it("returns a two-player Seat 1 still block at 1.00× downward", () => {
    const s = rally({ x: 180, y: 120, vx: 0, vy: -280 }, { mode: "together" });
    const { after } = untilHit(s);
    expect(after.balls[0].vy).toBeCloseTo(280, 9);
  });
});

describe("Bibi's return", () => {
  for (const [strength, k] of [["gentle", 1], ["steady", 1.04], ["zippy", 1.08]] as const)
    it(`is ${k.toFixed(2)}× on ${strength} and never a flick, even while she moves`, () => {
      let s = rally({ x: 190, y: 150, vx: 0, vy: -300 }, { strength });
      let aim = 150;
      // Bibi slides right fast through the contact; her paddle never counts as a flick.
      const slide = (t: BeachPlayState) => send(t, { type: "bibi", x: (aim += 0.5) });
      const { before, after } = untilHit(s, slide);
      const b = after.balls[0],
        bx = before.paddles[1].x + 0;
      expect(speed(b) / 300).toBeCloseTo(k, 9);
      expect(after.paddles[1].pvx).toBe(0);
      const contactX = before.balls[0].x;
      expect(b.vx / speed(b)).toBeCloseTo(returnSine(contactOffset(contactX, aim, 86), 0), 9);
      expect(bx).toBeLessThan(aim);
      expect(b.vy).toBeGreaterThan(0);
    });

  it("keeps a Gentle rally of still blocks at the exact serve speed", () => {
    let s = send(rally({ x: 180, y: 300, vx: 0, vy: 240 }), { type: "down", id: 1, x: 180, y: 520 });
    let hits = 0;
    for (let i = 0; i < 30 * 500 && hits < 12; i++) {
      const before = s.hits;
      s = tick(s);
      if (s.hits > before) {
        hits++;
        expect(speed(s.balls[0])).toBeCloseTo(240, 9);
      }
    }
    expect(hits).toBe(12);
    expect(s.points).toEqual([0, 0]);
  });
});

describe("swept capsule contact", () => {
  it("touches the flat face on the 511 / 89 planes and the round caps at 24 u", () => {
    expect(sweptCapsule(180, 500, 180, 520, 180, 0, 86)).toBeCloseTo(11 / 20, 12);
    expect(sweptCapsule(180, 100, 180, 80, 180, 1, 86)).toBeCloseTo(11 / 20, 12);
    // Just past the cap centre at x = 213, a ball touches 24 u from it.
    const t = sweptCapsule(230, 500, 230, 540, 180, 0, 86)!;
    expect(Math.hypot(230 - 213, 500 + 40 * t - 535)).toBeCloseTo(24, 9);
    // Beyond 24 u from the cap there is no touch.
    expect(sweptCapsule(238, 500, 238, 600, 180, 0, 86)).toBeNull();
  });

  it("only counts the front half", () => {
    // A ball already behind the paddle's centre line passes untouched.
    expect(sweptCapsule(215, 536, 215, 560, 180, 0, 86)).toBeNull();
    expect(sweptCapsule(215, 64, 215, 40, 180, 1, 86)).toBeNull();
  });

  it("catches a paddle stepping onto the ball: an overlap at the start touches at once", () => {
    expect(sweptCapsule(250, 520, 250, 521, 240, 0, 86)).toBe(0);
    // Through the engine: the ball is beside the paddle, and a drag puts the paddle on it.
    let s = send(rally({ x: 250, y: 519, vx: 0, vy: 210 }), { type: "down", id: 1, x: 180, y: 520 });
    expect(sweptCapsule(250, 519, 250, 519 + 210 * TICK, 180, 0, 86)).toBeNull();
    s = tick(send(s, { type: "move", id: 1, x: 225, y: 520 }));
    expect(s.balls[0].vy).toBeLessThan(0);
    expect(s.hits).toBe(1);
  });

  it("checks contact against where the paddles end the tick", () => {
    // The paddle moves under the ball on the very tick the ball crosses the plane.
    let s = rally({ x: 300, y: 510.5, vx: 0, vy: 450 }, {}, { paddles: [held(260), idle] });
    expect(sweptCapsule(300, 510.5, 300, 510.5 + 450 * TICK, 260, 0, 86)).toBeNull();
    s = tick(send(s, { type: "move", id: 1, x: 300, y: 520 }));
    expect(s.balls[0].vy).toBeLessThan(0);
  });

  it("saves a ball that touches a paddle and would cross the goal line in the same frame", () => {
    const fixture = (x: number) => rally({ x, y: 505, vx: 0, vy: 450 });
    // In one long 0.25 s frame the ball travels 112.5 u, past y = 614, unless the paddle saves it.
    const missed = beachPlayStep(fixture(60), { type: "tick" }, 0.25);
    expect(missed.points).toEqual([0, 1]);
    const saved = beachPlayStep(fixture(180), { type: "tick" }, 0.25);
    expect(saved.points).toEqual([0, 0]);
    expect(saved.hits).toBe(1);
    expect(saved.balls[0].vy).toBeCloseTo(-450, 9);
    expect(saved.balls[0].y).toBeLessThan(511);
    expect(validBeachPlay(saved)).toBe(true);
  });
});

describe("goals", () => {
  it("scores past y = −14 for Seat 0 and past y = 614 for Seat 1, serving toward the side that conceded", () => {
    let s = rally({ x: 60, y: 300, vx: 0, vy: -300 });
    // Bibi stands away from the ball.
    s = send(s, { type: "bibi", x: 300 });
    let last = s;
    while (s.points[0] === 0) {
      last = s;
      s = tick(s);
    }
    expect(last.balls[0].y).toBeGreaterThanOrEqual(-14);
    expect(last.balls[0].y + last.balls[0].vy * TICK).toBeLessThan(-14);
    expect(s.balls[0]).toMatchObject({ x: 180, y: 300, wait: BREATH_TICKS, rally: 0, goals: 1, point: { seat: 0, x: 60 } });
    expect(s.balls[0].vy).toBeLessThan(0);
    expect(s.cue).toBe("point");
    s = rally({ x: 60, y: 560, vx: 0, vy: 300 });
    while (s.points[1] === 0) s = tick(s);
    expect(s.balls[0].vy).toBeGreaterThan(0);
  });
});

describe("side walls", () => {
  it("step the ball 0.5 u inside and send it back inward", () => {
    let s = rally({ x: 14.3, y: 300, vx: -300, vy: 250 });
    s = tick(s);
    // 0.3 u to the wall at 300 u/s leaves half the tick's travel after the bounce.
    expect(s.balls[0].x).toBeCloseTo(WALL_LO + 0.5 + 300 * (TICK - 0.3 / 300), 9);
    expect(s.balls[0].vx).toBe(300);
    expect(s.cue).toBe("wall");
    s = tick(rally({ x: 345.7, y: 300, vx: 300, vy: -250 }));
    expect(s.balls[0].x).toBeCloseTo(WALL_HI - 0.5 - 300 * (TICK - 0.3 / 300), 9);
    expect(s.balls[0].vx).toBe(-300);
  });

  it("count a ball that ends a tick exactly on a wall as a hit on that tick", () => {
    // 0.5 u to the wall at 250 u/s is exactly one 1/500 s tick, so the ball ends the tick touching it.
    const was = rally({ x: 14.5, y: 300, vx: -250, vy: 250 });
    const s = tick(was);
    expect(s.balls[0].x).toBe(WALL_LO + 0.5);
    expect(s.balls[0].vx).toBe(250);
    expect(s.cue).toBe("wall");
    expect(s.event).toBe(was.event + 1);
    const right = tick(rally({ x: 345.5, y: 300, vx: 250, vy: -250 }));
    expect(right.balls[0].x).toBe(WALL_HI - 0.5);
    expect(right.balls[0].vx).toBe(-250);
    expect(right.cue).toBe("wall");
  });

  it("never time a wall hit before the move starts or after it ends", () => {
    expect(wallTime(14.5, 14)).toBe(1);
    expect(wallTime(346 - 0.5, 346)).toBe(1);
    // A start within float error outside the wall hits at once, not at a negative time.
    expect(wallTime(WALL_LO - 1e-12, WALL_LO - 1)).toBe(0);
    expect(wallTime(WALL_HI + 1e-12, WALL_HI + 1)).toBe(0);
    // Moving away from a wall, or sitting on it, is no hit.
    expect(wallTime(WALL_LO, WALL_LO + 1)).toBeNull();
    expect(wallTime(WALL_LO, WALL_LO)).toBeNull();
    expect(wallTime(WALL_HI, WALL_HI - 1)).toBeNull();
    // A ball sitting on a wall and heading into it bounces at once and moves inward for the whole tick.
    const s = tick(rally({ x: WALL_LO, y: 300, vx: -250, vy: 250 }));
    expect(s.balls[0].x).toBeCloseTo(WALL_LO + 0.5 + 250 * TICK, 9);
    expect(s.cue).toBe("wall");
  });

  it("enforce an inward 24 u/s, 110 u/s along the court (92 with Helper), and 0.85 of the serve speed", () => {
    expect(wallBounce(-1, -5, 300, 240, false)).toEqual({ x: 14.5, vx: 24, vy: 300 });
    expect(wallBounce(1, 5, -300, 240, false)).toEqual({ x: 345.5, vx: -24, vy: -300 });
    expect(wallBounce(-1, -300, 10, 240, false).vy).toBe(110);
    expect(wallBounce(-1, -300, -10, 240, true).vy).toBe(-92);
    const slow = wallBounce(1, 30, 110, 300, false);
    expect(Math.hypot(slow.vx, slow.vy)).toBeCloseTo(0.85 * 300, 9);
    expect(slow.vx).toBeLessThan(-24);
    // Never above the cap.
    const fast = wallBounce(1, 449, 20, 300, true);
    expect(Math.hypot(fast.vx, fast.vy)).toBeLessThanOrEqual(378 + 1e-9);
    expect(Math.abs(fast.vy)).toBeGreaterThanOrEqual(92);
  });

  it("never let a ball pin along a wall or stall sideways, over 10,000-tick rallies", () => {
    let r = 20261218;
    const rnd = () => (r = (r * 48271) % 2147483647) / 2147483647;
    let walls = 0;
    for (const helper of [false, true])
      for (const seed of [3, 11, 29]) {
        // Shots off the paddle ends, so the ball meets the walls often. World 2's last level is the
        // fastest one-ball court in this slice, so every wall cue belongs to the ball being checked.
        let s = send(start({ level: "w2-8", helper, seed }), { type: "down", id: 1, x: 180, y: 520 });
        for (let i = 0; i < 10000; i++) {
          const b = s.balls[0];
          if (b.wait === 0 && b.vy > 0) s = send(s, { type: "move", id: 1, x: b.x + (rnd() < 0.5 ? -42 : 42), y: 520 });
          if (b.wait === 0 && b.vy < 0) s = send(s, { type: "bibi", x: b.x + (rnd() < 0.5 ? -42 : 42) });
          const was = s.event;
          s = tick(s);
          const n = s.balls[0];
          if (s.cue === "wall" && s.event > was) {
            walls++;
            expect(n.x > 14 && n.x < 346).toBe(true);
            expect(Math.abs(n.vx)).toBeGreaterThanOrEqual(24);
            expect(Math.sign(n.vx)).toBe(n.x < 180 ? 1 : -1);
            expect(Math.abs(n.vy)).toBeGreaterThanOrEqual(helper ? 92 : 110);
          }
          expect(validBeachPlay(s)).toBe(true);
        }
        expect(s.hits).toBeGreaterThan(10);
      }
    expect(walls).toBeGreaterThan(30);
  });

  it("hold the wall guarantees for any incoming velocity", () => {
    let r = 7;
    const rnd = () => (r = (r * 48271) % 2147483647) / 2147483647;
    for (let i = 0; i < 10000; i++) {
      const wall = rnd() < 0.5 ? -1 : 1,
        helper = rnd() < 0.5,
        serve = 176 + rnd() * 160,
        out = wallBounce(wall, (rnd() - 0.5) * 900, (rnd() - 0.5) * 900, serve, helper),
        v = Math.hypot(out.vx, out.vy);
      expect(out.x).toBe(wall < 0 ? 14.5 : 345.5);
      expect(-wall * out.vx).toBeGreaterThanOrEqual(24);
      expect(Math.abs(out.vy)).toBeGreaterThanOrEqual(helper ? 92 : 110);
      expect(v).toBeGreaterThanOrEqual(0.85 * serve - 1e-9);
      expect(v).toBeLessThanOrEqual((helper ? 378 : 450) + 1e-9);
    }
  });
});
