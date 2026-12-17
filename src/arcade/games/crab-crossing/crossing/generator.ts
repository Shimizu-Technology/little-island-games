/**
 * Seeded generator for crossing rows (spec: World). Pure: the same recipe and seed always give the
 * same rows. Rows come in bands: rest strips of 1–2 rows, roads of 1–4, a tram crossing of 1 and
 * lagoons of 1–4. Lanes repeat every whole number of lane-seconds before any speed scale, so two
 * neighbouring rows repeat together within a short, known time and every phase can be checked.
 */
import { COLS, LENGTHS, TRAM_LENGTH, HELPER_TRAM_LEAD, HIT_PAD, MID, type RideKind, type VehicleKind } from "./tuning";
import { lane, laneRow, restRow, scaleLane, thing, type Blocker, type BlockerKind, type Lane, type Row, type RowKind } from "./world";

export type Recipe = {
  /** Share of rest strips among the course rows. */
  readonly restShare: number;
  /** Longest run of hazard rows in a row. */
  readonly maxRun: number;
  /** Relative weight of each hazard band. */
  readonly mix: { readonly road: number; readonly water: number; readonly tram: number };
  /** Lane speeds multiply by this; difficulty comes from it and the mix, never from scrolling. */
  readonly speedScale: number;
  readonly vehicles: readonly VehicleKind[];
  /** Rides, repeated to weight them. */
  readonly rides: readonly RideKind[];
  /** Open squares between vehicles and between rides. */
  readonly roadGap: readonly [number, number];
  readonly waterGap: readonly [number, number];
  /** Unscaled speeds, squares per second. */
  readonly roadSpeed: readonly [number, number];
  readonly waterSpeed: readonly [number, number];
  readonly tramSpeed: number;
  /** Most solid squares on one rest row. */
  readonly blockers: number;
};

/** mulberry32: a small seeded generator; rules never call Math.random. */
export function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1));
  const pick = <T>(list: readonly T[]) => list[Math.floor(next() * list.length)];
  return { next, int, pick };
}
export type Rng = ReturnType<typeof rng>;

/** Unscaled lanes; `scaleLane` applies the recipe's speed scale. */
function vehicleLane(r: Rng, recipe: Recipe): Lane {
  const n = r.int(1, 3),
    kinds = Array.from({ length: n }, () => r.pick(recipe.vehicles)),
    gaps = kinds.map(() => r.int(recipe.roadGap[0], recipe.roadGap[1]));
  let period = kinds.reduce((s, k) => s + LENGTHS[k], 0) + gaps.reduce((s, g) => s + g, 0);
  // The loop must reach past both edges so a vehicle wraps where nobody can see it.
  if (period < COLS + LENGTHS.bus + 1) {
    gaps[gaps.length - 1] += COLS + LENGTHS.bus + 1 - period;
    period = COLS + LENGTHS.bus + 1;
  }
  return wholeLoop(r, period, kinds, gaps, r.pick([1, -1] as const), recipe.roadSpeed);
}
function waterLane(r: Rng, recipe: Recipe, dir: 1 | -1): Lane {
  const n = r.int(2, 4),
    kinds = Array.from({ length: n }, () => r.pick(recipe.rides)),
    gaps = kinds.map(() => r.int(recipe.waterGap[0], recipe.waterGap[1]));
  let period = kinds.reduce((s, k) => s + LENGTHS[k], 0) + gaps.reduce((s, g) => s + g, 0);
  if (period < COLS + LENGTHS.log4 + 1) {
    // Fill with more rides rather than one wide gap, so the lagoon stays crossable.
    while (period < COLS + LENGTHS.log4 + 1) {
      const k = r.pick(recipe.rides),
        g = r.int(recipe.waterGap[0], recipe.waterGap[1]);
      kinds.push(k);
      gaps.push(g);
      period += LENGTHS[k] + g;
    }
  }
  return wholeLoop(r, period, kinds, gaps, dir, recipe.waterSpeed);
}
function wholeLoop(r: Rng, period: number, kinds: readonly (keyof typeof LENGTHS)[], gaps: readonly number[], dir: 1 | -1, speed: readonly [number, number]): Lane {
  const want = speed[0] + r.next() * (speed[1] - speed[0]),
    loop = Math.max(2, Math.round(period / want)),
    start = r.next() * period,
    things = [];
  let s = start;
  for (let i = 0; i < kinds.length; i++) {
    things.push(thing(kinds[i], s + LENGTHS[kinds[i]] / 2));
    s += LENGTHS[kinds[i]] + gaps[i];
  }
  return lane(dir, period / loop, period, things);
}
function tramLane(r: Rng, recipe: Recipe): Lane {
  const reach = MID + 0.5 + TRAM_LENGTH / 2 + HIT_PAD,
    // Whole seconds between trams, with room for the bell to stop between them.
    minLoop = Math.ceil((2 * reach + recipe.tramSpeed * HELPER_TRAM_LEAD + recipe.tramSpeed) / recipe.tramSpeed),
    loop = r.int(Math.max(5, minLoop), Math.max(5, minLoop) + 3),
    period = recipe.tramSpeed * loop;
  return lane(r.pick([1, -1] as const), recipe.tramSpeed, period, [thing("tram", r.next() * period)]);
}

