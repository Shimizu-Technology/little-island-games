/**
 * SF1 byte-for-byte engine replay regression test for Reef Builder 3D.
 *
 * Pins the exact SHA-256 digest produced identically by the pre-refactor `origin/program/4.0`
 * (`a7a8753a`) engine and the single-source `rulesFast.ts` engine across 20 seeded rounds
 * (Worlds 1–6 with and without rocks, Free Play, and Make Ten Reef, Helper on and off,
 * 1,033 mixed runtime inputs including fractional/off-grid drops across all 4 input modes,
 * tides, tray deals, pause/resume, Helper toggles and Finish) plus 250 random clear/dealer
 * boards. Any behaviour drift in placement, dimming, clearing, Make Ten refusal, finishing
 * values, or dealer proofs fails this digest immediately.
 */
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { nextRandom } from "../src/arcade/types";
import { clearReefLines } from "../src/arcade/games/reef-builder/play/clear";
import { ROCK_VALUE } from "../src/arcade/games/reef-builder/play/corals";
import {
  dealKindReef3DTray,
  dealMakeTenReef3DTray,
  makeTenFinishingValues,
} from "../src/arcade/games/reef-builder/play/dealer";
import {
  createReef3DRuntime,
  dimmedTraySlots,
  legalReef3DMoves,
  reduceReef3DRuntime,
  type Reef3DRuntimeInput,
} from "../src/arcade/games/reef-builder/play/engine3d";
import { type Reef3DLevelId } from "../src/arcade/games/reef-builder/play/state";
import { greedyReef3DMove } from "./helpers/reef-greedy";

/** SHA-256 digest computed on unmodified `origin/program/4.0` (`a7a8753a`) for this exact seeded replay. */
const BASE_PROGRAM_4_0_REPLAY_DIGEST =
  "b06963acbda2c1b924d1267a88bc41f4e3ebd25a301b3663d0abc1a544bfcb1a";

