/**
 * Fairness rules a served world must meet (spec: World, Fairness). Every check asks the same
 * questions of the world as the engine does (hitAt, rideAt, tramBell), so a check cannot pass on a
 * rule the game does not play by.
 */
import { COLS, HELPER_SPEED, HOP_SWITCH_TICKS, HOP_TICKS, REACTION_TICKS, TICKS_PER_SECOND, WAIT_EDGE_SECONDS, WAIT_UP_SECONDS } from "./tuning";
import { edgeTravel, hitAt, isSolid, onField, rideAt, rideSlots, rideX, tramBell, type Row, type World } from "./world";

export const paceOf = (helper: boolean) => (helper ? HELPER_SPEED : 1);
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

/**
 * Tram warnings: across three full loops of each tram, the bell has been ringing for at least 1.5 s
 * (2.5 s with Helper) at the first tick the tram could hit any square of the playfield.
 */
export function tramWarningSeconds(row: Row, helper: boolean): number {
  if (row.kind !== "tram") return Infinity;
  const pace = paceOf(helper),
    ticks = Math.ceil((3 * row.lane!.loop * TICKS_PER_SECOND) / pace);
  let rang: number | null = null,
    worst = Infinity,
    wasHit = true,
    wasBell = true;
  for (let k = 0; k <= ticks; k++) {
    const tau = (k * pace) / TICKS_PER_SECOND,
      bell = tramBell(row, tau, helper),
      danger = Array.from({ length: COLS }, (_, c) => c).some((c) => hitAt(row, c, tau) !== null) || hitAt(row, -0.5, tau) !== null || hitAt(row, 8.5, tau) !== null;
    if (bell && !wasBell) rang = k;
    // Edges before the first bell seen began outside the window and are measured on the next loop.
    if (danger && !wasHit && rang !== null) worst = Math.min(worst, (k - rang) / TICKS_PER_SECOND);
    wasBell = bell;
    wasHit = danger;
  }
  return worst;
}

/** The lane-seconds after which a water row and the row ahead repeat together. */
export function jointLoop(a: Row, b: Row): number {
  const la = a.lane!.loop,
    lb = b.lane?.loop;
  if (!lb) return la;
  for (let n = 1; n <= 60; n++) {
    const m = (n * la) / lb;
    if (Math.abs(m - Math.round(m)) < 1e-6) return n * la;
  }
  return 120;
}

/**
 * A forward hop taken at lane-time tau from x on row r is a way up when it lands safely and the
 * Islander can then stay put for the reaction time.
 */
export function wayUp(world: World, r: number, x: number, tau: number, pace: number): boolean {
  const next = world.row(r + 1),
    at = (k: number) => tau + (k * pace) / TICKS_PER_SECOND;
  if (next.kind === "rest") return !isSolid(next, Math.max(0, Math.min(COLS - 1, Math.round(x))));
  if (next.kind === "water") {
    const ride = onField(x) ? rideAt(next, x, at(HOP_TICKS)) : null;
    if (!ride) return false;
    return edgeTravel(next, rideX(next, ride, at(HOP_TICKS))) / pace > REACTION_TICKS / TICKS_PER_SECOND;
  }
  const col = Math.max(0, Math.min(COLS - 1, Math.round(x)));
  for (let k = HOP_SWITCH_TICKS; k <= HOP_TICKS + REACTION_TICKS; k++) {
    const hx = k >= HOP_TICKS ? col : x + ((col - x) * k) / HOP_TICKS;
    if (hitAt(next, hx, at(k))) return false;
  }
  return true;
}

export type WaitFailure = { row: number; item: number; offset: number; tau: number; edgeSeconds: number };
/**
 * The waiting rule on one water row: wherever an Islander can land on any ride, at any moment of
 * the row's joint loop with the row ahead, if they are more than 1.25 s from the edge there is a
 * way up within 3 s, before the ride carries them off. Times are real seconds at this Helper pace.
 */
export function waitingRule(world: World, r: number, helper: boolean, sampleSeconds = 0.05): WaitFailure | null {
  const row = world.row(r);
  if (row.kind !== "water") return null;
  const pace = paceOf(helper),
    l = row.lane!,
    span = jointLoop(row, world.row(r + 1)),
    stepTau = sampleSeconds * pace,
    probe = 1 / 40;
  for (let tau = 0; tau < span; tau += stepTau)
    for (let item = 0; item < l.things.length; item++)
      for (const offset of rideSlots(l.things[item].length)) {
        const x0 = rideX(row, { item, offset }, tau);
        if (!onField(x0)) continue;
        const edgeSeconds = edgeTravel(row, x0) / pace;
        if (edgeSeconds <= WAIT_EDGE_SECONDS) continue;
        const limit = Math.min(WAIT_UP_SECONDS, edgeSeconds);
        let ok = false;
        for (let w = 0; w <= limit && !ok; w += probe) ok = wayUp(world, r, x0 + l.dir * l.speed * w * pace, tau + w * pace, pace);
        if (!ok) return { row: r, item, offset, tau, edgeSeconds };
      }
  return null;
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
    if (row.kind === "tram") {
      const lead = tramWarningSeconds(row, helper);
      if (lead < (helper ? 2.5 : 1.5)) out.push(`tram row ${r} warns only ${lead.toFixed(2)} s ahead`);
    }
    if (row.kind === "water") {
      const fail = waitingRule(world, r, helper);
      if (fail) out.push(`water row ${r}: no way up from ride ${fail.item} square ${fail.offset} at ${fail.tau.toFixed(2)} s`);
    }
  }
  return out;
}
