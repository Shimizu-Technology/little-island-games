/**
 * Power-ups, the clear and ending beats, and the same-frame, Pause and Helper rules around them
 * (PP1.03 / issue #226; spec-palm-patrol: "Power-ups", "A level's clear beat", "End-of-play rule",
 * "Spawn & post-hit protection", "Pausing and Helper mid-round").
 */
import { describe, expect, it } from "vitest";
import { patrolResult, patrolStars, type Bubble, type PatrolInput, type PatrolState } from "../src/arcade/games/palm-patrol/patrol/engine";
import { diveStep } from "../src/arcade/games/palm-patrol/patrol/grove";
import { courseFor, dropOf, fixedCourse, patrolLevels, type Course, type DivePlan, type Slot } from "../src/arcade/games/palm-patrol/patrol/levels";
import {
  BUBBLE_SPEED,
  CATCH_BOTTOM,
  CATCH_TOP,
  CLEAR_BEAT_TICKS,
  ENTRY_TICKS,
  END_BEAT_TICKS,
  PALM_Y,
  RAIL_Y,
  REPAIR_BREEZE_TICKS,
  SHIELD_BUMPS,
  SHIELD_X,
  SHIELD_Y,
  TICKS_PER_SECOND,
  TWIN_TICKS,
} from "../src/arcade/games/palm-patrol/patrol/tuning";
import { viewIn } from "../src/arcade/games/palm-patrol/patrol/view";
import { cuts, ended, FINGER, over, pilot, plainWave, real, replay, start, tick, ticks, TICK, W1 } from "./helpers/patrol";

const endlessFrom = (w: number, seed = 3): Course => {
  const base = courseFor("endless", seed);
  return { ...base, wave: (k: number) => base.wave(k + w - 1) };
};
const pause = { type: "pause" } as const,
  resume = { type: "resume" } as const;
const dives = (d: Partial<DivePlan> = {}): DivePlan => ({ every: 0.5, speed: 195, max: 3, aimed: false, ...d });
/** Endless from its Wave 4: dives and a drop on every wave's third netted beetle. */
const fromFour = over(endlessFrom(4));
/** A level of a five-beetle wave that drops, then a one-beetle last wave: it clears with the bubble still falling. */
const quick = fixedCourse([plainWave([5], { drop: 3 }), plainWave([1])], { level: W1(1) });
const quickLevel = over(quick);
/** One still beetle well left of the middle, so husks fly the whole way up and the wave never ends. */
const aside: Slot[] = [{ col: -2, row: 0, kind: "beetle" }];
const quiet = over(fixedCourse([plainWave([1], { slots: aside, sway: 0, drop: 1 })]));
/** Diving rows that drop, as Endless or as a level, and the same with the middle shield missing. */
const diving = (extra: Parameters<typeof fixedCourse>[1] = {}) => fixedCourse([plainWave([5, 5], { sway: 30, dives: dives(), drop: 3 }), plainWave([5, 5], { sway: 30, dives: dives(), drop: 3 })], extra);

/** Past the entry, nothing diving yet. */
const fight = (e: ReturnType<typeof over>, seed = 1, helper = false) => ({ ...ticks(e, e.create(seed, helper), ENTRY_TICKS), diveClock: 0 });
const bubble = (s: PatrolState, b: Partial<Bubble>): Bubble => ({ kind: "twin", wave: s.wave, x: s.launcher, y: 300, ...b });
/** One beetle diving straight down at (x, y), as a picked beetle would be. */
function diver(s: PatrolState, id: number, x: number, y: number): PatrolState {
  return { ...s, beetles: s.beetles.map((b) => (b.id === id ? { ...b, mode: "dive" as const, x, y, left: 0, total: 0, x0: x, y0: 200, side: 1, slope: 0 } : b)) };
}
/** Ticks until `when` holds, stepping one at a time. */
function until(e: ReturnType<typeof over> | typeof real, s: PatrolState, when: (s: PatrolState) => boolean, max = 20000) {
  let n = 0;
  while (!when(s) && n < max && !ended(s)) {
    s = e.step(s, tick, TICK);
    n++;
  }
  return { s, n };
}
/** Plays a level with a quick pilot until its clear beat starts; also the state the tick before. */
function toClearBeat(seed = 1, helper = false) {
  let beat: PatrolState | null = null,
    before: PatrolState | null = null;
  pilot(quickLevel, quickLevel.create(seed, helper), {
    frame: TICK,
    onState: (x) => {
      if (!beat && x.phase === "clearing") beat = x;
      if (!beat) before = x;
    },
  });
  return [beat as unknown as PatrolState, before as unknown as PatrolState] as const;
}
/** Rows that drop on the third net, with no dives to wear the shields. */
const rows = over(fixedCourse([plainWave([5, 5], { sway: 0, drop: 3 }), plainWave([5])]));

