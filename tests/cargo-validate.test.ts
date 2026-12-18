import { describe, expect, it } from "vitest";
import { cargoDone, cargoReduce, cargoStep, cellsAt, createCargo3D, lockPoints, rowClock, validCargo3D, type CargoState } from "../src/arcade/games/canoe-cargo/cargo/engine";
import type { CargoLevelId } from "../src/arcade/games/canoe-cargo/cargo/pace";
import { COLS } from "../src/arcade/games/canoe-cargo/cargo/tuning";
import { clone, dropUpright, endlessAt, holdOf, msUntil, parcel, position, press, rng, run, tidyMoves } from "./helpers/cargo";

describe("every reachable state is valid", () => {
  it("accepts every state of random and tidy play in every kind of level, with Helper switches, swaps, sends, beats, tides, rescues, pauses and endings", () => {
    const seen = { states: 0, ends: 0, lines: 0, multi: 0, refused: 0, swaps: 0, capped: 0, rescues: 0, tides: 0, buffered: 0, counts: 0, high: 0, cleared: 0, finished: 0 };
    const phases = new Set<string>();
    const starts: [string, (seed: number, helper: boolean) => CargoState][] = [
      ...(["w1-1", "w1-8", "w2-3", "w3-6", "w4-1", "w5-5", "w6-8", "learn-1", "learn-8", "endless"] as const).map(
        (level) => [level, (seed: number, helper: boolean) => createCargo3D(level, seed, helper)] as [string, (seed: number, helper: boolean) => CargoState],
      ),
      // Endless from later tiers, so every tide pattern rises.
      ...[10, 30, 50, 60].map((rows) => [`endless@${rows}`, (seed: number, helper: boolean) => endlessAt(rows, seed, helper)] as [string, (seed: number, helper: boolean) => CargoState]),
    ];
    for (const [name, start] of starts)
      for (const seed of [1, 2, 3])
        for (const tidy of [false, true]) {
          const r = rng(seed * 101 + name.length + Number(tidy));
          let s = start(seed, r.next() < 0.3);
          const check = (x: CargoState) => {
            expect(validCargo3D(x), `${name}:${seed} at ${x.tick} ms`).toBe(true);
            expect(validCargo3D(JSON.parse(JSON.stringify(x)))).toBe(true);
            seen.states++;
            phases.add(`${x.phase}/${x.pause}`);
          };
          for (let i = 0; i < 1500 && !cargoDone(s); i++) {
            const roll = r.next(),
              before = s;
            if (tidy && roll < 0.04 && s.phase === "play" && s.pause === "none") for (const input of tidyMoves(s)) check((s = cargoReduce(s, input)));
            else if (roll < 0.1) s = cargoReduce(s, { type: r.pick(["left", "right", "rotate"] as const) });
            else if (roll < 0.11) {
              s = cargoReduce(s, { type: "hold" });
              seen.refused += Number(s.bump > before.bump);
            } else if (roll < 0.115) s = cargoReduce(s, { type: "helper", value: !s.helper });
            else if (roll < 0.13) s = cargoReduce(s, { type: "soft", value: !s.soft });
            else if (!tidy && roll < 0.135) s = cargoReduce(s, { type: "drop" });
            else if (roll < 0.14) s = cargoReduce(s, { type: "pause" });
            // Untidy play from two of the three seeds drops often enough to fill the hold three times and run out of hearts.
            else if (!tidy && seed > 1 && roll < 0.15) s = cargoReduce(s, { type: "drop" });
            else if (roll < 0.16) s = cargoReduce(s, { type: "resume" });
            else if (roll < 0.2 || s.phase === "wait") s = cargoReduce(s, { type: "continue" });
            else if (roll < 0.2005) s = cargoReduce(s, { type: "finish" });
            seen.swaps += Number(s.holdUsed && !before.holdUsed);
            seen.buffered += Number(s.buffer !== null);
            seen.counts += Number(s.pause === "count");
            check(s);
            s = cargoStep(s, { type: "tick" }, r.next() * 0.06);
            check(s);
            seen.capped += Number(s.resets === 15);
            seen.high += Number(s.high);
            if (s.loads > before.loads && s.lastRows.length > 1) seen.multi++;
          }
          seen.ends += Number(cargoDone(s) || s.phase === "settle");
          seen.cleared += Number(s.phase === "cleared" || s.phase === "sail");
          seen.finished += Number(s.phase === "finished");
          seen.lines += s.lines;
          seen.rescues += s.rescues;
          seen.tides += s.tides;
        }
    expect(seen.states).toBeGreaterThan(80000);
    expect(seen.ends).toBeGreaterThan(5);
    expect(seen.lines).toBeGreaterThan(50);
    for (const k of ["multi", "refused", "capped", "rescues", "tides", "buffered", "counts", "high", "cleared", "finished"] as const) expect(seen[k], k).toBeGreaterThan(0);
    expect(seen.swaps).toBeGreaterThan(20);
    for (const phase of ["play", "are", "clear", "rescue", "wait", "settle", "over"]) expect([...phases].some((p) => p.startsWith(`${phase}/`)), phase).toBe(true);
    for (const pause of ["paused", "continue", "count"]) expect([...phases].some((p) => p.endsWith(`/${pause}`)), pause).toBe(true);
  });
});

