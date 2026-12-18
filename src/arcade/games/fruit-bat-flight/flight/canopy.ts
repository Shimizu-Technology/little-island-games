/**
 * Number Canopy as pure rules (spec-fruit-bat: Number Canopy, Pausing, Controls and access, "Writes
 * that can't happen"; issue #194). Seam: create, step, reduce, result, validate, as the flight's own
 * (engine.ts). No clock, no Math.random: time comes in through `step` in whole ticks of 1/240 s, so
 * how the caller cuts time never changes the round.
 *
 * The glider holds its height. For each question it drifts up to three rings, one above another, and
 * hovers until the child chooses. It moves to the chosen ring's height, waits 1.2 s, then flies
 * through. A right ring scores 1 and the glider glides back to the middle on the way to the next
 * question; a wrong ring pops gently, the glider drifts back, and the same question returns with the
 * same three numbers in the same places. There are no hearts, trees, fruit, wind or timer.
 *
 * The eight levels keep today's names, sums, number of questions and skills: the questions are drawn
 * from the round's seed exactly as today's 2D flight draws its gates (scrolling/content.ts, mathGate).
 */
import { flightLevel as oldLevel, mathGate, type MathGate } from "../../scrolling/content";
import { nextRandom, validLevelId, type ArcadeEngine, type ArcadeLevel, type LevelId } from "../../../types";
import { HELPER_PACE, MAX_SCORE, MAX_STEP_SECONDS, TICK_SLACK, TICKS_PER_SECOND } from "./tuning";

/** 0 is the top ring, 1 the middle, 2 the bottom: today's places for a question's three numbers. */
export type RingIndex = 0 | 1 | 2;
export const RINGS: readonly RingIndex[] = [0, 1, 2];
/** Ring centres (H), top to bottom: today's three heights. */
export const RING_Y: readonly [number, number, number] = [0.76, 0.5, 0.24];
/** Every question starts here, and the glider glides back here after each ring. */
export const MID_Y = RING_Y[1];
/** A ring's outer radius (H); the rings are 0.26 H apart, so they never touch. */
export const RING_RADIUS = 0.1;

/** Along the flight (H): the drift up to the rings, the hover in front of them, and past them. */
export const DRIFT = 0.45;
export const GAP = 0.32;
export const AFTER = 0.3;
export const SPACING = DRIFT + GAP + AFTER;
/** A wrong ring pops when the glider reaches it, this far before its middle. */
export const POP = 0.08;
/** Forward speeds (H/s), Helper off. Helper drifts more slowly, as today. */
export const DRIFT_SPEED = 0.25;
export const THROUGH_SPEED = 0.4;
/** The glider reaches the chosen height in 0.3 s (the spec allows 0.4 s), waits 1.2 s, then flies through. */
export const MOVE_TICKS = Math.round(0.3 * TICKS_PER_SECOND);
export const WAIT_TICKS = Math.round(1.2 * TICKS_PER_SECOND);
/** After a wrong ring, the glider drifts back to the middle in front of the rings. */
export const BACK_TICKS = Math.round(0.9 * TICKS_PER_SECOND);
const DT = 1 / TICKS_PER_SECOND;

export const startX = (q: number) => q * SPACING;
export const hoverX = (q: number) => startX(q) + DRIFT;
export const ringX = (q: number) => hoverX(q) + GAP;
export const endX = (q: number) => ringX(q) + AFTER;
export const popX = (q: number) => ringX(q) - POP;

/** Number Canopy's level: today's id, name and number of questions, with its own words on the card. */
export type CanopyLevel = ArcadeLevel & {
  /** Answers to find. */
  readonly target: number;
  readonly counting: true;
  readonly rulesVersion: 1;
};
export const canopyGoals = (target: number) => [`Find ${target} answers`, "Clear with at most one wrong ring", "No wrong rings"] as const;
function makeLevel(index: number): CanopyLevel {
  const id = `learn-${index}` as LevelId,
    { name, target } = oldLevel(id);
  return { id, world: "learn", index, name, target, goals: canopyGoals(target), counting: true, rulesVersion: 1 };
}
export const canopyLevels: readonly CanopyLevel[] = Array.from({ length: 8 }, (_, i) => makeLevel(i + 1));
export const canopyLevel = (id: LevelId): CanopyLevel | undefined => canopyLevels.find((l) => l.id === id);

