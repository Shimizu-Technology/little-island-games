/**
 * The planning bot's proofs (PP1.04 / issue #227): 18-wave Endless runs replayed and watched, Finish,
 * Pause across every sub-state, Helper switched mid-round, and dive eligibility across every return path
 * (spec-palm-patrol: "Endless", "Power-ups", "Pausing and Helper mid-round", "Dive eligibility", Testing
 * Decisions 5, 9, 10, 11 and 13). Every watch also has a broken case here that it must refuse.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { botPlay, decodeInputs, replayInputs, type BotEngine, type BotInput } from "../src/arcade/games/palm-patrol/patrol/bot";
import { createPatrolIn, patrolEngine, patrolIn, patrolResult, type PatrolState } from "../src/arcade/games/palm-patrol/patrol/engine";
import { diveStep, diveTicks } from "../src/arcade/games/palm-patrol/patrol/grove";
import { courseFor, patrolLevel, type Course, type PatrolWave } from "../src/arcade/games/palm-patrol/patrol/levels";
import {
  capBreatherProblems,
  EligibilityWatch,
  ENDLESS_WAVES,
  EndlessWatch,
  finishProblems,
  helperRun,
  helperSwitchProblems,
  HELPERS,
  pausePoints,
  pauseProblems,
  replayEndless,
  type ReturnPath,
} from "../src/arcade/games/palm-patrol/patrol/prove";
import { provedPatrol } from "../src/arcade/games/palm-patrol/patrol/proved";
import { living } from "../src/arcade/games/palm-patrol/patrol/state";
import { BREATHER_TICKS, BURST_TICKS, END_BEAT_TICKS, HEART_BREEZE_TICKS, SHIELD_Y, START_BREEZE_TICKS } from "../src/arcade/games/palm-patrol/patrol/tuning";
import { clearBeatCourse, divingLevel, endlessFrom, lazyEndless, play, repairScene } from "./helpers/patrol-scenes";

const real: BotEngine = { step: patrolEngine.step!, reduce: patrolEngine.reduce };
const proofs = JSON.parse(readFileSync("tests/fixtures/patrol-proofs.json", "utf8")) as {
  levels: Record<string, Record<string, { off: string; on: string }>>;
  endless: { waves: number; seeds: Record<string, { off: { end: number; inputs: string }; on: { end: number; inputs: string } }> };
};
const endlessRun = (seed: number, helper: boolean) => proofs.endless.seeds[seed][helper ? "on" : "off"];
const firstSeed = provedPatrol.endless.seeds[0];
/** The first state of a replay that `pred` accepts. */
function stateWhere(engine: BotEngine, start: PatrolState, inputs: readonly BotInput[], pred: (s: PatrolState) => boolean) {
  const s = replayInputs(engine, start, inputs, { until: pred });
  expect(pred(s)).toBe(true);
  return s;
}
/** Endless with some waves changed, to break one rule at a time. */
const changed = (seed: number, change: (w: number, wave: PatrolWave) => PatrolWave): Course => {
  const base = courseFor("endless", seed);
  return { ...base, wave: (w: number) => change(w, base.wave(w)) };
};
function watchBroken(course: Course, waves: number, opts: Parameters<typeof botPlay>[3] = {}, wrap: (e: BotEngine) => BotEngine = (e) => e) {
  const watch = new EndlessWatch(course);
  botPlay(wrap(patrolIn(course)), course, createPatrolIn(course, "endless", 7, false), {
    catchBubbles: false,
    until: (s) => s.wave > waves,
    maxTicks: 300 * 60 * 6,
    ...opts,
    onState: (s, prev) => watch.see(s, prev),
  });
  return watch.problems.join("\n");
}

