/**
 * BB1.03 (issue #271): the difficulty table (src/arcade/boundaries.ts) reads each Beach Ball level
 * from the version it plays, through play/choose.ts, at all three AR-00 stages (spec-beach-ball:
 * "Off switch (`BEACH_3D`) lifecycle & three-stage AR-00 boundary-table rule" and Testing Decisions
 * item 15). Each stage's switch is handed to choose.ts as its optional set, so the real BEACH_3D,
 * which holds World 1 and Free Play for the family checkpoint (BB1.19), is never changed. Since the
 * checkpoint, restBeats.ts holds Stage 2's 10 Beach Ball notes: the w2-1 serve note is retired.
 *
 *   Stage 1, the switch empty: every level keeps today's 2D numbers, and the 10 notes plus the
 *   retired w2-1 serve note, put back, are all 11 green; without it only that easing is unexplained.
 *   Stage 2, World 1 and Free Play on: World 1 reads the new table and Worlds 2 to 6 keep today's,
 *   so the w2-1 serve easing is gone and the 10 notes that ship are green with no stale note.
 *   Stage 3, everything on: all 56 levels read the new table, nothing eases, all 10 remaining notes
 *   are stale, and Helper is strictly easier on every level.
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
/** This is the note the checkpoint retired, the serve note AR-06 owns at w2-1, rebuilt from its w3-1 twin with its reviewed 3 % bound. */
const RETIRED = "w2-1 serve";
const retiredNote = (notes: readonly EasingNote[]): EasingNote => ({ ...notes.find((n) => beachNote(n) && noteKey(n) === "w3-1 serve")!, level: "w2-1", upTo: 3 });
const UNEXPLAINED_AT_STAGE_1 = ["Unexplained easing: beach-ball w1-8 → w2-1 serve 271 → 263", "Unexplained easing: beach-ball w1-8 → w2-1 servePeak 298.1 → 293.245"];

describe("Beach Ball's difficulty table at the three AR-00 stages", () => {
  it("Stage 1, the switch empty: every level keeps today's 2D numbers, and with the retired note put back all 11 notes stay green", async () => {
    const m = await tableWith();
    expect([...m.served]).toEqual([]);
    expect(m.beach.rows).toHaveLength(56);
    for (const r of m.beach.rows) expect(r.values, r.level).toEqual(today(m, r.level));
    const at = (id: string) => m.beach.rows.find((r) => r.level === id)!.values;
    expect([at("w1-8").serve, at("w1-8").servePeak, at("w2-1").serve, at("w2-1").servePeak]).toEqual([271, 298.1, 263, 293.245]);
    // Emptying the switch again means putting the retired note back: without it only its own easing is unexplained.
    expect(m.boundaries.boundaryIssues(m.restBeats, m.tables)).toEqual(UNEXPLAINED_AT_STAGE_1);
    const notes = [...m.restBeats.filter(beachNote), retiredNote(m.restBeats)];
    expect(notes).toHaveLength(11);
    expect(m.boundaries.boundaryIssues([...m.restBeats, retiredNote(m.restBeats)], m.tables)).toEqual([]);
    expect(new Set(m.boundaries.easings(m.tables).filter((e) => e.game === "beach-ball").map((e) => `${e.level} ${e.param}`))).toEqual(new Set(notes.map(noteKey)));
  });

  it("Stage 2, World 1 and Free Play on: World 1 reads the new table, Worlds 2 to 6 keep today's, and only the w2-1 serve note retires", async () => {
    const m = await tableWith("w1", "endless");
    for (const r of m.beach.rows) expect(r.values, r.level).toEqual(r.level.startsWith("w1-") ? fresh(r.level) : today(m, r.level));
    const at = (id: string) => m.beach.rows.find((r) => r.level === id)!.values;
    expect([at("w1-8").serve, at("w1-8").servePeak, at("w2-1").serve, at("w2-1").servePeak]).toEqual([254, 279.4, 263, 293.245]);
    // The notes that ship are the 10 kept ones, with no stale note; the retired one would be the only stale note here.
    const kept = m.restBeats.filter(beachNote);
    expect(kept).toHaveLength(10);
    expect(kept.map(noteKey)).not.toContain(RETIRED);
    expect(m.boundaries.boundaryIssues(m.restBeats, m.tables)).toEqual([]);
    expect(m.boundaries.boundaryIssues([...m.restBeats, retiredNote(m.restBeats)], m.tables)).toEqual(["Stale note, no easing here any more: beach-ball w2-1 serve"]);
    expect(m.boundaries.boundaryMarkdown(m.restBeats, m.tables)).not.toContain("UNEXPLAINED");
  });

  it("Stage 3, everything on: all 56 levels read the new table with no easing, every old note retires, and Helper is strictly easier", async () => {
    const m = await tableWith(...ALL);
    for (const r of m.beach.rows) expect(r.values, r.level).toEqual(fresh(r.level));
    expect(m.boundaries.easings(m.tables).filter((e) => e.game === "beach-ball")).toEqual([]);
    const stale = m.restBeats.filter(beachNote).map((n) => `Stale note, no easing here any more: beach-ball ${n.level} ${n.metric}`);
    expect(stale).toHaveLength(10);
    expect(m.boundaries.boundaryIssues(m.restBeats, m.tables)).toEqual(stale);
    const kept = m.restBeats.filter((n) => !beachNote(n));
    expect(m.boundaries.boundaryIssues(kept, m.tables)).toEqual([]);
    expect(m.boundaries.boundaryMarkdown(kept, m.tables)).not.toContain("UNEXPLAINED");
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
      // Stage 1 needs the retired note back, and every stage then reads clean once its own stale notes go.
      const notes = on.length ? m.restBeats : [...m.restBeats, retiredNote(m.restBeats)];
      const retired = new Set(m.boundaries.boundaryIssues(notes, m.tables).map((i) => i.replace("Stale note, no easing here any more: beach-ball ", "")));
      expect(m.boundaries.boundaryIssues(notes.filter((n) => !(beachNote(n) && retired.has(noteKey(n)))), m.tables)).toEqual([]);
    }
  });
});
