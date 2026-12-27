/**
 * RB1.12 (issue #586): the pure helpers behind the 3D Reef board's touch surface (play/touchSurface.ts): what the
 * native gesture's manager does after each touch event, how an event's touches cross to the JS thread, how they reach
 * the board, and when a band button's lift is inside it.
 */
import { describe, expect, it } from "vitest";
import { feedReefTouches, packReefTouches, reefLiftInside, reefManagerStep, type ReefTouchKind } from "../src/arcade/games/reef-builder/play/touchSurface";

describe("reefManagerStep: the gesture's manager after a touch event", () => {
  it("activates on the first finger down, and stays active while more fingers come down", () => {
    expect(reefManagerStep("down", 1, 1)).toBe("activate");
    // Two fingers landing in the same event are still the first.
    expect(reefManagerStep("down", 2, 2)).toBe("activate");
    expect(reefManagerStep("down", 1, 2)).toBeNull();
    expect(reefManagerStep("down", 1, 3)).toBeNull();
  });

  it("ends only when the last finger lifts", () => {
    expect(reefManagerStep("up", 1, 3)).toBeNull();
    expect(reefManagerStep("up", 1, 2)).toBeNull();
    expect(reefManagerStep("up", 1, 1)).toBe("end");
    expect(reefManagerStep("up", 2, 2)).toBe("end");
  });

  it("moves change nothing, and a cancelled touch fails the gesture", () => {
    expect(reefManagerStep("move", 1, 1)).toBeNull();
    expect(reefManagerStep("move", 2, 3)).toBeNull();
    expect(reefManagerStep("cancel", 1, 2)).toBe("fail");
  });
});

describe("packReefTouches and feedReefTouches: an event's touches reach the board in order", () => {
  it("packs each touch as id, x, y, in order", () => {
    expect(packReefTouches([])).toEqual([]);
    expect(packReefTouches([{ id: 4, x: 10.5, y: 20 }, { id: 1, x: -3, y: 7.25 }])).toEqual([4, 10.5, 20, 1, -3, 7.25]);
  });

  it("hands every packed touch to the board, finger by finger, with the event's kind", () => {
    for (const kind of ["down", "move", "up", "cancel"] as const) {
      const seen: [ReefTouchKind, number, number, number][] = [];
      feedReefTouches((...a) => seen.push(a), kind, packReefTouches([{ id: 2, x: 5, y: 6 }, { id: 7, x: 8, y: 9 }]));
      expect(seen, kind).toEqual([[kind, 2, 5, 6], [kind, 7, 8, 9]]);
    }
  });

  it("finalize lets go of every finger with one cancel of id -1, whatever was packed", () => {
    const seen: [ReefTouchKind, number, number, number][] = [];
    feedReefTouches((...a) => seen.push(a), "finalize", [3, 1, 1, 4, 2, 2]);
    expect(seen).toEqual([["cancel", -1, 0, 0]]);
  });

  it("ignores a trailing partial triple", () => {
    const seen: number[] = [];
    feedReefTouches((_k, id) => seen.push(id), "move", [1, 0, 0, 2, 5]);
    expect(seen).toEqual([1]);
  });
});

describe("reefLiftInside: a band button presses only when the finger lifts inside it", () => {
  const start = { locationX: 22, locationY: 22, pageX: 300, pageY: 500 };
  const lift = (dx: number, dy: number) => reefLiftInside(start, { pageX: 300 + dx, pageY: 500 + dy }, 44, 44);

  it("presses for a lift where it touched, anywhere inside, and on its edges", () => {
    expect(lift(0, 0)).toBe(true);
    expect(lift(21, -21)).toBe(true);
    expect(lift(22, 22)).toBe(true);
    expect(lift(-22, -22)).toBe(true);
  });

  it("presses nothing for a finger that slid off any side first", () => {
    expect(lift(23, 0)).toBe(false);
    expect(lift(-23, 0)).toBe(false);
    expect(lift(0, 23)).toBe(false);
    expect(lift(0, -23)).toBe(false);
    expect(lift(200, 0)).toBe(false);
  });

  it("presses nothing when a point is missing", () => {
    expect(reefLiftInside(start, { pageX: NaN, pageY: 500 }, 44, 44)).toBe(false);
    expect(reefLiftInside({ ...start, locationX: NaN }, { pageX: 300, pageY: 500 }, 44, 44)).toBe(false);
  });
});
