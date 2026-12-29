/**
 * SS1.08 (issue #607): Shell Song's rows in the difficulty table (src/arcade/boundaries.ts) and its notes in
 * src/arcade/restBeats.ts follow `SONG_3D` (play/choose.ts) level by level, at the three stages (spec-shell-song:
 * "What each game measure does", "Rest beats" and *Off switch*). Each stage's switch is handed in through a mock of
 * play/choose.ts, independent of the shipped checkpoint.
 *
 *   Empty, as it ships: today's 2D rows and all four 2D notes (w2-1, w3-1, w4-1, w5-1), exactly as before.
 *   Checkpoint, World 1 and Free Play on: World 1 reads the 3D rows and Worlds 2 to 6 keep today's, so the w2-1 note
 *   retires and the other three stay.
 *   All worlds: every level reads the 3D rows; w2-1, w3-1 and w4-1 retire, and w5-1 carries a units note and a phrases
 *   note beside it.
 *
 * AR-02 at every stage: song counts never fall at a world entry except where Shell Song's own `phrases` rest beat
 * names the fall (only W5-1, in 3D), the note length never slows, and W5-8 has at least W4-8's songs.
 */
import { afterAll, describe, expect, it, vi } from "vitest";
import type { EasingNote, GameTable, LevelRow } from "../src/arcade/boundaries";
import { songLevel } from "../src/arcade/games/shell-song/engine";
import { createSong3DEngine, type Song3DEngine } from "../src/arcade/games/shell-song/song/engine";
import { song3DLevel, song3DRules } from "../src/arcade/games/shell-song/song/levels3d";
import { allLevelIds, levelNumber, worldOf, type LevelId, type WorldId } from "../src/arcade/types";
import { playSong, run, step, toTurn, untilNext, up } from "./helpers/song-3d-drive";

const CHOOSE = "../src/arcade/games/shell-song/play/choose";
afterAll(() => {
  vi.doUnmock(CHOOSE);
  vi.resetModules();
});

type On = (WorldId | "endless")[];
const CHECKPOINT: On = ["w1", "endless"];
const ALL: On = ["w1", "w2", "w3", "w4", "w5", "w6", "learn", "endless"];
const STAGES: [string, On][] = [["empty", []], ["checkpoint", CHECKPOINT], ["all worlds", ALL]];

/** The difficulty table and the notes as they build when exactly these Shell Song worlds play 3D. */
async function build(on: On) {
  vi.resetModules();
  vi.doMock(CHOOSE, () => ({ SONG_3D: new Set(on) as ReadonlySet<WorldId | "endless"> }));
  const boundaries = await import("../src/arcade/boundaries");
  const { restBeats } = await import("../src/arcade/restBeats");
  vi.doUnmock(CHOOSE);
  const tables = boundaries.buildBoundaryTables();
  const shell = tables.find(t => t.game === "shell-song")!;
  return { boundaries, restBeats, tables, shell, notes: restBeats.filter(n => n.game === "shell-song") };
}
type Stage = Awaited<ReturnType<typeof build>>;
/**
 * Each stage's tables are built once and shared by every test in this file: building every game's table is the slow
 * part. No test changes what it is given; the probes below edit copies.
 */
const built = new Map<string, Promise<Stage>>();
const stage = (on: On) => {
  const key = on.join(" ");
  if (!built.has(key)) built.set(key, build(on));
  return built.get(key)!;
};
const at = (m: Stage, id: LevelId) => m.shell.rows.find(r => r.level === id)!.values;
const noteKeys = (notes: readonly EasingNote[]) => notes.map(n => `${n.level} ${n.metric}`);
const shellEasings = (m: Stage, tables: readonly GameTable[] = m.tables) => m.boundaries.easings(tables).filter(e => e.game === "shell-song").map(e => `${e.level} ${e.metric}`);
/** Copy the tables and change Shell Song values at one level. */
const edit = (m: Stage, level: LevelId, values: LevelRow["values"]): GameTable[] => m.tables.map(t => t.game !== "shell-song" ? t : { ...t, rows: t.rows.map(r => r.level !== level ? r : { ...r, values: { ...r.values, ...values } }) });

