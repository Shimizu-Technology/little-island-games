/**
 * Fairness rules a served world must meet (spec: World, Fairness). Every check asks the same
 * questions of the world as the engine does (hitAt, rideAt, tramBell), so a check cannot pass on a
 * rule the game does not play by.
 */
import { hopTick, planHop, standTick, type Moment } from "./hop";
import {
  COLS,
  EDGE_HI,
  EDGE_LO,
  HELPER_PACE,
  HOP_TICKS,
  MID,
  PACE,
  REACTION_TICKS,
  TICKS_PER_SECOND,
  TRAM_LEAD,
  TRAM_QUIET,
  TRAVEL_PER_SECOND,
  WAIT_EDGE_SECONDS,
  WAIT_UP_SECONDS,
  type ThingKind,
} from "./tuning";
import { BELL_LEAD, edgeTravel, hitAt, isSolid, laneS, onField, rideAt, rideSlots, rideX, thingX, tramBell, tramReach, type Lane, type Ride, type Row, type World } from "./world";

/** Lane travel per tick: 5 units, or 4 with Helper. */
export const paceOf = (helper: boolean) => (helper ? HELPER_PACE : PACE);
const hazard = (row: Row) => row.kind !== "rest";

/** Longest run of hazard rows between two rows, inclusive. */
export function longestRun(world: World, from: number, to: number) {
  let best = 0,
    run = 0;
  for (let r = from; r <= to; r++) {
    run = hazard(world.row(r)) ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
}
export function restShare(world: World, from: number, to: number) {
  let rest = 0;
  for (let r = from; r <= to; r++) rest += Number(world.row(r).kind === "rest");
  return rest / (to - from + 1);
}
/** Rows whose water drifts the same way as the water row before it. */
export function sameWayWater(world: World, from: number, to: number): number[] {
  const bad: number[] = [];
  for (let r = Math.max(1, from); r <= to; r++) {
    const a = world.row(r - 1),
      b = world.row(r);
    if (a.kind === "water" && b.kind === "water" && a.lane!.dir === b.lane!.dir) bad.push(r);
  }
  return bad;
}
/** Shells on squares a child can't stand on: water, tram lines or solid squares. */
export function misplacedShells(world: World, from: number, to: number): string[] {
  const bad: string[] = [];
  for (let r = from; r <= to; r++) {
    const row = world.row(r);
    for (const c of row.shells)
      if (!(row.kind === "rest" || row.kind === "road") || !Number.isInteger(c) || c < 0 || c >= COLS || isSolid(row, c)) bad.push(`${r}:${c}:${row.kind}`);
  }
  return bad;
}
export function shellCount(world: World, from: number, to: number) {
  let n = 0;
  for (let r = from; r <= to; r++) n += world.row(r).shells.length;
  return n;
}

/**
 * Every rest strip has an open path to the next band: from every open square of a rest band, hops
 * within the band reach a square whose forward square on the next row is not solid.
 */
export function closedRestBands(world: World, from: number, to: number): number[] {
  const bad: number[] = [];
  for (let r = from; r <= to; r++) {
    if (world.row(r).kind !== "rest" || (r > from && world.row(r - 1).kind === "rest")) continue;
    let top = r;
    while (world.row(top + 1).kind === "rest" && top + 1 <= to) top++;
    const next = world.row(top + 1),
      open = (y: number, c: number) => c >= 0 && c < COLS && !isSolid(world.row(y), c);
    for (let y = r; y <= top; y++)
      for (let c = 0; c < COLS; c++) {
        if (!open(y, c)) continue;
        const seen = new Set([`${y}:${c}`]),
          stack = [[y, c]];
        let out = false;
        while (stack.length && !out) {
          const [sy, sc] = stack.pop()!;
          if (sy === top && !isSolid(next, sc)) out = true;
          for (const [ny, nc] of [[sy + 1, sc], [sy - 1, sc], [sy, sc + 1], [sy, sc - 1]])
            if (ny >= r && ny <= top && open(ny, nc) && !seen.has(`${ny}:${nc}`)) {
              seen.add(`${ny}:${nc}`);
              stack.push([ny, nc]);
            }
        }
        if (!out) bad.push(y);
      }
  }
  return [...new Set(bad)];
}

/** Whether a tram could touch any square of the playfield, as the engine's own hit test sees it. */
export function tramDanger(row: Row, tau: number): boolean {
  const l = row.lane!;
  return l.things.some((t) => hitAt(row, Math.max(EDGE_LO, Math.min(EDGE_HI, thingX(l, t, tau))), tau) !== null);
}
/** What a tram row's bell does, in lane-seconds. A bell that never rings has a lead of 0. */
export type TramCheck = { lead: number; quiet: number; cutShort: boolean };
/**
 * Plays a tram row for three loops at every lane-travel unit and measures its bell: the shortest
 * lead before a tram could touch a square, whether the bell was ever silent while a tram could
 * touch one, and the shortest silence between two bells. Only bells that start inside the window
 * are measured. The bell is a parameter so a test can show a broken bell fails.
 */
const TRAM_CHECK_LOOPS = 3;
/** Keyed on the row object: rows are read-only once generated. Change a lane by making a new row, never in place. */
const tramCheckCache = new WeakMap<Row, TramCheck>();
const wrapMod = (v: number, p: number) => ((v % p) + p) % p;
export function tramCheck(row: Row, bell: (row: Row, tau: number) => boolean = tramBell): TramCheck {
  if (bell === tramBell) {
    const cached = tramCheckCache.get(row);
    if (cached) return cached;
  }
  const l = row.lane!,
    span = TRAM_CHECK_LOOPS * Math.ceil(l.loop * TRAVEL_PER_SECOND);
  // When using the default bell on a single-tram row, (ringing, danger) only flips when laneS
  // crosses the bell-on, danger-on, or pass-off thresholds. Jumping to two units before the next
  // threshold visits every boundary unit identically while skipping constant interiors.
  const canJump = bell === tramBell && row.kind === "tram" && l.things.length === 1,
    t0 = l.things[0],
    p = l.period,
    step = l.speed / TRAVEL_PER_SECOND,
    reach = canJump ? tramReach(t0) : 0,
    bBell = canJump ? wrapMod(-reach - l.speed * BELL_LEAD + p / 2, p) - p / 2 : 0;
  let lead = Infinity,
    quiet = Infinity,
    cutShort = false,
    rang: number | null = null,
    stopped: number | null = null,
    seenSilence = false,
    wasBell = bell(row, 0),
    wasDanger = tramDanger(row, 0);
  for (let u = 1; u <= span; u++) {
    const tau = u / TRAVEL_PER_SECOND,
      ringing = bell(row, tau),
      danger = tramDanger(row, tau);
    if (!ringing) seenSilence = true;
    if (ringing && !wasBell) {
      rang = u;
      if (stopped !== null) quiet = Math.min(quiet, (u - stopped) / TRAVEL_PER_SECOND);
    }
    if (!ringing && wasBell) stopped = u;
    if (danger && !ringing) cutShort = true;
    if (danger && !wasDanger && seenSilence) lead = Math.min(lead, rang === null ? 0 : (u - rang) / TRAVEL_PER_SECOND);
    wasBell = ringing;
    wasDanger = danger;
    if (canJump && u < span) {
      const s = laneS(l, t0, tau),
        dist = Math.min(wrapMod(bBell - s, p), wrapMod(-reach - s, p), wrapMod(reach - s, p)),
        jump = Math.min(span - u - 1, Math.floor(dist / step) - 2);
      if (jump > 0) u += jump;
    }
  }
  // A bell that never stops, or no tram seen to arrive, is no warning at all.
  const result = { lead: lead === Infinity ? 0 : lead, quiet: seenSilence && quiet !== Infinity ? quiet : 0, cutShort };
  if (bell === tramBell) tramCheckCache.set(row, result);
  return result;
}
export function tramProblems(row: Row, bell: (row: Row, tau: number) => boolean = tramBell): string[] {
  const c = tramCheck(row, bell),
    out: string[] = [];
  if (c.lead < TRAM_LEAD) out.push(`bell rings only ${c.lead.toFixed(3)} lane-s ahead`);
  if (c.cutShort) out.push("bell stops before the tram has passed");
  if (c.quiet < TRAM_QUIET) out.push(`bell quiet only ${c.quiet.toFixed(3)} lane-s between trams`);
  return out;
}

const loopUnits = (l: Lane) => l.loop * TRAVEL_PER_SECOND;
/**
 * The lane-travel units after which a water row and the row ahead repeat together. Lanes the
 * generator makes repeat in whole units, so this is exact; it throws for rows that never line up.
 */
export function jointUnits(a: Row, b: Row): number {
  const ua = loopUnits(a.lane!),
    ub = b.lane ? loopUnits(b.lane) : ua;
  for (let n = 1; n <= 60; n++) {
    const m = (n * ua) / ub;
    if (Math.abs(m - Math.round(m)) < 1e-6) return Math.ceil(n * ua - 1e-6);
  }
  throw new Error("these rows do not repeat together within 60 loops");
}

/**
 * A forward hop from row r, started at lane travel `travel` from column x at `pace` units a tick, is
 * a way up when it lands safely and the Islander can then stay put for the reaction time. The hop
 * is the engine's own (planHop, hopTick, standTick). Over water and rest rows nothing can hit an
 * Islander in the air, and a ride carries its rider one way, so only the landing tick and the last
 * tick of the reaction time can fail there; any other row is checked at every tick.
 */
export function wayUp(world: World, r: number, x: number, travel: number, pace: number): boolean {
  if (!onField(x)) return false;
  const hop = planHop(world, { row: r, x, furthest: r, travel }, "up");
  if (!hop) return false;
  const quiet = (row: Row) => row.kind === "water" || row.kind === "rest",
    calm = quiet(world.row(r)) && quiet(world.row(r + 1));
  let m: Moment | null = null;
  for (let t = calm ? HOP_TICKS : 1; t <= HOP_TICKS; t++) if ((m = hopTick(world, hop, t, travel + t * pace)).hit) return false;
  const landed = travel + HOP_TICKS * pace;
  for (let k = calm ? REACTION_TICKS : 1; k <= REACTION_TICKS; k++) if (standTick(world, m!, landed + k * pace).hit) return false;
  return true;
}

/** Fast exact `wayUp` for water-to-water hops, asking the same rideAt/rideX/onField questions without hop object allocations. */
function waterWayUp(next: Row, x: number, travel: number, pace: number): boolean {
  if (!onField(x)) return false;
  const tauLand = (travel + HOP_TICKS * pace) / TRAVEL_PER_SECOND,
    ride = rideAt(next, x, tauLand);
  if (!ride || !onField(rideX(next, ride, tauLand))) return false;
  return onField(rideX(next, ride, (travel + (HOP_TICKS + REACTION_TICKS) * pace) / TRAVEL_PER_SECOND));
}

export type WaitFailure = { row: number; item: number; offset: number; tau: number; edgeSeconds: number };
/**
 * The waiting rule on one water row, checked exactly: at every lane-travel unit of the row's joint
 * loop with the row ahead (every moment a tick can reach, at any Helper history), for every square
 * of every ride that is on the field more than 1.25 s from the edge, some tick within 3 s (and
 * before the ride carries the rider off) starts a way up. Times are real seconds at this setting.
 */
export function waitingRule(world: World, r: number, helper: boolean, scanOpenRest = false): WaitFailure | null {
  const row = world.row(r),
    next = world.row(r + 1);
  if (row.kind !== "water") return null;
  // Exactly, by calculation: with an open rest row ahead, a rider on the field can hop straight up
  // at any moment, and nothing on a rest row can hit them. (A test checks this against the scan.)
  if (next.kind === "rest" && next.solid === 0 && !scanOpenRest) return null;
  const pace = paceOf(helper),
    speed = pace / PACE,
    l = row.lane!,
    span = jointUnits(row, next),
    nextIsWater = next.kind === "water",
    stepPerTick = (l.speed * pace) / TRAVEL_PER_SECOND;
  for (let item = 0; item < l.things.length; item++)
    for (const offset of rideSlots(l.things[item].length)) {
      const ride: Ride = { item, offset },
        thing = l.things[item],
        // Exact laneS where this ride square enters the field: safe to skip off-field / near-edge
        // stretches in whole ticks, stopping 2 ticks before entry so every boundary unit is checked.
        sEnter = l.dir > 0 ? EDGE_LO - MID - offset : MID + offset - EDGE_HI,
        canSkip = l.speed > 0 && Math.abs(sEnter) < l.period / 2;
      // Check each tick grid (travel units mod pace). Scanning backward from `last` finds the
      // latest way up in [u, last], which also serves every tick on this grid up to `hit`, so
      // `u` jumps straight past `hit` while checking every unit at most once (pass/fail is exact;
      // a failure reports the first bad moment on one tick grid, not necessarily the earliest
      // across grids).
      for (let grid = 0; grid < pace; grid++) {
        let knownFalseHi = -Infinity;
        for (let u = grid; u < span; u += pace) {
          const tau = u / TRAVEL_PER_SECOND,
            x = rideX(row, ride, tau),
            edgeSeconds = onField(x) ? edgeTravel(row, x) / speed : 0;
          if (!onField(x) || edgeSeconds <= WAIT_EDGE_SECONDS) {
            if (canSkip) {
              const dist = wrapMod(sEnter - laneS(l, thing, tau), l.period),
                skipTicks = Math.floor(dist / stepPerTick) - 2;
              if (skipTicks > 0) u += skipTicks * pace;
            }
            continue;
          }
          const last = u + pace * Math.floor(Math.min(WAIT_UP_SECONDS, edgeSeconds) * TICKS_PER_SECOND + 1e-9),
            lo = Math.max(u, knownFalseHi + pace);
          let hit = -Infinity;
          for (let v = last; v >= lo; v -= pace) {
            const vx = rideX(row, ride, v / TRAVEL_PER_SECOND);
            if (nextIsWater ? waterWayUp(next, vx, v, pace) : wayUp(world, r, vx, v, pace)) { hit = v; break; }
          }
          if (hit < u) return { row: r, item, offset, tau: u / TRAVEL_PER_SECOND, edgeSeconds };
          knownFalseHi = last;
          u = hit;
        }
      }
    }
  return null;
}

/** Number of separate open passages across a rest row's 9 columns. */
export function openWays(row: Row): number {
  let ways = 0,
    inOpen = false;
  for (let c = 0; c < COLS; c++) {
    const open = !isSolid(row, c);
    if (open && !inOpen) ways++;
    inOpen = open;
  }
  return ways;
}
/** Whether a rest row has at least two adjacent blockers forming a clump. */
export function hasClump(row: Row): boolean {
  for (let i = 1; i < row.blockers.length; i++) if (row.blockers[i].col === row.blockers[i - 1].col + 1) return true;
  return false;
}
/** Maximum sideways steps from any column to an open square on a rest row (Infinity if all solid). */
export function maxSidestep(row: Row): number {
  let worst = 0;
  for (let c = 0; c < COLS; c++) {
    let best = Infinity;
    for (let k = 0; k < COLS; k++) if (!isSolid(row, k)) best = Math.min(best, Math.abs(c - k));
    worst = Math.max(worst, best);
  }
  return worst;
}
/** Lengths of all contiguous lagoon bands in [from, to]. */
export function waterBandLengths(world: World, from: number, to: number): number[] {
  const out: number[] = [];
  let run = 0;
  for (let r = from; r <= to; r++) {
    if (world.row(r).kind === "water") run++;
    else if (run) { out.push(run); run = 0; }
  }
  if (run) out.push(run);
  return out;
}
/** Distinct vehicle kinds present in each contiguous road band in [from, to]. */
export function roadBandKinds(world: World, from: number, to: number): Set<ThingKind>[] {
  const out: Set<ThingKind>[] = [];
  let cur: Set<ThingKind> | null = null;
  for (let r = from; r <= to; r++) {
    const row = world.row(r);
    if (row.kind === "road" && row.lane) {
      cur ??= new Set();
      for (const t of row.lane.things) cur.add(t.kind);
    } else if (cur) { out.push(cur); cur = null; }
  }
  if (cur) out.push(cur);
  return out;
}
/** Fastest and slowest road lane speeds in [from, to], or null if there are no roads. */
export function roadSpeedRange(world: World, from: number, to: number): { min: number; max: number } | null {
  let min = Infinity,
    max = -Infinity;
  for (let r = from; r <= to; r++) {
    const row = world.row(r);
    if (row.kind === "road" && row.lane) {
      min = Math.min(min, row.lane.speed);
      max = Math.max(max, row.lane.speed);
    }
  }
  return min <= max ? { min, max } : null;
}

/** Every fairness rule over rows [from, to] of a world, Helper off or on. Empty when it is fair. */
export function fairnessProblems(world: World, from: number, to: number, helper: boolean, maxRun: number): string[] {
  const out: string[] = [];
  if (longestRun(world, from, to) > maxRun) out.push(`hazard run over ${maxRun}`);
  for (const r of sameWayWater(world, from, to)) out.push(`water rows ${r - 1} and ${r} drift the same way`);
  for (const s of misplacedShells(world, from, to)) out.push(`shell on ${s}`);
  for (const r of closedRestBands(world, from, to)) out.push(`rest row ${r} has no open path forward`);
  for (let r = from; r <= to; r++) {
    const row = world.row(r);
    if (row.kind === "tram") for (const p of tramProblems(row)) out.push(`tram row ${r}: ${p}`);
    if (row.kind === "water") {
      const fail = waitingRule(world, r, helper);
      if (fail) out.push(`water row ${r}: no way up from ride ${fail.item} square ${fail.offset} at ${fail.tau.toFixed(2)} s`);
    }
  }
  return out;
}
