/**
 * Reef Builder 3D layout and gesture import guard (RB1.07, issue #581).
 *
 * Ensures `play/layout.ts` and `play/gesture.ts` stay strictly pure, import only their allowed
 * dependencies (`roundHeaderFit.ts` for layout advances, `engine3d.ts` for `resolveDropSpot`),
 * never touch screen, store, renderer, choose, entry, shell-song or the 2D game, never read a
 * clock or `Math.random`, and are not imported by any app file yet, from any folder, by any
 * relative path, static or dynamic.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { REEF_3D } from "../src/arcade/games/reef-builder/play/choose";
import { appFiles, closure, edgesOf } from "./helpers/import-graph";

const DIR = "src/arcade/games/reef-builder/play";
const LAYOUT = `${DIR}/layout.ts`;
const GESTURE = `${DIR}/gesture.ts`;
const MINE = [LAYOUT, GESTURE] as const;
/**
 * RB1.12's 3D board (issue #586) and RB1.13's idle prompt (idle.ts, issue #587), which the board draws, are the only
 * places that import layout.ts and gesture.ts. Since RB1.13 the board is wired behind `REEF_3D`, reached only through
 * play/Round3D.tsx's lazy import (`tests/reef-3d-board-imports.test.ts`). RB1.16's accessible tray and reef
 * (ReaderReef.tsx, issue #590) reads the layout's rectangle type.
 */
const BOARD = new Set([`${DIR}/Board3D.tsx`, `${DIR}/band.ts`, `${DIR}/run.ts`, `${DIR}/idle.ts`, `${DIR}/ReaderReef.tsx`]);
/**
 * RB1.17's Show me lesson (issue #591) plays the board's own run on a lesson reef, so its round frames the board with
 * layout.ts and steers it with gesture.ts; its picture and modes name the layout's modes as a type. The lesson is reached
 * only through play/Round3D.tsx's lazy `import("./ShowMe")` (tests/reef-3d-board-imports.test.ts).
 */
const LESSON = { layout: [`${DIR}/ShowMe.tsx`, `${DIR}/lesson.ts`, `${DIR}/lessonModes.ts`, `${DIR}/lessonView.ts`], gesture: [`${DIR}/lesson.ts`], typesOnly: [`${DIR}/ShowMe.tsx`, `${DIR}/lessonModes.ts`] };

const ALLOWED_EDGES: Readonly<Record<string, readonly string[]>> = {
  [LAYOUT]: [
    `${DIR}/corals.ts`,
    `${DIR}/state.ts`,
    // RB1.16's sideways tray rule, shared with the lagoon's framing (three/view.ts).
    `${DIR}/traySize.ts`,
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

  it("no app file but the 3D board, its idle prompt and the Show me lesson imports layout.ts or gesture.ts, from any folder, static or dynamic", () => {
    const allApp = appFiles(".");
    const layoutUsers = allApp.filter(
      (f) =>
        f !== LAYOUT &&
        f !== GESTURE &&
        !BOARD.has(f) &&
        // Any import of layout.ts, from any folder, static or dynamic, names "layout" in its
        // path, so this text filter only skips files that cannot import it.
        /layout/.test(readFileSync(f, "utf8")) &&
        edgesOf(".", f).some((e) => e.to === LAYOUT),
    );
    expect([...layoutUsers].sort()).toEqual([...LESSON.layout].sort());
    // The lesson's picture and its modes take only the layout's types.
    for (const f of LESSON.typesOnly) for (const e of edgesOf(".", f).filter((x) => x.to === LAYOUT)) expect(e.typeOnly, f).toBe(true);

    // Even gesture.ts only imports types from layout.ts (zero runtime coupling).
    const gestureToLayout = edgesOf(".", GESTURE).filter((e) => e.to === LAYOUT);
    expect(gestureToLayout.length).toBeGreaterThan(0);
    for (const edge of gestureToLayout) {
      expect(edge.typeOnly).toBe(true);
    }

    const gestureUsers = allApp.filter(
      (f) =>
        f !== GESTURE &&
        !BOARD.has(f) &&
        /gesture/.test(readFileSync(f, "utf8")) &&
        edgesOf(".", f).some((e) => e.to === GESTURE),
    );
    expect(gestureUsers).toEqual(LESSON.gesture);
  });

  it("switches on exactly World 1 and Free Play", () => {
    expect([...REEF_3D]).toEqual(["w1", "endless"]);
  });
});