describe("when bubbles drop", () => {
  it("never in World 1", () => {
    for (const l of patrolLevels.filter((x) => x.world === "w1")) {
      for (let w = 1; w <= l.waves; w++) expect(dropOf(courseFor(l, 1), w), l.id).toBeNull();
      for (const seed of [1, 2])
        pilot(real, start(l, seed, seed === 2), {
          frame: TICK * 5,
          onState: (x) => {
            expect(x.bubbles).toEqual([]);
            // Only W1-8's Crown has a clear beat here: its own celebration (tests/patrol-crown-end.test.ts).
            expect([x.twin, x.cue === "drop", x.phase === "clearing" && l.id !== "w1-8"]).toEqual([0, false, false]);
          },
        });
    }
  });

  it("never in Endless Waves 1–3; from Wave 4, exactly one a wave, on its third netted beetle, Leaf Repair if a shield is worn", () => {
    const course = courseFor("endless", 5),
      seen = new Map<number, Bubble["kind"]>();
    for (let w = 1; w <= 20; w++) expect(dropOf(course, w)).toBe(w >= 4 ? 3 : null);
    let prev = start("endless", 5),
      kinds = new Set<string>();
    pilot(real, prev, {
      frame: TICK,
      maxSeconds: 150,
      catchFrom: 420,
      onState: (s) => {
        if (s.wave > 9 || s.tick === prev.tick) return;
        for (const b of s.bubbles)
          if (!seen.has(b.wave)) {
            const wave = course.wave(b.wave),
              netted = (x: PatrolState) => wave.slots.length - x.beetles.filter((y) => y.mode !== "net").length;
            seen.set(b.wave, b.kind);
            // Dropped this tick by the wave's third netted beetle (a Twin Toss pair may net two at once).
            expect(b.wave).toBe(s.wave);
            expect(netted(prev)).toBeLessThan(3);
            expect(netted(s)).toBeGreaterThanOrEqual(3);
            // Leaf Repair while any active shield is below 3 when it drops.
            expect(b.kind).toBe(prev.shields.some((n) => n < 3) ? "repair" : "twin");
            kinds.add(b.kind);
          }
        prev = s;
      },
    });
    expect([...seen.keys()]).toEqual([4, 5, 6, 7, 8, 9]);
    expect(kinds.has("twin")).toBe(true);
  });

  it("never in a level's last wave, whatever its table says", () => {
    const both = fixedCourse([plainWave([5], { drop: 1 }), plainWave([5], { drop: 1 })], { level: W1(1) }),
      e = over(both),
      waves = new Set<number>();
    expect([dropOf(both, 1), dropOf(both, 2)]).toEqual([1, null]);
    const s = pilot(e, e.create(1), { frame: TICK, onState: (x) => x.bubbles.forEach((b) => waves.add(b.wave)) });
    expect([...waves]).toEqual([1]);
    expect(s.phase).toBe("cleared");
  });

  it("drops Leaf Repair when a shield is worn, Twin Toss when they are full", () => {
    const e = rows,
      s = fight(e);
    for (const [shields, kind] of [
      [[3, 3, 3], "twin"],
      [[3, 2, 3], "repair"],
      [[0, 3, 3], "repair"],
    ] as const) {
      // Two beetles already netted; the third drops.
      let t: PatrolState = { ...s, shields: [...shields], beetles: s.beetles.map((b) => (b.id < 2 ? { ...b, hp: 0, mode: "net" as const, left: 100, total: 135 } : b)) };
      t = e.reduce(t, { type: "down", id: FINGER, x: t.beetles.find((b) => b.id === 7)!.x });
      t = until(e, t, (x) => x.bubbles.length > 0, 600).s;
      expect(t.bubbles.map((b) => b.kind)).toEqual([kind]);
    }
  });
});

