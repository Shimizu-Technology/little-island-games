/**
 * The planning bot (spec-fruit-bat: Fairness). It flies the real engine like a careful child:
 *
 * - It sees only what the smallest screen shows (the view's own look-ahead rule: the next tree is
 *   on screen 1.5 s before it arrives at the top speed), and it sees it 0.35 s late.
 * - It taps at most four times a second.
 * - It knows the rules of lift and fall, as a child learns them, and what it did itself: its own
 *   taps, and the pauses it made. From what it saw 0.35 s ago and its taps since, it works out
 *   where it is now, and picks the moment of its next tap by trying a few and keeping the best.
 *
 * It never reads the seed, the course, the engine's state or a gust before its streaks show: all
 * it is given is the engine's view, through `sightOf`, of a moment at least 0.35 s old.
 *
 * A shaky hand: each tap lands up to 0.05 s early or late, following one of ten fixed patterns per
 * seed. The bot decides each tap 0.05 s before it is due, so an early tap never comes before its
 * decision, and it learns where it really is from what it sees 0.35 s later, as it always does.
 */
import { fall, type FlightInput, type FlightPhase, type FlightState, type FlightView, type TreeMark } from "./engine";
import { rng } from "./course";
import { edgeSpeed, endlessRecipe, LEVELS_PER_WORLD, sunsetForest, type FlightRecipe } from "./levels";
import { BODY_RX, BODY_RY, BOTTOM, COUNT_TICKS, DT, GOLDEN_SHARE, HELPER_PACE, LIFT, RISE_PULL, TICKS_PER_SECOND, TOP, TRAIL_REACH, TRUNK_MAX } from "./tuning";

/** What the bot reacts to is this old: 0.35 s. */
export const REACTION_TICKS = Math.round(0.35 * TICKS_PER_SECOND);
/** Four taps a second at most: no two taps closer than this. */
export const TAP_GAP = TICKS_PER_SECOND / 4;
/** A shaky hand moves a tap up to 0.05 s either way. */
export const SHAKE_TICKS = Math.round(0.05 * TICKS_PER_SECOND);
/** The bot weighs a tap every this many ticks (60 times a second). */
export const DECIDE_TICKS = 4;
/** Fixed shaky patterns per seed. */
export const SHAKY_PATTERNS = 10;
/**
 * How far ahead of the Islander the smallest screen shows, in H: the view's rule that 1.5 s before
 * a tree arrives at the top speed (0.28 H/s plus a 3.5% tailwind), a third of the widest trunk is
 * on screen. Larger screens show more; the bot is given only this.
 */
export const SIGHT_AHEAD = BODY_RX + 0.28 * 1.035 * 1.5 + TRUNK_MAX / 3;
/** What a child learns of a gust's push, from the streaks it has seen. */
const SEEN_GUST = 0.08;
/** Half the height of one lift: a lift from y rises to about y + 0.11. */
const HALF_LIFT = (LIFT * LIFT) / (4 * RISE_PULL);

export type Engine = {
  step: (s: FlightState, input: FlightInput, dt: number) => FlightState;
  reduce: (s: FlightState, input: FlightInput) => FlightState;
  view: (s: FlightState) => FlightView;
  /** What the world flown teaches a child about its moving openings; World 1's and Endless's when absent. */
  expect?: Expectation;
};

export type SeenTree = {
  index: number;
  x: number;
  width: number;
  mid: number;
  open: number;
  mark: TreeMark;
  golden: boolean;
  /** For an opening seen moving: how far from `mid` it may be at any moment. */
  wobble?: number;
  /** For an opening seen moving: where it was last seen, and how many ticks before the plan starts. */
  last?: { mid: number; ago: number };
};
/**
 * Every recipe World 1 and Endless fly: World 1 (steps 0 to 7, as its levels are built), and Endless at its top step
 * (later steps only add moving parts). Read from the recipes, not the levels, so loading the bot reads no proved data.
 */
