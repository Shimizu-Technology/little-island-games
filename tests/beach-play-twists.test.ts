/**
 * BB1.03 (issue #271): each world's twist in the new Beach Ball's pure engine (spec-beach-ball:
 * "Protective tide-pool float ring", "Anti-wall-slide guarantee", the world table, and Testing
 * Decisions items 5 and 10): the swept float ring that keeps every ball off the napping turtle,
 * the sea breeze, World 5's reversing gusts, edge and flick spin, and World 6's moving tide on its
 * own clock. The stress runs here are a fixed sample; scripts/arcade/beach-twist-sweep.ts runs the
 * same driver over all 57 courts: each of the 56 levels and Free Play.
 */
import { describe, expect, it } from "vitest";
import { MAX_SIN, RING_REACH, RING_Y, SERVE_LANES, TICK, WALL_HI, WALL_LO } from "../src/arcade/games/beach-ball/play/constants";
import { courtFor, ringX } from "../src/arcade/games/beach-ball/play/court";
import { beachPlayStep, courtOf, validBeachPlay, type Ball, type BeachPlayState } from "../src/arcade/games/beach-ball/play/engine";
import { returnSine, returnSpin, ringBounce, ringTime, steer } from "../src/arcade/games/beach-ball/play/physics";
import { allLevelIds, type LevelId } from "../src/arcade/types";
import { rally, send, settled, start, tick, type Options } from "./helpers/beach-play";
import { stressTwists } from "./helpers/beach-stress";

const RATES = [1 / 60, 1 / 120, 1 / 6000];
const gap = (s: BeachPlayState, b: Pick<Ball, "x" | "y">) => Math.hypot(b.x - ringX(courtOf(s), s.tideClock), b.y - RING_Y);
const poolLevels = allLevelIds.filter((id) => courtFor(id, "solo").pool);

/** Steps a match for `seconds` at a fixed frame, keeping every state seen. */
function steps(s: BeachPlayState, seconds: number, frame: number) {
  const seen: BeachPlayState[] = [s];
  for (let t = 0; t < Math.round(seconds / frame); t++) seen.push((s = beachPlayStep(s, { type: "tick" }, frame)));
  return seen;
}

/** The closest any live ball came to the float ring's centre, over these states. */
const closest = (seen: BeachPlayState[]) => Math.min(...seen.flatMap((s) => s.balls.filter((b) => b.wait === 0).map((b) => gap(s, b))));

