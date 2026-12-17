import { readFileSync } from "node:fs";
import { decodeInputs, type BotInput } from "../../src/arcade/games/crab-crossing/crossing/bot";
import { crossingIn, type CrossingState } from "../../src/arcade/games/crab-crossing/crossing/engine";
import type { CrossingLevel } from "../../src/arcade/games/crab-crossing/crossing/levels";
import { TICKS_PER_SECOND } from "../../src/arcade/games/crab-crossing/crossing/tuning";
import { lane, laneRow, restRow, thing, type Row, type World } from "../../src/arcade/games/crab-crossing/crossing/world";

/** A hand-built world: the listed rows, then open sand. */
export const world = (rows: Row[], finish = Infinity): World => ({ key: `test:${Math.random()}`, finish, row: (r) => rows[r] ?? restRow("sand") });
export const sand = (blocked: number[] = [], shells: number[] = []) =>
  restRow("sand", blocked.map((col) => ({ col, kind: "boulder" as const })), shells);
/** A car that never moves off column `col`. */
export const parkedCar = (col: number, shells: number[] = []) => laneRow("road", lane(1, 1e-9, 40, [thing("car", col - 4)]), shells);

export function play(w: World, level: CrossingLevel | null = null, helper = false) {
  const e = crossingIn(w, level);
  let s = e.create(1, helper);
  const api = {
    get s() {
      return s;
    },
    set s(v: CrossingState) {
      s = v;
    },
    hop(...dirs: ("up" | "down" | "left" | "right")[]) {
      for (const d of dirs) s = e.reduce(s, { type: "hop", direction: d });
      return api;
    },
    /** Hop and let each hop land before the next. */
    walk(...dirs: ("up" | "down" | "left" | "right")[]) {
      for (const d of dirs) {
        s = e.reduce(s, { type: "hop", direction: d });
        api.wait(0.2);
      }
      return api;
    },
    wait(seconds: number) {
      for (let left = seconds; left > 1e-12; left -= 1) s = e.step(s, { type: "tick" }, Math.min(1, left));
      return api;
    },
    ticks(n: number) {
      for (let i = 0; i < n; i++) s = e.step(s, { type: "tick" }, 1 / TICKS_PER_SECOND);
      return api;
    },
    helper(value: boolean) {
      s = e.reduce(s, { type: "helper", value });
      return api;
    },
    finish() {
      s = e.reduce(s, { type: "finish" });
      return api;
    },
  };
  return api;
}

export type Pair = { off: string; on: string };
export type Proofs = {
  version: 1;
  levels: Record<string, Record<string, Pair>>;
  stretches: Record<string, string[]>;
  endless: { rows: number; seeds: Record<string, Pair> };
};
export const proofs: Proofs = JSON.parse(readFileSync(new URL("../fixtures/crossing-proofs.json", import.meta.url), "utf8"));
export const inputsOf = (text: string): BotInput[] => decodeInputs(text);
