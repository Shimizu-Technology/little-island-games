import { describe, expect, it } from "vitest";
import { allLevelIds } from "../src/arcade/types";
import {
  cargoReduce,
  cargoResult,
  cargoStars,
  createCargo3D,
  lockMs,
  rowClock,
  spawnRow,
  validCargo3D,
  type CargoInput,
  type CargoState,
} from "../src/arcade/games/canoe-cargo/cargo/engine";
import type { CargoLevelId } from "../src/arcade/games/canoe-cargo/cargo/pace";
import { COLS, END_MS, RESCUE_MS } from "../src/arcade/games/canoe-cargo/cargo/tuning";
import { dropUpright, holdOf, land, position, press, run } from "./helpers/cargo";

const MAST = 4;
const PLAY: CargoInput[] = [{ type: "left" }, { type: "right" }, { type: "rotate" }, { type: "drop" }, { type: "hold" }, { type: "soft", value: true }];
/** The same position with `n` rescues already spent. */
const spent = (s: CargoState, n: number): CargoState => ({ ...s, rescues: n, hearts: s.hearts - n });
/**
 * An upright Canoe Mast over a column filled up to row 2, beside a stuck crate on row 4: dropping it
 * leaves two cells above the rim and sends nothing.
 */
function overflow(opts: { level?: CargoLevelId; helper?: boolean } = {}): CargoState {
  return position({ ...opts, board: holdOf("...#.....", "...#.....", "x..#.....", ...Array(9).fill("...#.....")), piece: { bundle: MAST, turn: 1 }, row: -2, col: 1 });
}
/** The same, except the mast's lowest cell completes row 1 first: it sends a row and still overflows. */
function overflowAfterSend(): CargoState {
  return position({ board: holdOf("...#.#...", "####.####", "########.", ...Array(11).fill(".........")), piece: { bundle: MAST, turn: 1 }, row: -2, col: 2 });
}
/** A breath whose next bundle has no room to appear: the spawn spot is full but nothing is above the rim. */
function noRoom(): CargoState {
  const s = position({ board: holdOf(..."###.#####\n".repeat(13).trim().split("\n"), "........."), piece: { bundle: 0, turn: 0 }, row: 13, col: 0 });
  return press(s, { type: "drop" });
}

describe("hearts", () => {
  it("start at 3 in Worlds 1 to 6 and Endless, 5 with Helper, and Number Voyage has none", () => {
    for (const level of [...allLevelIds, "endless" as const]) {
      const voyage = level.startsWith("learn");
      expect([createCargo3D(level, 1).hearts, createCargo3D(level, 1, true).hearts], level).toEqual(voyage ? [0, 0] : [3, 5]);
    }
  });
});

describe("a full hold", () => {
  it("cause 1: a lock that leaves a cell above the rim, after its own rows send, starts a Big Wave Rescue", () => {
    const s = press(overflow(), { type: "drop" });
    expect([s.phase, s.hearts, s.rescues, s.loads]).toEqual(["rescue", 2, 1, 1]);
    expect(validCargo3D(s)).toBe(true);
  });

  it("cause 1 never costs a heart when the lock's own rows make room", () => {
    const board = holdOf(...Array(3).fill("####.####"), "########.", ...Array(10).fill("........."));
    const s = press(position({ board, piece: { bundle: MAST, turn: 1 }, row: -1, col: 2 }), { type: "drop" });
    expect([s.phase, s.hearts, s.rescues]).toEqual(["clear", 3, 0]);
  });

  it("cause 3: a next bundle with no room to appear starts a Big Wave Rescue when the breath ends, and is the one that waits after it", () => {
    const s = noRoom(),
      waiting = s.next[0];
    expect(s.phase).toBe("breath");
    const r = land(s);
    expect([r.phase, r.hearts, r.rescues, r.token]).toEqual(["rescue", 2, 1, s.token]);
    const w = run(r, RESCUE_MS);
    expect([w.phase, w.piece, w.token]).toEqual(["wait", waiting, s.token + 1]);
  });
});

