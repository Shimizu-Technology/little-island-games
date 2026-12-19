/**
 * AR-00 boundary table. Every value is read from the real level descriptors or the
 * real engine's runtime curve functions, never retyped. Reaction and spawn metrics are the
 * engine's runtime values, at the start of a level and at its hardest point in play (the
 * progress extremum), so an engine-only change shows up here. A metric "eases" when the next
 * level in a chain is easier on it than the level before. Each easing must be named in
 * restBeats.ts, either as a deliberate rest beat or with a stated reason and owner row, and
 * each note is bound to the largest easing that was reviewed.
 */
import { reefLevels } from "./games/reef-builder/engine";
import { createSong, noteDuration, songLevels, songResult, songStep, songTransition, type SongState } from "./games/shell-song/engine";
import { createRail, railLevels, railTick } from "./games/rail-parade/engine";
import { stepMsFor } from "./games/rail-parade/parade/garden";
import { RAIL_3D, rail3DLevel } from "./games/rail-parade/play/choose";
import { levelWorld } from "./games/crab-crossing/crossing/course";
import { createCrossing, crossingPace } from "./games/crab-crossing/crossing/engine";
import { longestRun } from "./games/crab-crossing/crossing/fairness";
import { crossingLevel, crossingLevels, type CrossingLevel } from "./games/crab-crossing/crossing/levels";
import { palmLevel } from "./games/palm-patrol/engine";
import { createPatrol, patrolDiveInterval, patrolDiveSpeed, patrolDivers, patrolSwaySpeed } from "./games/palm-patrol/patrol/engine";
import { courseFor, hpOf, patrolLevel, patrolLevels } from "./games/palm-patrol/patrol/levels";
import { beachLevels, beachStartSpeed, createBeach, paddleWidth } from "./games/beach-ball/engine";
import { playsBeach3D } from "./games/beach-ball/play/choose";
import { beachNextServe, courtOf as beachCourtOf, createBeachPlay, paddleWidth as beachPaddleWidth } from "./games/beach-ball/play/engine";
import { createFlight, flightGap, flightSpeed } from "./games/fruit-bat-flight/engine";
import { createRun, runSpeed } from "./games/lagoon-run/engine";
import { flightLevels, runLevels } from "./games/scrolling/content";
import { createCargo3D, rowClock, tideEvery } from "./games/canoe-cargo/cargo/engine";
import { cargoTarget, tideRule, voyageSum } from "./games/canoe-cargo/cargo/pace";
import { CLOCK_PER_TICK, COLS } from "./games/canoe-cargo/cargo/tuning";
import { flightWorldTable } from "./games/fruit-bat-flight/flight/difficulty";
import { allLevelIds, arcadeIds, worldOf, type ArcadeId, type LevelId, type WorldId } from "./types";

/** "up": a larger value is harder. "down": a smaller value is harder. */
export type Direction = "up" | "down";
/** `param` groups a runtime parameter's start and peak columns: one note covers both. `scope: "world"` compares each world's hardest served value against the world before it. */
export type MetricSpec = { id: string; label: string; harder: Direction; kind: "workload" | "reaction" | "spawn" | "memory" | "hazard"; unit?: string; param?: string; scope?: "world" };
export type LevelRow = { level: LevelId; values: Record<string, number | null> };
export type HelperRow = { level: LevelId; metric: string; off: number; on: number; harder: Direction };
export type GameTable = { game: ArcadeId; metrics: readonly MetricSpec[]; rows: readonly LevelRow[]; helper: readonly HelperRow[] };
export type Easing = { game: ArcadeId; chain: "worlds" | "learn"; from: LevelId; level: LevelId; metric: string; param: string; before: number; after: number; boundary: boolean };

const round = (n: number) => Number(n.toFixed(4));
const ordinary = (id: string) => !id.startsWith("learn-");
/** A runtime parameter read at a level's start and at its hardest point in play. */
const runtime = (id: string, label: string, harder: Direction, kind: MetricSpec["kind"], unit?: string): MetricSpec[] => [
  { id, label: `${label} at start`, harder, kind, unit, param: id },
  { id: `${id}Peak`, label: `${label} at its hardest`, harder, kind, unit, param: id },
];
/** Easing as a percentage of the earlier level's value. */
export const easedBy = (e: Pick<Easing, "before" | "after">) => Math.abs(e.after - e.before) / Math.abs(e.before) * 100;

