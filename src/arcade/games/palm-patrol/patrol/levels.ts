/**
 * The patrol's level table and Endless ramp (spec-palm-patrol: "What makes each world different",
 * "Endless", "Goals, score, saves", "Formations, swoop-in entries", "Power-ups"). The card, the goals
 * and the engine read these same numbers.
 *
 * All 48 arcade levels, W1-1 to W6-8, each world with its own idea. Number Grove is not served by this engine.
 */
import { levelNumber, nextRandom, worldOf, type ArcadeLevel, type LevelId } from "../../../types";
import { ARMOR_HP, CROWN_HP, DROP_ON, ENDLESS_FIRST_DROP } from "./tuning";

export type BeetleKind = "beetle" | "armored" | "crown";
/**
 * A beetle's place in its formation: a column (0 is the middle; halves allowed) and a row (0 is the top).
 * `lift` raises a slot above its row's base height, in u, to draw a shape such as an arch or a V; it is
 * never negative, so no settled beetle sits lower than its row allows.
 */
export type Slot = { readonly col: number; readonly row: 0 | 1 | 2; readonly kind: BeetleKind; readonly lift?: number };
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
   * none. Every eligible wave uses 3, and W2-1's Wave 1 uses 1. A level's last wave never drops,
   * whatever this says (`dropOf`).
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

/** Each world's eight level names, the same in every world, kept from the game as it shipped in 3.0. */
const LEVEL_NAMES = [
  "Marching visitors",
  "Husk toss",
  "Leafy shelter",
  "Quick nets",
  "Grove keepers",
  "Swoop & scoop",
  "Palm party",
  "The crowned visitor",
];

/** 1 for Coconut Cove up to 6 for Sunrise Palms. */
const worldNumber = (id: LevelId) => Number(worldOf(id).slice(1));
/**
 * Each world's waves of beetles before any Crown wave, indexed by world number: one in World 1, two in
 * World 2, three in Worlds 3 to 5 and four in World 6, as today.
 */
const WORLD_WAVES = [0, 1, 2, 3, 3, 3, 4];
/** Beetles in each of a world's waves from World 2 (World 1 grows level by level): ten in World 2, then nine. */
const WORLD_BEETLES = [0, 0, 10, 9, 9, 9, 9];
/** Armored beetles in each wave: none before World 3, then two of the nine, as today (nine beetles and 11 nets). */
const WORLD_ARMORED = [0, 0, 0, 2, 2, 2, 2];
/** The third star's aim target: 55% in World 1, 2.5% more each world, 67.5% in World 6. */
export const aimFor = (world: number) => 55 + 2.5 * (world - 1);
/** A shield missing from the start rotates through the three leaf shields in Worlds 5 and 6, as today. */
const gapFor = (world: number, index: number): -1 | 0 | 1 | 2 => (world >= 5 ? (((index - 1) % 3) as 0 | 1 | 2) : -1);

function level(id: LevelId): PatrolLevel {
  const index = levelNumber(id),
    world = worldNumber(id),
    step = (world - 1) * LEVELS_PER_WORLD + index - 1,
    // A Crown wave of its own ends Worlds 1 to 5; World 6's Crown flies in its last wave.
    waves = WORLD_WAVES[world] + Number(index === LEVELS_PER_WORLD && world < 6),
    aim = aimFor(world);
  return {
    id,
    world: worldOf(id),
    index,
    name: LEVEL_NAMES[index - 1],
    goals: [`Net every wave · ${waves} ${waves === 1 ? "wave" : "waves"}`, "Lose at most 1 heart", `No hearts lost · ${aim}% aim`],
    step,
    waves,
    aim,
    shieldGap: gapFor(world, index),
  };
}

/** The served arcade levels: all six worlds, W1-1 to W6-8. */
export const patrolLevels: readonly PatrolLevel[] = Array.from({ length: 6 * LEVELS_PER_WORLD }, (_, i) =>
  level(`w${Math.floor(i / LEVELS_PER_WORLD) + 1}-${(i % LEVELS_PER_WORLD) + 1}` as LevelId)
);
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

/** The first level with dives (W2-1) on the difficulty curve, and the 39 steps from there to W6-8. */
export const FIRST_DIVE_STEP = LEVELS_PER_WORLD;
const DIVE_SPAN = LAST_STEP - FIRST_DIVE_STEP;
/** Dives come every 3.80 s at W2-1, 0.0615 s sooner each level, down to 1.40 s at W6-8. */
export const diveEveryAt = (step: number) => 3.8 - (2.4 * (step - FIRST_DIVE_STEP)) / DIVE_SPAN;
/** Divers fall at 130.0 u/s at W2-1, 1.667 u/s faster each level, up to 195.0 u/s at W6-8. */
export const diveSpeedAt = (step: number) => 130 + (65 * (step - FIRST_DIVE_STEP)) / DIVE_SPAN;
/** At most one diver at a time from W2-1, two from W3-5 and three from W5-5. */
export const maxDiversAt = (step: number): 0 | 1 | 2 | 3 => (step < FIRST_DIVE_STEP ? 0 : step < 20 ? 1 : step < 36 ? 2 : 3);
/** A level's dives: none in World 1; S-curve dives from World 2; aimed at the Islander from World 4. */
export function divesAt(step: number): DivePlan | null {
  const max = maxDiversAt(step);
  return max === 0 ? null : { every: diveEveryAt(step), speed: diveSpeedAt(step), max, aimed: step >= 3 * LEVELS_PER_WORLD };
}