/**
 * The round's questions, in the order it asks them: today's 2D flight draws one gate at a time from the
 * seed (a draw for the gate's height, then the sum), and asks them in that order.
 */
export function canopyQuestions(index: number, seed: number, count: number): MathGate[] {
  const out: MathGate[] = [];
  let s = seed >>> 0;
  for (let k = 0; k < count; k++) {
    s = nextRandom(s)[0];
    const next = mathGate(s, index);
    s = next.seed;
    out.push(next.fact);
  }
  return out;
}

/**
 * drift: on the way up to the rings. hover: in front of them, nothing chosen, as long as the child
 * likes. move: to the chosen ring's height. wait: the 1.2 s in front of it. through: flying at it.
 * back: after a wrong ring, drifting back. paused: `back` says what it returns to.
 */
export type CanopyPhase = "drift" | "hover" | "move" | "wait" | "through" | "back" | "paused" | "cleared";
export type CanopyLive = Exclude<CanopyPhase, "paused" | "cleared">;
export type CanopyCue = "ready" | "choose" | "ring-right" | "ring-wrong" | "clear";
export type CanopyState = {
  version: 1;
  level: LevelId;
  seed: number;
  helper: boolean;
  /** Helper was on, or a ring was wrong, at some point this round; it stays set. */
  helped: boolean;
  phase: CanopyPhase;
  back: CanopyLive | null;
  /** Seconds received but not yet simulated, always under one tick. */
  carry: number;
  /** The question asked now, from 0. */
  question: number;
  x: number;
  y: number;
  /** The ring chosen for this question, or null. */
  chosen: RingIndex | null;
  /** The height a move started from; the middle at every other time. */
  from: number;
  /** Ticks into a move, a wait or a drift back; 0 at every other time. */
  clock: number;
  wrong: number;
  /** 1 for each answer. */
  score: number;
  cue: CanopyCue;
  event: number;
};
export type CanopyInput =
  | { type: "tick" }
  /** A tap on a ring, or a screen reader's activation of its button. */
  | { type: "ring"; ring: RingIndex }
  /** A tap anywhere else, Space, Up or W (+1); Down (-1). */
  | { type: "step"; dir: 1 | -1 }
  | { type: "pause" }
  | { type: "resume" }
  | { type: "helper"; value: boolean };
export type CanopyResult = {
  cleared: boolean;
  outcome: "cleared";
  stars: 1 | 2 | 3;
  score: number;
  detail: string;
  facts: { fruit: number };
  helped: boolean;
  end: "cleared";
};

const KEYS = ["version", "level", "seed", "helper", "helped", "phase", "back", "carry", "question", "x", "y", "chosen", "from", "clock", "wrong", "score", "cue", "event"];
const LIVE: readonly CanopyLive[] = ["drift", "hover", "move", "wait", "through", "back"];
const PHASES: readonly CanopyPhase[] = [...LIVE, "paused", "cleared"];
const CUES: readonly CanopyCue[] = ["ready", "choose", "ring-right", "ring-wrong", "clear"];
/** Time moves the round in these phases; a hover waits for the child and does not tick. */
const TICKING: readonly CanopyPhase[] = ["drift", "move", "wait", "through", "back"];
export const canopyTicking = (phase: CanopyPhase) => TICKING.includes(phase);
/** A tap on a ring or anywhere else counts in these; while drifting only a ring counts. */
const CHOOSING: readonly CanopyPhase[] = ["hover", "move", "wait"];

