/**
 * What it takes to prove a level seed and a long Endless run fair, and the watches that check the
 * Pause, Helper and dive-eligibility rules on the way (spec-palm-patrol: "Planning bot & certification",
 * "What makes each world different", "Power-ups", Testing Decisions 5, 9, 10, 11 and 13). Pure:
 * scripts/arcade/prove-patrol.ts searches and saves the proved pool, and the tests replay what was saved
 * through these same checks.
 *
 * Every number checked here is written from the spec, not read from levels.ts, so a changed table fails
 * the proof instead of passing it. Each watch returns plain problem strings; none means proved.
 */
import { levelNumber, worldOf, type LevelId } from "../../../types";
import { botPlay, replayInputs, STEADY_PACE, type BotEngine, type BotInput, type BotOptions, type BotRun } from "./bot";
import { createPatrolIn, patrolAim, patrolIn, patrolStars, type PatrolInput, type PatrolState } from "./engine";
import { diveStep, marchCap, rxOf, ryOf, slotAt, swayBounds, swayStep } from "./grove";
import { courseFor, dropOf, hpOf, type Course, type PatrolLevel, type PatrolWave, type Slot } from "./levels";
import { beatOf, BUBBLE_STEP, living, playOver, TERMINAL, type Bubble } from "./state";
import { BREATH_TICKS, BREATHER_TICKS, BURST_TICKS, CATCH_BOTTOM, CATCH_TOP, EDGE_HI, EDGE_LO, END_BEAT_TICKS, FLOOR_TOP, SHIELD_BUMPS, SHIELD_Y, TICKS_PER_SECOND } from "./tuning";
import { retiredEndless, retiredLevel } from "./retired";
import { validState } from "./validate";

export const HELPERS = [false, true] as const;
/** Endless runs are proved through this many waves. */
export const ENDLESS_WAVES = 18;
/** The spec's numbers the proofs check against. */
export const SPEC = {
  /** Endless: no dives and no power-ups before this wave; both start on it. */
  firstDiveWave: 4,
  /** Every eligible wave drops its one bubble on this netted beetle. */
  dropOn: 3,
  /** Crown waves come every sixth wave, always this many beetles. */
  crownEvery: 6,
  crownBeetles: 15,
  /** Nets in the Crown waves 6, 12 and 18 (and every later one, at the cap). */
  crownNets: (w: number) => (w === 6 ? 20 : w === 12 ? 21 : 22),
  /** Waves from here on are capped. */
  capWave: 16,
  /** A settled beetle's centre stays at or above this. */
  floorTop: 208,
} as const;

const engineOf = (course: Course): BotEngine => patrolIn(course);
/** How often a proof run checks the whole state with the validator (every tick costs too much). */
const VALIDATE_EVERY = 37;
const valid = (s: PatrolState): boolean => validState(s);

export type LevelProof = BotRun & { ok: boolean; reason: string; stars: number; breathers: number; watch: LevelWatch };
/**
 * The bot plays a level seed at the steady pace: it must clear it with 0 hearts lost, 3 stars and no
 * breather, every power-up dropped as the spec says, the gap shield never mended, and no two settled
 * beetles overlapping.
 */
export function proveLevelRun(level: PatrolLevel, seed: number, helper: boolean, opts: BotOptions = {}): LevelProof {
  const course = courseFor(level, seed),
    watch = new LevelWatch(course, level.id);
  let breathers = 0,
    invalid = "";
  const run = botPlay(engineOf(course), course, createPatrolIn(course, level, seed, helper), {
    pace: STEADY_PACE,
    ...opts,
    onState: (s, prev) => {
      if (s.stage === "breather" && prev.stage !== "breather") breathers++;
      watch.see(s, prev);
      if (!invalid && (s.tick % VALIDATE_EVERY === 0 || TERMINAL.includes(s.phase)) && !valid(s)) invalid = `invalid state at tick ${s.tick}`;
      opts.onState?.(s, prev);
    },
  });
  const problems = [invalid, ...levelProblems(run.state, breathers), ...watch.finish(run.state)].filter(Boolean);
  return { ...run, ok: !problems.length, reason: problems.join("; "), stars: patrolStars(run.state), breathers, watch };
}
/** Saved level inputs replayed and watched again: the same checks as the proof. */
export function replayLevel(level: PatrolLevel, seed: number, helper: boolean, inputs: readonly BotInput[]) {
  const course = courseFor(level, seed),
    watch = new LevelWatch(course, level.id);
  let breathers = 0;
  const state = replayInputs(engineOf(course), createPatrolIn(course, level, seed, helper), inputs, {
    onState: (s, prev) => {
      if (s.stage === "breather" && prev.stage !== "breather") breathers++;
      watch.see(s, prev);
    },
  });
  return { state, watch, problems: [...levelProblems(state, breathers), ...watch.finish(state)] };
}
/** A proved level round: cleared, 0 hearts lost, 3 stars, and no breather needed. */
export function levelProblems(s: PatrolState, breathers: number): string[] {
  const out: string[] = [];
  if (s.phase !== "cleared") out.push(`ended ${s.phase}`);
  if (s.lives.hit !== 0) out.push(`${s.lives.hit} hearts lost`);
  if (patrolStars(s) !== 3) out.push(`${patrolStars(s)} stars`);
  if (breathers !== 0) out.push(`${breathers} breathers`);
  return out;
}

const overlap = (a: { x: number; y: number; rx: number; ry: number }, b: { x: number; y: number; rx: number; ry: number }) =>
  Math.abs(a.x - b.x) < a.rx + b.rx && Math.abs(a.y - b.y) < a.ry + b.ry;

/** What an Endless run showed, wave by wave. */
export type WaveFacts = {
  beetles: number;
  nets: number;
  crowns: number;
  dives: number;
  drops: number;
  breathers: number;
  /** Breathers that ran their whole 2.0 s and went back to the fight. */
  resumed: number;
  /** Ticks of the wave played with Twin Toss running. */
  twin: number;
  /** The fastest dive and sway seen, u/s. */
  diveSpeed: number;
  sway: number;
  hearts: number;
  cleared: boolean;
};
/**
 * Watches an Endless run tick by tick (spec: "Endless", "Power-ups", AR-05): Waves 1–3 have no dives
 * or drops; every Wave 4+ drops exactly one bubble on its third netted beetle, Leaf Repair when a shield
 * is below 3 and otherwise Twin Toss; Crown waves are exactly 15 beetles with 20, 21 and 22 nets; settled
 * beetles never overlap; dives and sway are strictly slower than the old 2D game's on every wave ("today" in
 * the problem lines, read from retired.ts); a wave whose play
 * reaches 15.0 s opens a 2.0 s breather at once (start height, every beetle sent home) and then goes on.
 */
