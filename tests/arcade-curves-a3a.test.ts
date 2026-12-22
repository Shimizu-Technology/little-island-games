/**
 * A3a Arcade curves (AR-02 Shell Song), and Rail Parade's, Crab Crossing's and Palm Patrol's curves on the boundary table.
 * Rail Parade's own seeds, proofs and world rules are held by tests/parade-*.test.ts; Palm Patrol's by tests/patrol-*.test.ts; Crab Crossing's by
 * tests/crossing-levels.test.ts and tests/crossing-proofs.test.ts.
 * Continuity itself is enforced by the AR-00 boundary table (tests/arcade-boundaries.test.ts); these
 * tests hold each row's own acceptance: witnesses for every scored seed, Helper off and on at 60 Hz.
 */
import { describe, expect, it } from "vitest";
import { createSong, noteDuration, songLevel, songLevels, songMotifUnits, songResult, songStep, songTransition, SONG_PHRASE_STEP } from "../src/arcade/games/shell-song/engine";
import { allParadeLevels } from "../src/arcade/games/rail-parade/play/allLevels";
import { endlessSeeds, paradeServedSeed } from "../src/arcade/games/rail-parade/parade/levels";
import { allCrossingLevels, crossingSeed } from "../src/arcade/games/crab-crossing/crossing/levels";
import { patrolLevels } from "../src/arcade/games/palm-patrol/patrol/levels";
import { provedPatrol } from "../src/arcade/games/palm-patrol/patrol/proved";
import { groveLevels } from "../src/arcade/games/palm-patrol/patrol/numberGrove";
import { provedGrove } from "../src/arcade/games/palm-patrol/patrol/numberGroveProved";
import { patrolServedSeed } from "../src/arcade/games/palm-patrol/play/seeds";
import { groveServedSeed } from "../src/arcade/games/palm-patrol/play/numberGrove";
import { boundaryTables, easings } from "../src/arcade/boundaries";
import type { ArcadeId, LevelId } from "../src/arcade/types";
import { arcadeTransition, emptyArcade, validArcade, type ArcadeSave } from "../src/arcade/progress";
import { readFileSync } from "node:fs";
import { pilotRun } from "./helpers/arcade-pilots";
import { exportedTree } from "./helpers/exported-tree";
import { restBeats } from "../src/arcade/restBeats";

const rows = (game: string) => boundaryTables().find(t => t.game === game)!.rows.filter(r => !r.level.startsWith("learn-"));
const tick = { type: "tick" } as const;

describe("AR-02 Shell Song: motif units, new phrases, paired echoes, a long finale", () => {
  it("stores each phrase's independent units beside its taps, and plays exactly that", () => {
    for (const l of songLevels.filter(l => !l.word)) {
      expect(l.units).toHaveLength(l.rounds);
      expect(l.taps).toEqual(l.units.map(u => l.twist === "twins" ? u * 2 : u));
      let s = createSong(l, 77, false);
      const shown: number[] = [];
      while (!songResult(s)) {
        if (s.phase === "watch") s = songStep(s, tick, 1 / 30);
        else { if (s.cursor === 0) shown.push(s.pattern.length); s = songTransition(s, { type: "shell", index: s.pattern[s.cursor] }); }
      }
      expect(shown).toEqual(l.taps);
    }
  });
  it("enters World 6 with at least World 5's exit units, not its tap length", () => {
    expect(songMotifUnits(songLevel("w6-1"))).toBeGreaterThanOrEqual(songMotifUnits(songLevel("w5-8")));
    expect(Math.max(...songLevel("w6-1").taps)).toBeLessThan(Math.max(...songLevel("w5-8").taps));
  });
  it("never drops phrases or slows playback at a world entry, and only rest beats ease units", () => {
    const r = rows("shell-song");
    for (let i = 1; i < r.length; i++) {
      expect(r[i].values.phrases!).toBeGreaterThanOrEqual(r[i - 1].values.phrases!);
      expect(r[i].values.noteMs!).toBeLessThanOrEqual(r[i - 1].values.noteMs!);
      expect(r[i].values.noteMsPeak!).toBeLessThanOrEqual(r[i - 1].values.noteMsPeak!);
    }
    expect(easings().filter(e => e.game === "shell-song").map(e => `${e.level} ${e.metric}`)).toEqual(["w2-1 units", "w3-1 units", "w4-1 units", "w5-1 units"]);
    expect(songLevel("w6-8").rounds).toBe(5);
    expect(noteDuration({ ...createSong(songLevel("w3-1"), 1), rounds: 1 })).toBe(songLevel("w3-1").noteMs - SONG_PHRASE_STEP);
  });
  it("names the twists for what they ask", () => {
    expect(songLevel("w4-1").name).toBe("New phrases · 1");
    expect(songLevel("w4-1").goals[0]).toBe("Answer 4 new phrases");
    expect(songLevel("w5-3").goals[0]).toBe("Echo 4 paired phrases");
    expect(songLevel("w6-8").goals[0]).toBe("Play a long finale of 5 phrases");
    expect(songLevel("w1-1").goals[0]).toBe("Repeat 3 growing patterns");
  });
  it("has no response deadline and keeps Replay available in every phase of play", () => {
    for (const id of ["w1-1", "w4-8", "w5-8", "w6-8"] as const) {
      let s = createSong(songLevel(id), 9, false);
      while (s.phase === "watch") s = songStep(s, tick, 1 / 30);
      for (let i = 0; i < 600; i++) s = songStep(s, tick, 1 / 30);
      expect(s.phase).toBe("repeat");
      expect(songTransition(s, { type: "replay" }).phase).toBe("watch");
      expect(songTransition(songTransition(s, { type: "shell", index: s.pattern[0] }), { type: "replay" }).phase).toBe("watch");
    }
  });
});

