/**
 * Swoop-in entries, breathing formations above the capped floor, step-down, AR-05 breathers and
 * wave breaks (PP1.02 / issue #225; spec-palm-patrol: "Formations, swoop-in entries, capped floor,
 * Crown spacing and dives", "Wave & level duration arithmetic").
 */
import { describe, expect, it } from "vitest";
import type { PatrolState } from "../src/arcade/games/palm-patrol/patrol/engine";
import { bobAt, pitchAt, rxOf, ryOf, slotAt, streamsOf, swayStep } from "../src/arcade/games/palm-patrol/patrol/grove";
import { courseFor, crownGrid, fixedCourse, patrolLevels, soloCrown, type Course, type PatrolWave } from "../src/arcade/games/palm-patrol/patrol/levels";
import {
  BOB,
  BREAK_TICKS,
  BREATH_TICKS,
  BREATHER_TICKS,
  BURST_TICKS,
  EDGE_HI,
  EDGE_LO,
  ENTRY_TICKS,
  FLOOR,
  FLOOR_TOP,
  HELPER_ENTRY_TICKS,
  TICKS_PER_SECOND,
} from "../src/arcade/games/palm-patrol/patrol/tuning";
import { BREATHER_NOTICE, CROWN_NOTICE } from "../src/arcade/games/palm-patrol/patrol/view";
import { FINGER, over, pilot, plainWave, real, start, tick, ticks, TICK, view, W1 } from "./helpers/patrol";

/** Endless from a later wave, so its first wave is the one asked for. */
const endlessFrom = (w: number, seed = 3): Course => {
  const base = courseFor("endless", seed);
  return { ...base, wave: (k: number) => base.wave(k + w - 1) };
};

/** Two settled beetles' boxes overlap. */
function overlapping(wave: PatrolWave, s: PatrolState) {
  const settled = s.beetles.filter((b) => b.mode === "slot");
  for (let i = 0; i < settled.length; i++)
    for (let j = i + 1; j < settled.length; j++) {
      const a = settled[i],
        b = settled[j],
        ka = wave.slots[a.id].kind,
        kb = wave.slots[b.id].kind;
      if (Math.abs(a.x - b.x) < rxOf(ka) + rxOf(kb) && Math.abs(a.y - b.y) < ryOf(ka) + ryOf(kb)) return [a.id, b.id];
    }
  return null;
}
/** Every settled beetle is inside the margins and on or above the floor. */
function outside(wave: PatrolWave, s: PatrolState) {
  return s.beetles.find((b) => {
    if (b.mode !== "slot") return false;
    const k = wave.slots[b.id].kind;
    return b.x - rxOf(k) < EDGE_LO - 1e-9 || b.x + rxOf(k) > EDGE_HI + 1e-9 || b.y > FLOOR_TOP + 1e-9 || b.y - ryOf(k) < 0;
  });
}