export class EndlessWatch {
  readonly problems: string[] = [];
  readonly waves = new Map<number, WaveFacts>();
  private breathing = 0;
  constructor(private readonly course: Course) {}

  private facts(w: number): WaveFacts {
    let f = this.waves.get(w);
    if (!f) {
      const wave = this.course.wave(w);
      f = { beetles: wave.slots.length, nets: 0, crowns: 0, dives: 0, drops: 0, breathers: 0, resumed: 0, twin: 0, diveSpeed: 0, sway: 0, hearts: 0, cleared: false };
      for (const slot of wave.slots) {
        f.nets += slot.kind === "crown" ? 5 : slot.kind === "armored" ? 2 : 1;
        if (slot.kind === "crown") f.crowns++;
      }
      this.waves.set(w, f);
    }
    return f;
  }
  private fail(s: PatrolState, what: string) {
    if (this.problems.length < 40) this.problems.push(`wave ${s.wave} tick ${s.tick}: ${what}`);
  }

  see(next: PatrolState, prev: PatrolState) {
    if (next.tick === prev.tick && next.wave === prev.wave) return;
    const w = next.wave,
      f = this.facts(w);
    if (w !== prev.wave) this.startWave(next, f);
    // Dives: none before Wave 4.
    const diving = next.beetles.filter((b) => b.mode === "tele" || b.mode === "dive");
    if (diving.length) {
      if (w < SPEC.firstDiveWave) this.fail(next, "a dive before Wave 4");
      for (const b of diving) if (b.mode === "tele" && b.left === b.total) f.dives++;
    }
    // Dive speed and sway, measured, strictly below the old 2D game's on this wave (retired.ts).
    const today = retiredEndless(w);
    if (w === prev.wave)
      for (const b of next.beetles) {
        const was = prev.beetles.find((x) => x.id === b.id);
        if (b.mode === "dive" && was?.mode === "dive") {
          const speed = (b.y - was.y) * TICKS_PER_SECOND;
          f.diveSpeed = Math.max(f.diveSpeed, speed);
          if (speed >= today.diveSpeed) this.fail(next, `dive at ${speed.toFixed(1)} u/s, today ${today.diveSpeed}`);
        }
      }
    if (w === prev.wave && next.stage === "fight" && prev.stage === "fight") {
      const sway = Math.abs(next.marchX - prev.marchX) * TICKS_PER_SECOND;
      f.sway = Math.max(f.sway, sway);
      if (sway >= today.speed) this.fail(next, `sway at ${sway.toFixed(1)} u/s, today ${today.speed}`);
    }
    if (next.twin > 0 && (next.stage === "entry" || next.stage === "fight")) f.twin++;
    if (next.lives.hit > prev.lives.hit) f.hearts++;
    this.drops(next, prev, f);
    this.overlaps(next);
    this.breathers(next, prev, f);
    if (next.stage === "break" && prev.stage !== "break") f.cleared = true;
  }

  private startWave(s: PatrolState, f: WaveFacts) {
    const w = s.wave;
    // The wave before ended with every beetle netted and a whole break.
    if (w > 1 && !this.facts(w - 1).cleared) this.fail(s, `wave ${w - 1} began the next without clearing`);
    if (w > 1 && w - 1 >= SPEC.firstDiveWave && this.facts(w - 1).drops !== 1) this.fail(s, `wave ${w - 1} dropped ${this.facts(w - 1).drops} bubbles`);
    if (w % SPEC.crownEvery === 0) {
      if (s.beetles.length !== SPEC.crownBeetles || f.beetles !== SPEC.crownBeetles) this.fail(s, `Crown wave of ${s.beetles.length} beetles`);
      if (f.crowns !== 1) this.fail(s, `${f.crowns} Crowns`);
      if (f.nets !== SPEC.crownNets(w)) this.fail(s, `Crown wave of ${f.nets} nets, not ${SPEC.crownNets(w)}`);
    } else if (f.crowns) this.fail(s, "a Crown outside a Crown wave");
  }

  /** A bubble appears only on a Wave 4+ wave's third net, of the kind the shields call for. */
  private drops(next: PatrolState, prev: PatrolState, f: WaveFacts) {
    const fresh = freshBubbles(next, prev);
    if (!fresh.length) return;
    const wave = this.course.wave(next.wave),
      netted = (s: PatrolState) => wave.slots.length - s.beetles.filter(living).length;
    for (const b of fresh) {
      f.drops++;
      if (b.wave !== next.wave) this.fail(next, `a bubble from wave ${b.wave}`);
      if (next.wave < SPEC.firstDiveWave) this.fail(next, "a bubble before Wave 4");
      // A Twin Toss pair can net two beetles in one tick, so the third net only has to fall within this tick.
      if (!(netted(prev) < SPEC.dropOn && netted(next) >= SPEC.dropOn)) this.fail(next, `a bubble on net ${netted(next)}`);
      const worn = prev.shields.some((n, i) => i !== this.course.shieldGap && n < SHIELD_BUMPS);
      if (b.kind !== (worn ? "repair" : "twin")) this.fail(next, `a ${b.kind} bubble with shields ${prev.shields.join(",")}`);
    }
  }

  /** Settled beetles never overlap, Crown or not. */
  private overlaps(s: PatrolState) {
    for (const what of settledProblems(this.course.wave(s.wave), s)) this.fail(s, what);
  }

  /** AR-05: at 15.0 s of play the 2.0 s breather opens at once, regroups at the start height, and play goes on. */
  private breathers(next: PatrolState, prev: PatrolState, f: WaveFacts) {
    if (next.stage === "fight" && next.burst > BURST_TICKS) this.fail(next, "play past 15.0 s with no breather");
    if (next.stage === "breather" && prev.stage !== "breather") {
      f.breathers++;
      this.breathing = 1;
      if (prev.burst !== BURST_TICKS - 1) this.fail(next, `breather after ${prev.burst + 1} ticks of play`);
      if (next.wait !== BREATHER_TICKS || next.marchY !== 0) this.fail(next, "breather not 2.0 s at the start height");
      if (next.beetles.some((b) => b.mode !== "net" && b.mode !== "return")) this.fail(next, "a beetle not sent home in the breather");
    } else if (next.stage === "breather") this.breathing++;
    else if (prev.stage === "breather" && next.stage === "break") {
      // Husks already in flight landed during the rest and netted the last beetles: the wave is cleared.
      if (next.beetles.some(living)) this.fail(next, "a break with beetles left");
    } else if (prev.stage === "breather") {
      if (this.breathing !== BREATHER_TICKS) this.fail(next, `breather of ${this.breathing} ticks`);
      if (next.stage !== "fight" || next.burst !== 0) this.fail(next, "play did not go on after the breather");
      else f.resumed++;
    }
  }
}

