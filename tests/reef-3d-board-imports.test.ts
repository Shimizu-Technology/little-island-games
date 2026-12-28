/**
 * RB1.12 (issue #586): the 3D Reef board imports nothing from the 2D game, the Reef switch or entry wiring, another
 * game's folder or the store, and reads no clock and no unseeded randomness (the stage's frame clock is its only time).
 *
 * RB1.13 (issue #587) wires it behind `REEF_3D`: the one app file that loads it is play/Round3D.tsx, and only through a
 * lazy `import("./Board3D")`, so the lagoon and three load the first time a 3D round draws, never with the arcade. The
 * board's idle prompt (idle.ts) is one of its files.
 *
 * RB1.17 (issue #591): the Show me lesson plays the board's own run on a lesson reef, so its round and framing
 * (lesson.ts, lessonView.ts) use band.ts and run.ts, never Board3D.tsx. They are reached only through the lesson's
 * picture, ShowMe.tsx, which only play/Round3D.tsx loads, lazily: still nothing of the board loads with the arcade.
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
  `${DIR}/idle.ts`,
] as const;
const BOARD = new Set<string>(REEF3D_BOARD_FILES);
const REEF = "src/arcade/games/reef-builder/";
const LESSON = [`${DIR}/lesson.ts`, `${DIR}/lessonView.ts`];
const SHOW_ME = `${DIR}/ShowMe.tsx`;

/** Runtime imports reached from `entry` without leaving Reef Builder's folder. */
function reefClosure(entry: string): string[] {
  const seen = new Set([entry]), queue = [entry];
  for (let i = 0; i < queue.length; i++) {
    for (const e of edgesOf(".", queue[i])) if (e.to && !e.typeOnly && e.to.startsWith(REEF) && !seen.has(e.to)) { seen.add(e.to); queue.push(e.to); }
  }
  return [...seen];
}

describe("RB1.12 the 3D Reef board imports only what it may, and RB1.13 loads it only lazily behind REEF_3D", () => {
  it("only play/Round3D.tsx (Board3D.tsx, lazily) and the Show me lesson behind it import a board module, from any folder, static or dynamic", () => {
    const all = appFiles(".");
    const users = all.filter((f) => !BOARD.has(f) && edgesOf(".", f).some((e) => e.to !== undefined && BOARD.has(e.to)));
    expect([...users].sort()).toEqual([`${DIR}/Round3D.tsx`, ...LESSON].sort());
    // The lesson's round and framing use the board's run and framing, never the board's view.
    for (const f of LESSON) expect(edgesOf(".", f).filter((e) => e.to === `${DIR}/Board3D.tsx`), f).toEqual([]);
    // Only the lesson reaches them, and only Round3D.tsx reaches the lesson, through a lazy import("./ShowMe").
    const lessonUsers = all.filter((f) => !LESSON.includes(f) && edgesOf(".", f).some((e) => e.to !== undefined && LESSON.includes(e.to)));
    expect(lessonUsers).toEqual([SHOW_ME]);
    expect(all.filter((f) => edgesOf(".", f).some((e) => e.to === SHOW_ME))).toEqual([`${DIR}/Round3D.tsx`]);
    expect(readFileSync(`${DIR}/Round3D.tsx`, "utf8")).toMatch(/React\.lazy\(\(\) => import\("\.\/ShowMe"\)/);
    expect(readFileSync(`${DIR}/Round3D.tsx`, "utf8")).not.toMatch(/from\s+["']\.\/ShowMe["']/);
    const edges = edgesOf(".", `${DIR}/Round3D.tsx`).filter((e) => e.to !== undefined && BOARD.has(e.to));
    expect(edges.map((e) => e.to)).toEqual([`${DIR}/Board3D.tsx`]);
    // The one edge is the lazy `import("./Board3D")`: no binding is imported statically.
    expect(readFileSync(`${DIR}/Round3D.tsx`, "utf8")).toMatch(/React\.lazy\(\(\) => import\("\.\/Board3D"\)/);
    expect(readFileSync(`${DIR}/Round3D.tsx`, "utf8")).not.toMatch(/from\s+["']\.\/Board3D["']/);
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