/** Today's 2D numbers for a level: a perfect round on today's engine, as program/4.0 read them. */
const today = (m: Stage, id: LevelId) => {
  const l = songLevel(id), play = m.boundaries.songUnits(l);
  return { shells: l.shells, units: play.longestUnits, phrases: l.rounds, noteMs: play.firstNoteMs, noteMsPeak: play.fastestNoteMs };
};
/** The 3D rows by value, half-world by half-world (spec "What each game measure does"; issue #607). */
const half = (id: LevelId) => (Number(worldOf(id).slice(1)) - 1) * 2 + (levelNumber(id) <= 4 ? 0 : 1);
const W5_8 = (id: LevelId) => id === "w5-8";
function fresh(id: LevelId) {
  if (worldOf(id) === "learn") return { shells: 3, units: 3, phrases: 1, noteMs: 3200, noteMsPeak: 3200 };
  const h = half(id), step = h < 8 ? 600 : 500;
  return {
    shells: [3, 3, 4, 4, 5, 6, 6, 6, 6, 6, 6, 6][h],
    units: W5_8(id) ? 5 : [3, 4, 4, 4, 5, 5, 5, 5, 4, 4, 6, 6][h],
    phrases: W5_8(id) ? 4 : [2, 3, 3, 3, 4, 4, 4, 4, 3, 3, 4, 5][h],
    noteMs: step,
    noteMsPeak: step,
  };
}
const plays3D = (on: On, id: LevelId) => on.includes(worldOf(id));

/** The 2D notes as they are today, and the two 3D notes at W5-1. */
const TWO_D = ["w2-1 units", "w3-1 units", "w4-1 units", "w5-1 units"];

/** AR-02, read from the rows and the notes: what the 25 Dec decision allows, and nothing wider. */
function ar02(rows: readonly LevelRow[], notes: readonly EasingNote[]): string[] {
  const issues: string[] = [], worlds = rows.filter(r => !r.level.startsWith("learn-"));
  const namedFall = (level: LevelId) => notes.some(n => n.game === "shell-song" && n.level === level && n.metric === "phrases" && n.upTo === 25 && "restBeat" in n && n.restBeat.with === "units");
  for (let i = 1; i < worlds.length; i++) {
    const [b, a] = [worlds[i - 1], worlds[i]];
    if (a.values.phrases! < b.values.phrases! && !namedFall(a.level)) issues.push(`Songs fall without their rest beat: ${b.level} → ${a.level}`);
    for (const m of ["noteMs", "noteMsPeak"]) if (a.values[m]! > b.values[m]!) issues.push(`Playback slows: ${b.level} → ${a.level} ${m}`);
  }
  const of = (id: LevelId) => worlds.find(r => r.level === id)!.values.phrases!;
  if (of("w5-8") < of("w4-8")) issues.push("W5-8 has fewer songs than W4-8");
  for (const n of notes) if (n.game === "shell-song" && n.metric.startsWith("noteMs")) issues.push(`A note excuses slower playback: ${n.level} ${n.metric}`);
  return issues;
}

/** A perfect 3D round on the real engine: each song's taps and the step it plays at. */
function played3D(id: LevelId, helper: boolean) {
  const rules = song3DRules(song3DLevel(id));
  let e: Song3DEngine = createSong3DEngine(rules, 4242, { helper });
  const songs: { taps: number; step: number }[] = [];
  for (let i = 0; i < song3DLevel(id).units.length; i++) {
    while (e.stage.kind !== "play") e = run(e, [step(untilNext(e)!)]).engine;
    songs.push({ taps: e.stage.play.notes.length, step: e.stage.play.pace.step });
    e = playSong(toTurn(e));
    e = run(e, [up(...e.touches.map(t => t.id)), step(1000)]).engine;
  }
  expect(e.round.phase, id).toBe("cleared");
  return songs;
}