/**
 * The bubbles that appeared on this tick. Every bubble already falling is one of the tick before, one fall
 * step lower, so each is matched once against those and what is left over is new.
 */
export function freshBubbles(next: PatrolState, prev: PatrolState): Bubble[] {
  const before = [...prev.bubbles];
  return next.bubbles.filter((b) => {
    const i = before.findIndex((p) => p.wave === b.wave && p.kind === b.kind && Math.abs(p.x - b.x) < 1e-9 && Math.abs(p.y + BUBBLE_STEP - b.y) < 1e-6);
    if (i < 0) return true;
    before.splice(i, 1);
    return false;
  });
}

/** One Endless proof: the bot plays 18 waves with the run watched; it must finish them with play still going. */
export type EndlessProof = BotRun & { ok: boolean; reason: string; watch: EndlessWatch; eligibility: EligibilityWatch; end: number };
export function proveEndlessRun(seed: number, helper: boolean, opts: BotOptions = {}): EndlessProof {
  const course = courseFor("endless", seed),
    watch = new EndlessWatch(course),
    eligibility = new EligibilityWatch(course);
  let invalid = "";
  const run = botPlay(engineOf(course), course, createPatrolIn(course, "endless", seed, helper), {
    // A careful child stepping around bubbles: every net takes one steady toss, as the breather arithmetic assumes.
    catchBubbles: false,
    ...opts,
    until: (s) => s.wave > ENDLESS_WAVES,
    maxTicks: TICKS_PER_SECOND * 60 * 15,
    onState: (s, prev) => {
      watch.see(s, prev);
      eligibility.see(s, prev);
      if (!invalid && s.tick % VALIDATE_EVERY === 0 && !valid(s)) invalid = `invalid state at tick ${s.tick}`;
      opts.onState?.(s, prev);
    },
  });
  const problems = [invalid, ...endlessProblems(run.state, watch), ...eligibility.problems].filter(Boolean);
  return { ...run, ok: !problems.length, reason: problems.join("; "), watch, eligibility, end: run.state.tick };
}
/** The run reached Wave 19 still playing, with every wave watched clean. */
export function endlessProblems(s: PatrolState, watch: EndlessWatch): string[] {
  const out = [...watch.problems];
  if (playOver(s) || s.wave !== ENDLESS_WAVES + 1) out.push(`stopped in wave ${s.wave} (${s.phase})`);
  for (let w = 1; w <= ENDLESS_WAVES; w++) {
    const f = watch.waves.get(w);
    if (!f?.cleared) out.push(`wave ${w} not cleared`);
    else if (w === SPEC.firstDiveWave && f.dives === 0) out.push("no dive in Wave 4");
  }
  return out;
}
/**
 * Across a set of runs, every cap wave and every Crown wave played without Twin Toss opened the 15.0 s
 * breather, and each of those waves went back to its fight from a breather in at least one run.
 */
export function capBreatherProblems(watches: readonly EndlessWatch[]): string[] {
  const out: string[] = [];
  for (let w = 1; w <= ENDLESS_WAVES; w++) {
    if (w < SPEC.capWave && w % SPEC.crownEvery !== 0) continue;
    let seen = 0;
    for (const watch of watches) {
      const f = watch.waves.get(w);
      if (!f) continue;
      seen += f.resumed;
      if (f.twin === 0 && f.breathers === 0) out.push(`wave ${w} played at the steady pace without a breather`);
    }
    if (seen === 0) out.push(`wave ${w} never played on from a breather`);
  }
  return out;
}

/** Saved Endless inputs replayed and watched again: the same checks as the proof. */
export function replayEndless(seed: number, helper: boolean, inputs: readonly BotInput[], end: number) {
  const course = courseFor("endless", seed),
    watch = new EndlessWatch(course),
    eligibility = new EligibilityWatch(course);
  const state = replayInputs(engineOf(course), createPatrolIn(course, "endless", seed, helper), inputs, {
    until: (s) => s.tick >= end,
    onState: (s, prev) => {
      watch.see(s, prev);
      eligibility.see(s, prev);
    },
  });
  return { state, watch, eligibility, problems: [...endlessProblems(state, watch), ...eligibility.problems] };
}

/** Finish in Endless: play stops, falling bubbles fade, Twin Toss ends, and nothing drops after. */
export function finishProblems(engine: BotEngine, s: PatrolState, rest: readonly PatrolInput[] = []): string[] {
  const out: string[] = [],
    done = engine.reduce(s, { type: "finish" });
  if (done.phase !== "stopped" || done.end !== "finish") out.push(`Finish left the round ${done.phase}`);
  if (done.bubbles.length) out.push("a bubble still falls after Finish");
  if (done.twin !== 0) out.push("Twin Toss runs after Finish");
  let after = done;
  for (const input of rest) after = engine.reduce(engine.step(after, { type: "tick" }, 1), input);
  after = engine.step(after, { type: "tick" }, 1);
  if (JSON.stringify(after) !== JSON.stringify(done)) out.push("the round changed after Finish");
  return out;
}

/** Why a beetle was sent home. */
export type ReturnPath = "shield" | "breather" | "heart" | "breeze-start" | "breeze-heart" | "breeze-repair";
/**
 * One dive-eligibility rule for every path (spec: "Dive eligibility"): a beetle is picked to dive only
 * from its own slot, settled there (its place is the slot's, y ≤ 208). Every return is recorded with its
 * path, and every later pick of a beetle that came home is counted, so a proof can show each path ran.
 */
export class EligibilityWatch {
  readonly problems: string[] = [];
  readonly returned = new Map<ReturnPath, number>();
  readonly settled = new Map<ReturnPath, number>();
  readonly picked = new Map<ReturnPath, number>();
  private home = new Map<number, ReturnPath>();
  constructor(private readonly course: Course) {}

