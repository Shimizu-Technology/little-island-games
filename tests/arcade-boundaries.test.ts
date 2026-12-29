import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { afterAll, describe, expect, it, vi } from "vitest";
import { boundaryIssues, boundaryMarkdown, boundaryTables, easings, songUnits, type EasingNote, type GameTable } from "../src/arcade/boundaries";
import { restBeats } from "../src/arcade/restBeats";
import { reefLevels } from "../src/arcade/games/reef-builder/engine";
import { songLevel } from "../src/arcade/games/shell-song/engine";
import { playableArcadeIds, type WorldId } from "../src/arcade/types";
import { exportedTree } from "./helpers/exported-tree";
import { gameMarks, shippedLevelIds, worldOneFirstMarks, type GameMarks } from "./helpers/game-marks";
import { WORLD_ONE_FIRST_ID } from "./helpers/world-one-first";

const file = "docs/ARCADE_BOUNDARIES.md";
const rowTotal = (tables: readonly GameTable[]) => tables.reduce((n, t) => n + t.rows.length, 0);
/** The rows the tables must have: each game's own level count. */
const levelTotal = (tables: readonly GameTable[], marks: GameMarks) => tables.reduce((n, t) => n + shippedLevelIds(t.game, marks).length, 0);
/** Each table has a row for each of its game's own levels, in order, so a short table names its game. */
const expectTableLevels = (tables: readonly GameTable[], marks: GameMarks) => {
  for (const t of tables) expect(t.rows.map(r => r.level), t.game).toEqual(shippedLevelIds(t.game, marks));
};
/** Copy a table and change one value, so the validator is shown failing on real shapes. */
const edit = (game: string, level: string, metric: string, value: number) => boundaryTables().map(t => t.game !== game ? t : { ...t, rows: t.rows.map(r => r.level !== level ? r : { ...r, values: { ...r.values, [metric]: value } }) }) as GameTable[];

