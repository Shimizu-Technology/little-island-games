/**
 * Six worlds, proved fair (PP1.07 / issue #230; spec-palm-patrol: "What makes each world different",
 * "Power-ups", "Formations", Testing Decision 9). The world rules hold on all 48 levels, and every rule
 * fails on a deliberately broken case, for the reason it names. The drop watch that runs in every level
 * proof refuses a broken drop. W2-1's guaranteed bubble reaches the child at every pace (the timing rule
 * pending Leon's approval in spec-approval-palm-patrol-2). World 1 and Endless keep PP1.04's saved runs
 * byte for byte, and the difficulty table reads the new rules with Helper strictly easier.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { boundaryTables } from "../src/arcade/boundaries";
import { botPlay, PACES } from "../src/arcade/games/palm-patrol/patrol/bot";
import { createPatrolIn, patrolIn, type PatrolState } from "../src/arcade/games/palm-patrol/patrol/engine";
import { archLayout, courseFor, patrolLevel, patrolLevels, vLayout, type Course, type PatrolLevel, type PatrolWave } from "../src/arcade/games/palm-patrol/patrol/levels";
import {
  curveProblems,
  dropFateProblems,
  dropSetProblems,
  fateText,
  HELPERS,
  LevelWatch,
  specDiveSpeed,
  specEvery,
  specStep,
  w21Drop,
  worldProblems,
  type CurveRow,
  type DropFate,
  type LevelEntry,
} from "../src/arcade/games/palm-patrol/patrol/prove";
import { provedPatrol } from "../src/arcade/games/palm-patrol/patrol/proved";
import type { LevelId } from "../src/arcade/types";

const proofs = JSON.parse(readFileSync("tests/fixtures/patrol-proofs.json", "utf8")) as {
  levels: Record<string, unknown>;
  dropTiming: { seed: number; paces: Record<string, { off: string; on: string }> };
  endless: unknown;
};
const real: LevelEntry[] = patrolLevels.map((level) => ({ level, course: (seed) => courseFor(level, seed) }));
const level = (id: string) => patrolLevel(id as LevelId)!;
/** The real 48 levels with one level's course or descriptor changed. */
function broken(id: string, change: { wave?: (w: number, wave: PatrolWave) => PatrolWave; level?: Partial<PatrolLevel>; course?: Partial<Course> }): LevelEntry[] {
  return real.map((e) => {
    if (e.level.id !== id) return e;
    const l = { ...e.level, ...change.level };
    return {
      level: l,
      course: (seed) => {
        const c = courseFor(e.level, seed),
          waves = new Map<number, PatrolWave>();
        return {
          ...c,
          ...change.course,
          wave: (w) => {
            if (!change.wave) return c.wave(w);
            if (!waves.has(w)) waves.set(w, change.wave(w, c.wave(w)));
            return waves.get(w)!;
          },
        };
      },
    };
  });
}
const onWave = (n: number, f: (wave: PatrolWave) => PatrolWave) => (w: number, wave: PatrolWave) => (w === n ? f(wave) : wave);
const everyWave = (f: (wave: PatrolWave) => PatrolWave) => (_: number, wave: PatrolWave) => f(wave);