describe("a Big Wave Rescue", () => {
  it("spends a heart and ends the streak, sending nothing: no canoes, rows, freed crates or points", () => {
    const s = press(overflowAfterSend(), { type: "drop" });
    expect([s.phase, s.lastRows, s.lastCombo, s.combo]).toEqual(["rescue", [1], 1, 0]);
    // The send itself counts; the rescue adds nothing.
    expect([s.lines, s.canoes, s.freed, s.score]).toEqual([1, 1, 0, 105]);
    const w = run(s, RESCUE_MS);
    expect([w.lines, w.canoes, w.freed, w.score, w.combo, w.hearts]).toEqual([1, 1, 0, 105, 0, 2]);
    expect(validCargo3D(w)).toBe(true);
  });

  it("leaves the top six rows (0 to 5) empty and every row below them as it was, stuck crates included", () => {
    const before = overflow(),
      s = press(before, { type: "drop" });
    expect(s.board.slice(0, 6 * COLS).every((p) => p === null)).toBe(true);
    expect(s.board.slice(6 * COLS)).toEqual(before.board.slice(6 * COLS));
    expect(s.freed).toBe(0);
    expect(s.high).toBe(false);
  });

  it("plays for 0.70 s, then brings the next bundle in at the top, unturned, to wait", () => {
    const s = press(overflow(), { type: "drop" });
    expect(run(s, RESCUE_MS - 1).phase).toBe("rescue");
    const w = run(s, RESCUE_MS);
    expect([w.phase, w.piece, w.row, w.col, w.token, w.holdUsed]).toEqual(["wait", s.next[0], spawnRow(s.next[0]), 3, s.token + 1, false]);
    expect(validCargo3D(w)).toBe(true);
  });

  it("waits for Continue however long it takes, and no play input wakes, turns, slides or drops the bundle", () => {
    const w = run(press(overflow(), { type: "drop" }), RESCUE_MS);
    expect(run(w, 60000)).toEqual(w);
    for (const input of PLAY) expect(cargoReduce(w, input), input.type).toBe(w);
    // Pressing Continue only wakes the round; steering starts with the next input.
    const awake = press(w, { type: "continue" });
    expect(awake).toEqual({ ...w, phase: "play" });
    expect(press(awake, { type: "left" }).col).toBe(2);
    expect(run(awake, 2000).row).toBeGreaterThan(w.row);
  });

  it("ignores play input during the rescue itself", () => {
    const s = press(overflow(), { type: "drop" });
    for (const input of PLAY) expect(cargoReduce(s, input)).toBe(s);
  });

  it("in Number Voyage makes room the same way without hearts, marks the round helped, and never ends it", () => {
    let s = overflow({ level: "learn-2" });
    s = { ...s, board: s.board.map((p) => (p ? { ...p, value: 1 } : p)) };
    for (let i = 1; i <= 6; i++) {
      s = press(s, { type: "drop" });
      expect([s.phase, s.hearts, s.rescues, s.helped]).toEqual(["rescue", 0, i, true]);
      expect(validCargo3D(s)).toBe(true);
      s = { ...overflow({ level: "learn-2" }), rescues: i, helped: true };
      s = { ...s, board: s.board.map((p) => (p ? { ...p, value: 1 } : p)) };
    }
  });
});

describe("the last heart", () => {
  it("settles the canoe for 1.0 s, ignoring play, then ends the round with no stars", () => {
    for (const helper of [false, true]) {
      const s = press(spent(overflow({ helper }), helper ? 4 : 2), { type: "drop" });
      expect([s.phase, s.hearts, s.rescues]).toEqual(["settle", 0, helper ? 4 : 2]);
      expect(validCargo3D(s)).toBe(true);
      for (const input of [...PLAY, { type: "continue" }, { type: "helper", value: !helper }, { type: "finish" }] as CargoInput[]) expect(cargoReduce(s, input)).toBe(s);
      expect(run(s, END_MS - 1).phase).toBe("settle");
      const over = run(s, END_MS);
      expect([over.phase, over.hearts, over.beat]).toEqual(["over", 0, 0]);
      expect(validCargo3D(over)).toBe(true);
      expect(cargoResult(over)).toMatchObject({ cleared: false, outcome: "game-over", stars: 0, score: over.score });
    }
  });

  it("keeps the Endless score", () => {
    const s = { ...spent(overflow({ level: "endless" }), 2), score: 4321 };
    const over = run(press(s, { type: "drop" }), END_MS);
    expect(cargoResult(over)).toMatchObject({ outcome: "game-over", stars: 0, score: 4326 });
  });
});

describe("sending the target", () => {
  /** w1-1 asks for 4 canoes; three have sailed. */
  const three = (rescues: number) => spent({ ...position({ board: holdOf("########.") }), loads: 3, lines: 3, canoes: 3, bestRows: 1, score: 315, lastPoints: 5, token: 4 }, rescues);

  it("sails out for 1.0 s, ignoring play, then clears the level", () => {
    const s = dropUpright(three(0), 0, 8);
    expect([s.phase, s.canoes]).toEqual(["sail", 4]);
    expect(validCargo3D(s)).toBe(true);
    for (const input of PLAY) expect(cargoReduce(s, input)).toBe(s);
    expect(run(s, END_MS - 1).phase).toBe("sail");
    const won = run(s, END_MS);
    expect(won.phase).toBe("cleared");
    expect(validCargo3D(won)).toBe(true);
    expect(cargoResult(won)).toMatchObject({ cleared: true, outcome: "cleared", stars: 3, score: won.score, helped: false });
  });

  it("gives 3 stars with no wave rescues, 2 with one, and 1 with more, whatever the number of bundles", () => {
    expect([0, 1, 2].map((n) => cargoResult(run(dropUpright(three(n), 0, 8), END_MS))?.stars)).toEqual([3, 2, 1]);
    expect([0, 1, 2, 3, 4].map((rescues) => cargoStars({ phase: "cleared", rescues }))).toEqual([3, 2, 1, 1, 1]);
    expect(cargoStars({ phase: "over", rescues: 0 })).toBe(0);
    const slow = { ...three(0), loads: 400, score: 400 * 5 + 300, token: 401 };
    expect(cargoResult(run(dropUpright(slow, 0, 8), END_MS))?.stars).toBe(3);
  });

  it("wins even when the same lock leaves a parcel above the rim", () => {
    const s = { ...overflowAfterSend(), loads: 3, lines: 3, canoes: 3, bestRows: 1, score: 315, lastPoints: 5, token: 4 };
    const won = press(s, { type: "drop" });
    expect([won.phase, won.hearts, won.rescues]).toEqual(["sail", 3, 0]);
  });
});

