/**
 * The planning bot itself (PP1.04 / issue #227; spec-palm-patrol: "Planning bot & certification"): it
 * reacts 0.35 s late, never tosses faster than its pace (1.11 tosses a second, or 2.0, 3.0 and 4.55 for
 * the drop timing checks), reads only the picture, the wave's shape and its own hand, and its saved
 * inputs replay to the same round. Then the saved 48-level pool: how the script made it, and World 1's
 * seeds replayed to a clear with 0 hearts lost, 3 stars and no breather, Helper off and on (Worlds 2 to 6
 * replay in tests/patrol-pool.test.ts).
 */
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  botPlay,
  decodeInputs,
  encodeInputs,
  PACES,
  paceTicks,
  REACTION_TICKS,
  replayInputs,
  shapeOf,
  sightOf,
  STEADY_PACE,
  travelTicks,
} from "../src/arcade/games/palm-patrol/patrol/bot";
import { createPatrolIn, patrolEngine, patrolResult, validPatrol } from "../src/arcade/games/palm-patrol/patrol/engine";
import { courseFor, patrolLevel, patrolLevels, sideFor } from "../src/arcade/games/palm-patrol/patrol/levels";
import { HELPERS, levelProblems, proveLevelRun, replayLevel } from "../src/arcade/games/palm-patrol/patrol/prove";
import { provedPatrol } from "../src/arcade/games/palm-patrol/patrol/proved";
import { candidates, MAX_TRIES } from "../scripts/arcade/prove-patrol";
import { clearBeatCourse, play } from "./helpers/patrol-scenes";

const engine = { step: patrolEngine.step!, reduce: patrolEngine.reduce };
const proofs = JSON.parse(readFileSync("tests/fixtures/patrol-proofs.json", "utf8")) as {
  version: 1;
  pace: number;
  levels: Record<string, Record<string, { off: string; on: string }>>;
};
const w18 = patrolLevel("w1-8")!;

