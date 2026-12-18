/**
 * The patrol's level table and Endless ramp (spec-palm-patrol: "What makes each world different",
 * "Endless", "Goals, score, saves", "Formations, swoop-in entries"). The card, the goals and the
 * engine read these same numbers.
 *
 * Only World 1 and Endless are filled in here; Worlds 2 to 6 join the table later (PP1.07) as more
 * entries, with no engine change. Number Grove is not served by this engine.
 */
import { levelNumber, nextRandom, worldOf, type ArcadeLevel, type LevelId } from "../../../types";
import { palmLevel as todayLevel } from "../engine";
import { ARMOR_HP, CROWN_HP, DROP_ON, ENDLESS_FIRST_DROP } from "./tuning";

export type BeetleKind = "beetle" | "armored" | "crown";
/** A beetle's place in its formation: a column (0 is the middle; halves allowed) and a row (0 is the top). */
export type Slot = { readonly col: number; readonly row: 0 | 1 | 2; readonly kind: BeetleKind };
/** Where a wave swoops in from: the canopy top, or off-screen sides behind a 0.5 s canopy glow. */
export type EntryPlan = { readonly from: "top" | "side"; readonly sides: "left" | "right" | "both" };
/** Dives: one starts every `every` seconds while fewer than `max` are under way. */
export type DivePlan = { readonly every: number; readonly speed: number; readonly max: 1 | 2 | 3; readonly aimed: boolean };
export type PatrolWave = {
  readonly formation: "standard" | "crown";
  /** Beetle ids are indexes into this list. */
  readonly slots: readonly Slot[];
  readonly entry: EntryPlan;
  /** Steady sway, u/s (Helper off). It never speeds up as beetles thin out. */
  readonly sway: number;
  /** Step-down after each sway reversal, 10–14 u, clamped at the floor. */
  readonly stepDown: number;
  readonly dives: DivePlan | null;
  /**
   * The power-up drop: which netted beetle of the wave (1st, 2nd, …) drops its one bubble, or null for
   * none. Every eligible wave uses 3; PP1.07 gives W2-1's Wave 1 a 1 here. A level's last wave never
   * drops, whatever this says (`dropOf`).
   */
  readonly drop: number | null;
};
export type PatrolLevel = ArcadeLevel & {
  /** 0 for W1-1 up to 47 for W6-8: where the level sits on the difficulty curve. */
  readonly step: number;
  readonly waves: number;
  /** The third star's aim target, in percent (no time limit). */
  readonly aim: number;
  /** A leaf shield missing from the start (W5–W6), or -1. */
  readonly shieldGap: -1 | 0 | 1 | 2;
};

export const LEVELS_PER_WORLD = 8;
export const LAST_STEP = 6 * LEVELS_PER_WORLD - 1;
export const hpOf = (kind: BeetleKind) => (kind === "crown" ? CROWN_HP : kind === "armored" ? ARMOR_HP : 1);

/** Sway rises 0.5 u/s a level, 32.0 at W1-1 to 55.5 at W6-8. */
export const swayAt = (step: number) => 32 + 0.5 * step;
/** Step-down rises from 10 u at W1-1 to 14 u at W6-8. */
export const stepDownAt = (step: number) => 10 + (4 * step) / LAST_STEP;

const centered = (k: number) => Array.from({ length: k }, (_, i) => i - (k - 1) / 2);
/** Rows of beetles centred on the middle column, top row first; `armored` columns in the top row are armored. */
export function rowsLayout(counts: readonly number[], armored: readonly number[] = []): Slot[] {
  return counts.flatMap((k, row) =>
    centered(k).map((col) => ({ col, row: row as 0 | 1 | 2, kind: (row === 0 && armored.includes(col) ? "armored" : "beetle") as BeetleKind }))
  );
}
/** The 5 × 3 Crown grid: the Crown at the top middle and 14 escorts, the first `armored` flanking it armored. */
export function crownGrid(armored: number): Slot[] {
  const armoredCols = [-1, 1, -2].slice(0, armored);
  return [0, 1, 2].flatMap((row) =>
    centered(5).map((col) => ({
      col,
      row: row as 0 | 1 | 2,
      kind: (row === 0 && col === 0 ? "crown" : row === 0 && armoredCols.includes(col) ? "armored" : "beetle") as BeetleKind,
    }))
  );
}
/** World 1–5's last level ends with one Crown in a short wave of its own, on the middle row. */
export const soloCrown: readonly Slot[] = [{ col: 0, row: 1, kind: "crown" }];