const RECIPES: readonly FlightRecipe[] = [...Array.from({ length: LEVELS_PER_WORLD }, (_, step) => sunsetForest(step)), endlessRecipe(Number.MAX_SAFE_INTEGER)];
const swingOfRecipe = (r: FlightRecipe) => (r.drift?.amp[1] ?? 0) + (r.breathe?.amp ?? 0) / 2;
/** How far a child expects a moving opening to swing each way in World 1 and Endless: the most they do, drift and breathing together. */
export const EXPECTED_DRIFT = Math.max(...RECIPES.map(swingOfRecipe));
/** How fast a child expects a moving opening may go there, in H/s: a little more than their fastest. */
export const EXPECTED_DRIFT_SPEED = Math.max(...RECIPES.map(edgeSpeed)) + 0.005;
/**
 * What a child expects of a world: how far each way its moving openings swing, and how fast, in H
 * and H/s; and whether it flies the way Worlds 2 to 6 ask (`steady`). There, besides tapping at one
 * of the next moments, it weighs not tapping now and flying steadily after, which a long drop to a
 * low opening needs; it keeps a moving opening's whole swing in mind once, around the middle it has
 * seen, not twice while it has seen little of it; and it steers by the trees. With Helper off and
 * no tree hit it flies the same line with the fruit there or not, the line its trails were laid on;
 * with Helper on, or after a hit, it flies its own line and takes the fruit its plan passes.
 */
export type Expectation = { readonly drift: number; readonly speed: number; readonly steady: boolean };
/** World 1 and Endless: the expectation they were proved with. */
export const BASE_EXPECTATION: Expectation = { drift: EXPECTED_DRIFT, speed: EXPECTED_DRIFT_SPEED, steady: false };
/**
 * What a child expects in the world a recipe belongs to: as in World 1 and Endless, or more where
 * that world's openings swing further or faster (Rainforest Falls and Dawn Canopy). A world's idea
 * is a rule a child learns, like the lift; the bot still sees no opening before the screen shows it.
 * Worlds 2 to 6 (their recipes draw heights evenly) also weigh flying steadily. For World 1 and
 * Endless this is exactly the expectation they were proved with, so their proofs never change.
 */
export function expectationFor(r: FlightRecipe): Expectation {
  return { drift: Math.max(EXPECTED_DRIFT, swingOfRecipe(r)), speed: Math.max(EXPECTED_DRIFT_SPEED, edgeSpeed(r) + 0.005), steady: r.heights !== undefined };
}
/**
 * Where a moving opening may be `ticks` after the plan starts: inside its swing, and no further
 * from where it was last seen than it can move since. Its middle and how far it may be from there.
 */
function openingAt(t: SeenTree, ticks: number, expect: Expectation) {
  const wobble = t.wobble ?? 0;
  if (!t.last) return { mid: t.mid, wobble };
  const reach = expect.speed * (t.last.ago + ticks) * DT,
    lo = Math.max(t.mid - wobble, t.last.mid - reach),
    hi = Math.min(t.mid + wobble, t.last.mid + reach);
  return lo <= hi ? { mid: (lo + hi) / 2, wobble: (hi - lo) / 2 } : { mid: t.mid, wobble };
}
/**
 * A moving opening as the bot plans for it: the middle of what it has seen it do, and how far it
 * may be from there at any moment. An opening seen only part of the way swings about a middle that
 * is less certain, so it may be further off.
 */
function swingOf(lo: number, hi: number, expect: Expectation) {
  const seen = hi - lo,
    unsure = expect.steady ? 0 : Math.max(0, expect.drift - seen / 2);
  return { centre: (lo + hi) / 2, wobble: Math.max(expect.drift, seen / 2) + unsure };
}
export type SeenFruit = { x: number; y: number };
/** Everything the bot can know of one moment: what that moment's view draws on the smallest screen. */
export type Sight = {
  phase: FlightPhase;
  x: number;
  y: number;
  vy: number;
  /** Ticks of flight since the last lift: the nose angle shows it. */
  sinceLift: number;
  helper: boolean;
  wind: { dir: 1 | -1; blowing: boolean } | null;
  trees: SeenTree[];
  trail: SeenFruit[];
};
export function sightOf(v: FlightView): Sight {
  const edge = v.x + SIGHT_AHEAD,
    golden = new Map<number, boolean>();
  v.fruit.forEach((f) => f.kind === "golden" && golden.set(f.x, !f.taken && !f.fading));
  return {
    phase: v.phase,
    x: v.x,
    y: v.y,
    vy: v.vy,
    sinceLift: Math.round(v.sinceLift * TICKS_PER_SECOND),
    helper: v.helper,
    wind: v.wind ? { dir: v.wind.dir, blowing: v.wind.state === "blowing" } : null,
    trees: v.trees.filter((t) => t.x - t.width / 2 <= edge).map((t) => ({ index: t.index, x: t.x, width: t.width, mid: t.mid, open: t.open, mark: t.mark, golden: golden.get(t.x) ?? false })),
    trail: v.fruit.filter((f) => f.kind === "trail" && !f.taken && !f.fading && f.x <= edge).map((f) => ({ x: f.x, y: f.y })),
  };
}

