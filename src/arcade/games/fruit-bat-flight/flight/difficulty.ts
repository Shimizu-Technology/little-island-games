/**
 * The new flight's own difficulty table (spec-fruit-bat: "Everything around the game", the
 * difficulty table and AR-07 rows). Every number is read from the seeds each level serves, through
 * the course and the engine, never retyped from the recipe:
 *
 * - the narrowest opening any of its seeds has at any moment, breathing included;
 * - the shortest time between two trees, at the fastest the tailwind pushes;
 * - the biggest change in height to the next opening, from the hover to the first one included;
 * - the typical change, judged world by world, because World 1's random draws wobble from one
 *   level to the next (0.039, 0.047, 0.044 ...) while Worlds 2 to 6 draw every size evenly;
 * - the trees to pass.
 *
 * Until a world switches on, the old table in boundaries.ts keeps guarding the 2D version that world
 * plays; `withFlightWorlds` there swaps a switched-on world's rows and reasons for these.
 */
import type { GameTable, LevelRow } from "../../../boundaries";
import { courseFor, type Course } from "./course";
import { createFlight, speedAt } from "./engine";
import { flightLevels, type FlightLevel } from "./levels";
import { START_Y } from "./tuning";

const round = (n: number) => Number(n.toFixed(4));
/** Moments a tailwind pulse is read at across one period: far finer than its swing. */
const PULSE_SAMPLES = 480;

/** What one served seed asks of a child, with Helper off or on. */
export function seedDemands(level: FlightLevel, seed: number, helper: boolean) {
  const course: Course = courseFor(level, seed),
    total = course.total!,
    // Helper's wider openings, as the engine places them: the first tree's opening on the glider's first frame.
    widen = createFlight(level, seed, helper).trees[0].open - course.tree(0).open,
    r = level.recipe,
    period = r.tailwind?.period ?? 1,
    fastest = Math.max(...Array.from({ length: PULSE_SAMPLES }, (_, k) => speedAt(r, helper, (period * k) / PULSE_SAMPLES)));
  let narrowest = Infinity,
    shortest = Infinity,
    biggest = 0,
    sum = 0;
  for (let i = 0; i < total; i++) {
    const t = course.tree(i),
      change = Math.abs(t.mid - (i ? course.tree(i - 1).mid : START_Y));
    narrowest = Math.min(narrowest, t.open + widen - (t.breathe?.amp ?? 0));
    if (i) shortest = Math.min(shortest, (t.x - course.tree(i - 1).x) / fastest);
    biggest = Math.max(biggest, change);
    sum += change;
  }
  return { narrowest, shortest, biggest, typical: sum / total };
}

/** A level's demands over every seed it serves: the hardest of each, and the typical change over all of them. */
export function levelDemands(level: FlightLevel, helper = false) {
  const each = level.seeds.map((seed) => seedDemands(level, seed, helper));
  if (!each.length) return null;
  return {
    narrowest: Math.min(...each.map((d) => d.narrowest)),
    shortest: Math.min(...each.map((d) => d.shortest)),
    biggest: Math.max(...each.map((d) => d.biggest)),
    typical: each.reduce((a, d) => a + d.typical, 0) / each.length,
  };
}

/** The new flight's table for W1-1 to W6-8. A level with no served seed shows no numbers. */
export function flightWorldTable(levels: readonly FlightLevel[] = flightLevels()): GameTable {
  const rows: LevelRow[] = levels.map((l) => {
    const d = levelDemands(l);
    return {
      level: l.id,
      values: d
        ? { narrowest: round(d.narrowest), shortest: round(d.shortest), biggest: round(d.biggest), typical: round(d.typical), trees: l.target }
        : { narrowest: null, shortest: null, biggest: null, typical: null, trees: l.target },
    };
  });
  return {
    game: "fruit-bat-flight",
    metrics: [
      { id: "narrowest", label: "Narrowest opening", harder: "down", kind: "hazard", unit: "H" },
      { id: "shortest", label: "Shortest time between trees", harder: "down", kind: "spawn", unit: "s" },
      { id: "biggest", label: "Biggest height change", harder: "up", kind: "hazard", unit: "H" },
      { id: "typical", label: "Typical height change", harder: "up", kind: "hazard", unit: "H", scope: "world" },
      { id: "trees", label: "Trees to pass", harder: "up", kind: "workload" },
    ],
    rows,
    helper: levels.flatMap((l) => {
      const off = levelDemands(l, false),
        on = levelDemands(l, true);
      if (!off || !on) return [];
      return [
        { level: l.id, metric: "narrowest", off: round(off.narrowest), on: round(on.narrowest), harder: "down" as const },
        { level: l.id, metric: "shortest", off: round(off.shortest), on: round(on.shortest), harder: "down" as const },
        { level: l.id, metric: "biggest", off: round(off.biggest), on: round(on.biggest), harder: "up" as const },
      ];
    }),
  };
}
