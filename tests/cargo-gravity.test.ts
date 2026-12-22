import { describe, expect, it } from "vitest";
import { cargoStep, createCargo3D, spawnRow, type CargoState } from "../src/arcade/games/canoe-cargo/cargo/engine";
import { ENDLESS_TIER_MS, fallMs } from "../src/arcade/games/canoe-cargo/cargo/pace";
import { allLevelIds, worldOf } from "../src/arcade/types";
import { todayLevelRowMs } from "../src/arcade/games/canoe-cargo/cargo/prove";
import { clone, holdOf, land, msUntil, position, press, run } from "./helpers/cargo";

const PLANK = 1,
  MAST = 4;
/** Milliseconds at which each of the first n rows falls, from a fresh spawn. */
function rowTimes(s: CargoState, n: number) {
  const out: number[] = [];
  let t = 0;
  for (let i = 0; i < n; i++) {
    const row = s.row,
      r = msUntil(s, (x) => x.row !== row, 5000);
    t += r.ms;
    out.push(t);
    s = r.state;
  }
  return out;
}

describe("steady gravity", () => {
  it("holds one fall time inside a level, whatever has been sent", () => {
    for (const id of allLevelIds) expect(fallMs(id, 0)).toBe(fallMs(id, 60));
    // Rows fall on the dot of every 950 ms in W1-1.
    expect(rowTimes(position({ piece: { bundle: PLANK, turn: 0 } }), 5)).toEqual([950, 1900, 2850, 3800, 4750]);
    // The same after rows were sent: no ramp inside the level.
    const later = { ...position({ piece: { bundle: PLANK, turn: 0 } }), loads: 6, lines: 3, canoes: 3, score: 600 };
    expect(rowTimes(later, 3)).toEqual([950, 1900, 2850]);
  });

  it("gives every level its own steady fall time, slower than today at every level and capped at 0.300 s", () => {
    const arcade = allLevelIds.filter((id) => worldOf(id) !== "learn");
    const ms = arcade.map((id) => fallMs(id, 0)!);
    expect(ms.slice(0, 8)).toEqual([950, 925, 900, 875, 850, 825, 800, 775]);
    expect([ms[8], ms[15], ms[16], ms[23], ms[24], ms[31], ms[32], ms[39], ms[40], ms[47]]).toEqual([740, 600, 570, 465, 445, 389, 375, 340, 328, 300]);
    ms.forEach((m, i) => i && expect(m).toBeLessThan(ms[i - 1]));
    // Slower than the 2D game, Helper off, as measured before it was retired (cargo/prove.ts).
    for (const [i, id] of arcade.entries()) expect(ms[i]).toBeGreaterThan(todayLevelRowMs(id, false, false));
    expect(Math.min(...ms)).toBe(300);
  });

  it("steps Free Play through seven gentle tiers of ten rows, capped at 0.300 s", () => {
    expect(ENDLESS_TIER_MS).toEqual([800, 700, 600, 500, 420, 350, 300]);
    expect([0, 9, 10, 29, 30, 59, 60, 400].map((lines) => fallMs("endless", lines))).toEqual([800, 800, 700, 600, 500, 350, 300, 300]);
  });

  it("makes Helper fall 1.25 times slower", () => {
    expect(rowTimes(position({ helper: true, piece: { bundle: PLANK, turn: 0 } }), 4)).toEqual([1188, 2375, 3563, 4750]);
    const w68 = position({ level: "w6-8", helper: true, piece: { bundle: PLANK, turn: 0 } });
    expect(rowTimes(w68, 2)).toEqual([375, 750]);
  });

  it("leaves a Number Voyage bundle waiting at the top", () => {
    const s = run(createCargo3D("learn-5", 3), 60000);
    expect([s.row, s.tick, s.clock, s.loads]).toEqual([0, 60000, 0, 0]);
    expect(fallMs("learn-1", 0)).toBeNull();
  });
});