/** A tap the bot made: when it was due (wall ticks), and what it was for. */
type OwnTap = { at: number; kind: "fly" | "go" | "count" };
/** The bot's picture of the glider. */
export type Model = { x: number; y: number; vy: number; speed: number; helper: boolean; gust: number };

const zoneOf = (t: SeenTree) => t.width / 2 + BODY_RX;

/**
 * The bot's mind. The harness hands it every moment's state as the moment passes (`see`), tells it
 * of pauses it makes (`paused`), and asks it whether to tap at a wall tick `due` (`decide`). It
 * reads only moments at least REACTION_TICKS before `due`, and only through `sightOf`.
 */
export class Pilot {
  private states = new Map<number, FlightState>();
  private sights = new Map<number, Sight>();
  private taps: OwnTap[] = [];
  private pauses: number[] = [];
  private speed: number | null = null;
  /** What the bot has seen each opening do: the lowest and highest middle, and how fast it last moved. */
  private moves = new Map<number, { lo: number; hi: number }>();
  /** Worlds 2 to 6: once Helper has been on or a tree hit, the bot is off the line its trails were laid on. */
  private offLine = false;
  /** Read accesses, for tests: the newest moment ever read for a decision, relative to its due tick. */
  newestRead = -Infinity;
  constructor(
    private readonly engine: Engine,
    private readonly crash: number | null = null,
    private readonly trace?: (note: { due: number; model: Model; trees: SeenTree[]; costs: number[] }) => void,
    private readonly expect: Expectation = BASE_EXPECTATION,
  ) {}

  see(wall: number, s: FlightState) {
    this.states.set(wall, s);
    this.states.delete(wall - 4 * REACTION_TICKS);
    this.sights.delete(wall - 4 * REACTION_TICKS);
  }
  paused(wall: number) {
    this.pauses.push(wall);
  }
  /** A tap made for the bot before it took over (the run-up into an Endless stretch). */
  tapped(wall: number, kind: OwnTap["kind"]) {
    this.taps.push({ at: wall, kind });
  }

  private sight(w: number, due: number): Sight | null {
    if (w > due - REACTION_TICKS) throw new Error(`the bot looked at tick ${w}, ${due - w} ticks before tapping at ${due}`);
    this.newestRead = Math.max(this.newestRead, w - due);
    const known = this.sights.get(w);
    if (known) return known;
    const s = this.states.get(w);
    if (!s) return null;
    const seen = sightOf(this.engine.view(s));
    this.sights.set(w, seen);
    return seen;
  }
  /** What the last tap was for: flying, or to go from a hover or "Tap to fly". */
  kindOfLast(): OwnTap["kind"] | null {
    return this.taps.length ? this.taps[this.taps.length - 1].kind : null;
  }
  /** The bot's own taps due after wall tick `w`, oldest first. */
  private tapsAfter(w: number) {
    let k = this.taps.length;
    while (k > 0 && this.taps[k - 1].at > w) k--;
    return this.taps.slice(k);
  }
  private lastTap() {
    return this.taps.length ? this.taps[this.taps.length - 1].at : -Infinity;
  }