describe("Shell Song's difficulty table at the three stages", () => {
  it("empty, as it ships: every level keeps today's 2D rows and Helper, and all four notes stay as they are", async () => {
    const m = await stage([]);
    expect(m.shell.rows.map(r => r.level)).toEqual(allLevelIds);
    for (const r of m.shell.rows) expect(r.values, r.level).toEqual(today(m, r.level));
    expect([at(m, "w1-8").units, at(m, "w2-1").units, at(m, "w4-8").units, at(m, "w5-1").units]).toEqual([7, 6, 9, 8]);
    expect(noteKeys(m.notes)).toEqual(TWO_D);
    expect(m.notes.map(n => n.upTo)).toEqual([14.3, 12.5, 22.3, 11.2]);
    expect(m.notes.map(n => "restBeat" in n && n.restBeat.teaches)).toEqual(["a fourth shell", "a fifth shell", "new phrases", "paired echoes"]);
    expect(shellEasings(m)).toEqual(TWO_D);
    expect(m.boundaries.boundaryIssues(m.restBeats, m.tables)).toEqual([]);
  });

  it("checkpoint, World 1 and Free Play on: World 1 reads the 3D rows, Worlds 2 to 6 keep today's, and only the w2-1 note retires", async () => {
    const m = await stage(CHECKPOINT);
    for (const r of m.shell.rows) expect(r.values, r.level).toEqual(r.level.startsWith("w1-") ? fresh(r.level) : today(m, r.level));
    expect(noteKeys(m.notes)).toEqual(TWO_D.slice(1));
    expect(shellEasings(m)).toEqual(["w3-1 units", "w4-1 units", "w5-1 units"]);
    expect(m.boundaries.boundaryIssues(m.restBeats, m.tables)).toEqual([]);
    expect(m.boundaries.boundaryMarkdown(m.restBeats, m.tables)).not.toContain("UNEXPLAINED");
  });

  it("keeps the W2–W5 rest-beat boundary rows and notes identical at the checkpoint", async () => {
    const empty = await stage([]), checkpoint = await stage(CHECKPOINT);
    const ids: readonly LevelId[] = ["w2-8", "w3-1", "w3-8", "w4-1", "w4-8", "w5-1"];
    const boundaryRows = (m: Stage) => m.shell.rows.filter(row => ids.includes(row.level));
    const boundaryNotes = (m: Stage) => m.notes.filter(note => ids.includes(note.level));
    expect(boundaryRows(checkpoint)).toEqual(boundaryRows(empty));
    expect(boundaryNotes(checkpoint)).toEqual(boundaryNotes(empty));
  });

  it("all worlds: every level reads the 3D rows, w2-1 to w4-1 retire, and w5-1 carries a units note with a phrases note beside it", async () => {
    const m = await stage(ALL);
    for (const r of m.shell.rows) expect(r.values, r.level).toEqual(fresh(r.level));
    expect(m.notes).toEqual([
      { game: "shell-song", level: "w5-1", metric: "units", upTo: 20, restBeat: { teaches: "songs that repeat", reason: "Each song is a tune played twice, so the tune starts shorter: 4 units after World 4's 5." } },
      { game: "shell-song", level: "w5-1", metric: "phrases", upTo: 25, restBeat: { teaches: "songs that repeat", reason: "Three songs while the repeat is new.", with: "units" } },
    ]);
    expect(shellEasings(m)).toEqual(["w5-1 units", "w5-1 phrases"]);
    // Each W5-1 easing sits exactly at its reviewed bound: 5 → 4 units is 20%, 4 → 3 songs is 25%.
    expect([at(m, "w4-8").units, at(m, "w5-1").units, at(m, "w4-8").phrases, at(m, "w5-1").phrases]).toEqual([5, 4, 4, 3]);
    expect(m.boundaries.boundaryIssues(m.restBeats, m.tables)).toEqual([]);
    expect(m.boundaries.boundaryMarkdown(m.restBeats, m.tables)).not.toContain("UNEXPLAINED");
  });

  it.each(STAGES)("%s: Helper plays each level's deciding song 120 ms a step slower, and Sound a Word keeps its step", async (_name, on) => {
    const m = await stage(on);
    expect(m.shell.helper.map(h => h.level)).toEqual(allLevelIds);
    for (const h of m.shell.helper) {
      if (!plays3D(on, h.level)) continue;
      expect([h.metric, h.harder, h.off], h.level).toEqual(["noteMs", "down", fresh(h.level).noteMs]);
      expect(h.on - h.off, h.level).toBe(worldOf(h.level) === "learn" ? 0 : 120);
    }
  });

  it.each(STAGES)("%s: the shared table's own checks hold, and no other game's rows or notes move", async (_name, on) => {
    const m = await stage(on), shipped = await stage([]);
    expect(m.boundaries.boundaryIssues(m.restBeats, m.tables)).toEqual([]);
    expect(new Set(m.boundaries.easings(m.tables).map(e => `${e.game} ${e.level} ${e.param}`)).size).toBe(m.restBeats.length);
    for (const n of m.restBeats) expect(n.upTo, `${n.game} ${n.level} ${n.metric}`).toBeLessThanOrEqual(40.0);
    expect(m.tables.filter(t => t.game !== "shell-song")).toEqual(shipped.tables.filter(t => t.game !== "shell-song"));
    expect(m.restBeats.filter(n => n.game !== "shell-song")).toEqual(shipped.restBeats.filter(n => n.game !== "shell-song"));
  });

  it.each(STAGES)("%s: AR-02 holds: no song count falls but a named one, no playback slows, and W5-8 has W4-8's songs", async (_name, on) => {
    const m = await stage(on);
    expect(ar02(m.shell.rows, m.restBeats)).toEqual([]);
  });

  it("the 3D rows are what the real 3D engine plays: each level's songs, their units and the step of its longest", () => {
    for (const id of allLevelIds.filter(id => worldOf(id) !== "learn")) {
      const songs = played3D(id, false), helped = played3D(id, true), longest = songs.reduce((a, b) => (b.taps > a.taps ? b : a));
      const l = song3DLevel(id), units = l.kind === "twins" ? longest.taps / 2 : longest.taps;
      expect({ phrases: songs.length, units, noteMs: longest.step }, id).toEqual({ phrases: fresh(id).phrases, units: fresh(id).units, noteMs: fresh(id).noteMs });
      // Helper plays every song at least 120 ms a step slower than the level's deciding step (a larger step is slower).
      // Its songs are a note shorter, so a song can also fall below 6 taps and play slower still (W6: 720 ms).
      for (const [i, s] of helped.entries()) expect(s.step, `${id} Helper song ${i + 1}`).toBeGreaterThanOrEqual(fresh(id).noteMs + 120);
    }
  });
});

