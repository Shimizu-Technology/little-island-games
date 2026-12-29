/**
 * RB1.08 (#582) SF3 strong import-graph isolation, purity and unwired guard.
 *
 * Follows `tests/reef-3d-play-imports.test.ts`: parses every app file whose text mentions
 * `bot` or `hint` through `edgesOf` (static, export-from, `require()`, dynamic `import()`,
 * from any folder, by any relative path), checks exact `ALLOWED_EDGES` and runtime `closure`
 * for `play/rulesFast.ts`, `play/bot.ts`, and `play/hint.ts`, pins the shipped `REEF_3D` checkpoint,
 * and proves with isolated temp probes that imports from `reef-builder/View.tsx`'s folder and
 * `reef-builder/three/` are caught loudly.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { REEF_3D } from "../src/arcade/games/reef-builder/play/choose";
import { appFiles, closure, edgesOf } from "./helpers/import-graph";

const DIR = "src/arcade/games/reef-builder/play";
const BOT = `${DIR}/bot.ts`;
const HINT = `${DIR}/hint.ts`;
const RULES_FAST = `${DIR}/rulesFast.ts`;

const ALLOWED_EDGES: Readonly<Record<string, readonly string[]>> = {
  [RULES_FAST]: [`${DIR}/corals.ts`],
  [BOT]: [
    "src/arcade/types.ts",
    `${DIR}/clear.ts`,
    `${DIR}/corals.ts`,
    `${DIR}/engine3d.ts`,
    `${DIR}/levels3d.ts`,
    `${DIR}/rulesFast.ts`,
    `${DIR}/state.ts`,
  ],
  [HINT]: [`${DIR}/bot.ts`, `${DIR}/engine3d.ts`, `${DIR}/state.ts`],
};

/**
 * RB1.12's board run (issue #586) plans "Show a fit" with hint.ts; it is itself unwired: no app file imports the board
 * (`tests/reef-3d-board-imports.test.ts`), so the hint and the bot still reach no screen.
 */
const BOARD_RUN = `${DIR}/run.ts`;

function findBotOrHintImporters(root: string): { readonly botUsers: string[]; readonly hintUsers: string[] } {
  const botUsers: string[] = [];
  const hintUsers: string[] = [];
  for (const file of appFiles(root)) {
    if (file === HINT || file === BOARD_RUN) continue;
    const text = readFileSync(path.join(root, file), "utf8");
    const mentionsBot = file !== BOT && /bot/.test(text);
    const mentionsHint = /hint/.test(text);
    if (!mentionsBot && !mentionsHint) continue;
    const edges = edgesOf(root, file);
    if (mentionsBot && edges.some((e) => e.to === BOT)) botUsers.push(file);
    if (mentionsHint && edges.some((e) => e.to === HINT)) hintUsers.push(file);
  }
  return { botUsers, hintUsers };
}

describe("RB1.08 SF3 strong import-graph isolation, purity and unwired guard", () => {
  it.each([RULES_FAST, BOT, HINT])(
    "%s names only allowed modules, never reaches screen/store/renderer/2D/canoe-cargo, and uses zero clock/Math.random",
    (file) => {
      const edges = edgesOf(".", file);
      const targets = [...new Set(edges.map((e) => e.to ?? e.spec))].sort();
      expect(targets).toEqual([...ALLOWED_EDGES[file]].sort());
      for (const edge of edges) {
        expect(edge.to, `${file} -> ${edge.spec}`).toBeDefined();
      }

      const runtimeReach = closure(".", file);
      for (const reached of runtimeReach) {
        expect(reached).not.toMatch(
          /shell-song|canoe-cargo|ArcadeScreen|plays\.tsx|progress\.ts|registry\.ts|src\/state\/|kit3d|\/three\/|choose\.ts|entry\.tsx|reef-builder\/(?:engine|View|geometry|illustrated)\.tsx?$/,
        );
      }

      const src = readFileSync(file, "utf8");
      expect(src).not.toMatch(
        /\bMath\.random\b|\bDate\.now\b|\bnew\s+Date\b|\bperformance\.now\b|\bsetTimeout\b|\bsetInterval\b/,
      );
    },
  );

  it("no app file but RB1.12's unwired board run imports bot.ts or hint.ts from any folder, static or dynamic, and catches probes in View.tsx folder and three/", () => {
    const live = findBotOrHintImporters(".");
    expect(live.botUsers).toEqual([]);
    expect(live.hintUsers).toEqual([]);
    expect([...REEF_3D]).toEqual(["w1", "endless"]);

    // Prove the guard catches static, dynamic import(), and require() probes in View.tsx's folder and three/.
    const probeRoot = mkdtempSync(path.join(tmpdir(), "reef-rb108-import-probe-"));
    try {
      const playDir = path.join(probeRoot, DIR);
      const reefDir = path.join(probeRoot, "src/arcade/games/reef-builder");
      const threeDir = path.join(reefDir, "three");
      mkdirSync(playDir, { recursive: true });
      mkdirSync(threeDir, { recursive: true });

      writeFileSync(path.join(playDir, "bot.ts"), "export const x = 1;\n");
      writeFileSync(path.join(playDir, "hint.ts"), 'import { x } from "./bot"; export const y = x;\n');

      // Probe 1: sibling to View.tsx using static import of ./play/bot and dynamic import of ./play/hint
      writeFileSync(
        path.join(reefDir, "View.tsx"),
        'import { x } from "./play/bot";\nexport const load = () => import("./play/hint");\nexport const v = x;\n',
      );
      // Probe 2: inside three/ using static import of ../play/bot and require("../play/hint")
      writeFileSync(
        path.join(threeDir, "ProbeScene.ts"),
        'import { x } from "../play/bot";\nexport const h = require("../play/hint");\nexport const s = x;\n',
      );

      const caught = findBotOrHintImporters(probeRoot);
      expect(caught.botUsers).toEqual([
        "src/arcade/games/reef-builder/View.tsx",
        "src/arcade/games/reef-builder/three/ProbeScene.ts",
      ]);
      expect(caught.hintUsers).toEqual([
        "src/arcade/games/reef-builder/View.tsx",
        "src/arcade/games/reef-builder/three/ProbeScene.ts",
      ]);
    } finally {
      rmSync(probeRoot, { recursive: true, force: true });
    }
  });
});
