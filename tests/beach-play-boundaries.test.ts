/**
 * BB1.03 (issue #271): the difficulty table (src/arcade/boundaries.ts) reads each Beach Ball level
 * from the version it plays, through play/choose.ts, at all three AR-00 stages (spec-beach-ball:
 * "Off switch (`BEACH_3D`) lifecycle & three-stage AR-00 boundary-table rule" and Testing Decisions
 * item 15). Each stage's switch is handed to choose.ts as its optional set, so the real BEACH_3D,
 * which holds every world, Counting Coast and Free Play for the gate build (BB1.24), is never changed.
 * Since the gate build, restBeats.ts holds no Beach Ball note: all 11 old notes are retired. This file
 * keeps its own copy of those 11 notes, exactly as they shipped, so the two earlier stages stay proved.
 *
 *   Stage 1, the switch empty: every level keeps today's 2D numbers, and the 11 old notes, put back,
 *   are all green; without them every one of their easings is unexplained.
 *   Stage 2, World 1 and Free Play on: World 1 reads the new table and Worlds 2 to 6 keep today's,
 *   so the w2-1 serve easing is gone and the other 10 notes, put back, are green with no stale note.
 *   Stage 3, everything on, as it ships: all 56 levels read the new table, nothing eases, the
 *   shipped notes are green, all 11 old notes would be stale, and Helper is strictly easier on every level.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import type { EasingNote } from "../src/arcade/boundaries";
import { levelNumber, worldOf, type LevelId, type WorldId } from "../src/arcade/types";

const CHOOSE = "../src/arcade/games/beach-ball/play/choose";
afterEach(() => {
  vi.doUnmock(CHOOSE);
  vi.resetModules();
});

/** The difficulty table as it builds when exactly these Beach Ball worlds play the new game. */
async function tableWith(...on: (WorldId | "endless")[]) {
  vi.resetModules();
  vi.doMock(CHOOSE, async (original) => {
    const m = await original<typeof import("../src/arcade/games/beach-ball/play/choose")>();
    const stage: ReadonlySet<WorldId | "endless"> = new Set(on);
    return { ...m, BEACH_3D: stage, playsBeach3D: (level: Parameters<typeof m.playsBeach3D>[0], set = stage) => m.playsBeach3D(level, set) };
  });
  const boundaries = await import("../src/arcade/boundaries");
  const { restBeats } = await import("../src/arcade/restBeats");
  const { BEACH_3D } = await import("../src/arcade/games/beach-ball/play/choose");
  const tables = boundaries.buildBoundaryTables();
  return { boundaries, restBeats, tables, served: BEACH_3D, beach: tables.find((t) => t.game === "beach-ball")!, old: await import("../src/arcade/games/beach-ball/engine") };
}
type Loaded = Awaited<ReturnType<typeof tableWith>>;
const round = (n: number) => Number(n.toFixed(4));

/** Today's 2D numbers for a level, read from the old engine's own runtime curve. */
function today(m: Loaded, id: LevelId) {
  const l = m.old.beachLevel(id),
    s = m.old.createBeach(l, 42, false);
  return { serve: round(m.old.beachStartSpeed(s)), servePeak: round(m.old.beachStartSpeed({ ...s, points: [l.target - 1, l.target - 1] })), points: l.target * l.countBy, balls: l.balls, wind: l.wind, spin: l.spin };
}

/** The new table's numbers for a level, worked out here from the spec's formulas, apart from court.ts. */
function fresh(id: LevelId) {
  const index = levelNumber(id);
  if (worldOf(id) === "learn") {
    const serve = 210 + (index - 1) * 3;
    return { serve, servePeak: round(serve * 1.1), points: 5 * (index <= 4 ? 2 : 5), balls: 1, wind: 0, spin: 0 };
  }
  const rank = Number(worldOf(id)[1]) - 1,
    serve = 240 + (rank * 8 + index - 1) * 2;
  return {
    serve,
    servePeak: round(serve * (1 + 0.1 + rank * 0.015)),
    points: rank >= 3 ? 7 : 5,
    balls: rank >= 2 ? 2 : 1,
    wind: rank >= 1 ? round(12.4 + ((rank - 1) * 8 + (index - 1)) * 0.4) : 0,
    spin: rank >= 3 ? round(34.2 + ((rank - 3) * 8 + (index - 1)) * 0.6) : 0,
  };
}