  see(next: PatrolState, prev: PatrolState) {
    if (next.wave !== prev.wave) this.home.clear();
    if (next.tick === prev.tick) return;
    const wave = this.course.wave(next.wave),
      hearts = next.lives.hit > prev.lives.hit,
      breather = next.stage === "breather" && prev.stage !== "breather";
    for (const b of next.beetles) {
      const was = prev.beetles.find((x) => x.id === b.id);
      if (!was || next.wave !== prev.wave) continue;
      if (b.mode === "return" && was.mode !== "return") {
        // A diver turned back above the palms met a leaf shield; one that reached them met a breeze shield.
        const path: ReturnPath = hearts ? "heart" : breather ? "breather" : was.y < SHIELD_Y + 20 || !prev.breeze ? "shield" : (`breeze-${prev.breeze.kind}` as ReturnPath);
        this.home.set(b.id, path);
        this.returned.set(path, (this.returned.get(path) ?? 0) + 1);
      }
      const path = this.home.get(b.id);
      // Settling: back in its slot, or picked the very tick it arrived there (the pick below checks it is exactly in the slot).
      if (path && was.mode === "return" && (b.mode === "slot" || b.mode === "tele")) this.settled.set(path, (this.settled.get(path) ?? 0) + 1);
      if (b.mode === "tele" && was.mode !== "tele") {
        // The pick: from its own slot, exactly where the slot is now, and no lower than y = 208.
        const at = slotAt(wave, wave.slots[b.id], next.form, next.marchX, next.marchY);
        if (Math.abs(b.x0 - at.x) > 1e-6 || Math.abs(b.y0 - at.y) > 1e-6 || b.y0 > FLOOR_TOP + 1e-9 || (was.mode !== "slot" && was.mode !== "return"))
          this.fail(next, `beetle ${b.id} picked to dive from ${was.mode} at (${b.x0.toFixed(1)}, ${b.y0.toFixed(1)}), its slot at (${at.x.toFixed(1)}, ${at.y.toFixed(1)})`);
        if (path) {
          this.picked.set(path, (this.picked.get(path) ?? 0) + 1);
          this.home.delete(b.id);
        }
      }
    }
  }
  private fail(s: PatrolState, what: string) {
    if (this.problems.length < 40) this.problems.push(`wave ${s.wave} tick ${s.tick}: ${what}`);
  }
}

/** A point in a round where Pause is tried: the play tick, and for a beat how many of its ticks have run. */
export type PausePoint = { name: string; tick: number; beat: number };
/** Everything but how the round is held: the carried fraction of a tick resets when the round is paused. */
const settledState = (s: PatrolState) => JSON.stringify({ ...s, carry: 0 });

/**
 * Pause proof: play saved inputs once straight through, and once with Pause, a moment paused, resume,
 * "Tap to continue" and its 3, 2, 1 count at `at`; both must end identically.
 */
export function pauseProblems(engine: BotEngine, start: PatrolState, inputs: readonly BotInput[], at: PausePoint, until: (s: PatrolState) => boolean): string[] {
  const straight = replayInputs(engine, start, inputs, { until });
  let s = start,
    i = 0,
    paused = false,
    beatTicks = 0;
  const step = () => (s = engine.step(s, { type: "tick" }, 1 / TICKS_PER_SECOND));
  for (let guard = 0; guard < TICKS_PER_SECOND * 60 * 20 && !TERMINAL.includes(s.phase) && !until(s); guard++) {
    while (i < inputs.length && inputs[i][0] === s.tick && !beatOf(s)) s = engine.reduce(s, inputs[i++][1]);
    if (!paused && s.tick === at.tick && (at.beat === 0 ? !beatOf(s) : beatOf(s) !== null && beatTicks === at.beat)) {
      paused = true;
      const before = s,
        beat = beatOf(s);
      s = engine.reduce(s, { type: "pause" });
      const held = s;
      // Time paused changes nothing, a beat's included.
      for (let k = 0; k < 90; k++) step();
      if (settledState(s) !== settledState(held)) return [`${at.name}: time ran while paused at tick ${at.tick}`];
      s = engine.reduce(s, { type: "resume" });
      // A beat finishes at once; active play waits for "Tap to continue"; a break or breather simply goes on.
      const want = beat ? "its end" : before.stage === "entry" || before.stage === "fight" ? "ready" : "play";
      if (beat ? !TERMINAL.includes(s.phase) : s.phase !== want) return [`${at.name}: resumed to ${s.phase}, not ${want}`];
      if (s.phase === "ready") {
        s = engine.reduce(s, { type: "down", id: 2, x: 180 });
        while (s.phase === "count") step();
      }
      if (!beat && settledState(s) !== settledState(before)) return [`${at.name}: Pause and resume changed the round at tick ${at.tick}`];
      continue;
    }
    if (beatOf(s)) beatTicks++;
    step();
  }
  if (!paused) return [`${at.name}: never reached tick ${at.tick}`];
  return settledState(s) === settledState(straight) ? [] : [`${at.name}: paused at tick ${at.tick}, the round ended differently`];
}

/** The first moments of each kind in a replayed round where nothing is held, so Pause takes nothing away. */
export function pausePoints(engine: BotEngine, start: PatrolState, inputs: readonly BotInput[], until: (s: PatrolState) => boolean): PausePoint[] {
  const found = new Map<string, PausePoint>();
  let beat = 0;
  replayInputs(engine, start, inputs, {
    until,
    onState: (s, prev) => {
      if (s.tick === prev.tick && !beatOf(s)) return;
      const add = (name: string, b = 0) => {
        if (!found.has(name)) found.set(name, { name, tick: s.tick, beat: b });
      };
      const b = beatOf(s);
      if (b) {
        beat++;
        if (beat > 2) add(b === "clearing" ? "mid-clear-beat" : "mid-ending-beat", beat - 1);
        return;
      }
      beat = 0;
      if (s.phase !== "play" || s.finger || s.target !== null || s.buffered) return;
      if (s.stage === "entry" && s.entry > 30) add("mid-entry");
      if (s.stage === "fight" && s.burst > 600) add("mid-wave");
      if (s.stage === "fight" && s.beetles.some((x) => x.mode === "tele" && x.left < x.total - 10)) add("mid-dive-telegraph");
      if (s.stage === "fight" && s.beetles.some((x) => x.mode === "dive" && x.y > x.y0 + 40)) add("mid-dive");
      if (s.stage === "breather" && s.wait < BREATHER_TICKS - 30) add("mid-breather");
      if (s.stage === "break" && s.wait < 500) add("mid-wave-break");
    },
  });
  return [...found.values()];
}

