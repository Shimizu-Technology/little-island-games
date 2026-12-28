/**
 * RB1.13 (issue #587): Reef Builder's own entry wrapper, `"reef-builder": withReef3D({ … }, reef3DParts)`, against the
 * four own-entry wrapper rules and the hub's slot conditions:
 * - (a) with `REEF_3D` empty, the entry is dd8065e8's entry plus `savedRound`, every field the very value it was given,
 *   and `plays3D` false everywhere; plays.tsx's 2D entry text is dd8065e8's byte for byte;
 * - (b) every swapped field decides by level, with a mixed switch (one world on, one off);
 * - (c) nothing in the wiring runs when it loads, and loading plays.tsx loads no store, UI kit, Pause part or board for it;
 * - (d) only existing `ArcadePlay` fields plus `savedRound`, read against the `ArcadePlay` type itself; no `edgeToEdge`,
 *   no `lockUpright`.
 * The production entry, with a test-supplied `REEF_3D = new Set(["w1", "endless"])`, is checked on the real screen in
 * tests/reef-3d-wiring-screen.test.tsx.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import React from "react";
import { describe, expect, it, vi } from "vitest";
import { withReef3D, type Reef3DRoundProps, type Reef3DSwitch } from "../src/arcade/games/reef-builder/play/entry";
import { reefEagerClosure, reefRuntimeEdges } from "./helpers/reef-lazy-edges";
import { reef3DLevel } from "../src/arcade/games/reef-builder/play/levels3d";
import { reef3DTally, resetReef3DTally } from "../src/arcade/games/reef-builder/play/meter";
import { REEF2D_HELPER_FREE_PLAY, REEF3D_HELPER_FREE_PLAY, REEF3D_HELPER_WORLDS } from "../src/arcade/games/reef-builder/play/words";
import { reefLevel, reefLevels } from "../src/arcade/games/reef-builder/engine";
import { provedReef } from "../src/arcade/games/reef-builder/play/proved";
import { reef3DParts, reef3DServedSeed } from "../src/arcade/games/reef-builder/play/Round3D";
import type { ArcadeBoardProps, ArcadePlay } from "../src/arcade/plays";
import type { ArcadeLevel } from "../src/arcade/types";

const PLAY = "src/arcade/games/reef-builder/play";
/** Every PauseExtra here is a function component: called as the sheet would render it. */
const pauseOf = (p: ArcadePlay, level: ArcadeLevel | "endless") => (p.PauseExtra as (props: { level: ArcadeLevel | "endless" }) => React.ReactElement | null)({ level });
const all = [...reefLevels, "endless" as const];
const idOf = (l: ArcadeLevel | "endless") => (l === "endless" ? l : l.id);
/** The 2D entry exactly as plays.tsx gives it to `withReef3D` at dd8065e8, text from `{` to `}` (sha-256). */
const ENTRY_AT_DD8065E8 = "cac42d9638d1b506277f53813c6e25fb8d825119cb997e1527d262362bd5bead";

/** A stand-in 2D entry with today's values, and stand-in 3D parts that record what they were asked to draw. */
function parts() {
  const drawn: string[] = [];
  const Board2D = (p: ArcadeBoardProps) => { drawn.push(`2d:${idOf(p.level)}`); return null as never; };
  const Board3D = (p: ArcadeBoardProps) => { drawn.push(`3d:${idOf(p.level)}`); return null as never; };
  const Pause3D = () => null;
  const Teach3D = () => null as never;
  const entry: Omit<ArcadePlay, "savedRound"> = {
    helperDetail: "Show a fit points to a place that works. Same stars.",
    levels: reefLevels, level: reefLevel,
    speech: learning => (learning ? "arcade-reef-ten" : "arcade-reef-intro"),
    goal: level => level !== "endless" && level.world === "learn" ? "Make ten. Let the fish swim free." : "Fill a line. Let the fish swim free.",
    clearedTitle: "A happier little reef",
    learningSkill: () => null,
    Board: Board2D,
  };
  return { drawn, entry, Board2D, Board3D, Pause3D, Teach3D };
}

