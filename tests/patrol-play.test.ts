/**
 * Pausing, Helper mid-round, star goals, World 1 and Endless end to end, and what the view reads
 * (PP1.02 / issue #225; spec-palm-patrol: "Pausing and Helper mid-round", "Goals, score, saves",
 * "What makes each world different", "Endless").
 */
import { describe, expect, it } from "vitest";
// The old 2D game's numbers, frozen when PP1.17 retired it, so "slower than today" stays a real comparison.
import { retiredEndless, retiredLevel as todayLevel } from "../src/arcade/games/palm-patrol/patrol/retired";
import { patrolEngine, patrolResult, patrolStars, type PatrolState } from "../src/arcade/games/palm-patrol/patrol/engine";
import { diveStep, diveTicks, swayStep } from "../src/arcade/games/palm-patrol/patrol/grove";
import { courseFor, endlessDives, fixedCourse, netsOf, patrolLevels, type Course } from "../src/arcade/games/palm-patrol/patrol/levels";
import { BURST_TICKS, COUNT_TICKS, END_BEAT_TICKS, ENTRY_TICKS, HELPER_ENTRY_TICKS, PALM_Y, TELEGRAPH_TICKS, TICKS_PER_SECOND } from "../src/arcade/games/palm-patrol/patrol/tuning";
import { TAP_TO_CONTINUE, viewIn } from "../src/arcade/games/palm-patrol/patrol/view";
import { clone, ended, FINGER, over, pilot, plainWave, real, start, tick, ticks, TICK, view, W1 } from "./helpers/patrol";

const pause = { type: "pause" } as const,
  resume = { type: "resume" } as const;
const endlessFrom = (w: number, seed = 3): Course => {
  const base = courseFor("endless", seed);
  return { ...base, wave: (k: number) => base.wave(k + w - 1) };
};
const diving = fixedCourse([plainWave([5, 5], { sway: 30, dives: { every: 0.5, speed: 195, max: 3, aimed: false } })]);
/** Everything but how the round is held. */
const held = ({ phase: _p, back: _b, carry: _c, count: _n, finger: _f, target: _t, buffered: _u, ...rest }: PatrolState) => rest;

describe("pausing", () => {
  it("freezes every timer and position, and clears the held touch", () => {
    const e = over(diving);
    let s = ticks(e, e.create(2), ENTRY_TICKS + 400);
    s = e.reduce(e.reduce(s, { type: "down", id: FINGER, x: 40 }), { type: "down", id: FINGER + 1, x: 300 });
    s = ticks(e, s, 7);
    expect(s.target).not.toBe(null);
    expect(s.beetles.some((b) => b.mode === "tele" || b.mode === "dive")).toBe(true);
    const paused = e.reduce(s, pause);
    expect(paused.phase).toBe("paused");
    expect([paused.finger, paused.target, paused.buffered]).toEqual([null, null, false]);
    let t = paused;
    for (let i = 0; i < 40; i++) t = e.step(t, tick, 0.5);
    expect(t).toEqual(paused);
    expect(held(t)).toEqual(held(s));
    // Touches do nothing while paused.
    expect(e.reduce(t, { type: "down", id: FINGER, x: 100 })).toBe(t);
  });

  it("comes back mid-wave to Tap to continue, then a 3, 2, 1 count of 1.5 s; pausing restarts the count", () => {
    const e = over(diving);
    const s = ticks(e, e.create(2), ENTRY_TICKS + 300);
    let t = e.reduce(e.reduce(s, pause), resume);
    expect(t.phase).toBe("ready");
    expect(viewIn(diving, t).tapToContinue).toBe(true);
    expect(viewIn(diving, t).notice).toBe(TAP_TO_CONTINUE);
    expect(e.step(t, tick, 2)).toEqual(t);
    t = e.reduce(t, { type: "down", id: FINGER, x: 300 });
    expect(t.phase).toBe("count");
    expect(t.finger).toBe(null);
    const shown: number[] = [];
    let n = 0;
    // Partway through, a pause restarts the count from 3.
    for (let i = 0; i < 200; i++) t = e.step(t, tick, TICK);
    t = e.reduce(e.reduce(e.reduce(t, pause), resume), { type: "down", id: FINGER, x: 300 });
    expect(t.count).toBe(COUNT_TICKS);
    while (t.phase === "count") {
      shown.push(viewIn(diving, t).countdown!);
      // Touches are ignored during the count.
      t = e.reduce(t, { type: "down", id: FINGER, x: 50 });
      t = e.step(t, tick, TICK);
      n++;
    }
    expect(n / TICKS_PER_SECOND).toBe(1.5);
    expect([...new Set(shown)]).toEqual([3, 2, 1]);
    expect(t.phase).toBe("play");
    expect(held(t)).toEqual(held(s));
  });

  it("comes straight back during a breather or a wave break", () => {
    let s = ticks(real, start(W1(5), 1), BURST_TICKS + 30);
    expect(s.stage).toBe("breather");
    expect(real.reduce(real.reduce(s, pause), resume).phase).toBe("play");
    s = start(W1(8), 1);
    while (s.stage !== "break") s = pilot(real, s, { frame: TICK, maxSeconds: TICK });
    expect(real.reduce(real.reduce(s, pause), resume).phase).toBe("play");
  });

  it("changes nothing about the round: the same inputs give the same end", () => {
    const e = over(endlessFrom(10));
    const plain = ticks(e, e.create(6), 40 * TICKS_PER_SECOND);
    for (const at of [100, ENTRY_TICKS + 50, 3000, BURST_TICKS + 100, 9000]) {
      let s = ticks(e, e.create(6), at);
      s = e.reduce(s, pause);
      s = e.step(s, tick, 3);
      s = e.reduce(s, resume);
      if (s.phase === "ready") s = e.reduce(s, { type: "down", id: FINGER, x: 10 });
      while (s.phase === "count") s = e.step(s, tick, TICK);
      s = ticks(e, s, 40 * TICKS_PER_SECOND - at);
      expect(held(s), `paused at ${at}`).toEqual(held(plain));
    }
  });
});