const ease = (u: number) => {
  const t = Math.max(0, Math.min(1, u));
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
const pace = (s: Pick<CanopyState, "helper">) => (s.helper ? HELPER_PACE : 1);
/** The ring the child tapped away from: up one, from the top back to the lowest; Down the other way. Nothing chosen picks the middle. */
export const stepRing = (chosen: RingIndex | null, dir: 1 | -1): RingIndex => (chosen === null ? 1 : (((chosen + (dir === 1 ? 2 : 1)) % 3) as RingIndex));
/** Height while flying past a right ring: holds the ring's, then glides back to the middle. */
const throughY = (to: number, x: number, q: number) => (x <= ringX(q) ? to : lerp(to, MID_Y, ease((x - ringX(q)) / AFTER)));
const moveY = (from: number, to: number, clock: number) => lerp(from, to, ease(clock / MOVE_TICKS));
const backAt = (q: number, to: number, clock: number) => {
  const e = ease(clock / BACK_TICKS);
  return { x: lerp(popX(q), hoverX(q), e), y: lerp(to, MID_Y, e) };
};

type Ctx = { level: CanopyLevel; questions: readonly MathGate[] };
function ctxOf(s: Pick<CanopyState, "level" | "seed">): Ctx {
  const level = canopyLevel(s.level);
  if (!level) throw new Error(`${s.level} is not a Number Canopy level`);
  return { level, questions: canopyQuestions(level.index, s.seed, level.target) };
}
/** Whether `ring` holds the answer to question `q`. */
const rightRing = (ctx: Ctx, q: number, ring: RingIndex) => ctx.questions[q].choices[ring] === ctx.questions[q].answer;
/** Where the answer to question `q` is. */
export const answerRing = (q: MathGate): RingIndex => q.choices.indexOf(q.answer) as RingIndex;

/** Where every cue goes while a caller listens (canopyHearing); null the rest of the time. */
let heard: CanopyCue[] | null = null;
/** Runs `rules` and adds every cue they emit to `into`, in order: a last right ring and the clear come on one tick. */
export function canopyHearing<T>(into: CanopyCue[], rules: () => T): T {
  const was = heard;
  heard = into;
  try {
    return rules();
  } finally {
    heard = was;
  }
}
function emit(s: CanopyState, cue: CanopyCue) {
  s.cue = cue;
  s.event++;
  heard?.push(cue);
}

export function createCanopy(level: CanopyLevel, seed: number, helper = false): CanopyState {
  return {
    version: 1,
    level: level.id,
    seed: seed >>> 0,
    helper,
    helped: helper,
    phase: "drift",
    back: null,
    carry: 0,
    question: 0,
    x: 0,
    y: MID_Y,
    chosen: null,
    from: MID_Y,
    clock: 0,
    wrong: 0,
    score: 0,
    cue: "ready",
    event: 0,
  };
}

/** The glider heads for `ring` from where it is; the 1.2 s wait starts once it is there. */
function settle(s: CanopyState, ring: RingIndex) {
  s.chosen = ring;
  s.clock = 0;
  if (near(s.y, RING_Y[ring])) {
    s.y = RING_Y[ring];
    s.from = MID_Y;
    s.phase = "wait";
  } else {
    s.from = s.y;
    s.phase = "move";
  }
}
/** A ring is chosen in a hover, a move or a wait: the glider heads for it and the 1.2 s wait starts again. */
function choose(s: CanopyState, ring: RingIndex) {
  settle(s, ring);
  emit(s, "choose");
}

function tick(ctx: Ctx, s: CanopyState) {
  const q = s.question;
  switch (s.phase) {
    case "drift":
      s.x = Math.min(hoverX(q), s.x + DRIFT_SPEED * pace(s) * DT);
      if (s.x >= hoverX(q)) {
        s.x = hoverX(q);
        // The glider arrives first; a ring tapped on the way is chosen now.
        if (s.chosen === null) s.phase = "hover";
        else settle(s, s.chosen);
      }
      return;
    case "move":
      s.clock++;
      if (s.clock >= MOVE_TICKS) {
        s.y = RING_Y[s.chosen!];
        s.from = MID_Y;
        s.clock = 0;
        s.phase = "wait";
      } else s.y = moveY(s.from, RING_Y[s.chosen!], s.clock);
      return;
    case "wait":
      s.clock++;
      if (s.clock >= WAIT_TICKS) {
        s.clock = 0;
        s.phase = "through";
      }
      return;
    case "through": {
      const ring = s.chosen!,
        to = RING_Y[ring],
        was = s.x;
      s.x += THROUGH_SPEED * pace(s) * DT;
      if (!rightRing(ctx, q, ring)) {
        if (s.x >= popX(q)) {
          // A gentle pop: no heart, the same question again.
          s.x = popX(q);
          s.wrong++;
          s.helped = true;
          s.phase = "back";
          s.clock = 0;
          emit(s, "ring-wrong");
        }
        return;
      }
      if (was < ringX(q) && s.x >= ringX(q)) {
        s.score = Math.min(MAX_SCORE, s.score + 1);
        emit(s, "ring-right");
        if (s.score >= ctx.level.target) {
          s.y = throughY(to, s.x, q);
          s.phase = "cleared";
          s.carry = 0;
          emit(s, "clear");
          return;
        }
      }
      if (s.x >= endX(q)) {
        s.question = q + 1;
        s.x = startX(q + 1);
        s.y = MID_Y;
        s.chosen = null;
        s.phase = "drift";
      } else s.y = throughY(to, s.x, q);
      return;
    }
    case "back": {
      s.clock++;
      if (s.clock >= BACK_TICKS) {
        s.x = hoverX(q);
        s.y = MID_Y;
        s.chosen = null;
        s.clock = 0;
        s.phase = "hover";
        s.carry = 0;
      } else Object.assign(s, backAt(q, RING_Y[s.chosen!], s.clock));
      return;
    }
    default:
      return;
  }
}

function reduceIn(s: CanopyState, input: CanopyInput): CanopyState {
  if (s.phase === "cleared" || !input || typeof input !== "object") return s;
  switch (input.type) {
    case "ring": {
      const ring = input.ring;
      if (!RINGS.includes(ring)) return s;
      // While drifting up, a ring tap picks it and the glider still arrives first.
      if (s.phase !== "drift" && !CHOOSING.includes(s.phase)) return s;
      const next = { ...s };
      if (s.phase === "drift") {
        next.chosen = ring;
        emit(next, "choose");
      } else choose(next, ring);
      return next;
    }
    case "step": {
      if ((input.dir !== 1 && input.dir !== -1) || !CHOOSING.includes(s.phase)) return s;
      const next = { ...s };
      choose(next, stepRing(s.chosen, input.dir));
      return next;
    }
    case "pause":
      if (s.phase === "paused") return s;
      return { ...s, phase: "paused", back: s.phase, carry: 0 };
    case "resume": {
      // No count: the glider carries on where it was. A wait in front of a ring starts again.
      if (s.phase !== "paused") return s;
      const back = s.back!;
      return { ...s, phase: back, back: null, clock: back === "wait" ? 0 : s.clock };
    }
    case "helper":
      if (typeof input.value !== "boolean" || input.value === s.helper) return s;
      return { ...s, helper: input.value, helped: s.helped || input.value };
    default:
      return s;
  }
}

function stepIn(ctx: Ctx, s: CanopyState, input: CanopyInput, dt: number): CanopyState {
  if (!input || input.type !== "tick") return reduceIn(s, input);
  if (!canopyTicking(s.phase) || !Number.isFinite(dt) || dt <= 0) return s;
  const total = s.carry + Math.min(MAX_STEP_SECONDS, dt),
    ticks = Math.max(0, Math.floor(total * TICKS_PER_SECOND + TICK_SLACK)),
    next: CanopyState = { ...s, carry: total - ticks / TICKS_PER_SECOND };
  for (let i = 0; i < ticks && canopyTicking(next.phase); i++) tick(ctx, next);
  if (!canopyTicking(next.phase)) next.carry = 0;
  return next;
}

export const canopyStars = (s: Pick<CanopyState, "phase" | "wrong">): 0 | 1 | 2 | 3 => (s.phase !== "cleared" ? 0 : s.wrong === 0 ? 3 : s.wrong <= 1 ? 2 : 1);
/** The result line: answers and wrong rings, never hits, fruit or hearts. */
export const canopyDetail = (score: number, wrong: number) => `${score} ${score === 1 ? "answer" : "answers"} · ${wrong} wrong ${wrong === 1 ? "ring" : "rings"}`;
export function canopyResult(s: CanopyState): CanopyResult | null {
  if (s.phase !== "cleared") return null;
  return {
    cleared: true,
    outcome: "cleared",
    stars: canopyStars(s) as 1 | 2 | 3,
    score: s.score,
    detail: canopyDetail(s.score, s.wrong),
    // Today's facts, unchanged: one for each answer. No dare reads Number Canopy's.
    facts: { fruit: s.score },
    helped: s.helped,
    end: "cleared",
  };
}

/** What the board and the scene read; never the rules' internals. */
export type CanopyView = {
  phase: CanopyPhase;
  /** The phase a pause returns to, or the phase itself. */
  under: CanopyPhase;
  x: number;
  y: number;
  question: MathGate;
  /** The question asked, from 0, and how many the level asks. */
  index: number;
  target: number;
  rings: { x: number; numbers: readonly [number, number, number]; heights: readonly [number, number, number] };
  chosen: RingIndex | null;
  /** The ring flown through, and whether it was right: set once the glider reaches it, until the next question. */
  result: { index: RingIndex; right: boolean; seconds: number } | null;
  /** True while a tap anywhere else steps the rings (hover, move, wait). */
  choosing: boolean;
  score: number;
  wrong: number;
  helper: boolean;
  helped: boolean;
};
function viewIn(ctx: Ctx, s: CanopyState): CanopyView {
  const under = s.phase === "paused" ? s.back! : s.phase,
    q = Math.min(s.question, ctx.questions.length - 1),
    fact = ctx.questions[q],
    passed = s.chosen !== null && (under === "through" || under === "cleared") && rightRing(ctx, q, s.chosen) && s.x >= ringX(q);
  return {
    phase: s.phase,
    under,
    x: s.x,
    y: s.y,
    question: fact,
    index: q,
    target: ctx.level.target,
    rings: { x: ringX(q), numbers: fact.choices, heights: RING_Y },
    chosen: s.chosen,
    result: passed ? { index: s.chosen!, right: true, seconds: (s.x - ringX(q)) / THROUGH_SPEED } : under === "back" ? { index: s.chosen!, right: false, seconds: s.clock * DT } : null,
    choosing: CHOOSING.includes(under),
    score: s.score,
    wrong: s.wrong,
    helper: s.helper,
    helped: s.helped,
  };
}

// Validation: refuses anything a real round cannot reach. The questions are rebuilt from the level and seed.
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const exact = (v: unknown, keys: readonly string[]): v is Record<string, unknown> =>
  record(v) && Object.keys(v).length === keys.length && keys.every((k) => Object.prototype.hasOwnProperty.call(v, k));
const integer = (v: unknown, max = MAX_SCORE): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= max;
const num = (v: unknown, lo: number, hi: number): v is number => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;
const ring = (v: unknown): v is RingIndex => v === 0 || v === 1 || v === 2;
const guarded = (check: () => boolean) => {
  try {
    return check();
  } catch {
    return false;
  }
};

function validState(v: unknown): v is CanopyState {
  if (!exact(v, KEYS) || v.version !== 1 || !validLevelId(v.level) || !canopyLevel(v.level) || !integer(v.seed, 0xffffffff)) return false;
  if (typeof v.helper !== "boolean" || typeof v.helped !== "boolean" || !PHASES.includes(v.phase as CanopyPhase) || !CUES.includes(v.cue as CanopyCue)) return false;
  if (!(v.back === null || LIVE.includes(v.back as CanopyLive)) || (v.phase === "paused") !== (v.back !== null)) return false;
  if (!(v.chosen === null || ring(v.chosen)) || ![v.question, v.clock, v.wrong, v.score, v.event].every((n) => integer(n))) return false;
  if (!num(v.carry, -TICK_SLACK / TICKS_PER_SECOND, 1 / TICKS_PER_SECOND) || v.carry >= 1 / TICKS_PER_SECOND) return false;
  if (!num(v.x, 0, MAX_SCORE) || !num(v.y, RING_Y[2], RING_Y[0]) || !num(v.from, RING_Y[2], RING_Y[0])) return false;
  const s = v as CanopyState,
    ctx = ctxOf(s),
    q = s.question,
    under = s.phase === "paused" ? s.back! : s.phase,
    target = ctx.level.target;
  // Helper or any wrong ring marks the round helped for good.
  if ((s.helper || s.wrong > 0) && !s.helped) return false;
  if (q >= target || (s.carry !== 0 && !canopyTicking(s.phase))) return false;
  if (s.clock > 0 && under !== "move" && under !== "wait" && under !== "back") return false;
  if (under !== "move" && s.from !== MID_Y) return false;
  const chosen = s.chosen,
    to = chosen === null ? MID_Y : RING_Y[chosen],
    right = chosen !== null && rightRing(ctx, q, chosen),
    crossed = right && s.x >= ringX(q),
    // A ring chosen and not yet flown through or popped: its choice was heard too.
    pending = chosen !== null && under !== "back" && !crossed;
  // Each answer and each wrong ring was chosen first and heard; the clear was heard too.
  if (s.event < 2 * (s.score + s.wrong) + (pending ? 1 : 0) + (under === "cleared" ? 1 : 0)) return false;
  // One point for each question answered, and for this one once its right ring is flown through.
  if (s.score !== q + ((under === "through" && crossed) || under === "cleared" ? 1 : 0)) return false;
  switch (under) {
    case "drift":
      // On the way up, at the middle: nothing heard since the last answer, unless a ring was tapped.
      // No ring can be flown through before the first question's rings are reached.
      if (s.x < startX(q) || s.x >= hoverX(q) || s.y !== MID_Y || (q === 0 && s.wrong > 0)) return false;
      if (chosen !== null) return s.cue === "choose";
      return q === 0 ? s.cue === "ready" && s.event === 0 : s.cue === "ring-right";
    case "hover":
      return chosen === null && s.x === hoverX(q) && s.y === MID_Y && (s.cue === "ring-wrong" ? s.wrong > 0 : s.cue === "ring-right" ? q > 0 : s.cue === "ready" && q === 0 && s.event === 0);
    case "move":
      return chosen !== null && s.x === hoverX(q) && s.clock < MOVE_TICKS && s.from !== to && near(s.y, moveY(s.from, to, s.clock)) && s.cue === "choose";
    case "wait":
      return chosen !== null && s.x === hoverX(q) && s.clock < WAIT_TICKS && s.y === to && s.cue === "choose";
    case "through":
      if (chosen === null || s.x < hoverX(q) || s.cue !== (crossed ? "ring-right" : "choose")) return false;
      // The last question's right ring clears the level on the tick it is reached: nothing flies on past it.
      if (crossed && q === target - 1) return false;
      return right ? s.x < endX(q) && near(s.y, throughY(to, s.x, q)) : s.x < popX(q) && s.y === to;
    case "back": {
      if (chosen === null || right || s.wrong === 0 || s.clock >= BACK_TICKS || s.cue !== "ring-wrong") return false;
      const at = backAt(q, to, s.clock);
      return near(s.x, at.x) && near(s.y, at.y);
    }
    case "cleared":
      // Cleared on the tick the last right ring was reached.
      return q === target - 1 && right && s.x >= ringX(q) && s.x < ringX(q) + THROUGH_SPEED * DT + 1e-9 && near(s.y, throughY(to, s.x, q)) && s.cue === "clear";
    default:
      return false;
  }
}
export const validCanopy = (v: unknown): v is CanopyState => guarded(() => validState(v));

export const canopyReduce = (s: CanopyState, input: CanopyInput) => reduceIn(s, input);
export const canopyStep = (s: CanopyState, input: CanopyInput, dt: number) => stepIn(ctxOf(s), s, input, dt);
export const canopyView = (s: CanopyState) => viewIn(ctxOf(s), s);
/** The same rules with the round's questions built once: for the board, which calls them every frame. */
export function canopyIn(level: CanopyLevel, seed: number) {
  const ctx: Ctx = { level, questions: canopyQuestions(level.index, seed, level.target) };
  return {
    create: (helper = false) => createCanopy(level, seed, helper),
    step: (s: CanopyState, input: CanopyInput, dt: number) => stepIn(ctx, s, input, dt),
    reduce: (s: CanopyState, input: CanopyInput) => reduceIn(s, input),
    view: (s: CanopyState) => viewIn(ctx, s),
    result: canopyResult,
    validate: validCanopy,
    questions: ctx.questions,
  };
}

export const canopyEngine: ArcadeEngine<CanopyState, CanopyInput, CanopyLevel> = {
  create: (level, seed, helper) => {
    if (level === "endless") throw new Error("Number Canopy has no Endless");
    return createCanopy(level, seed, helper);
  },
  step: canopyStep,
  reduce: canopyReduce,
  result: canopyResult,
  validate: validCanopy,
};