/** Plays a perfect Shell Song round on the real engine and counts independent recall units and note lengths. */
export function songUnits(level: (typeof songLevels)[number]): { longestShown: number; longestUnits: number; firstNoteMs: number; fastestNoteMs: number } {
  let s: SongState = createSong(level, 42, false), steps = 0, longestShown = 0, longestUnits = 0, fastestNoteMs = Infinity;
  const firstNoteMs = noteDuration(s);
  while (!songResult(s) && steps++ < 4000) {
    if (s.phase === "watch") { fastestNoteMs = Math.min(fastestNoteMs, noteDuration(s)); s = songStep(s, { type: "tick" }, 1 / 30); continue; }
    if (s.phase === "picture") { s = songTransition(s, { type: "picture", word: level.word! }); continue; }
    if (s.phase === "repeat") {
      if (s.cursor === 0) {
        // Paired notes repeat the same shell; a pair is one thing to remember. The played phrase must
        // match the descriptor's authored motif units and taps (AR-02).
        const units = level.twist === "twins" ? s.pattern.length / 2 : s.pattern.length;
        if (units !== level.units[s.rounds] || s.pattern.length !== level.taps[s.rounds]) throw new Error(`Shell Song ${level.id} phrase ${s.rounds + 1} plays ${units} units in ${s.pattern.length} taps, but its descriptor says ${level.units[s.rounds]} in ${level.taps[s.rounds]}`);
        longestShown = Math.max(longestShown, s.pattern.length); longestUnits = Math.max(longestUnits, units);
      }
      s = songTransition(s, { type: "shell", index: s.pattern[s.cursor] });
      continue;
    }
    throw new Error(`Unexpected Shell Song phase ${s.phase}`);
  }
  if (!songResult(s)?.cleared) throw new Error(`Shell Song ${level.id} perfect replay did not clear`);
  return { longestShown, longestUnits, firstNoteMs, fastestNoteMs };
}