describe("Helper mid-round", () => {
  it("keeps hits taken, ends the round if switched off past three, and latches helped", () => {
    const e = over(diving);
    let s = ticks(e, e.create(3), ENTRY_TICKS + 200);
    s = { ...s, lives: { ...s.lives, hearts: 2, hit: 1 }, breeze: { kind: "heart", left: 100 } };
    s = e.reduce(s, { type: "helper", value: true });
    expect([s.lives.hearts, s.lives.maxHearts, s.helped]).toEqual([4, 5, true]);
    s = e.reduce(s, { type: "helper", value: false });
    expect([s.lives.hearts, s.lives.maxHearts, s.helped]).toEqual([2, 3, true]);
    // Three hits with Helper on, then off: out of hearts.
    let t = e.reduce(s, { type: "helper", value: true });
    t = { ...t, lives: { ...t.lives, hearts: 2, hit: 3 } };
    t = e.reduce(t, { type: "helper", value: false });
    // The 1.0 s ending beat, then the result.
    expect([t.phase, t.end, t.lives.hearts, t.beat]).toEqual(["ending", "helper", 0, END_BEAT_TICKS]);
    t = e.step(t, tick, 1);
    expect([t.phase, t.end]).toEqual(["over", "helper"]);
    expect(patrolResult(t)).toMatchObject({ outcome: "game-over", stars: 0, helped: true, end: "helper" });
  });

  it("spaces dives by Helper's interval from the next dive check, switched on or off", () => {
    const e = over(diving),
      every = diving.wave(1).dives!.every,
      [off, on] = [diveTicks(every, false), diveTicks(every, true)];
    expect(on).toBeGreaterThan(off);
    const divers = (x: PatrolState) => x.beetles.filter((b) => b.mode === "tele" || b.mode === "dive").length;
    /** Ticks until the next dive is picked, from a dive clock one tick short of the normal interval. */
    const untilDive = (s: PatrolState, helper: boolean) => {
      let t = e.reduce({ ...s, diveClock: off - 1 }, { type: "helper", value: helper }),
        n = 0;
      const before = divers(t);
      while (divers(t) === before) {
        t = e.step(t, tick, TICK);
        n++;
      }
      return n;
    };
    const fight = ticks(e, e.create(3), ENTRY_TICKS + 10);
    expect(divers(fight)).toBe(0);
    expect(untilDive(fight, false)).toBe(1);
    expect(untilDive(fight, true)).toBe(on - off + 1);
    // Switched back off mid-wait, the normal interval applies at once.
    const waiting = ticks(e, e.reduce({ ...fight, diveClock: off - 1 }, { type: "helper", value: true }), 5);
    expect([divers(waiting), waiting.diveClock]).toEqual([0, off + 4]);
    expect(off + 4).toBeLessThan(on);
    expect(divers(e.step(e.reduce(waiting, { type: "helper", value: false }), tick, TICK))).toBe(1);
  });

  it("updates sway, dive speed and dive spacing on the next tick, and never snaps a telegraph into a dive", () => {
    const e = over(diving);
    let s = ticks(e, e.create(3), ENTRY_TICKS + 10);
    const b = s.beetles[2];
    s = { ...s, beetles: s.beetles.map((x) => (x.id === b.id ? { ...x, mode: "tele" as const, left: 100, total: TELEGRAPH_TICKS, x0: x.x, y0: x.y, side: 1 } : x)) };
    s = { ...s, beetles: s.beetles.map((x) => (x.id === 7 ? { ...x, mode: "dive" as const, left: 0, total: 0, x0: x.x, y0: x.y, side: 1, slope: 0, y: 300 } : x)) };
    const on = e.reduce(s, { type: "helper", value: true }),
      next = e.step(on, tick, TICK);
    expect(next.beetles.find((x) => x.id === b.id)!).toMatchObject({ mode: "tele", left: 99, total: TELEGRAPH_TICKS });
    expect(next.beetles.find((x) => x.id === 7)!.y - 300).toBeCloseTo(diveStep(195, true), 9);
    expect(Math.abs(next.marchX - on.marchX)).toBeCloseTo(swayStep(30, true), 9);
    expect(diveStep(195, true) * TICKS_PER_SECOND).toBeCloseTo(159.9, 9);
    expect(diveStep(130, true) * TICKS_PER_SECOND).toBeCloseTo(106.6, 9);
    // The telegraph runs its remaining time, then dives.
    let t = next,
      n = 1;
    while (t.beetles.find((x) => x.id === b.id)!.mode === "tele") {
      t = e.step(t, tick, TICK);
      n++;
    }
    expect(n).toBe(100);
    // New telegraphs and entries take Helper's longer time; this wave's entry kept its own.
    expect(on.entryTotal).toBe(ENTRY_TICKS);
    let u = t;
    while (!u.beetles.some((x) => x.mode === "tele" && x.left === x.total)) u = e.step(u, tick, TICK);
    expect(u.beetles.find((x) => x.mode === "tele" && x.left === x.total)!.total).toBe(225);
    const w = start(W1(8), 1, false);
    let h = real.reduce(w, { type: "helper", value: true });
    expect(h.entryTotal).toBe(ENTRY_TICKS);
    while (h.wave === 1) h = pilot(real, h, { frame: TICK, maxSeconds: TICK });
    expect(h.entryTotal).toBe(HELPER_ENTRY_TICKS);
  });
});