describe("18-wave Endless runs, Helper off and on", () => {
  const replays = provedPatrol.endless.seeds.flatMap((seed) =>
    HELPERS.map((helper) => ({ seed, helper, ...replayEndless(seed, helper, decodeInputs(endlessRun(seed, helper).inputs), endlessRun(seed, helper).end) })),
  );

  it("replay every saved seed to Wave 19, every wave watched clean", () => {
    expect(provedPatrol.endless).toMatchObject({ waves: ENDLESS_WAVES });
    expect(provedPatrol.endless.seeds.length).toBeGreaterThanOrEqual(3);
    for (const r of replays) {
      expect(r.problems, `seed ${r.seed} helper ${r.helper}`).toEqual([]);
      expect(r.state.wave).toBe(19);
      expect(r.state.helped).toBe(r.helper);
    }
  });

  it("show Waves 1–3 calm, dives and one bubble a wave from Wave 4, Crown waves of 15 with 20, 21 and 22 nets", () => {
    for (const { watch } of replays) {
      for (let w = 1; w <= 3; w++) expect(watch.waves.get(w)).toMatchObject({ dives: 0, drops: 0 });
      expect(watch.waves.get(4)!.dives).toBeGreaterThan(0);
      for (let w = 4; w <= ENDLESS_WAVES; w++) expect(watch.waves.get(w)!.drops, `wave ${w}`).toBe(1);
      expect([6, 12, 18].map((w) => watch.waves.get(w))).toMatchObject([
        { beetles: 15, crowns: 1, nets: 20 },
        { beetles: 15, crowns: 1, nets: 21 },
        { beetles: 15, crowns: 1, nets: 22 },
      ]);
    }
    // Dives were measured at full speed on every diving wave (Helper off, in one run or another), and always slower than today's.
    const off = replays.filter((r) => !r.helper);
    for (let w = 4; w <= ENDLESS_WAVES; w++) expect(Math.max(...off.map((r) => r.watch.waves.get(w)!.diveSpeed)), `wave ${w}`).toBeGreaterThan(100);
  });

  it("open the 15.0 s breather on cap and Crown waves at the steady pace, and play on from it", () => {
    expect(capBreatherProblems(replays.map((r) => r.watch))).toEqual([]);
    const capBreathers = replays.reduce((n, r) => n + [16, 17, 18].reduce((k, w) => k + r.watch.waves.get(w)!.resumed, 0), 0);
    expect(capBreathers).toBeGreaterThanOrEqual(replays.length);
  });

  it("stop dropping once Finish is pressed: play stops, a falling bubble fades and Twin Toss ends", () => {
    const course = courseFor("endless", firstSeed),
      start = createPatrolIn(course, "endless", firstSeed, false),
      inputs = decodeInputs(endlessRun(firstSeed, false).inputs);
    // Before Wave 5's third net (its drop is still to come), and with a bubble falling.
    const early = stateWhere(real, start, inputs, (s) => s.wave === 5 && s.stage === "fight" && s.beetles.filter((b) => b.mode !== "net").length > course.wave(5).slots.length - 2);
    const later = inputs.filter(([t]) => t > early.tick).map(([, input]) => input);
    expect(finishProblems(real, early, later)).toEqual([]);
    const falling = stateWhere(real, start, inputs, (s) => s.wave >= 5 && s.bubbles.length > 0);
    expect(finishProblems(real, falling)).toEqual([]);
    // Broken: a Finish that leaves the bubble falling is refused.
    const leaky: BotEngine = { ...real, reduce: (s, i) => (i.type === "finish" ? { ...real.reduce(s, i), bubbles: s.bubbles } : real.reduce(s, i)) };
    expect(finishProblems(leaky, falling).join()).toMatch(/bubble still falls/);
  });

  it("refuse broken Endless rules: an early dive, a bubble on the wrong net, a short Crown wave, fast dives, overlap, an early or late breather", () => {
    expect(watchBroken(changed(7, (w, wave) => (w === 2 ? { ...wave, dives: { every: 1, speed: 130, max: 1, aimed: false } } : wave)), 2)).toMatch(/dive before Wave 4/);
    expect(watchBroken(changed(7, (w, wave) => (w === 4 ? { ...wave, drop: 2 } : wave)), 4)).toMatch(/bubble on net 2/);
    expect(watchBroken(changed(7, (w, wave) => (w === 2 ? { ...wave, drop: 3 } : wave)), 2)).toMatch(/bubble before Wave 4/);
    expect(watchBroken(changed(7, (w, wave) => (w === 4 ? { ...wave, dives: { ...wave.dives!, speed: 240 } } : wave)), 4)).toMatch(/dive at 2\d\d\.\d u\/s, today 151/);
    expect(watchBroken(changed(7, (w, wave) => (w === 1 ? { ...wave, slots: [...wave.slots.slice(0, 9), { ...wave.slots[0], row: 0 }] } : wave)), 1)).toMatch(/overlap/);
    expect(watchBroken(changed(7, (w, wave) => (w === 6 ? { ...wave, slots: wave.slots.slice(0, 14) } : wave)), 6)).toMatch(/Crown wave of 14 beetles/);
    // A breather that opens early, or not at the start height, is refused.
    const base = createPatrolIn(courseFor("endless", 7), "endless", 7, false),
      fight = { ...base, tick: 9000, stage: "fight" as const, entry: base.entryTotal, burst: BURST_TICKS - 2, beetles: [] },
      early = new EndlessWatch(courseFor("endless", 7));
    early.see({ ...fight, tick: 9001, stage: "breather", burst: 0, wait: BREATHER_TICKS, marchY: 12 }, fight);
    expect(early.problems.join()).toMatch(/breather after 4499 ticks.*start height/);
    // A breather that opens late is refused, and so is play that runs past 15.0 s without one.
    const late = new EndlessWatch(courseFor("endless", 7)),
      full = { ...fight, burst: BURST_TICKS };
    late.see({ ...full, tick: 9001, stage: "breather", burst: 0, wait: BREATHER_TICKS, marchY: 0 }, full);
    expect(late.problems.join()).toMatch(/breather after 4501 ticks/);
    const over = new EndlessWatch(courseFor("endless", 7));
    over.see({ ...full, tick: 9001, burst: BURST_TICKS + 1 }, full);
    expect(over.problems.join()).toMatch(/play past 15\.0 s with no breather/);
    expect(capBreatherProblems([new EndlessWatch(courseFor("endless", 7))])).toContain("wave 6 never played on from a breather");
  });

  it("refuse broken drops: a second bubble while the first still falls, the wrong kind, and a Wave 4+ with none", () => {
    const netted = (s: PatrolState, course: Course) => course.wave(s.wave).slots.length - s.beetles.filter(living).length;
    // Broken: Wave 4 drops a second bubble on its fourth net, with the third net's bubble still falling.
    const twice = changed(7, (_, wave) => wave);
    const second = (e: BotEngine): BotEngine => ({
      ...e,
      step: (s, i, dt) => {
        const n = e.step(s, i, dt);
        if (n.wave !== 4 || s.wave !== 4 || !(netted(s, twice) < 4 && netted(n, twice) >= 4) || !n.bubbles.some((b) => b.wave === 4)) return n;
        return { ...n, bubbles: [...n.bubbles, { ...n.bubbles[0], y: n.bubbles[0].y - 50 }] };
      },
    });
    const both = watchBroken(twice, 4, {}, second);
    expect(both).toMatch(/a bubble on net 4/);
    expect(both).toMatch(/wave 4 dropped 2 bubbles/);
    // Broken: the bubble that drops is the other kind from what the shields call for.
    const flipped = (e: BotEngine): BotEngine => ({
      ...e,
      step: (s, i, dt) => {
        const n = e.step(s, i, dt);
        if (n.bubbles.length <= s.bubbles.length) return n;
        const last = n.bubbles[n.bubbles.length - 1];
        return { ...n, bubbles: [...n.bubbles.slice(0, -1), { ...last, kind: last.kind === "twin" ? "repair" : "twin" }] };
      },
    });
    expect(watchBroken(changed(7, (_, wave) => wave), 4, {}, flipped)).toMatch(/a (twin|repair) bubble with shields/);
    // Broken: a Wave 4+ that never drops.
    expect(watchBroken(changed(7, (w, wave) => (w === 4 ? { ...wave, drop: null } : wave)), 4)).toMatch(/wave 4 dropped 0 bubbles/);
  });
});