describe("swoop-in entries", () => {
  it("swoop in over 1.5 s (1.8 s with Helper), and the burst clock starts as the entry does", () => {
    for (const helper of [false, true]) {
      let s = start(W1(4), 1, helper),
        n = 0;
      expect(s.stage).toBe("entry");
      while (s.stage === "entry") {
        expect(s.burst).toBe(s.entry);
        s = real.step(s, tick, TICK);
        n++;
      }
      expect(n).toBe(helper ? HELPER_ENTRY_TICKS : ENTRY_TICKS);
      expect(n / TICKS_PER_SECOND).toBe(helper ? 1.8 : 1.5);
      expect(s.burst).toBe(n);
      expect(s.beetles.every((b) => b.mode === "slot")).toBe(true);
    }
  });

  it("come along 1 or 2 curving paths", () => {
    for (const [name, course, paths] of [
      ["w1-1", courseFor(W1(1), 1), 1],
      ["w1-5", courseFor(W1(5), 1), 2],
      ["w1-6", courseFor(W1(6), 1), 2],
      ["Endless 2", endlessFrom(2), 1],
      ["Endless 6 Crown", endlessFrom(6), 2],
    ] as const) {
      const e = over(course);
      let s = e.create(1);
      const tracks = new Map<number, { x: number; y: number }[]>();
      while (s.stage === "entry") {
        for (const b of s.beetles) tracks.set(b.id, [...(tracks.get(b.id) ?? []), { x: b.x, y: b.y }]);
        s = e.step(s, tick, TICK);
      }
      expect(new Set(streamsOf(course.wave(1)).map((st) => st.side)).size, name).toBe(paths);
      // Each beetle's track bends well away from the straight line between its ends.
      for (const [id, track] of tracks) {
        const a = track[0],
          b = track[track.length - 1],
          len = Math.hypot(b.x - a.x, b.y - a.y),
          bend = Math.max(...track.map((p) => Math.abs((b.x - a.x) * (a.y - p.y) - (a.x - p.x) * (b.y - a.y)) / len));
        expect(bend, `${name} beetle ${id}`).toBeGreaterThan(8);
      }
    }
  });

  it("glows on the side canopy for 0.5 s before side arcs come in, and never for top arcs", () => {
    for (const helper of [false, true]) {
      let s = start(W1(6), 2, helper);
      const startAt = new Map(s.beetles.map((b) => [b.id, b.x])),
        glowing: number[] = [];
      while (s.stage === "entry") {
        const v = view(s);
        if (v.glow.left && v.glow.right) glowing.push(s.entry);
        if (v.glow.left) for (const b of s.beetles) expect(b.x).toBe(startAt.get(b.id));
        s = real.step(s, tick, TICK);
      }
      expect(glowing.length / TICKS_PER_SECOND).toBeGreaterThanOrEqual(0.5);
      expect(glowing.length).toBe(helper ? 180 : 150);
      expect(glowing).toEqual(glowing.map((_, i) => i));
    }
    let s = start(W1(5), 2);
    while (s.stage === "entry") {
      expect(view(s).glow).toEqual({ left: false, right: false });
      s = real.step(s, tick, TICK);
    }
  });

  it("can be netted mid-entry", () => {
    let netsInEntry = 0;
    const s = pilot(real, start(W1(7), 4), {
      onState: (x) => {
        if (x.stage === "entry" && x.cue === "net") netsInEntry++;
      },
    });
    expect(s.phase).toBe("cleared");
    expect(netsInEntry).toBeGreaterThan(0);
  });

  it("never dives or descends during the entry, even in a diving wave", () => {
    for (const w of [4, 10, 12, 16]) {
      const course = endlessFrom(w),
        e = over(course);
      let s = e.create(5);
      expect(course.wave(1).dives).not.toBe(null);
      while (s.stage === "entry") {
        expect(s.marchX).toBe(0);
        expect(s.marchY).toBe(0);
        expect(s.diveClock).toBe(0);
        for (const b of s.beetles) {
          expect(b.mode).toBe("enter");
          expect(b.y).toBeLessThanOrEqual(FLOOR_TOP);
        }
        s = e.step(s, tick, TICK);
      }
    }
  });
});

