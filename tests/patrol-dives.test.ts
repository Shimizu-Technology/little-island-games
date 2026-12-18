/**
 * Dive telegraphs, the one dive-eligibility rule, leaf shields, breeze shields and the one
 * heart-loss rule (PP1.02 / issue #225; spec-palm-patrol: "Dive telegraph & descent arithmetic",
 * "Dive eligibility", "Leaf shields", "One rule for losing a heart", "Spawn & post-hit protection").
 */
import { describe, expect, it } from "vitest";
import type { Beetle, PatrolState } from "../src/arcade/games/palm-patrol/patrol/engine";
import { aimSlope, diveStep, diveX, slotAt } from "../src/arcade/games/palm-patrol/patrol/grove";
import { fixedCourse, type DivePlan } from "../src/arcade/games/palm-patrol/patrol/levels";
import {
  BEETLE_RX,
  BEETLE_RY,
  ENTRY_TICKS,
  FLOOR_TOP,
  HEART_BREEZE_TICKS,
  HELPER_TELEGRAPH_TICKS,
  LOOP,
  PALM_Y,
  RETURN_SPEED,
  SHIELD_Y,
  START_BREEZE_TICKS,
  TELEGRAPH_TICKS,
  TICKS_PER_SECOND,
  ZONE_Y,
} from "../src/arcade/games/palm-patrol/patrol/tuning";
import { clone, ended, FINGER, over, plainWave, tick, ticks, TICK } from "./helpers/patrol";
import { viewIn } from "../src/arcade/games/palm-patrol/patrol/view";

const dives = (d: Partial<DivePlan> = {}): DivePlan => ({ every: 0.5, speed: 195, max: 3, aimed: false, ...d });
const course = (d: Partial<DivePlan> = {}, extra: Parameters<typeof fixedCourse>[1] = {}) => fixedCourse([plainWave([5, 5], { sway: 30, dives: dives(d) })], extra);
/** Past the entry and the start breeze, nothing diving yet. */
function fight(e: ReturnType<typeof over>, helper = false, seed = 1) {
  let s = ticks(e, e.create(seed, helper), ENTRY_TICKS);
  s = { ...s, diveClock: 0 };
  return s;
}
const beetle = (s: PatrolState, id: number) => s.beetles.find((b) => b.id === id)!;
/** Arranges one beetle mid-telegraph or mid-dive, as a picked beetle would be. */
function arrange(s: PatrolState, id: number, b: Partial<Beetle>): PatrolState {
  return { ...s, beetles: s.beetles.map((x) => (x.id === id ? { ...x, left: 0, total: 0, x0: 0, y0: 0, side: 0, slope: 0, ...b } : x)) };
}

