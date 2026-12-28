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
 * Review 1 of #676: each lazy edge is read from the syntax tree (tests/helpers/reef-lazy-edges.ts), so an `export from`
 * or a `require()` beside the lazy `import()` counts as the eager edge it is; and all four of the lesson's files
 * (lessonModes.ts too) are reached only behind ShowMe.tsx.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { REEF_3D } from "../src/arcade/games/reef-builder/play/choose";
import { appFiles, edgesOf } from "./helpers/import-graph";
import { reefRuntimeEdges, type ReefEdge } from "./helpers/reef-lazy-edges";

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
  // RB1.16 (issue #590): the screen reader's words and queue, the web keys, and the accessible tray and reef.
  `${DIR}/a11y.ts`,
  `${DIR}/keys.ts`,
  `${DIR}/ReaderReef.tsx`,
  `${DIR}/ReefTotals.tsx`,
] as const;
const BOARD = new Set<string>(REEF3D_BOARD_FILES);
const REEF = "src/arcade/games/reef-builder/";
const LESSON = [`${DIR}/lesson.ts`, `${DIR}/lessonView.ts`];
const SHOW_ME = `${DIR}/ShowMe.tsx`;
/** The lesson's files behind ShowMe.tsx: its round, framing and table of which levels have it. */
const BEHIND_SHOW_ME = [...LESSON, `${DIR}/lessonModes.ts`];
/** Every runtime edge among `edges` that reaches `to`, as [from, kind, lazy]. */
const edgesTo = (edges: readonly ReefEdge[], to: string) => edges.filter((e) => e.to === to).map((e) => [e.from, e.kind, e.lazy]);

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
    // Only the lesson reaches its files (lessonModes.ts too), and only Round3D.tsx reaches the lesson.
    const runtime = all.flatMap((f) => reefRuntimeEdges(f));
    const lessonUsers = [...new Set(runtime.filter((e) => !BEHIND_SHOW_ME.includes(e.from) && e.to !== undefined && BEHIND_SHOW_ME.includes(e.to)).map((e) => e.from))];
    expect(lessonUsers).toEqual([SHOW_ME]);
    // Exactly one runtime edge in the whole app reaches ShowMe.tsx, and one Board3D.tsx: Round3D.tsx's `import()`,
    // inside React.lazy. An export-from, a require() or a second import beside it would be an edge of its own.
    expect(edgesTo(runtime, SHOW_ME)).toEqual([[`${DIR}/Round3D.tsx`, "dynamic", true]]);
    expect(edgesTo(runtime, `${DIR}/Board3D.tsx`)).toEqual([[`${DIR}/Round3D.tsx`, "dynamic", true]]);
    const edges = edgesOf(".", `${DIR}/Round3D.tsx`).filter((e) => e.to !== undefined && BOARD.has(e.to));
    expect(edges.map((e) => e.to)).toEqual([`${DIR}/Board3D.tsx`]);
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