describe("six worlds, each with its own idea", () => {
  it("all 48 levels keep today's names, waves, beetles, armor and nets and follow every world rule", () => {
    expect(patrolLevels.map((l) => l.id)).toEqual(Array.from({ length: 48 }, (_, i) => `w${Math.floor(i / 8) + 1}-${(i % 8) + 1}`));
    expect(worldProblems(real)).toEqual([]);
    // Two more seeds: the seed only mirrors a wave's swoop or sets its dives, never its rules.
    expect(worldProblems(real, 7)).toEqual([]);
    expect(worldProblems(real, 1234567)).toEqual([]);
  });

  it("reads the spec's ladders: sway 32.0 to 55.5 u/s, dives every 3.80 to 1.40 s at 130.0 to 195.0 u/s, 0 to 3 divers, aim 55% to 67.5%", () => {
    const first = (id: string) => courseFor(level(id), 1).wave(1);
    expect([first("w1-1").sway, first("w6-8").sway]).toEqual([32, 55.5]);
    expect(first("w1-8").dives).toBeNull();
    expect(first("w2-1").dives).toEqual({ every: 3.8, speed: 130, max: 1, aimed: false });
    expect(first("w6-8").dives).toMatchObject({ max: 3, aimed: true });
    expect(first("w6-8").dives!.every).toBeCloseTo(1.4, 9);
    expect(first("w6-8").dives!.speed).toBeCloseTo(195, 9);
    expect(first("w2-8").dives!.every).toBeCloseTo(3.369, 3);
    expect(first("w2-8").dives!.speed).toBeCloseTo(141.67, 2);
    const divers = patrolLevels.map((l) => courseFor(l, 1).wave(1).dives?.max ?? 0);
    expect([divers[7], divers[8], divers[19], divers[20], divers[35], divers[36], divers[47]]).toEqual([0, 1, 1, 2, 2, 3, 3]);
    expect([...new Set(patrolLevels.map((l) => l.aim))]).toEqual([55, 57.5, 60, 62.5, 65, 67.5]);
    expect(patrolLevels.filter((l) => l.shieldGap >= 0).map((l) => `${l.id}:${l.shieldGap}`)).toEqual(
      Array.from({ length: 16 }, (_, i) => `w${5 + Math.floor(i / 8)}-${(i % 8) + 1}:${(i % 8) % 3}`),
    );
  });

  it("fails each world rule on a broken level, for the reason it names", () => {
    const w34 = specStep("w3-4");
    expect(worldProblems(broken("w3-4", { wave: everyWave((w) => ({ ...w, sway: w.sway + 0.1 })) }))).toEqual([`w3-4: sway ${32 + 0.5 * w34 + 0.1} u/s, spec ${32 + 0.5 * w34}`]);
    expect(worldProblems(broken("w5-2", { wave: everyWave((w) => ({ ...w, dives: { ...w.dives!, every: w.dives!.every + 0.01 } })) }))).toEqual([
      `w5-2: dives every ${specEvery(specStep("w5-2")) + 0.01} s, spec ${specEvery(specStep("w5-2"))}`,
    ]);
    expect(worldProblems(broken("w4-7", { wave: everyWave((w) => ({ ...w, dives: { ...w.dives!, speed: w.dives!.speed - 0.5 } })) }))).toEqual([
      `w4-7: dives at ${specDiveSpeed(specStep("w4-7")) - 0.5} u/s, spec ${specDiveSpeed(specStep("w4-7"))}`,
    ]);
    expect(worldProblems(broken("w3-5", { wave: everyWave((w) => ({ ...w, dives: { ...w.dives!, max: 1 } })) }))).toEqual(["w3-5: at most 1 divers at once, spec 2"]);
    expect(worldProblems(broken("w4-2", { wave: everyWave((w) => ({ ...w, dives: { ...w.dives!, aimed: false } })) }))).toEqual(["w4-2: dives on S-curves, spec aimed"]);
    expect(worldProblems(broken("w2-6", { wave: everyWave((w) => ({ ...w, dives: { ...w.dives!, aimed: true } })) }))).toEqual(["w2-6: dives aimed at the Islander, spec S-curves"]);
    expect(worldProblems(broken("w2-3", { wave: onWave(1, (w) => ({ ...w, slots: w.slots.map((s) => ({ ...s, lift: 0 })) })) }))).toEqual(["w2-3 wave 1: not a staggered arch"]);
    expect(worldProblems(broken("w3-2", { wave: onWave(2, (w) => ({ ...w, slots: archLayout(9, [-1, 1]) })) }))).toEqual(["w3-2 wave 2: not a V"]);
    expect(worldProblems(broken("w4-3", { wave: onWave(3, (w) => ({ ...w, slots: vLayout([-1, 1]) })) }))).toEqual(["w4-3 wave 3: not twin wings"]);
    expect(worldProblems(broken("w4-6", { wave: onWave(1, (w) => ({ ...w, entry: { from: "top", sides: "both" } })) }))).toEqual(["w4-6 wave 1: twin wings not flying in from both sides"]);
    expect(worldProblems(broken("w5-4", { level: { shieldGap: -1 }, course: { shieldGap: -1 } }))).toEqual(["w5-4: shield gap -1, spec 0"]);
    expect(worldProblems(broken("w6-3", { wave: (n, w) => (n === 2 ? { ...w, slots: courseFor(level("w6-3"), 1).wave(1).slots } : w) }))).toEqual(["w6-3: waves 1 and 2 share a shape"]);
    expect(
      worldProblems(
        broken("w6-8", {
          wave: onWave(4, (w) => ({ ...w, slots: w.slots.map((s) => (s.kind === "crown" ? { ...s, row: 0 as const } : s.row === 0 && s.col === -1 ? { ...s, row: 1 as const, col: 0 } : s)) })),
        }),
      ),
    ).toEqual(["w6-8 wave 4: not the diamond escort"]);
    expect(worldProblems(broken("w6-1", { level: { aim: 65 } }))).toEqual(["w6-1: aim 65%, spec 67.5%"]);
    expect(worldProblems(broken("w2-2", { level: { name: "Another name" } }))).toEqual([`w2-2: named Another name, today ${level("w2-2").name}`]);
  });

  it("fails the counts, the drops, the Crown waves and the shapes on a broken level, for the reason each names", () => {
    expect(worldProblems(broken("w2-4", { wave: onWave(2, (w) => ({ ...w, slots: archLayout(9) })) }))).toEqual(["w2-4: 19 beetles, 0 armor, 19 nets; today 20, 0, 20"]);
    expect(worldProblems(broken("w5-7", { wave: onWave(2, (w) => ({ ...w, slots: w.slots.map((s) => (s.kind === "armored" && s.col > 0 ? { ...s, kind: "beetle" as const } : s)) })) }))).toEqual([
      "w5-7: 27 beetles, 5 armor, 32 nets; today 27, 6, 33",
      "w5-7 wave 2: 1 armored, spec 2",
    ]);
    expect(worldProblems(broken("w4-8", { wave: onWave(4, (w) => ({ ...w, slots: [{ col: 0, row: 1, kind: "beetle" }] })) }))).toEqual([
      "w4-8: 28 beetles, 6 armor, 34 nets; today 28, 6, 38",
      "w4-8 wave 4: not a Crown on its own",
    ]);
    expect(worldProblems(broken("w2-1", { wave: onWave(1, (w) => ({ ...w, drop: 3 })) }))).toEqual(["w2-1 wave 1: drops on net 3, spec 1"]);
    expect(worldProblems(broken("w3-6", { wave: onWave(2, (w) => ({ ...w, drop: null })) }))).toEqual(["w3-6 wave 2: drops on net none, spec 3"]);
    expect(worldProblems(broken("w1-8", { wave: onWave(1, (w) => ({ ...w, drop: 3 })) }))).toEqual(["w1-8 wave 1: drops on net 3, spec none"]);
    expect(worldProblems(broken("w5-2", { wave: onWave(1, (w) => ({ ...w, slots: w.slots.map((s, i) => (i === 8 ? { ...s, row: 2 as const } : s)) })) }))).toEqual(["w5-2 wave 1: a third row"]);
    // A V whose arms stand 2.5 times too high: its upper beetles crowd the row below.
    const steep = worldProblems(broken("w3-1", { wave: onWave(1, (w) => ({ ...w, slots: w.slots.map((s) => ({ ...s, lift: (s.lift ?? 0) * 2.5 })) })) }));
    expect(steep.length).toBeGreaterThan(0);
    expect(steep.every((p) => /^w3-1 wave 1: beetles \d+ and \d+ overlap$/.test(p))).toBe(true);
    expect(worldProblems(real.slice(1))[0]).toBe("the levels are not W1-1 to W6-8 in order");
  });

  it("fails the curves across the 48 levels: a sway that doesn't rise, dives that come later or fall slower, fewer divers, flight no slower than today", () => {
    const rows: CurveRow[] = patrolLevels.map((l) => {
      const w = courseFor(l, 1).wave(1);
      return { id: l.id, sway: w.sway, every: w.dives?.every ?? null, speed: w.dives?.speed ?? null, divers: w.dives?.max ?? 0 };
    });
    expect(curveProblems(rows)).toEqual([]);
    const edit = (id: string, change: Partial<CurveRow>) => rows.map((r) => (r.id === id ? { ...r, ...change } : r));
    expect(curveProblems(edit("w4-4", { sway: 45 }))).toEqual(["w4-4: sway 45 u/s, not above w4-3's 45"]);
    expect(curveProblems(edit("w3-3", { every: rows[17].every }))).toEqual([`w3-3: dives every ${rows[17].every} s, not sooner than w3-2's ${rows[17].every}`]);
    expect(curveProblems(edit("w5-5", { speed: rows[35].speed! }))).toEqual([`w5-5: dives at ${rows[35].speed} u/s, not faster than w5-4's ${rows[35].speed}`]);
    expect(curveProblems(edit("w6-2", { divers: 2 }))).toEqual(["w6-2: 2 divers at once, fewer than w6-1's 3"]);
    expect(curveProblems(edit("w6-8", { speed: 231 }))).toEqual(["w6-8: dives at 231 u/s, not slower than today's 231"]);
    expect(curveProblems(edit("w1-1", { sway: 40 }))).toEqual(["w1-1: sway 40 u/s, not slower than today's 40", "w1-2: sway 32.5 u/s, not above w1-1's 40"]);
    expect(curveProblems(edit("w3-1", { every: null, speed: null }))).toEqual(["w3-1: no dives after w2-8's"]);
  });
});