describe("settled formations", () => {
  it("use the standard and Crown measurements", () => {
    const standard = plainWave([5, 5, 5]),
      crown: PatrolWave = { ...plainWave([]), formation: "crown", slots: crownGrid(3) };
    // Base rows and columns, at the breath's middle with no sway or step-down.
    expect([0, 1, 2].map((row) => slotAt(standard, { col: 0, row: row as 0, kind: "beetle" }, 0, 0, 0).y).map(Math.round)).toEqual([93, 149, 205]);
    expect([0, 1, 2].map((row) => slotAt(crown, { col: 1, row: row as 0, kind: "beetle" }, 0, 0, 0).y).map(Math.round)).toEqual([77, 141, 205]);
    expect(pitchAt(standard, 0)).toBe(52);
    expect(pitchAt(crown, 0)).toBe(56);
    // Breathing: ±12% (Crown ±10%) over a 5.85 s period, 0.171 Hz.
    const breath = (w: PatrolWave) => Array.from({ length: BREATH_TICKS }, (_, t) => pitchAt(w, t));
    expect(Math.max(...breath(standard))).toBeCloseTo(52 * 1.12, 4);
    expect(Math.min(...breath(standard))).toBeCloseTo(52 * 0.88, 4);
    expect(Math.max(...breath(crown))).toBeCloseTo(56 * 1.1, 4);
    expect(Math.min(...breath(crown))).toBeCloseTo(56 * 0.9, 4);
    expect(BREATH_TICKS / TICKS_PER_SECOND).toBe(5.85);
    expect(pitchAt(standard, BREATH_TICKS)).toBeCloseTo(52, 9);
    expect(1 / 5.85).toBeCloseTo(0.171, 3);
    // Bob ±3 u, neighbours in opposite phase.
    const bobs = Array.from({ length: BREATH_TICKS }, (_, t) => bobAt({ col: 0, row: 0, kind: "beetle" }, t));
    expect(Math.max(...bobs)).toBeCloseTo(BOB, 3);
    expect(Math.min(...bobs)).toBeCloseTo(-BOB, 3);
    expect(bobAt({ col: 0, row: 1, kind: "beetle" }, 100)).toBeCloseTo(-bobAt({ col: 0, row: 0, kind: "beetle" }, 100), 9);
    // The Crown is 54 × 63 u and a beetle 36 × 42 u.
    expect([rxOf("crown") * 2, ryOf("crown") * 2, rxOf("beetle") * 2, ryOf("armored") * 2]).toEqual([54, 63, 36, 42]);
  });

  /** Plays a wave without tossing for `seconds` and checks every settled beetle every tick. */
  function watch(course: Course, seconds: number, helper = false) {
    const e = over(course),
      wave = course.wave(1);
    let s = e.create(7, helper),
      checked = 0;
    for (let i = 0; i < seconds * TICKS_PER_SECOND && s.phase === "play" && s.wave === 1; i++) {
      s = e.step(s, tick, TICK);
      expect(overlapping(wave, s), `tick ${s.tick}`).toBe(null);
      expect(outside(wave, s), `tick ${s.tick}`).toBe(undefined);
      checked += s.beetles.filter((b) => b.mode === "slot").length;
    }
    return { s, checked };
  }

  const shapes: [string, Course][] = [
    ...patrolLevels.map((l) => [l.id, courseFor(l, 1)] as [string, Course]),
    ["w1-8 Crown wave", fixedCourse([{ ...plainWave([]), formation: "crown", slots: soloCrown, sway: 35.5 }])],
    ["Endless 1", endlessFrom(1)],
    ["Endless 6 Crown", endlessFrom(6)],
    ["Endless 12 Crown", endlessFrom(12)],
    ["Endless 16", endlessFrom(16)],
    ["Endless 18 Crown", endlessFrom(18)],
  ];
  for (const [name, course] of shapes)
    it(`never leave the margins or overlap across full breathing cycles, or after regrouping: ${name}`, () => {
      // Two full breaths and more, through the 15 s breather and back.
      const { s, checked } = watch(course, 20);
      expect(checked).toBeGreaterThan(1000);
      // In a diving wave nobody tosses back, so the hearts may run out before the breather; that ends the watch early and fairly.
      if (course.wave(1).dives && s.tick <= BURST_TICKS) expect(["ending", "over"]).toContain(s.phase);
      else expect(s.tick).toBeGreaterThan(BURST_TICKS);
    });

  it("hold every settled beetle at y ≤ 208 in a diving wave too, with Helper on and off", () => {
    for (const helper of [false, true]) watch(endlessFrom(16), 14, helper);
  });
});

