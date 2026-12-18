/**
 * BB1.01 (issue #269): seat ownership and paddle movement (spec-beach-ball: "Controls, touch
 * ownership, and return physics"; Testing Decisions items 2 and 4). Touches go in as a player's
 * fingers would; paddles come out.
 */
import { describe, expect, it } from "vitest";
import { GLIDE_SPEED, TICK } from "../src/arcade/games/beach-ball/play/constants";
import { claimSeat, liftPaddle, pressPaddle, PVX_KEEP, seatAt, stepPaddle, type Paddle } from "../src/arcade/games/beach-ball/play/controls";
import { beachPlayStep, validBeachPlay, type BeachPlayState } from "../src/arcade/games/beach-ball/play/engine";
import { send, start, tick } from "./helpers/beach-play";

const two = () => start({ mode: "together" });
const xs = (s: BeachPlayState) => [s.paddles[0].x, s.paddles[1].x];
const owners = (s: BeachPlayState) => [s.paddles[0].finger?.id ?? null, s.paddles[1].finger?.id ?? null];

describe("two fingers, two seats", () => {
  it("binds each seat on touch-down by court half", () => {
    const s = send(two(), { type: "down", id: 1, x: 200, y: 300 }, { type: "down", id: 2, x: 160, y: 299.9 });
    expect(owners(s)).toEqual([1, 2]);
    expect(xs(s)).toEqual([200, 160]);
  });

  it("ignores a second finger in an owned half without stealing or jittering the paddle", () => {
    let s = send(two(), { type: "down", id: 1, x: 190, y: 500 });
    s = tick(s, 5);
    const before = s.paddles[0];
    s = send(s, { type: "down", id: 9, x: 60, y: 520 }, { type: "move", id: 9, x: 300, y: 520 });
    expect(s.paddles[0]).toEqual(before);
    s = tick(s, 20);
    expect(s.paddles[0].x).toBe(190);
    expect(owners(s)).toEqual([1, null]);
    // The ignored finger still owns nothing after the owner lifts, and its lift changes nothing.
    s = send(s, { type: "up", id: 1 }, { type: "move", id: 9, x: 100, y: 520 }, { type: "up", id: 9 });
    expect(owners(s)).toEqual([null, null]);
    expect(s.paddles[0].x).toBe(190);
  });

  it("keeps a finger's seat when it is dragged across the middle line", () => {
    let s = send(two(), { type: "down", id: 1, x: 180, y: 400 }, { type: "move", id: 1, x: 200, y: 120 });
    s = tick(s);
    expect(owners(s)).toEqual([1, null]);
    expect(xs(s)).toEqual([200, 180]);
    // A new finger in the top half still claims Seat 1.
    s = send(s, { type: "down", id: 2, x: 150, y: 100 });
    expect(owners(s)).toEqual([1, 2]);
  });

  it("releases each seat on its own lift, zeroing its speed", () => {
    let s = send(two(), { type: "down", id: 1, x: 180, y: 500 }, { type: "down", id: 2, x: 180, y: 100 });
    for (let i = 1; i <= 30; i++) s = tick(send(s, { type: "move", id: 1, x: 180 + i, y: 500 }, { type: "move", id: 2, x: 180 - i, y: 100 }));
    expect(s.paddles[0].pvx).toBeGreaterThan(300);
    expect(s.paddles[1].pvx).toBeLessThan(-300);
    s = send(s, { type: "up", id: 1 });
    expect(s.paddles[0]).toEqual({ x: 210, pvx: 0, finger: null, glide: false });
    expect(s.paddles[1].finger?.id).toBe(2);
    expect(s.paddles[1].pvx).toBeLessThan(-300);
    s = send(s, { type: "up", id: 2 });
    expect(s.paddles[1]).toEqual({ x: 150, pvx: 0, finger: null, glide: false });
  });

  it("gives every touch to Seat 0 in a solo match", () => {
    expect(seatAt(10, "solo")).toBe(0);
    let s = send(start(), { type: "down", id: 4, x: 100, y: 20 });
    expect(owners(s)).toEqual([4, null]);
    s = send(s, { type: "down", id: 5, x: 300, y: 550 });
    expect(owners(s)).toEqual([4, null]);
    const p: Paddle = { x: 180, pvx: 0, finger: null, glide: false };
    expect(claimSeat([p, p], 1, 10, "solo")).toBe(0);
    expect(claimSeat([pressPaddle(p, 1, 180, 86), p], 2, 10, "solo")).toBeNull();
    expect(claimSeat([pressPaddle(p, 1, 180, 86), p], 1, 10, "together")).toBeNull();
  });
});