/** The bot plays a level over `course` with the drop watch on it. */
function watched(course: Course, id: string, seed: number) {
  const l = level(id),
    watch = new LevelWatch(course, l.id),
    run = botPlay(patrolIn(course), course, createPatrolIn(course, l, seed, false), { onState: (s, prev) => watch.see(s, prev) });
  return { watch, problems: watch.finish(run.state), state: run.state };
}
const reCourse = (id: string, seed: number, change: (w: number, wave: PatrolWave) => PatrolWave): Course => {
  const c = courseFor(level(id), seed);
  return { ...c, wave: (w) => change(w, c.wave(w)) };
};

describe("the drop watch in every level proof", () => {
  it("passes real rounds in every world from 2, and the gap shield stays open in Worlds 5 and 6", () => {
    for (const id of ["w2-1", "w2-8", "w3-8", "w5-1", "w6-8"]) {
      const { problems, watch, state } = watched(courseFor(level(id), 3), id, 3);
      expect(problems, id).toEqual([]);
      expect(state.phase).toBe("cleared");
      // Every wave but the last dropped one bubble.
      expect([...watch.drops.values()].every((n) => n === 1), id).toBe(true);
      expect(watch.drops.size, id).toBe(level(id).waves - 1);
      if (level(id).shieldGap >= 0) expect(state.shields[level(id).shieldGap]).toBe(0);
    }
  });

  it("fails a bubble on the wrong net, in a wave that drops none, or missing from a wave that should drop", () => {
    expect(watched(reCourse("w2-1", 3, (w, wave) => (w === 1 ? { ...wave, drop: 2 } : wave)), "w2-1", 3).problems).toEqual([expect.stringMatching(/^wave 1 tick \d+: a bubble on net 2, not net 1$/)]);
    expect(watched(reCourse("w1-8", 3, (w, wave) => (w === 1 ? { ...wave, drop: 3 } : wave)), "w1-8", 3).problems).toEqual([
      expect.stringMatching(/^wave 1 tick \d+: a bubble in wave 1, which drops none$/),
    ]);
    expect(watched(reCourse("w3-1", 3, (w, wave) => (w === 2 ? { ...wave, drop: null } : wave)), "w3-1", 3).problems).toEqual([expect.stringMatching(/^wave 3 tick \d+: wave 2 dropped 0 bubbles$/)]);
  });

  it("fails a bubble of the wrong kind, a second bubble in a wave, and a mended gap shield", () => {
    const course = courseFor(level("w5-1"), 3);
    let pair: [PatrolState, PatrolState] | null = null;
    botPlay(patrolIn(course), course, createPatrolIn(course, level("w5-1"), 3, false), {
      until: () => pair !== null,
      onState: (s, prev) => {
        if (!pair && s.bubbles.length > prev.bubbles.length && s.tick > prev.tick) pair = [prev, s];
      },
    });
    const [prev, next] = pair!,
      fresh = next.bubbles.at(-1)!,
      see = (n: PatrolState, p: PatrolState = prev) => {
        const watch = new LevelWatch(course, "w5-1");
        watch.see(n, p);
        return watch.problems.map((x) => x.replace(/^wave \d+ tick \d+: /, ""));
      };
    expect(see(next)).toEqual([]);
    const other = fresh.kind === "twin" ? "repair" : "twin";
    expect(see({ ...next, bubbles: [...next.bubbles.slice(0, -1), { ...fresh, kind: other }] })).toEqual([`a ${other} bubble with shields ${prev.shields.join(",")}`]);
    expect(see({ ...next, bubbles: [...next.bubbles, { ...fresh, x: fresh.x + 30 }] })).toEqual([`a second bubble in wave ${fresh.wave}`]);
    const gap = level("w5-1").shieldGap;
    expect(see({ ...next, shields: next.shields.map((n, i) => (i === gap ? 1 : n)) })).toEqual([`the missing shield ${gap} was mended`]);
  });
});