describe("falling and catching", () => {
  it("falls straight down at 42 u/s: 7.3–10.0 s from the rows to the Islander, 10.4 s from Crown Row 1", () => {
    const s = ticks(quiet, quiet.create(1), ENTRY_TICKS + 10);
    for (const [from, seconds] of [
      [93, 10.05],
      [208, 7.31],
      [77, 10.43],
    ] as const) {
      const { s: at, n } = until(quiet, { ...s, bubbles: [bubble(s, { x: 300, y: from })] }, (x) => x.bubbles[0].y >= RAIL_Y);
      expect(Math.abs(n / TICKS_PER_SECOND - seconds)).toBeLessThan(0.01);
      expect(at.bubbles[0].x).toBe(300);
      // Any second of its fall is exactly 42 u, straight down.
      const later = quiet.step({ ...s, bubbles: [bubble(s, { x: 300, y: from })] }, tick, 1);
      expect(later.bubbles[0].y - from).toBeCloseTo(BUBBLE_SPEED, 9);
      expect(later.bubbles[0].x).toBe(300);
    }
  });

  it("is caught within y 485–540 and 40 u of the launcher, for 0 points, and is gone below 540", () => {
    const s = ticks(quiet, quiet.create(1), ENTRY_TICKS + 10),
      x = s.launcher;
    // Just in reach: caught the tick it reaches the band.
    let t: PatrolState = { ...s, bubbles: [bubble(s, { x: x + 40, y: CATCH_TOP - 0.1 })] };
    const caught = quiet.step(t, tick, TICK);
    expect([caught.bubbles.length, caught.twin, caught.score, caught.cue]).toEqual([0, TWIN_TICKS, s.score, "twin"]);
    // Just out of reach: it falls through the band and is gone.
    t = { ...s, bubbles: [bubble(s, { x: x + 40.5, y: CATCH_TOP - 0.1 })] };
    const missed = until(quiet, t, (y) => y.bubbles.length === 0);
    expect(missed.n).toBe(Math.floor((CATCH_BOTTOM - (CATCH_TOP - 0.1)) / (BUBBLE_SPEED / TICKS_PER_SECOND)) + 1);
    expect([missed.s.twin, missed.s.score]).toEqual([0, s.score]);
    // Sliding under it while it is in the band catches it.
    t = quiet.reduce({ ...s, bubbles: [bubble(s, { x: x + 30, y: 530 })] }, { type: "down", id: FINGER, x: x + 30 });
    expect(quiet.step(t, tick, TICK).twin).toBe(TWIN_TICKS);
  });

  it("keeps falling and stays catchable in a break and a breather, while Twin Toss waits", () => {
    // A break: the first wave netted.
    let brk: PatrolState | null = null;
    pilot(fromFour, fromFour.create(2), {
      frame: TICK,
      maxSeconds: 40,
      onState: (x) => {
        if (!brk && x.stage === "break" && x.phase === "play") brk = x;
      },
    });
    expect(brk).not.toBeNull();
    const b: PatrolState = { ...brk!, twin: 1000, bubbles: [bubble(brk!, { x: 300, y: 400 })] };
    let t = fromFour.step(b, tick, 1);
    expect([t.stage, t.twin]).toEqual(["break", 1000]);
    expect(t.bubbles[0].y).toBeCloseTo(442, 9);
    t = fromFour.step({ ...b, bubbles: [bubble(b, { kind: "twin", x: b.launcher, y: CATCH_TOP - 0.1 })] }, tick, TICK);
    expect([t.stage, t.twin]).toEqual(["break", TWIN_TICKS]);
    // A breather: 15 s of play with nothing netted.
    let s = until(quiet, quiet.create(1), (x) => x.stage === "breather").s;
    s = { ...s, twin: 1000, bubbles: [bubble(s, { x: 300, y: 400 })] };
    t = quiet.step(s, tick, 1);
    expect([t.stage, t.twin]).toEqual(["breather", 1000]);
    expect(t.bubbles[0].y).toBeCloseTo(442, 9);
    t = quiet.step({ ...s, bubbles: [bubble(s, { kind: "repair", x: s.launcher, y: CATCH_TOP - 0.1 })], shields: [3, 1, 3] }, tick, TICK);
    expect([t.stage, t.shields]).toEqual(["breather", [3, 2, 3]]);
  });
});

