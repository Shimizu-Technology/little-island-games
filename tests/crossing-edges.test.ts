/**
 * Edges an independent review proved with probes: a landing square off the field, free hearts from
 * Helper, a tram bell cut short by Helper, a view that left out the ride, and lost time.
 */
import { describe, expect, it } from "vitest";
import { crossingResult, crossingIn, type CrossingState, type CrossingView } from "../src/arcade/games/crab-crossing/crossing/engine";
import { tramDanger, wayUp } from "../src/arcade/games/crab-crossing/crossing/fairness";
import { hopTick, planHop } from "../src/arcade/games/crab-crossing/crossing/hop";
import { HOP_TICKS, PACE, TICKS_PER_SECOND, TRAM_LEAD, TRAM_QUIET } from "../src/arcade/games/crab-crossing/crossing/tuning";
import { lane, laneRow, rideX, thing, travelSeconds, tramBell, type Row } from "../src/arcade/games/crab-crossing/crossing/world";
import { parkedCar, play, sand, still, world } from "./helpers/crossing";

describe("landing on a ride", () => {
  // Row 1: a log whose squares sit at 6.03, 7.03 and 8.03. Row 2: a log whose squares sit at
  // 6.52, 7.52 and 8.52, the last one off the field. Both all but still.
  const rows = () => [sand(), laneRow("water", still(1, [thing("log3", 3.03)])), laneRow("water", still(-1, [thing("log3", -3.52)]))];
  const onEdge = () => play(world(rows())).walk("right", "right", "right", "up", "right");

  it("is a splash when the square it snaps to is off the field: no new row, score, stretch or shell", () => {
    const p = onEdge();
    expect(p.s.row).toBe(1);
    expect(p.s.x).toBeCloseTo(8.03, 6);
    expect(p.s.stretch).toBe(1);
    // The splash is a bump, so the stretch starts again from 0; row 2 never counts.
    const before = { furthest: p.s.furthest, stretch: 0, shells: p.s.shells };
    p.hop("up");
    for (let t = 0; t < HOP_TICKS; t++) {
      p.ticks(1);
      expect(p.valid, `tick ${t + 1} of the hop`).toBe(true);
    }
    expect(p.s).toMatchObject({ row: 0, cue: "splash", impact: { kind: "splash", row: 2 }, ...before });
    expect(crossingResult(p.finish().s)?.score).toBe(10);
  });

  it("is the same splash in the shared hop the bot and the fairness checks use", () => {
    const w = world(rows()),
      from = onEdge().s;
    const hop = planHop(w, from, "up")!,
      landing = hopTick(w, hop, HOP_TICKS, from.travel + HOP_TICKS * PACE);
    expect(landing).toMatchObject({ landed: true, hit: "splash", row: 2 });
    expect(landing.x).toBeGreaterThan(8.5);
    expect(wayUp(w, 1, from.x, from.travel, PACE)).toBe(false);
    expect(wayUp(w, 1, from.x - 1, from.travel, PACE)).toBe(true);
  });
});

describe("Helper and hearts", () => {
  // Every order of hits and Helper switches, up to seven of them, starting with Helper off or on.
  // Hits already taken always count; switching Helper off after three or more ends the round.
  const sequences = (n: number): ("hit" | "switch")[][] => (n === 0 ? [[]] : sequences(n - 1).flatMap((s) => [[...s, "hit" as const], [...s, "switch" as const]]));

  it("never gives hearts back, in any order of hits and switches", () => {
    let ended = 0,
      bySwitch = 0;
    for (const helperAtStart of [false, true])
      for (const actions of sequences(7)) {
        const p = play(world([sand(), parkedCar(4)]), null, helperAtStart);
        let helper = helperAtStart,
          helped = helperAtStart,
          hits = 0;
        for (const action of actions) {
          if (p.s.phase !== "play") break;
          if (action === "hit") {
            p.walk("up").wait(1.3);
            hits++;
          } else {
            p.helper(!helper);
            helper = !helper;
            helped ||= helper;
          }
          const left = Math.max(0, (helper ? 5 : 3) - hits);
          expect(p.s.lives.hearts, `${helperAtStart ? "on" : "off"}: ${actions.join(" ")}`).toBe(left);
          expect(p.s.lives.hit).toBe(hits);
          expect(p.valid).toBe(true);
          if (left === 0) {
            p.wait(1.1);
            expect(p.s.phase).toBe("over");
            expect(crossingResult(p.s)).toMatchObject({ outcome: "game-over", stars: 0, score: 0, helped });
            ended++;
            if (action === "switch") bySwitch++;
          }
        }
      }
    expect(ended).toBeGreaterThan(100);
    expect(bySwitch).toBeGreaterThan(10);
  });

  it("ends an Endless run switched off after three hits, keeping its score", () => {
    const p = play(world([sand(), sand(), parkedCar(4)]), null, true).walk("up");
    for (let i = 0; i < 4; i++) p.walk("up").wait(1.3);
    expect(p.s.lives).toMatchObject({ hearts: 1, hit: 4 });
    p.helper(false);
    expect(p.s).toMatchObject({ phase: "over", cue: "over", carry: 0, lives: { hearts: 0, hit: 4 } });
    expect(crossingResult(p.s)).toMatchObject({ outcome: "game-over", score: 10, helped: true });
    expect(p.valid).toBe(true);
  });
});