/** How high an arch's middle stands above its ends, and a V's arms above its point, in u. */
export const ARCH_LIFT = 14;
export const V_LIFT = 20;
/** A row of `k` beetles in columns side by side, centred, each raised by `lift(col)`. */
const liftedRow = (k: number, row: 0 | 1, lift: (col: number) => number, armored: readonly number[]): Slot[] =>
  centered(k).map((col) => ({ col, row, kind: (row === 0 && armored.includes(col) ? "armored" : "beetle") as BeetleKind, lift: lift(col) }));
/**
 * Breezy Palms' staggered arch: two rows whose middle stands 14 u higher than their ends; with nine beetles the
 * lower row sits staggered between the upper row's columns.
 */
export function archLayout(count: 9 | 10, armored: readonly number[] = []): Slot[] {
  const lift = (col: number) => ARCH_LIFT * (1 - (col * col) / 4);
  return [...liftedRow(5, 0, lift, armored), ...liftedRow(count - 5, 1, lift, armored)];
}
/** Moonlit Grove's V: five beetles above four set between them, the arms raised up to 20 u so the two rows point down. */
export function vLayout(armored: readonly number[] = []): Slot[] {
  const lift = (col: number) => (V_LIFT * col * col) / 4;
  return [...liftedRow(5, 0, lift, armored), ...liftedRow(4, 1, lift, armored)];
}
/** Breadfruit Ridge's twin wings: a body of one beetle at the top middle with a two-by-two wing either side. */
export function wingsLayout(armored: readonly number[] = []): Slot[] {
  return [
    ...centered(5).map((col) => ({ col, row: 0 as const, kind: (armored.includes(col) ? "armored" : "beetle") as BeetleKind })),
    ...[-2, -1, 1, 2].map((col) => ({ col, row: 1 as const, kind: "beetle" as BeetleKind })),
  ];
}
/**
 * W6-8's last wave: the Crown in the middle of a diamond of eight escorts on the Crown spacing (two above, two
 * either side and two below); the two escorts above it are armored.
 */
export function diamondCrown(): Slot[] {
  return [
    ...[-1, 1].map((col) => ({ col, row: 0 as const, kind: "armored" as BeetleKind })),
    ...[-2, -1, 0, 1, 2].map((col) => ({ col, row: 1 as const, kind: (col === 0 ? "crown" : "beetle") as BeetleKind })),
    ...[-1, 1].map((col) => ({ col, row: 2 as const, kind: "beetle" as BeetleKind })),
  ];
}

/** A wave's shape, by number: 0 classic rows, 1 a staggered arch, 2 a V, 3 twin wings. */
type ShapeId = 0 | 1 | 2 | 3;
/** Each world's shape for its waves, in order: World 2 arches, World 3 Vs, World 4 twin wings, Worlds 5 and 6 a mix. */
const WORLD_SHAPES: readonly (readonly ShapeId[])[] = [[], [], [1, 1], [2, 2, 2], [3, 3, 3], [3, 2, 1], [2, 3, 1, 0]];
/** The two armored beetles of a nine-beetle wave sit in its top row, one column either side of the middle. */
const ARMORED_COLS = [-1, 1];
function shapeSlots(shape: ShapeId, count: number, armored: number): Slot[] {
  const cols = ARMORED_COLS.slice(0, armored);
  if (shape === 1) return archLayout(count as 9 | 10, cols);
  if (shape === 2) return vLayout(cols);
  if (shape === 3) return wingsLayout(cols);
  return rowsLayout([5, count - 5], cols);
}
/**
 * How each world's waves swoop in. World 2's arches come in single file along one top arc (its side set by the
 * seed). World 3's Vs come in along both top arcs. World 4's twin wings fly in from both sides at once. Worlds 5
 * and 6 take turns: side arcs from one side on odd waves, both top arcs on even ones.
 */
function entryFor(world: number, wave: number, seed: number): EntryPlan {
  if (world === 2) return { from: "top", sides: sideFor(seed, wave) };
  if (world === 3) return { from: "top", sides: "both" };
  if (world === 4) return { from: "side", sides: "both" };
  return wave % 2 ? { from: "side", sides: sideFor(seed, wave) } : { from: "top", sides: "both" };
}

/** Worlds 2 to 6: dives from W2-1, power-ups in every wave but the last, and each world's own shapes. */
function worldWave(l: PatrolLevel, wave: number, seed: number): PatrolWave {
  const world = worldNumber(l.id),
    // W2-1's first bubble comes with its first net, so that a child is sure to see one; every other wave drops on its third.
    drop = l.id === "w2-1" && wave === 1 ? 1 : DROP_ON,
    base = { sway: swayAt(l.step), stepDown: stepDownAt(l.step), dives: divesAt(l.step), drop };
  if (wave > WORLD_WAVES[world]) return { ...base, formation: "crown", slots: soloCrown, entry: { from: "top", sides: sideFor(seed, wave) } };
  if (world === 6 && l.index === LEVELS_PER_WORLD && wave === WORLD_WAVES[world])
    return { ...base, formation: "crown", slots: diamondCrown(), entry: { from: "top", sides: "both" } };
  const slots = shapeSlots(WORLD_SHAPES[world][wave - 1], WORLD_BEETLES[world], WORLD_ARMORED[world]);
  return { ...base, formation: "standard", slots, entry: entryFor(world, wave, seed) };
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
    make = (w: number) => (l === "endless" ? endlessWave(w, seed >>> 0) : l.world === "w1" ? coveWave(l, w, seed >>> 0) : worldWave(l, w, seed >>> 0)),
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