function blockersFor(r: Rng, max: number, keep: readonly number[] = []): Blocker[] {
  const n = r.int(0, max),
    out: Blocker[] = [];
  for (let tries = 0; out.length < n && tries < 20; tries++) {
    const col = r.int(0, COLS - 1);
    // Never two solid squares side by side, so every strip stays one open band.
    if (keep.includes(col) || out.some((b) => Math.abs(b.col - col) <= 1)) continue;
    out.push({ col, kind: r.pick(["palm", "hibiscus", "boulder"] as readonly BlockerKind[]) });
  }
  return out.sort((a, b) => a.col - b.col);
}

type Band = { kind: RowKind; rows: number };
/** Split one run of hazard rows into bands: neighbours differ, a tram is one row, and water comes last. */
function hazardBands(r: Rng, recipe: Recipe, length: number): Band[] {
  const bands: Band[] = [];
  let left = length;
  while (left > 0) {
    const prev = bands.at(-1)?.kind,
      // A lagoon band ends its run: a ride's way up is onto land or another ride, never into traffic.
      options = (["road", "water", "tram"] as const).filter((k) => recipe.mix[k] > 0 && k !== prev && (k !== "water" || left <= 4));
    const weights = options.map((k) => recipe.mix[k]),
      total = weights.reduce((s, w) => s + w, 0);
    let roll = r.next() * total,
      kind: RowKind = options.length ? options[options.length - 1] : "road";
    for (let i = 0; i < options.length; i++) if ((roll -= weights[i]) < 0) { kind = options[i]; break; }
    if (!options.length) kind = prev === "road" ? "tram" : "road";
    // Water takes the rest of the run when it comes, so it is never followed by traffic.
    const rows = kind === "tram" ? 1 : kind === "water" ? left : r.int(1, Math.min(4, left));
    bands.push({ kind, rows });
    left -= rows;
  }
  return bands;
}

/** Rows of one hazard run, oldest first. Neighbouring water rows always drift opposite ways. */
function hazardRows(r: Rng, recipe: Recipe, length: number): Row[] {
  const rows: Row[] = [];
  for (const band of hazardBands(r, recipe, length))
    for (let i = 0; i < band.rows; i++) {
      const prev = rows.at(-1);
      if (band.kind === "water") {
        const dir = prev?.kind === "water" ? (-prev.lane!.dir as 1 | -1) : r.pick([1, -1] as const);
        rows.push(laneRow("water", scaleLane(waterLane(r, recipe, dir), recipe.speedScale)));
      } else rows.push(laneRow(band.kind as "road" | "tram", scaleLane(band.kind === "tram" ? tramLane(r, recipe) : vehicleLane(r, recipe), recipe.speedScale)));
    }
  return rows;
}
/** A rest band. Its last row is always open, and so is a row straight after water. */
function restBand(r: Rng, recipe: Recipe, size: number, prev: Row | undefined, ground: "sand" | "grass"): Row[] {
  return Array.from({ length: size }, (_, i) =>
    restRow(ground, i === size - 1 || (i === 0 && prev?.kind === "water") ? [] : blockersFor(r, recipe.blockers)),
  );
}

/** Splits `total` into `parts` whole numbers each in [lo, hi]. */
function compose(r: Rng, total: number, parts: number, lo: number, hi: number): number[] {
  const out = Array.from({ length: parts }, () => lo);
  let extra = total - parts * lo;
  if (extra < 0 || extra > parts * (hi - lo)) throw new Error(`cannot split ${total} into ${parts} parts of ${lo}-${hi}`);
  while (extra > 0) {
    const i = r.int(0, parts - 1);
    if (out[i] < hi) { out[i]++; extra--; }
  }
  return out;
}