describe("W2-1's guaranteed bubble reaches the child at every pace (timing rule pending spec-approval-palm-patrol-2)", () => {
  const w21 = level("w2-1"),
    seed = proofs.dropTiming.seed,
    fates = PACES.flatMap((pace) => HELPERS.map((h) => ({ pace, h, fate: w21Drop(w21, seed, h, pace) })));

  it("is caught in play or glides home in the clear beat on all eight runs, never lost; at least one of each", () => {
    expect(dropSetProblems(fates.map((f) => f.fate))).toEqual([]);
    expect(fates.some((f) => f.fate.fate === "caught")).toBe(true);
    expect(fates.some((f) => f.fate.fate === "glide")).toBe(true);
  });

  it("matches the table the script measured and saved, pace by pace", () => {
    const table: Record<string, { off: string; on: string }> = {};
    for (const { pace, h, fate } of fates) (table[pace] ??= { off: "", on: "" })[h ? "on" : "off"] = fateText(fate);
    expect(table).toEqual(proofs.dropTiming.paces);
    // The first proved W2-1 seed.
    expect(seed).toBe(provedPatrol.levels["w2-1"][0]);
  });

  it("fails a lost bubble, a set with no glide or no catch, and a clear beat that changes shots, landed or aim", () => {
    // A child who steps around every bubble at the steady pace: the bubble falls past the Islander and is lost.
    const lost = w21Drop(w21, seed, false, 1.11, { catchBubbles: false });
    expect(lost.fate).toBe("lost");
    expect(dropFateProblems(lost)).toEqual([`the bubble was lost in wave ${lost.wave} ${lost.stage}`]);
    const caught = fates.filter((f) => f.fate.fate === "caught").map((f) => f.fate),
      glide = fates.find((f) => f.fate.fate === "glide")!.fate;
    expect(dropSetProblems(caught)).toEqual(["no run saw the bubble glide home in the clear beat"]);
    expect(dropSetProblems([glide])).toEqual(["no run caught the bubble in play"]);
    const changed: DropFate = { ...glide, endShots: glide.shots + 1 };
    expect(dropFateProblems(changed)).toEqual([`the clear beat changed shots ${glide.shots} → ${glide.shots + 1}, landed ${glide.landed} → ${glide.landed} or aim ${glide.aim} → ${glide.aim}`]);
    expect(dropFateProblems({ ...glide, endLanded: glide.landed - 1 })).toHaveLength(1);
  });
});