describe("Rail Parade: the step never slows, and every round plays only proved seeds", () => {
  it("never slows the step at a world entry, start or peak", () => {
    const r = rows("rail-parade");
    for (let i = 1; i < r.length; i++) { expect(r[i].values.tick!).toBeLessThanOrEqual(r[i - 1].values.tick!); expect(r[i].values.tickPeak!).toBeLessThanOrEqual(r[i - 1].values.tickPeak!); }
  });
  it("plays every level and Endless only from their eight proved seeds", () => {
    for (const l of allParadeLevels) {
      expect(new Set(l.seeds).size, l.id).toBe(8);
      for (const entropy of [0, 1, 7, 8, 0xffffffff, 123456789]) expect(l.seeds).toContain(paradeServedSeed(l, entropy));
    }
    expect(endlessSeeds).toContain(paradeServedSeed("endless", 987654));
  });
});

describe("Crab Crossing: the curve never eases, and scored levels play only proved seeds", () => {
  it("never eases distance or rest share level to level, nor lane speed or hazard runs world to world", () => {
    const r = rows("crab-crossing");
    for (let i = 1; i < r.length; i++) {
      expect(r[i].values.distance!).toBeGreaterThanOrEqual(r[i - 1].values.distance!);
      expect(r[i].values.restShare!).toBeLessThanOrEqual(r[i - 1].values.restShare!);
    }
    // Served fastest lane speed and longest hazard run never ease from world to world.
    for (const metric of ["speed", "maxRun"] as const) {
      const worldMax = ["w1", "w2", "w3", "w4", "w5", "w6"].map(w => Math.max(...r.filter(row => row.level.startsWith(`${w}-`)).map(row => row.values[metric]!)));
      for (let i = 1; i < worldMax.length; i++) expect(worldMax[i], `${metric} w${i + 1} vs w${i}`).toBeGreaterThanOrEqual(worldMax[i - 1]);
    }
  });
  it("plays scored levels only from their eight proved seeds and leaves Endless and Number Lagoon free", () => {
    for (const l of allCrossingLevels.filter(l => !l.counting)) {
      expect(l.seeds, l.id).toHaveLength(8);
      for (const entropy of [0, 5, 0xffffffff]) expect(l.seeds).toContain(crossingSeed(l, entropy));
    }
    expect(crossingSeed("endless", 4242)).toBe(4242);
    for (const l of allCrossingLevels.filter(l => l.counting)) expect(crossingSeed(l, 4242)).toBe(4242);
  });
});