describe("RB1.08 SF1 byte-for-byte engine replay against origin/program/4.0", () => {
  it("replays 20 seeded rounds (1,033 runtime inputs, 26 tides, 630 deals) and 250 random boards byte-for-byte identically", () => {
    const hash = createHash("sha256");
    let seed = 0x9e3779b9;
    const rand = () => {
      let r: number;
      [seed, r] = nextRandom(seed);
      return r;
    };

    const levels: readonly Reef3DLevelId[] = [
      "w1-1",
      "w2-4",
      "w3-8",
      "w4-5",
      "w5-4",
      "w6-8",
      "endless",
      "learn-1",
      "learn-5",
      "learn-8",
    ];
    const modes = ["drag", "tap", "keyboard", "voiceover"] as const;
    let inputs = 0;
    let tides = 0;
    let deals = 0;

    for (let li = 0; li < levels.length; li++) {
      const lvl = levels[li];
      for (let ri = 0; ri < 2; ri++) {
        const rSeed = (4200 + li * 131 + ri * 17) >>> 0;
        let rt = createReef3DRuntime(lvl, rSeed, ri === 1);
        hash.update(JSON.stringify(rt));

        for (let step = 0; step < 120; step++) {
          const legal = legalReef3DMoves(rt.round);
          const dim = dimmedTraySlots(rt.round);
          const hint = greedyReef3DMove(rt.round);
          hash.update(
            JSON.stringify([
              legal.length,
              legal[0] ?? null,
              legal[legal.length - 1] ?? null,
              dim,
              hint?.slot ?? -1,
              hint?.row ?? -1,
              hint?.col ?? -1,
            ]),
          );
          if (rt.round.rules.targetSum !== undefined) {
            hash.update(
              JSON.stringify(
                makeTenFinishingValues(rt.round.board, rt.round.rules.rocks, rt.round.rules.targetSum),
              ),
            );
          }
          if (rt.timeline.stage.kind === "ended") break;

          const roll = rand();
          let input: Reef3DRuntimeInput;
          if (rt.timeline.paused) {
            input = roll < 0.25 ? { type: "step", ms: 200 } : { type: "resume" };
          } else if (rt.timeline.stage.kind !== "playing") {
            input = { type: "step", ms: 400 };
          } else if (roll < 0.04) {
            input = { type: "pause" };
          } else if (roll < 0.07) {
            input = { type: "helper", enabled: !rt.round.helper };
          } else if (roll < 0.10 && lvl === "endless" && step > 60) {
            input = { type: "finish" };
          } else if (roll < 0.14) {
            const slot = Math.floor(rand() * 3);
            input = rt.timeline.drag ? { type: "cancel-drag" } : { type: "pick", slot };
          } else if (roll < 0.26) {
            const slot = rt.timeline.drag ? rt.timeline.drag.slot : Math.floor(rand() * 3);
            input = {
              type: "place",
              slot,
              row: -0.7 + rand() * 9.4,
              col: -0.7 + rand() * 9.4,
              mode: modes[Math.floor(rand() * 4)],
            };
          } else if (legal.length > 0) {
            const filtered = rt.timeline.drag
              ? legal.filter((m) => m.slot === rt.timeline.drag!.slot)
              : legal;
            const pick =
              filtered.length > 0
                ? filtered[Math.floor(rand() * filtered.length)]
                : legal[Math.floor(rand() * legal.length)];
            input = {
              type: "place",
              slot: pick.slot,
              row: pick.row + (rand() - 0.5) * 0.8,
              col: pick.col + (rand() - 0.5) * 0.8,
              mode: modes[Math.floor(rand() * 4)],
            };
          } else {
            input = { type: "step", ms: 200 };
          }

          const prevPieces = JSON.stringify(rt.round.pieces);
          const prevTides = rt.round.tides;
          const out = reduceReef3DRuntime(rt, input);
          inputs++;
          hash.update(JSON.stringify(out.events));
          hash.update(JSON.stringify(out.state.round));
          rt = out.state;
          if (rt.round.tides > prevTides) tides++;
          if (JSON.stringify(rt.round.pieces) !== prevPieces) deals++;
        }
      }
    }

    for (let i = 0; i < 250; i++) {
      const isMT = i % 2 === 0;
      const board = Array<number>(64).fill(0);
      const rocks: number[] = [];
      if (!isMT) {
        const rc = Math.floor(rand() * 6);
        for (let r = 0; r < rc; r++) {
          const idx = Math.floor(rand() * 64);
          if (!rocks.includes(idx)) {
            rocks.push(idx);
            board[idx] = ROCK_VALUE;
          }
        }
        const fill = Math.floor(rand() * 48);
        for (let k = 0; k < fill; k++) {
          const idx = Math.floor(rand() * 64);
          if (board[idx] === 0) board[idx] = 1;
        }
      } else {
        const fill = Math.floor(rand() * 25);
        for (let k = 0; k < fill; k++) {
          const idx = Math.floor(rand() * 64);
          if (board[idx] === 0) board[idx] = 1 + Math.floor(rand() * 9);
        }
      }
      const fish = board
        .map((v, idx) => (v > 0 && !rocks.includes(idx) ? idx : -1))
        .filter((x) => x >= 0)
        .slice(0, 3);
      const targetSum = isMT ? 10 : undefined;
      hash.update(JSON.stringify(clearReefLines(board, { rocks, targetSum, fish })));
      const dSeed = (i * 2654435761 + 17) >>> 0;
      if (!isMT) {
        hash.update(JSON.stringify(dealKindReef3DTray(board, dSeed, 1 + (i % 14), rocks)));
      } else {
        hash.update(JSON.stringify(makeTenFinishingValues(board, rocks, 10)));
        hash.update(
          JSON.stringify(
            dealMakeTenReef3DTray(board, dSeed, rocks, {
              targetSum: 10,
              pinFirstValue: i % 4 === 0 ? 6 : undefined,
            }),
          ),
        );
      }
    }

    expect(inputs).toBe(1033);
    expect(tides).toBe(26);
    expect(deals).toBe(630);
    expect(hash.digest("hex")).toBe(BASE_PROGRAM_4_0_REPLAY_DIGEST);
  });
});