describe("step-down", () => {
  /** A fast sway reaches the floor within one burst. */
  const fast = (counts: number[], stepDown: number) => fixedCourse([plainWave(counts, { sway: 200, stepDown })]);
  for (const [counts, floor, step] of [
    [[5], 112, 14],
    [[5], 112, 10],
    [[5, 5], 56, 14],
    [[5, 5], 56, 10],
    [[5, 5, 5], 0, 12],
  ] as const)
    it(`steps ${step} u a reversal and stops at the floor: ${counts.length} row(s), floor ${floor} u`, () => {
      const e = over(fast([...counts], step));
      let s = ticks(e, e.create(1), ENTRY_TICKS),
        reversals = 0;
      const steps: number[] = [];
      while (s.stage === "fight") {
        const dir = s.marchDir,
          y = s.marchY;
        s = e.step(s, tick, TICK);
        if (s.marchDir !== dir) {
          reversals++;
          steps.push(s.marchY - y);
        }
        expect(s.marchY).toBeLessThanOrEqual(floor);
        // The lowest living row's base never passes y = 205.
        expect(Math.max(...s.beetles.map((b) => [93, 149, 205][e.course(s).wave(1).slots[b.id].row])) + s.marchY).toBeLessThanOrEqual(FLOOR);
      }
      expect(s.stage).toBe("breather");
      expect(reversals).toBeGreaterThan(Math.ceil(floor / step) + 2);
      // Whole steps, then one clamped step, then none on further reversals.
      const full = Math.floor(floor / step);
      expect(steps.slice(0, full)).toEqual(Array(full).fill(step));
      expect(steps.reduce((a, b) => a + b, 0)).toBeCloseTo(floor, 9);
      expect(steps.slice(Math.ceil(floor / step))).toEqual(steps.slice(Math.ceil(floor / step)).map(() => 0));
    });

  it("steps 10–14 u everywhere", () => {
    for (const l of patrolLevels) for (const w of [1, 2].slice(0, l.waves)) expect(courseFor(l, 1).wave(w).stepDown).toBeGreaterThanOrEqual(10);
    for (let w = 1; w <= 40; w++) {
      const step = courseFor("endless", 1).wave(w).stepDown;
      expect(step).toBeGreaterThanOrEqual(10);
      expect(step).toBeLessThanOrEqual(14);
    }
  });

  it("never speeds up as beetles thin out", () => {
    for (const id of [5, 7]) {
      let fights = 0;
      // Hold a toss under the middle while beetles are netted: each tick sways the level's steady speed.
      let t = ticks(real, start(W1(id), 9), ENTRY_TICKS);
      const step = swayStep(courseFor(W1(id), 9).wave(1).sway, false);
      t = real.reduce(t, { type: "down", id: FINGER, x: 180 });
      while (t.stage === "fight" && t.phase === "play") {
        const before = t;
        t = real.step(t, tick, TICK);
        if (t.marchDir === before.marchDir && t.stage === "fight") {
          expect(Math.abs(t.marchX - before.marchX)).toBeCloseTo(step, 9);
          fights++;
        }
      }
      expect(fights).toBeGreaterThan(100);
    }
  });

  it("goes back to the start height in a breather and after a lost heart", () => {
    // Breather.
    const e = over(fixedCourse([plainWave([5], { sway: 200, stepDown: 14 })]));
    let s = ticks(e, e.create(1), ENTRY_TICKS + 600);
    expect(s.marchY).toBeGreaterThan(0);
    while (s.stage === "fight") s = e.step(s, tick, TICK);
    expect(s.stage).toBe("breather");
    expect(s.marchY).toBe(0);
    // Lost heart: an idle round in a fast-diving wave.
    const d = over(fixedCourse([plainWave([5], { sway: 200, stepDown: 14, dives: { every: 0.3, speed: 195, max: 3, aimed: true } })]));
    let h = d.create(2),
      seen = 0;
    while (h.lives.hit === 0) {
      const before = h;
      h = d.step(h, tick, TICK);
      if (h.lives.hit > before.lives.hit) {
        expect(before.marchY).toBeGreaterThan(0);
        expect(h.marchY).toBe(0);
        seen++;
      }
    }
    expect(seen).toBe(1);
  });
});