describe("the tram bell", () => {
  // One tram at the speed W1 serves, first touching the field about 6 s in.
  const tram = laneRow("tram", lane(1, 9, 9 * 12, [thing("tram", -9.15 - 9 * 6)]));
  const rows: Row[] = [sand(), tram];

  /** Real seconds of bell before the tram could touch any square, and whether it ever stopped early. */
  function ride(switchAt: number | null, helper: boolean) {
    const p = play(world(rows), null, helper);
    let rang: number | null = null,
      warned: number | null = null,
      stoppedEarly = false,
      silentFrom: number | null = null,
      quiet = Infinity;
    for (let k = 0; k < 30 * TICKS_PER_SECOND; k++) {
      p.ticks(1);
      if (switchAt !== null && rang !== null && p.s.tick === rang + Math.round(switchAt * TICKS_PER_SECOND)) p.helper(!p.s.helper);
      const tau = travelSeconds(p.s.travel),
        bell = tramBell(tram, tau),
        danger = tramDanger(tram, tau);
      if (bell && rang === null) rang = p.s.tick;
      if (danger && warned === null && rang !== null) warned = (p.s.tick - rang) / TICKS_PER_SECOND;
      if (danger && !bell) stoppedEarly = true;
      if (!bell && silentFrom === null && warned !== null) silentFrom = p.s.tick;
      if (bell && silentFrom !== null && quiet === Infinity) quiet = (p.s.tick - silentFrom) / TICKS_PER_SECOND;
    }
    return { warned: warned!, stoppedEarly, quiet };
  }

  it("rings at least 2.05 s ahead (2.56 s with Helper) however Helper is switched, and never stops early", () => {
    expect(ride(null, false).warned).toBeGreaterThanOrEqual(TRAM_LEAD);
    expect(ride(null, true).warned).toBeGreaterThanOrEqual(TRAM_LEAD / 0.8);
    for (const helper of [false, true])
      for (const at of [0, 0.25, 0.5, 1, 1.5, 1.9, 2, 2.04, 2.3]) {
        const r = ride(at, helper);
        expect(r.warned, `switched ${helper ? "off" : "on"} ${at} s into the bell`).toBeGreaterThanOrEqual(TRAM_LEAD);
        expect(r.stoppedEarly, `switched ${helper ? "off" : "on"} ${at} s into the bell`).toBe(false);
      }
  });

  it("is quiet for at least 3 s between trams", () => {
    for (const helper of [false, true]) expect(ride(null, helper).quiet).toBeGreaterThanOrEqual(TRAM_QUIET);
  });
});

describe("the view of a hop", () => {
  // Two logs, drifting opposite ways, placed so each hop below lands on one.
  const water = () => world([sand(), laneRow("water", lane(1, 1.5, 40, [thing("log4", -0.5)])), laneRow("water", lane(-1, 1.2, 40, [thing("log4", -3.7)]))]);

  /** Every view of one hop, then the state it landed in. */
  function views(p: ReturnType<typeof play>, dir: "up" | "left" | "right") {
    p.hop(dir);
    const seen: { view: CrossingView; travel: number }[] = [];
    while (p.s.hop) {
      seen.push({ view: p.view, travel: p.s.travel });
      p.ticks(1);
    }
    return { seen, landed: p.s as CrossingState };
  }

  it("moves both ends with the ride, so easing from one to the other ends where the Islander lands", () => {
    const p = play(water()).walk("up");
    expect(p.s.ride).not.toBeNull();
    for (const dir of ["right", "left", "up"] as const) {
      const { seen, landed } = views(p, dir),
        row = water().row(landed.row);
      expect(landed.ride, dir).not.toBeNull();
      for (const { view, travel } of seen) {
        const h = view.hop!;
        expect(view.column).toBeCloseTo(h.fromColumn + (h.toColumn - h.fromColumn) * h.progress, 9);
        // The square the hop lands on, where it is right now.
        expect(h.toColumn, `${dir} at progress ${h.progress}`).toBeCloseTo(rideX(row, landed.ride!, travelSeconds(travel)), 9);
      }
      expect(p.view.column).toBeCloseTo(rideX(row, landed.ride!, travelSeconds(landed.travel)), 9);
      p.wait(0.4);
    }
  });

  it("matches the engine's column on land and on sideways hops", () => {
    const p = play(world([sand(), sand()]));
    p.hop("right").ticks(10);
    expect(p.view.column).toBe(p.s.x);
    const q = play(water()).walk("up").hop("right").ticks(20);
    expect(q.view.column).toBeCloseTo(q.s.x, 9);
  });
});

describe("time", () => {
  it("keeps tiny remainders: 600 steps of 1/60 s less 1e-10 match the same time in 1 s steps", () => {
    const e = crossingIn(world([]));
    let a = e.create(1),
      b = e.create(1);
    const dt = 1 / 60 - 1e-10;
    let total = 0;
    for (let i = 0; i < 600; i++) {
      a = e.step(a, { type: "tick" }, dt);
      total += dt;
    }
    for (let left = total; left > 0; left -= 1) b = e.step(b, { type: "tick" }, Math.min(1, left));
    expect(a.tick).toBe(b.tick);
    expect(a.travel).toBe(b.travel);
    expect(a.carry).toBeCloseTo(b.carry, 12);
    expect(a.tick).toBe(2399);
  });
});