  /** Whether to tap at wall tick `due`. */
  private due = 0;
  decide(due: number): boolean {
    this.due = due;
    const at = due - REACTION_TICKS,
      seen = this.sight(at, due);
    if (!seen || due - this.lastTap() < TAP_GAP) return false;
    // Speed, as seen: how far the glider moved over the last few seen ticks of flight.
    const before = this.sight(at - DECIDE_TICKS, due);
    if (before && seen.phase === "fly" && before.phase === "fly" && seen.x > before.x) {
      let still = true;
      for (let w = at - DECIDE_TICKS + 1; w < at && still; w++) still = this.sight(w, due)?.phase === "fly";
      if (still) this.speed = (seen.x - before.x) / (DECIDE_TICKS * DT);
    }
    // The moment seen is the start of wall tick `at`: a tap or pause made at `at` or later is not in it yet.
    const since = this.tapsAfter(at - 1);
    // Hovering, or "Tap to fly": one tap once it has been seen, and none while the last is still unseen.
    if (seen.phase === "start" || seen.phase === "hover" || seen.phase === "ready") {
      if (since.length || this.pauses.some((p) => p >= at)) return false;
      this.taps.push({ at: due, kind: seen.phase === "ready" ? "count" : "go" });
      return true;
    }
    if (seen.phase !== "fly" && seen.phase !== "count") return false;
    // Planned on an even grid, and once more the moment a countdown ends, when a fall may need a tap at once.
    const resumeAt = seen.phase === "count" ? this.resumeAfter(at) : null;
    if (due % DECIDE_TICKS !== 0 && due !== resumeAt) return false;
    if (seen.phase === "fly")
      for (const t of seen.trees) {
        const was = this.moves.get(t.index);
        this.moves.set(t.index, was ? { lo: Math.min(was.lo, t.mid), hi: Math.max(was.hi, t.mid) } : { lo: t.mid, hi: t.mid });
      }
    const predicted = this.predict(seen, at, due);
    // A tap for flying that lands while the world is stopped (a countdown, or a pause) is lost: none then.
    if (!predicted || !predicted.running) return false;
    const model = predicted.m;
    const tap = this.choose(model, seen, at);
    if (tap) this.taps.push({ at: due, kind: "fly" });
    return tap;
  }

  /** When the countdown started by the bot's last "count" tap, made before wall tick `at`, ends. */
  private resumeAfter(at: number): number | null {
    for (let k = this.taps.length - 1; k >= 0; k--) if (this.taps[k].kind === "count" && this.taps[k].at < at) return this.taps[k].at + COUNT_TICKS;
    return null;
  }

  /**
   * Where the glider is when the tap at `due` lands: from the moment seen at the start of wall tick
   * `at`, through the bot's own taps, pauses and ticks at `at` up to `due - 1`. Also whether the
   * world will be flying then (a tap for flying that lands in a countdown or a pause is lost).
   */
  private predict(seen: Sight, at: number, due: number): { m: Model; running: boolean } | null {
    const pace = this.speed ?? 0.25 * (seen.helper ? HELPER_PACE : 1);
    let running = seen.phase === "fly",
      resumeAt = Infinity;
    if (seen.phase === "count") {
      const resume = this.resumeAfter(at);
      if (resume === null) return null;
      resumeAt = resume;
    }
    const m: Model = { x: seen.x, y: seen.y, vy: seen.vy, speed: pace, helper: seen.helper, gust: seen.wind?.blowing ? -seen.wind.dir * SEEN_GUST : 0 };
    // A tap due near `at` may have landed before it or after it (a shaky hand). The seen nose says
    // which: a lift seen inside a tap's reach means it has landed; one not yet seen is still coming.
    const lastLift = seen.phase === "fly" ? at - seen.sinceLift : -Infinity,
      lifts = new Map<number, number>();
    for (const t of this.tapsAfter(at - SHAKE_TICKS - 1)) {
      if (t.kind !== "fly") continue;
      if (t.at - SHAKE_TICKS < at) {
        if (lastLift < t.at - SHAKE_TICKS) lifts.set(Math.max(at, t.at), 1);
      } else lifts.set(t.at, 1);
    }
    const mine = this.tapsAfter(at - 1).filter((t) => t.kind !== "fly"),
      pauses = this.pauses.filter((p) => p >= at);
    for (let w = at; w < due; w++) {
      if (w === resumeAt) running = true;
      if (pauses.includes(w)) running = false;
      for (const t of mine)
        if (t.at === w) {
          if (t.kind === "go") running = true;
          if (t.kind === "count") {
            running = false;
            resumeAt = w + COUNT_TICKS;
          }
          if (running) m.vy = LIFT;
        }
      if (running && lifts.has(w)) m.vy = LIFT;
      if (running) advance(m, 1);
    }
    // A pause made at `due` comes before the tap lands there.
    return { m, running: (running || resumeAt === due) && !pauses.includes(due) };
  }