describe("(a) with REEF_3D empty, today's entry plus savedRound", () => {
  it("plays.tsx gives withReef3D dd8065e8's 2D entry, byte for byte, and only the 3D parts besides", () => {
    const plays = readFileSync("src/arcade/plays.tsx", "utf8");
    const at = plays.indexOf('"reef-builder": withReef3D({'), end = plays.indexOf('}, reef3DParts),\n  "shell-song"', at);
    expect(at).toBeGreaterThan(0);
    expect(end).toBeGreaterThan(at);
    const text = plays.slice(at + '"reef-builder": withReef3D('.length, end + 1);
    expect(createHash("sha256").update(text).digest("hex")).toBe(ENTRY_AT_DD8065E8);
    expect(plays).toContain('import { reef3DParts } from "./games/reef-builder/play/Round3D";');
    expect(readFileSync(`${PLAY}/Round3D.tsx`, "utf8")).toContain("export const reef3DParts = { Board3D: reef3DRound, Pause3D: reef3DPause, Teach3D: reef3DLesson } as const;");
  });

  it("keeps every field it is given and adds only savedRound, false for every level and Free Play, 3D parts and all", () => {
    const { entry, Board3D, Pause3D, Teach3D } = parts();
    for (const wrapped of [withReef3D(entry, { Board3D, Pause3D, Teach3D }), withReef3D(entry, { on: new Set(), Board3D, Pause3D, Teach3D })]) {
      expect(Object.keys(wrapped).sort()).toEqual([...Object.keys(entry), "savedRound"].sort());
      for (const k of Object.keys(entry) as (keyof typeof entry)[]) expect(wrapped[k], k).toBe(entry[k]);
      for (const level of all) expect(wrapped.savedRound!.plays3D(level), idOf(level)).toBe(false);
    }
  });
});

describe("(b) every swapped field decides by level (mixed switch)", () => {
  it("World 1 on and every other world off: Board, levels, level, Helper, header, weather, Pause, map, pictures and savedRound", () => {
    const { entry, drawn, Board3D, Pause3D } = parts();
    const mixed = withReef3D(entry, { on: new Set(["w1"]), Board3D, Pause3D });
    for (const level of all) {
      const id = idOf(level), on = level !== "endless" && level.world === "w1";
      expect(mixed.savedRound!.plays3D(level), id).toBe(on);
      mixed.Board({ level } as ArcadeBoardProps);
      expect(drawn.at(-1), id).toBe(`${on ? "3d" : "2d"}:${id}`);
      expect(mixed.headerMode!(level, { width: 393, height: 852, players: 1 }), id).toBe(on ? "controls" : undefined);
      expect(mixed.ownWeather!(level), id).toBe(on);
      const pause = pauseOf(mixed, level);
      expect(pause?.type ?? null, id).toBe(on ? Pause3D : null);
      expect(mixed.heroWithIslander!(level === "endless" ? level : level.world), id).toBe(on);
      if (level === "endless") {
        // Free Play stays 2D: the screen's own Free Play line, word for word.
        expect(mixed.helperDetail).toBeTypeOf("function");
        expect((mixed.helperDetail as (l: boolean, at?: ArcadeLevel | "endless") => string)(false, level)).toBe(REEF2D_HELPER_FREE_PLAY);
        continue;
      }
      // A 3D level carries the 3D table's star goals under the same id, world and name; a 2D level is today's object.
      const shown = mixed.level(level.id), listed = mixed.levels.find(l => l.id === level.id)!;
      if (on) {
        expect(shown, id).toBe(reef3DLevel(level.id));
        expect(listed, id).toBe(reef3DLevel(level.id));
        expect(shown.goals, id).toEqual([`Clear ${reef3DLevel(level.id)!.target} lines`, "Need one tide at most", "Need no tide"]);
        expect({ id: shown.id, world: shown.world, index: shown.index, name: shown.name }, id).toEqual({ id: level.id, world: level.world, index: level.index, name: level.name });
      } else {
        expect(shown, id).toBe(level);
        expect(listed, id).toBe(level);
      }
      expect((mixed.helperDetail as (l: boolean, at?: ArcadeLevel | "endless") => string)(level.world === "learn", level), id).toBe(on ? REEF3D_HELPER_WORLDS : entry.helperDetail);
    }
    expect(mixed.levels.map(l => l.id)).toEqual(reefLevels.map(l => l.id));
    expect(mixed.helperDetailInFreePlay).toBe(true);
    // Fields no world swaps are today's. `speech` decides by level (RB1.17, tests/reef-3d-lesson-wiring.test.ts).
    for (const k of ["goal", "clearedTitle", "learningSkill"] as const) expect(mixed[k], k).toBe(entry[k]);
  });

  it("Free Play and World 2 on: Free Play's Helper line and its Pause part, and World 1 back to 2D", () => {
    const { entry, Board3D, Pause3D } = parts();
    const other = withReef3D(entry, { on: new Set(["w2", "endless"]), Board3D, Pause3D });
    const helper = other.helperDetail as (l: boolean, at?: ArcadeLevel | "endless") => string;
    expect(helper(false, "endless")).toBe(REEF3D_HELPER_FREE_PLAY);
    expect(helper(false, reefLevel("w2-3"))).toBe(REEF3D_HELPER_WORLDS);
    expect(helper(false, reefLevel("w1-3"))).toBe(entry.helperDetail);
    // Make Ten keeps today's line until its own 3D board brings one (RB1.21).
    expect(helper(true, reefLevel("learn-2"))).toBe(entry.helperDetail);
    expect(helper(false)).toBe(entry.helperDetail);
    expect(pauseOf(other, "endless")!.type).toBe(Pause3D);
    expect(pauseOf(other, reefLevel("w1-2"))).toBeNull();
    expect(other.level("w1-2")).toBe(reefLevel("w1-2"));
    expect(other.level("w2-2")).toBe(reef3DLevel("w2-2"));
  });

  it("the level map starts a new frame tally (only 3D rounds count into it), and still calls the entry's own", () => {
    const { entry, Board3D } = parts(), own = vi.fn();
    const wrapped = withReef3D({ ...entry, onMap: own }, { on: new Set(["w1"]), Board3D });
    reef3DTally().frames = 12;
    wrapped.onMap!();
    expect(reef3DTally().frames).toBe(0);
    expect(own).toHaveBeenCalledTimes(1);
    resetReef3DTally();
  });
});

