import { describe, expect, it } from "vitest";
import { cargoReduce, createCargo3D, validCargo3D, type CargoInput, type CargoState } from "../src/arcade/games/canoe-cargo/cargo/engine";
import { COUNT_MS, END_MS, RESCUE_MS } from "../src/arcade/games/canoe-cargo/cargo/tuning";
import { dropUpright, holdOf, position, press, run } from "./helpers/cargo";

const MAST = 4;
const PLAY: CargoInput[] = [{ type: "left" }, { type: "right" }, { type: "rotate" }, { type: "drop" }, { type: "hold" }, { type: "soft", value: true }];
const overflow = (rescues = 0) => {
  const s = position({ board: holdOf(...Array(12).fill("...#.....")), piece: { bundle: MAST, turn: 1 }, row: -2, col: 1 });
  return press({ ...s, rescues, hearts: s.hearts - rescues }, { type: "drop" });
};
/** w1-1 with three canoes sailed, one bundle from its target. */
const nearTarget = () => ({ ...position({ board: holdOf("########.") }), loads: 3, lines: 3, canoes: 3, bestRows: 1, score: 315, lastPoints: 5, token: 4 });

/** A position at every point a child could pause, with what Pause does when they come back. */
const moments: [string, () => CargoState, "count" | "straight"][] = [
  ["falling", () => run(createCargo3D("w1-1", 5), 1300), "count"],
  ["resting on the lock delay", () => run(position({ piece: { bundle: 1, turn: 0 }, row: 12, col: 3 }), 230), "count"],
  ["in the breath", () => run(press(createCargo3D("w1-1", 5), { type: "drop" }), 60), "count"],
  ["in the clear beat", () => run(dropUpright(position({ board: holdOf("########.") }), 0, 8), 200), "count"],
  ["in a rescue", () => run(overflow(), 300), "straight"],
  ["waiting after a rescue", () => run(overflow(), RESCUE_MS), "straight"],
  ["in the loss settle", () => run(overflow(2), 400), "straight"],
  ["in the sail-out", () => run(dropUpright(nearTarget(), 0, 8), 400), "straight"],
];
const same = (a: CargoState, b: CargoState) => expect({ ...a, carry: 0 }).toEqual({ ...b, carry: 0 });

describe("Pause", () => {
  it.each(moments)("freezes every timer and the bundle exactly when %s", (_, make) => {
    const s = make(),
      paused = press(s, { type: "pause" });
    expect(validCargo3D(s)).toBe(true);
    expect(paused).toEqual({ ...s, pause: "paused", carry: 0 });
    expect(validCargo3D(paused)).toBe(true);
    // Time sent while paused moves nothing, and play input does nothing.
    expect(run(paused, 10000)).toEqual(paused);
    for (const input of [...PLAY, { type: "continue" } as const]) expect(cargoReduce(paused, input)).toBe(paused);
    expect(press(paused, { type: "pause" })).toBe(paused);
  });

  it.each(moments.filter(([, , back]) => back === "count"))("comes back %s through Continue and a 1.5 s 3, 2, 1 count, then goes on from the frozen state", (_, make) => {
    const s = make();
    const ready = press(s, { type: "pause" }, { type: "resume" });
    expect(ready.pause).toBe("continue");
    expect(validCargo3D(ready)).toBe(true);
    // It holds until Continue, however long, and play input does not count as Continue.
    expect(run(ready, 10000)).toEqual(ready);
    for (const input of PLAY) expect(cargoReduce(ready, input)).toBe(ready);
    const counting = press(ready, { type: "continue" });
    expect([counting.pause, counting.countdown]).toEqual(["count", 0]);
    // Play input during the count does nothing.
    const mid = run(counting, 700);
    expect([mid.pause, mid.countdown]).toEqual(["count", 700]);
    for (const input of PLAY) expect(cargoReduce(mid, input)).toBe(mid);
    expect(validCargo3D(mid)).toBe(true);
    expect(run(counting, COUNT_MS - 1).pause).toBe("count");
    const back = run(counting, COUNT_MS);
    expect(back.pause).toBe("none");
    // Exactly the frozen round: same bundle, row, column, timers, beat and buffer; only the count's time has passed.
    expect(COUNT_MS).toBe(1500);
    same({ ...back, tick: s.tick }, s);
    // And from there it plays out exactly as if it had never paused.
    for (const ms of [1, 250, 3000]) same({ ...run(back, ms), tick: 0 }, { ...run(s, ms), tick: 0 });
  });

  it.each(moments.filter(([, , back]) => back === "straight"))("comes back %s with no Continue and no count", (_, make) => {
    const s = make(),
      back = press(s, { type: "pause" }, { type: "resume" });
    expect(back).toEqual({ ...s, carry: 0 });
    same(run(back, 2000), run(s, 2000));
  });

  it("finishes the 1.0 s ending after a pause on its own, with no tap", () => {
    const settling = run(overflow(2), 400),
      back = press(settling, { type: "pause" }, { type: "resume" });
    expect(run(back, END_MS - 400 - 1).phase).toBe("settle");
    expect(run(back, END_MS - 400).phase).toBe("over");
    const sailing = run(dropUpright(nearTarget(), 0, 8), 400);
    expect(run(press(sailing, { type: "pause" }, { type: "resume" }), END_MS - 400).phase).toBe("cleared");
  });

  it("starts the count again when paused during it", () => {
    const s = run(createCargo3D("w1-1", 5), 500);
    let c = run(press(s, { type: "pause" }, { type: "resume" }, { type: "continue" }), 1200);
    expect([c.pause, c.countdown]).toEqual(["count", 1200]);
    c = press(c, { type: "pause" });
    expect([c.pause, c.countdown]).toEqual(["paused", 0]);
    c = press(c, { type: "resume" });
    expect(c.pause).toBe("continue");
    c = press(c, { type: "continue" });
    expect(run(c, COUNT_MS - 1).pause).toBe("count");
    same({ ...run(c, COUNT_MS), tick: s.tick }, s);
  });

  it("goes straight back to the waiting bundle in Number Voyage, with no count", () => {
    const s = run(createCargo3D("learn-3", 5), 800);
    expect(press(s, { type: "pause" }, { type: "resume" })).toEqual({ ...s, carry: 0 });
  });

  it("lifts a held soft drop, as lifting the finger would", () => {
    const s = run(press(createCargo3D("w1-1", 5), { type: "soft", value: true }), 120);
    expect([s.soft, s.clock > 0]).toEqual([true, true]);
    const paused = press(s, { type: "pause" });
    expect([paused.soft, paused.clock, paused.row]).toEqual([false, 0, s.row]);
    expect(validCargo3D(paused)).toBe(true);
    expect(validCargo3D({ ...paused, soft: true })).toBe(false);
  });

  it("lets Helper switch while paused and stays paused", () => {
    const paused = press(run(createCargo3D("w1-1", 5), 300), { type: "pause" });
    const on = press(paused, { type: "helper", value: true });
    expect([on.pause, on.helper, on.helped, on.hearts]).toEqual(["paused", true, true, 5]);
  });

  it("ignores Resume and Continue when there is nothing to resume or continue", () => {
    const s = run(createCargo3D("w1-1", 5), 300);
    expect(press(s, { type: "resume" })).toBe(s);
    expect(press(s, { type: "continue" })).toBe(s);
  });
});