/** Decorative rest rows past a level's finish row, so the view always has ground ahead. */
export const BEYOND = 24;

/**
 * One level's course: row 0 is the start strip, row `distance` the finish strip. Rest strips take
 * round(restShare × distance) of rows 1..distance, and no hazard run is longer than `maxRun`.
 */
export function generateCourse(recipe: Recipe, distance: number, shellCount: number, seed: number): Row[] {
  const r = rng(seed ^ 0x5eed),
    rests = Math.round(recipe.restShare * distance),
    hazards = distance - rests,
    kLo = Math.max(Math.ceil(hazards / recipe.maxRun), Math.ceil((rests - 1) / 2), 1),
    kHi = Math.min(hazards, rests);
  if (kLo > kHi) throw new Error(`no layout for ${distance} rows at rest share ${recipe.restShare}`);
  const k = r.int(kLo, kHi),
    runs = compose(r, hazards, k, 1, recipe.maxRun),
    lead = rests - k > k ? 1 : rests - k > 0 && r.next() < 0.3 ? 1 : 0,
    bands = compose(r, rests - lead, k, 1, 2);
  const rows: Row[] = [restRow("sand", blockersFor(r, recipe.blockers, [3, 4, 5]))];
  let ground: "sand" | "grass" = "grass";
  if (lead) rows.push(...restBand(r, recipe, 1, rows.at(-1), ground));
  for (let i = 0; i < k; i++) {
    rows.push(...hazardRows(r, recipe, runs[i]));
    ground = ground === "sand" ? "grass" : "sand";
    rows.push(...restBand(r, recipe, bands[i], rows.at(-1), ground));
  }
  for (let i = 0; i < BEYOND; i++) rows.push(restRow(i % 3 === 2 ? "grass" : "sand", blockersFor(r, recipe.blockers)));
  // Not on the finish strip: reaching it ends the level.
  return placeShells(r, rows, 1, distance - 1, shellCount);
}

/**
 * Shells sit on open squares of rest strips (never the start strip) and on roads; never on water
 * or tram lines. Most go on rest strips, so the shell star never needs a risky detour.
 */
export function placeShells(r: Rng, rows: Row[], from: number, to: number, count: number): Row[] {
  const rest: [number, number][] = [],
    road: [number, number][] = [];
  for (let y = from; y <= to; y++)
    for (let c = 0; c < COLS; c++) {
      const row = rows[y];
      if (row.kind === "rest" && !(row.solid & (1 << c))) rest.push([y, c]);
      if (row.kind === "road") road.push([y, c]);
    }
  const shuffle = <T>(list: T[]) => {
    for (let i = list.length - 1; i > 0; i--) {
      const j = r.int(0, i);
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  };
  const onRoad = Math.min(Math.floor(count / 5), road.length),
    chosen: [number, number][] = [];
  const perRow = new Map<number, number>();
  const take = (list: [number, number][], n: number) => {
    for (const [y, c] of shuffle(list)) {
      if (n <= 0) break;
      if ((perRow.get(y) ?? 0) >= 2) continue;
      perRow.set(y, (perRow.get(y) ?? 0) + 1);
      chosen.push([y, c]);
      n--;
    }
    return n;
  };
  const short = take(rest, count - onRoad);
  if (take(road, onRoad + short) > 0) throw new Error(`no room for ${count} shells`);
  return rows.map((row, y) => {
    const shells = chosen.filter(([sy]) => sy === y).map(([, c]) => c).sort((a, b) => a - b);
    return shells.length ? { ...row, shells } : row;
  });
}

/**
 * One Endless stretch: a hazard run of `run` rows, then a rest band whose last row is open. A
 * stretch always follows an open rest row, so every join looks the same as the one it was proved on.
 */
export function generateStretch(recipe: Recipe, run: number, seed: number): Row[] {
  const r = rng(seed ^ 0x57e7),
    rows = hazardRows(r, recipe, run);
  rows.push(...restBand(r, recipe, r.int(1, 2), rows.at(-1), r.next() < 0.5 ? "sand" : "grass"));
  const withStart = [restRow("sand"), ...rows];
  return placeShells(r, withStart, 1, rows.length, Math.max(1, Math.round(rows.length / 3))).slice(1);
}