/** What a Helper switch must do, checked across the switch and the tick after it (spec: "Helper mid-round"). */
export function helperSwitchProblems(before: PatrolState, after: PatrolState, next: PatrolState | null, course: Course, value: boolean): string[] {
  const out: string[] = [];
  if (beatOf(before)) {
    // A beat's result is fixed: Helper changes nothing until the next round.
    if (JSON.stringify(after) !== JSON.stringify(before)) out.push("Helper changed a round in its beat");
    return out;
  }
  if (after.lives.hit !== before.lives.hit) out.push(`hits ${before.lives.hit} became ${after.lives.hit}`);
  if (after.lives.maxHearts !== (value ? 5 : 3)) out.push(`${after.lives.maxHearts} hearts with Helper ${value ? "on" : "off"}`);
  if (after.lives.hearts !== Math.max(0, after.lives.maxHearts - after.lives.hit)) out.push("hearts don't match the hits taken");
  if (!after.helped) out.push("helped did not latch");
  if (after.helper !== value) out.push(`Helper is ${after.helper ? "on" : "off"} after switching it ${value ? "on" : "off"}`);
  if (!value && before.lives.hit >= 3) {
    // Off past three hits: the 1.0 s ending beat, with falling bubbles gone and Twin Toss over.
    if (beatOf(after) !== "ending" || after.end !== "helper") out.push(`Helper off after ${before.lives.hit} hits left the round ${after.phase}`);
    if (after.bubbles.length || after.twin !== 0) out.push("power-ups outlived the ending beat");
    if (after.phase === "ending" && after.beat !== END_BEAT_TICKS) out.push("the ending beat is not 1.0 s");
    return out;
  }
  if (!next || next.tick !== after.tick + 1 || next.wave !== after.wave) return out;
  const wave = course.wave(after.wave);
  for (const b of after.beetles) {
    const n = next.beetles.find((x) => x.id === b.id);
    if (!n) continue;
    // A telegraph keeps its own length and runs one tick: it never snaps into a dive.
    if (b.mode === "tele" && b.left > 1 && (n.mode !== "tele" || n.left !== b.left - 1 || n.total !== b.total)) out.push(`telegraph of beetle ${b.id} jumped`);
    if (b.mode === "dive" && n.mode === "dive" && wave.dives && Math.abs(n.y - b.y - diveStep(wave.dives.speed, value)) > 1e-9) out.push(`dive of beetle ${b.id} not at the new speed`);
  }
  if (after.stage === "fight" && next.stage === "fight" && next.marchDir === after.marchDir) {
    const moved = Math.abs(next.marchX - after.marchX);
    if (Math.abs(moved - swayStep(wave.sway, value)) > 1e-9 && moved > 1e-12) out.push("sway not at the new speed on the next tick");
  }
  return out;
}

/**
 * The bot plays from `start`, switching Helper to `value` at the first state `at` accepts, then plays on.
 * Returns the problems the switch shows and the round's end.
 */
export function helperRun(
  engine: BotEngine,
  course: Course,
  start: PatrolState,
  value: boolean,
  at: (s: PatrolState) => boolean,
  opts: BotOptions = {},
): { problems: string[]; switched: PatrolState | null; next: PatrolState | null; state: PatrolState } {
  let switched: PatrolState | null = null,
    before: PatrolState | null = null,
    next: PatrolState | null = null;
  const problems: string[] = [];
  const run = botPlay(engine, course, start, {
    ...opts,
    extra: (s) => {
      if (switched || !at(s)) return [];
      before = s;
      return [{ type: "helper", value }];
    },
    onState: (s, prev) => {
      if (before && prev === before && !switched) switched = s;
      else if (switched && !next && s.tick === switched.tick + 1) {
        next = s;
        problems.push(...helperSwitchProblems(before!, switched, s, course, value));
      }
      opts.onState?.(s, prev);
    },
  });
  if (switched && !next) problems.push(...helperSwitchProblems(before!, switched, null, course, value));
  if (!switched) problems.push("Helper was never switched");
  return { problems, switched, next, state: run.state };
}

/*
 * Worlds 2 to 6 (spec: "What makes each world different", "Power-ups", "Formations"). The spec's numbers,
 * written out here rather than read from levels.ts.
 */
/** Waves of beetles before any Crown wave, World 1 to World 6 (index 0 is World 1). */
const SPEC_WAVES = [1, 2, 3, 3, 3, 4];
const worldNo = (id: LevelId) => Number(worldOf(id).slice(1));
/** 0 for W1-1 up to 47 for W6-8. */
export const specStep = (id: LevelId) => (worldNo(id) - 1) * 8 + levelNumber(id) - 1;
/** Sway: 32.0 u/s at W1-1, 0.5 u/s more each level, 55.5 at W6-8. */
export const specSway = (step: number) => 32 + 0.5 * step;
/** Dives, over the 40 diving levels W2-1 (step 8) to W6-8 (step 47): every 3.80 s down to 1.40 s, at 130.0 up to 195.0 u/s. */
export const specEvery = (step: number) => 3.8 - (2.4 * (step - 8)) / 39;
export const specDiveSpeed = (step: number) => 130 + (65 * (step - 8)) / 39;
/** Most divers at once: none in World 1, one in World 2 and W3-1..4, two from W3-5, three from W5-5. */
export function specDivers(id: LevelId): number {
  const world = worldNo(id),
    late = levelNumber(id) >= 5;
  return world === 1 ? 0 : world === 2 ? 1 : world === 3 ? (late ? 2 : 1) : world === 4 ? 2 : world === 5 ? (late ? 3 : 2) : 3;
}
/** The third star's aim: 55% in World 1, 2.5% more each world, 67.5% in World 6. */
export const specAim = (id: LevelId) => 55 + 2.5 * (worldNo(id) - 1);
/** One leaf shield missing from the start in Worlds 5 and 6, rotating 0, 1, 2 through the levels. */
export const specGap = (id: LevelId) => (worldNo(id) >= 5 ? (levelNumber(id) - 1) % 3 : -1);
/**
 * Which netted beetle of wave `w` drops the wave's one bubble, or null: none in World 1 or in a level's
 * last wave; W2-1's Wave 1 on its first net; every other wave on its third.
 */
export function specDrop(id: LevelId, w: number, waves: number): number | null {
  if (worldNo(id) === 1 || w >= waves) return null;
  return id === "w2-1" && w === 1 ? 1 : 3;
}
/** Armored beetles in each nine-beetle wave: two from World 3 on, none before. */
const specArmored = (id: LevelId) => (worldNo(id) >= 3 ? 2 : 0);

/**
 * Watches a level round tick by tick: a bubble drops only in a wave the spec lets drop, on the net it names,
 * of the kind the shields call for, at most once a wave, and every such wave netted in full dropped one; the
 * gap shield is never mended; settled beetles never overlap or sit below y = 208.
 */
export class LevelWatch {
  readonly problems: string[] = [];
  /** Bubbles dropped in each wave. */
  readonly drops = new Map<number, number>();
  constructor(
    private readonly course: Course,
    private readonly id: LevelId,
  ) {}