describe("the protective float ring", () => {
  it("stands from World 2 on, 30 u across its radius at y = 300, touched at 44 u from its centre", () => {
    expect([RING_Y, RING_REACH]).toEqual([300, 44]);
    expect(poolLevels).toHaveLength(40);
    for (const id of allLevelIds) expect(courtFor(id, "solo").pool, id).toBe(/^w[2-6]-/.test(id));
  });

  it("bounces a ball cleanly off its outer edge at 60 Hz, 120 Hz and 1/6000 s alike, never nearer the turtle than 44 u", () => {
    const shots: [Options, Partial<Ball>][] = [
      // Straight at the middle of the ring, from below and from above.
      [{ level: "w2-1" }, { x: 180, y: 430, vx: 0, vy: -300 }],
      [{ level: "w2-1" }, { x: 180, y: 170, vx: 0, vy: 300 }],
      // A glancing touch on its side, and the fastest ball there is.
      [{ level: "w2-5" }, { x: 230, y: 460, vx: -40, vy: -330 }],
      [{ level: "w3-8" }, { x: 140, y: 470, vx: 0, vy: -450 }],
      // The moving ring in World 6.
      [{ level: "w6-1" }, { x: 200, y: 460, vx: -60, vy: -380 }],
    ];
    for (const [o, ball] of shots) {
      const s = send(rally(ball, o), { type: "bibi", x: 300 });
      const runs = RATES.map((frame) => steps(s, 1, frame));
      for (const seen of runs) {
        expect(closest(seen), `${o.level} ${ball.x},${ball.y}`).toBeGreaterThanOrEqual(RING_REACH - 1e-9);
        // The ball came off the ring: a glancing touch turns it without sending it back.
        expect(seen.some((t) => t.cue === "ring"), `${o.level} bounced`).toBe(true);
        expect(seen.every((t) => validBeachPlay(t))).toBe(true);
      }
      // However time is sliced, one second of play ends in the same place.
      expect(settled(runs[1].at(-1)!)).toEqual(settled(runs[0].at(-1)!));
      expect(settled(runs[2].at(-1)!)).toEqual(settled(runs[0].at(-1)!));
    }
  });

  it("finds the exact moment of touch along the whole move, so a ball never slips through between ticks", () => {
    // A ball crossing 100 u in one long move toward the ring touches it exactly 44 u from its centre.
    const t = ringTime(180, 450, 0, -300, 1, 180, 0)!;
    expect(450 - 300 * t - RING_Y).toBeCloseTo(RING_REACH, 9);
    // A ball moving away from the ring, or one that misses it, never touches it.
    expect(ringTime(180, 344, 0, 300, 1, 180, 0)).toBeNull();
    expect(ringTime(240, 450, 0, -300, 1, 180, 0)).toBeNull();
    // The ring moving into a ball counts in the ring's own frame.
    const met = ringTime(250, 300, 0, -5, 2, 180, 41.6)!;
    expect(met).toBeGreaterThan(0);
    expect(Math.hypot(250 - (180 + 41.6 * met), 300 - 5 * met - RING_Y)).toBeCloseTo(RING_REACH, 9);
    // Every bounce leaves the ball on the ring's edge, moving away from it, within the allowed angle.
    for (let k = 0; k < 72; k++) {
      const a = (k / 72) * 2 * Math.PI,
        x = 180 + Math.cos(a) * RING_REACH,
        y = RING_Y + Math.sin(a) * RING_REACH;
      for (const [vx, vy] of [[0, -300], [200, -250], [-250, 200], [0, 450]] as const)
        for (const cvx of [0, 41.6, -41.6]) {
          const out = ringBounce(x, y, vx, vy, 180, cvx, 256, false),
            n = [(out.x - 180) / RING_REACH, (out.y - RING_Y) / RING_REACH],
            speed = Math.hypot(out.vx, out.vy);
          expect(Math.hypot(out.x - 180, out.y - RING_Y)).toBeCloseTo(RING_REACH, 9);
          expect((out.vx - cvx) * n[0] + out.vy * n[1]).toBeGreaterThan(0);
          expect(Math.abs(out.vx)).toBeLessThanOrEqual(MAX_SIN * speed + 1e-9);
          expect(Math.abs(out.vy)).toBeGreaterThanOrEqual(110 - 1e-9);
          expect(speed).toBeGreaterThanOrEqual(0.85 * 256 - 1e-9);
        }
    }
  });

  it("lets a ball that only grazes the ring carry on its way, turned outward just enough to leave it", () => {
    for (const side of [-1, 1])
      for (const vy of [-300, 300])
        for (const cvx of [0, 41.6, -41.6])
          for (const lean of [0.0005, 0.001, 0.002, 0.003]) {
            // The ball runs straight along the court past the ring's side, only just into it.
            const a = side < 0 ? Math.PI : 0,
              tilt = (vy < 0 ? 1 : -1) * side * lean,
              n = [Math.cos(a + tilt), Math.sin(a + tilt)],
              vx = cvx,
              into = (vx - cvx) * n[0] + vy * n[1];
            expect(into).toBeLessThan(0);
            expect(-into).toBeLessThan(1);
            const out = ringBounce(180 + n[0] * RING_REACH, RING_Y + n[1] * RING_REACH, vx, vy, 180, cvx, 256, false),
              speed = Math.hypot(out.vx, out.vy),
              label = `${side} ${vy} ${cvx} ${lean}`;
            // It keeps going the same way along the court at about its own speed, barely turned, and
            // moves off the ring at 1 u/s.
            expect(Math.sign(out.vy), label).toBe(Math.sign(vy));
            expect(Math.abs(out.vx - vx), label).toBeLessThan(3);
            expect((out.vx - cvx) * n[0] + out.vy * n[1], label).toBeCloseTo(1, 9);
            expect(Math.abs(speed - Math.hypot(vx, vy)), label).toBeLessThan(0.5);
            expect(Math.abs(out.vx)).toBeLessThanOrEqual(MAX_SIN * speed + 1e-9);
            expect(Math.abs(out.vy)).toBeGreaterThanOrEqual(110);
          }
  });

  it("keeps 200 shots on the still and the moving ring, at every speed and angle, off the turtle's inner 30 u", () => {
    let bounced = 0;
    for (const level of ["w2-3", "w6-8"] as LevelId[])
      for (let x = 60; x <= 300; x += 30)
        for (const degrees of [-40, -20, 0, 20, 40])
          for (const speed of [300, 380, 450]) {
            const a = (degrees * Math.PI) / 180,
              // Each shot starts with the tide at a different place.
              s = send(rally({ x, y: 500, vx: Math.sin(a) * speed, vy: -Math.cos(a) * speed }, { level }, { tick: 710 + x * 7 + degrees }), { type: "bibi", x: 43 });
            const seen = steps(s, 1.3, TICK);
            expect(closest(seen), `${level} ${x} ${degrees}° ${speed}`).toBeGreaterThanOrEqual(RING_REACH - 1e-9);
            if (seen.some((t) => t.balls[0].vy > 0 && t.balls[0].y > 150)) bounced++;
          }
    expect(bounced).toBeGreaterThan(40);
  });

  it("never serves a ball onto the ring: both lanes stay 50 u clear wherever the tide has moved it", () => {
    for (const id of poolLevels) {
      const c = courtFor(id, "solo");
      const s = start({ level: id });
      for (const b of s.balls) expect(gap(s, b), id).toBeGreaterThanOrEqual(50 - 1e-9);
      // A whole tide, tick by tick.
      if (c.tide) for (let t = 0; t <= Math.ceil((2 * Math.PI) / 0.65 / TICK); t++) for (const [x, y] of SERVE_LANES) expect(Math.hypot(x - ringX(c, t), y - RING_Y)).toBeGreaterThanOrEqual(50 - 1e-9);
    }
  });

  it("bounces a ball served straight at the ring, Ball 2's drop-in included, without it ever touching the turtle", () => {
    const hits = [0, 0];
    for (const level of ["w3-1", "w6-1"] as LevelId[])
      for (let k = 1; k <= 60; k++) {
        // Nearby seeds give nearly the same first serve, so the seeds are spread across their whole
        // range: otherwise Ball 1 would fly the same way from its lane every time.
        const seed = Math.imul(k, 0x9e3779b1) >>> 0,
          s = start({ level, seed });
        // Bibi stands aside, so each ball is served, flies at the ring or past it, and is never hit.
        const seen = steps(send(s, { type: "bibi", x: 43 }), 2.2, TICK);
        expect(closest(seen), `${level} seed ${seed}`).toBeGreaterThanOrEqual(RING_REACH - 1e-9);
        expect(seen.every((t) => validBeachPlay(t))).toBe(true);
        // A ball came off the ring when it turned sharply in one tick while touching it. Wind and spin
        // turn a ball by far less than this in a tick, and no paddle or wall is near the ring.
        const offRing = (i: number) =>
          seen.some((t, k) => {
            const was = k > 0 ? seen[k - 1].balls[i] : null,
              b = t.balls[i];
            if (!was || was.wait !== 0 || b.wait !== 0 || gap(t, b) > RING_REACH + 1) return false;
            return (was.vx * b.vx + was.vy * b.vy) / (Math.hypot(was.vx, was.vy) * Math.hypot(b.vx, b.vy)) < Math.cos(0.1);
          });
        for (const i of [0, 1]) if (offRing(i)) hits[i]++;
      }
    // Real serves from each lane, counted ball by ball, run into the ring and come off it.
    for (const i of [0, 1]) expect(hits[i], `Ball ${i + 1}`).toBeGreaterThan(10);
  });
});