describe("Palm Patrol: the 3D grove's workload beats, and every round plays only proved seeds", () => {
  it("shows the two world-entry workload drops in the boundary table as named rest beats of their own", () => {
    const palmEasings = easings().filter(e => e.game === "palm-patrol" && e.param === "workload");
    expect(palmEasings.map(e => `${e.from}→${e.level} ${e.metric} ${e.before}→${e.after}`).sort()).toEqual([
      "w3-8→w4-1 beetles 28→27", "w3-8→w4-1 nets 38→33", "w4-8→w5-1 beetles 28→27", "w4-8→w5-1 nets 38→33",
    ]);
    for (const level of ["w4-1", "w5-1"]) {
      const note = restBeats.find(n => n.game === "palm-patrol" && n.level === level && n.metric === "workload")!;
      // PP1.07 retired the march-speed rest beats: sway never eases, so each workload beat stands on its own.
      expect("restBeat" in note && note.restBeat.with).toBeUndefined();
      expect(restBeats.filter(n => n.game === "palm-patrol").map(n => `${n.level} ${n.metric}`)).toEqual(["w4-1 workload", "w5-1 workload"]);
    }
    // docs/ is left out of the public export; the engine checks above still run there.
    if (!exportedTree) expect(readFileSync("docs/ARCADE_BOUNDARIES.md", "utf8")).toContain("w3-8 → w4-1, Nets needed");
  });
  it("plays every arcade level and Endless only from their proved seeds, and Number Grove from its own", () => {
    for (const l of patrolLevels) {
      const pool = provedPatrol.levels[l.id];
      expect(pool.length, l.id).toBeGreaterThan(0);
      for (const entropy of [0, 1, 7, 8, 0xffffffff, 123456789]) expect(pool).toContain(patrolServedSeed(l, entropy));
    }
    expect(provedPatrol.endless.seeds).toContain(patrolServedSeed("endless", 987654));
    for (const l of groveLevels) {
      expect(provedGrove.levels[l.id], l.id).toHaveLength(8);
      for (const entropy of [0, 5, 0xffffffff]) expect(provedGrove.levels[l.id]).toContain(groveServedSeed(l, entropy));
    }
  });
});

describe("A3a dares and saves", () => {
  it("still witnesses each changed game's dares on the real launch path", () => {
    expect(pilotRun("rail-parade", "w1-5", 3).result?.facts?.streak).toBeGreaterThanOrEqual(6);
    expect(pilotRun("crab-crossing", "w2-2", 3).result?.facts?.clean).toBeGreaterThanOrEqual(1);
  });
  it("keeps stars and bests won under the old curves; a weaker finish on a new curve never rescores them", () => {
    // The frozen 3.0.0 save (tests/fixtures/arcade): learner b holds Shell Song stars from the old tempo and phrases.
    const shipped = JSON.parse(readFileSync("tests/fixtures/arcade/arcade-d1-shipped.json", "utf8")) as ArcadeSave, old = shipped.people.b.games["shell-song"]!;
    const level = Object.keys(old.stars)[0] as LevelId;
    const after = arcadeTransition(shipped, "b", { type: "finish", game: "shell-song", level, stars: 1, score: 1, round: "a3a-new-curve", name: "B" });
    expect(validArcade(after)).toBe(true);
    expect(after.people.b.games["shell-song"]!.stars).toEqual(old.stars);
    expect(after.people.b.games["shell-song"]!.best).toBe(old.best);
    for (const game of ["rail-parade", "crab-crossing", "palm-patrol"] as ArcadeId[]) {
      const won = arcadeTransition(emptyArcade(), "family", { type: "finish", game, level: "w6-8", stars: 3, score: 999, round: `${game}-v1`, name: "Kid" });
      const later = arcadeTransition(won, "family", { type: "finish", game, level: "w6-8", stars: 1, score: 10, round: `${game}-v2`, name: "Kid" });
      expect(later.people.family.games[game]!.stars["w6-8"]).toBe(3);
      expect(later.people.family.games[game]!.best).toBe(999);
    }
  });
  it("versions every changed descriptor, so a round says which curve it played", () => {
    for (const l of songLevels) expect(l.rulesVersion, l.id).toBe(2);
    // Rail Parade's and Crab Crossing's levels are version 3: the 3D parade and the 3D crossing.
    for (const l of [...allParadeLevels, ...allCrossingLevels]) expect(l.rulesVersion, l.id).toBe(3);
    expect(createSong(songLevel("w6-1"), 3).level).toMatchObject({ rulesVersion: 2 });
  });
});
