/**
 * Test helpers for the patrol engine: a simple pilot that plays like a careful child (it is not the
 * planning bot, which comes in PP1.04), drivers that feed inputs at given ticks with time cut into
 * steps in different ways, and arranged states for rules legal play rarely reaches.
 */
import { createPatrol, patrolEngine, patrolIn, type Beetle, type PatrolInput, type PatrolState } from "../../src/arcade/games/palm-patrol/patrol/engine";
import { diveStep, diveX, slotAt, swayStep } from "../../src/arcade/games/palm-patrol/patrol/grove";
import { courseFor, patrolLevel, rowsLayout, type Course, type PatrolLevel, type PatrolWave } from "../../src/arcade/games/palm-patrol/patrol/levels";
import { patrolView } from "../../src/arcade/games/palm-patrol/patrol/view";
import { HUSK_SPEED, HUSK_START_Y, TICKS_PER_SECOND } from "../../src/arcade/games/palm-patrol/patrol/tuning";

export const tick = { type: "tick" } as const;
export const TICK = 1 / TICKS_PER_SECOND;
export const FRAME = 1 / 60;
export const FINGER = 1;

export type Engine = {
  step: (s: PatrolState, input: PatrolInput, dt: number) => PatrolState;
  reduce: (s: PatrolState, input: PatrolInput) => PatrolState;
  validate: (v: unknown) => v is PatrolState;
  course: (s: PatrolState) => Course;
};
export const real: Engine = {
  step: patrolEngine.step!,
  reduce: patrolEngine.reduce,
  validate: patrolEngine.validate,
  course: (s) => courseFor(s.level === "endless" ? "endless" : patrolLevel(s.level)!, s.seed),
};
export function over(course: Course): Engine & { create: (seed: number, helper?: boolean) => PatrolState } {
  const e = patrolIn(course);
  return { step: e.step, reduce: e.reduce, validate: e.validate, course: () => course, create: e.create };
}
export const W1 = (i: number) => patrolLevel(`w1-${i}`)!;
export const ended = (s: PatrolState) => ["cleared", "over", "stopped"].includes(s.phase);
export const clone = (s: PatrolState): PatrolState => JSON.parse(JSON.stringify(s));

/** Runs whole ticks. */
export function ticks(e: Engine, s: PatrolState, n: number) {
  for (let i = 0; i < n && !ended(s); i++) s = e.step(s, tick, TICK);
  return s;
}

/** A plain wave for arranged tests: rows of standard beetles, dives as given. */
export function plainWave(counts: number[], extra: Partial<PatrolWave> = {}): PatrolWave {
  return { formation: "standard", slots: rowsLayout(counts), entry: { from: "top", sides: "both" }, sway: 40, stepDown: 12, dives: null, drop: null, ...extra };
}

/** Where the pilot wants the Islander, and the beetle it aims for, or null. */
export function aimFor(e: Engine, s: PatrolState): { x: number; id: number } | null {
  const wave = e.course(s).wave(s.wave),
    alive = s.beetles.filter((b) => b.mode !== "net");
  if (!alive.length || (s.stage !== "entry" && s.stage !== "fight")) return null;
  // Nets already on their way to a beetle.
  const coming = (b: Beetle) => s.husks.filter((h) => Math.abs(h.x - b.x) < 22 && h.y > b.y).length;
  const rank = (b: Beetle) => (b.mode === "dive" ? 3000 + b.y : b.mode === "tele" ? 2000 + b.y : b.mode === "return" ? 1000 + b.y : b.y);
  const open = alive.filter((b) => coming(b) < b.hp).sort((a, b) => rank(b) - rank(a) || a.id - b.id);
  const b = open[0];
  if (!b) return null;
  const slot = wave.slots[b.id];
  if (b.mode === "dive") {
    const v = diveStep(wave.dives!.speed, s.helper) * TICKS_PER_SECOND,
      t = (HUSK_START_Y - b.y) / (HUSK_SPEED + v);
    return { x: diveX(b.x0, b.y0, b.slope, b.side, b.y + v * t), id: b.id };
  }
  if (b.mode === "tele") return { x: b.x0, id: b.id };
  if (b.mode === "enter") {
    const at = slotAt(wave, slot, s.form + (s.entryTotal - s.entry), 0, 0);
    return { x: at.x, id: b.id };
  }
  if (b.mode === "slot") {
    const t = (HUSK_START_Y - b.y) / HUSK_SPEED,
      ahead = Math.round(t * TICKS_PER_SECOND),
      at = slotAt(wave, slot, s.form + ahead, s.marchX + s.marchDir * swayStep(wave.sway, s.helper) * ahead, s.marchY);
    return { x: at.x, id: b.id };
  }
  return { x: b.x, id: b.id };
}