  /** Tap now, or wait: the best of a few next-tap moments, each followed by a plain steady flight. */
  private choose(m: Model, seen: Sight, seenAt: number): boolean {
    if (seen.helper || seen.phase === "hover" || seen.trees.some((t) => t.mark === "hit")) this.offLine = true;
    // A moving opening: where it should be when the glider gets there, kept inside what has been seen of it.
    const all = seen.trees.map((t): SeenTree => {
        const mv = this.moves.get(t.index);
        if (!mv || mv.hi - mv.lo < 1e-6) return t;
        const { centre, wobble } = swingOf(mv.lo, mv.hi, this.expect);
        return { ...t, mid: centre, wobble, last: { mid: t.mid, ago: this.due - seenAt } };
      }),
      trees = all.filter((t) => t.mark === "ahead"),
      crash = this.crash !== null ? all.find((t) => t.index === this.crash) : undefined;
    if (crash && crash.mark === "ahead") {
      const before = all.find((t) => t.index === this.crash! - 1);
      // Fly into it: once past the tree before, stop tapping and sink to the leaves. Every trunk
      // reaches down past the leaves below its opening, so the glider meets it there.
      if (!before || m.x >= before.x + zoneOf(before)) return false;
    }
    // Worlds 2 to 6 steer by the trees. On the line their trails were laid on (Helper off, no tree
    // hit) they fly it, fruit there or not; off it (Helper on, slower and through wider openings, or
    // after a hit) they go for the fruit they see.
    const fruit = this.expect.steady && !this.offLine ? [] : seen.trail,
      aim = targetFor(all, this.expect.steady ? [] : seen.trail),
      horizon = Math.max(0.9, Math.min(1.8, (Math.max(m.x, ...trees.map((t) => t.x + zoneOf(t))) - m.x) / m.speed + 0.3));
    let best = Infinity,
      pick = -1;
    const costs: number[] = [];
    for (const delay of this.expect.steady ? STEADY_DELAYS : DELAYS) {
      // With streaks showing, plan for the gust blowing and for it stopping: the worse of the two.
      let cost = rollout(m, trees, fruit, aim, delay, horizon, best, this.expect);
      if (seen.wind && cost < best) cost = Math.max(cost, rollout({ ...m, gust: m.gust ? 0 : -seen.wind.dir * SEEN_GUST }, trees, fruit, aim, delay, horizon, best, this.expect));
      costs.push(cost);
      if (cost < best - 1e-9) {
        best = cost;
        pick = delay;
      }
    }
    this.trace?.({ due: this.due, model: m, trees, costs });
    return pick === 0;
  }
}

/** How far inside a moving opening's worst case the bot keeps its body: a fruit is never worth less. */
const EDGE_MARGIN = 0.01;
/** How much a tree past the next one counts in a plan. */
const LATER_TREES = 0.02;
/**
 * The most trees past the next one can add to a plan: as much as one step into the next opening's
 * swing, so a rough guess about a later tree never outweighs a real risk at the next one.
 */
const LATER_MOST = 1e5;
/**
 * First-tap moments the bot weighs, in ticks from now: every decision moment up to 0.75 s, so the
 * best moment never slides later between one decision and the next; -1 is "no tap at all".
 */
const DELAYS = [...Array.from({ length: 45 }, (_, k) => k * DECIDE_TICKS), -1];
/** Worlds 2 to 6 also weigh -2: no tap now, then the steady flight's own taps (`Expectation.steady`). */
const STEADY_DELAYS = [...DELAYS, -2];

function advance(m: Model, ticks: number) {
  [m.y, m.vy] = fall(m.y, m.vy, m.helper, m.gust, ticks * DT);
  m.x += m.speed * ticks * DT;
  if (m.y >= TOP) {
    m.y = TOP;
    m.vy = Math.min(0, m.vy);
  } else if (m.y <= BOTTOM) {
    m.y = BOTTOM;
    m.vy = Math.max(0, m.vy);
  }
}