function table(game: ArcadeId): GameTable {
  switch (game) {
    case "reef-builder": return {
      game, metrics: [
        { id: "lines", label: "Lines to clear", harder: "up", kind: "workload" },
        { id: "shapes", label: "Shape pool", harder: "up", kind: "hazard" },
        { id: "rocks", label: "Rocks", harder: "up", kind: "hazard" },
      ],
      rows: reefLevels.map(l => ({ level: l.id, values: { lines: l.target, shapes: l.complexity, rocks: l.rocks.length } })),
      helper: [],
    };
    case "shell-song": return {
      game, metrics: [
        { id: "shells", label: "Shells", harder: "up", kind: "hazard" },
        { id: "units", label: "Longest phrase, independent units", harder: "up", kind: "memory" },
        { id: "phrases", label: "Phrases", harder: "up", kind: "workload" },
        ...runtime("noteMs", "Note length", "down", "reaction", "ms"),
      ],
      rows: songLevels.map(l => {
        const play = songUnits(l);
        return { level: l.id, values: { shells: l.shells, units: play.longestUnits, phrases: l.rounds, noteMs: play.firstNoteMs, noteMsPeak: play.fastestNoteMs } };
      }),
      helper: songLevels.map(l => ({ level: l.id, metric: "noteMs", off: noteDuration(createSong(l, 42, false)), on: noteDuration(createSong(l, 42, true)), harder: "down" as const })),
    };
    case "rail-parade": return {
      game, metrics: [
        ...runtime("tick", "Step time", "down", "reaction", "s"),
        { id: "food", label: "Food to collect", harder: "up", kind: "workload" },
        { id: "hedges", label: "Hedge cells", harder: "up", kind: "hazard" },
        { id: "snake", label: "Moving snake span", harder: "up", kind: "hazard" },
      ],
      // Each level reads the version it plays (play/choose.ts): a world switched on plays the new
      // parade, whose step stays steady from the first chick to the nest.
      rows: railLevels.map(l => {
        const p = rail3DLevel(l);
        if (p) return { level: l.id, values: { tick: round(stepMsFor(p, 0, false) / 1000), tickPeak: round(stepMsFor(p, p.target - 1, false) / 1000), food: p.target, hedges: p.hedges.length, snake: p.snake?.span ?? 0 } };
        // The step quickens as the parade collects food; the last stop is its hardest point.
        const s = createRail(l, 42, false);
        return { level: l.id, values: { tick: round(railTick(s)), tickPeak: round(railTick({ ...s, collected: l.target })), food: l.target, hedges: l.hedges.length, snake: l.snakeSpan } };
      }),
      helper: railLevels.filter(l => ordinary(l.id)).map(l => {
        const p = rail3DLevel(l);
        if (p) return { level: l.id, metric: "tick", off: round(stepMsFor(p, 0, false) / 1000), on: round(stepMsFor(p, 0, true) / 1000), harder: "down" as const };
        return { level: l.id, metric: "tick", off: round(railTick(createRail(l, 42, false))), on: round(railTick(createRail(l, 42, true))), harder: "down" as const };
      }),
    };
    case "crab-crossing": {
      // Reads the new crossing table for all 48 ordinary levels (p1.05). Number Lagoon (learn-1..8)
      // has no traffic or distance curve; trams are bell-warned crossings at tramSpeed × speedScale.
      // Fastest lane speed and longest hazard run are measured over every level's served seeds.
      // Speed is judged level by level, with the few sampling dips named in restBeats.ts. Run length
      // is judged per world, because World 1's proved runs wobble (2, 3, 2, 3, 3, 3, 2, 3).
      const served = (l: CrossingLevel) => {
        let maxSpeed = 0, maxRun = 0;
        for (const seed of l.seeds) {
          const w = levelWorld(l, seed);
          maxRun = Math.max(maxRun, longestRun(w, 1, l.distance));
          for (let r = 1; r <= l.distance; r++) {
            const row = w.row(r);
            if (row.lane && row.kind !== "tram") maxSpeed = Math.max(maxSpeed, row.lane.speed);
          }
        }
        return { maxSpeed, maxRun };
      };
      const measured = new Map(crossingLevels.map(l => [l.id, served(l)]));
      const fastest = (l: CrossingLevel, helper: boolean) =>
        measured.get(l.id)!.maxSpeed * crossingPace(createCrossing(l, l.seeds[0], helper));
      return {
        game, metrics: [
          { id: "distance", label: "Distance", harder: "up", kind: "workload", unit: "rows" },
          { id: "restShare", label: "Rest share", harder: "down", kind: "hazard" },
          { id: "speed", label: "Fastest lane speed", harder: "up", kind: "reaction", unit: "squares/s" },
          { id: "maxRun", label: "Longest hazard run", harder: "up", kind: "hazard", unit: "rows", scope: "world" },
        ],
        rows: allLevelIds.map(id => {
          const l = crossingLevel(id);
          if (!l || l.counting) return { level: id, values: { distance: null, restShare: null, speed: null, maxRun: null } };
          return { level: id, values: { distance: l.distance, restShare: round(l.recipe.restShare), speed: round(fastest(l, false)), maxRun: measured.get(l.id)!.maxRun } };
        }),
        helper: crossingLevels.map(l => ({ level: l.id, metric: "speed", off: round(fastest(l, false)), on: round(fastest(l, true)), harder: "up" as const })),
      };
    }
    case "palm-patrol": {
      // Reads the new patrol table for the 48 arcade levels (PP1.07) at the start of play: sway is steady and
      // never speeds up as beetles thin out, and a level's speeds are the same in every wave and on every seed.
      // Number Grove (learn-1..8) is still the 2D game and only counts its facts.
      const start = (id: LevelId, helper: boolean) => createPatrol(patrolLevel(id)!, 1, helper);
      const zero = (v: number) => v > 0 ? round(v) : null;
      const work = (id: LevelId) => {
        const course = courseFor(patrolLevel(id)!, 1), waves = Array.from({ length: course.waves ?? 0 }, (_, i) => course.wave(i + 1)), slots = waves.flatMap(w => w.slots);
        return { beetles: slots.length, armor: slots.filter(s => s.kind === "armored").length, nets: slots.reduce((n, s) => n + hpOf(s.kind), 0) };
      };
      return {
        game, metrics: [
          { id: "sway", label: "Steady sway speed", harder: "up", kind: "reaction", unit: "u/s" },
          // One workload parameter: a note on it covers all three columns.
          { id: "beetles", label: "Beetles to net, crowns included", harder: "up", kind: "workload", param: "workload" },
          { id: "armor", label: "Extra nets for armor", harder: "up", kind: "workload", param: "workload" },
          { id: "nets", label: "Nets needed, armor and crowns included", harder: "up", kind: "workload", param: "workload" },
          { id: "dive", label: "Dive interval", harder: "down", kind: "spawn", unit: "s" },
          { id: "diveSpeed", label: "Dive speed", harder: "up", kind: "reaction", unit: "u/s" },
          { id: "divers", label: "Most divers at once", harder: "up", kind: "hazard" },
          { id: "facts", label: "Facts", harder: "up", kind: "workload" },
        ],
        rows: allLevelIds.map(id => {
          if (!patrolLevel(id)) return { level: id, values: { sway: null, beetles: null, armor: null, nets: null, dive: null, diveSpeed: null, divers: null, facts: palmLevel(id).facts } };
          const s = start(id, false), w = work(id);
          return { level: id, values: { sway: round(patrolSwaySpeed(s)), beetles: w.beetles, armor: w.armor, nets: w.nets, dive: zero(patrolDiveInterval(s)), diveSpeed: zero(patrolDiveSpeed(s)), divers: patrolDivers(s), facts: null } };
        }),
        helper: patrolLevels.flatMap(l => {
          const off = start(l.id, false), on = start(l.id, true), rows = [{ level: l.id, metric: "sway", off: round(patrolSwaySpeed(off)), on: round(patrolSwaySpeed(on)), harder: "up" as const }];
          if (patrolDivers(off) === 0) return rows;
          return [
            ...rows,
            { level: l.id, metric: "dive", off: round(patrolDiveInterval(off)), on: round(patrolDiveInterval(on)), harder: "down" as const },
            { level: l.id, metric: "diveSpeed", off: round(patrolDiveSpeed(off)), on: round(patrolDiveSpeed(on)), harder: "up" as const },
          ];
        }),
      };
    }
    case "beach-ball": return {
      game, metrics: [
        ...runtime("serve", "Serve speed", "up", "reaction", "px/s"),
        { id: "points", label: "Points to win", harder: "up", kind: "workload" },
        { id: "balls", label: "Balls", harder: "up", kind: "hazard" },
        { id: "wind", label: "Wind", harder: "up", kind: "hazard" },
        { id: "spin", label: "Edge spin", harder: "up", kind: "hazard" },
      ],
      // Each level reads the version it plays (play/choose.ts): a world switched on plays the new
      // Beach Ball, read from its own engine's court and serve. Serves speed up with the points
      // played in both versions; the last serve before match point is the fastest.
      rows: beachLevels.map(l => {
        if (playsBeach3D(l)) {
          const s = createBeachPlay(l.id, 42, false), c = beachCourtOf(s), target = c.target!;
          return { level: l.id, values: { serve: round(beachNextServe(s)), servePeak: round(beachNextServe({ ...s, points: [target - 1, target - 1] })), points: target * c.countBy, balls: c.balls, wind: c.wind, spin: c.spin } };
        }
        const s = createBeach(l, 42, false);
        return { level: l.id, values: { serve: round(beachStartSpeed(s)), servePeak: round(beachStartSpeed({ ...s, points: [l.target - 1, l.target - 1] })), points: l.target * l.countBy, balls: l.balls, wind: l.wind, spin: l.spin } };
      }),
      helper: beachLevels.flatMap(l => {
        if (playsBeach3D(l)) {
          const off = createBeachPlay(l.id, 42, false), on = createBeachPlay(l.id, 42, true);
          return [
            { level: l.id, metric: "serve", off: round(beachNextServe(off)), on: round(beachNextServe(on)), harder: "up" as const },
            { level: l.id, metric: "paddle", off: beachPaddleWidth(off, 0), on: beachPaddleWidth(on, 0), harder: "down" as const },
          ];
        }
        const off = createBeach(l, 42, false), on = createBeach(l, 42, true);
        return [
          { level: l.id, metric: "serve", off: round(beachStartSpeed(off)), on: round(beachStartSpeed(on)), harder: "up" as const },
          { level: l.id, metric: "paddle", off: paddleWidth(off), on: paddleWidth(on), harder: "down" as const },
        ];
      }),
    };
    case "fruit-bat-flight": return {
      game, metrics: [
        ...runtime("speed", "Flight speed", "up", "reaction"),
        ...runtime("gap", "Opening", "down", "hazard"),
        { id: "gates", label: "Palms to pass", harder: "up", kind: "workload" },
        ...runtime("interval", "Gate interval", "down", "spawn", "s"),
      ],
      rows: flightLevels.map(l => {
        // Speed rises with palms passed and, from World 6, sways; the sway peaks at time π/4.8.
        // From World 5 the opening sways too; it is narrowest at time 3π/4.
        const s = createFlight(l, 42, false), fast = flightSpeed({ ...s, passed: l.target, time: Math.PI / 4.8 });
        return { level: l.id, values: { speed: round(flightSpeed(s)), speedPeak: round(fast), gap: round(flightGap(s)), gapPeak: round(flightGap({ ...s, time: Math.PI * 3 / 4 })), gates: l.target, interval: round(l.spacing / flightSpeed(s)), intervalPeak: round(l.spacing / fast) } };
      }),
      helper: flightLevels.flatMap(l => {
        const off = createFlight(l, 42, false), on = createFlight(l, 42, true);
        return [
          { level: l.id, metric: "speed", off: round(flightSpeed(off)), on: round(flightSpeed(on)), harder: "up" as const },
          { level: l.id, metric: "gap", off: round(flightGap(off)), on: round(flightGap(on)), harder: "down" as const },
        ];
      }),
    };
    case "lagoon-run": return {
      game, metrics: [
        ...runtime("speed", "Run speed", "up", "reaction"),
        { id: "markers", label: "Markers to pass", harder: "up", kind: "workload" },
        ...runtime("interval", "Row interval", "down", "spawn", "s"),
      ],
      rows: runLevels.map(l => {
        // Speed rises with markers passed; the finish line is the fastest point.
        const s = createRun(l, 42, false), fast = runSpeed({ ...s, passed: l.target });
        return { level: l.id, values: { speed: round(runSpeed(s)), speedPeak: round(fast), markers: l.target, interval: round(l.spacing / runSpeed(s)), intervalPeak: round(l.spacing / fast) } };
      }),
      helper: runLevels.map(l => ({ level: l.id, metric: "speed", off: round(runSpeed(createRun(l, 42, false))), on: round(runSpeed(createRun(l, 42, true))), harder: "up" as const })),
    };
    case "canoe-cargo": {
      // Worlds 1–6 read the new rules (cargo/): one steady fall time and one steady tide cadence per
      // level, each read at the start and one row short of the target and refused if they differ.
      // Opening rows are counted on the real starting hold. Number Voyage reads its own rules too
      // (CC1.13): canoes, its one opening row and its non-decreasing target sums.
      const steady = (id: LevelId, what: string, read: (lines: number) => number | null) => {
        const start = read(0), late = read(cargoTarget(id)! - 1);
        if (start !== late) throw new Error(`Canoe Cargo ${id} ${what} is not steady: ${start} at the start, ${late} one row short of the target`);
        return start;
      };
      const fall = (id: LevelId, helper: boolean) => steady(id, "fall time", lines => round(rowClock({ level: id, lines, helper, soft: false })! / CLOCK_PER_TICK / 1000));
      const tide = (id: LevelId, helper: boolean) => steady(id, "tide cadence", lines => { const rule = tideRule(id, lines); return rule && tideEvery(rule, helper); });
      const opening = (id: LevelId) => { const board = createCargo3D(id, 42).board; let rows = 0; while (rows < board.length / COLS && board.slice(board.length - (rows + 1) * COLS, board.length - rows * COLS).some(p => p?.stuck)) rows++; return rows; };
      const worlds = allLevelIds.filter(ordinary);
      return {
        game, metrics: [
          { id: "fall", label: "Steady fall time per row", harder: "down", kind: "reaction", unit: "s" },
          { id: "canoes", label: "Canoes to send", harder: "up", kind: "workload" },
          { id: "opening", label: "Opening rows", harder: "up", kind: "hazard" },
          { id: "tide", label: "Steady tide row every N loads", harder: "down", kind: "spawn" },
          { id: "sum", label: "Learn target sum", harder: "up", kind: "workload" },
        ],
        rows: [
          ...worlds.map(id => ({ level: id, values: { fall: fall(id, false), canoes: cargoTarget(id), opening: opening(id), tide: tide(id, false), sum: null } })),
          ...allLevelIds.filter(id => !ordinary(id)).map(id => ({ level: id, values: { fall: null, canoes: cargoTarget(id), opening: opening(id), tide: null, sum: voyageSum(id) } })),
        ],
        helper: worlds.flatMap(id => [
          { level: id, metric: "fall", off: fall(id, false)!, on: fall(id, true)!, harder: "down" as const },
          ...(tide(id, false) === null ? [] : [{ level: id, metric: "tide", off: tide(id, false)!, on: tide(id, true)!, harder: "down" as const }]),
        ]),
      };
    }
  }
}