describe("Pause, mid-round and mid-beat", () => {
  const endlessStart = (seed: number, helper: boolean) => createPatrolIn(courseFor("endless", seed), "endless", seed, helper);

  it("ends Endless identically when paused mid-entry, mid-wave, mid-telegraph, mid-dive, mid-breather and mid-break", () => {
    const start = endlessStart(firstSeed, false),
      inputs = decodeInputs(endlessRun(firstSeed, false).inputs),
      points = pausePoints(real, start, inputs, (s) => s.tick >= endlessRun(firstSeed, false).end);
    expect(points.map((p) => p.name).sort()).toEqual(["mid-breather", "mid-dive", "mid-dive-telegraph", "mid-entry", "mid-wave", "mid-wave-break"]);
    for (const at of points) expect(pauseProblems(real, start, inputs, at, (s) => s.tick >= at.tick + 2400)).toEqual([]);
  });

  it("ends identically when paused in the ending beat and in the clear beat, which finish at once", () => {
    const lazy = lazyEndless(2, false),
      lazyPoints = pausePoints(lazy.engine, lazy.start, lazy.run.inputs, () => false);
    expect(lazy.run.state).toMatchObject({ phase: "over", end: "hearts" });
    const ending = lazyPoints.find((p) => p.name === "mid-ending-beat")!;
    expect(pauseProblems(lazy.engine, lazy.start, lazy.run.inputs, ending, () => false)).toEqual([]);
    const clear = play(clearBeatCourse(), 1, true, { pace: 4.55 }),
      beat = pausePoints(clear.engine, clear.start, clear.run.inputs, () => false).find((p) => p.name === "mid-clear-beat")!;
    expect(beat).toBeDefined();
    expect(pauseProblems(clear.engine, clear.start, clear.run.inputs, beat, () => false)).toEqual([]);
  });

  it("ends a World 1 level identically when paused mid-entry, mid-wave, mid-break and while the Crown's celebration plays", () => {
    const level = patrolLevel("w1-8")!,
      seed = provedPatrol.levels["w1-8"][0],
      start = createPatrolIn(courseFor(level, seed), level, seed, true),
      inputs = decodeInputs(proofs.levels["w1-8"][seed].on),
      points = pausePoints(real, start, inputs, () => false);
    expect(points.map((p) => p.name).sort()).toEqual(["mid-clear-beat", "mid-entry", "mid-wave", "mid-wave-break"]);
    for (const at of points) expect(pauseProblems(real, start, inputs, at, () => false)).toEqual([]);
  });

  it("refuses a Pause that changes the round", () => {
    const start = endlessStart(firstSeed, false),
      inputs = decodeInputs(endlessRun(firstSeed, false).inputs),
      at = pausePoints(real, start, inputs, (s) => s.tick >= 9000).find((p) => p.name === "mid-wave")!;
    // Broken: coming back from a pause nudges the formation's clock.
    const nudged: BotEngine = { ...real, reduce: (s, i) => (i.type === "resume" ? { ...real.reduce(s, i), form: s.form + 1 } : real.reduce(s, i)) };
    expect(pauseProblems(nudged, start, inputs, at, (s) => s.tick >= at.tick + 600).join()).toMatch(/changed the round/);
    // Broken: time keeps running while paused.
    const leaky: BotEngine = { ...real, step: (s, i, dt) => (s.phase === "paused" ? { ...real.step({ ...s, phase: "play", back: null }, i, dt), phase: "paused", back: "play" } : real.step(s, i, dt)) };
    expect(pauseProblems(leaky, start, inputs, at, (s) => s.tick >= at.tick + 600).join()).toMatch(/time ran while paused/);
    // Broken: a resumed fight that skips "Tap to continue" and its count.
    const skips: BotEngine = { ...real, reduce: (s, i) => (i.type === "resume" && s.phase === "paused" && s.back === "play" ? { ...real.reduce(s, i), phase: "play" } : real.reduce(s, i)) };
    expect(pauseProblems(skips, start, inputs, at, (s) => s.tick >= at.tick + 600).join()).toMatch(/resumed to play, not ready/);
    // Broken: a beat that ticks on while paused, and one that does not finish when play comes back.
    const lazy = lazyEndless(2, false),
      ending = pausePoints(lazy.engine, lazy.start, lazy.run.inputs, () => false).find((p) => p.name === "mid-ending-beat")!;
    const beatLeaks: BotEngine = {
      ...lazy.engine,
      step: (s, i, dt) => (s.phase === "paused" && s.back === "ending" ? { ...s, beat: Math.max(0, s.beat - 1) } : lazy.engine.step(s, i, dt)),
    };
    expect(pauseProblems(beatLeaks, lazy.start, lazy.run.inputs, ending, () => false).join()).toMatch(/time ran while paused/);
    const beatStays: BotEngine = { ...lazy.engine, reduce: (s, i) => (i.type === "resume" && s.phase === "paused" && s.back === "ending" ? { ...s, phase: "ending", back: null } : lazy.engine.reduce(s, i)) };
    expect(pauseProblems(beatStays, lazy.start, lazy.run.inputs, ending, () => false).join()).toMatch(/resumed to ending, not its end/);
  });
});