const beachNote = (n: EasingNote) => n.game === "beach-ball";
const noteKey = (n: EasingNote) => `${n.level} ${n.metric}`;
const ALL: (WorldId | "endless")[] = ["w1", "w2", "w3", "w4", "w5", "w6", "learn", "endless"];
const serveReason = "Serve speed resets 8 px/s lower at every world. AR-06 applies speed[i] = max(authored, previous) and checks two-ball timing.";
const windReason = (world: number) => `Wind also restarts at World ${world}, alongside the spin rest beat. AR-06 decides wind continuity with serve speed.`;
const owned = (level: EasingNote["level"], metric: string, upTo: number, reason: string): EasingNote => ({ game: "beach-ball", level, metric, upTo, owner: "AR-06", reason });
const rest = (level: EasingNote["level"], metric: string, upTo: number, teaches: string, reason: string): EasingNote => ({ game: "beach-ball", level, metric, upTo, restBeat: { teaches, reason } });
/** These are the 11 old Beach Ball notes as restBeats.ts held them before the checkpoint, with their reviewed bounds. */
const OLD_NOTES: readonly EasingNote[] = [
  owned("w2-1", "serve", 3, serveReason),
  owned("w3-1", "serve", 2.9, serveReason),
  owned("w4-1", "serve", 2.7, serveReason),
  owned("w5-1", "serve", 2.6, serveReason),
  owned("w6-1", "serve", 2.5, serveReason),
  rest("w3-1", "wind", 25, "a second ball", "Wind restarts gentler while a second ball joins the rally."),
  rest("w4-1", "wind", 22.8, "edge spin", "Wind restarts gentler while edge returns start to spin."),
  rest("w5-1", "spin", 29.2, "changing gusts", "Spin restarts gentler while gusts start changing direction."),
  owned("w5-1", "wind", 20.9, windReason(5)),
  rest("w6-1", "spin", 29.2, "the shifting tide", "Spin restarts gentler while the turtle tide starts moving."),
  owned("w6-1", "wind", 19.3, windReason(6)),
];
/** This is the note the checkpoint retired, the serve note AR-06 owns at w2-1. */
const RETIRED = "w2-1 serve";
/** These are the 10 notes the checkpoint kept, which the gate build retires. */
const CHECKPOINT_NOTES = OLD_NOTES.filter((n) => noteKey(n) !== RETIRED);
/** Each stage's Beach Ball notes: all 11 when the switch is empty, 10 at the checkpoint, and none when everything is on. */
const notesFor = (on: readonly string[]) => (on.length === 0 ? OLD_NOTES : on.length === ALL.length ? [] : CHECKPOINT_NOTES);