describe("Endless Finish", () => {
  it("ends the round cleanly from play, a beat, a rescue wait or a pause, keeping the score, with no stars", () => {
    const s0 = land(press(createCargo3D("endless", 3), { type: "drop" }));
    expect(s0.score).toBe(5);
    const states = [s0, press(s0, { type: "drop" }), run(press(overflow({ level: "endless" }), { type: "drop" }), RESCUE_MS), press(s0, { type: "pause" })];
    for (const s of states) {
      const done = press(s, { type: "finish" });
      expect([done.phase, done.pause, done.buffer, done.beat, done.carry]).toEqual(["finished", "none", null, 0, 0]);
      expect(validCargo3D(done)).toBe(true);
      expect(cargoResult(done)).toMatchObject({ cleared: false, outcome: "stopped", stars: 0, score: done.score });
    }
  });

  it("does nothing in a level or in Number Voyage", () => {
    for (const level of ["w1-3", "learn-1", "learn-8"] as const) {
      const s = createCargo3D(level, 3);
      expect(press(s, { type: "finish" }), level).toBe(s);
    }
  });
});

describe("Helper switched mid-round", () => {
  it("keeps spent rescues counted: hearts follow 3 or 5 less the rescues", () => {
    const on = press(spent(createCargo3D("w1-2", 4), 2), { type: "helper", value: true });
    expect([on.hearts, on.rescues]).toEqual([3, 2]);
    const off = press(on, { type: "helper", value: false });
    expect([off.phase, off.hearts, off.rescues, off.helped]).toEqual(["play", 1, 2, true]);
    expect(validCargo3D(off)).toBe(true);
  });

  it("ends the round at once when switched off after 3 or more rescues, in levels and Endless, paused or not", () => {
    for (const level of ["w1-5", "endless"] as const)
      for (const rescues of [3, 4])
        for (const paused of [false, true]) {
          let s = spent(createCargo3D(level, 4, true), rescues);
          if (paused) s = press(s, { type: "pause" });
          const off = press(s, { type: "helper", value: false });
          expect([off.phase, off.hearts, off.pause], `${level} ${rescues}`).toEqual(["over", 0, "none"]);
          expect(validCargo3D(off)).toBe(true);
          expect(cargoResult(off)).toMatchObject({ cleared: false, outcome: "game-over", stars: 0, helped: true });
        }
  });

  it("never ends a Number Voyage round or gives it hearts, however many waves came, paused or not", () => {
    for (const rescues of [0, 2, 3, 6])
      for (const paused of [false, true]) {
        let s: CargoState = { ...createCargo3D("learn-3", 4, true), rescues };
        if (paused) s = press(s, { type: "pause" });
        const off = press(s, { type: "helper", value: false });
        expect([off.phase, off.hearts, off.rescues, off.helper, off.helped, off.pause], `${rescues}`).toEqual(["play", 0, rescues, false, true, paused ? "paused" : "none"]);
        expect(validCargo3D(off)).toBe(true);
        expect(cargoResult(off)).toBeNull();
        const on = press(off, { type: "helper", value: true });
        expect([on.phase, on.hearts, on.rescues]).toEqual(["play", 0, rescues]);
      }
  });

  it("changes fall time, lock delay and soft-drop speed by the next tick, and stays marked helped", () => {
    const s = createCargo3D("w1-1", 4),
      on = press(s, { type: "helper", value: true });
    expect([rowClock(s), rowClock(on), lockMs(s), lockMs(on)]).toEqual([950 * 4, 950 * 5, 500, 750]);
    expect([rowClock({ ...s, soft: true }), rowClock({ ...on, soft: true })]).toEqual([50 * 4, 80 * 4]);
    const off = press(on, { type: "helper", value: false });
    expect([off.helper, off.helped, cargoResult({ ...off, phase: "finished" })?.helped]).toEqual([false, true, true]);
  });

  it("changes nothing during a rescue wait but the hearts and Helper", () => {
    const w = run(press(overflow(), { type: "drop" }), RESCUE_MS);
    const on = press(w, { type: "helper", value: true });
    expect(on).toEqual({ ...w, helper: true, helped: true, hearts: 4 });
  });
});