describe("following a finger", () => {
  it("jumps to a touch within 48 u and then tracks drags 1:1 by the next tick", () => {
    let s = send(start(), { type: "down", id: 1, x: 228, y: 500 });
    expect(s.paddles[0]).toEqual({ x: 228, pvx: 0, finger: { id: 1, x: 228 }, glide: false });
    s = send(s, { type: "move", id: 1, x: 250, y: 500 });
    // At most one frame late: 1/500 s here, well inside 0–17 ms.
    s = tick(s);
    expect(s.paddles[0].x).toBe(250);
    expect(s.paddles[0].pvx).toBeGreaterThan(0);
    expect(validBeachPlay(s)).toBe(true);
  });

  it("clamps the finger to the rail", () => {
    let s = send(start(), { type: "down", id: 1, x: 200, y: 500 }, { type: "move", id: 1, x: 5, y: 500 });
    s = tick(s, 2);
    expect(s.paddles[0].x).toBe(43);
    s = send(start({ helper: true }), { type: "down", id: 1, x: 200, y: 500 }, { type: "move", id: 1, x: 400, y: 500 });
    expect(tick(s, 2).paddles[0].x).toBe(302);
  });

  it("smooths the drag speed to the finger's speed and caps it at ±600 u/s", () => {
    let s = send(start(), { type: "down", id: 1, x: 60, y: 500 });
    // 200 u/s for 1 s, one move per tick.
    for (let i = 1; i <= 500; i++) s = tick(send(s, { type: "move", id: 1, x: 60 + (200 * i) / 500, y: 500 }));
    expect(s.paddles[0].pvx).toBeCloseTo(200, 4);
    let fast = send(start(), { type: "down", id: 1, x: 60, y: 500 });
    for (let i = 1; i <= 100; i++) fast = tick(send(fast, { type: "move", id: 1, x: 60 + 2 * i, y: 500 }));
    expect(fast.paddles[0].pvx).toBe(600);
    // Finger moves at 60 Hz still read as the finger's speed, give or take the frame's step.
    let frames = send(start(), { type: "down", id: 1, x: 60, y: 500 });
    for (let f = 1; f <= 30; f++) frames = beachPlayStep(send(frames, { type: "move", id: 1, x: 60 + (200 * f) / 60, y: 500 }), { type: "tick" }, 1 / 60);
    expect(Math.abs(frames.paddles[0].pvx - 200)).toBeLessThan(60);
  });

  it("decays by exp(−20 · dt) when still: stopping from 200 u/s for 0.10 s leaves 27.1 u/s, a still block", () => {
    let s = send(start(), { type: "down", id: 1, x: 60, y: 500 });
    for (let i = 1; i <= 500; i++) s = tick(send(s, { type: "move", id: 1, x: 60 + (200 * i) / 500, y: 500 }));
    const moving = s.paddles[0].pvx;
    s = tick(s, 50);
    expect(s.paddles[0].pvx).toBeCloseTo(moving * Math.exp(-2), 9);
    expect(s.paddles[0].pvx).toBeCloseTo(27.07, 2);
    expect(s.paddles[0].pvx).toBeLessThan(40);
    expect(PVX_KEEP).toBeCloseTo(Math.exp(-20 * TICK), 15);
  });

  it("zeroes the speed when the finger lifts", () => {
    let s = send(start(), { type: "down", id: 1, x: 180, y: 500 });
    for (let i = 1; i <= 20; i++) s = tick(send(s, { type: "move", id: 1, x: 180 + 3 * i, y: 500 }));
    expect(s.paddles[0].pvx).toBeGreaterThan(100);
    s = send(s, { type: "up", id: 1 });
    expect(s.paddles[0].pvx).toBe(0);
    s = tick(s, 10);
    expect(s.paddles[0]).toEqual({ x: 240, pvx: 0, finger: null, glide: false });
  });
});

describe("a finger put down far away", () => {
  it("glides at 1,080 u/s with no flick speed and locks 1:1 within 18 u", () => {
    let s = send(start(), { type: "down", id: 1, x: 317, y: 560 });
    expect(s.paddles[0]).toEqual({ x: 180, pvx: 0, finger: { id: 1, x: 317 }, glide: true });
    const trail: number[] = [];
    while (s.paddles[0].glide) {
      s = tick(s);
      trail.push(s.paddles[0].x);
      expect(s.paddles[0].pvx).toBe(0);
    }
    // Each gliding tick moves 1,080 / 500 = 2.16 u, and the lock lands exactly on the finger.
    for (let i = 1; i < trail.length - 1; i++) expect(trail[i] - trail[i - 1]).toBeCloseTo(GLIDE_SPEED * TICK, 9);
    expect(trail[trail.length - 1]).toBe(317);
    expect(trail[trail.length - 2]).toBeGreaterThanOrEqual(317 - 18 - 2.16);
    expect(trail.length).toBe(Math.ceil((137 - 18) / (GLIDE_SPEED * TICK)));
    // Once locked, the same finger's drags track 1:1 and feed real speed.
    s = tick(send(s, { type: "move", id: 1, x: 300, y: 560 }));
    expect(s.paddles[0].x).toBe(300);
    expect(s.paddles[0].pvx).toBeLessThan(0);
  });

  it("crosses the whole 274 u rail in about 0.254 s", () => {
    let s = send(start(), { type: "down", id: 1, x: 43, y: 560 });
    s = tick(s, 200);
    s = send(s, { type: "up", id: 1 }, { type: "down", id: 2, x: 317, y: 560 });
    let n = 0;
    while (s.paddles[0].x !== 317) {
      s = tick(s);
      n++;
    }
    expect(n * TICK).toBeGreaterThan(0.22);
    expect(n * TICK).toBeLessThanOrEqual(0.254);
  });

  it("follows a finger that moves while the paddle glides, and locks when the finger comes near", () => {
    let s = send(start(), { type: "down", id: 1, x: 300, y: 560 });
    s = tick(s, 10);
    s = send(s, { type: "move", id: 1, x: 100, y: 560 });
    expect(s.paddles[0].glide).toBe(true);
    s = tick(s, 3);
    expect(s.paddles[0].x).toBeLessThan(180 + 10 * 2.16);
    s = send(s, { type: "move", id: 1, x: s.paddles[0].x - 10, y: 560 });
    expect(s.paddles[0].glide).toBe(false);
    expect(s.paddles[0].pvx).toBe(0);
  });

  it("keeps the pure step's numbers: a lifted paddle never moves", () => {
    const p = liftPaddle({ x: 100, pvx: 300, finger: { id: 1, x: 120 }, glide: false });
    expect(stepPaddle(p)).toEqual({ x: 100, pvx: 0, finger: null, glide: false });
  });
});