describe("Helper switched mid-round", () => {
  const atEntry = (s: PatrolState) => s.stage === "entry" && s.entry > 120;
  const atFight = (s: PatrolState) => s.stage === "fight" && s.burst > 900;
  const atTelegraph = (s: PatrolState) => s.stage === "fight" && s.beetles.some((b) => b.mode === "tele" && b.left < b.total - 20 && b.left > 20);

  it("in World 1 levels, on or off mid-entry and mid-wave: the bot still clears with 3 stars and no heart lost, and helped latches", () => {
    for (const id of ["w1-5", "w1-8"] as const) {
      const level = patrolLevel(id)!,
        seed = provedPatrol.levels[id][1],
        course = courseFor(level, seed);
      for (const [helper, at] of [
        [false, atEntry],
        [true, atFight],
        [false, atFight],
      ] as const) {
        const r = helperRun(real, course, createPatrolIn(course, level, seed, helper), !helper, at);
        expect(r.problems, `${id} ${helper}`).toEqual([]);
        expect(patrolResult(r.state)).toMatchObject({ cleared: true, stars: 3, helped: true });
        expect(r.state.lives.hit).toBe(0);
      }
    }
  });

  it("in Endless, on and off mid-telegraph: hits kept, the telegraph runs on, dives and sway change speed on the next tick", () => {
    for (const helper of HELPERS) {
      const course = courseFor("endless", firstSeed),
        r = helperRun(real, course, createPatrolIn(course, "endless", firstSeed, helper), !helper, (s) => s.wave >= 5 && atTelegraph(s), {
          catchBubbles: false,
          until: (s) => s.wave > 7,
        });
      expect(r.problems, `from ${helper}`).toEqual([]);
      expect(r.switched!.beetles.some((b) => b.mode === "tele")).toBe(true);
      expect(r.state).toMatchObject({ wave: 8, helped: true, helper: !helper });
    }
  });

  it("in Endless, on and off mid-dive: the dive goes on at the new speed on the next tick", () => {
    const atDive = (s: PatrolState) => s.wave >= 5 && s.stage === "fight" && s.beetles.some((b) => b.mode === "dive" && b.y > b.y0 + 40 && b.y < SHIELD_Y - 80);
    for (const helper of HELPERS) {
      const course = courseFor("endless", firstSeed),
        r = helperRun(real, course, createPatrolIn(course, "endless", firstSeed, helper), !helper, atDive, { catchBubbles: false, until: (s) => s.wave > 7 });
      expect(r.problems, `from ${helper}`).toEqual([]);
      // The dive check ran: the diver was diving across the switch and the tick after it.
      const diver = r.switched!.beetles.find((b) => b.mode === "dive")!;
      expect(r.next!.beetles.find((b) => b.id === diver.id)?.mode).toBe("dive");
      expect(r.state).toMatchObject({ helped: true, helper: !helper });
    }
  });

  it("changes nothing in the clear beat or the ending beat: the round's result is already fixed", () => {
    const cc = clearBeatCourse(),
      clear = helperRun(patrolIn(cc), cc, createPatrolIn(cc, cc.level!, 1, true), false, (s) => s.phase === "clearing", { pace: 4.55 });
    expect(clear.problems).toEqual([]);
    expect(patrolResult(clear.state)).toMatchObject({ cleared: true, helped: true });
    const lazy = lazyEndless(2, false),
      ending = stateWhere(lazy.engine, lazy.start, lazy.run.inputs, (s) => s.phase === "ending" && s.beat < END_BEAT_TICKS - 30),
      switched = lazy.engine.reduce(ending, { type: "helper", value: true });
    expect(helperSwitchProblems(ending, switched, null, lazy.course, true)).toEqual([]);
    let s = switched;
    while (s.phase === "ending") s = lazy.engine.step(s, { type: "tick" }, 1 / 60);
    expect(patrolResult(s)).toMatchObject({ outcome: "game-over", helped: false, end: "hearts" });
  });

  it("switched off after three or more hits ends the round in the 1.0 s ending beat, in a level and in Endless", () => {
    for (const course of [divingLevel(), endlessFrom(4, 3)]) {
      const r = helperRun(patrolIn(course), course, createPatrolIn(course, course.level ?? "endless", 3, true), false, (s) => s.lives.hit >= 3, {
        hold: (s) => s.lives.hit < 3,
        spare: () => true,
      });
      expect(r.problems).toEqual([]);
      expect(r.switched).toMatchObject({ phase: "ending", end: "helper", beat: END_BEAT_TICKS, bubbles: [], twin: 0 });
      expect(patrolResult(r.state)).toMatchObject({ outcome: "game-over", stars: 0, helped: true, end: "helper" });
    }
  });

  it("refuses a Helper switch that forgets hits, snaps a telegraph, or changes a beat", () => {
    const course = courseFor("endless", firstSeed),
      s = stateWhere(real, createPatrolIn(course, "endless", firstSeed, false), decodeInputs(endlessRun(firstSeed, false).inputs), (x) => x.wave >= 5 && atTelegraph(x) && x.stage === "fight");
    const hit = { ...s, lives: { ...s.lives, hit: 1, hearts: 2 } },
      on = real.reduce(hit, { type: "helper", value: true }),
      forgot = { ...on, lives: { ...on.lives, hit: 0, hearts: 5 } };
    expect(helperSwitchProblems(hit, on, real.step(on, { type: "tick" }, 1 / 300), course, true)).toEqual([]);
    expect(helperSwitchProblems(hit, forgot, null, course, true).join()).toMatch(/hits 1 became 0/);
    const next = real.step(on, { type: "tick" }, 1 / 300),
      snapped = { ...next, beetles: next.beetles.map((b) => (b.mode === "tele" ? { ...b, mode: "dive" as const, left: 0, total: 0 } : b)) };
    expect(helperSwitchProblems(hit, on, snapped, course, true).join()).toMatch(/telegraph of beetle \d+ jumped/);
    const beat = { ...s, phase: "ending" as const, end: "hearts" as const, beat: 100 };
    expect(helperSwitchProblems(beat, { ...beat, helper: true, helped: true }, null, course, true).join()).toMatch(/changed a round in its beat/);
    // Broken: Helper stays on after it is switched off.
    const helped = real.reduce(s, { type: "helper", value: true }),
      stuck = { ...real.reduce(helped, { type: "helper", value: false }), helper: true };
    expect(helperSwitchProblems(helped, stuck, null, course, false).join()).toMatch(/Helper is on after switching it off/);
    // Broken: a dive that keeps its old speed after Helper comes on.
    const diving = stateWhere(real, createPatrolIn(course, "endless", firstSeed, false), decodeInputs(endlessRun(firstSeed, false).inputs), (x) =>
        x.wave >= 5 && x.stage === "fight" && x.beetles.some((b) => b.mode === "dive" && b.y > b.y0 + 40 && b.y < SHIELD_Y - 80),
      ),
      sped = real.reduce(diving, { type: "helper", value: true }),
      after = real.step(sped, { type: "tick" }, 1 / 300),
      speed = course.wave(diving.wave).dives!.speed;
    expect(helperSwitchProblems(diving, sped, after, course, true)).toEqual([]);
    const old = { ...after, beetles: after.beetles.map((b) => (b.mode === "dive" ? { ...b, y: sped.beetles.find((x) => x.id === b.id)!.y + diveStep(speed, false) } : b)) };
    expect(helperSwitchProblems(diving, sped, old, course, true).join()).toMatch(/dive of beetle \d+ not at the new speed/);
  });
});