describe("World 6's moving tide", () => {
  it("starts the ring at x = 180 on its own clock at 0, and glides it between 116 and 244 u at no more than 41.6 u/s", () => {
    const s = start({ level: "w6-1" }),
      c = courtOf(s);
    expect(s.tideClock).toBe(0);
    expect(ringX(c, s.tideClock)).toBe(180);
    let lo = Infinity,
      hi = -Infinity,
      fastest = 0;
    for (let t = 0; t <= 5000; t++) {
      const x = ringX(c, t);
      lo = Math.min(lo, x);
      hi = Math.max(hi, x);
      fastest = Math.max(fastest, Math.abs(ringX(c, t + 1) - x) / TICK);
    }
    expect(lo).toBeCloseTo(116, 4);
    expect(hi).toBeCloseTo(244, 4);
    expect(fastest).toBeLessThanOrEqual(41.6 + 1e-9);
    expect(fastest).toBeGreaterThan(41.59);
    // Its first step is the smallest there is: no jump.
    expect(Math.abs(ringX(c, 1) - 180)).toBeLessThanOrEqual(41.6 * TICK + 1e-12);
  });

  it("runs its clock only while the ring moves: with play on World 6, and never on a still ring, in a pause or in the celebration", () => {
    expect(tick(start({ level: "w6-4" }), 300).tideClock).toBe(300);
    for (const id of ["w1-1", "w2-1", "w5-8", "learn-3", "endless"] as const) expect(tick(start({ level: id }), 300).tideClock, id).toBe(0);
    const paused = send(tick(start({ level: "w6-2" }), 120), { type: "pause" });
    expect(beachPlayStep(paused, { type: "tick" }, 0.5).tideClock).toBe(120);
    // A winning point on World 6: the celebration freezes the ring where it was.
    const won = send(rally({ x: 60, y: -10, vx: 0, vy: -330 }, { level: "w6-1" }, { points: [6, 0], score: 600, event: 6, cue: "point", tick: 20 * 400 }), { type: "bibi", x: 300 });
    let party = won;
    for (let k = 0; k < 40 && party.phase === "play"; k++) party = tick(party);
    expect(party.phase).toBe("celebrate");
    expect(tick(party, 300).tideClock).toBe(party.tideClock);
  });
});

