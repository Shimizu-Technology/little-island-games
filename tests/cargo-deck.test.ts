import { describe, expect, it } from "vitest";
import { drawBundle } from "../src/arcade/games/canoe-cargo/cargo/bundles";
import { createCargo3D, spawnRow, validCargo3D, type CargoPiece, type CargoState } from "../src/arcade/games/canoe-cargo/cargo/engine";
import { drop, holdOf, position, press, run } from "./helpers/cargo";

/** The spot where bundles appear is blocked; the active bundle is lower down on the left. */
const blocked = (s: CargoState): CargoState => ({
  ...s,
  board: holdOf("..#####..", "..#####..", ...Array(12).fill(".........")),
  high: true,
  piece: { ...s.piece, bundle: 1, turn: 0 },
  row: 5,
  col: 0,
});

describe("Deck (Hold)", () => {
  it("first swap tucks the bundle away and brings the next one in early, without counting a load", () => {
    const s = createCargo3D("w1-1", 11),
      draw = drawBundle(s.seed, s.bag, "w1-1");
    const h = press(s, { type: "hold" });
    expect(h.held).toEqual({ ...s.piece, turn: 0 });
    expect(h.piece).toEqual(s.next[0]);
    expect(h.next).toEqual([s.next[1], draw.piece]);
    expect([h.seed, h.bag]).toEqual([draw.seed, draw.bag]);
    expect([h.loads, h.holdUsed, h.token, h.row, h.col, h.score]).toEqual([0, true, 2, spawnRow(h.piece), 3, 0]);
    expect(validCargo3D(h)).toBe(true);
  });

  it("brings a moved, turned, half-fallen bundle back to the top, unturned, with fresh timers", () => {
    let s = createCargo3D("w1-1", 12);
    s = run(press(s, { type: "rotate" }, { type: "left" }, { type: "soft", value: true }), 2400);
    expect(s.row).toBeGreaterThan(0);
    const h = press(s, { type: "hold" });
    expect(h.held).toEqual({ ...s.piece, turn: 0 });
    expect([h.row, h.col, h.clock, h.grounded, h.resets, h.soft]).toEqual([spawnRow(h.piece), 3, 0, 0, 0, false]);
  });

  it("allows one swap a bundle", () => {
    const h = press(createCargo3D("w1-1", 11), { type: "hold" });
    expect(press(h, { type: "hold" })).toBe(h);
  });

  it("later swaps trade the active bundle for the stored one at row 0, column 3", () => {
    let s = press(createCargo3D("w2-3", 13), { type: "hold" });
    const stored = s.held!;
    s = drop(s);
    expect([s.phase, s.holdUsed]).toEqual(["play", false]);
    const active = s.piece,
      next = s.next,
      h = press(press(s, { type: "rotate" }, { type: "right" }), { type: "hold" });
    expect(h.piece).toEqual(stored);
    expect(h.held).toEqual({ ...active, turn: 0 });
    expect(h.next).toEqual(next);
    expect([h.row, h.col, h.token, h.loads]).toEqual([spawnRow(stored), 3, s.token + 1, 1]);
  });

  it("refuses a swap whose bundle cannot fit at row 0, column 3, at no cost, and the bundle keeps falling as before", () => {
    const fresh = blocked(createCargo3D("w1-1", 14));
    const stored: CargoState = { ...blocked(drop(press(createCargo3D("w1-1", 14), { type: "hold" }))) };
    for (const s of [fresh, stored]) {
      expect(validCargo3D(s)).toBe(true);
      const refused = press(s, { type: "hold" });
      expect(refused).toEqual({ ...s, bump: s.bump + 1 });
      expect([refused.holdUsed, refused.token]).toEqual([false, s.token]);
      expect({ ...run(refused, 3000), bump: 0 }).toEqual({ ...run(s, 3000), bump: 0 });
    }
    expect(stored.held).not.toBeNull();
  });

  it("refuses with the stored bundle too, even when the next one would fit", () => {
    const tall: CargoPiece = { bundle: 4, turn: 0, kind: "crate", value: 1 };
    // Only the Canoe Mast reaches column 6 on the top row; the twin crate next in line would fit.
    const s: CargoState = {
      ...position({ board: holdOf("......#..", ...Array(13).fill(".........")), piece: { bundle: 1, turn: 0 }, row: 5, col: 0 }),
      held: tall,
      next: [{ ...tall, bundle: 0 }, { ...tall, bundle: 0 }],
    };
    expect(validCargo3D(s)).toBe(true);
    expect(press(s, { type: "hold" })).toEqual({ ...s, bump: 1 });
  });
});