describe("breathers and breaks", () => {
  it("opens a 2 s breather after 15 s of play (entry included) and resumes with burst 0", () => {
    let s = start(W1(5), 1),
      opened = -1;
    while (s.stage !== "breather") s = real.step(s, tick, TICK);
    opened = s.tick;
    expect(opened).toBe(BURST_TICKS);
    expect(opened / TICKS_PER_SECOND).toBe(15);
    expect(view(s).breather).toBe(true);
    expect(view(s).notice).toBe(BREATHER_NOTICE);
    // Holding a finger tosses nothing while the beetles rest.
    s = real.reduce(s, { type: "down", id: FINGER, x: 180 });
    const shots = s.shots;
    let rest = 0;
    while (s.stage === "breather") {
      s = real.step(s, tick, TICK);
      rest++;
      expect(s.marchY).toBe(0);
    }
    expect(s.shots).toBe(shots);
    expect(rest).toBe(BREATHER_TICKS);
    expect(s.stage).toBe("fight");
    expect(s.burst).toBe(0);
    expect(s.cue === "resume" || s.cue === "toss").toBe(true);
    // And play goes on for another 15 s before the next one.
    let more = 0;
    while (s.stage === "fight") {
      s = real.step(s, tick, TICK);
      more++;
    }
    expect(more).toBe(BURST_TICKS);
  });

  it("regroups divers into their slots, pauses dives and tosses, and lets thrown husks land", () => {
    const wave = plainWave([3, 3], { sway: 0, dives: { every: 0.4, speed: 150, max: 3, aimed: false } }),
      e = over(fixedCourse([wave]));
    let s = e.create(3);
    // Toss steadily from the far left, where no beetle flies.
    s = ticks(e, s, BURST_TICKS - 100);
    s = e.reduce(e.reduce(s, { type: "down", id: FINGER, x: s.launcher }), { type: "move", id: FINGER, x: 28 });
    while (s.stage === "fight") s = e.step(s, tick, TICK);
    expect(s.husks.length).toBeGreaterThan(0);
    const husks = s.husks.map((h) => h.volley),
      shots = s.shots;
    expect(s.beetles.some((b) => b.mode === "return")).toBe(true);
    let climbed = false;
    while (s.stage === "breather") {
      s = e.step(s, tick, TICK);
      expect(s.beetles.some((b) => b.mode === "tele" || b.mode === "dive")).toBe(false);
      expect(s.shots).toBe(shots);
      if (s.husks.some((h) => husks.includes(h.volley))) climbed = true;
    }
    expect(climbed).toBe(true);
    // Everyone has settled back in a slot, above the floor, with no overlap.
    while (s.beetles.some((b) => b.mode === "return")) s = e.step(s, tick, TICK);
    expect(s.beetles.every((b) => b.mode === "net" || b.y <= FLOOR_TOP)).toBe(true);
    expect(overlapping(wave, s)).toBe(null);
  });

  it("can net with a husk already in flight when the breather opens", () => {
    const e = over(fixedCourse([plainWave([1], { sway: 0 })]));
    let s = ticks(e, e.create(1), BURST_TICKS - 70);
    // Lined up under the one beetle, a volley goes just before the rest.
    s = e.reduce(s, { type: "down", id: FINGER, x: s.beetles[0].x });
    s = e.step(s, tick, TICK);
    s = e.reduce(s, { type: "up", id: FINGER });
    expect(s.shots).toBe(1);
    while (s.stage === "fight") s = e.step(s, tick, TICK);
    expect(s.stage).toBe("breather");
    expect(s.caught).toBe(0);
    while (s.caught === 0) s = e.step(s, tick, TICK);
    expect(s.stage === "break" || s.phase === "cleared" || s.stage === "breather").toBe(true);
  });

  it("runs 2 s between waves, with the Crown banner before a Crown wave", () => {
    for (const [name, make, crownWave] of [
      ["w1-8", () => start(W1(8), 1), 2],
      ["Endless", () => start("endless", 1), 6],
    ] as const) {
      let s = make();
      const banners = new Set<number>();
      while (s.wave < crownWave && s.phase === "play") {
        s = pilot(real, s, { frame: TICK, maxSeconds: TICK });
        if (s.stage !== "break") continue;
        // The break holds for exactly 2 s.
        const wave = s.wave;
        let n = 0;
        while (s.stage === "break") {
          if (view(s).crownBanner) {
            expect(view(s).notice).toBe(CROWN_NOTICE);
            banners.add(wave + 1);
          } else expect(view(s).notice).toBe(null);
          s = real.step(s, tick, TICK);
          n++;
        }
        expect(n, `${name} after wave ${wave}`).toBe(BREAK_TICKS);
        expect(s.stage).toBe("entry");
        expect(s.wave).toBe(wave + 1);
      }
      expect(s.wave).toBe(crownWave);
      expect([...banners]).toEqual([crownWave]);
    }
  });
});