let cached: readonly GameTable[] | null = null;
/** Builds the tables fresh from the engines. Tests use it after mutating an engine function. */
export const buildBoundaryTables = (): readonly GameTable[] => arcadeIds.map(table);
export const boundaryTables = (): readonly GameTable[] => cached ??= buildBoundaryTables();

/** Ordinary worlds form one chain, W1-1 … W6-8. The Learn world is its own chain. */
export function easings(tables = boundaryTables()): Easing[] {
  const out: Easing[] = [];
  for (const t of tables) for (const chain of ["worlds", "learn"] as const) {
    const rows = t.rows.filter(r => (chain === "learn") !== ordinary(r.level));
    for (const m of t.metrics) {
      if (m.scope === "world") {
        const worlds: { world: string; first: LevelId; last: LevelId; value: number }[] = [];
        for (const r of rows) {
          const v = r.values[m.id];
          if (v == null) continue;
          const w = r.level.split("-")[0], cur = worlds.at(-1);
          if (cur && cur.world === w) {
            cur.last = r.level;
            cur.value = m.harder === "up" ? Math.max(cur.value, v) : Math.min(cur.value, v);
          } else {
            worlds.push({ world: w, first: r.level, last: r.level, value: v });
          }
        }
        for (let i = 1; i < worlds.length; i++) {
          const before = worlds[i - 1].value, after = worlds[i].value;
          const eased = m.harder === "up" ? after < before - 1e-9 : after > before + 1e-9;
          if (eased) out.push({ game: t.game, chain, from: worlds[i - 1].last, level: worlds[i].first, metric: m.id, param: m.param ?? m.id, before, after, boundary: true });
        }
        continue;
      }
      for (let i = 1; i < rows.length; i++) {
        const before = rows[i - 1].values[m.id], after = rows[i].values[m.id];
        if (before == null || after == null) continue;
        const eased = m.harder === "up" ? after < before - 1e-9 : after > before + 1e-9;
        if (eased) out.push({ game: t.game, chain, from: rows[i - 1].level, level: rows[i].level, metric: m.id, param: m.param ?? m.id, before, after, boundary: rows[i - 1].level.split("-")[0] !== rows[i].level.split("-")[0] });
      }
    }
  }
  return out;
}