/** One of two mirror images, fixed by the seed and the wave. */
export function sideFor(seed: number, wave: number): "left" | "right" {
  return nextRandom((seed ^ Math.imul(wave, 0x9e3779b9)) >>> 0)[1] < 0.5 ? "left" : "right";
}

/** Coconut Cove's beetles per level: 5, 5, 5, 8, 10, 12, 14 and 14 (with a Crown wave on W1-8). */
const COVE_COUNTS = [5, 5, 5, 8, 10, 12, 14, 14];
const COVE_ROWS: Record<number, readonly number[]> = { 5: [5], 8: [5, 3], 10: [5, 5], 12: [5, 4, 3], 14: [5, 5, 4] };

function level(id: LevelId): PatrolLevel {
  const index = levelNumber(id),
    world = worldOf(id),
    step = (Number(world.slice(1)) - 1) * LEVELS_PER_WORLD + index - 1,
    waves = 1 + Number(index === LEVELS_PER_WORLD),
    aim = 55;
  return {
    id,
    world,
    index,
    name: todayLevel(id).name,
    goals: [`Net every wave · ${waves} ${waves === 1 ? "wave" : "waves"}`, "Lose at most 1 heart", `No hearts lost · ${aim}% aim`],
    step,
    waves,
    aim,
    shieldGap: -1,
  };
}

/** The served arcade levels: World 1 here; Worlds 2 to 6 come with PP1.07. */
export const patrolLevels: readonly PatrolLevel[] = COVE_COUNTS.map((_, i) => level(`w1-${i + 1}` as LevelId));
export const patrolLevel = (id: LevelId) => patrolLevels.find((l) => l.id === id) ?? null;

/** Coconut Cove: gentle arcs and classic rows, no dives. */
function coveWave(l: PatrolLevel, wave: number, seed: number): PatrolWave {
  // Coconut Cove has no power-ups.
  const base = { sway: swayAt(l.step), stepDown: stepDownAt(l.step), dives: null, drop: null };
  if (wave === 2) return { ...base, formation: "crown", slots: soloCrown, entry: { from: "top", sides: sideFor(seed, wave) } };
  const count = COVE_COUNTS[l.index - 1],
    entry: EntryPlan = l.index <= 3 ? { from: "top", sides: sideFor(seed, wave) } : l.index === 6 || l.index === 7 ? { from: "side", sides: "both" } : { from: "top", sides: "both" };
  return { ...base, formation: "standard", slots: rowsLayout(COVE_ROWS[count]), entry };
}

/** Endless's ramp; every value stops rising at Wave 16. */
export const endlessCount = (w: number) => Math.min(15, 10 + Math.floor((w - 1) / 3));
export const endlessSway = (w: number) => 32 + (23.5 * Math.min(15, w - 1)) / 15;
export const endlessStepDown = (w: number) => 10 + (4 * Math.min(15, w - 1)) / 15;
export const endlessArmored = (w: number) => (w < 5 ? 0 : w < 9 ? 1 : w < 13 ? 2 : 3);
export const endlessCrown = (w: number) => w % 6 === 0;
export function endlessDives(w: number): DivePlan | null {
  if (w < 4) return null;
  const k = Math.min(12, w - 4);
  return { every: 3.8 - 0.2 * k, speed: 130 + (65 * k) / 12, max: w < 8 ? 1 : w < 13 ? 2 : 3, aimed: w >= 10 };
}
/** Every eligible wave's nets: one per beetle, two per armored beetle and five for the Crown. */
export const netsOf = (wave: PatrolWave) => wave.slots.reduce((n, s) => n + hpOf(s.kind), 0);