  private fail(s: PatrolState, what: string) {
    if (this.problems.length < 40) this.problems.push(`wave ${s.wave} tick ${s.tick}: ${what}`);
  }
  private planned(w: number) {
    return specDrop(this.id, w, this.course.waves ?? Infinity);
  }
  /** A wave netted in full with beetles enough for its planned net dropped exactly one bubble. */
  private closeWave(s: PatrolState, w: number) {
    const at = this.planned(w),
      dropped = this.drops.get(w) ?? 0;
    if (at !== null && this.course.wave(w).slots.length >= at && dropped !== 1) this.fail(s, `wave ${w} dropped ${dropped} bubbles`);
  }

  see(next: PatrolState, prev: PatrolState) {
    if (next.tick === prev.tick && next.wave === prev.wave) return;
    const gap = this.course.shieldGap;
    if (gap >= 0 && next.shields[gap] !== 0 && prev.shields[gap] === 0) this.fail(next, `the missing shield ${gap} was mended`);
    if (next.wave !== prev.wave) this.closeWave(next, prev.wave);
    const wave = this.course.wave(next.wave),
      netted = (s: PatrolState) => wave.slots.length - s.beetles.filter(living).length;
    for (const b of freshBubbles(next, prev)) {
      const at = this.planned(b.wave),
        count = (this.drops.get(b.wave) ?? 0) + 1;
      this.drops.set(b.wave, count);
      if (at === null) this.fail(next, `a bubble in wave ${b.wave}, which drops none`);
      // A Twin Toss pair can net two beetles in one tick, so the planned net only has to fall within this tick.
      else if (!(netted(prev) < at && netted(next) >= at)) this.fail(next, `a bubble on net ${netted(next)}, not net ${at}`);
      if (count > 1) this.fail(next, `a second bubble in wave ${b.wave}`);
      const worn = prev.shields.some((n, i) => i !== gap && n < SHIELD_BUMPS);
      if (b.kind !== (worn ? "repair" : "twin")) this.fail(next, `a ${b.kind} bubble with shields ${prev.shields.join(",")}`);
    }
    for (const what of settledProblems(wave, next)) this.fail(next, what);
  }
  /** The checks that need the round's end: the last wave's drops. */
  finish(s: PatrolState): string[] {
    if (s.phase === "cleared") this.closeWave(s, s.wave);
    return [...this.problems];
  }
}

/** Settled beetles never overlap one another, and none sits lower than y = 208. */
export function settledProblems(wave: PatrolWave, s: Pick<PatrolState, "beetles">): string[] {
  const out: string[] = [],
    settled = s.beetles.filter((b) => b.mode === "slot").map((b) => ({ x: b.x, y: b.y, rx: rxOf(wave.slots[b.id].kind), ry: ryOf(wave.slots[b.id].kind), id: b.id }));
  for (let i = 0; i < settled.length; i++) {
    if (settled[i].y > SPEC.floorTop + 1e-9) out.push(`beetle ${settled[i].id} settled at y ${settled[i].y.toFixed(2)}`);
    for (let j = i + 1; j < settled.length; j++) if (overlap(settled[i], settled[j])) out.push(`beetles ${settled[i].id} and ${settled[j].id} overlap`);
  }
  return out;
}

/**
 * A wave's settled shape over a whole breath, at the start height and stepped down to its floor (with
 * every beetle, and with only its top row left): no two beetles overlap, none sits below y = 208, every
 * edge stays inside the playfield at either end of the sway, and none pokes above its top.
 */
const shapes = new WeakMap<PatrolWave, string[]>();
export function geometryProblems(wave: PatrolWave): string[] {
  const known = shapes.get(wave);
  if (known) return known;
  const out = new Set<string>(),
    all = wave.slots.map((_, i) => i),
    top = all.filter((i) => wave.slots[i].row === 0);
  for (const ids of [all, top]) {
    if (!ids.length) continue;
    const [lo, hi] = swayBounds(wave, ids),
      cap = marchCap(wave, ids);
    if (lo > 1e-9 || hi < -1e-9) out.add("no room to sway");
    for (let form = 0; form < BREATH_TICKS; form += 3)
      for (const my of [0, cap]) {
        const at = ids.map((i) => ({ ...slotAt(wave, wave.slots[i], form, 0, my), rx: rxOf(wave.slots[i].kind), ry: ryOf(wave.slots[i].kind), id: i }));
        for (let a = 0; a < at.length; a++) {
          if (at[a].y > SPEC.floorTop + 1e-9) out.add(`beetle ${at[a].id} below y 208`);
          if (at[a].y - at[a].ry <= 0) out.add(`beetle ${at[a].id} above the playfield`);
          if (at[a].x + lo - at[a].rx < EDGE_LO - 1e-9 || at[a].x + hi + at[a].rx > EDGE_HI + 1e-9) out.add(`beetle ${at[a].id} past the edge`);
          for (let b = a + 1; b < at.length; b++) if (overlap(at[a], at[b])) out.add(`beetles ${at[a].id} and ${at[b].id} overlap`);
        }
      }
  }
  shapes.set(wave, [...out]);
  return [...out];
}

/** A level's speeds as measured from its course, for the curve checks. */
export type CurveRow = { id: LevelId; sway: number; every: number | null; speed: number | null; divers: number };
/**
 * Across the 48 levels in order: sway rises strictly, dives come strictly sooner and fall strictly faster
 * from W2-1, most divers at once never drops, and beetles fly strictly slower than the old 2D game's on every
 * level ("today" in the problem lines, read from retired.ts).
 */
export function curveProblems(rows: readonly CurveRow[]): string[] {
  const out: string[] = [];
  rows.forEach((r, i) => {
    const today = retiredLevel(r.id),
      before = rows[i - 1];
    if (!(r.sway < today.speed)) out.push(`${r.id}: sway ${r.sway} u/s, not slower than today's ${today.speed}`);
    if (r.speed !== null && !(r.speed < today.diveSpeed)) out.push(`${r.id}: dives at ${r.speed} u/s, not slower than today's ${today.diveSpeed}`);
    if (!before) return;
    if (!(r.sway > before.sway)) out.push(`${r.id}: sway ${r.sway} u/s, not above ${before.id}'s ${before.sway}`);
    if (r.divers < before.divers) out.push(`${r.id}: ${r.divers} divers at once, fewer than ${before.id}'s ${before.divers}`);
    if (r.every !== null && before.every !== null && !(r.every < before.every)) out.push(`${r.id}: dives every ${r.every} s, not sooner than ${before.id}'s ${before.every}`);
    if (r.speed !== null && before.speed !== null && !(r.speed > before.speed)) out.push(`${r.id}: dives at ${r.speed} u/s, not faster than ${before.id}'s ${before.speed}`);
    if (r.every === null && before.every !== null) out.push(`${r.id}: no dives after ${before.id}'s`);
  });
  return out;
}

