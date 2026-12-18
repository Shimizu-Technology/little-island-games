/**
 * BB1.01 (issue #269): the new Beach Ball's logical court is exact (spec-beach-ball: "One set of
 * measurements"), and every timer the spec names is a whole number of ticks.
 */
import { describe, expect, it } from "vitest";
import * as C from "../src/arcade/games/beach-ball/play/constants";
import { clampRail } from "../src/arcade/games/beach-ball/play/controls";
import { courtFor } from "../src/arcade/games/beach-ball/play/court";
import { paddleWidth } from "../src/arcade/games/beach-ball/play/state";

describe("the court", () => {
  it("is 360 × 600 u with a 14 u ball", () => {
    expect([C.W, C.H, C.R, 2 * C.R]).toEqual([360, 600, 14, 28]);
    expect(C.MID_Y).toBe(300);
    expect(C.SEAT_LINE).toBe(300);
  });

  it("has 86 u paddles, 116 u with Helper, as 20 u capsules with 10 u caps", () => {
    expect([C.PADDLE_W, C.HELPER_PADDLE_W, C.PADDLE_T, C.CAP_R]).toEqual([86, 116, 20, 10]);
    expect(C.CAP_REACH).toBe(24);
  });

  it("sets the paddles, faces and contact planes exactly, 422 u apart", () => {
    expect(C.PADDLE_Y).toEqual([535, 65]);
    expect(C.FACE_Y).toEqual([525, 75]);
    expect(C.CONTACT_Y).toEqual([511, 89]);
    expect(C.SPAN).toBe(422);
  });

  it("clamps each rail to [width / 2, 360 − width / 2]", () => {
    expect([C.railMin(86), C.railMax(86)]).toEqual([43, 317]);
    expect([C.railMin(116), C.railMax(116)]).toEqual([58, 302]);
    expect([clampRail(-50, 86), clampRail(999, 86), clampRail(200, 86)]).toEqual([43, 317, 200]);
    expect([clampRail(-50, 116), clampRail(999, 116)]).toEqual([58, 302]);
  });

  it("gives Helper's wide paddle to the human seats only; Bibi stays 86 u", () => {
    expect([paddleWidth({ mode: "solo", helper: false }, 0), paddleWidth({ mode: "solo", helper: false }, 1)]).toEqual([86, 86]);
    expect([paddleWidth({ mode: "solo", helper: true }, 0), paddleWidth({ mode: "solo", helper: true }, 1)]).toEqual([116, 86]);
    expect([paddleWidth({ mode: "together", helper: true }, 0), paddleWidth({ mode: "together", helper: true }, 1)]).toEqual([116, 116]);
  });

  it("scores past y = −14 for Seat 0 and past y = 614 for Seat 1, with walls at x = 14 and 346", () => {
    expect([C.GOAL_TOP, C.GOAL_BOTTOM]).toEqual([-14, 614]);
    expect([C.WALL_LO, C.WALL_HI, C.WALL_INSET]).toEqual([14, 346, 0.5]);
    expect([C.MIN_WALL_VX, C.MIN_VY, C.HELPER_MIN_VY, C.WALL_SPEED_FLOOR]).toEqual([24, 110, 92, 0.85]);
  });

  it("keeps the control and return numbers", () => {
    expect([C.NEAR_TOUCH, C.GLIDE_SPEED, C.LOCK, C.PVX_MAX, C.PVX_DECAY]).toEqual([48, 1080, 18, 600, 20]);
    expect([C.FLICK_DEADZONE, C.FLICK_RANGE, C.OFFSET_BEND, C.FLICK_BEND, C.MAX_SIN]).toEqual([40, 560, 0.72, 0.3, 0.82]);
    expect([C.BLOCK_RETURN, C.FLICK_RETURN, C.FLICK_BOOST]).toEqual([1, 1.04, 0.18]);
    expect([C.BEACH_CAP, C.HELPER_CAP]).toEqual([450, 378]);
    expect(C.BIBI_RETURN).toEqual([1, 1.04, 1.08]);
    // The widest return is 55.1° from straight, which keeps |vy| ≥ 0.572 × speed.
    expect((Math.asin(C.MAX_SIN) * 180) / Math.PI).toBeCloseTo(55.1, 1);
    expect(Math.sqrt(1 - C.MAX_SIN * C.MAX_SIN)).toBeGreaterThanOrEqual(0.572);
  });

  it("runs on a fixed tick that every named timer fits in whole", () => {
    expect(C.TICKS_PER_SECOND).toBe(500);
    // Drop-in, breath, Ball 2's stagger, celebration, Bibi's reaction delays with and without Helper and when tired, the bot's hold and re-aim.
    for (const t of [0.8, 1.8, 0.6, 1.6, 0.3, 0.22, 0.2, 0.36, 0.264, 0.24, 0.56, 0.464, 0.44, 0.1, 0.35, 0.9, 1.0]) {
      expect(Number.isInteger(Math.round(t * C.TICKS_PER_SECOND * 1e6) / 1e6), `${t} s`).toBe(true);
    }
  });
});

describe("the stand-in courts", () => {
  it("serves at the spec's level speeds and keeps today's point targets", () => {
    expect(courtFor("w1-1", "solo")).toEqual({ target: 5, serve: 240, countBy: 1, balls: 1, pool: false });
    expect(courtFor("w1-8", "solo").serve).toBe(254);
    expect(courtFor("w2-1", "solo").serve).toBe(256);
    expect(courtFor("w4-1", "solo")).toEqual({ target: 7, serve: 288, countBy: 1, balls: 2, pool: true });
    expect(courtFor("w6-8", "solo").serve).toBe(334);
    expect(courtFor("learn-1", "solo")).toEqual({ target: 5, serve: 210, countBy: 2, balls: 1, pool: false });
    expect(courtFor("learn-8", "solo")).toEqual({ target: 5, serve: 231, countBy: 5, balls: 1, pool: false });
    expect(courtFor("endless", "solo").target).toBeNull();
    expect(courtFor("endless", "together").target).toBe(7);
  });
});