describe("dive telegraph", () => {
  for (const helper of [false, true])
    it(`loops up and outward 24 u for ${helper ? "0.75" : "0.60"} s, shootable, before descending${helper ? " (Helper)" : ""}`, () => {
      const e = over(course());
      let s = fight(e, helper),
        seen = 0;
      for (let i = 0; i < 20 * TICKS_PER_SECOND && seen < 6 && !ended(s); i++) {
        const before = s;
        s = e.step(s, tick, TICK);
        const picked = s.beetles.find((b) => b.mode === "tele" && b.left === b.total && before.beetles.find((x) => x.id === b.id)?.mode !== "tele");
        if (!picked) continue;
        seen++;
        // Follow it through its telegraph.
        let t = s,
          n = 0,
          top = picked.y0,
          wide = 0;
        expect(picked.y0).toBeLessThanOrEqual(FLOOR_TOP);
        while (beetle(t, picked.id)?.mode === "tele") {
          t = e.step(t, tick, TICK);
          n++;
          const b = beetle(t, picked.id);
          if (!b || b.mode === "net") break;
          top = Math.min(top, b.y);
          wide = Math.max(wide, (b.x - picked.x0) * picked.side);
        }
        const after = beetle(t, picked.id);
        if (!after || after.mode !== "dive") continue;
        expect(n).toBe(helper ? HELPER_TELEGRAPH_TICKS : TELEGRAPH_TICKS);
        expect(picked.y0 - top).toBeCloseTo(LOOP, 1);
        expect(wide).toBeCloseTo(LOOP, 1);
        // It turns down from where it began.
        expect([after.x, after.y]).toEqual([picked.x0, picked.y0]);
      }
      expect(seen).toBe(6);
    });

  it("can be netted at any point of the telegraph and of the dive", () => {
    const e = over(course());
    const s0 = fight(e);
    for (const [mode, at] of [
      ["tele", 179],
      ["tele", 90],
      ["tele", 2],
      ["dive", 0],
    ] as const) {
      const b = s0.beetles[3];
      let s =
        mode === "tele"
          ? arrange(s0, b.id, { mode: "tele", left: at, total: TELEGRAPH_TICKS, x0: b.x, y0: b.y, side: 1 })
          : arrange(s0, b.id, { mode: "dive", x0: b.x, y0: b.y, side: 1, y: 300 });
      const now = beetle(e.step(s, tick, TICK), b.id);
      // A husk right below it, from a volley already tossed.
      s = { ...s, shots: s.shots + 1, husks: [{ x: now.x, y: now.y + BEETLE_RY + 1, volley: s.shots, landed: false }] };
      s = e.step(s, tick, TICK);
      expect(beetle(s, b.id).mode, `${mode} ${at}`).toBe("net");
      expect(s.caught).toBe(1);
    }
  });

  it("aims a dive at the Islander when its telegraph ends, and never homes after", () => {
    const e = over(course({ aimed: true }));
    let s = fight(e);
    const b = s.beetles[0];
    s = e.reduce(e.reduce(s, { type: "down", id: FINGER, x: s.launcher }), { type: "move", id: FINGER, x: 300 });
    s = { ...arrange(s, b.id, { mode: "tele", left: 1, total: TELEGRAPH_TICKS, x0: b.x, y0: b.y, side: -1 }), diveClock: 0 };
    s = e.step(s, tick, TICK);
    const dive = beetle(s, b.id);
    expect(dive.mode).toBe("dive");
    expect(dive.slope).toBeCloseTo(aimSlope(b.x, b.y, 300), 12);
    expect(dive.slope).toBeGreaterThan(0);
    // The Islander moves away; the dive's line stays as it was locked.
    s = e.reduce(s, { type: "move", id: FINGER, x: 40 });
    for (let i = 0; i < 200 && beetle(s, b.id).mode === "dive"; i++) {
      s = e.step(s, tick, TICK);
      const d = beetle(s, b.id);
      if (d.mode !== "dive") break;
      expect(d.slope).toBe(dive.slope);
      expect(d.x).toBeCloseTo(Math.max(28, Math.min(332, b.x + dive.slope * (d.y - b.y))), 9);
    }
  });

  for (const [speed, helper, shieldsAt, palmsAt] of [
    [195, false, 1.73, 2.1],
    [195, true, 2.13, 2.58],
    [130, false, 2.3, 2.85],
    [130, true, 2.82, 3.49],
  ] as const)
    it(`leaves ${shieldsAt} s to the leaf shields and ${palmsAt} s to the palms from y = 208 at ${speed} u/s${helper ? " with Helper" : ""}`, () => {
      const e = over(course({ speed, max: 1 }));
      let s = { ...fight(e, helper), shields: [0, 0, 0] };
      const b = s.beetles[2],
        telegraph = helper ? HELPER_TELEGRAPH_TICKS : TELEGRAPH_TICKS;
      s = arrange(s, b.id, { mode: "tele", left: telegraph, total: telegraph, x0: 180, y0: FLOOR_TOP, side: 1, x: 180, y: FLOOR_TOP });
      let n = 0,
        toShields = 0;
      while (s.lives.hit === 0) {
        s = e.step(s, tick, TICK);
        n++;
        const d = beetle(s, b.id);
        if (!toShields && d.y + BEETLE_RY >= SHIELD_Y) toShields = n;
      }
      const v = speed * (helper ? 0.82 : 1);
      expect(diveStep(speed, helper) * TICKS_PER_SECOND).toBeCloseTo(v, 9);
      expect(toShields / TICKS_PER_SECOND).toBeGreaterThanOrEqual(telegraph / TICKS_PER_SECOND + (SHIELD_Y - BEETLE_RY - FLOOR_TOP) / v);
      expect(n / TICKS_PER_SECOND).toBeGreaterThanOrEqual(telegraph / TICKS_PER_SECOND + (PALM_Y - FLOOR_TOP) / v);
      expect(toShields / TICKS_PER_SECOND).toBeCloseTo(shieldsAt, 1);
      expect(n / TICKS_PER_SECOND).toBeCloseTo(palmsAt, 1);
      expect(toShields / TICKS_PER_SECOND).toBeGreaterThanOrEqual(shieldsAt - 0.005);
      expect(n / TICKS_PER_SECOND).toBeGreaterThanOrEqual(palmsAt - 0.005);
    });
});