describe("AR-00 Arcade boundary table", () => {
  it("covers every game's own levels (504 descriptors today) with real engine values", () => {
    expect(boundaryTables().map(t => t.game)).toEqual([...playableArcadeIds]);
    // Each game's own level count: 56, or 8 for a game marked World-1-first (tests/helpers/game-marks.ts).
    expect(rowTotal(boundaryTables())).toBe(levelTotal(boundaryTables(), gameMarks));
    expectTableLevels(boundaryTables(), gameMarks);
    for (const t of boundaryTables()) for (const r of t.rows) for (const m of t.metrics) expect(r.values[m.id] === null || Number.isFinite(r.values[m.id]), `${t.game} ${r.level} ${m.id}`).toBe(true);
  });
  it("lets the test World-1-first game have World 1's rows only, and fails a game that isn't marked and lacks rows", () => {
    const short = boundaryTables().map(t => t.game !== WORLD_ONE_FIRST_ID ? t : { ...t, rows: t.rows.filter(r => r.level.startsWith("w1-")) });
    expect(short.find(t => t.game === WORLD_ONE_FIRST_ID)!.rows).toHaveLength(8);
    expect(rowTotal(short)).toBe(levelTotal(short, worldOneFirstMarks()));
    expect(rowTotal(short)).not.toBe(levelTotal(short, gameMarks));
    expectTableLevels(short, worldOneFirstMarks());
    expect(() => expectTableLevels(short, gameMarks)).toThrow(WORLD_ONE_FIRST_ID);
  });
  it("names every easing, with no stale notes and no Helper value harder than Helper off", () => {
    expect(boundaryIssues(restBeats)).toEqual([]);
    // One note per eased parameter; a note covers its parameter's start and peak columns.
    expect(new Set(easings().map(e => `${e.game} ${e.level} ${e.param}`)).size).toBe(restBeats.length);
  });
  // docs/ is left out of the public export.
  it.skipIf(exportedTree)("keeps the committed generated table current", () => {
    const text = boundaryMarkdown(restBeats);
    if (process.env.LITTLE_ISLAND_WRITE_ARCADE_TABLE === "1") writeFileSync(file, text);
    expect(readFileSync(file, "utf8")).toBe(text);
    expect(text).not.toContain("UNEXPLAINED");
  });
  it("fails an unexplained drop, a stale note, a reasonless note and a harder Helper", () => {
    // Rail W2-3 step time made slower than W2-2's steady 0.239 s: no note names it.
    const slower = edit("rail-parade", "w2-3", "tick", 0.25);
    expect(boundaryIssues(restBeats, slower)).toContain("Unexplained easing: rail-parade w2-2 → w2-3 tick 0.239 → 0.25");
    // Lagoon W2-1 target continuity applied: the AR-08 note no longer matches anything.
    const fixed = edit("lagoon-run", "w2-1", "markers", 21);
    expect(boundaryIssues(restBeats, fixed)).toContain("Stale note, no easing here any more: lagoon-run w2-1 markers");
    const blank: EasingNote[] = restBeats.map(n => n.game === "lagoon-run" && n.level === "w2-1" ? { ...n, reason: " ", owner: "AR-08" } as EasingNote : n);
    expect(boundaryIssues(blank)).toContain("Note without a stated reason: lagoon-run w2-1 markers");
    const unowned: EasingNote[] = restBeats.map(n => n.game === "lagoon-run" && n.level === "w2-1" ? { ...n, owner: "later" } as EasingNote : n);
    expect(boundaryIssues(unowned)).toContain("Note owner must be a ledger row: lagoon-run w2-1 markers");
    const beat = (metric: string): EasingNote => ({ game: "palm-patrol", level: "w4-1", metric, upTo: 14, restBeat: { teaches: "aimed dives", reason: "Dives start aiming at the Islander." } });
    expect(boundaryIssues([...restBeats, beat("workload")])).toContain("Duplicate note: palm-patrol w4-1 workload");
    expect(boundaryIssues([...restBeats, beat("dive")])).toContain("More than one rest beat at palm-patrol w4-1");
    // A second rest beat at one step must say which beat it sits beside, and that beat must be there.
    const beside = (metric: string, by: string): EasingNote => ({ game: "palm-patrol", level: "w4-1", metric, upTo: 14, restBeat: { teaches: "aimed dives", reason: "Dives start aiming at the Islander.", with: by } });
    expect(boundaryIssues([...restBeats, beside("dive", "armor")])).toContain("Rest beat palm-patrol w4-1 dive sits with armor, which has no rest beat there");
    expect(boundaryIssues([...restBeats, beside("dive", "workload")])).not.toContain("More than one rest beat at palm-patrol w4-1");
    const harder = boundaryTables().map(t => t.game !== "canoe-cargo" ? t : { ...t, helper: [{ level: "w1-1", metric: "fall", off: 0.8, on: 0.7, harder: "down" }] }) as GameTable[];
    expect(boundaryIssues(restBeats, harder)).toContain("Helper makes canoe-cargo w1-1 fall harder: 0.8 → 0.7");
    // World-scoped metric: World 2's served longest hazard run capped at 2 eases below World 1's 3.
    const shallowW2 = boundaryTables().map(t => t.game !== "crab-crossing" ? t : { ...t, rows: t.rows.map(r => r.level.startsWith("w2-") ? { ...r, values: { ...r.values, maxRun: 2 } } : r) }) as GameTable[];
    expect(boundaryIssues(restBeats, shallowW2)).toContain("Unexplained easing: crab-crossing w1-8 → w2-1 maxRun 3 → 2");
  });
  it("binds each note to the largest easing that was reviewed", () => {
    // Review probe: Palm W4-1's nets set to zero must not hide behind its 13.2% post-Crown workload rest beat.
    expect(boundaryIssues(restBeats, edit("palm-patrol", "w4-1", "nets", 0))).toContain("Easing larger than reviewed: palm-patrol w3-8 → w4-1 nets 38 → 0 eases 100%, reviewed up to 13.2%");
    // The bound covers the peak column too: a bigger reset at the hardest point needs a fresh review. A small
    // made-up table keeps this probe free of any one game's numbers.
    const peaked = (peak: number): GameTable[] => [{
      game: "palm-patrol",
      metrics: [
        { id: "pace", label: "Pace at start", harder: "up", kind: "reaction", param: "pace" },
        { id: "pacePeak", label: "Pace at its hardest", harder: "up", kind: "reaction", param: "pace" },
      ],
      rows: [{ level: "w1-1", values: { pace: 10, pacePeak: 12 } }, { level: "w1-2", values: { pace: 9, pacePeak: peak } }],
      helper: [],
    }];
    const paceBeat: EasingNote = { game: "palm-patrol", level: "w1-2", metric: "pace", upTo: 10, restBeat: { teaches: "a made-up skill", reason: "A made-up rest beat for this probe." } };
    expect(boundaryIssues([paceBeat], peaked(12))).toEqual([]);
    expect(boundaryIssues([paceBeat], peaked(9))).toEqual(["Easing larger than reviewed: palm-patrol w1-1 → w1-2 pacePeak 12 → 9 eases 25%, reviewed up to 10%"]);
    // The reviewed drop itself passes, up to its bound: W4-1's 33 nets after W3-8's 38.
    expect(boundaryIssues(restBeats, edit("palm-patrol", "w4-1", "nets", 33))).toEqual([]);
    const unbounded = restBeats.map(n => n.game === "palm-patrol" && n.level === "w4-1" ? { ...n, upTo: undefined } as unknown as EasingNote : n);
    expect(boundaryIssues(unbounded)).toContain("Note without a reviewed bound: palm-patrol w4-1 workload");
    for (const n of restBeats) expect(n.upTo, `${n.game} ${n.level} ${n.metric}`).toBeLessThanOrEqual(40.0);
  });
  it("counts Shell Song memory in independent units, so paired echoes are not double-counted", () => {
    expect(songUnits(songLevel("w5-1"))).toEqual({ longestShown: 16, longestUnits: 8, firstNoteMs: 352, fastestNoteMs: 322 });
    expect(songUnits(songLevel("w6-1"))).toEqual({ longestShown: 10, longestUnits: 10, firstNoteMs: 310, fastestNoteMs: 280 });
    expect(songUnits(songLevel("w1-1")).longestUnits).toBe(4);
  });
});