describe("star goals", () => {
  it("give 1 star for netting every wave, 2 for at most 1 heart lost, 3 for none and 55% aim, with no time limit", () => {
    const level = W1(7),
      e = over(fixedCourse([plainWave([5, 5], { sway: 30, dives: { every: 0.7, speed: 150, max: 1, aimed: false } })], { level }));
    // A slow, careful clear long past today's printed time limit still earns 3.
    const slow = pilot(real, start(level, 1), { pace: 3 });
    expect(slow.phase).toBe("cleared");
    expect(slow.tick / TICKS_PER_SECOND).toBeGreaterThan(todayLevel(level.id).par);
    expect(slow.landed * 100).toBeGreaterThanOrEqual(55 * slow.shots);
    expect(patrolStars(slow)).toBe(3);
    // Aim below 55% with no hearts lost: 2.
    expect(patrolStars({ ...slow, shots: Math.ceil((slow.landed * 100) / 54) })).toBe(2);
    expect(patrolStars({ ...slow, shots: Math.floor((slow.landed * 100) / 55) })).toBe(3);
    // Lose hearts, then clear.
    for (const lost of [1, 2]) {
      let s = ticks(e, e.create(1), 700);
      for (let k = 0; k < lost; k++) {
        s = { ...s, breeze: null, beetles: s.beetles.map((b, i) => (i === 0 ? { ...b, mode: "dive" as const, left: 0, total: 0, x0: 60, y0: 150, side: 1, slope: 0, y: PALM_Y - 0.1 } : b)) };
        s = e.step(s, tick, TICK);
        s = ticks(e, s, 700);
      }
      expect(s.lives.hit).toBe(lost);
      s = pilot(e, s);
      expect(s.phase).toBe("cleared");
      expect(s.lives.hit).toBe(lost);
      expect(patrolStars(s, level)).toBe(lost === 1 ? 2 : 1);
    }
    expect(level.goals).toEqual(["Net every wave · 1 wave", "Lose at most 1 heart", "No hearts lost · 55% aim"]);
    for (const l of patrolLevels) expect(l.goals.join(" ")).not.toMatch(/under|\ds\b/);
  });

  it("are never given in Endless, where Finish keeps the score", () => {
    let s = pilot(real, start("endless", 2), { maxSeconds: 30 });
    expect(s.caught).toBeGreaterThan(20);
    s = real.reduce(s, { type: "finish" });
    const r = patrolResult(s)!;
    expect([s.phase, s.end, r.outcome, r.stars, r.score]).toEqual(["stopped", "finish", "stopped", 0, 40 * s.caught]);
    // Finish does nothing in a level.
    const l = start(W1(1), 1);
    expect(real.reduce(l, { type: "finish" })).toBe(l);
  });
});