/** The height a careful child aims for at each distance: through each opening's middle, and along a fruit line between. */
function targetFor(trees: readonly SeenTree[], trail: readonly SeenFruit[]) {
  const sorted = [...trees].sort((a, b) => a.x - b.x),
    fruit = [...trail].sort((a, b) => a.x - b.x),
    n = sorted.length,
    zone = sorted.map(zoneOf),
    // Per tree: the fruit line in the gap before it, and how far the aim may lean inside it toward the next.
    lines = sorted.map((t, k) => {
      const from = k > 0 ? sorted[k - 1].x + zone[k - 1] : -Infinity;
      return fruit.filter((f) => f.x > from && f.x < t.x - zone[k]);
    }),
    lean = sorted.map((t, k) => {
      const next = sorted[k + 1];
      if (!next) return 0;
      const room = Math.max(0, t.open / 2 - BODY_RY - HALF_LIFT - 0.03 - (t.wobble ?? 0));
      return Math.max(-room, Math.min(room, next.mid - t.mid));
    });
  return (x: number) => {
    let k = 0;
    while (k < n && x >= sorted[k].x + zone[k]) k++;
    if (k === n) return n ? sorted[n - 1].mid : 0.5;
    const t = sorted[k];
    // In the trunk: the middle until the centre, then lean a little toward the next opening.
    if (x >= t.x - zone[k]) return x < t.x ? t.mid : t.mid + (lean[k] * (x - t.x)) / zone[k];
    // Between trees: along the fruit line if there is one, otherwise toward the next middle.
    const to = t.x - zone[k],
      line = lines[k];
    if (line.length) {
      if (x <= line[0].x) return line[0].y;
      for (let j = 0; j + 1 < line.length; j++) if (x <= line[j + 1].x) return line[j].y + ((line[j + 1].y - line[j].y) * (x - line[j].x)) / (line[j + 1].x - line[j].x);
      const last = line[line.length - 1];
      return last.y + ((t.mid - last.y) * (x - last.x)) / Math.max(1e-6, to - last.x);
    }
    if (k === 0) return t.mid;
    const from = sorted[k - 1].x + zone[k - 1],
      start = sorted[k - 1].mid + lean[k - 1],
      u = Math.min(1, (1.6 * (x - from)) / Math.max(1e-6, to - from));
    return start + (t.mid - start) * u;
  };
}

/** The cost of tapping first after `delay` ticks (-1: never; -2: whenever the steady flight would), then flying steadily, over `horizon` seconds. */
function rollout(m0: Model, trees: readonly SeenTree[], trail: readonly SeenFruit[], aim: (x: number) => number, delay: number, horizon: number, bound: number, expect: Expectation): number {
  const m = { ...m0 },
    near = trees.find((t) => m0.x < t.x + zoneOf(t)),
    steps = Math.ceil((horizon * TICKS_PER_SECOND) / DECIDE_TICKS),
    got = new Set<SeenFruit>();
  let cost = 0,
    later = 0,
    last = -Infinity,
    t = 0;
  for (let k = 0; k < steps; k++, t += DECIDE_TICKS) {
    const target = aim(m.x);
    const tap = delay !== -1 && (t === delay || (t > delay && t - last >= TAP_GAP && ((m.vy <= 0 && m.y <= target - HALF_LIFT) || m.y < target - 3 * HALF_LIFT)));
    if (tap) {
      if (t - last < TAP_GAP) return Infinity;
      m.vy = LIFT;
      last = t;
    }
    const x0 = m.x;
    advance(m, DECIDE_TICKS);
    cost += 20 * (m.y - target) ** 2 * DECIDE_TICKS * DT;
    for (const tree of trees) {
      const crossing = x0 < tree.x && m.x >= tree.x,
        inside = Math.abs(m.x - tree.x) < zoneOf(tree);
      if (!crossing && !inside) continue;
      // A moving opening may be anywhere it can reach by the time the glider gets there.
      const { mid, wobble } = openingAt(tree, t + DECIDE_TICKS, expect);
      let here = 0;
      if (crossing && tree.golden && Math.abs(m.y - mid) > GOLDEN_SHARE * tree.open * 0.7) here += 300;
      if (inside) {
        const room = Math.min(m.y - (mid - tree.open / 2), mid + tree.open / 2 - m.y) - BODY_RY;
        if (room < 0) here += 1e7;
        // Into the swing of a moving opening, or within EDGE_MARGIN of it: worse than anything but a
        // sure hit, and worse the further in. The margin covers the bot's own guesses (its pace).
        else if (wobble > 0 && room < wobble + EDGE_MARGIN) here += 1e5 + 3e6 * (wobble + EDGE_MARGIN - room);
        if (room - wobble < 0.035) here += 4000 * (0.035 - Math.max(0, room - wobble)) ** 2;
      }
      // The next tree counts in full; later ones, seen for less time, guide but never outweigh it.
      if (tree === near) cost += here;
      else later += here * LATER_TREES;
    }
    if (cost + Math.min(later, LATER_MOST) - 60 * trail.length > bound) return Infinity;
    for (const f of trail) if (!got.has(f) && ((f.x - m.x) / (BODY_RX + TRAIL_REACH)) ** 2 + ((f.y - m.y) / (BODY_RY + TRAIL_REACH)) ** 2 <= 0.6) got.add(f);
  }
  return cost + Math.min(later, LATER_MOST) - 60 * got.size;
}