describe("dive eligibility across every return path", () => {
  const tally = (w: EligibilityWatch) => Object.fromEntries([...w.returned.keys()].map((k) => [k, [w.returned.get(k), w.settled.get(k) ?? 0, w.picked.get(k) ?? 0]]));

  it("holds in the saved Endless runs: leaf-shield bounces and breathers send beetles home, and none dives before it settles", () => {
    const seen = new Map<ReturnPath, number>();
    for (const seed of provedPatrol.endless.seeds)
      for (const helper of HELPERS) {
        const r = replayEndless(seed, helper, decodeInputs(endlessRun(seed, helper).inputs), endlessRun(seed, helper).end);
        expect(r.eligibility.problems).toEqual([]);
        for (const [k, n] of r.eligibility.picked) seen.set(k, (seen.get(k) ?? 0) + n);
      }
    expect(seen.get("shield")).toBeGreaterThan(0);
    expect(seen.get("breather")).toBeGreaterThan(0);
  });

  it("holds after a lost heart, and through Leaf Repair's 3.0 s breeze shield driven end to end", () => {
    const lazy = lazyEndless(1, true),
      lazyWatch = new EligibilityWatch(lazy.course);
    replayInputs(lazy.engine, lazy.start, lazy.run.inputs, { onState: (s, prev) => lazyWatch.see(s, prev) });
    expect(lazyWatch.problems).toEqual([]);
    expect(tally(lazyWatch).heart[2]).toBeGreaterThan(0);
    const scene = repairScene(1),
      watch = new EligibilityWatch(scene.course);
    expect(scene.blown).toBe(true);
    replayInputs(scene.engine, scene.start, scene.run.inputs, { onState: (s, prev) => watch.see(s, prev) });
    expect(watch.problems).toEqual([]);
    // Blown home by the Leaf Repair breeze, settled in its slot, and only then picked to dive again.
    expect(tally(watch)["breeze-repair"]).toEqual([1, 1, 1]);
    expect(scene.run.state.phase).toBe("cleared");
  });

  for (const kind of ["start", "heart"] as const)
    it(`holds through the ${kind === "start" ? "2.0 s start" : "1.8 s post-hit"} breeze shield, from an arranged state`, () => {
      // No diver can reach the palms under these in legal play, so a real diver is placed just above them with the shields worn away.
      const lazy = lazyEndless(1, false),
        s = stateWhere(lazy.engine, lazy.start, lazy.run.inputs, (x) => x.stage === "fight" && x.beetles.some((b) => b.mode === "dive" && b.y > b.y0 + 60));
      // The diver is the only beetle left and the dive clock is already full, so the picker looks for a diver
      // on every tick of the flight home: only the beetle's own state keeps it from being picked.
      const diver = s.beetles.find((b) => b.mode === "dive")!,
        every = lazy.course.wave(s.wave).dives!.every,
        arranged: PatrolState = {
          ...s,
          shields: [0, 0, 0],
          breeze: { kind, left: kind === "start" ? START_BREEZE_TICKS : HEART_BREEZE_TICKS },
          lives: kind === "heart" ? { ...s.lives, hit: 1, hearts: s.lives.maxHearts - 1 } : s.lives,
          burst: 0,
          diveClock: diveTicks(every, true),
          beetles: s.beetles.filter((b) => b.id === diver.id).map((b) => ({ ...b, y: 498 })),
        };
      const watch = new EligibilityWatch(lazy.course);
      let x = arranged,
        returnTicks = 0,
        settledAt = -1,
        pickedAt = -1;
      for (let i = 0; i < 300 * 8 && x.phase === "play" && pickedAt < 0; i++) {
        const next = lazy.engine.step(x, { type: "tick" }, 1 / 300);
        watch.see(next, x);
        const b = next.beetles.find((y) => y.id === diver.id);
        if (b?.mode === "return") {
          returnTicks++;
          expect(next.diveClock).toBeGreaterThanOrEqual(diveTicks(every, next.helper));
        }
        // Settling is arriving in the slot; the picker may take it that same tick, once it is exactly there.
        if (returnTicks && (b?.mode === "slot" || b?.mode === "tele") && settledAt < 0) settledAt = next.tick;
        if (returnTicks && b?.mode === "tele") pickedAt = next.tick;
        x = next;
      }
      expect(watch.problems).toEqual([]);
      expect(returnTicks).toBeGreaterThan(30);
      // Blown home, settled in its slot, and picked again only then.
      expect(tally(watch)[`breeze-${kind}`]).toEqual([1, 1, 1]);
      expect(settledAt).toBeGreaterThan(0);
      expect(pickedAt).toBeGreaterThanOrEqual(settledAt);
      expect(x.lives.hit).toBe(arranged.lives.hit);
    });

  it("refuses a pick before the beetle has settled", () => {
    const lazy = lazyEndless(1, false),
      watch = new EligibilityWatch(lazy.course);
    // Broken: the first returning beetle is turned straight into a telegraph.
    let broke = false;
    const engine: BotEngine = {
      ...lazy.engine,
      step: (s, i, dt) => {
        const next = lazy.engine.step(s, i, dt),
          b = next.beetles.find((y) => y.mode === "return" && y.y > 300 && s.beetles.some((z) => z.id === y.id && z.mode === "return"));
        if (broke || !b) return next;
        broke = true;
        return { ...next, beetles: next.beetles.map((y) => (y === b ? { ...y, mode: "tele" as const, left: 180, total: 180, x0: y.x, y0: y.y, side: 1 } : y)) };
      },
    };
    replayInputs(engine, lazy.start, lazy.run.inputs as BotInput[], { onState: (s, prev) => watch.see(s, prev), until: () => broke && watch.problems.length > 0 });
    expect(watch.problems.join()).toMatch(/picked to dive from return/);
  });
});