describe("dive eligibility", () => {
  /**
   * Every beetle picked to dive was settled in its own slot when picked: settled the tick before, or
   * arriving there this tick, and its telegraph starts from that slot.
   */
  function onlyFromSlots(e: ReturnType<typeof over>, before: PatrolState, after: PatrolState) {
    const wave = e.course(after).wave(after.wave);
    for (const b of after.beetles)
      if (b.mode === "tele" && b.left === b.total) {
        const was = beetle(before, b.id),
          slot = slotAt(wave, wave.slots[b.id], after.form, after.marchX, after.marchY);
        expect(was.mode === "slot" || was.mode === "return", `beetle ${b.id} was ${was.mode}`).toBe(true);
        expect([b.x0, b.y0]).toEqual([slot.x, slot.y]);
        expect(b.y0).toBeLessThanOrEqual(FLOOR_TOP);
      }
  }

  it("picks only settled beetles, whatever sent others back: shields, breathers and lost hearts", () => {
    const paths = new Set<string>();
    for (const helper of [false, true])
      for (const seed of [1, 2, 3]) {
        const e = over(course({ every: 0.2, max: 3, aimed: seed === 2 }));
        let s = e.create(seed, helper);
        while (!ended(s)) {
          const before = s;
          s = e.step(s, tick, TICK);
          onlyFromSlots(e, before, s);
          if (s.event !== before.event) paths.add(s.cue);
        }
      }
    for (const cue of ["shield", "breather", "heart"]) expect(paths.has(cue), cue).toBe(true);
  });

  /** Follows a beetle sent back until it settles, under heavy dive pressure; it is never picked on the way. */
  function settles(e: ReturnType<typeof over>, s: PatrolState, id: number) {
    expect(beetle(s, id).mode).toBe("return");
    let n = 0;
    while (beetle(s, id).mode === "return") {
      const before = s;
      s = e.step({ ...s, diveClock: 1000 }, tick, TICK);
      onlyFromSlots(e, before, s);
      expect(beetle(s, id).mode === "return" || beetle(s, id).mode === "slot").toBe(true);
      n++;
    }
    const b = beetle(s, id);
    expect(b.y).toBeLessThanOrEqual(FLOOR_TOP);
    return n;
  }

  it("keeps a beetle blown back by the 2.0 s start breeze shield ineligible until it settles (arranged)", () => {
    const e = over(course({ every: 0.05, max: 1 }));
    let s = fight(e);
    expect(s.breeze?.kind).toBe("start");
    const b = s.beetles[1];
    s = arrange(s, b.id, { mode: "dive", x0: b.x, y0: b.y, side: 1, y: PALM_Y - 0.1 });
    s = e.step(s, tick, TICK);
    expect(s.cue).toBe("blow");
    expect(s.lives.hit).toBe(0);
    settles(e, s, b.id);
  });

  it("keeps a beetle blown back by the 1.8 s breeze shield after a lost heart ineligible until it settles (arranged)", () => {
    const e = over(course({ every: 0.05, max: 3 }));
    let s = ticks(e, fight(e), START_BREEZE_TICKS);
    expect(s.breeze).toBe(null);
    const [a, b] = s.beetles;
    s = arrange(s, a.id, { mode: "dive", x0: a.x, y0: a.y, side: 1, y: PALM_Y - 0.1 });
    s = e.step(s, tick, TICK);
    expect(s.lives.hit).toBe(1);
    expect(s.breeze?.kind).toBe("heart");
    s = ticks(e, s, 60);
    s = arrange(s, b.id, { mode: "dive", x0: b.x, y0: b.y, side: 1, y: PALM_Y - 0.1 });
    s = e.step(s, tick, TICK);
    expect(s.breeze?.kind).toBe("heart");
    expect(s.lives.hit).toBe(1);
    settles(e, s, b.id);
  });

  it("keeps a beetle bounced off a leaf shield ineligible until it settles, flying straight back at 260 u/s", () => {
    const e = over(course({ every: 0.05, max: 1 }));
    let s = fight(e);
    const b = s.beetles[2];
    s = arrange(s, b.id, { mode: "dive", x0: 180, y0: b.y, side: 1, x: 180, y: SHIELD_Y - BEETLE_RY - 0.1 });
    s = { ...s, beetles: s.beetles.map((x) => (x.id === b.id ? { ...x, x: 180 + 30 * Math.sin((2 * Math.PI * (x.y - x.y0)) / 240) } : x)) };
    s = e.step(s, tick, TICK);
    expect(s.cue).toBe("shield");
    expect(s.shields).toEqual([3, 2, 3]);
    expect(s.lives.hit).toBe(0);
    // Straight back to its own slot, at 260 u/s.
    const from = beetle(s, b.id),
      next = e.step(s, tick, TICK),
      to = slotAt(e.course(s).wave(1), e.course(s).wave(1).slots[b.id], next.form, next.marchX, next.marchY),
      moved = beetle(next, b.id);
    expect(Math.hypot(moved.x - from.x, moved.y - from.y)).toBeCloseTo(RETURN_SPEED / TICKS_PER_SECOND, 9);
    expect((moved.x - from.x) * (to.y - from.y) - (moved.y - from.y) * (to.x - from.x)).toBeCloseTo(0, 6);
    const n = settles(e, s, b.id);
    expect(n / TICKS_PER_SECOND).toBeGreaterThan(0.9);
    expect(n / TICKS_PER_SECOND).toBeLessThan(1.5);
  });
});

