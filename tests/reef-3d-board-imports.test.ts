/**
 * RB1.12 (issue #586): the 3D Reef board stays off. No app file imports it, from any folder, static or dynamic; it
 * imports nothing from the 2D game, the Reef switch or entry wiring, another game's folder or the store; and it reads
 * no clock and no unseeded randomness (the stage's frame clock is its only time).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { REEF_3D } from "../src/arcade/games/reef-builder/play/choose";
import { appFiles, edgesOf } from "./helpers/import-graph";

const DIR = "src/arcade/games/reef-builder/play";
const REEF3D_BOARD_FILES = [
  `${DIR}/Board3D.tsx`,
  `${DIR}/band.ts`,
  `${DIR}/run.ts`,
  `${DIR}/touchSurface.ts`,
  `${DIR}/Surface.tsx`,
  `${DIR}/Surface.native.tsx`,
  `${DIR}/Surface.web.tsx`,
] as const;
const BOARD = new Set<string>(REEF3D_BOARD_FILES);
const REEF = "src/arcade/games/reef-builder/";

/** Runtime imports reached from `entry` without leaving Reef Builder's folder. */
function reefClosure(entry: string): string[] {
  const seen = new Set([entry]), queue = [entry];
  for (let i = 0; i < queue.length; i++) {
    for (const e of edgesOf(".", queue[i])) if (e.to && !e.typeOnly && e.to.startsWith(REEF) && !seen.has(e.to)) { seen.add(e.to); queue.push(e.to); }
  }
  return [...seen];
}

describe("RB1.12 the 3D Reef board is unwired and imports only what it may", () => {
  it("no app file outside the board imports any board module, from any folder, static or dynamic", () => {
    const users = appFiles(".").filter((f) => !BOARD.has(f) && edgesOf(".", f).some((e) => e.to !== undefined && BOARD.has(e.to)));
    expect(users).toEqual([]);
    expect(REEF_3D.size).toBe(0);
  });

  it.each(REEF3D_BOARD_FILES)("%s reaches no 2D game, switch, entry, other game, store or screen module, and reads no clock", (file) => {
    for (const edge of edgesOf(".", file)) {
      const to = edge.to ?? edge.spec;
      expect(to, `${file} -> ${edge.spec}`).not.toMatch(/reef-builder\/(?:engine|View|geometry|illustrated)\.tsx?$|reef-builder\/legacy\/|play\/choose\.ts$|play\/entry\.tsx$|ArcadeScreen|registry\.ts$|src\/state\//);
      expect(to, `${file} -> ${edge.spec}`).not.toMatch(/src\/arcade\/games\/(?!reef-builder\/)/);
      // The shared screen's types and the outfit ids only as types.
      if (/plays\.tsx$|progress\.ts$/.test(to)) expect(edge.typeOnly, `${file} -> ${edge.spec}`).toBe(true);
    }
    // Following its runtime imports inside Reef Builder's own folder, nothing it reaches is the 2D game, the switch or
    // the entry wiring. (The child's Islander look comes from the store, as on every 3D board; the store's own imports
    // are the app's, not the board's, so the walk stays inside the folder.)
    for (const reached of reefClosure(file)) {
      expect(reached, `${file} reaches ${reached}`).not.toMatch(/reef-builder\/(?:engine|View|geometry|illustrated)\.tsx?$|reef-builder\/legacy\/|play\/choose\.ts$|play\/entry\.tsx$/);
    }
    const src = readFileSync(file, "utf8");
    expect(src).not.toMatch(/\bMath\.random\b|\bDate\.now\b|\bnew\s+Date\b|\bperformance\.now\b|\bsetTimeout\b|\bsetInterval\b/);
  });
});
