/**
 * BB1.01 (issue #269): every reachable state passes validation, and each validation rule refuses a
 * state damaged in just its way.
 */
import { describe, expect, it } from "vitest";
import { SERVE_WAIT_TICKS, TICK } from "../src/arcade/games/beach-ball/play/constants";
import { beachPlayStep, validBeachPlay, type BeachPlayState } from "../src/arcade/games/beach-ball/play/engine";
import { validState } from "../src/arcade/games/beach-ball/play/validate";
import { rally, send, start, tick, type Options } from "./helpers/beach-play";

type Loose = Record<string, any>;
const clone = (s: BeachPlayState): Loose => JSON.parse(JSON.stringify(s));

/** Two players mid-rally: Seat 0 following its finger 1:1 with real speed, Seat 1 gliding. */
function twoPlayer() {
  let s = send(rally({ x: 180, y: 300, vx: 60, vy: 250 }, { mode: "together" }), { type: "down", id: 1, x: 200, y: 500 }, { type: "down", id: 2, x: 60, y: 100 });
  for (let i = 1; i <= 5; i++) s = tick(send(s, { type: "move", id: 1, x: 200 + i, y: 500 }));
  expect(s.paddles[0].pvx).not.toBe(0);
  expect(s.paddles[1].glide).toBe(true);
  return s;
}
const solo = () => send(rally({ x: 150, y: 200, vx: -40, vy: -260 }, { strength: "steady" }), { type: "bibi", x: 100 }, { type: "down", id: 3, x: 150, y: 520 });
const waiting = () => start({ helper: true, level: "w2-4" });
/** Plays past the winning point and through the 1.60 s celebration. */
const finish = (s: BeachPlayState) => [0.5, 1, 1].reduce((t, d) => beachPlayStep(t, { type: "tick" }, d), s);
const won = () => {
  const s = rally({ x: 60, y: 40, vx: 0, vy: -300 }, {}, { points: [4, 1], tick: 20 * SERVE_WAIT_TICKS, score: 400, event: 5, cue: "point" });
  const end = finish(send(s, { type: "bibi", x: 300 }));
  expect(end.phase).toBe("cleared");
  return end;
};
const stopped = () => send(tick(start({ level: "endless" }), 3), { type: "finish" });

describe("every reachable state", () => {
  it("passes validation through random touches across levels, modes, strengths and Helper", () => {
    let r = 4242;
    const rnd = () => (r = (r * 48271) % 2147483647) / 2147483647;
    let count = 0;
    const phases = new Set<string>();
    for (const o of [
      { level: "w1-1" },
      { level: "w3-5", helper: true },
      { level: "w6-8", strength: "zippy" },
      { level: "learn-3", mode: "together" },
      { level: "endless", mode: "together", helper: true },
      { level: "endless" },
    ] as Options[]) {
      let s = start(o);
      for (let i = 0; i < 6000 && s.phase === "play"; i++) {
        const pick = rnd(),
          id = Math.floor(rnd() * 4),
          x = rnd() * 420 - 30,
          y = rnd() * 600;
        if (pick < 0.15) s = send(s, { type: "down", id, x, y });
        else if (pick < 0.45) s = send(s, { type: "move", id, x, y });
        else if (pick < 0.5) s = send(s, { type: "up", id });
        else if (pick < 0.7) s = send(s, { type: "bibi", x: s.balls[0].x + (rnd() - 0.5) * 60 });
        else if (pick < 0.7005) s = send(s, { type: "finish" });
        else s = beachPlayStep(s, { type: "tick" }, rnd() * 0.05);
        expect(validBeachPlay(s)).toBe(true);
        count++;
      }
      phases.add(s.phase);
    }
    expect(count).toBeGreaterThan(20000);
    for (const make of [twoPlayer, solo, waiting, won, stopped]) expect(validBeachPlay(make()), make.name).toBe(true);
  });
});