/**
 * `with` names another parameter's rest beat at the same step that this one was reviewed beside, as when
 * a world entry eases both march speed and workload while it teaches one new thing.
 */
export type RestBeat = { teaches: string; reason: string; with?: string };
/**
 * Either a deliberate rest beat or a known easing with a stated reason and the ledger row that owns it.
 * `metric` names a parameter: one note covers its start and peak columns. `upTo` is the largest
 * easing that was reviewed, as a percentage of the earlier level's value. A bigger drop needs a fresh review.
 */
export type EasingNote =
  | { game: ArcadeId; level: LevelId; metric: string; upTo: number; restBeat: RestBeat }
  | { game: ArcadeId; level: LevelId; metric: string; upTo: number; reason: string; owner: string };

export function boundaryIssues(notes: readonly EasingNote[], tables = boundaryTables()): string[] {
  const issues: string[] = [], found = easings(tables), key = (n: { game: string; level: string; metric: string; param?: string }) => `${n.game} ${n.level} ${n.param ?? n.metric}`;
  const byKey = new Map<string, EasingNote>();
  for (const n of notes) {
    if (byKey.has(key(n))) issues.push(`Duplicate note: ${key(n)}`);
    byKey.set(key(n), n);
    const text = "restBeat" in n ? [n.restBeat.teaches, n.restBeat.reason] : [n.reason, n.owner];
    if (text.some(s => typeof s !== "string" || s.trim().length < 3)) issues.push(`Note without a stated reason: ${key(n)}`);
    if (!("restBeat" in n) && !/^[A-Z]{2,3}-\d{2}[a-z]?$/.test(n.owner)) issues.push(`Note owner must be a ledger row: ${key(n)}`);
    if (typeof n.upTo !== "number" || !(n.upTo > 0 && n.upTo <= 100)) issues.push(`Note without a reviewed bound: ${key(n)}`);
  }
  for (const e of found) {
    const n = byKey.get(key(e));
    if (!n) issues.push(`Unexplained easing: ${e.game} ${e.from} → ${e.level} ${e.metric} ${e.before} → ${e.after}`);
    else if (easedBy(e) > n.upTo + 1e-6) issues.push(`Easing larger than reviewed: ${e.game} ${e.from} → ${e.level} ${e.metric} ${e.before} → ${e.after} eases ${Number(easedBy(e).toFixed(1))}%, reviewed up to ${n.upTo}%`);
  }
  for (const n of notes) if (!found.some(e => key(e) === key(n))) issues.push(`Stale note, no easing here any more: ${key(n)}`);
  // A rest beat eases one parameter. Further easings at the same step need their own owned reason, or a
  // rest beat that names the beat it was reviewed beside.
  const beats = notes.filter((n): n is Extract<EasingNote, { restBeat: RestBeat }> => "restBeat" in n);
  for (const n of beats) {
    const here = beats.filter(b => b.game === n.game && b.level === n.level), main = here.filter(b => !b.restBeat.with);
    if (n.restBeat.with === undefined) { if (main.length > 1 && main[0] === n) issues.push(`More than one rest beat at ${n.game} ${n.level}`); }
    else if (!main.some(b => b.metric === n.restBeat.with)) issues.push(`Rest beat ${key(n)} sits with ${n.restBeat.with}, which has no rest beat there`);
  }
  for (const t of tables) for (const h of t.helper) {
    const harder = h.harder === "up" ? h.on > h.off + 1e-9 : h.on < h.off - 1e-9;
    if (harder) issues.push(`Helper makes ${t.game} ${h.level} ${h.metric} harder: ${h.off} → ${h.on}`);
  }
  return issues;
}