describe("the planning bot", () => {
  it("waits 0.35 s before its first tap, and 0.35 s into every new wave", () => {
    const course = courseFor(w18, 5),
      starts: number[] = [0],
      run = botPlay(engine, course, createPatrolIn(course, w18, 5, false), {
        onState: (s, prev) => {
          if (s.wave !== prev.wave) starts.push(s.tick);
        },
      });
    expect(run.state.phase).toBe("cleared");
    expect(REACTION_TICKS).toBe(105);
    expect(starts).toHaveLength(2);
    for (const at of starts) {
      const first = run.inputs.find(([tick]) => tick >= at)!;
      expect(first[0] - at).toBeGreaterThanOrEqual(REACTION_TICKS);
    }
  });

  it("never tosses faster than its pace: 1.11 a second, or the faster 2.0, 3.0 and 4.55 for drop timing", () => {
    expect(PACES).toEqual([1.11, 2, 3, 4.55]);
    expect(PACES.map(paceTicks)).toEqual([271, 150, 100, 66]);
    const course = courseFor(w18, 9);
    for (const pace of PACES) {
      const run = botPlay(engine, course, createPatrolIn(course, w18, 9, false), { pace }),
        gaps = run.shots.slice(1).map((t, i) => t - run.shots[i]);
      expect(run.state.phase, `pace ${pace}`).toBe("cleared");
      expect(Math.min(...gaps), `pace ${pace}`).toBeGreaterThanOrEqual(paceTicks(pace));
      // At its pace, not slower: most tosses go as soon as the pace allows.
      expect(gaps.filter((g) => g === paceTicks(pace)).length, `pace ${pace}`).toBeGreaterThan(gaps.length / 3);
      expect(run.shots.length / (run.state.tick / 300)).toBeLessThanOrEqual(pace);
    }
  });

  it("reads only the picture, the wave's shape and its own hand: never the seed, the dive picker or the drop", () => {
    const course = courseFor("endless", 3);
    let s = createPatrolIn(course, "endless", 3, false);
    s = { ...s, tick: 400 };
    const sight = sightOf(course, s);
    expect(Object.keys(sight).sort()).toEqual(["shape", "tick", "view"]);
    expect(Object.keys(shapeOf(course.wave(9))).sort()).toEqual(["aimed", "diveSpeed", "entry", "formation", "slots", "stepDown", "sway"]);
    const seen = JSON.stringify(sight);
    for (const hidden of ["seed", "rng", "diveClock", "every", "drop", "burst", "marchX", "marchDir"]) expect(seen).not.toContain(`"${hidden}"`);
    // Two seeds that draw the same World 1 round get the very same taps: the bot can't tell them apart.
    const a = 11,
      b = [...Array(400).keys()].map((k) => k + 12).find((k) => sideFor(k, 1) === sideFor(a, 1))!,
      level = patrolLevel("w1-2")!,
      runs = [a, b].map((seed) => botPlay(engine, courseFor(level, seed), createPatrolIn(courseFor(level, seed), level, seed, false)));
    expect(runs[0].inputs).toEqual(runs[1].inputs);
    expect(runs[0].state.phase).toBe("cleared");
  });

  it("times its taps through the Islander's own sprint, and saves inputs as text that reads back exactly", () => {
    expect(travelTicks(100, 130)).toBe(1);
    expect(travelTicks(28, 332)).toBe(Math.ceil((304 - 18) / 3.2));
    const course = courseFor(w18, 4),
      run = botPlay(engine, course, createPatrolIn(course, w18, 4, true));
    const text = encodeInputs(run.inputs);
    expect(decodeInputs(text)).toEqual(run.inputs);
    const again = replayInputs(engine, createPatrolIn(course, w18, 4, true), decodeInputs(text));
    expect(again).toEqual(run.state);
    expect(validPatrol(again)).toBe(true);
  });

  it("at every pace, W2-1's guaranteed bubble is caught or glides home in the clear beat, never lost", () => {
    const course = clearBeatCourse();
    let beats = 0;
    for (const helper of HELPERS)
      for (const pace of PACES) {
        let caught = false,
          beat = false;
        const scene = play(course, 1, helper, {
          pace,
          onState: (s, prev) => {
            if (s.phase === "clearing" && prev.phase !== "clearing") beat = true;
            if ((s.cue === "twin" || s.cue === "repair") && s.event > prev.event) caught = true;
          },
        });
        expect(scene.run.state.phase, `pace ${pace}`).toBe("cleared");
        expect(caught || beat, `pace ${pace} helper ${helper}`).toBe(true);
        beats += Number(beat);
        expect(scene.run.state.landed).toBeLessThanOrEqual(scene.run.state.shots);
      }
    expect(beats).toBeGreaterThan(0);
  });
});