type Break = [string, () => BeachPlayState, (v: Loose) => void];
const BREAKS: Break[] = [
  // The state's shape.
  ["an extra key", waiting, (v) => (v.extra = 1)],
  ["a missing key", waiting, (v) => delete v.cue],
  ["another version", waiting, (v) => (v.version = 2)],
  // This name would rebuild World 2, Level 4's court, so only the level rule refuses it.
  ["an unknown level", waiting, (v) => (v.level = "w2-04")],
  ["an unknown mode", waiting, (v) => (v.mode = "trio")],
  ["an unknown strength", solo, (v) => (v.strength = "turbo")],
  ["a fractional seed", waiting, (v) => (v.seed = 1.5)],
  ["a random state out of range", waiting, (v) => (v.rng = 2 ** 32)],
  ["Helper not a boolean", waiting, (v) => (v.helper = 1)],
  ["Helper on but never counted as helped", waiting, (v) => (v.helped = false)],
  ["an unknown phase", won, (v) => ((v.phase = "party"), (v.cue = "point"))],
  ["a tick past the limit", waiting, (v) => (v.tick = 10 ** 9)],
  ["fractional hits", solo, (v) => (v.hits = 0.5)],
  ["a negative rally", solo, (v) => (v.ballRally = -1)],
  ["a fractional score", solo, (v) => (v.score = 0.5)],
  ["a negative event count", solo, (v) => (v.event = -1)],
  ["three point counts", solo, (v) => (v.points = [0, 0, 0])],
  ["fractional points", solo, (v) => (v.points = [0.5, 0])],
  ["three paddles", solo, (v) => v.paddles.push({ ...v.paddles[0] })],
  ["balls not a list", solo, (v) => (v.balls = {})],
  ["Bibi with an extra key", solo, (v) => (v.bibi.mood = 1)],
  // The clock.
  ["a whole tick left over", solo, (v) => (v.carry = TICK)],
  ["leftover time after the match ended", won, (v) => (v.carry = TICK / 2)],
  // The match's story.
  ["a won match still playing", solo, (v) => ((v.points = [5, 0]), (v.score += 500), (v.tick = 10 * SERVE_WAIT_TICKS), (v.event += 5))],
  ["a winner while playing", solo, (v) => (v.winner = 0)],
  ["a winner that did not win", won, (v) => (v.winner = 1)],
  ["an ended match no one won", won, (v) => ((v.points = [3, 1]), (v.score = 300), (v.balls[0].goals = 4))],
  ["a solo match cleared by Bibi", won, (v) => ((v.points = [1, 5]), (v.winner = 1), (v.score = 100), (v.balls[0].point.seat = 1), (v.balls[0].vy *= -1))],
  ["a two-player match over", () => finish(rally({ x: 60, y: 560, vx: 0, vy: 300 }, { mode: "together" }, { points: [0, 4], tick: 20 * SERVE_WAIT_TICKS, score: 400, event: 4, cue: "point" })), (v) => ((v.phase = "over"), (v.cue = "over"))],
  ["a finished match that overshot its target", won, (v) => ((v.points = [7, 1]), (v.score += 200), (v.event += 2), (v.balls[0].goals += 2))],
  ["a finished match that overshot a tie at its target", () => finish(rally({ x: 60, y: 560, vx: 0, vy: 300 }, { mode: "together" }, { points: [5, 5], tick: 30 * SERVE_WAIT_TICKS, score: 1000, event: 10, cue: "point" })), (v) => ((v.points = [5, 8]), (v.score += 200), (v.event += 2), (v.balls[0].goals += 2))],
  ["Finish on a level", stopped, (v) => (v.level = "w1-1")],
  ["a score the hits and points do not add up to", solo, (v) => (v.score += 10)],
  ["a ball rally longer than all the hits", solo, (v) => (v.ballRally = v.hits + 1)],
  ["events but the opening cue", solo, (v) => ((v.event = 3), (v.cue = "ready"))],
  ["a cue with no event", waiting, (v) => (v.cue = "paddle")],
  ["a paddle cue with no hits", solo, (v) => ((v.event = 1), (v.cue = "paddle"))],
  ["a point cue with no points", solo, (v) => ((v.event = 1), (v.cue = "point"))],
  ["fewer events than hits", solo, (v) => ((v.hits = 5), (v.ballRally = 5), (v.score = 50), (v.balls[0].rally = 5), (v.event = 2), (v.cue = "paddle"))],
  ["an unknown cue", solo, (v) => ((v.event = 1), (v.cue = "boing"))],
  ["an ending without its cue", won, (v) => (v.cue = "point")],
  ["an ending cue while playing", solo, (v) => ((v.event = 1), (v.cue = "clear"))],
  // The paddles.
  ["a paddle with an extra key", solo, (v) => (v.paddles[0].spin = 0)],
  ["glide not a boolean", solo, (v) => (v.paddles[0].glide = 0)],
  ["a paddle off its rail", solo, (v) => (v.paddles[0].x = 40)],
  ["a Helper paddle off its wider rail", waiting, (v) => (v.paddles[0].x = 50)],
  ["Bibi off her rail", solo, (v) => (v.paddles[1].x = 330)],
  ["paddle speed past 600 u/s", twoPlayer, (v) => (v.paddles[0].pvx = 601)],
  ["speed with no finger", solo, (v) => ((v.paddles[1].pvx = 5))],
  ["a glide with no finger", solo, (v) => ((v.paddles[1].glide = true))],
  ["a finger with an extra key", twoPlayer, (v) => (v.paddles[0].finger.y = 500)],
  ["a finger id out of range", twoPlayer, (v) => (v.paddles[0].finger.id = 1e10)],
  ["a finger off the rail", twoPlayer, (v) => (v.paddles[0].finger.x = 20)],
  ["a glide with flick speed", twoPlayer, (v) => (v.paddles[1].pvx = 30)],
  ["a glide that should have locked", twoPlayer, (v) => (v.paddles[1].finger.x = v.paddles[1].x + 10)],
  ["one finger on both seats", twoPlayer, (v) => (v.paddles[1].finger.id = v.paddles[0].finger.id)],
  ["a finger held after the end", won, (v) => (v.paddles[0].finger = { id: 1, x: v.paddles[0].x })],
  ["Bibi told to stand off her rail", solo, (v) => (v.bibi.aim = 20)],
  ["a finger on Bibi's seat", solo, (v) => (v.paddles[1].finger = { id: 8, x: v.paddles[1].x })],
  ["Bibi told where to stand in a two-player match", twoPlayer, (v) => (v.bibi.aim = 100)],
  // The balls.
  ["a ball with an extra key", solo, (v) => (v.balls[0].spin = 0)],
  ["a ball speed that is not a number", solo, (v) => (v.balls[0].vx = String(v.balls[0].vx))],
  ["a ball waiting longer than a serve", waiting, (v) => (v.balls[0].wait = SERVE_WAIT_TICKS + 1)],
  ["a fractional wait", waiting, (v) => (v.balls[0].wait = 3.5)],
  ["a ball rally longer than the longest", solo, (v) => (v.balls[0].rally = v.ballRally + 1)],
  ["a ball served at another speed", solo, (v) => (v.balls[0].serve = 250)],
  ["a ball with no along-court speed", solo, (v) => (v.balls[0].vy = 0)],
  ["a ball past the cap", solo, (v) => ((v.balls[0].vx = 0), (v.balls[0].vy = -451))],
  ["a ball past the Helper cap", () => rally({ x: 150, y: 200, vx: 0, vy: -300 }, { helper: true }), (v) => (v.balls[0].vy = -379)],
  ["a waiting ball off the serve spot", waiting, (v) => (v.balls[0].x = 181)],
  ["a waiting ball with hits", waiting, (v) => (v.balls[0].rally = 1)],
  ["a waiting ball at another speed", waiting, (v) => (v.balls[0].vy *= 1.1)],
  ["a serve angled too wide", waiting, (v) => {
    const b = v.balls[0], speed = Math.hypot(b.vx, b.vy);
    b.vx = 0.6 * speed;
    b.vy = Math.sign(b.vy) * 0.8 * speed;
  }],
  ["a ball in a side wall", solo, (v) => (v.balls[0].x = 13)],
  ["a ball past a goal line", solo, (v) => (v.balls[0].y = -15)],
  ["a ball slower than 0.85 of its serve", solo, (v) => ((v.balls[0].vx = 0), (v.balls[0].vy = -200))],
  ["a ball angled past 55.1°", solo, (v) => ((v.balls[0].vx = -300), (v.balls[0].vy = -180))],
  // Helper's slowest serve (176.4 u/s) is the only one whose floor leaves room for this.
  ["a ball stalled along the court", () => rally({ x: 150, y: 200, vx: 0, vy: -180 }, { level: "learn-1", helper: true }), (v) => ((v.balls[0].vx = Math.sqrt(155 ** 2 - 90 ** 2)), (v.balls[0].vy = -90))],
  ["two balls on a one-ball court", solo, (v) => v.balls.push({ ...v.balls[0] })],
  ["a ball moving before its serve wait passed", solo, (v) => (v.tick = SERVE_WAIT_TICKS - 1)],
  ["a ball waiting longer than the clock allows", () => tick(waiting(), 50), (v) => (v.tick = 10)],
  ["points scored faster than serves allow", solo, (v) => ((v.points = [0, 3]), (v.event += 3))],
];

describe("each damaged state is refused", () => {
  for (const [name, make, damage] of BREAKS)
    it(name, () => {
      const base = make();
      expect(validBeachPlay(base), "the undamaged state").toBe(true);
      const v = clone(base);
      damage(v);
      expect(validBeachPlay(v)).toBe(false);
    });

  it("refuses things that are not states at all", () => {
    for (const v of [null, undefined, 3, "state", [], { version: 1 }]) {
      expect(validBeachPlay(v)).toBe(false);
      expect(validState(v)).toBe(false);
    }
  });
});
