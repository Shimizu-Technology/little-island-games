/**
 * Rounds the planning bot plays for the Pause, Helper and dive-eligibility proofs, beyond the saved
 * World 1 and Endless runs: Endless from Wave 4 with the bot leaving divers alone (hearts lost and an
 * ending beat), a short level that clears with a bubble still falling (the clear beat), a short diving
 * level, and the Leaf Repair scene that raises the 3.0 s breeze shield in play.
 */
import { botPlay, type BotEngine, type BotOptions, type BotRun } from "../../src/arcade/games/palm-patrol/patrol/bot";
import { createPatrolIn, patrolIn, type PatrolState } from "../../src/arcade/games/palm-patrol/patrol/engine";
import { courseFor, fixedCourse, patrolLevel, rowsLayout, type Course, type PatrolWave, type Slot } from "../../src/arcade/games/palm-patrol/patrol/levels";

export type Scene = { course: Course; engine: BotEngine; start: PatrolState; run: BotRun; until: (s: PatrolState) => boolean };
const w1 = patrolLevel("w1-1")!;

/** Endless from `from` on: the same waves, numbered from 1. */
export function endlessFrom(from: number, seed: number): Course {
  const base = courseFor("endless", seed);
  return { ...base, wave: (k: number) => base.wave(k + from - 1) };
}
export const plain = (counts: number[], extra: Partial<PatrolWave> = {}): PatrolWave => ({
  formation: "standard",
  slots: rowsLayout(counts),
  entry: { from: "top", sides: "both" },
  sway: 36,
  stepDown: 12,
  dives: null,
  drop: null,
  ...extra,
});

export function play(course: Course, seed: number, helper: boolean, opts: BotOptions = {}): Scene {
  const engine = patrolIn(course),
    start = createPatrolIn(course, course.level ?? "endless", seed, helper),
    run = botPlay(engine, course, start, opts),
    end = run.state.tick;
  return { course, engine, start, run, until: (s) => s.tick >= end && !["clearing", "ending"].includes(s.phase) && s.phase !== "play" };
}

const lazy = new Map<string, Scene>();
/** Endless from Wave 4, the bot leaving every diver alone: shields wear, hearts go, and the ending beat plays. Played once per seed. */
export function lazyEndless(seed: number, helper: boolean): Scene {
  const key = `${seed}:${helper}`;
  if (!lazy.has(key)) lazy.set(key, play(endlessFrom(4, seed), seed, helper, { spare: () => true }));
  return lazy.get(key)!;
}

/** W2-1's shape: two waves of ten, the first dropping its bubble on its first net (spec: "Drop-timing arithmetic"). */
export const clearBeatCourse = () => fixedCourse([plain([5, 5], { drop: 1 }), plain([5, 5])], { level: w1 });

/** A short level of diving waves, for Helper switched off past three hits in a level. */
export const divingLevel = () =>
  fixedCourse([plain([5, 5], { dives: { every: 0.6, speed: 160, max: 2, aimed: false } }), plain([5, 5], { dives: { every: 0.6, speed: 160, max: 2, aimed: false } })], {
    level: w1,
  });

/**
 * The Leaf Repair scene, legal play from start to end, over a course with the middle shield missing:
 * Wave 1's outer divers wear an outer shield, so its third net drops Leaf Repair; Wave 2 drops a second
 * Leaf Repair on its first net, before the first is caught. The child taps under each bubble as it
 * reaches the catch band: the first mends the shield, and with every active shield full the second
 * raises the 3.0 s breeze shield. Wave 3's one armored beetle hovers over the open middle lane and dives
 * down it while the bot holds its fire, and the breeze blows it home.
 */
export function repairCourse(): Course {
  const outer: Slot[] = [0, 1, 2].flatMap((row) => [-2, 2].map((col) => ({ col, row: row as 0 | 1 | 2, kind: "beetle" as const })));
  return fixedCourse(
    [
      { ...plain([1]), slots: outer, sway: 30, dives: { every: 0.4, speed: 190, max: 1, aimed: false }, drop: 3 },
      plain([5], { drop: 1 }),
      { ...plain([1], { sway: 0, dives: { every: 2.4, speed: 195, max: 1, aimed: false } }), slots: [{ col: 0, row: 0, kind: "armored" }] },
    ],
    { level: w1, shieldGap: 1 },
  );
}
export function repairScene(seed: number, helper = true): Scene & { blown: boolean } {
  let blown = false,
    settled = false,
    tapped = false;
  const course = repairCourse(),
    wornOuter = (s: PatrolState) => s.shields.some((n, i) => i !== 1 && n < 3),
    scene = play(course, seed, helper, {
      pace: 4.55,
      // Wave 1: no tossing until a diver has worn an outer shield. Wave 3: none until the breeze has blown the diver home and it has settled.
      hold: (s) => (s.wave === 1 && !wornOuter(s)) || (s.wave === 3 && !settled),
      spare: (s) => s.wave === 1 && !wornOuter(s),
      extra: (s) => {
        if (s.phase !== "play") return [];
        if (tapped && s.finger) {
          tapped = false;
          return [{ type: "up", id: 1 }];
        }
        const b = s.bubbles.find((x) => x.y >= 455 && x.y <= 530 && Math.abs(x.x - s.launcher) > 38);
        if (!b || s.finger || s.target !== null || s.wave < 2) return [];
        tapped = true;
        return [{ type: "down", id: 1, x: b.x }];
      },
      onState: (s, prev) => {
        if (s.wave !== 3) return;
        if (s.cue === "blow" && s.event > prev.event && prev.breeze?.kind === "repair") blown = true;
        if (blown && s.beetles.some((b) => b.mode === "slot") && prev.beetles.some((b) => b.mode === "return")) settled = true;
      },
    });
  return { ...scene, blown };
}