describe("World 1", () => {
  // World 1 is the cove; Worlds 2 to 6 have their own rules and proofs.
  const cove = patrolLevels.filter((l) => l.world === "w1");
  const today = (id: string) => todayLevel(id as `w1-${number}`);
  it("keeps its ids and names, with 5..14 beetles, a solo Crown wave on w1-8, 32.0 → 35.5 u/s sway and no dives", () => {
    expect(cove.map((l) => l.id)).toEqual(["w1-1", "w1-2", "w1-3", "w1-4", "w1-5", "w1-6", "w1-7", "w1-8"]);
    expect(cove.map((l) => l.name)).toEqual(cove.map((l) => today(l.id).name));
    const counts = cove.map((l) => courseFor(l, 1).wave(1).slots.length);
    expect(counts).toEqual([5, 5, 5, 8, 10, 12, 14, 14]);
    expect(cove.map((l) => l.waves)).toEqual([1, 1, 1, 1, 1, 1, 1, 2]);
    const crown = courseFor(W1(8), 1).wave(2);
    expect(crown.slots).toEqual([{ col: 0, row: 1, kind: "crown" }]);
    expect(netsOf(crown)).toBe(5);
    const sways = cove.map((l) => courseFor(l, 1).wave(1).sway);
    expect(sways).toEqual([32, 32.5, 33, 33.5, 34, 34.5, 35, 35.5]);
    for (const l of cove) {
      for (let w = 1; w <= l.waves; w++) expect(courseFor(l, 1).wave(w).dives).toBe(null);
      // Beetles fly slower than today.
      expect(courseFor(l, 1).wave(1).sway).toBeLessThan(today(l.id).speed);
      expect(l.aim).toBe(55);
      expect(l.shieldGap).toBe(-1);
    }
  });

  for (const helper of [false, true])
    it(`plays every level start to finish: 3 stars, no hearts lost, no breathers${helper ? " (Helper)" : ""}`, () => {
      for (const l of cove)
        for (const seed of [1, 2, 3]) {
          let breathers = 0,
            states = 0;
          const s = pilot(real, start(l, seed, helper), {
            onState: (x) => {
              states++;
              expect(real.validate(x)).toBe(true);
              if (x.stage === "breather") breathers++;
            },
          });
          expect(s.phase, `${l.id}:${seed}`).toBe("cleared");
          expect(patrolResult(s)).toMatchObject({ cleared: true, outcome: "cleared", stars: 3, helped: helper, end: "cleared" });
          expect(s.lives.hit).toBe(0);
          expect(breathers).toBe(0);
          expect(states).toBeGreaterThan(50);
        }
    });
});