describe("soft drop", () => {
  it("falls at a fixed 20 rows a second, 12.5 with Helper, in every level", () => {
    for (const level of ["w1-1", "w6-8", "endless", "learn-2"] as const) {
      expect(rowTimes(press(position({ level, piece: { bundle: PLANK, turn: 0 } }), { type: "soft", value: true }), 4)).toEqual([50, 100, 150, 200]);
      expect(rowTimes(press(position({ level, helper: true, piece: { bundle: PLANK, turn: 0 } }), { type: "soft", value: true }), 3)).toEqual([80, 160, 240]);
    }
  });

  it("starts the row timer over when switched, so banked time never drops two rows at once", () => {
    const top = position({ piece: { bundle: PLANK, turn: 0 } }).row;
    let s = run(position({ piece: { bundle: PLANK, turn: 0 } }), 940);
    expect(s.row).toBe(top);
    s = press(s, { type: "soft", value: true });
    expect(s.clock).toBe(0);
    s = run(s, 49);
    expect(s.row).toBe(top);
    s = run(s, 1);
    expect(s.row).toBe(top + 1);
    s = run(s, 30);
    s = press(s, { type: "soft", value: false });
    expect(s.clock).toBe(0);
    const r = msUntil(s, (x) => x.row !== top + 1);
    expect(r.ms).toBe(950);
  });

  it("pulls a Number Voyage bundle down only while held", () => {
    let s = press(createCargo3D("learn-1", 3), { type: "soft", value: true });
    s = run(s, 120);
    expect(s.row).toBe(2);
    s = run(press(s, { type: "soft", value: false }), 5000);
    expect(s.row).toBe(2);
  });
});

describe("hard drop", () => {
  it("lands and locks in 0 ms and leaves the wake's cells", () => {
    const s = position({ piece: { bundle: MAST, turn: 1 }, row: 0, col: 1 });
    const dropped = press(s, { type: "drop" });
    expect(dropped.tick).toBe(s.tick);
    expect(dropped.loads).toBe(1);
    expect(dropped.lastDrop).toEqual({ cells: [[0, 3], [1, 3], [2, 3], [3, 3]], distance: 10 });
    for (let r = 10; r < 14; r++) expect(dropped.board[r * 9 + 3]).not.toBeNull();
    // The next bundle appears after the 150 ms breath, its top parcels on row 0.
    expect([dropped.phase, dropped.token]).toEqual(["breath", s.token]);
    const next = land(dropped);
    expect([next.tick - s.tick, next.row, next.token]).toEqual([150, spawnRow(next.piece), s.token + 1]);
  });

  it("leaves no wake when the lock delay locks a bundle", () => {
    const s = run(press(position({ piece: { bundle: MAST, turn: 1 }, col: 1 }), { type: "drop" }), 1);
    const settled = msUntil(s, (x) => x.loads === 2).state;
    expect(settled.lastDrop).toBeNull();
  });
});