// The harness: the real engine, wall tick by wall tick.

/** One recorded input, by the flying clock: a tap, a pause, a resume, or Helper switched. */
export type Step = { time: number; input: "tap" | "pause" | "resume" | "on" | "off" };
/** Something the harness does once, when `when` first holds before a wall tick: pause, switch Helper, come back. */
export type Interrupt = { when: (s: FlightState) => boolean; helper: boolean };
export type FlyOptions = {
  /** A tree to fly into on purpose, for a hover in its opening. */
  crash?: number | null;
  /** The shaky hand's pattern: 0 to 9, with the seed it belongs to. */
  shake?: { seed: number; pattern: number } | null;
  /** A run-up the bot did not fly (an entry into an Endless stretch): taps while `until` does not hold. */
  driver?: { wants: (s: FlightState) => boolean; until: (s: FlightState) => boolean } | null;
  /** Pause, switch Helper, and come back, once. */
  interrupt?: Interrupt | null;
  /** Stop once this holds (the flight also stops when it ends). */
  stop?: (s: FlightState) => boolean;
  maxSeconds?: number;
  /** Sees each weighed decision: for working on the bot. */
  trace?: (note: { due: number; model: Model; trees: SeenTree[]; costs: number[] }) => void;
  /** Sees every state as the flight goes. */
  watch?: (s: FlightState) => void;
  /** Every flying moment's place, for fruit trails. */
  path?: [number, number][];
};
/** `meant[k]` is the moment `landed[k]` was decided for (the driver's taps: when they were made). A decided tap that lands while the world is stopped is lost, so `decided` may hold more. */
export type Flight = { state: FlightState; steps: Step[]; taps: number; decided: number[]; landed: number[]; meant: number[] };

/** The shaky hand's shift for each tap of one pattern, in ticks: up to 0.05 s either way. */
export function shakeOf(seed: number, pattern: number) {
  const r = rng(((seed >>> 0) ^ Math.imul(pattern + 1, 0x9e3779b1)) >>> 0);
  return () => Math.round((r() * 2 - 1) * SHAKE_TICKS);
}

const ENDED: readonly FlightPhase[] = ["cleared", "over", "stopped"];