describe("Endless", () => {
  const course = courseFor("endless", 1);
  it("ramps by the spec's formulas to Wave 16 and holds there, with Crown waves of 15 on 6, 12, 18…", () => {
    for (let w = 1; w <= 40; w++) {
      const wave = course.wave(w),
        k = Math.min(12, w - 4),
        crown = w % 6 === 0;
      expect(wave.sway).toBeCloseTo(32 + (23.5 * Math.min(15, w - 1)) / 15, 9);
      const armored = wave.slots.filter((x) => x.kind === "armored").length;
      expect(armored).toBe(w < 5 ? 0 : w < 9 ? 1 : w < 13 ? 2 : 3);
      if (crown) {
        expect(wave.slots.length).toBe(15);
        expect(wave.slots.filter((x) => x.kind === "crown")).toHaveLength(1);
        expect(wave.formation).toBe("crown");
        expect(netsOf(wave)).toBe(w === 6 ? 20 : w === 12 ? 21 : 22);
      } else {
        expect(wave.slots.length).toBe(Math.min(15, 10 + Math.floor((w - 1) / 3)));
        expect(wave.formation).toBe("standard");
      }
      if (w < 4) expect(wave.dives).toBe(null);
      else {
        expect(wave.dives!.speed).toBeCloseTo(130 + (65 * k) / 12, 9);
        expect(wave.dives!.every).toBeCloseTo(3.8 - 0.2 * k, 9);
        expect(wave.dives!.max).toBe(w < 8 ? 1 : w < 13 ? 2 : 3);
        expect(wave.dives!.aimed).toBe(w >= 10);
      }
      // Capped at Wave 16.
      if (w > 16 && !crown) expect([wave.sway, wave.slots.length, netsOf(wave), wave.dives]).toEqual([course.wave(16).sway, 15, 18, course.wave(16).dives]);
    }
    expect([1, 2, 3].map((w) => course.wave(w).slots.length)).toEqual([10, 10, 10]);
    expect(course.wave(16).slots.length).toBe(15);
    expect(netsOf(course.wave(16))).toBe(18);
    expect(endlessDives(16)).toEqual({ every: 3.8 - 0.2 * 12, speed: 195, max: 3, aimed: true });
    expect(endlessDives(40)).toEqual(endlessDives(16));
  });

  it("flies slower than today on every wave", () => {
    for (let w = 1; w <= 30; w++) {
      const before = retiredEndless(w),
        now = course.wave(w);
      expect(now.sway, `wave ${w}`).toBeLessThan(before.speed);
      if (now.dives) expect(now.dives.speed, `wave ${w}`).toBeLessThan(before.diveSpeed);
      // Dives start on Wave 4, as today.
      expect(Boolean(now.dives)).toBe(w >= 4);
    }
  });

  for (const helper of [false, true])
    it(`plays a long run cleanly through Wave 20, then Finish keeps the score${helper ? " (Helper)" : ""}`, () => {
      const crowns = new Set<number>();
      let s = start("endless", 8, helper);
      while (s.wave <= 20 && !ended(s))
        s = pilot(real, s, {
          maxSeconds: 1,
          onState: (x) => {
            expect(real.validate(x)).toBe(true);
            if (x.stage !== "break" && x.beetles.some((b) => course.wave(x.wave).slots[b.id].kind === "crown")) crowns.add(x.wave);
          },
        });
      expect(s.wave).toBe(21);
      expect([...crowns]).toEqual([6, 12, 18]);
      s = real.reduce(s, { type: "finish" });
      expect(patrolResult(s)).toMatchObject({ outcome: "stopped", stars: 0, score: 40 * s.caught, helped: helper, end: "finish" });
    });

  it("rests at cap waves when played at a steady pace, and goes on", () => {
    const e = over(endlessFrom(16, 2));
    let breathers = 0,
      waves = 0;
    pilot(e, e.create(2, true), {
      pace: 0.9,
      waitEntry: true,
      maxSeconds: 120,
      onState: (x) => {
        expect(e.validate(x)).toBe(true);
        if (x.cue === "breather" && x.stage === "breather" && x.wait === 600) breathers++;
        waves = Math.max(waves, x.wave);
      },
    });
    expect(breathers).toBeGreaterThan(0);
    expect(waves).toBeGreaterThan(1);
  });
});

describe("what the view reads", () => {
  it("carries entry arcs, glow, bob, telegraphs, armor pips, the Crown, shields, breeze, breather, helped and the end", () => {
    const e = over(endlessFrom(12));
    const seen = new Set<string>();
    pilot(e, e.create(4, true), {
      pace: 0.7,
      maxSeconds: 120,
      onState: (x) => {
        const v = viewIn(e.course(x), x);
        if (v.beetles.some((b) => b.entering && b.entering.progress > 0 && b.entering.progress < 1)) seen.add("entering");
        if (v.beetles.some((b) => b.bob !== 0)) seen.add("bob");
        if (v.beetles.some((b) => b.telegraph !== null && b.telegraph > 0)) seen.add("telegraph");
        if (v.beetles.some((b) => b.kind === "armored" && b.hp === 1 && b.maxHp === 2)) seen.add("armor pips");
        if (v.beetles.some((b) => b.kind === "crown" && b.maxHp === 5)) seen.add("crown");
        if (v.beetles.some((b) => b.netted !== null)) seen.add("netted");
        if (v.breeze) seen.add(`breeze ${v.breeze.kind}`);
        if (v.helped) seen.add("helped");
        if (v.shields.length === 3) seen.add("shields");
      },
    });
    expect([...seen].sort()).toEqual(["armor pips", "bob", "breeze start", "crown", "entering", "helped", "netted", "shields", "telegraph"].sort());
    const side = start(W1(6), 1);
    expect(view(side).glow).toEqual({ left: true, right: true });
    const done = pilot(real, start(W1(1), 1));
    expect(view(done).end).toBe("cleared");
    expect(patrolEngine.validate(clone(done))).toBe(true);
  });
});