/**
 * Fruit Bat Flight's tables and reasons with the worlds in `on` switched to the new flight
 * (spec-fruit-bat: the difficulty table and AR-07 rows). A world still on the old version keeps the
 * old table's rows and reasons; a switched-on world gets the new table's (flight/difficulty.ts) and
 * the reasons in `flightNotes`. A reason at a world's first level stays only while that world and
 * the one before it play the same version, so the old AR-07 exception retires as its worlds switch
 * on. A Fruit Bat table left with no rows is dropped, so `on` can be the switch itself (Endless has
 * no rows). With nothing on, this is exactly today's table and reasons.
 */
export function withFlightWorlds(on: ReadonlySet<WorldId | "endless">, flightNotes: readonly EasingNote[], tables = boundaryTables(), notes: readonly EasingNote[] = [], fresh?: GameTable): { tables: GameTable[]; notes: EasingNote[] } {
  const isOn = (level: LevelId) => on.has(worldOf(level)),
    before = (level: LevelId): LevelId | null => {
      const [w, n] = level.split("-");
      if (w === "learn" || n !== "1" || w === "w1") return null;
      return `w${Number(w.slice(1)) - 1}-8` as LevelId;
    },
    // A note at a level belongs to the version both it and the level before it play.
    keeps = (n: EasingNote, version: boolean) => isOn(n.level) === version && (before(n.level) === null || isOn(before(n.level)!) === version),
    flight = (t: GameTable) => t.game === "fruit-bat-flight";
  // Endless has no rows, so with no world on this is today's table.
  if (![...on].some((mode) => mode !== "endless")) return { tables: [...tables], notes: [...notes] };
  // The new table has rows only for the flying worlds, so with none of them on (Number Canopy alone) it is not built;
  // the old table still gives up the rows of every mode that is on.
  const next = [...on].some((mode) => mode !== "endless" && mode !== "learn") ? (fresh ?? flightWorldTable()) : null;
  const old = tables.map((t) => (flight(t) ? { ...t, rows: t.rows.filter((r) => !isOn(r.level)), helper: t.helper.filter((h) => !isOn(h.level)) } : t));
  return {
    tables: [...old, ...(next ? [{ ...next, rows: next.rows.filter((r) => isOn(r.level)), helper: next.helper.filter((h) => isOn(h.level)) }] : [])].filter((t) => !flight(t) || t.rows.length > 0),
    notes: [...notes.filter((n) => n.game !== "fruit-bat-flight" || keeps(n, false)), ...flightNotes.filter((n) => keeps(n, true))],
  };
}