function endlessWave(w: number, seed: number): PatrolWave {
  const base = { sway: endlessSway(w), stepDown: endlessStepDown(w), dives: endlessDives(w), drop: w >= ENDLESS_FIRST_DROP ? DROP_ON : null },
    armored = endlessArmored(w);
  if (endlessCrown(w)) return { ...base, formation: "crown", slots: crownGrid(armored), entry: { from: "top", sides: "both" } };
  const n = endlessCount(w),
    entry: EntryPlan = w % 3 === 1 ? { from: "top", sides: "both" } : w % 3 === 2 ? { from: "side", sides: sideFor(seed, w) } : { from: "side", sides: "both" };
  return { ...base, formation: "standard", slots: rowsLayout([5, 5, n - 10].filter((k) => k > 0), [0, -2, 2].slice(0, armored)), entry };
}

/**
 * A round's waves as pure data: a level's, or Endless's (waves null, it never ends). Tests may build
 * their own to try a rule on its own, such as a shield gap or a dive in World 1.
 */
export type Course = {
  readonly level: PatrolLevel | null;
  readonly waves: number | null;
  readonly shieldGap: -1 | 0 | 1 | 2;
  readonly wave: (w: number) => PatrolWave;
};
const courses = new Map<string, Course>();
export function courseFor(l: PatrolLevel | "endless", seed: number): Course {
  const key = `${l === "endless" ? "endless" : l.id}:${seed >>> 0}`,
    known = courses.get(key);
  if (known) return known;
  const cache = new Map<number, PatrolWave>(),
    make = (w: number) => (l === "endless" ? endlessWave(w, seed >>> 0) : coveWave(l, w, seed >>> 0)),
    course: Course = {
      level: l === "endless" ? null : l,
      waves: l === "endless" ? null : l.waves,
      shieldGap: l === "endless" ? -1 : l.shieldGap,
      wave: (w) => {
        let wave = cache.get(w);
        if (!wave) {
          // Play reads the current and next wave; a long walk through the waves can't grow this without limit.
          if (cache.size >= 64) cache.clear();
          cache.set(w, (wave = make(w)));
        }
        return wave;
      },
    };
  if (courses.size > 64) courses.clear();
  courses.set(key, course);
  return course;
}
/**
 * Which netted beetle of wave `w` drops a power-up bubble, or null. Only a wave with another wave after
 * it can drop (Endless never runs out of waves), so a level's last wave never does.
 */
export function dropOf(course: Course, w: number): number | null {
  if (course.waves !== null && w >= course.waves) return null;
  return course.wave(w).drop;
}
/** Wave `w` has dropped its bubble once `netted` of its beetles are netted. */
export const droppedIn = (course: Course, w: number, netted: number) => {
  const at = dropOf(course, w);
  return at !== null && at >= 1 && netted >= at;
};

const totals = new WeakMap<Course, { beetles: number[]; nets: number[]; drops: number[] }>();
/**
 * Beetles, nets and power-up drops in waves 1 … w−1, as running sums, so each earlier wave is read once
 * per course. Every earlier wave was netted in full, so it dropped if it has beetles enough.
 */
export function totalsBefore(course: Course, w: number): { beetles: number; nets: number; drops: number } {
  let t = totals.get(course);
  if (!t) totals.set(course, (t = { beetles: [0], nets: [0], drops: [0] }));
  while (t.beetles.length < w) {
    const k = t.beetles.length,
      wave = course.wave(k);
    t.beetles.push(t.beetles[k - 1] + wave.slots.length);
    t.nets.push(t.nets[k - 1] + netsOf(wave));
    t.drops.push(t.drops[k - 1] + Number(droppedIn(course, k, wave.slots.length)));
  }
  return { beetles: t.beetles[w - 1], nets: t.nets[w - 1], drops: t.drops[w - 1] };
}
/**
 * A course from given waves, for tests and proofs: a level's when `level` is given (it ends after
 * the last wave and earns stars), otherwise an Endless one that repeats its last wave.
 */
export function fixedCourse(waves: readonly PatrolWave[], opts: { level?: PatrolLevel; shieldGap?: -1 | 0 | 1 | 2 } = {}): Course {
  return {
    level: opts.level ?? null,
    waves: opts.level ? waves.length : null,
    shieldGap: opts.shieldGap ?? opts.level?.shieldGap ?? -1,
    wave: (w) => waves[Math.min(waves.length, w) - 1],
  };
}
