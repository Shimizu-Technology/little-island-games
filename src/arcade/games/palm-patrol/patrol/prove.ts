/**
 * What it takes to prove a World 1 seed and a long Endless run fair, and the watches that check the
 * Pause, Helper and dive-eligibility rules on the way (spec-palm-patrol: "Planning bot & certification",
 * Testing Decisions 5, 9, 10, 11 and 13). Pure: scripts/arcade/prove-patrol.ts searches and saves the
 * proved pool, and the tests replay what was saved through these same checks.
 *
 * Every number checked here is written from the spec, not read from levels.ts, so a changed table fails
 * the proof instead of passing it. Each watch returns plain problem strings; none means proved.
 *
 * Worlds 2 to 6 (PP1.07) join by adding their levels to the pool: `proveLevelRun` takes any served level,
 * and `levelProblems` already checks hearts, stars and breathers for any of them.
 */
import { palmConfig, type PalmState } from "../engine";
import { botPlay, replayInputs, STEADY_PACE, type BotEngine, type BotInput, type BotOptions, type BotRun } from "./bot";
import { createPatrolIn, patrolIn, patrolStars, type PatrolInput, type PatrolState } from "./engine";
import { diveStep, rxOf, ryOf, slotAt, swayStep } from "./grove";
import { courseFor, type Course, type PatrolLevel } from "./levels";
import { beatOf, BUBBLE_STEP, living, playOver, TERMINAL, type Bubble } from "./state";
import { BREATHER_TICKS, BURST_TICKS, END_BEAT_TICKS, FLOOR_TOP, SHIELD_BUMPS, SHIELD_Y, TICKS_PER_SECOND } from "./tuning";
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

export type LevelProof = BotRun & { ok: boolean; reason: string; stars: number; breathers: number };
/** The bot plays a level seed at the steady pace: it must clear it with 0 hearts lost, 3 stars and no breather. */
export function proveLevelRun(level: PatrolLevel, seed: number, helper: boolean, opts: BotOptions = {}): LevelProof {
  const course = courseFor(level, seed);
  let breathers = 0,
    invalid = "";
  const run = botPlay(engineOf(course), course, createPatrolIn(course, level, seed, helper), {
    pace: STEADY_PACE,
    ...opts,
    onState: (s, prev) => {
      if (s.stage === "breather" && prev.stage !== "breather") breathers++;
      if (!invalid && (s.tick % VALIDATE_EVERY === 0 || TERMINAL.includes(s.phase)) && !valid(s)) invalid = `invalid state at tick ${s.tick}`;
      opts.onState?.(s, prev);
    },
  });
  const problems = [invalid, ...levelProblems(run.state, breathers)].filter(Boolean);
  return { ...run, ok: !problems.length, reason: problems.join("; "), stars: patrolStars(run.state), breathers };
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
 * beetles never overlap; dives and sway are strictly slower than today's on every wave; a wave whose play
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
    // Dive speed and sway, measured, strictly below today's on this wave.
    const today = palmConfig({ level: "endless", wave: w } as PalmState);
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
    const wave = this.course.wave(s.wave),
      settled = s.beetles
        .filter((b) => b.mode === "slot")
        .map((b) => ({ x: b.x, y: b.y, rx: rxOf(wave.slots[b.id].kind), ry: ryOf(wave.slots[b.id].kind), id: b.id }));
    for (let i = 0; i < settled.length; i++) {
      if (settled[i].y > SPEC.floorTop + 1e-9) this.fail(s, `beetle ${settled[i].id} settled at y ${settled[i].y.toFixed(2)}`);
      for (let j = i + 1; j < settled.length; j++) if (overlap(settled[i], settled[j])) this.fail(s, `beetles ${settled[i].id} and ${settled[j].id} overlap`);
    }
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