describe("Twin Toss", () => {
  it("tosses two parallel husks at clamp(launcher, 38, 322) ± 14, inside [24, 336] even at the beach edges", () => {
    const s = { ...ticks(quiet, quiet.create(1), ENTRY_TICKS + 10), twin: 1000 };
    for (const [at, xs] of [
      [28, [24, 52]],
      [332, [308, 336]],
      [180, [166, 194]],
      [40, [26, 54]],
    ] as const) {
      let t = quiet.reduce({ ...s, launcher: at }, { type: "down", id: FINGER, x: at });
      t = quiet.step(t, tick, TICK);
      expect(t.husks.map((h) => h.x)).toEqual(xs);
      expect(t.husks.map((h) => h.volley)).toEqual([s.shots, s.shots]);
      expect(t.shots).toBe(s.shots + 1);
    }
  });

  it("lasts 8.0 s of play, and a second catch starts the 8 s again", () => {
    let s = ticks(quiet, quiet.create(1), ENTRY_TICKS + 10);
    s = quiet.step({ ...s, bubbles: [bubble(s, { y: CATCH_TOP - 0.1 })] }, tick, TICK);
    expect(s.twin).toBe(TWIN_TICKS);
    s = ticks(quiet, s, TWIN_TICKS / 2);
    expect(s.twin).toBe(TWIN_TICKS / 2);
    s = quiet.step({ ...s, bubbles: [bubble(s, { y: CATCH_TOP - 0.1 })] }, tick, TICK);
    expect(s.twin).toBe(TWIN_TICKS);
    s = ticks(quiet, s, TWIN_TICKS - 1);
    expect(s.twin).toBe(1);
    s = ticks(quiet, s, 1);
    expect(s.twin).toBe(0);
    // Back to one husk a volley.
    s = ticks(quiet, quiet.reduce({ ...s, cooldown: 0 }, { type: "down", id: FINGER, x: s.launcher }), 1);
    expect(s.husks.filter((h) => h.volley === s.shots - 1)).toHaveLength(1);
  });

  it("nets two beetles with one volley for 40 points each, and counts that volley's aim once", () => {
    const pair = over(fixedCourse([plainWave([2], { sway: 0 })]));
    let s = { ...ticks(pair, pair.create(1), ENTRY_TICKS + 10), twin: 1000 };
    s = pair.reduce(s, { type: "down", id: FINGER, x: 180 });
    s = pair.step(s, tick, TICK);
    s = pair.reduce(s, { type: "up", id: FINGER });
    s = until(pair, s, (x) => x.husks.length === 0).s;
    expect([s.shots, s.landed, s.caught, s.score]).toEqual([1, 1, 2, 80]);
  });

  it("keeps 0 ≤ landed ≤ shots through long runs with Twin Toss", () => {
    let twins = 0;
    for (const seed of [1, 2, 3]) {
      pilot(fromFour, fromFour.create(seed), {
        frame: TICK * 3,
        maxSeconds: 90,
        catchFrom: 400,
        onState: (x) => {
          expect(x.landed).toBeGreaterThanOrEqual(0);
          expect(x.landed).toBeLessThanOrEqual(x.shots);
          if (x.husks.some((h, i) => x.husks.findIndex((o) => o.volley === h.volley) !== i)) twins++;
        },
      });
    }
    expect(twins).toBeGreaterThan(100);
  });
});

