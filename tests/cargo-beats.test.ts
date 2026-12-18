import { describe, expect, it } from "vitest";
import { cargoReduce, cargoStep, spawnRow, validCargo3D, type CargoInput, type CargoPiece, type CargoState } from "../src/arcade/games/canoe-cargo/cargo/engine";
import { BREATH_MS, CLEAR_MS, CLEAR_SETTLE_MS, COLLAPSE_MS, FLASH_MS } from "../src/arcade/games/canoe-cargo/cargo/tuning";
import { dropUpright, holdOf, land, msUntil, position, press, run } from "./helpers/cargo";

const TWIN = 0,
  MAST = 4;
const piece = (bundle: number): CargoPiece => ({ bundle, turn: 0, kind: "fish", value: 1 });
/** Milliseconds from now until the next bundle appears. */
const msToSpawn = (s: CargoState) => msUntil(s, (x) => x.token !== s.token).ms;
/** A flat empty hold with known bundles next in line. */
const flat = (): CargoState => ({ ...position({ piece: { bundle: TWIN, turn: 0 }, col: 0 }), next: [piece(TWIN), piece(MAST)] });

describe("the breath after a lock that sends nothing", () => {
  it("waits 150 ms before the next bundle appears", () => {
    const s = press(flat(), { type: "drop" });
    expect([s.phase, s.beat, s.loads, s.token]).toEqual(["breath", 0, 1, 1]);
    expect(validCargo3D(s)).toBe(true);
    expect(BREATH_MS).toBe(150);
    const before = run(s, BREATH_MS - 1);
    expect([before.phase, before.beat, before.token]).toEqual(["breath", BREATH_MS - 1, 1]);
    const after = run(before, 1);
    expect([after.phase, after.beat, after.token, after.row, after.col]).toEqual(["play", 0, 2, spawnRow(after.piece), 3]);
    expect(msToSpawn(s)).toBe(BREATH_MS);
  });

  it("starts the lock delay, gravity and restarts afresh on the new bundle", () => {
    const s = land(press(flat(), { type: "drop" }));
    expect([s.clock, s.grounded, s.resets, s.soft, s.holdUsed]).toEqual([0, 0, 0, false, false]);
  });
});

describe("the clear beat", () => {
  it("is 340 ms for 1, 2, 3 or 4 rows: a 220 ms sail-flash, a 60 ms collapse and a 60 ms settle", () => {
    expect([FLASH_MS, COLLAPSE_MS, CLEAR_SETTLE_MS, CLEAR_MS]).toEqual([220, 60, 60, 340]);
    for (let rows = 1; rows <= 4; rows++) {
      const board = holdOf(...Array(rows).fill("########."));
      // Endless, so the fourth row does not win the round.
      const s = dropUpright(position({ level: "endless", board }), MAST, 8);
      expect([s.phase, s.lastRows.length, s.lines]).toEqual(["clear", rows, rows]);
      expect(validCargo3D(s)).toBe(true);
      expect(msToSpawn(s), `${rows} rows`).toBe(CLEAR_MS);
    }
  });

  it("shows the collapsed hold from the start of the beat, with the sent rows named for the sail-flash", () => {
    const s = dropUpright(position({ board: holdOf("########.", "#######..") }), TWIN, 8);
    expect(s.lastRows).toEqual([12]);
    expect(s.board.slice(12 * 9).map(Boolean)).toEqual([...Array(9).fill(false), true, true, true, true, true, true, true, false, true]);
  });
});

describe("the one-action buffer", () => {
  const beats: [string, () => CargoState][] = [
    ["breath", () => press(flat(), { type: "drop" })],
    ["clear beat", () => ({ ...dropUpright({ ...position({ board: holdOf("########.") }), next: [piece(TWIN), piece(MAST)] }, TWIN, 8) })],
  ];

  it.each(beats)("keeps a turn during the %s and runs it on the spawn frame", (_, make) => {
    const s = press(make(), { type: "rotate" });
    expect(s.buffer).toBe("rotate");
    expect(validCargo3D(s)).toBe(true);
    const { ms, state } = msUntil(s, (x) => x.phase === "play");
    expect(ms).toBe(s.phase === "breath" ? BREATH_MS : CLEAR_MS);
    expect([state.piece.turn, state.buffer, state.tick - s.tick]).toEqual([1, null, ms]);
    expect(validCargo3D(state)).toBe(true);
  });

  it.each(beats)("keeps a slide left or right during the %s", (_, make) => {
    expect(land(press(make(), { type: "left" })).col).toBe(2);
    expect(land(press(make(), { type: "right" })).col).toBe(4);
  });

  it.each(beats)("keeps only the latest action during the %s, so two presses never make two moves", (_, make) => {
    const presses: CargoInput[] = [{ type: "rotate" }, { type: "left" }, { type: "left" }, { type: "right" }];
    const s = press(make(), ...presses);
    expect(s.buffer).toBe("right");
    const next = land(s);
    expect([next.col, next.piece.turn]).toEqual([4, 0]);
    // A later turn replaces the slide.
    expect(land(press(make(), { type: "right" }, { type: "rotate" }))).toMatchObject({ col: 3, piece: { turn: 1 } });
  });

  it.each(beats)("keeps a Deck press during the %s and swaps on the spawn frame", (_, make) => {
    const beat = make(),
      next = land(beat),
      swapped = land(press(beat, { type: "hold" }));
    expect(swapped.held).toEqual({ ...next.piece, turn: 0 });
    expect([swapped.holdUsed, swapped.token, swapped.loads]).toEqual([true, next.token + 1, 1]);
  });

  it("refuses a buffered Deck press on the spawn frame when the stored bundle would not fit, at no cost", () => {
    // The stored Canoe Mast needs row 0, columns 3 to 6; column 6 is taken. The twin crate next in line fits.
    const s: CargoState = {
      ...position({ board: holdOf("......#..", ...Array(13).fill(".........")), piece: { bundle: TWIN, turn: 0 }, row: 5, col: 0 }),
      held: piece(MAST),
      next: [piece(TWIN), piece(TWIN)],
    };
    expect(validCargo3D(s)).toBe(true);
    const beat = press(s, { type: "drop" }, { type: "hold" });
    expect(beat.buffer).toBe("hold");
    const plain = land(press(s, { type: "drop" })),
      refused = land(beat);
    expect(refused).toEqual({ ...plain, bump: plain.bump + 1 });
    expect([refused.holdUsed, refused.held?.bundle]).toEqual([false, MAST]);
  });

  it.each(beats)("ignores a hard drop or a soft-drop pull during the %s", (_, make) => {
    const s = make();
    for (const input of [{ type: "drop" }, { type: "soft", value: true }] as CargoInput[]) expect(cargoReduce(s, input)).toBe(s);
  });

  it("keeps nothing once the bundle is in play: actions apply at once", () => {
    const s = land(press(flat(), { type: "drop" }));
    const moved = press(s, { type: "left" });
    expect([moved.col, moved.buffer]).toEqual([2, null]);
  });

  it("spends the buffered action whatever the step size", () => {
    const s = press(flat(), { type: "drop" }, { type: "rotate" });
    const one = cargoStep(s, { type: "tick" }, 0.5),
      many = run(s, 500);
    expect({ ...one, carry: 0 }).toEqual({ ...many, carry: 0 });
    expect(one.piece.turn).toBe(1);
  });
});