const fmt = (v: number | null) => v == null ? "—" : String(v);
/** The arcade table's title and introduction; read when the table is written, so it names the Rail Parade worlds switched on then. */
const arcadeHead = () => [
  "# Arcade boundary table",
  "",
  "Generated by `npm run arcade:boundaries` from the real level descriptors and engine curve functions (AR-00). Do not edit by hand.",
  "",
  "Each game lists every ordinary level (W1-1 to W6-8, one chain) and the Learn world (its own chain). Reaction and spawn values come from the engine's runtime functions, at the start of a level and at its hardest point in play. ↓ marks a value that is easier than the level before it. Crab Crossing's longest hazard run is judged world by world instead, because its proved seeds go up and down by a row inside a world. Every ↓ is named below, either as a rest beat that teaches something or as a known easing with a reason and the ledger row that owns it, and each note states the largest easing that was reviewed. An unnamed easing, an easing larger than its review, a stale note or a Helper value that is harder than Helper off fails `npm test`." +
    " Rail Parade reads each level from the version it plays (the RAIL_3D switch in its play/choose.ts): a world switched on shows the new parade, whose step stays steady inside a level, and every other world shows today's board. Worlds switched on in this table: " + ([...RAIL_3D].filter(w => w !== "endless").join(" ") || "none") + ".",
  "",
];
/** Generated Markdown. tests/arcade-boundaries.test.ts fails when the committed copy is stale. `head` replaces the title and introduction. */
export function boundaryMarkdown(notes: readonly EasingNote[], tables = boundaryTables(), head: readonly string[] = arcadeHead()): string {
  const lines = [...head];
  for (const t of tables) {
    // Each table's own easings: two Fruit Bat tables (old and new flight) share a game id at switch-on.
    const own = easings([t]);
    lines.push(`## ${t.game}`, "", `| Level | ${t.metrics.map(m => `${m.label}${m.unit ? ` (${m.unit})` : ""} ${m.harder === "up" ? "▲" : "▼"}`).join(" | ")} |`, `|---|${t.metrics.map(() => "---:").join("|")}|`);
    for (const r of t.rows) lines.push(`| ${r.level} | ${t.metrics.map(m => `${fmt(r.values[m.id])}${own.some(e => e.level === r.level && e.metric === m.id) ? " ↓" : ""}`).join(" | ")} |`);
    lines.push("", own.length ? "**Easings**" : "No easings.", "");
    for (const e of own) {
      const n = notes.find(n => n.game === e.game && n.level === e.level && n.metric === e.param);
      lines.push(`- ${e.from} → ${e.level}, ${t.metrics.find(m => m.id === e.metric)!.label}: ${e.before} → ${e.after}. ${!n ? "**UNEXPLAINED**" : "restBeat" in n ? `Rest beat, teaches ${n.restBeat.teaches}. ${n.restBeat.reason}${n.restBeat.with ? ` Reviewed beside the ${n.restBeat.with} rest beat.` : ""}` : `${n.reason} (owner ${n.owner})`}${n ? ` Reviewed up to ${n.upTo}%.` : ""}`);
    }
    const helperMetrics = [...new Set(t.helper.map(h => h.metric))];
    if (helperMetrics.length) {
      lines.push("", `Helper (runtime start value, off → on): ${helperMetrics.map(id => {
        const ratios = t.helper.filter(h => h.metric === id).map(h => h.on / h.off).filter(Number.isFinite), lo = Number(Math.min(...ratios).toFixed(2)), hi = Number(Math.max(...ratios).toFixed(2));
        return `${id} ×${lo}${lo === hi ? "" : `–${hi}`}`;
      }).join(", ")}.`);
    }
    lines.push("");
  }
  return lines.join("\n");
}