describe("Leaf Repair", () => {
  const catchRepair = (e: ReturnType<typeof over>, s: PatrolState, shields: number[], launcher = s.launcher) =>
    e.step({ ...s, launcher, shields, bubbles: [bubble(s, { kind: "repair", x: launcher, y: CATCH_TOP - 0.1 })] }, tick, TICK);

  it("mends the most damaged active shield by one, an emptied one too, nearest the Islander on a tie", () => {
    const s = ticks(quiet, quiet.create(1), ENTRY_TICKS + 10);
    expect(catchRepair(quiet, s, [2, 0, 3]).shields).toEqual([2, 1, 3]);
    expect(catchRepair(quiet, s, [1, 1, 3], 170).shields).toEqual([1, 2, 3]);
    expect(catchRepair(quiet, s, [1, 1, 3], 60).shields).toEqual([2, 1, 3]);
    expect(catchRepair(quiet, s, [3, 2, 2], 300).shields).toEqual([3, 2, 3]);
    // Mending a shield raises no breeze.
    expect(catchRepair(quiet, s, [3, 2, 3]).breeze?.kind).toBe("start");
  });

  it("never fills a shield gap; with every active shield full it raises a 3.0 s breeze shield", () => {
    const e = over(diving({ shieldGap: 1 })),
      s = fight(e);
    expect(catchRepair(e, s, [3, 0, 2]).shields).toEqual([3, 0, 3]);
    const full = catchRepair(e, { ...s, breeze: null }, [3, 0, 3]);
    expect(full.shields).toEqual([3, 0, 3]);
    expect(full.breeze).toEqual({ kind: "repair", left: REPAIR_BREEZE_TICKS });
    expect(viewIn(e.course(full), full).breeze).toEqual({ kind: "repair", seconds: 3 });
    // Its 3.0 s runs out with the palms clear.
    expect(ticks(e, { ...full, diveClock: 0, beetles: full.beetles.map((b) => ({ ...b })) }, REPAIR_BREEZE_TICKS + 1).breeze).toBe(null);
  });

  it("leaves the gap open on every level of Worlds 5 and 6, whichever shield is missing, and mends the worn ones", () => {
    const gaps = new Set<number>();
    for (const l of patrolLevels.filter((x) => x.world === "w5" || x.world === "w6")) {
      const e = over(courseFor(l, 3)),
        s = { ...e.create(3), breeze: null },
        gap = l.shieldGap as 0 | 1 | 2;
      gaps.add(gap);
      const worn = ([0, 1, 2] as const).map((i) => (i === gap ? 0 : 1));
      // The Islander stands right under the gap, so nearest-shield never explains the choice.
      let t = catchRepair(e, { ...s, shields: worn }, worn, SHIELD_X[gap]);
      expect([t.shields[gap], t.shields.reduce((a, b) => a + b)], l.id).toEqual([0, 3]);
      const full = worn.map((n) => n * SHIELD_BUMPS);
      t = catchRepair(e, s, full, SHIELD_X[gap]);
      expect(t.shields, l.id).toEqual(full);
      expect(t.breeze, l.id).toEqual({ kind: "repair", left: REPAIR_BREEZE_TICKS });
    }
    expect([...gaps].sort()).toEqual([0, 1, 2]);
  });

  it("blows a diver back through the gap lane; it can't dive again until it has settled in its slot", () => {
    const e = over(diving({ shieldGap: 1 }));
    let s = catchRepair(e, { ...fight(e), breeze: null }, [3, 0, 3], 60);
    expect(s.breeze?.kind).toBe("repair");
    // A straight diver in the empty middle lane, below the shield line.
    const id = s.beetles.find((b) => b.mode === "slot")!.id;
    s = diver(s, id, 180, SHIELD_Y + 25);
    s = until(e, s, (x) => x.beetles.find((b) => b.id === id)!.mode !== "dive", 600).s;
    expect([s.cue, s.lives.hit, s.beetles.find((b) => b.id === id)!.mode]).toEqual(["blow", 0, "return"]);
    // While it flies home a dive is always due, yet it is never picked; it settles in its slot first.
    const mode = (x: PatrolState) => x.beetles.find((b) => b.id === id)!.mode;
    let back = s,
      n = 0;
    while (mode(back) === "return" && n++ < 1000) {
      back = e.step({ ...back, diveClock: 10000 }, tick, TICK);
      expect(["return", "slot"]).toContain(mode(back));
    }
    expect(mode(back)).toBe("slot");
  });
});