const sameRow = (slots: readonly Slot[], test: (a: Slot, b: Slot) => boolean) =>
  slots.every((a) => slots.every((b) => a === b || a.row !== b.row || Math.abs(a.col) === Math.abs(b.col) || test(a, b)));
const liftOf = (s: Slot) => s.lift ?? 0;
/** An arch: in each row, a column nearer the middle stands higher. */
export const isArch = (slots: readonly Slot[]) => slots.some((s) => liftOf(s) > 0) && sameRow(slots, (a, b) => Math.abs(a.col) < Math.abs(b.col) === liftOf(a) > liftOf(b));
/** A V: in each row, a column further out stands higher, so the rows point down to the middle. */
export const isV = (slots: readonly Slot[]) => slots.some((s) => liftOf(s) > 0) && sameRow(slots, (a, b) => Math.abs(a.col) > Math.abs(b.col) === liftOf(a) > liftOf(b));
const placesOf = (slots: readonly Slot[]) =>
  slots
    .map((s) => `${s.row}:${s.col}${s.kind === "crown" ? "c" : ""}`)
    .sort()
    .join(" ");
/** Twin wings: a full top row with its middle beetle as the body, and two beetles under each side, none under the body. */
export const isWings = (slots: readonly Slot[]) => slots.every((s) => !liftOf(s)) && placesOf(slots) === placesOf([-2, -1, 0, 1, 2, -2, -1, 1, 2].map((col, i) => ({ col, row: i < 5 ? 0 : 1, kind: "beetle" }) as Slot));
/** W6-8's diamond escort: two escorts above the Crown, two either side of it and two below, on the Crown spacing. */
export const isDiamond = (wave: PatrolWave) =>
  wave.formation === "crown" &&
  placesOf(wave.slots) === "0:-1 0:1 1:-1 1:-2 1:0c 1:1 1:2 2:-1 2:1" &&
  wave.slots.filter((s) => s.kind === "armored").length === 2;
/** What a wave looks like, to tell two waves' shapes apart. */
const shapeOf = (slots: readonly Slot[]) =>
  slots
    .map((s) => `${s.row}:${s.col}:${liftOf(s)}`)
    .sort()
    .join(" ");

/** A level and the course it plays on a seed. */
export type LevelEntry = { level: PatrolLevel; course: (seed: number) => Course };
const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
/**
 * Every world rule, checked on the 48 levels as given (spec: "What makes each world different",
 * "Power-ups", "Formations"). Levels keep the names, wave counts, beetles, armor and nets of the game as it
 * shipped in 3.0 ("today" in the problem lines, read from retired.ts); speeds,
 * dives, aim and shield gaps follow the spec's ladders; each world shows its own idea; every wave's
 * shape fits; and the curves across all 48 levels rise as the spec says.
 */
export function worldProblems(entries: readonly LevelEntry[], seed = 1): string[] {
  const out: string[] = [],
    rows: CurveRow[] = [],
    want = Array.from({ length: 48 }, (_, i) => `w${Math.floor(i / 8) + 1}-${(i % 8) + 1}`);
  if (entries.map((e) => e.level.id).join() !== want.join()) out.push("the levels are not W1-1 to W6-8 in order");
  for (const { level: l, course: courseOf } of entries) {
    const id = l.id,
      world = worldNo(id),
      today = retiredLevel(id),
      step = specStep(id),
      course = courseOf(seed),
      mine = new Set<string>(),
      add = (what: string) => mine.add(what);
    if (l.step !== step) add(`${id}: step ${l.step}, spec ${step}`);
    if (l.name !== today.name) add(`${id}: named ${l.name}, today ${today.name}`);
    if (l.waves !== today.waves || course.waves !== l.waves) add(`${id}: ${course.waves} waves, today ${today.waves}`);
    // Every -8 level before W6-8 adds a Crown wave on its own; W6-8 folds the Crown into its last wave.
    const specWaves = SPEC_WAVES[world - 1] + (l.index === 8 && world < 6 ? 1 : 0);
    if (course.waves !== specWaves) add(`${id}: ${course.waves} waves, spec ${specWaves}`);
    if (l.aim !== specAim(id)) add(`${id}: aim ${l.aim}%, spec ${specAim(id)}%`);
    if (l.shieldGap !== specGap(id) || course.shieldGap !== specGap(id)) add(`${id}: shield gap ${course.shieldGap}, spec ${specGap(id)}`);
    const waves = Array.from({ length: course.waves ?? 0 }, (_, i) => course.wave(i + 1)),
      work = today,
      beetles = waves.reduce((n, w) => n + w.slots.length, 0),
      armor = waves.reduce((n, w) => n + w.slots.filter((s) => s.kind === "armored").length, 0),
      nets = waves.reduce((n, w) => n + w.slots.reduce((k, s) => k + hpOf(s.kind), 0), 0);
    if (beetles !== work.beetles || armor !== work.armorHits || nets !== work.nets)
      add(`${id}: ${beetles} beetles, ${armor} armor, ${nets} nets; today ${work.beetles}, ${work.armorHits}, ${work.nets}`);
    const shapes = new Map<string, number>();
    waves.forEach((wave, i) => {
      const w = i + 1,
        last = w === waves.length,
        d = wave.dives;
      if (!near(wave.sway, specSway(step))) add(`${id}: sway ${wave.sway} u/s, spec ${specSway(step)}`);
      if (wave.stepDown < 10 || wave.stepDown > 14) add(`${id}: step-down ${wave.stepDown} u`);
      if (specDivers(id) === 0 ? d !== null : !d) add(`${id}: ${d ? "dives" : "no dives"}, spec ${specDivers(id)} divers at once`);
      if (d && specDivers(id)) {
        if (!near(d.every, specEvery(step))) add(`${id}: dives every ${d.every} s, spec ${specEvery(step)}`);
        if (!near(d.speed, specDiveSpeed(step))) add(`${id}: dives at ${d.speed} u/s, spec ${specDiveSpeed(step)}`);
        if (d.max !== specDivers(id)) add(`${id}: at most ${d.max} divers at once, spec ${specDivers(id)}`);
        if (d.aimed !== (world >= 4)) add(`${id}: dives ${d.aimed ? "aimed at the Islander" : "on S-curves"}, spec ${world >= 4 ? "aimed" : "S-curves"}`);
      }
      const drop = dropOf(course, w),
        plan = specDrop(id, w, waves.length);
      if (drop !== plan) add(`${id} wave ${w}: drops on net ${drop ?? "none"}, spec ${plan ?? "none"}`);
      const crowns = wave.slots.filter((s) => s.kind === "crown").length;
      if (l.index === 8 && last) {
        if (world === 6 ? !isDiamond(wave) : wave.formation !== "crown" || wave.slots.length !== 1 || crowns !== 1) add(`${id} wave ${w}: not ${world === 6 ? "the diamond escort" : "a Crown on its own"}`);
      } else {
        if (crowns || wave.formation !== "standard") add(`${id} wave ${w}: a Crown wave`);
        const shown = shapeOf(wave.slots),
          armored = wave.slots.filter((s) => s.kind === "armored").length;
        if (world >= 2) {
          if (wave.slots.some((s) => s.row > 1)) add(`${id} wave ${w}: a third row`);
          if (armored !== specArmored(id)) add(`${id} wave ${w}: ${armored} armored, spec ${specArmored(id)}`);
        }
        if (world === 1 && wave.slots.some((s) => liftOf(s) !== 0)) add(`${id} wave ${w}: not classic rows`);
        if (world === 2 && !isArch(wave.slots)) add(`${id} wave ${w}: not a staggered arch`);
        if (world === 3 && !isV(wave.slots)) add(`${id} wave ${w}: not a V`);
        if (world === 4 && !isWings(wave.slots)) add(`${id} wave ${w}: not twin wings`);
        if (world === 4 && (wave.entry.from !== "side" || wave.entry.sides !== "both")) add(`${id} wave ${w}: twin wings not flying in from both sides`);
        if (world === 6 && shapes.has(shown)) add(`${id}: waves ${shapes.get(shown)} and ${w} share a shape`);
        shapes.set(shown, w);
      }
      for (const what of geometryProblems(wave)) add(`${id} wave ${w}: ${what}`);
    });
    const first = waves[0];
    rows.push({ id, sway: first?.sway ?? 0, every: first?.dives?.every ?? null, speed: first?.dives?.speed ?? null, divers: first?.dives?.max ?? 0 });
    out.push(...mine);
  }
  return [...out, ...curveProblems(rows)];
}

