/**
 * One-field changes to a flight that no real flight could show, worked out from the spec's words and
 * the course, not from the validator. A change that another real flight could show (a tap a moment
 * earlier, a fruit missed behind the Islander) is left out, with the reason beside it.
 */
import { courseFor } from "../../src/arcade/games/fruit-bat-flight/flight/course";
import type { FlightState, PlacedTree } from "../../src/arcade/games/fruit-bat-flight/flight/engine";
import { flightLevel } from "../../src/arcade/games/fruit-bat-flight/flight/levels";

export type Damage = { path: string; to: unknown; state: unknown };

const GARBAGE = [undefined, Number.NaN, Infinity, -1, 0.5, "x", {}, []];
const PHASES = ["start", "fly", "hover", "paused", "ready", "count", "landing", "cleared", "over", "stopped"] as const;
const FLYING = ["fly", "ready", "count"];
/** Cues that only ever come with one phase. */
const CUE_OF = { ready: ["start"], bump: ["hover", "landing"], land: ["landing"], clear: ["cleared"], over: ["over"], finish: ["stopped"] } as const;

export function damages(s: FlightState): Damage[] {
  const out: Damage[] = [],
    set = (path: string, to: unknown, patch: object) => void out.push({ path, to, state: { ...s, ...patch } }),
    field = (key: keyof FlightState, ...values: unknown[]) => values.forEach((to) => Object.is(to, s[key]) || set(key, to, { [key]: to })),
    course = courseFor(s.level === "endless" ? "endless" : flightLevel(s.level)!, s.seed),
    under = s.phase === "paused" ? s.back! : s.phase,
    flying = FLYING.includes(under),
    hits = s.lives.hit,
    gap = course.tree(1).x - course.tree(0).x;

  // Wrong kinds of value, and fields gone or added.
  for (const key of Object.keys(s) as (keyof FlightState)[]) {
    for (const to of GARBAGE) {
      // A carry may be any part of a tick, and speeds and places may be fractions, so 0.5 can be real there.
      if (to === 0.5 && ["carry", "x", "y", "vy"].includes(key)) continue;
      if (to === -1 && key === "vy") continue;
      field(key, to);
    }
    const { [key]: _gone, ...rest } = s;
    out.push({ path: key, to: "(missing)", state: rest });
  }
  set("extra", 1, { extra: 1 });

  // The round itself. Another seed is another forest and another wind.
  field("version", 2);
  field("level", ...(["w1-1", "w1-2", "w1-8", "endless", "w2-1", "w9-9"] as const).filter((l) => l !== s.level));
  field("seed", s.seed + 1, 0xffffffff);
  // Hearts follow Helper. (Never helped instead of helped: real if Helper was on only for a moment.)
  field("helper", !s.helper);
  if (s.helper) field("helped", false);
  for (const [k, n] of Object.entries(s.lives)) for (const to of [n + 1, n - 1, 0.5]) if (to !== n) set(`lives.${k}`, to, { lives: { ...s.lives, [k]: to } });

  // Phase, pause and end. Ready is a flight with nothing left over, so those two can stand for each other.
  for (const to of PHASES) if (!((to === "fly" || to === "ready") && (s.phase === "fly" || s.phase === "ready") && s.carry === 0)) field("phase", to);
  field("back", null, "start", "fly", "hover", "landing");
  field("end", null, "cleared", "hearts", "helper", "finish");
  for (const [cue, phases] of Object.entries(CUE_OF)) if (!(phases as readonly string[]).includes(under)) field("cue", cue);
  if (s.event > 0) field("event", 0, hits + s.passed - 1);

  // Clocks. (A few ticks more or less of flying can be real: each hit moves the Islander to a tree's centre.)
  field("carry", 1 / 240, -1 / 240);
  if (!["fly", "count", "landing"].includes(s.phase)) field("carry", 0.001);
  field("time", s.time * 2 + 2000, Math.floor(s.time / 3) - 500, s.time + 0.5);
  field("sinceLift", s.time + 1);
  if (s.vy > 0) field("sinceLift", s.sinceLift + 5, s.sinceLift - 5);
  if (s.phase !== "count") field("count", 1, 360);
  else field("count", 0, 361);
  if (under !== "landing") field("landed", s.landed === 0 ? 1 : 0);
  // Protection counts down from the last hover's tap; Helper on and off leaves that unsure by a seventh of 1.2 s.
  if (!flying) field("protect", 1, 100);
  else for (const to of [0, 1, s.protect - 60, s.protect + 60, 288]) if (to >= 0 && (hits === 0 || Math.abs(to - s.protect) >= 45)) field("protect", to);
  field("protect", 289);

  // Place, height and speed.
  field("x", s.x + gap * 1.5, s.x - gap * 1.5);
  field("y", 0, 1, 0.9701);
  if (under === "hover" || under === "start") field("y", s.y + 0.05, s.y - 0.001);
  field("vy", 0.734, -0.995);
  if (s.vy > 0) field("vy", s.vy + 0.01, s.vy / 2);
  if (under === "hover" || under === "start") field("vy", 0.1, -0.1);
  field("edge", null, "cloud", "leaves", "sky");
  // Moved into the trunk of a tree that is still ahead: that would have been a touch.
  const at = s.trees.findIndex((p, k) => p.mark === "ahead" && Math.abs(course.tree(s.first + k).x - s.x) < course.tree(s.first + k).width / 2);
  if (at >= 0) field("y", 0.04, 0.96);

  // Wind: never in World 1; elsewhere its seed draws the whole schedule.
  field("windSeed", (s.windSeed + 1) % 0x100000000, 0);
  if (!course.recipe(s.first + s.trees.length).gust || s.time === 0)
    for (const mode of ["calm", "coming", "blowing"] as const) set("wind", mode, { wind: { dir: 1, mode, left: 100 } });
  if (s.wind) {
    const w = s.wind;
    for (const to of [w.dir * -1, 0, 2]) set("wind.dir", to, { wind: { ...w, dir: to } });
    for (const to of ["calm", "coming", "blowing", "gone"]) if (to !== w.mode) set("wind.mode", to, { wind: { ...w, mode: to } });
    for (const to of [0, 1.5, 2000]) set("wind.left", to, { wind: { ...w, left: to } });
    // On the tick a centre is crossed the wind may not have started yet.
    if (!s.trees.some((_, k) => Math.abs(course.tree(s.first + k).x - s.x) < 0.01)) set("wind", null, { wind: null });
  }

  // Counts. Trees let go can't be looked at again, so one golden fruit more or less there can be real.
  field("passed", s.passed + 1, s.passed - 1);
  field("score", s.score + 1, s.score - 1);
  field("trails", s.trails + 1, s.trails - 1);
  field("golden", s.passed + 1);
  if (s.first === 0) field("golden", s.golden + 1, s.golden - 1);
  // The score agreeing with them doesn't make them real.
  const more = s.first + s.trees.length;
  set("trails+score", more, { trails: s.trails + more, score: s.score + more });
  set("passed+score", more, { passed: s.passed + more, score: s.score + more });
  if (s.first === 0) set("trails+score", 1, { trails: s.trails + 1, score: s.score + 1 });
  if (hits === 0) set("passed+score", 1, { passed: s.passed + 1, score: s.score + 1 });

  // The window, and the last hit tree. (Two trees let go: either may have been the last hit.)
  field("first", s.first + 1, s.first - 1, 1e6);
  set("trees", "none", { trees: [] });
  set("trees", "last gone", { trees: s.trees.slice(0, -1) });
  set("trees", "first gone", { trees: s.trees.slice(1) });
  set("trees", "one more", { trees: [...s.trees, s.trees.at(-1)] });
  if (s.hit === null || s.hit >= s.first) field("hit", null, ...s.trees.map((_, k) => s.first + k), 1e6);
  else field("hit", null, s.first, 1e6);

  s.trees.forEach((p, k) => {
    const i = s.first + k,
      tree = course.tree(i),
      points = course.trail(i),
      patch = (path: string, to: unknown, q: object) => set(`trees[${k}].${path}`, to, { trees: s.trees.map((o, j) => (j === k ? { ...o, ...q } : o)) }),
      ahead = s.x < tree.x - tree.width / 2 - 0.03;
    for (const to of [p.open + 0.01, p.open - 0.06, -1, Number.NaN, ...(s.helped ? [] : [p.open + 0.06])]) if (!(s.helped && to === p.open - 0.06)) patch("open", to, { open: to });
    for (const to of ["ahead", "passed", "hit", "brushed", "gone"] as PlacedTree["mark"][]) {
      // At a tree, or with a hit among the trees let go, another flight could have left another mark.
      if (to !== p.mark && (to === ("gone" as string) || ahead || hits === 0)) patch("mark", to, { mark: to });
    }
    for (const to of ["on", "taken", "fading", "gone"] as PlacedTree["golden"][]) {
      // A tree reached: its golden fruit may have been taken before the touch, or missed.
      if (to !== p.golden && (to === ("gone" as string) || ahead || (p.golden === "fading" && to === "on") || (p.mark === "passed" && to === "fading") || (p.mark === "passed" && s.first === 0))) patch("golden", to, { golden: to });
    }
    if (!p.trail || !points) {
      patch("trail", "from nowhere", { trail: { got: 0, state: "open" } });
      return;
    }
    const trail = p.trail,
      whole = 2 ** points.length - 1;
    patch("trail", null, { trail: null });
    for (const to of ["open", "done", "faded", "missed"]) if (to !== trail.state) patch("trail.state", to, { trail: { ...trail, state: to } });
    for (const to of [-1, 0.5, whole + 1, whole]) if (to !== trail.got) patch("trail.got", to, { trail: { ...trail, got: to } });
    if (trail.state === "done") patch("trail.got", 1, { trail: { ...trail, got: 1 } });
    // A fruit still out of reach.
    if (s.x < points[0].x - 0.2) patch("trail.got", 1, { trail: { ...trail, got: 1 } });
  });
  return out;
}