describe("the same frame", () => {
  const e = over(diving()),
    lvl = over(diving({ level: W1(1) }));
  /** A diver about to reach the palms and a bubble about to reach the band at the Islander, on the same tick. */
  function brink(engine: ReturnType<typeof over>, kind: Bubble["kind"], hit: number) {
    const s = fight(engine),
      id = s.beetles.find((b) => b.mode === "slot")!.id,
      step = diveStep(195, false);
    const t = diver({ ...s, shields: [0, 0, 0], breeze: null, twin: 1000, event: s.event + hit, lives: { ...s.lives, hit, hearts: 3 - hit } }, id, 300, PALM_Y - step / 2);
    return { ...t, launcher: 100, bubbles: [bubble(t, { kind, x: 100, y: CATCH_TOP - 0.05 })] };
  }

  it("a pickup on the tick a heart is lost still counts while hearts remain, and leaves Twin Toss running", () => {
    let s = e.step(brink(e, "repair", 0), tick, TICK);
    expect([s.lives.hit, s.lives.hearts, s.phase]).toEqual([1, 2, "play"]);
    // The repair took effect, and the heart left Twin Toss alone (one tick of play off it).
    expect([s.shields, s.twin, s.bubbles]).toEqual([[1, 0, 0], 999, []]);
    s = e.step(brink(e, "twin", 1), tick, TICK);
    expect([s.lives.hit, s.twin, s.bubbles]).toEqual([2, TWIN_TICKS, []]);
  });

  for (const [name, engine] of [
    ["a level", lvl],
    ["Endless", e],
  ] as const)
    it(`the last heart wins in ${name}: the pickup is ignored, bubbles fade, Twin Toss ends, then a 1.0 s ending beat that ignores everything`, () => {
      // A second bubble still high up fades too.
      const near = brink(engine, "repair", 2),
        at = { ...near, bubbles: [...near.bubbles, bubble(near, { x: 300, y: 200 })] };
      let s = engine.step(at, tick, TICK);
      expect([s.phase, s.end, s.lives.hearts, s.beat, s.twin, s.bubbles, s.shields, s.cue]).toEqual(["ending", "hearts", 0, END_BEAT_TICKS, 0, [], [0, 0, 0], "over"]);
      expect(patrolResult(s)).toBeNull();
      expect(viewIn(engine.course(s), s).beat).toEqual({ kind: "ending", progress: 0, queued: false });
      // Input and pickups do nothing in the beat.
      for (const input of [
        { type: "down", id: FINGER, x: 50 },
        { type: "move", id: FINGER, x: 50 },
        { type: "up", id: FINGER },
        { type: "helper", value: true },
        { type: "finish" },
      ] as PatrolInput[])
        expect(engine.reduce(s, input)).toBe(s);
      const mid = engine.step(s, tick, 0.5);
      expect([mid.phase, mid.tick, mid.beat, mid.husks, mid.beetles]).toEqual(["ending", s.tick, END_BEAT_TICKS / 2, s.husks, s.beetles]);
      s = engine.step(mid, tick, 0.5);
      expect([s.phase, s.end, s.beat]).toEqual(["over", "hearts", 0]);
      expect(patrolResult(s)).toMatchObject({ outcome: "game-over", stars: 0, score: at.score, end: "hearts", helped: false });
      expect(engine.validate(s)).toBe(true);
    });

  it("Endless Finish fades falling bubbles and ends Twin Toss at once; nothing drops after it", () => {
    let s: PatrolState | null = null;
    pilot(fromFour, fromFour.create(4), {
      frame: TICK,
      maxSeconds: 120,
      catchFrom: 380,
      onState: (x) => {
        if (!s && x.phase === "play" && x.twin > 0 && x.bubbles.length > 0) s = x;
      },
    });
    expect(s).not.toBeNull();
    const done = fromFour.reduce(s!, { type: "finish" });
    expect([done.phase, done.end, done.bubbles, done.twin, done.beat]).toEqual(["stopped", "finish", [], 0, 0]);
    expect(patrolResult(done)).toMatchObject({ outcome: "stopped", score: s!.score });
    expect(fromFour.step(done, tick, 5)).toBe(done);
    expect(fromFour.validate(done)).toBe(true);
  });
});

describe("the clear beat", () => {
  it("glides each falling bubble to the Islander over 0.6 s while play input is ignored, then clears with nothing saved", () => {
    const [s] = toClearBeat(1);
    expect(s).toBeTruthy();
    expect([s.phase, s.end, s.beat, s.twin, s.cue]).toEqual(["clearing", "cleared", CLEAR_BEAT_TICKS, 0, "clear"]);
    expect(s.bubbles.length).toBeGreaterThan(0);
    expect(quickLevel.validate(s)).toBe(true);
    const v0 = viewIn(quick, s);
    expect(v0.bubbles[0]).toMatchObject({ x: s.bubbles[0].x, y: s.bubbles[0].y });
    for (const input of [
      { type: "down", id: FINGER, x: 50 },
      { type: "move", id: FINGER, x: 50 },
      { type: "up", id: FINGER },
      { type: "helper", value: true },
    ] as PatrolInput[])
      expect(quickLevel.reduce(s, input)).toBe(s);
    const half = quickLevel.step(s, tick, 0.3),
      v = viewIn(quick, half);
    expect([half.phase, half.shots, half.landed, half.tick]).toEqual(["clearing", s.shots, s.landed, s.tick]);
    expect(v.beat).toEqual({ kind: "clearing", progress: 0.5, queued: false });
    expect(v.bubbles[0].x).toBeCloseTo((s.bubbles[0].x + s.launcher) / 2, 9);
    expect(v.bubbles[0].y).toBeCloseTo((s.bubbles[0].y + RAIL_Y) / 2, 9);
    const done = quickLevel.step(half, tick, 0.3);
    expect([done.phase, done.end, done.bubbles, done.twin, done.shots, done.landed, done.cue]).toEqual(["cleared", "cleared", [], 0, s.shots, s.landed, "pop"]);
    expect(patrolResult(done)).toMatchObject({ outcome: "cleared", stars: patrolStars({ ...s, phase: "cleared" }), helped: false });
    expect(quickLevel.validate(done)).toBe(true);
  });

  it("ends a running Twin Toss when the beat starts", () => {
    const [, before] = toClearBeat(2);
    expect(before.phase).toBe("play");
    // The same last tick, arranged with Twin Toss running.
    const s = quickLevel.step({ ...before, twin: 1000 }, tick, TICK);
    expect([s.phase, s.twin, s.end]).toEqual(["clearing", 0, "cleared"]);
    expect(quickLevel.step(s, tick, 1)).toMatchObject({ phase: "cleared", twin: 0, bubbles: [] });
  });

  it("clears a level at once when no bubble is falling", () => {
    let phases = new Set<string>();
    const s = pilot(quickLevel, quickLevel.create(3), { frame: TICK, catchFrom: 0, onState: (x) => phases.add(x.phase) });
    expect(s.phase).toBe("cleared");
    expect(phases.has("clearing")).toBe(false);
    phases = new Set();
    pilot(real, start(W1(5), 1), { frame: TICK, onState: (x) => phases.add(x.phase) });
    expect(phases.has("clearing")).toBe(false);
  });
});

