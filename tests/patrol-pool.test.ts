/**
 * The proved pool for Worlds 2 to 6 (PP1.07 / issue #230; spec-palm-patrol: "Planning bot & certification"):
 * every saved seed of W2-1 to W6-8 replays through the real engine to a clear with 0 hearts lost, 3 stars
 * (aim 57.5% in World 2 up to 67.5% in World 6, no time limit) and no breather, Helper off and on. The
 * same drop watch as the proof runs on every replay: each wave but the last drops one bubble on the net
 * the spec names, of the kind the shields call for, and a missing leaf shield is never mended.
 * World 1's seeds replay in tests/patrol-bot.test.ts.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { decodeInputs } from "../src/arcade/games/palm-patrol/patrol/bot";
import { patrolAim, patrolResult, validPatrol } from "../src/arcade/games/palm-patrol/patrol/engine";
import { patrolLevels } from "../src/arcade/games/palm-patrol/patrol/levels";
import { HELPERS, replayLevel } from "../src/arcade/games/palm-patrol/patrol/prove";
import { provedPatrol } from "../src/arcade/games/palm-patrol/patrol/proved";

const proofs = JSON.parse(readFileSync("tests/fixtures/patrol-proofs.json", "utf8")) as { levels: Record<string, Record<string, { off: string; on: string }>> };

describe("the proved pool for Worlds 2 to 6", () => {
  for (const level of patrolLevels.filter((l) => l.world !== "w1"))
    it(`${level.id}: every saved seed replays to a clear with 0 hearts lost, 3 stars, no breather and every drop as the spec says, Helper off and on`, () => {
      expect(provedPatrol.levels[level.id]).toHaveLength(8);
      for (const seed of provedPatrol.levels[level.id])
        for (const helper of HELPERS) {
          const { state, problems, watch } = replayLevel(level, seed, helper, decodeInputs(proofs.levels[level.id][seed][helper ? "on" : "off"]));
          expect(problems, `${level.id} seed ${seed} helper ${helper}`).toEqual([]);
          expect(patrolResult(state)).toMatchObject({ cleared: true, stars: 3, helped: helper });
          expect(patrolAim(state)).toBeGreaterThanOrEqual(level.aim);
          // Every wave but the last dropped exactly one bubble.
          expect([...watch.drops.entries()].sort(([a], [b]) => a - b)).toEqual(Array.from({ length: level.waves - 1 }, (_, i) => [i + 1, 1]));
          if (level.shieldGap >= 0) expect(state.shields[level.shieldGap]).toBe(0);
          expect(validPatrol(state)).toBe(true);
        }
    });
});