describe("Beach Ball's difficulty table at the three AR-00 stages", () => {
  it("ships no Beach Ball note: all 11 old notes are retired at the gate build", async () => {
    const { restBeats } = await import("../src/arcade/restBeats");
    expect(restBeats.filter(beachNote)).toEqual([]);
    expect(OLD_NOTES).toHaveLength(11);
    expect(CHECKPOINT_NOTES).toHaveLength(10);
  });

  it("Stage 1, the switch empty: every level keeps today's 2D numbers, and with the 11 old notes put back all stay green", async () => {
    const m = await tableWith();
    expect([...m.served]).toEqual([]);
    expect(m.beach.rows).toHaveLength(56);
    for (const r of m.beach.rows) expect(r.values, r.level).toEqual(today(m, r.level));
    const at = (id: string) => m.beach.rows.find((r) => r.level === id)!.values;
    expect([at("w1-8").serve, at("w1-8").servePeak, at("w2-1").serve, at("w2-1").servePeak]).toEqual([271, 298.1, 263, 293.245]);
    // Emptying the switch again means putting the 11 old notes back: without them each of their easings is unexplained.
    const issues = m.boundaries.boundaryIssues(m.restBeats, m.tables);
    expect(issues.length).toBeGreaterThanOrEqual(11);
    for (const issue of issues) expect(issue).toMatch(/^Unexplained easing: beach-ball w\d-8 → w\d-1 /);
    expect(m.boundaries.boundaryIssues([...m.restBeats, ...OLD_NOTES], m.tables)).toEqual([]);
    expect(new Set(m.boundaries.easings(m.tables).filter((e) => e.game === "beach-ball").map((e) => `${e.level} ${e.param}`))).toEqual(new Set(OLD_NOTES.map(noteKey)));
  });

  it("Stage 2, World 1 and Free Play on: World 1 reads the new table, Worlds 2 to 6 keep today's, and only the w2-1 serve note retires", async () => {
    const m = await tableWith("w1", "endless");
    for (const r of m.beach.rows) expect(r.values, r.level).toEqual(r.level.startsWith("w1-") ? fresh(r.level) : today(m, r.level));
    const at = (id: string) => m.beach.rows.find((r) => r.level === id)!.values;
    expect([at("w1-8").serve, at("w1-8").servePeak, at("w2-1").serve, at("w2-1").servePeak]).toEqual([254, 279.4, 263, 293.245]);
    // The checkpoint's 10 notes, put back, are green with no stale note; the retired one would be the only stale note here.
    expect(CHECKPOINT_NOTES.map(noteKey)).not.toContain(RETIRED);
    expect(m.boundaries.boundaryIssues([...m.restBeats, ...CHECKPOINT_NOTES], m.tables)).toEqual([]);
    expect(m.boundaries.boundaryIssues([...m.restBeats, ...OLD_NOTES], m.tables)).toEqual(["Stale note, no easing here any more: beach-ball w2-1 serve"]);
    expect(m.boundaries.boundaryMarkdown([...m.restBeats, ...CHECKPOINT_NOTES], m.tables)).not.toContain("UNEXPLAINED");
  });

  it("Stage 3, everything on, as it ships: all 56 levels read the new table with no easing, every old note is retired, and Helper is strictly easier", async () => {
    const m = await tableWith(...ALL);
    for (const r of m.beach.rows) expect(r.values, r.level).toEqual(fresh(r.level));
    expect(m.boundaries.easings(m.tables).filter((e) => e.game === "beach-ball")).toEqual([]);
    // The shipped notes are green, and each of the 11 old notes would be stale here.
    expect(m.boundaries.boundaryIssues(m.restBeats, m.tables)).toEqual([]);
    expect(m.boundaries.boundaryMarkdown(m.restBeats, m.tables)).not.toContain("UNEXPLAINED");
    const stale = OLD_NOTES.map((n) => `Stale note, no easing here any more: beach-ball ${n.level} ${n.metric}`);
    expect(new Set(m.boundaries.boundaryIssues([...m.restBeats, ...OLD_NOTES], m.tables))).toEqual(new Set(stale));
    // Helper slows every serve by 0.84 and widens the child's paddle to 116 u, on all 56 levels.
    expect(m.beach.helper).toHaveLength(56 * 2);
    for (const h of m.beach.helper) {
      if (h.metric === "serve") expect(h.on, h.level).toBe(round(fresh(h.level).serve * 0.84));
      else expect([h.off, h.on], h.level).toEqual([86, 116]);
      expect(h.harder === "up" ? h.on < h.off : h.on > h.off, `${h.level} ${h.metric}`).toBe(true);
    }
  });

  it("follows play/choose.ts level by level at every stage, never easing past a reviewed note", async () => {
    for (const on of [[], ["w1", "endless"], ALL] as (WorldId | "endless")[][]) {
      const m = await tableWith(...on);
      const { playsBeach3D } = await import(CHOOSE);
      const stage: ReadonlySet<WorldId | "endless"> = new Set(on);
      for (const r of m.beach.rows) {
        const l = m.old.beachLevel(r.level);
        expect(r.values, `${on.join(" ") || "none"} ${r.level}`).toEqual(playsBeach3D(l, stage) ? fresh(r.level) : today(m, r.level));
      }
      // Each stage reads clean with exactly its own notes.
      expect(m.boundaries.boundaryIssues([...m.restBeats, ...notesFor(on)], m.tables), on.join(" ") || "none").toEqual([]);
    }
  });
});
