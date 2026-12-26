/**
 * Reef Builder 3D layout and gesture import guard (RB1.07, issue #581).
 *
 * Ensures `play/layout.ts` and `play/gesture.ts` stay strictly pure, import only their allowed
 * dependencies (`roundHeaderFit.ts` for layout advances, `engine3d.ts` for `resolveDropSpot`),
 * never touch screen, store, renderer, choose, entry, shell-song or the 2D game, never read a
 * clock or `Math.random`, and are not imported by any app file yet (including siblings in
 * `play/`, parsed regardless of relative import path).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { REEF_3D } from "../src/arcade/games/reef-builder/play/choose";
import { appFiles, closure, edgesOf } from "./helpers/import-graph";

const DIR = "src/arcade/games/reef-builder/play";
const LAYOUT = `${DIR}/layout.ts`;
const GESTURE = `${DIR}/gesture.ts`;
const MINE = [LAYOUT, GESTURE] as const;

const ALLOWED_EDGES: Readonly<Record<string, readonly string[]>> = {
  [LAYOUT]: [
    `${DIR}/corals.ts`,
    `${DIR}/state.ts`,
    "src/arcade/roundHeaderFit.ts",
  ],
  [GESTURE]: [
    `${DIR}/corals.ts`,
    `${DIR}/engine3d.ts`,
    `${DIR}/layout.ts`,
    `${DIR}/state.ts`,
  ],
};

describe("RB1.07 Reef 3D layout and gesture purity and unwired guard", () => {
  it.each(MINE)("%s names only allowed modules and never reaches screen, store, renderer, shell-song or 2D game", (file) => {
    const edges = edgesOf(".", file);
    const targets = [...new Set(edges.map((e) => e.to ?? e.spec))].sort();
    expect(targets).toEqual([...ALLOWED_EDGES[file]].sort());
    for (const edge of edges) {
      expect(edge.to, `${file} -> ${edge.spec}`).toBeDefined();
    }

    const runtimeReach = closure(".", file);
    for (const reached of runtimeReach) {
      expect(reached).not.toMatch(/shell-song|ArcadeScreen|plays\.tsx|progress\.ts|registry\.ts|src\/state\/|kit3d|\/three\/|reef-builder\/(?:engine|View|geometry|illustrated)\.tsx?$/);
    }

    const src = readFileSync(file, "utf8");
    expect(src).not.toMatch(/\bMath\.random\b|\bDate\.now\b|\bnew\s+Date\b|\bperformance\.now\b|\bsetTimeout\b|\bsetInterval\b/);
  });

  it("layout.ts imports headerLines from roundHeaderFit.ts (no copied advance table) and gesture.ts calls engine3d.ts's resolveDropSpot", () => {
    const layoutSrc = readFileSync(LAYOUT, "utf8");
    expect(layoutSrc).toMatch(/import\s*\{[^}]*\bheaderLines\b[^}]*\}\s*from\s*["']\.\.\/\.\.\/\.\.\/roundHeaderFit["']/);
    expect(layoutSrc).not.toMatch(/\bEXTRA_BOLD\b|\bSEMI_BOLD\b|557|1120/);

    const gestureSrc = readFileSync(GESTURE, "utf8");
    expect(gestureSrc).toMatch(/import\s*\{[^}]*\bresolveDropSpot\b[^}]*\}\s*from\s*["']\.\/engine3d["']/);
    expect(gestureSrc).toMatch(/\bresolveDropSpot\(/);
  });

  it("no app file imports layout.ts or gesture.ts yet (all siblings in play/ are parsed regardless of path)", () => {
    const allApp = appFiles(".");
    const layoutUsers = allApp.filter(
      (f) =>
        f !== LAYOUT &&
        f !== GESTURE &&
        (f.startsWith(`${DIR}/`) || /reef-builder\/play\/layout|['"]\.\/layout['"]/.test(readFileSync(f, "utf8"))) &&
        edgesOf(".", f).some((e) => e.to === LAYOUT),
    );
    expect(layoutUsers).toEqual([]);

    // Even gesture.ts only imports types from layout.ts (zero runtime coupling).
    const gestureToLayout = edgesOf(".", GESTURE).filter((e) => e.to === LAYOUT);
    expect(gestureToLayout.length).toBeGreaterThan(0);
    for (const edge of gestureToLayout) {
      expect(edge.typeOnly).toBe(true);
    }

    const gestureUsers = allApp.filter(
      (f) =>
        f !== GESTURE &&
        (f.startsWith(`${DIR}/`) || /reef-builder\/play\/gesture|['"]\.\/gesture['"]/.test(readFileSync(f, "utf8"))) &&
        edgesOf(".", f).some((e) => e.to === GESTURE),
    );
    expect(gestureUsers).toEqual([]);
  });

  it("keeps REEF_3D empty", () => {
    expect(REEF_3D.size).toBe(0);
  });
});
