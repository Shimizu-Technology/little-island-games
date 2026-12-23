/**
 * BB1.03 (issue #271): the difficulty table (src/arcade/boundaries.ts) reads each Beach Ball level from the game it
 * plays. Since BB1.25 retired the 2D game and its switch, that is the 3D game on every level: AR-00's Stage 3, as
 * the gate build (BB1.24) shipped it. restBeats.ts holds no Beach Ball note: all 11 old notes are retired. This file
 * keeps its own copy of those 11 notes, exactly as they shipped, to prove each would be stale now. Stages 1 and 2,
 * which mixed in the 2D game's numbers, went with it.
 *
 *   Stage 3, as it ships: all 56 levels read the new table, nothing eases, the shipped notes are green, all 11 old
 *   notes would be stale, and Helper is strictly easier on every level.
 */
import { describe, expect, it } from "vitest";
import { boundaryIssues, boundaryMarkdown, buildBoundaryTables, easings, type EasingNote } from "../src/arcade/boundaries";
import { restBeats } from "../src/arcade/restBeats";
import { levelNumber, worldOf, type LevelId } from "../src/arcade/types";

const round = (n: number) => Number(n.toFixed(4));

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

describe("Beach Ball's difficulty table", () => {
  it("ships no Beach Ball note: all 11 old notes are retired at the gate build", () => {
    expect(restBeats.filter(beachNote)).toEqual([]);
    expect(OLD_NOTES).toHaveLength(11);
  });

  it("Stage 3, as it ships: all 56 levels read the new table with no easing, every old note is retired, and Helper is strictly easier", () => {
    const tables = buildBoundaryTables(), beach = tables.find((t) => t.game === "beach-ball")!;
    expect(beach.rows).toHaveLength(56);
    for (const r of beach.rows) expect(r.values, r.level).toEqual(fresh(r.level));
    const at = (id: string) => beach.rows.find((r) => r.level === id)!.values;
    expect([at("w1-8").serve, at("w1-8").servePeak]).toEqual([254, 279.4]);
    expect(easings(tables).filter((e) => e.game === "beach-ball")).toEqual([]);
    // The shipped notes are green, and each of the 11 old notes would be stale here.
    expect(boundaryIssues(restBeats, tables)).toEqual([]);
    expect(boundaryMarkdown(restBeats, tables)).not.toContain("UNEXPLAINED");
    const stale = OLD_NOTES.map((n) => `Stale note, no easing here any more: beach-ball ${n.level} ${n.metric}`);
    expect(new Set(boundaryIssues([...restBeats, ...OLD_NOTES], tables))).toEqual(new Set(stale));
    // Helper slows every serve by 0.84 and widens the child's paddle to 116 u, on all 56 levels.
    expect(beach.helper).toHaveLength(56 * 2);
    for (const h of beach.helper) {
      if (h.metric === "serve") expect(h.on, h.level).toBe(round(fresh(h.level).serve * 0.84));
      else expect([h.off, h.on], h.level).toEqual([86, 116]);
      expect(h.harder === "up" ? h.on < h.off : h.on > h.off, `${h.level} ${h.metric}`).toBe(true);
    }
  });
});