describe("beats, Pause and Helper", () => {
  it("fixes the result and helped when the clear beat starts: Helper, Pause and return change nothing, and return skips the count", () => {
    const [s] = toClearBeat(1),
      expected = patrolResult({ ...s, phase: "cleared", beat: 0, bubbles: [] });
    let t = quickLevel.reduce(s, { type: "helper", value: true });
    expect(t).toBe(s);
    t = quickLevel.step(t, tick, 0.2);
    const paused = quickLevel.reduce(t, pause);
    expect([paused.phase, paused.back, paused.beat]).toEqual(["paused", "clearing", t.beat]);
    expect(quickLevel.validate(paused)).toBe(true);
    // Frozen, and Helper in the Pause sheet doesn't reach this round.
    expect(quickLevel.step(paused, tick, 3)).toBe(paused);
    expect(quickLevel.reduce(paused, { type: "helper", value: true })).toBe(paused);
    const back = quickLevel.reduce(paused, resume);
    expect([back.phase, back.count, back.beat, back.bubbles, back.helped]).toEqual(["cleared", 0, 0, [], false]);
    expect(patrolResult(back)).toEqual(expected);
  });

  it("freezes the ending beat identically when paused, and returning finishes it with no count", () => {
    const e = over(diving());
    let s = fight(e, 1, true);
    s = { ...s, event: s.event + 3, lives: { ...s.lives, hit: 3, hearts: 2 }, breeze: { kind: "heart", left: 10 } };
    s = e.reduce(s, { type: "helper", value: false });
    expect([s.phase, s.end, s.beat]).toEqual(["ending", "helper", END_BEAT_TICKS]);
    const mid = e.step(s, tick, 0.4),
      paused = e.reduce(mid, pause);
    expect(e.step(paused, tick, 5)).toEqual(paused);
    expect(e.reduce(paused, { type: "helper", value: true })).toBe(paused);
    expect(e.reduce(paused, { type: "finish" })).toBe(paused);
    expect({ ...paused, phase: mid.phase, back: null, carry: mid.carry }).toEqual(mid);
    const back = e.reduce(paused, resume);
    expect([back.phase, back.end, back.count, back.lives.hearts]).toEqual(["over", "helper", 0, 0]);
    expect(e.validate(back)).toBe(true);
  });

  for (const [name, course] of [
    ["a level", diving({ level: W1(1) })],
    ["Endless", diving()],
  ] as const)
    it(`switching Helper off after three hits enters the ending beat in ${name}, clearing bubbles and Twin Toss`, () => {
      const e = over(course);
      let s = fight(e, 1, true);
      s = { ...s, event: s.event + 3, cue: "heart", lives: { ...s.lives, hit: 3, hearts: 2 }, breeze: { kind: "heart", left: 10 }, twin: 500, bubbles: [bubble(s, { y: 300 })] };
      // Played, or from the Pause sheet.
      const played = e.reduce(s, { type: "helper", value: false });
      expect([played.phase, played.end, played.bubbles, played.twin, played.beat, played.helped]).toEqual(["ending", "helper", [], 0, END_BEAT_TICKS, true]);
      expect(patrolResult(e.step(played, tick, 1))).toMatchObject({ outcome: "game-over", stars: 0, helped: true, end: "helper" });
      // From the Pause sheet, the beat is queued: the round is over and locked while the sheet stays up.
      const sheet = e.reduce(e.reduce(s, pause), { type: "helper", value: false });
      expect([sheet.phase, sheet.back, sheet.end, sheet.bubbles, sheet.twin, sheet.beat, sheet.lives.hearts]).toEqual(["paused", "queued", "helper", [], 0, END_BEAT_TICKS, 0]);
      expect(e.validate(sheet)).toBe(true);
      expect(viewIn(course, sheet).beat).toEqual({ kind: "ending", progress: 0, queued: true });
      expect(patrolResult(sheet)).toBeNull();
      // Switching Helper back on can't revive it, and time doesn't run it behind the sheet.
      expect(e.reduce(sheet, { type: "helper", value: true })).toBe(sheet);
      expect(e.reduce(sheet, { type: "finish" })).toBe(sheet);
      expect(e.step(sheet, tick, 5)).toBe(sheet);
      // Closing the sheet plays the full 1.0 s ending beat, with no count, then the result.
      let back = e.reduce(sheet, resume);
      expect([back.phase, back.back, back.beat, back.count, back.cue]).toEqual(["ending", null, END_BEAT_TICKS, 0, "over"]);
      expect(e.validate(back)).toBe(true);
      back = e.step(back, tick, 0.5);
      expect([back.phase, back.beat]).toEqual(["ending", END_BEAT_TICKS / 2]);
      // Paused again once it is running, it finishes at once on return.
      const again = e.reduce(e.reduce(back, pause), resume);
      expect([again.phase, again.end, again.count]).toEqual(["over", "helper", 0]);
      expect(patrolResult(e.step(back, tick, 0.5))).toMatchObject({ outcome: "game-over", stars: 0, helped: true, end: "helper" });
    });

  it("switching Helper on in the ending beat neither revives the round nor marks it helped", () => {
    const e = over(diving({ level: W1(1) }));
    let s = fight(e);
    s = diver({ ...s, shields: [0, 0, 0], breeze: null, lives: { ...s.lives, hit: 2, hearts: 1 } }, 0, 300, PALM_Y - 0.1);
    s = e.step(s, tick, TICK);
    expect(s.phase).toBe("ending");
    expect(e.reduce(s, { type: "helper", value: true })).toBe(s);
    expect(patrolResult(e.step(s, tick, 1))).toMatchObject({ helped: false, end: "hearts", stars: 0 });
  });
});