const sha = (text: string) => createHash("sha256").update(text).digest("hex");
const tableHash = (t: GameTable) => sha(JSON.stringify({ metrics: t.metrics, rows: t.rows, helper: t.helper }));

/**
 * Pinned at 750efea8, with Shell Song at its Phase 1 checkpoint: every other game's rows stay byte-identical.
 * Re-pin each changed non-Reef game with `tableHash(t)`. When #568 makes Fruit Splash playable,
 * re-pin PINNED_NON_REEF_MD_WITH_SHELL_2D with `sha(flat.slice(flat.indexOf("## shell-song")))`
 * from the empty-Shell-switch Markdown, and update the break probe below.
 */
const PINNED_NON_REEF_TABLES: Readonly<Record<string, string>> = {
  "shell-song": "f12a0c0988c7d662942357ae4f022166793e3ee98ab1c5cf9299b8a0a01dc1d4",
  "rail-parade": "b485a5ff00c95234814e009c39990c232dd536631fcd939b72be00f391efb88b",
  "crab-crossing": "7d181c210f0b2e318ae7a34879c7b8d1cbe4b8a7d22419cc67834068087ab5b1",
  "palm-patrol": "ff23ce5d4025c0d1fb02dd96ff0446ed618c825b2e747387b36808fb72ef8d62",
  "beach-ball": "f404c98ae4b575efd1b7dd5b199849dfe8e3b29bf8393b45ae7dcb82617f834c",
  "fruit-bat-flight": "efa4ff4c71cf93f9dd8f079a85f0f10057b8d509c702d963a3d45ca6777b8327",
  "lagoon-run": "2322896234acc160545b71a69812f37a12f91388e1b6524ba624517c5884c87e",
  "canoe-cargo": "0823573f2bc70198aebe1b6d42cc6ae51d3a54df1ab29eff252079b044391274",
  "tall-order": "bcf6a447c97765bb2e8d15e0840c36ae16be523487940564f2cf661da38fd944",
};
const PINNED_REEF_2D_TABLE = "fa931a852d921b4d081d15c58a1b3d48490e92d4d55c941f2e00dc7397d8c671";
const PINNED_SHELL_2D_TABLE = "9f30d9563dd637540563a88fec2c5ebba4b3b7f82949982654c0577e33ace272";
const PINNED_NON_REEF_MD_WITH_SHELL_2D = "e6a4666038146648d158556f2ed0a6c9523544c4c43966b491b6451f85c7007a";
const PINNED_REEF_2D_MD = "8edd466a97fb1ead5c845b20e0cf5c5ecc7d54c3dce28f93f53ab9c0871161fa";

const REEF_CHOOSE = "../src/arcade/games/reef-builder/play/choose";
const SHELL_CHOOSE = "../src/arcade/games/shell-song/play/choose";
type ReefOn = readonly (WorldId | "endless")[];
const REEF_EMPTY: ReefOn = [];
const REEF_CHECKPOINT: ReefOn = ["w1", "endless"];
const REEF_ALL: ReefOn = ["w1", "w2", "w3", "w4", "w5", "w6", "learn", "endless"];