/** Where W2-1's guaranteed bubble went: caught (in which wave and stage), glided home in the clear beat, or lost. */
export type DropFate = {
  fate: "caught" | "glide" | "lost" | "none";
  wave: number;
  stage: string;
  seconds: number;
  /** Shots, landed volleys and aim as the clear beat began, and at the round's end. */
  shots: number;
  landed: number;
  aim: number;
  endShots: number;
  endLanded: number;
  endAim: number;
  cleared: boolean;
};
export const fateText = (f: DropFate) =>
  f.fate === "caught" ? `caught in wave ${f.wave} ${f.stage} at ${f.seconds.toFixed(2)} s` : f.fate === "glide" ? `glides home in the clear beat at ${f.seconds.toFixed(2)} s` : f.fate;
/**
 * The bot plays W2-1 at `pace` and follows Wave 1's bubble (spec: "W2-1 Wave 1 fixed drop", pending the
 * timing rule in spec-approval-palm-patrol-2): it must reach the child at every pace, caught wherever it
 * reaches them or gliding home in the clear beat, never lost, with shots and aim unchanged by the beat.
 */
export function w21Drop(level: PatrolLevel, seed: number, helper: boolean, pace: number, opts: BotOptions = {}): DropFate {
  const course = courseFor(level, seed),
    f: DropFate = { fate: "none", wave: 0, stage: "", seconds: 0, shots: 0, landed: 0, aim: 0, endShots: 0, endLanded: 0, endAim: 0, cleared: false };
  let mine: Bubble | null = null;
  const run = botPlay(engineOf(course), course, createPatrolIn(course, level, seed, helper), {
    ...opts,
    pace,
    onState: (s, prev) => {
      if (!mine && f.fate === "none") mine = freshBubbles(s, prev).find((b) => b.wave === 1) ?? null;
      else if (mine && f.fate === "none") {
        const now = s.bubbles.find((b) => b.wave === 1 && b.kind === mine!.kind);
        if (s.phase === "clearing" && now) Object.assign(f, { fate: "glide", wave: s.wave, stage: "clear beat", seconds: s.tick / TICKS_PER_SECOND, shots: s.shots, landed: s.landed, aim: patrolAim(s) });
        else if (!now && s.tick > prev.tick) {
          // Gone inside the catch band while play goes on: the Islander caught it. Gone anywhere else, or at the end of play, it is lost.
          const y = mine.y + BUBBLE_STEP,
            caught = s.phase === "play" && y >= CATCH_TOP && y <= CATCH_BOTTOM;
          Object.assign(f, { fate: caught ? "caught" : "lost", wave: s.wave, stage: s.stage, seconds: s.tick / TICKS_PER_SECOND });
        } else if (now) mine = now;
      }
      opts.onState?.(s, prev);
    },
  });
  return { ...f, endShots: run.state.shots, endLanded: run.state.landed, endAim: patrolAim(run.state), cleared: run.state.phase === "cleared" };
}
/**
 * The promise for one run: the bubble is caught during play or glides home in the clear beat, never fading or
 * cut off, and the level clears. A Twin Toss caught in play may change shots and aim; across the clear beat
 * shots, landed volleys and aim stay as they were.
 */
export function dropFateProblems(f: DropFate): string[] {
  const out: string[] = [];
  if (f.fate === "none") out.push("no bubble dropped in Wave 1");
  if (f.fate === "lost") out.push(`the bubble was lost in wave ${f.wave} ${f.stage}`);
  if (f.fate === "glide" && (f.endShots !== f.shots || f.endLanded !== f.landed || f.endAim !== f.aim))
    out.push(`the clear beat changed shots ${f.shots} → ${f.endShots}, landed ${f.landed} → ${f.endLanded} or aim ${f.aim} → ${f.endAim}`);
  if (!f.cleared) out.push("the level was not cleared");
  return out;
}
/** Across the eight runs (four paces, Helper off and on): every run keeps the promise, at least one catches in play and at least one glides. */
export function dropSetProblems(fates: readonly DropFate[]): string[] {
  const out = fates.flatMap((f, i) => dropFateProblems(f).map((p) => `run ${i + 1}: ${p}`));
  if (!fates.some((f) => f.fate === "caught")) out.push("no run caught the bubble in play");
  if (!fates.some((f) => f.fate === "glide")) out.push("no run saw the bubble glide home in the clear beat");
  return out;
}
