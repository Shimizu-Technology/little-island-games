import { readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { boundaryIssues, boundaryMarkdown, boundaryTables, easings, songUnits, type EasingNote, type GameTable } from "../src/arcade/boundaries";
import { restBeats } from "../src/arcade/restBeats";
import { songLevel } from "../src/arcade/games/shell-song/engine";
import { playableArcadeIds } from "../src/arcade/types";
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
    // Flight W2-1 target continuity applied: the AR-07 note no longer matches anything.
    const fixed = edit("fruit-bat-flight", "w2-1", "gates", 20);
    expect(boundaryIssues(restBeats, fixed)).toContain("Stale note, no easing here any more: fruit-bat-flight w2-1 gates");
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
