import { describe, expect, it } from "vitest";
import { cargoFrame, cargoInputs, cargoReduce, cargoStep, createCargo3D, spawnRow, type CargoInput, type CargoState } from "../src/arcade/games/canoe-cargo/cargo/engine";
import { cargoTouch, touchDown, touchInputs, touchLive, type CargoGesture, type CargoTouch } from "../src/arcade/games/canoe-cargo/cargo/touch";
import { drop, holdOf, land, msUntil, position, press, run } from "./helpers/cargo";

/** Apply gesture events in order. */
function gestures(s: CargoState, t: CargoTouch, ...events: CargoGesture[]) {
  for (const g of events) ({ state: s, touch: t } = cargoTouch(s, t, g));
  return { s, t };
}
const blockedTop = (s: CargoState): CargoState => ({
  ...s,
  board: holdOf("..#####..", "..#####..", ...Array(12).fill(".........")),
  high: true,
  piece: { ...s.piece, bundle: 1, turn: 0 },
  row: 5,
  col: 2,
});

describe("the piece-identity token", () => {
  it("advances on every spawn and every successful swap, never on a refused one", () => {
    let s = createCargo3D("w1-1", 21);
    expect(s.token).toBe(1);
    s = press(s, { type: "drop" });
    // Not on the lock: the next bundle appears after the breath.
    expect(s.token).toBe(1);
    s = land(s);
    expect(s.token).toBe(2);
    s = press(s, { type: "hold" });
    expect(s.token).toBe(3);
    s = press(s, { type: "hold" }, { type: "left" }, { type: "rotate" }, { type: "soft", value: true });
    expect(s.token).toBe(3);
    s = land(msUntil(s, (x) => x.loads === 2).state);
    expect(s.token).toBe(4);
    const refused = press(blockedTop(s), { type: "hold" });
    expect([refused.token, refused.bump - s.bump]).toEqual([4, 1]);
  });
});