describe("the wind and the spin", () => {
  it("turn a ball without changing its speed, up to 55.1° from straight along the court and never past it", () => {
    // At this moment World 6's gust and the ball's full spin both push it the way it already goes.
    const at = 3021;
    expect(Math.sin(at * TICK * 1.3)).toBeGreaterThan(0.99);
    const s = rally({ x: 60, y: 520, vx: 240, vy: -180, spin: 48 }, { level: "w6-8" }, { tick: at }),
      limit = MAX_SIN * 300;
    // At 300 u/s the angle is the binding limit: the ball still keeps more than its least speed along the court.
    expect(Math.sqrt(300 * 300 - limit * limit)).toBeGreaterThan(110);
    let t = s,
      widest = 0,
      atLimit = 0;
    for (let k = 0; k < 300; k++) {
      t = tick(t);
      const b = t.balls[0];
      expect(Math.hypot(b.vx, b.vy)).toBeCloseTo(300, 9);
      expect(b.vx).toBeLessThanOrEqual(limit + 1e-9);
      expect(b.vy).toBeLessThan(0);
      widest = Math.max(widest, b.vx);
      if (b.vx >= limit - 1e-9) atLimit++;
    }
    // The push held the ball on the limit for most of the run, and never past it.
    expect(widest).toBeCloseTo(limit, 9);
    expect(atLimit).toBeGreaterThan(200);
  });

  it("keep a slower ball's least speed along the court, with Helper off and on, when that is the binding limit", () => {
    // No reachable rally is this slow, so this steps the steering itself: at 180 u/s, or 150 u/s
    // with Helper on, the least speed along the court binds before the 55.1° limit does.
    for (const [speed, helper, floor] of [[180, false, 110], [150, true, 92]] as const)
      for (const side of [-1, 1]) {
        expect(Math.sqrt(speed * speed - floor * floor)).toBeLessThan(MAX_SIN * speed);
        let vx = side * 60,
          vy = -Math.sqrt(speed * speed - vx * vx),
          least = Infinity;
        for (let k = 0; k < 2000; k++) {
          ({ vx, vy } = steer(vx, vy, side * 76, helper));
          expect(Math.hypot(vx, vy)).toBeCloseTo(speed, 9);
          expect(Math.abs(vy), `${speed} ${side}`).toBeGreaterThanOrEqual(floor - 1e-9);
          expect(vy).toBeLessThan(0);
          least = Math.min(least, Math.abs(vy));
        }
        // The push reached the floor and held the ball there.
        expect(least).toBeCloseTo(floor, 9);
        expect(Math.abs(vy)).toBeCloseTo(floor, 9);
      }
  });

  it("blows a sea breeze that turns over on each ball's own phase until World 5, whose gusts reverse every ball together", () => {
    const push = (level: LevelId, at: number) => {
      const s = rally({ x: 120, y: 470, vx: 0, vy: -300 }, { level }, { tick: at });
      const placed = { ...s, balls: s.balls.map((b, i) => (i === 1 ? { ...b, x: 240, y: 130, vx: 0, vy: 300 } : b)) };
      expect(validBeachPlay(placed)).toBe(true);
      const next = tick(placed);
      return next.balls.map((b) => b.vx / TICK);
    };
    const t = 2000 * TICK;
    // World 5: both balls are pushed the same way, by sin(t × 1.3), and the push reverses later on.
    const gust = courtFor("w5-1", "solo").wind;
    expect(push("w5-1", 2000)[0]).toBeCloseTo(gust * Math.sin(t * 1.3), 6);
    expect(push("w5-1", 2000)[1]).toBeCloseTo(gust * Math.sin(t * 1.3), 6);
    const later = 3000 * TICK;
    expect(Math.sign(push("w5-1", 3000)[0])).toBe(-Math.sign(Math.sin(t * 1.3)));
    expect(push("w5-1", 3000)[0]).toBeCloseTo(gust * Math.sin(later * 1.3), 6);
    // World 3: each ball's breeze has its own phase, sin(t × 0.8 + ball).
    const breeze = courtFor("w3-1", "solo").wind;
    const [a, b] = push("w3-1", 2000);
    expect(a).toBeCloseTo(breeze * Math.sin(t * 0.8), 6);
    expect(b).toBeCloseTo(breeze * Math.sin(t * 0.8 + 1), 6);
    // World 1 is calm.
    expect(tick(rally({ x: 120, y: 470, vx: 0, vy: -300 }), 50).balls[0].vx).toBe(0);
  });

  it("puts edge and flick spin on returns from World 4, which fades by exp(−1.8 t), and none before", () => {
    const edge = (level: LevelId) => {
      // The ball meets Seat 0's still paddle 40 u right of its centre.
      let s = rally({ x: 220, y: 505, vx: 0, vy: 300 }, { level });
      for (let k = 0; k < 40 && s.hits === 0; k++) s = tick(s);
      return s;
    };
    expect(edge("w3-8").balls[0].spin).toBe(0);
    const hit = edge("w4-1"),
      b = hit.balls[0];
    expect(hit.hits).toBe(1);
    const sine = b.vx / Math.hypot(b.vx, b.vy);
    expect(sine).toBeCloseTo(returnSine((220 - 180) / 43, 0), 2);
    expect(b.spin).toBeCloseTo(returnSpin(sine, 34.2), 9);
    expect(b.spin).toBeGreaterThan(0);
    const later = tick(hit, 250);
    expect(later.balls[0].spin).toBeCloseTo(b.spin * Math.exp(-1.8 * 250 * TICK), 9);
    // The widest return carries the court's full spin.
    expect(returnSpin(MAX_SIN, 48)).toBe(48);
  });
});