describe("determinism with power-ups and beats", () => {
  const strip = ({ carry: _c, ...rest }: PatrolState) => rest;
  function recorded(e: ReturnType<typeof over>, s: PatrolState, seconds: number, opts: { pauseIn?: "clearing"; pace?: number } = {}) {
    const record: { tick: number; input: PatrolInput }[] = [];
    let paused = false;
    pilot(e, s, {
      maxSeconds: seconds,
      record,
      pace: opts.pace,
      catchFrom: 400,
      onState: (x) => {
        if (x.cue === "twin" || x.cue === "repair") caught.add(x.cue);
        if (opts.pauseIn && !paused && x.phase === opts.pauseIn) {
          paused = true;
          record.push({ tick: x.tick, input: pause }, { tick: x.tick, input: resume });
        }
      },
    });
    return record;
  }
  const caught = new Set<string>();
  // At a steady pace some divers wear a shield, so Leaf Repair drops as well as Twin Toss.
  const fromEight = over(endlessFrom(8));
  for (const [name, e, seed, seconds, pace] of [
    ["Endless from Wave 8, catching Twin Toss and Leaf Repair", fromEight, 4, 60, 0.9],
    ["a level that ends in a clear beat", quickLevel, 1, 30, undefined],
  ] as const)
    it(`gives the same round however time is cut: ${name}`, () => {
      caught.clear();
      const inputs = recorded(e, e.create(seed), seconds, { pace }),
        last = inputs[inputs.length - 1].tick + 600;
      const runs = Object.entries(cuts).map(([cut, f]) => [cut, replay(e, e.create(seed), inputs, f, last)] as const);
      const [, first] = runs[0];
      expect(first.event).toBeGreaterThan(15);
      // The level ends through its clear beat (the bubbles pop at the Islander); Endless caught power-ups.
      if (e === quickLevel) expect([first.phase, first.cue]).toEqual(["cleared", "pop"]);
      else expect([...caught].sort()).toEqual(["repair", "twin"]);
      for (const [cut, s] of runs) {
        expect(strip(s), cut).toEqual(strip(first));
        expect(e.validate(s), cut).toBe(true);
      }
    });

  it("gives the same result when the clear beat is paused and resumed, however time is cut", () => {
    const inputs = recorded(quickLevel, quickLevel.create(1), 30, { pauseIn: "clearing" });
    expect(inputs.some((x) => x.input.type === "pause")).toBe(true);
    const runs = Object.entries(cuts).map(([cut, f]) => [cut, replay(quickLevel, quickLevel.create(1), inputs, f, inputs[inputs.length - 1].tick + 600)] as const);
    for (const [cut, s] of runs) {
      expect(s.phase, cut).toBe("cleared");
      expect(strip(s), cut).toEqual(strip(runs[0][1]));
    }
  });
});