describe("the proved 48-level pool", () => {
  it("is what the script saved: eight seeds a level, the same in the table and the fixture", () => {
    expect(proofs.version).toBe(1);
    expect(proofs.pace).toBe(STEADY_PACE);
    expect(patrolLevels).toHaveLength(48);
    expect(Object.keys(provedPatrol.levels)).toEqual(patrolLevels.map((l) => l.id));
    for (const l of patrolLevels) {
      expect(provedPatrol.levels[l.id]).toHaveLength(8);
      expect(Object.keys(proofs.levels[l.id]).map(Number).sort()).toEqual([...provedPatrol.levels[l.id]].sort());
    }
  });

  it("is made again the same way: the first candidates that pass, in order, and a fresh bot run gives the very same inputs", () => {
    const skipped: string[] = [];
    patrolLevels.forEach((level, n) => {
      const order: number[] = [];
      for (const seed of candidates(0x9a1 + n * 977)) if (order.push(seed) === MAX_TRIES) break;
      const pool = provedPatrol.levels[level.id],
        upTo = order.indexOf(pool[pool.length - 1]);
      // The pool keeps candidate order, and every candidate before its last seed is either in it or was refused.
      expect(pool.map((seed) => order.indexOf(seed)), level.id).toEqual([...pool.map((seed) => order.indexOf(seed))].sort((a, b) => a - b));
      expect(pool.every((seed) => order.includes(seed)), level.id).toBe(true);
      for (const seed of order.slice(0, upTo + 1)) if (!pool.includes(seed)) skipped.push(`${level.id}:${seed}`);
    });
    // A candidate left out is one the proof refuses: here each lost a heart.
    expect(skipped.length).toBeLessThanOrEqual(8);
    for (const entry of skipped) {
      const [id, seed] = entry.split(":"),
        runs = HELPERS.map((h) => proveLevelRun(patrolLevel(id as "w1-1")!, Number(seed), h));
      expect(runs.some((r) => !r.ok), entry).toBe(true);
    }
    for (const id of ["w1-1", "w1-8", "w2-1", "w6-8"]) {
      const level = patrolLevel(id as "w1-1")!,
        seed = provedPatrol.levels[id][0];
      for (const helper of HELPERS) expect(encodeInputs(proveLevelRun(level, seed, helper).inputs)).toBe(proofs.levels[id][seed][helper ? "on" : "off"]);
    }
  });

  it("leaves today's 2D certified seeds alone, and the 3D pool serves every world and Endless for the gate build", () => {
    const script = readFileSync("scripts/arcade/prove-patrol.ts", "utf8");
    expect(script).not.toMatch(/certified\.ts["'`]/);
    expect(script).toContain('"src/arcade/games/palm-patrol/patrol/proved.ts"');
    // The switch lives in play/switch.ts, which imports nothing; play/choose.ts re-exports it. PP1.16 ships it
    // holding every world, Number Grove and Endless, so every arcade level and Endless draw on the 3D pool.
    const swtch = "src/arcade/games/palm-patrol/play/switch.ts";
    if (existsSync(swtch)) expect(readFileSync(swtch, "utf8")).toMatch(/PALM_3D[^=]*=\s*new Set\(\['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless'\]\)/);
  });

  for (const level of patrolLevels.filter((l) => l.world === "w1"))
    it(`${level.id}: every saved seed replays to a clear with 0 hearts lost, 3 stars and no breather, Helper off and on`, () => {
      for (const seed of provedPatrol.levels[level.id])
        for (const helper of HELPERS) {
          const { state: s, problems } = replayLevel(level, seed, helper, decodeInputs(proofs.levels[level.id][seed][helper ? "on" : "off"]));
          expect(problems, `${level.id} seed ${seed} helper ${helper}`).toEqual([]);
          expect(patrolResult(s)).toMatchObject({ cleared: true, stars: 3, helped: helper });
          expect(validPatrol(s)).toBe(true);
        }
    });

  it("fails a proof that is broken: a slower bot needs a breather, a level it can't finish, a lost heart, a missed star", () => {
    // Half the steady pace on W1-8: the 15 s breather opens, so the seed is refused.
    const slow = proveLevelRun(w18, provedPatrol.levels["w1-8"][0], false, { pace: 0.55 });
    expect(slow.ok).toBe(false);
    expect(slow.reason).toMatch(/breather/);
    // A bot that stops after a few tosses never clears.
    const stuck = proveLevelRun(w18, provedPatrol.levels["w1-8"][0], false, { hold: (s) => s.shots >= 4, maxTicks: 300 * 40 });
    expect(stuck.ok).toBe(false);
    expect(stuck.reason).toMatch(/ended play/);
    // A saved round with a heart taken away or its aim spoiled is refused.
    const course = courseFor(w18, provedPatrol.levels["w1-8"][0]),
      s = replayInputs(engine, createPatrolIn(course, w18, provedPatrol.levels["w1-8"][0], false), decodeInputs(proofs.levels["w1-8"][provedPatrol.levels["w1-8"][0]].off));
    expect(levelProblems(s, 0)).toEqual([]);
    expect(levelProblems({ ...s, lives: { ...s.lives, hit: 1, hearts: 2 } }, 0)).toEqual(["1 hearts lost", "2 stars"]);
    expect(levelProblems({ ...s, shots: s.shots * 3 }, 0)).toEqual(["2 stars"]);
  });
});