describe("touch bound to one bundle", () => {
  it("slides column by column with the finger", () => {
    const s0 = createCargo3D("w1-1", 22);
    let { s, t } = gestures(s0, touchDown(s0), { type: "slide", columns: 2 });
    expect(s.col).toBe(5);
    ({ s, t } = gestures(s, t, { type: "slide", columns: -1 }));
    expect([s.col, t.columns]).toEqual([2, -1]);
  });

  it("ignores a slide to no number of columns", () => {
    const s0 = createCargo3D("w1-1", 22),
      t0 = touchDown(s0);
    for (const columns of [NaN, Infinity, -Infinity]) expect(touchInputs(s0, t0, { type: "slide", columns })).toEqual({ touch: t0, inputs: [] });
    const { s } = gestures(s0, t0, { type: "slide", columns: NaN }, { type: "slide", columns: 1 });
    expect(s.col).toBe(4);
  });

  it("expires a drag the moment its bundle locks, so the next bundle is never slid", () => {
    const s0 = createCargo3D("w1-1", 23);
    let { s, t } = gestures(s0, touchDown(s0), { type: "slide", columns: 1 });
    s = press(s, { type: "drop" });
    expect(touchLive(s, t)).toBe(false);
    // During the breath the drag sends nothing and stays with the old bundle.
    ({ s, t } = gestures(s, t, { type: "slide", columns: 4 }));
    expect([s.buffer, t.done]).toEqual([null, true]);
    s = land(s);
    expect(touchLive(s, t)).toBe(false);
    ({ s, t } = gestures(s, t, { type: "slide", columns: 5 }, { type: "tap" }, { type: "flick" }));
    expect([s.col, s.piece.turn, s.loads, t.done]).toEqual([3, 0, 1, true]);
  });

  it("expires a held pull when its bundle locks: soft drop is off until the finger lifts", () => {
    const s0 = createCargo3D("w1-1", 24);
    let { s, t } = gestures(s0, touchDown(s0), { type: "pull", on: true });
    expect(s.soft).toBe(true);
    s = land(msUntil(s, (x) => x.loads === 1).state);
    expect([s.soft, s.row]).toEqual([false, spawnRow(s.piece)]);
    ({ s, t } = gestures(s, t, { type: "pull", on: true }));
    expect(s.soft).toBe(false);
    s = run(s, 400);
    expect(s.row).toBe(spawnRow(s.piece));
    ({ s, t } = gestures(s, t, { type: "lift" }));
    expect(s.soft).toBe(false);
    // A new touch pulls again.
    ({ s } = gestures(s, touchDown(s), { type: "pull", on: true }));
    expect(s.soft).toBe(true);
  });

  it("expires a drag, pull or flick when a Deck swap succeeds, so the swapped-in bundle is never moved or dropped", () => {
    const s0 = createCargo3D("w1-1", 25);
    let { s, t } = gestures(s0, touchDown(s0), { type: "slide", columns: 1 }, { type: "pull", on: true });
    s = press(s, { type: "hold" });
    expect([s.soft, s.col, s.token]).toEqual([false, 3, 2]);
    const swapped = s;
    ({ s, t } = gestures(s, t, { type: "slide", columns: 3 }, { type: "pull", on: true }, { type: "flick" }));
    expect(s).toEqual(swapped);
    expect(t.done).toBe(true);
    expect(touchInputs(s, t, { type: "lift" }).inputs).toEqual([]);
  });

  it("keeps a drag and flick going when a Deck swap is refused", () => {
    const s0 = blockedTop(createCargo3D("w1-1", 26));
    let { s, t } = gestures(s0, touchDown(s0), { type: "slide", columns: 1 });
    s = press(s, { type: "hold" });
    expect([s.col, s.bump, touchLive(s, t)]).toEqual([3, 1, true]);
    ({ s, t } = gestures(s, t, { type: "slide", columns: 3 }));
    expect(s.col).toBe(5);
    ({ s, t } = gestures(s, t, { type: "flick" }));
    expect(s.loads).toBe(1);
  });

  it("turns on a tap only while its bundle is the active one", () => {
    const s0 = createCargo3D("w1-1", 27);
    expect(gestures(s0, touchDown(s0), { type: "tap" }).s.piece.turn).toBe(1);
    const stale = touchDown(s0),
      s1 = drop(s0);
    expect(gestures(s1, stale, { type: "tap" }).s).toBe(s1);
  });

  it("keeps a tap during the breath or clear beat as the next bundle's turn, and a drag for nothing", () => {
    const s0 = createCargo3D("w1-1", 27),
      beat = press(s0, { type: "drop" });
    // A finger already down on the old bundle, and one that comes down during the breath.
    for (const t of [touchDown(s0), touchDown(beat)]) {
      const tapped = gestures(beat, t, { type: "tap" });
      expect([tapped.s.buffer, tapped.t.done]).toEqual(["rotate", true]);
      expect(land(tapped.s).piece.turn).toBe(1);
      const dragged = gestures(beat, t, { type: "slide", columns: 2 }, { type: "tap" });
      expect([dragged.s.buffer, land(dragged.s).col]).toEqual([null, 3]);
    }
  });

  it("sends nothing from a touch that begins while paused, counting, waiting for Continue or rescuing, so a waking touch never steers", () => {
    const s0 = createCargo3D("w1-1", 28),
      paused = press(s0, { type: "pause" }),
      ready = press(paused, { type: "resume" }),
      counting = press(ready, { type: "continue" });
    for (const s of [paused, ready, counting]) {
      const t = touchDown(s);
      expect(t.done).toBe(true);
      // Even once play is back on, the waking touch never slides, turns or drops.
      const back = run(press(s, { type: "resume" }, { type: "continue" }), 1500);
      expect(back.pause).toBe("none");
      expect(gestures(back, t, { type: "slide", columns: 2 }, { type: "tap" }, { type: "flick" }).s).toBe(back);
    }
  });
});

describe("inputs in the same step", () => {
  it("apply strictly in arrival order", () => {
    const s = position({ piece: { bundle: 4, turn: 1 }, row: 4, col: -2 });
    const pairs: [CargoInput, CargoInput][] = [
      [{ type: "right" }, { type: "rotate" }],
      [{ type: "hold" }, { type: "right" }],
      [{ type: "drop" }, { type: "left" }],
      [{ type: "soft", value: true }, { type: "soft", value: false }],
    ];
    for (const [a, b] of pairs) {
      const ab = cargoFrame(s, [a, b], 0.05),
        ba = cargoFrame(s, [b, a], 0.05);
      expect(ab).toEqual(cargoStep(cargoReduce(cargoReduce(s, a), b), { type: "tick" }, 0.05));
      expect(ba).toEqual(cargoStep(cargoReduce(cargoReduce(s, b), a), { type: "tick" }, 0.05));
      expect(ab).not.toEqual(ba);
    }
    expect(cargoInputs(s, [])).toBe(s);
  });
});