/** Flies the engine from `start` with the bot. */
export function fly(engine: Engine, start: FlightState, opts: FlyOptions = {}): Flight {
  const pilot = new Pilot(engine, opts.crash ?? null, opts.trace, engine.expect),
    shake = opts.shake ? shakeOf(opts.shake.seed, opts.shake.pattern) : () => 0,
    steps: Step[] = [],
    decided: number[] = [],
    landed: number[] = [],
    meant: number[] = [],
    due = new Map<number, { kind: number; meant: number }>(),
    max = (opts.maxSeconds ?? 600) * TICKS_PER_SECOND;
  let s = start,
    lastLanded = -Infinity,
    driving = !!opts.driver,
    interrupted = false;
  const record = (input: Step["input"]) => steps.push({ time: s.time, input });
  // The bot is shown each wall tick's moment as it begins, before that tick's pause, tap and step.
  pilot.see(0, s);
  for (let w = 0; w < max; w++) {
    if (ENDED.includes(s.phase) || (opts.stop && opts.stop(s))) break;
    // The harness's pause, made by the child, so the bot knows of it.
    if (opts.interrupt && !interrupted && (s.phase === "fly" || s.phase === "hover") && opts.interrupt.when(s)) {
      interrupted = true;
      pilot.paused(w);
      s = engine.reduce(s, { type: "pause" });
      record("pause");
      if (s.helper !== opts.interrupt.helper) {
        s = engine.reduce(s, { type: "helper", value: opts.interrupt.helper });
        record(opts.interrupt.helper ? "on" : "off");
      }
      if (ENDED.includes(s.phase)) break;
      s = engine.reduce(s, { type: "resume" });
      record("resume");
    }
    if (driving && opts.driver!.until(s)) driving = false;
    if (driving && w - lastLanded >= TAP_GAP && (s.phase === "start" || (s.phase === "fly" && opts.driver!.wants(s)))) {
      pilot.tapped(w, s.phase === "start" ? "go" : "fly");
      due.set(w, { kind: s.phase === "start" ? -1 : 1, meant: w });
    }
    // A tap lands now. One made for flying that lands while the world is stopped is lost: the bot reacts only to what it has seen.
    const tap = due.get(w);
    if (tap !== undefined) {
      due.delete(w);
      const flyTap = tap.kind >= 0;
      if (s.phase === "fly" || (!flyTap && (s.phase === "start" || s.phase === "hover" || s.phase === "ready"))) {
        record("tap");
        s = engine.reduce(s, { type: "tap" });
        landed.push(w);
        meant.push(tap.meant);
        lastLanded = w;
      }
    }
    if (s.phase === "fly" || s.phase === "count" || s.phase === "landing") s = engine.step(s, { type: "tick" }, DT);
    if (opts.path && s.phase === "fly") opts.path.push([s.x, s.y]);
    opts.watch?.(s);
    pilot.see(w + 1, s);
    // Decide the tap due SHAKE_TICKS from now; a shaky hand lands it up to that much early or late, never sooner than four a second.
    const at = w + 1 + SHAKE_TICKS;
    if (!driving && pilot.decide(at)) {
      decided.push(at);
      let when = at + shake();
      when = Math.max(when, lastLanded + TAP_GAP, w + 1, ...[...due.keys()].map((k) => k + TAP_GAP));
      due.set(when, { kind: pilot.kindOfLast() === "fly" ? 1 : -1, meant: at });
    }
  }
  return { state: s, steps, taps: landed.length, decided, landed, meant };
}

/** Plays recorded steps back through the engine, then `after` more seconds of flight. `visit` sees states on the way. */
export function replay(engine: Engine, start: FlightState, steps: readonly Step[], after = 3, visit?: (s: FlightState) => void): FlightState {
  let s = start;
  const run = (time: number) => {
    while ((s.phase === "fly" || s.phase === "count") && s.time < time) {
      const left = time - s.time + (s.phase === "count" ? s.count : 0);
      s = engine.step(s, { type: "tick" }, Math.min(left, TICKS_PER_SECOND) / TICKS_PER_SECOND);
      visit?.(s);
    }
    // A count that ends exactly at `time`.
    while (s.phase === "count") {
      s = engine.step(s, { type: "tick" }, Math.min(s.count, TICKS_PER_SECOND) / TICKS_PER_SECOND);
      visit?.(s);
    }
  };
  for (const step of steps) {
    run(step.time);
    if (ENDED.includes(s.phase)) return s;
    s = engine.reduce(s, step.input === "tap" ? { type: "tap" } : step.input === "on" || step.input === "off" ? { type: "helper", value: step.input === "on" } : { type: step.input });
    visit?.(s);
  }
  run(s.time + after * TICKS_PER_SECOND);
  return s;
}

/** Compact text for saved runs: each step's letter, after its flying-clock ticks since the step before when not 0. */
const LETTER: Record<Step["input"], string> = { tap: "t", pause: "p", resume: "r", on: "o", off: "f" };
const INPUT: Record<string, Step["input"]> = { t: "tap", p: "pause", r: "resume", o: "on", f: "off" };
export function encodeSteps(steps: readonly Step[]): string {
  let at = 0,
    out = "";
  for (const s of steps) {
    out += `${s.time > at ? s.time - at : ""}${LETTER[s.input]}`;
    at = s.time;
  }
  return out;
}
export function decodeSteps(text: string): Step[] {
  let at = 0;
  return [...text.matchAll(/(\d*)([tprof])/g)].map((m) => ({ time: (at += Number(m[1] || 0)), input: INPUT[m[2]] }));
}