describe("leaf shields", () => {
  it("are three, at y = 450 and x = 72, 180, 288, with 3 bumps, and catch divers for no heart", () => {
    const e = over(course());
    const s0 = fight(e);
    expect(viewIn(e.course(s0), s0).shields.map((x) => [x.x, x.bumps])).toEqual([
      [72, 3],
      [180, 3],
      [288, 3],
    ]);
    for (const [x, shield] of [
      [60, 0],
      [180, 1],
      [300, 2],
    ] as const) {
      let s = arrange(s0, 0, { mode: "dive", x0: x, y0: 150, slope: 0, side: 0, x, y: SHIELD_Y - BEETLE_RY - 0.2 });
      // An S-curve dive needs a side; an aimed one doesn't, so use an aimed wave here.
      const a = over(course({ aimed: true }));
      s = a.step(s, tick, TICK);
      expect(s.shields[shield]).toBe(2);
      expect(s.lives.hit).toBe(0);
      expect(beetle(s, 0).mode).toBe("return");
    }
  });

  it("catch a straight dive the tick its bottom edge reaches the shield line, as before", () => {
    const e = over(course({ aimed: true }));
    let s: PatrolState = { ...fight(e), breeze: null, tick: START_BREEZE_TICKS };
    s = arrange(s, 0, { mode: "dive", x0: 72, y0: 150, x: 72, y: 300 });
    let last = beetle(s, 0);
    while (beetle(s, 0).mode === "dive") {
      last = beetle(s, 0);
      s = e.step(s, tick, TICK);
    }
    expect(beetle(s, 0).mode).toBe("return");
    expect(last.y + BEETLE_RY).toBeLessThan(SHIELD_Y);
    expect(last.y + diveStep(195, false) + BEETLE_RY).toBeGreaterThanOrEqual(SHIELD_Y);
    expect([s.shields, s.lives.hit]).toEqual([[2, 3, 3], 0]);
  });

  it("catch an aimed diagonal dive that reaches a healthy shield only after its bottom edge passes the line", () => {
    // Shield 1 spent; from (280, 150) aimed at x = 95 the bottom edge reaches y = 450 at x ≈ 132.5, just past
    // Shield 0's reach (72 ± 56), and the body then crosses the line well inside it.
    const e = over(course({ aimed: true })),
      slope = (95 - 280) / (PALM_Y - 150),
      reach = 72 + 38 + BEETLE_RX;
    expect(Math.abs(slope)).toBeLessThanOrEqual(0.6);
    expect(diveX(280, 150, slope, 0, SHIELD_Y - BEETLE_RY)).toBeGreaterThan(reach);
    let s: PatrolState = { ...fight(e), shields: [3, 0, 3], breeze: null, tick: START_BREEZE_TICKS };
    s = arrange(s, 0, { mode: "dive", x0: 280, y0: 150, slope, x: diveX(280, 150, slope, 0, 400), y: 400 });
    let last = beetle(s, 0);
    while (beetle(s, 0).mode === "dive" && s.lives.hit === 0) {
      last = beetle(s, 0);
      s = e.step(s, tick, TICK);
    }
    expect(beetle(s, 0).mode).toBe("return");
    expect([s.shields, s.lives.hit]).toEqual([[2, 0, 3], 0]);
    // Caught later than the bottom-edge tick, once inside the reach, while still touching the line.
    expect(last.y + BEETLE_RY).toBeGreaterThan(SHIELD_Y);
    expect(last.x).toBeGreaterThan(reach);
    expect(diveX(280, 150, slope, 0, last.y + diveStep(195, false))).toBeLessThanOrEqual(reach);
  });

  it("let a diver through when spent, or in a shield gap", () => {
    for (const [shields, gap] of [
      [[3, 0, 3], -1],
      [[3, 0, 3], 1],
    ] as const) {
      const e = over(course({ aimed: true }, { shieldGap: gap }));
      let s = fight(e);
      if (gap === 1) expect(s.shields).toEqual([3, 0, 3]);
      s = { ...s, shields: [...shields], breeze: null, tick: Math.max(s.tick, START_BREEZE_TICKS) };
      s = arrange(s, 0, { mode: "dive", x0: 180, y0: 150, x: 180, y: SHIELD_Y - BEETLE_RY - 0.2 });
      let crossed = false;
      while (s.lives.hit === 0) {
        s = e.step(s, tick, TICK);
        if (beetle(s, 0).y + BEETLE_RY > SHIELD_Y + 5) crossed = true;
      }
      expect(crossed).toBe(true);
      expect(s.shields).toEqual([3, 0, 3]);
    }
  });
});