describe("AR-02 fails when it is broken, at the all-worlds stage", () => {
  it("fails W5-1's song fall with its phrases rest beat removed", async () => {
    const m = await stage(ALL), without = m.restBeats.filter(n => !(n.game === "shell-song" && n.level === "w5-1" && n.metric === "phrases"));
    expect(m.boundaries.boundaryIssues(without, m.tables)).toContain("Unexplained easing: shell-song w4-8 → w5-1 phrases 4 → 3");
    expect(ar02(m.shell.rows, without)).toEqual(["Songs fall without their rest beat: w4-8 → w5-1"]);
    // A phrases note that isn't the reviewed one doesn't count either: a different bound, or no units beat beside it.
    const wider = m.restBeats.map(n => n.game === "shell-song" && n.metric === "phrases" ? { ...n, upTo: 30 } : n);
    expect(ar02(m.shell.rows, wider)).toEqual(["Songs fall without their rest beat: w4-8 → w5-1"]);
    const alone = m.restBeats.map(n => n.game === "shell-song" && n.metric === "phrases" && "restBeat" in n ? { ...n, restBeat: { teaches: n.restBeat.teaches, reason: n.restBeat.reason } } : n);
    expect(alone.find(n => n.game === "shell-song" && n.metric === "phrases")).not.toHaveProperty("restBeat.with");
    expect(ar02(m.shell.rows, alone)).toEqual(["Songs fall without their rest beat: w4-8 → w5-1"]);
    // The shared validator refuses it too: two rest beats at one step, and neither says it sits beside the other.
    expect(m.boundaries.boundaryIssues(alone, m.tables)).toContain("More than one rest beat at shell-song w5-1");
  });

  it("fails a song fall at any other row, world entry or not", async () => {
    const m = await stage(ALL);
    for (const [level, phrases, from] of [["w6-1", 3, "w5-8"], ["w3-1", 2, "w2-8"], ["w4-5", 3, "w4-4"]] as const) {
      const fallen = edit(m, level, { phrases });
      expect(m.boundaries.boundaryIssues(m.restBeats, fallen), level).toContainEqual(expect.stringMatching(new RegExp(`^Unexplained easing: shell-song ${from} → ${level} phrases`)));
      expect(ar02(fallen.find(t => t.game === "shell-song")!.rows, m.restBeats), level).toContain(`Songs fall without their rest beat: ${from} → ${level}`);
    }
    // A note at another row that copies W5-1's shape still fails AR-02's W5-8 check when the dip lasts.
    const lasting = edit(m, "w5-8", { phrases: 3 });
    expect(ar02(lasting.find(t => t.game === "shell-song")!.rows, m.restBeats)).toContain("W5-8 has fewer songs than W4-8");
  });

  it("fails a note length that slows, W5-1 included, even with a note that names it", async () => {
    const m = await stage(ALL);
    for (const [level, metric, from] of [["w5-1", "noteMs", "w4-8"], ["w5-2", "noteMsPeak", "w5-1"], ["w2-1", "noteMs", "w1-8"]] as const) {
      const slower = edit(m, level, { [metric]: 650 });
      expect(m.boundaries.boundaryIssues(m.restBeats, slower), level).toContainEqual(expect.stringMatching(new RegExp(`^Unexplained easing: shell-song ${from} → ${level} ${metric}`)));
      expect(ar02(slower.find(t => t.game === "shell-song")!.rows, m.restBeats), level).toContain(`Playback slows: ${from} → ${level} ${metric}`);
    }
    const excuse: EasingNote = { game: "shell-song", level: "w5-1", metric: "noteMs", upTo: 10, restBeat: { teaches: "songs that repeat", reason: "A made-up excuse for this probe.", with: "units" } };
    expect(ar02(m.shell.rows, [...m.restBeats, excuse])).toEqual(["A note excuses slower playback: w5-1 noteMs"]);
  });
});