export type PilotOptions = {
  maxSeconds?: number;
  /** Seconds between volleys at most this often (a steady pace); default as fast as the toss allows. */
  pace?: number;
  /** Let entering beetles come to their slots first. */
  waitEntry?: boolean;
  onState?: (s: PatrolState) => void;
  /** Recorded inputs with the tick they were given at. */
  record?: { tick: number; input: PatrolInput }[];
  frame?: number;
  /** Slide under a power-up bubble once it is this low (y), to catch it; default never. */
  catchFrom?: number;
};
/** Plays with one finger: holds it down under the beetle it aims for and lifts when nothing lines up. */
export function pilot(e: Engine, s: PatrolState, opts: PilotOptions = {}) {
  const frame = opts.frame ?? FRAME,
    frames = Math.round((opts.maxSeconds ?? 900) / frame);
  let lastShot = -Infinity;
  const give = (input: PatrolInput) => {
    opts.record?.push({ tick: s.tick, input });
    s = e.reduce(s, input);
    opts.onState?.(s);
  };
  for (let f = 0; f < frames && !ended(s); f++) {
    if (s.phase === "ready") give({ type: "down", id: FINGER, x: s.launcher });
    else if (s.phase === "play") {
      const bubble = opts.catchFrom === undefined ? undefined : s.bubbles.find((b) => b.y >= opts.catchFrom!);
      const aim = bubble ? { x: bubble.x, id: -1 } : opts.waitEntry && s.stage === "entry" ? null : aimFor(e, s),
        paced = opts.pace === undefined || s.tick - lastShot >= opts.pace * TICKS_PER_SECOND;
      if (aim && (paced || bubble)) {
        if (!s.finger) give({ type: "down", id: FINGER, x: s.launcher });
        if (s.finger && Math.abs(s.finger.x - aim.x) > 0.5) give({ type: "move", id: FINGER, x: aim.x });
      } else if (s.finger) give({ type: "up", id: FINGER });
    }
    const shots = s.shots;
    s = e.step(s, tick, frame);
    if (s.shots > shots) {
      lastShot = s.tick;
      if (opts.pace !== undefined && s.finger) give({ type: "up", id: FINGER });
    }
    opts.onState?.(s);
  }
  return s;
}

/** Inputs at given ticks, with the time between them cut into steps by `cut`. */
export function replay(e: Engine, s: PatrolState, inputs: readonly { tick: number; input: PatrolInput }[], cut: (seconds: number) => number[], until: number) {
  const running = () => ["play", "count", "clearing", "ending"].includes(s.phase);
  const to = (target: number) => {
    while (s.tick < target && running()) {
      const before = `${s.tick}:${s.count}:${s.beat}`;
      // A beat holds the play clock, so its time is cut the same way as the play left to `target`.
      for (const dt of cut((target - s.tick) / TICKS_PER_SECOND)) s = e.step(s, tick, dt);
      if (`${s.tick}:${s.count}:${s.beat}` === before) break;
    }
  };
  for (const { tick: at, input } of inputs) {
    to(at);
    s = e.reduce(s, input);
  }
  to(until);
  return s;
}
/** Ways to cut time into steps. */
export const cuts: Record<string, (seconds: number) => number[]> = {
  ticks: (t) => Array.from({ length: Math.round(t * TICKS_PER_SECOND) }, () => TICK),
  whole: (t) => [t],
  frames: (t) => {
    const out: number[] = [];
    let left = t;
    while (left > 1e-12) {
      const d = Math.min(FRAME, left);
      out.push(d);
      left -= d;
    }
    return out;
  },
  jitter: (t) => {
    const out: number[] = [];
    let left = t,
      k = 7;
    while (left > 1e-12) {
      k = (k * 48271) % 2147483647;
      const d = Math.min(left, 0.001 + (k / 2147483647) * 0.04);
      out.push(d);
      left -= d;
    }
    return out;
  },
};

export const view = patrolView;
export const start = (l: PatrolLevel | "endless", seed = 1, helper = false) => createPatrol(l, seed, helper);