describe("no ball sticks to a wall", () => {
  it("bounces a ball the wind, gusts and full spin keep pushing into a wall off it, and the ball carries on to the far end", () => {
    for (const side of [-1, 1])
      for (const helper of [false, true]) {
        // The gust at this moment pushes toward the wall, and so does the ball's spin.
        const at = side < 0 ? 1810 : 3021,
          wind = Math.sin(at * TICK * 1.3);
        expect(Math.sign(wind)).toBe(side);
        // The ball creeps sideways into the wall, so each bounce off it is soon pushed back.
        const speed = helper ? 290 : 334,
          s = rally({ x: side < 0 ? 17 : 343, y: 560, vx: side * 30, vy: -Math.sqrt(speed * speed - 900), spin: side * 48 }, { level: "w6-8", helper }, { tick: at });
        let t = send(s, { type: "bibi", x: 43 }),
          contacts = 0,
          onWall = 0,
          longest = 0,
          furthest = 600;
        for (let k = 0; k < 1000; k++) {
          const before = t.balls[0];
          t = tick(t);
          const b = t.balls[0];
          if (b.wait !== 0 || b.goals !== before.goals) break;
          expect(Math.abs(b.vy)).toBeGreaterThanOrEqual(helper ? 92 : 110);
          // A contact turns the ball around right at the wall. The gust reversing can also turn a ball
          // that is creeping sideways, but only by a sliver of speed and anywhere on the court.
          const atWall = Math.abs(b.x - (side < 0 ? WALL_LO : WALL_HI)) <= 1.5;
          if (atWall && Math.sign(before.vx) === side && Math.sign(b.vx) === -side && Math.max(Math.abs(before.vx), Math.abs(b.vx)) > 2) {
            contacts++;
            expect(Math.abs(b.vx), `wall contact ${contacts}`).toBeGreaterThanOrEqual(24);
          }
          onWall = b.x < WALL_LO + 1 || b.x > WALL_HI - 1 ? onWall + 1 : 0;
          longest = Math.max(longest, onWall);
          furthest = Math.min(furthest, b.y);
        }
        expect(contacts, `${side} ${helper}`).toBeGreaterThanOrEqual(1);
        expect(longest * TICK).toBeLessThan(0.25);
        // The wall never held it: it went on up the whole court to Bibi's end.
        expect(furthest).toBeLessThan(100);
      }
  });

  it("holds through 10,000 ticks of max wind, max spin, reversing gusts and the moving tide, at every frame rate, Helper off and on", () => {
    const runs = [
      stressTwists("w6-8", false, "together", 10_000),
      stressTwists("w6-8", true, "together", 10_000),
      stressTwists("w6-8", false, "solo", 10_000),
      stressTwists("w6-8", true, "solo", 10_000),
      ...RATES.map((frame, i) => stressTwists("w6-8", i === 1, i === 2 ? "solo" : "together", 10_000, frame)),
    ];
    for (const r of runs) {
      expect(r.ticks).toBeGreaterThanOrEqual(10_000);
      expect([r.weakWalls, r.ringOverlaps, r.slowAlong, r.invalid]).toEqual([0, 0, 0, 0]);
      // No ball stays on a wall, and every ball turns along the court or ends its point in good time.
      expect(r.longestOnWall).toBeLessThan(0.25);
      expect(r.longestRun).toBeLessThan(6);
      // The ring swept its whole tide.
      expect(r.ringSpan[0]).toBeLessThan(117);
      expect(r.ringSpan[1]).toBeGreaterThan(243);
    }
    // Between them the runs met the walls and the ring many times, with the court's full 48 u/s² spin.
    expect(runs.reduce((n, r) => n + r.wallContacts, 0)).toBeGreaterThan(60);
    expect(runs.reduce((n, r) => n + r.ringBounces, 0)).toBeGreaterThan(15);
    expect(Math.max(...runs.map((r) => r.maxSpin))).toBe(48);
  });

  it("holds on a still-ring breeze court and a gust court too", () => {
    for (const level of ["w2-8", "w5-8"] as LevelId[]) {
      const r = stressTwists(level, false, "together", 10_000);
      expect([r.weakWalls, r.ringOverlaps, r.slowAlong, r.invalid], level).toEqual([0, 0, 0, 0]);
      expect(r.longestOnWall).toBeLessThan(0.25);
      expect(r.ringSpan).toEqual([180, 180]);
    }
  });
});