async function buildReefStage(on: ReefOn, shell?: ReefOn) {
  vi.resetModules();
  vi.doMock(REEF_CHOOSE, () => ({ REEF_3D: new Set(on) as ReadonlySet<WorldId | "endless"> }));
  if (shell) vi.doMock(SHELL_CHOOSE, () => ({ SONG_3D: new Set(shell) }));
  const boundaries = await import("../src/arcade/boundaries");
  const { restBeats: stageNotes } = await import("../src/arcade/restBeats");
  const levels3d = await import("../src/arcade/games/reef-builder/play/levels3d");
  vi.doUnmock(REEF_CHOOSE);
  vi.doUnmock(SHELL_CHOOSE);
  const tables = boundaries.buildBoundaryTables();
  const reef = tables.find(t => t.game === "reef-builder")!;
  return { boundaries, stageNotes, levels3d, tables, reef };
}

describe("Reef Builder difficulty table across REEF_3D stages (RB1.10)", () => {
  afterAll(() => {
    vi.doUnmock(REEF_CHOOSE);
    vi.resetModules();
  });

  it("pins Shell Song at the checkpoint and keeps every other game's rows as pinned", async () => {
    // N2: assert the pin covers every playable game except Reef Builder so any newly playable game fails until pinned.
    const nonReefPlayable = playableArcadeIds.filter(id => id !== "reef-builder").sort();
    expect(Object.keys(PINNED_NON_REEF_TABLES).sort()).toEqual(nonReefPlayable);
    // Break probe (N2): an unpinned newly playable game fails the coverage check.
    expect(Object.keys(PINNED_NON_REEF_TABLES).sort()).not.toEqual([...nonReefPlayable, "fruit-splash"].sort());

    const tables = boundaryTables();
    for (const [game, hash] of Object.entries(PINNED_NON_REEF_TABLES)) {
      const t = tables.find(entry => entry.game === game);
      expect(t, game).toBeDefined();
      expect(tableHash(t!), `${game} rows moved`).toBe(hash);
    }
    const reef = tables.find(t => t.game === "reef-builder")!;
    expect(tableHash(reef)).toBe(PINNED_REEF_2D_TABLE);
    if (!exportedTree) {
      const md = readFileSync(file, "utf8");
      const split = md.indexOf("## shell-song");
      expect(split).toBeGreaterThan(0);
      const shell2D = await buildReefStage(REEF_EMPTY, []);
      const flat = shell2D.boundaries.boundaryMarkdown(shell2D.stageNotes, shell2D.tables);
      expect(sha(flat.slice(flat.indexOf("## shell-song")))).toBe(PINNED_NON_REEF_MD_WITH_SHELL_2D);
      const withoutShell = (text: string) => text.replace(/^## shell-song\n[\s\S]*?(?=^## )/m, "");
      expect(withoutShell(md)).toBe(withoutShell(flat));
      expect(sha(md.slice(md.indexOf("## reef-builder"), split))).toBe(PINNED_REEF_2D_MD);
    }
  });

  it("keeps Shell Song's 2D pin with an explicitly empty switch", async () => {
    const m = await buildReefStage(REEF_EMPTY, []);
    expect(tableHash(m.tables.find(t => t.game === "shell-song")!)).toBe(PINNED_SHELL_2D_TABLE);
  });

  it("empty stage: reads Reef Builder's exact 2D rows with empty Helper rows and zero easings", async () => {
    const m = await buildReefStage(REEF_EMPTY);
    expect(tableHash(m.reef)).toBe(PINNED_REEF_2D_TABLE);
    expect(m.reef.rows).toEqual(reefLevels.map(l => ({ level: l.id, values: { lines: l.target, shapes: l.complexity, rocks: l.rocks.length } })));
    expect(m.reef.helper).toEqual([]);
    expect(m.boundaries.easings(m.tables).filter(e => e.game === "reef-builder")).toEqual([]);
    expect(m.boundaries.boundaryIssues(m.stageNotes, m.tables)).toEqual([]);
    for (const [game, hash] of Object.entries(PINNED_NON_REEF_TABLES)) {
      expect(tableHash(m.tables.find(t => t.game === game)!), game).toBe(hash);
    }
  });

  it("checkpoint stage ({w1, endless}): W1 reads 3D pools 7/8, W2–W6 stay 2D, nothing goes down across w1-8 → w2-1", async () => {
    const m = await buildReefStage(REEF_CHECKPOINT);
    const w1 = m.reef.rows.filter(r => r.level.startsWith("w1-"));
    expect(w1.map(r => r.values.shapes)).toEqual([7, 7, 7, 7, 8, 8, 8, 8]);
    expect(w1.map(r => r.values.lines)).toEqual([3, 3, 3, 4, 4, 4, 5, 5]);
    expect(w1.map(r => r.values.rocks)).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
    for (const l of reefLevels.filter(lvl => lvl.world !== "w1")) {
      const row = m.reef.rows.find(r => r.level === l.id)!;
      expect(row.values, l.id).toEqual({ lines: l.target, shapes: l.complexity, rocks: l.rocks.length });
    }
    const w18 = m.reef.rows.find(r => r.level === "w1-8")!.values;
    const w21 = m.reef.rows.find(r => r.level === "w2-1")!.values;
    expect(w18).toEqual({ lines: 5, shapes: 8, rocks: 0 });
    expect(w21).toEqual({ lines: 5, shapes: 8, rocks: 0 });
    expect(m.reef.helper).toEqual([]);
    expect(m.boundaries.easings(m.tables).filter(e => e.game === "reef-builder")).toEqual([]);
    expect(m.boundaries.boundaryIssues(m.stageNotes, m.tables)).toEqual([]);
    expect(m.boundaries.boundaryMarkdown(m.stageNotes, m.tables)).not.toContain("UNEXPLAINED");
    // Prove W1 actually reads from levels3d.ts at checkpoint (not 2D complexity).
    const w18Level = m.levels3d.reef3DLevel("w1-8")! as { pool: number };
    const savedPool = w18Level.pool;
    try {
      w18Level.pool = 9;
      const mutated = m.boundaries.buildBoundaryTables().find(t => t.game === "reef-builder")!;
      expect(mutated.rows.find(r => r.level === "w1-8")!.values.shapes).toBe(9);
      // With W1-8 at 9 and 2D W2-1 at 8, the boundary validator flags the drop loudly.
      expect(m.boundaries.boundaryIssues(m.stageNotes, m.boundaries.buildBoundaryTables())).toContain(
        "Unexplained easing: reef-builder w1-8 → w2-1 shapes 9 → 8",
      );
    } finally {
      w18Level.pool = savedPool;
    }
    for (const [game, hash] of Object.entries(PINNED_NON_REEF_TABLES)) {
      expect(tableHash(m.tables.find(t => t.game === game)!), game).toBe(hash);
    }
  });

  it("all-worlds stage: pools run 7/8 | 11/12 | 13/14 | 14 from W4 on, Make Ten is lines 2→5 pool 1, Helper stays empty", async () => {
    const m = await buildReefStage(REEF_ALL);
    const worlds = m.reef.rows.filter(r => !r.level.startsWith("learn-"));
    const learn = m.reef.rows.filter(r => r.level.startsWith("learn-"));
    expect(worlds.map(r => r.values.shapes)).toEqual([
      7, 7, 7, 7, 8, 8, 8, 8,
      11, 11, 11, 11, 12, 12, 12, 12,
      13, 13, 13, 13, 14, 14, 14, 14,
      14, 14, 14, 14, 14, 14, 14, 14,
      14, 14, 14, 14, 14, 14, 14, 14,
      14, 14, 14, 14, 14, 14, 14, 14,
    ]);
    expect(learn.map(r => r.values.lines)).toEqual([2, 2, 3, 3, 4, 4, 5, 5]);
    expect(learn.map(r => r.values.shapes)).toEqual([1, 1, 1, 1, 1, 1, 1, 1]);
    expect(learn.map(r => r.values.rocks)).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
    expect(m.reef.helper).toEqual([]);
    expect(m.boundaries.easings(m.tables).filter(e => e.game === "reef-builder")).toEqual([]);
    expect(m.boundaries.boundaryIssues(m.stageNotes, m.tables)).toEqual([]);
    expect(m.boundaries.boundaryMarkdown(m.stageNotes, m.tables)).not.toContain("UNEXPLAINED");
    for (const [game, hash] of Object.entries(PINNED_NON_REEF_TABLES)) {
      expect(tableHash(m.tables.find(t => t.game === game)!), game).toBe(hash);
    }

    // Deliberate break probe: a boundary row going down at the all-worlds stage fails loudly.
    const lowered = m.tables.map(t => t.game !== "reef-builder" ? t : {
      ...t,
      rows: t.rows.map(r => r.level !== "w4-1" ? r : { ...r, values: { ...r.values, shapes: 13 } }),
    });
    expect(m.boundaries.boundaryIssues(m.stageNotes, lowered)).toContain(
      "Unexplained easing: reef-builder w3-8 → w4-1 shapes 14 → 13",
    );
  });
});