describe("World 1 and Endless stay as PP1.04 proved them", () => {
  it("keeps PP1.04's saved World 1 and Endless runs byte for byte", () => {
    const hash = (x: unknown) => createHash("sha256").update(JSON.stringify(x)).digest("hex"),
      w1 = Object.fromEntries(Object.entries(proofs.levels).filter(([id]) => id.startsWith("w1-")));
    expect(hash(w1)).toBe("516ef81385dc8f1fb72f38c7b4a47aa5073cc4da53a582c61d210e688c11760e");
    expect(hash(proofs.endless)).toBe("2421eec94f3fbc6c7692cb0084a96a6e3f0fa57665fe528dc7b3478049aad8f7");
  });
});

describe("the Arcade difficulty table for Palm Patrol", () => {
  const table = boundaryTables().find((t) => t.game === "palm-patrol")!;
  it("reads steady sway speed, beetles, armor, nets, dive interval, dive speed, most divers and facts", () => {
    expect(table.metrics.map((m) => m.id)).toEqual(["sway", "beetles", "armor", "nets", "dive", "diveSpeed", "divers", "facts"]);
    const row = (id: string) => table.rows.find((r) => r.level === id)!.values;
    expect(row("w1-1")).toEqual({ sway: 32, beetles: 5, armor: 0, nets: 5, dive: null, diveSpeed: null, divers: 0, facts: null });
    expect(row("w2-1")).toEqual({ sway: 36, beetles: 20, armor: 0, nets: 20, dive: 3.8, diveSpeed: 130, divers: 1, facts: null });
    expect(row("w6-8")).toEqual({ sway: 55.5, beetles: 36, armor: 8, nets: 48, dive: 1.4, diveSpeed: 195, divers: 3, facts: null });
    expect(row("learn-4").facts).toBe(4);
  });
  it("makes Helper strictly easier on every level and metric", () => {
    expect(table.helper.length).toBe(48 + 2 * 40);
    for (const h of table.helper) expect(h.harder === "up" ? h.on < h.off : h.on > h.off, `${h.level} ${h.metric}`).toBe(true);
  });
});