describe("a full hold reached through the lock delay", () => {
  it("is a valid rescue, and on the last heart a valid settle and end, with Helper on or off: no lock delay, restarts or gravity left over", () => {
    // An upright plank rests on a parcel at row 1 with two cells above the rim; nothing can clear.
    for (const helper of [false, true])
      for (const rescues of [0, helper ? 4 : 2]) {
        const s = { ...position({ helper, board: holdOf("....#....", ...Array(12).fill(".........")), piece: { bundle: 1, turn: 1 }, row: -2, col: 3 }) };
        s.rescues = rescues;
        s.hearts -= rescues;
        const moved = press(s, { type: "left" }, { type: "right" });
        expect(validCargo3D(moved)).toBe(true);
        const end = msUntil(moved, (x) => x.phase !== "play").state;
        expect([end.phase, end.loads, end.grounded, end.resets, end.clock], `Helper ${helper}`).toEqual([rescues ? "settle" : "rescue", 1, 0, 0, 0]);
        expect(validCargo3D(end)).toBe(true);
        const after = run(end, 1000);
        expect(after.phase).toBe(rescues ? "over" : "wait");
        expect(validCargo3D(after)).toBe(true);
      }
  });
});

describe("damaged states are refused", () => {
  const fresh = createCargo3D("w1-1", 5),
    airborne = run(fresh, 300),
    resting = run(position({ piece: { bundle: 1, turn: 0 }, row: 12, col: 3 }), 200),
    clear1 = dropUpright(position({ board: holdOf("########.") }), 0, 8),
    clear2 = dropUpright(position({ board: holdOf("########.", "########.") }), 4, 8),
    clear4 = dropUpright(position({ board: holdOf("########.", "########.", "########.", "########.") }), 4, 8),
    voyage = createCargo3D("learn-3", 5),
    voyageClear = dropUpright({ ...position({ level: "learn-1", board: holdOf("########.") }), piece: { bundle: 0, turn: 0, kind: "fish", value: 1 } }, 0, 8),
    swapped = press(fresh, { type: "hold" }),
    endless = createCargo3D("endless", 5),
    over = (() => {
      let s = fresh;
      while (!cargoDone(s)) s = s.phase === "play" ? press(s, { type: "drop" }) : s.phase === "wait" ? press(s, { type: "continue" }) : run(s, 1);
      return s;
    })(),
    mid = (() => {
      let s = createCargo3D("w2-5", 31);
      for (let i = 0; i < 25; i++) s = press(run(s, 300), ...tidyMoves(s));
      return run(press(s, { type: "hold" }), 300);
    })();
  const with_ = (s: CargoState, change: (c: CargoState) => void) => {
    const c = clone(s);
    change(c);
    return c;
  };
  const put = (s: CargoState, change: Partial<CargoState>) => ({ ...clone(s), ...change });
  const firstParcel = (s: CargoState) => s.board.findIndex(Boolean);

  const cases: [string, CargoState, unknown][] = [
    ["an extra key", mid, { ...mid, extra: 1 }],
    ["a missing key", mid, with_(mid, (c) => delete (c as Partial<CargoState>).bump)],
    ["another version", mid, put(mid, { version: 2 as 1 })],
    ["an unknown level", mid, put(mid, { level: "w7-1" as CargoLevelId })],
    ["a seed out of range", mid, put(mid, { seed: 2 ** 32 })],
    ["a fractional seed", mid, put(mid, { seed: 1.5 })],
    ["Helper not a yes or no", mid, put(mid, { helper: "yes" as unknown as boolean, helped: true })],
    ["helped not a yes or no", mid, put(mid, { helped: 1 as unknown as boolean })],
    ["Helper on but not marked helped", mid, put(mid, { helper: true, helped: false })],
    ["an unknown phase", mid, put(mid, { phase: "won" as "over" })],
    ["a fractional tick", mid, put(mid, { tick: 2.5 })],
    ["carry of a whole tick", airborne, put(airborne, { carry: 0.001 })],
    ["negative carry", airborne, put(airborne, { carry: -0.0001 })],
    ["carry kept after the round", over, put(over, { carry: 0.0004 })],
    ["a short hold", mid, put(mid, { board: mid.board.slice(1) })],
    ["a parcel of an unknown kind", mid, with_(mid, (c) => (c.board[firstParcel(c)]!.kind = "rock" as "fish"))],
    ["a parcel with an extra key", mid, with_(mid, (c) => Object.assign(c.board[firstParcel(c)]!, { lid: true }))],
    ["a numbered parcel outside Number Voyage", mid, with_(mid, (c) => (c.board[firstParcel(c)]!.value = 2))],
    ["a parcel worth 4 in Number Voyage", voyageClear, with_(voyageClear, (c) => (c.board[firstParcel(c)]!.value = 4))],
    ["a stuck coconut", mid, with_(mid, (c) => Object.assign(c.board[firstParcel(c)]!, { kind: "coconut", stuck: true }))],
    ["a full row left in the hold", clear1, with_(clear1, (c) => c.board.fill(parcel(), 13 * COLS, 14 * COLS))],
    ["an unknown bundle", fresh, with_(fresh, (c) => (c.piece.bundle = 6))],
    ["an unknown bundle next in line", fresh, with_(fresh, (c) => (c.next[0].bundle = 6))],
    ["a fifth turn", fresh, with_(fresh, (c) => (c.piece.turn = 4))],
    ["a numbered bundle outside Number Voyage", fresh, with_(fresh, (c) => (c.piece.value = 2))],
    ["three next in a level", fresh, with_(fresh, (c) => c.next.push(c.next[0]))],
    ["two next in Endless", endless, with_(endless, (c) => c.next.pop())],
    ["a queued bundle already turned", fresh, with_(fresh, (c) => (c.next[0].turn = 1))],
    ["a stored bundle turned", swapped, with_(swapped, (c) => (c.held!.turn = 2))],
    ["Deck used with nothing stored", swapped, put(swapped, { held: null })],
    ["a bag of six", fresh, put(fresh, { bag: [0, 1, 2, 3, 4, 5] })],
    ["a bag with a repeat", fresh, put(fresh, { bag: [1, 1] })],
    ["a bag with an unknown bundle", fresh, put(fresh, { bag: [6] })],
    ["a box above the ceiling", over, put(over, { row: -4 })],
    ["a box past the right wall", over, put(over, { col: 9 })],
    ["a negative count", mid, put(mid, { bump: -1 })],
    ["a score past the cap", mid, put(mid, { score: 100000000 })],
    ["a sixth row in one send", mid, put(mid, { bestRows: 5 })],
    ["a sent row below the keel", clear1, put(clear1, { lastRows: [14] })],
    ["sent rows out of order", clear2, put(clear2, { lastRows: [13, 12] })],
    ["more rows than four a load", clear1, put(clear1, { lines: 5, canoes: 5, score: 505 })],
    ["a best send above the rows sent", clear1, put(clear1, { bestRows: 2 })],
    ["a best send below the last send", clear2, put(clear2, { bestRows: 1 })],
    ["more freed crates than cells sent", clear1, put(clear1, { freed: 10 })],
    ["a streak longer than the loads", clear1, put(clear1, { combo: 2, lastPoints: lockPoints(1, 0, 2), score: lockPoints(1, 0, 2) })],
    ["more matched rows than rows sent", voyageClear, put(voyageClear, { lastBonus: 2, lastPoints: lockPoints(1, 2, 1), score: lockPoints(1, 2, 1) })],
    ["fewer canoes than rows", voyageClear, put(voyageClear, { canoes: 0 })],
    ["three canoes for one row", voyageClear, put(voyageClear, { canoes: 3 })],
    ["extra canoes outside Number Voyage", clear2, put(clear2, { canoes: 3 })],
    ["a matched row outside Number Voyage", clear1, put(clear1, { lastBonus: 1, lastPoints: lockPoints(1, 1, 1), score: lockPoints(1, 1, 1) })],
    ["a streak with nothing sent", clear1, put(clear1, { combo: 0 })],
    ["points before any load", fresh, put(fresh, { score: 5 })],
    ["last points before any load", fresh, put(fresh, { lastPoints: 5 })],
    ["a wake before any load", fresh, put(fresh, { lastDrop: { cells: [[0, 3], [0, 4]], distance: 3 } })],
    ["last points that do not add up", mid, put(mid, { lastPoints: mid.lastPoints + 1 })],
    ["a score below the loads and rows", mid, put(mid, { score: mid.loads * 5 + mid.lines * 100 - 1 })],
    ["a score below the last points", clear4, put(clear4, { score: 450 })],
    ["a wake with an extra key", clear1, put(clear1, { lastDrop: { ...clear1.lastDrop!, foam: 1 } as CargoState["lastDrop"] })],
    ["a fractional wake distance", clear1, put(clear1, { lastDrop: { ...clear1.lastDrop!, distance: 2.5 } })],
    ["a five-cell wake", clear1, put(clear1, { lastDrop: { cells: [[0, 4], [0, 5], [0, 6], [0, 7], [0, 8]], distance: 3 } })],
    ["a one-cell wake", clear1, put(clear1, { lastDrop: { cells: [[0, 8]], distance: 3 } })],
    ["a wake with a repeated cell", clear1, put(clear1, { lastDrop: { cells: [[0, 8], [0, 8]], distance: 3 } })],
    ["a wake below the keel", clear1, put(clear1, { lastDrop: { cells: [[10, 8], [11, 8]], distance: 3 } })],
    ["a wake past the wall", clear1, put(clear1, { lastDrop: { cells: [[0, 9], [1, 9]], distance: 3 } })],
    ["a token behind the spawns", mid, put(mid, { token: mid.loads })],
    ["a token ahead of every spawn and swap", mid, put(mid, { token: 2 * (mid.loads + 1) + 1 })],
    ["a token behind the loads after the round", over, put(over, { token: over.loads - 1 })],
    ["a sixteenth restart", resting, put(resting, { resets: 16 })],
    ["a fractional lock delay", resting, put(resting, { grounded: 1.5 })],
    ["a fractional gravity clock", airborne, put(airborne, { clock: 1.5 })],
    ["soft drop not a yes or no", fresh, put(fresh, { soft: 1 as unknown as boolean })],
    ["a bundle inside a parcel", mid, with_(mid, (c) => {
      const [r, col] = cellsAt(c.piece, c.row, c.col).find(([y]) => y >= 0)!;
      c.board[r * COLS + col] = parcel();
    })],
    ["a lock delay past its end", resting, put(resting, { grounded: 600 })],
    ["gravity banked while resting", resting, put(resting, { clock: 4 })],
    ["a whole row of gravity banked in the air", airborne, put(airborne, { clock: rowClock(airborne)! })],
    ["gravity on a waiting Number Voyage bundle", voyage, put(voyage, { clock: 4 })],
    ["a lock delay counting in the air", airborne, put(airborne, { grounded: 10 })],
    ["soft drop on after the round", over, put(over, { soft: true })],
    ["gravity banked after the round", over, put(over, { clock: 4 })],
    ["a lock delay counting after the round", over, put(over, { grounded: 10 })],
    ["lock restarts kept after the round", over, put(over, { resets: 3 })],
    ["no bundle ever spawned", put(endless, { phase: "finished" }), put(endless, { phase: "finished", token: 0 })],
  ];

  it.each(cases.map(([name, base, broken]) => ({ name, base, broken })))("refuses $name", ({ base, broken }) => {
    expect(validCargo3D(base)).toBe(true);
    expect(validCargo3D(broken)).toBe(false);
  });

  it("refuses things that are not states at all", () => {
    for (const v of [null, undefined, 3, "state", [], {}, { ...mid, board: null }, { ...mid, piece: null }, { ...mid, lastRows: "13" }]) expect(validCargo3D(v)).toBe(false);
  });
});