describe("the grounded lock delay", () => {
  const onFloor = (helper = false) => position({ helper, piece: { bundle: PLANK, turn: 0 }, row: 12, col: 3 });

  it("locks 0.50 s after touching down, 0.75 s with Helper", () => {
    expect(msUntil(onFloor(), (x) => x.loads === 1).ms).toBe(500);
    expect(msUntil(onFloor(true), (x) => x.loads === 1).ms).toBe(750);
    // Falling onto the floor: the delay counts from the first resting millisecond.
    const falling = position({ piece: { bundle: PLANK, turn: 0 }, row: 11, col: 3 });
    expect(msUntil(falling, (x) => x.loads === 1).ms).toBe(950 + 500);
  });

  it("restarts for at most 15 successful grounded moves; the 16th does not, and the bundle locks 0.50 s after the 15th", () => {
    for (const helper of [false, true]) {
      let s = onFloor(helper);
      for (let i = 1; i <= 15; i++) {
        s = press(run(s, 100), { type: i % 2 ? "left" : "right" });
        expect([s.grounded, s.resets]).toEqual([0, i]);
      }
      const last = s.tick;
      for (let i = 16; i <= 17; i++) {
        s = run(s, 100);
        const before = s.grounded;
        s = press(s, { type: i % 2 ? "left" : "right" });
        expect([s.grounded, s.resets, s.col]).toEqual([before, 15, i % 2 ? 2 : 3]);
      }
      const at = s.tick,
        r = msUntil(s, (x) => x.loads === 1);
      expect(at + r.ms - last).toBe(helper ? 750 : 500);
    }
  });

  it("never restarts on a blocked move", () => {
    let s = run(position({ piece: { bundle: PLANK, turn: 0 }, row: 12, col: 0 }), 200);
    s = press(s, { type: "left" });
    expect([s.grounded, s.resets, s.bump]).toEqual([200, 0, 1]);
  });

  it("restarts when a bundle slides off a ledge into open air, without giving back used restarts", () => {
    // A ledge three high on the left; the plank rests on it and slides off to the right.
    const ledge = holdOf("###......", "###......", "###......");
    let s = run(position({ board: ledge, piece: { bundle: PLANK, turn: 1 }, row: 8, col: 1 }), 300);
    expect([s.grounded, s.resets]).toEqual([300, 0]);
    s = press(s, { type: "right" });
    expect([s.grounded, s.resets, s.row]).toEqual([0, 1, 8]);
    s = msUntil(s, (x) => x.row !== 8).state;
    expect([s.grounded, s.resets]).toEqual([0, 1]);
  });

  it("keeps the spent delay in open air once all 15 restarts are used, so a ledge cannot stall a lock", () => {
    const ledge = holdOf("###......", "###......", "###......");
    let s = position({ board: ledge, piece: { bundle: PLANK, turn: 1 }, row: 8, col: -1 });
    for (let i = 0; i < 15; i++) s = press(run(s, 10), { type: i % 2 ? "left" : "right" });
    expect(s.resets).toBe(15);
    s = run(s, 200);
    expect(s.grounded).toBe(200);
    s = press(s, { type: "right" }, { type: "right" });
    expect(s.grounded).toBe(200);
    // It falls three rows in open air, then locks once 300 more resting milliseconds make 500.
    const r = msUntil(s, (x) => x.loads === 1);
    expect(r.ms).toBe(3 * 950 + 300);
  });

  it("always locks in bounded time however a child slides back and forth", () => {
    const ledge = holdOf("###......", "###......", "###......");
    let s = position({ board: ledge, piece: { bundle: PLANK, turn: 1 }, row: 8, col: 0 });
    let ms = 0;
    for (; s.loads === 0 && ms < 60000; ms += 20) {
      s = run(s, 20);
      s = press(s, { type: Math.floor(ms / 60) % 2 ? "left" : "right" }, { type: "rotate" });
    }
    expect(s.loads).toBe(1);
    expect(ms).toBeLessThan(16 * 500 + 14 * 950);
  });

  it("does not care how the time was cut up", () => {
    const a = msUntil(onFloor(), (x) => x.loads === 1).state;
    let b = clone(onFloor());
    for (let i = 0; i < 30; i++) b = cargoStep(b, { type: "tick" }, 1 / 60);
    expect(b.loads).toBe(1);
    expect({ ...b, tick: 0, carry: 0 }).toEqual({ ...a, tick: 0, carry: 0 });
  });
});

describe("switching Helper mid-round", () => {
  it("restarts the row timer at the new speed and marks the round helped for good", () => {
    const start = position({ piece: { bundle: PLANK, turn: 0 } });
    let s = run(start, 900);
    expect([s.row, s.helped]).toEqual([start.row, false]);
    s = press(s, { type: "helper", value: true });
    expect([s.helper, s.helped, s.clock]).toEqual([true, true, 0]);
    expect(rowTimes(s, 2)).toEqual([1188, 2375]);
    s = press(s, { type: "helper", value: false });
    expect([s.helper, s.helped, s.clock]).toEqual([false, true, 0]);
    expect(rowTimes(s, 1)).toEqual([950]);
    expect(press(s, { type: "helper", value: false })).toBe(s);
  });

  it("applies the shorter lock delay by the next tick when Helper goes off mid-delay", () => {
    let s = run(position({ helper: true, piece: { bundle: PLANK, turn: 0 }, row: 12, col: 3 }), 600);
    expect([s.grounded, s.loads]).toEqual([600, 0]);
    s = press(s, { type: "helper", value: false });
    expect(s.grounded).toBe(499);
    expect(run(s, 1).loads).toBe(1);
    // Turning Helper on keeps the delay already spent.
    const on = press(run(position({ piece: { bundle: PLANK, turn: 0 }, row: 12, col: 3 }), 300), { type: "helper", value: true });
    expect(on.grounded).toBe(300);
    expect(msUntil(on, (x) => x.loads === 1).ms).toBe(450);
  });
});