describe("breeze shields and hearts", () => {
  it("start every round with a 2.0 s breeze shield", () => {
    for (const e of [over(course()), over(fixedCourse([plainWave([5])]))]) {
      let s = e.create(1);
      expect(s.breeze).toEqual({ kind: "start", left: START_BREEZE_TICKS });
      let n = 0;
      while (s.breeze) {
        expect(viewIn(e.course(s), s).breeze?.kind).toBe("start");
        s = e.step(s, tick, TICK);
        n++;
      }
      expect(n / TICKS_PER_SECOND).toBe(2);
    }
  });

  it("cost one heart when a beetle crosses y = 500 anywhere, and none for touching the Islander above it", () => {
    const e = over(course({ aimed: true }));
    for (const x of [30, 126, 180, 330]) {
      let s = { ...ticks(e, fight(e), START_BREEZE_TICKS), shields: [0, 0, 0] };
      s = { ...s, launcher: x };
      // Right over the Islander, overlapping it, above the palms: nothing.
      s = arrange(s, 4, { mode: "dive", x0: x, y0: 150, x, y: 470 });
      while (beetle(s, 4).y + diveStep(195, false) < PALM_Y) {
        s = e.step(s, tick, TICK);
        expect(s.lives.hit).toBe(0);
      }
      s = e.step(s, tick, TICK);
      expect(s.lives.hit, `x ${x}`).toBe(1);
      expect(s.cue).toBe("heart");
    }
  });

  it("cost at most one heart for beetles crossing together, and clear the sky", () => {
    const e = over(course({ aimed: true, every: 100 }));
    let s = { ...ticks(e, fight(e), START_BREEZE_TICKS), shields: [0, 0, 0], marchY: 10 };
    for (const id of [0, 4]) s = arrange(s, id, { mode: "dive", x0: 60 + id * 40, y0: 150, x: 60 + id * 40, y: PALM_Y - 0.1 });
    s = arrange(s, 7, { mode: "tele", left: 100, total: TELEGRAPH_TICKS, x0: 150, y0: 150, side: 1 });
    const hearts = s.lives.hearts;
    s = e.step(s, tick, TICK);
    expect(s.lives.hearts).toBe(hearts - 1);
    expect(s.lives.hit).toBe(1);
    expect(s.marchY).toBe(0);
    expect(s.beetles.some((b) => b.mode === "tele" || b.mode === "dive")).toBe(false);
    expect([0, 4, 7].map((id) => beetle(s, id).mode)).toEqual(["return", "return", "return"]);
    expect(s.breeze).toEqual({ kind: "heart", left: HEART_BREEZE_TICKS });
    // Everyone goes back to a slot above the floor.
    while (s.beetles.some((b) => b.mode === "return")) s = e.step(s, tick, TICK);
    expect(s.beetles.every((b) => b.y <= FLOOR_TOP)).toBe(true);
  });

  it("raise 1.8 s of breeze shield after a lost heart, that never runs out while a beetle overlaps the palms", () => {
    const e = over(course({ aimed: true, every: 100 }));
    let s = { ...ticks(e, fight(e), START_BREEZE_TICKS), shields: [0, 0, 0] };
    s = arrange(s, 0, { mode: "dive", x0: 100, y0: 150, x: 100, y: PALM_Y - 0.1 });
    s = e.step(s, tick, TICK);
    expect(s.lives.hit).toBe(1);
    let n = 0;
    const plain = clone(s);
    while (s.breeze) {
      s = e.step(s, tick, TICK);
      n++;
    }
    expect(n / TICKS_PER_SECOND).toBe(1.8);
    // Arranged: as it runs out, a diver is still over the palms; it waits, and blows that beetle back.
    s = { ...plain, breeze: { kind: "heart", left: 1 } };
    s = arrange(s, 9, { mode: "dive", x0: 260, y0: 150, x: 260, y: ZONE_Y + 1 });
    s = e.step(s, tick, TICK);
    expect(s.breeze).toEqual({ kind: "heart", left: 0 });
    while (beetle(s, 9).mode === "dive") {
      expect(s.breeze).not.toBe(null);
      s = e.step(s, tick, TICK);
    }
    expect(s.cue).toBe("blow");
    expect(s.lives.hit).toBe(1);
    while (s.breeze) s = e.step(s, tick, TICK);
    expect(s.beetles.every((b) => b.y < ZONE_Y)).toBe(true);
  });

  for (const helper of [false, true])
    it(`end the round after ${helper ? 5 : 3} hearts, saying why`, () => {
      const e = over(course({ every: 0.2, aimed: true }));
      let s = { ...e.create(1, helper) };
      while (!ended(s)) s = e.step(s, tick, TICK);
      expect(s.phase).toBe("over");
      expect(s.end).toBe("hearts");
      expect(s.lives.hit).toBe(helper ? 5 : 3);
      expect(viewIn(e.course(s), s).end).toBe("hearts");
      expect(e.validate(s)).toBe(true);
    });
});