describe("(c) nothing runs when the wiring loads", () => {
  it("the entry, the 3D round, its Pause part and the pure modules declare only: imports, types, functions and constants", () => {
    const declaration = /^(import |export type |type |export const [\w$]+ = |const [\w$]+ = |let [\w$]+ = |export function |function |export class |class |export \{ )/;
    for (const file of ["entry.tsx", "Round3D.tsx", "RoundStore.tsx", "PauseExtra.tsx", "PauseMeter.tsx", "words.ts", "meter.ts", "idle.ts", "firstDrop.ts", "best.ts", "resume.ts", "lesson.ts", "lessonModes.ts", "lessonView.ts", "ShowMe.tsx"]) {
      const src = readFileSync(`${PLAY}/${file}`, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
      const top = src.split("\n").filter(l => l.length && !/^\s/.test(l) && !/^[})\]]/.test(l));
      for (const line of top) expect(line, `${file}: ${line}`).toMatch(declaration);
      // A constant at the top is data or a lazy component: never a call that does work as the module loads.
      for (const line of top.filter(l => /^(export )?(const|let) /.test(l))) {
        expect(line, `${file}: ${line}`).toMatch(/= (\(|\{|"|'|`|\d|-|new (Set|Map)(<[^>]*>)?\(|React\.lazy\(\(\) => import\(|emptyReef3DTally\(\)|REEF3D_IDLE_SLIDE_MS|\[)/);
      }
    }
  });
});

describe("(c) plays.tsx loads the 3D round light", () => {
  /** The four files of the Show me lesson (RB1.17): none of them loads with the arcade. */
  const LESSON_FILES = ["ShowMe.tsx", "lesson.ts", "lessonView.ts", "lessonModes.ts"].map((f) => `${PLAY}/${f}`);
  /**
   * Files `from` loads as it loads, read from the syntax tree (tests/helpers/reef-lazy-edges.ts): every import, export
   * and `require` it names and theirs, type-only ones aside; `import()` waits for a first draw.
   */
  const loadedWith = (from: string) => [...reefEagerClosure(from)].map((f) => path.normalize(f));
  /** Every package `file` loads with it. */
  const packagesOf = (file: string) => reefRuntimeEdges(file).filter((e) => e.eager && !e.to).map((e) => e.spec);

  it("the 3D round's store reads, board, Pause part and lesson load lazily, so tests and the arcade that load plays.tsx load none of them", () => {
    const loaded = loadedWith(`${PLAY}/Round3D.tsx`);
    expect(loaded).toContain(path.normalize(`${PLAY}/proved.ts`));
    // The one kit3d file it loads is the round cover's first-frame wait (#675), which loads only React.
    expect(loaded).toContain(path.normalize("src/arcade/kit3d/firstFrame.ts"));
    // Every edge it loads with is the React package: no app file, no other package, no side-effect import.
    expect(reefRuntimeEdges("src/arcade/kit3d/firstFrame.ts").filter((e) => e.eager).map((e) => ({ spec: e.spec, to: e.to }))).toEqual([{ spec: "react", to: undefined }]);
    const firstFrame = path.normalize("src/arcade/kit3d/firstFrame.ts");
    for (const f of loaded) {
      if (f === firstFrame) continue;
      expect(f, `Round3D.tsx loads ${f}`).not.toMatch(/src\/state\/|src\/components\/|reef-builder\/play\/(?:RoundStore|Board3D|PauseExtra|PauseMeter|ShowMe|Surface[\w.]*)\.tsx$|kit3d|\/three\//);
    }
    // Each drawn part is one edge, and that edge is an `import()` React.lazy waits on.
    for (const lazy of ["RoundStore", "Board3D", "PauseExtra", "ShowMe"]) {
      const edges = reefRuntimeEdges(`${PLAY}/Round3D.tsx`).filter((e) => e.to !== undefined && path.basename(e.to) === `${lazy}.tsx`);
      expect(edges.map((e) => [e.kind, e.lazy]), lazy).toEqual([["dynamic", true]]);
    }
  });

  it("plays.tsx loads none of the lesson's four files", () => {
    const arcade = loadedWith("src/arcade/plays.tsx");
    expect(arcade).toContain(path.normalize(`${PLAY}/entry.tsx`));
    expect(arcade).toContain(path.normalize(`${PLAY}/Round3D.tsx`));
    for (const f of LESSON_FILES) expect(arcade, `plays.tsx loads ${f}`).not.toContain(path.normalize(f));
  });

  it.each(["entry.tsx", "whole.ts"])("%s statically loads no store, UI kit, three, GL stage, board, lesson or Pause part", (file) => {
    const loaded = [...loadedWith(`${PLAY}/${file}`)].map(f => path.normalize(f));
    expect(loaded).toContain(path.normalize(`${PLAY}/choose.ts`));
    for (const f of loaded) {
      expect(f, `${file} loads ${f}`).not.toMatch(/src\/state\/|src\/components\/|\/three\/|GLStage|reef-builder\/play\/(?:RoundStore|Board3D|PauseExtra|PauseMeter|ShowMe|Surface[\w.]*)\.tsx$|reef-builder\/play\/(?:lesson|lessonView|lessonModes)\.ts$/);
      // Packages are named, not resolved: none of the 3D ones is among what loads.
      for (const spec of packagesOf(f)) expect(spec, `${f} imports ${spec}`).not.toMatch(/^(?:three|expo-gl|expo-constants)(?:\/|$)/);
    }
  });
});

describe("(d) only ArcadePlay's own fields plus savedRound", () => {
  it("reads every key the wrapper gives against the ArcadePlay type, and adds only the issue's fields", () => {
    const plays = readFileSync("src/arcade/plays.tsx", "utf8");
    const body = plays.slice(plays.indexOf("export type ArcadePlay = {"), plays.indexOf("\n};", plays.indexOf("export type ArcadePlay = {")));
    const declared = new Set([...body.matchAll(/^ {2}(?:get )?([A-Za-z]\w*)\??[:(]/gm)].map(m => m[1]));
    expect(declared.has("savedRound")).toBe(true);
    expect(declared.has("edgeToEdge")).toBe(true);
    const { entry, Board3D, Pause3D, Teach3D } = parts();
    const allowed = ["Board", "levels", "level", "goal", "speech", "headerMode", "ownLesson", "Teach", "teachingDetail", "PauseExtra", "onMap", "heroWithIslander", "ownWeather", "helperDetail", "helperDetailInFreePlay", "savedRound"];
    for (const on of [new Set<"w1" | "endless">(["w1", "endless"]), new Set<"w1">(["w1"]), new Set<never>()]) {
      const wrapped = withReef3D(entry, { on, Board3D, Pause3D, Teach3D });
      for (const k of Object.keys(wrapped)) expect(declared.has(k), k).toBe(true);
      const swapped = Object.keys(wrapped).filter(k => (wrapped as Record<string, unknown>)[k] !== (entry as Record<string, unknown>)[k]);
      for (const k of swapped) expect(allowed, k).toContain(k);
      expect(wrapped).not.toHaveProperty("edgeToEdge");
      expect(wrapped).not.toHaveProperty("lockUpright");
      expect(wrapped).not.toHaveProperty("lockSideways");
    }
  });
});

describe("RB1.19 world cards and served seeds", () => {
  const allWorlds: Reef3DSwitch = new Set(["w1", "w2", "w3", "w4", "w5", "w6", "endless"]);

  it("keeps all 48 identities and gives only enabled cards their tide goals, goal line and Helper words", () => {
    const { entry, Board3D } = parts();
    const worlds = reefLevels.filter(level => level.world !== "learn");
    expect(worlds).toHaveLength(48);
    for (const on of [new Set(), new Set(["w1", "endless"]), new Set(["w4"]), allWorlds] as Reef3DSwitch[]) {
      const play = withReef3D(entry, { on, Board3D });
      expect(play.levels.map(l => l.id)).toEqual(reefLevels.map(l => l.id));
      for (const level of worlds) {
        const card = play.level(level.id);
        const enabled = on.has(level.world);
        expect(play.levels.find(l => l.id === level.id), level.id).toBe(card);
        expect(card, level.id).toMatchObject({ id: level.id, world: level.world, name: level.name });
        if (enabled) expect(card.goals, level.id).toEqual([`Clear ${level.target} lines`, "Need one tide at most", "Need no tide"]);
        else expect(card, level.id).toBe(level);
        const goal = !enabled || level.world === "w1" ? entry.goal!(level, false)
          : level.world === "w2" || level.world === "w3" ? "Fill lines to let the fish swim free."
            : "Fill a line around the rocks. Rocks stay put.";
        expect(play.goal!(card, false), level.id).toBe(goal);
        const helper = typeof play.helperDetail === "function" ? play.helperDetail(false, card) : play.helperDetail;
        expect(helper, level.id).toBe(enabled ? REEF3D_HELPER_WORLDS : entry.helperDetail);
      }
    }
  });

  it("sends only the eight certified seeds through the round's seed adapter for all 40 newly drawn levels", () => {
    const { entry } = parts();
    const play = withReef3D(entry, { on: allWorlds, ...reef3DParts });
    const levels = play.levels.filter(l => l.world !== "learn" && l.world !== "w1");
    expect(levels).toHaveLength(40);
    for (const level of levels) {
      expect(play.savedRound?.plays3D(level), level.id).toBe(true);
      const served = Array.from({ length: 32 }, (_, entropy) => reef3DServedSeed(level, entropy + 4096));
      expect([...new Set(served)], level.id).toEqual(provedReef.levels[level.id]);
    }
  });

  it("gives Free Play only the enabled scenery in map order, including Little Lagoon at the checkpoint", () => {
    const { entry } = parts();
    const Board3D = vi.fn((_props: Reef3DRoundProps) => null as never);
    const props = { level: "endless" } as ArcadeBoardProps;
    withReef3D(entry, { on: new Set(["w1", "endless"]), Board3D }).Board(props);
    expect(Board3D.mock.lastCall?.[0].sceneryCycle).toEqual(["w1"]);
    withReef3D(entry, { on: allWorlds, Board3D }).Board(props);
    expect(Board3D.mock.lastCall?.[0].sceneryCycle).toEqual(["w1", "w2", "w3", "w4", "w5", "w6"]);
  });
});
