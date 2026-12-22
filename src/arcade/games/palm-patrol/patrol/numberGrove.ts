/**
 * Number Grove in 3D as pure rules (spec-palm-patrol: "Number Grove (the learning world)", "Controls and
 * access", "Pausing and Helper mid-round", "Goals, score, saves"). No screen, React or three.js.
 *
 * The eight untimed math levels, learn-1 to learn-8, keep the level ids, names, fact counts and goals they
 * shipped with in 3.0, and draw every fact with the same generator (`palmFactDraw`) and worked hint
 * (`palmWorkedHint`), moved here from the old 2D engine word for word. Three beetles hover at y = 156
 * (x = 72, 180 and 288), each wearing a number. There is no timer, no dive, no heart, no power-up and no
 * breather. The child answers by tapping a beetle (the Islander glides under it in 0.14 s and tosses), or by
 * sliding and pressing as today: each fresh press glides to the finger and tosses once, and a held finger
 * never tosses again. While a husk climbs or bounces back, while the Islander glides, and while a fact is
 * netted or glides in, every press is ignored, so an eager double tap records one answer at most.
 *
 * Time runs in whole ticks of 1/300 s, as the arcade rules do, so a round depends only on its inputs and the
 * total time, never on how a caller cuts that time into frames.
 */
import { nextRandom, type ArcadeLevel, type ArcadeResult, type LevelId } from "../../../types";
import {
  CLEAR_BEAT_TICKS,
  HUSK_RADIUS,
  HUSK_SPEED,
  HUSK_START_Y,
  MAX_SCORE,
  MAX_STEP_SECONDS,
  NET_RISE,
  NET_TICKS,
  RAIL_MAX,
  RAIL_MIN,
  BEETLE_RX,
  BEETLE_RY,
  TICK_SLACK,
  TICKS_PER_SECOND,
  ticksOf,
} from "./tuning";

/** A Number Grove level: its card (id, name, goals) and the number of facts a round asks. */
export type GroveLevel = ArcadeLevel & { readonly world: "learn"; readonly facts: number };

const GROVE_NAMES = ["Little sums", "One more", "Make five", "Take away", "Make ten", "Double up", "Ten and more", "Math grove"];
/** The eight Number Grove levels, learn-1 to learn-8: three facts in levels 1 and 2, four in 3 to 5, five in 6 to 8. */
export const groveLevels: readonly GroveLevel[] = Array.from({ length: 8 }, (_, i) => {
  const index = i + 1, facts = 3 + Math.floor(index / 3);
  return {
    id: `learn-${index}` as LevelId,
    world: "learn" as const,
    index,
    name: GROVE_NAMES[i],
    goals: [`Match ${facts} math facts`, "At most 1 wrong answer", "Every answer right first time"] as const,
    facts,
  };
});
export const groveLevel = (id: LevelId): GroveLevel | null => groveLevels.find((l) => l.id === id) ?? null;
/** The skill a cleared level credits: taking away in levels 4, 7 and 8, adding in the rest (as today). */
export const groveSkill = (index: number) => (index === 4 || index >= 7 ? "num.subtract-within-20" : "num.add-within-20");

/** Where the three beetles hover, left to right, and their height. */
export const SLOT_X = [72, 180, 288] as const;
export const HOVER_Y = 156;
/** A direct tap glides the Islander under the chosen beetle in 0.14 s, then tosses. */
export const GLIDE_TICKS = ticksOf(0.14);
/** A new fact's beetles glide down from above the canopy over 0.5 s. */
export const ENTER_TICKS = ticksOf(0.5);
export const ENTER_FROM_Y = -40;
/** A wrong answer's husk bounces gently back down to the Islander at 320 u/s. */
export const BOUNCE_SPEED = 320;
export const HUSK_STEP = HUSK_SPEED / TICKS_PER_SECOND;
export const BOUNCE_STEP = BOUNCE_SPEED / TICKS_PER_SECOND;
export const NET_STEP = NET_RISE / TICKS_PER_SECOND;
/** A husk meets a beetle once its top reaches the beetle's underside. */
export const MEET_Y = HOVER_Y + BEETLE_RY + HUSK_RADIUS;
/** One matched fact scores 100 points. */
export const POINTS_PER_FACT = 100;
/**
 * The generous tap column of each beetle, for a direct tap: the playfield split halfway between the beetles,
 * from just under the math prompt down to the middle of the grove. Taps anywhere else slide and press.
 */
export const PICK_SPLITS = [126, 234] as const;
export const PICK_TOP = 100;
export const PICK_BOTTOM = 290;
/** A husk thrown between the columns of two beetles climbs to the top of the grove and is gone. */
export const HUSK_GONE_Y = 0;
/** Six hours of play keeps a state small and finite, as in the arcade rules. */
export const MAX_GROVE_TICKS = TICKS_PER_SECOND * 60 * 60 * 6;

export type Slot = 0 | 1 | 2;
/**
 * play: a fact is asked, netted or gliding in. paused: frozen (coming back resumes at once, with no count).
 * clearing: the 0.6 s beat after the last fact, whose result is already fixed. cleared: the round is over.
 */
export type GrovePhase = "play" | "paused" | "clearing" | "cleared";
/** enter: the fact's beetles glide in. ask: they hover and wait, for as long as it takes. net: the right one is netted. */
export type GroveStage = "enter" | "ask" | "net";
/** A husk climbing (`back` false) or bouncing back down (`back` true); `slot` is the beetle in its column, or null. */
export type GroveHusk = { x: number; y: number; back: boolean; slot: Slot | null };
/**
 * The Islander gliding from `from` to `to`. It tosses on arrival when `toss` is set: a direct tap, or a fresh
 * press while nothing was in flight. A press while something was in flight glides the Islander under the finger
 * and tosses nothing. `finger` is the press that started it, if any.
 */
export type GroveGlide = { from: number; to: number; left: number; finger: number | null; toss: boolean };
export type GroveCue = "none" | "toss" | "net" | "wrong" | "help" | "clear";
export type GroveState = {
  version: 1;
  level: LevelId;
  /** The round's seed, and the fact generator's random state after drawing the fact now asked. */
  seed: number;
  rng: number;
  helper: boolean;
  /** Help was asked, Helper was on, or a wrong answer came at some point this round; it stays set. */
  helped: boolean;
  phase: GrovePhase;
  /** What a pause returns to. */
  back: "play" | "clearing" | null;
  /** Seconds received but not yet simulated, always under one tick. */
  carry: number;
  /** Ticks of play, not counting a pause. */
  tick: number;
  stage: GroveStage;
  /** Ticks into the stage. */
  timer: number;
  /** Facts matched so far; the fact now asked is the next one. */
  matched: number;
  prompt: string;
  answer: number;
  /** The three beetles' numbers, left to right. */
  values: number[];
  /** Help was asked for this fact: the worked hint shows and the right beetle glows. */
  hint: boolean;
  /** The last answer to this fact was wrong: "Try another" shows until the next toss. */
  wrong: boolean;
  /** The beetle being netted in the net stage, or null. */
  netted: Slot | null;
  /** The Islander's x on the rail. */
  launcher: number;
  /** The one finger the Islander follows; a pause lets go of it. */
  finger: { id: number; x: number } | null;
  glide: GroveGlide | null;
  husk: GroveHusk | null;
  /** Husks tossed, and wrong answers (bounced husks). */
  shots: number;
  misses: number;
  score: number;
  /** Ticks left in the clearing beat. */
  beat: number;
  cue: GroveCue;
  event: number;
};
/**
 * down: a fresh press at x (touch, or the toss key at the Islander). move: the held finger slides. up: it lifts.
 * slide: a key or screen reader moves the Islander without tossing. pick: a direct tap on a beetle (or key 1, 2
 * or 3, or a screen reader's beetle button). help: "Help · count it together".
 */
export type GroveInput =
  | { type: "tick" }
  | { type: "down"; id: number; x: number }
  | { type: "move"; id: number; x: number }
  | { type: "up"; id: number }
  | { type: "slide"; x: number }
  | { type: "pick"; slot: Slot }
  | { type: "help" }
  | { type: "pause" }
  | { type: "resume" }
  | { type: "helper"; value: boolean };
export type GroveResult = ArcadeResult & { helped: boolean };

export const GROVE_KEYS = [
  "version", "level", "seed", "rng", "helper", "helped", "phase", "back", "carry", "tick", "stage", "timer", "matched", "prompt", "answer",
  "values", "hint", "wrong", "netted", "launcher", "finger", "glide", "husk", "shots", "misses", "score", "beat", "cue", "event",
];

const clampRail = (x: number) => Math.max(RAIL_MIN, Math.min(RAIL_MAX, x));
/** A finger id the rules keep: any finite number within ±1e9. */
const fingerId = (id: unknown): id is number => typeof id === "number" && Number.isFinite(id) && Math.abs(id) <= 1e9;
const finiteX = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x) && Math.abs(x) <= 1e6;

/** The beetle whose column a husk at x climbs in, or null between columns. */
export function slotUnder(x: number): Slot | null {
  for (let i = 0; i < 3; i++) if (Math.abs(x - SLOT_X[i]) <= BEETLE_RX + HUSK_RADIUS) return i as Slot;
  return null;
}
/** The beetle a direct tap at logical (x, y) picks, or null for a tap that slides and presses instead. */
export function pickAt(x: number, y: number): Slot | null {
  if (!(y >= PICK_TOP && y < PICK_BOTTOM) || !(x >= 0 && x <= 360)) return null;
  return x < PICK_SPLITS[0] ? 0 : x < PICK_SPLITS[1] ? 1 : 2;
}

/**
 * One Number Grove math fact: Number Grove level `index` (1 to 8), the round's `count`-th fact (from 0), drawn
 * from the random state `seed`. Levels 1 to 3 add within 5, 4 takes away, 5 adds within 10, 6 doubles, and 7
 * and 8 add and take away in turn within 20. `values` are the three beetles' numbers, left to right: the answer
 * in one place and one more and one less in the others.
 */
export function palmFactDraw(index: number, count: number, seed: number): { seed: number; prompt: string; answer: number; values: number[] } {
  "worklet";
  const limit = index < 4 ? 5 : index < 7 ? 10 : 20;
  let [next, r] = nextRandom(seed);
  const a = 1 + Math.floor((r * limit) / 2);
  [next, r] = nextRandom(next);
  const b = 1 + Math.floor((r * limit) / 2),
    subtract = index === 4 || (index >= 7 && count % 2 === 1),
    double = index === 6;
  const answer = subtract ? a : double ? a * 2 : a + b,
    prompt = subtract ? `${a + b} − ${b} = ?` : `${a} + ${double ? a : b} = ?`;
  [next, r] = nextRandom(next);
  const slot = Math.floor(r * 3),
    others = [answer + 1, Math.max(0, answer - 1)];
  return { seed: next, prompt, answer, values: [0, 1, 2].map((i) => (i === slot ? answer : others[i > slot ? i - 1 : i])) };
}

/** Countable groups use the exact operands that generated the answer targets. */
export function palmWorkedHint(s: Pick<GroveState, "prompt" | "answer">) {
  "worklet";
  const [a, b] = s.prompt.match(/\d+/g)!.map(Number), subtract = s.prompt.includes("−");
  return { answer: s.answer, text: subtract ? `${a} take away ${b} leaves ${s.answer}. Aim for ${s.answer}.` : `${a} and ${b} together make ${s.answer}. Aim for ${s.answer}.`, groups: subtract ? [Array.from({ length: a }, (_, i) => i >= b)] : [Array(a).fill(true) as boolean[], Array(b).fill(true) as boolean[]] };
}

/** The fact a round asks after `matched` facts, drawn from the random state `rng` by `palmFactDraw`. */
export function drawFact(level: GroveLevel, matched: number, rng: number) {
  return palmFactDraw(level.index, matched, rng);
}

export function createGrove(level: GroveLevel, seed: number, helper = false): GroveState {
  const own = groveLevel(level.id);
  if (!own) throw new Error(`${level.id} is not a Number Grove level`);
  const first = drawFact(own, 0, seed >>> 0);
  return {
    version: 1,
    level: own.id,
    seed: seed >>> 0,
    rng: first.seed,
    helper,
    helped: helper,
    phase: "play",
    back: null,
    carry: 0,
    tick: 0,
    stage: "enter",
    timer: 0,
    matched: 0,
    prompt: first.prompt,
    answer: first.answer,
    values: first.values,
    hint: false,
    wrong: false,
    netted: null,
    launcher: SLOT_X[1],
    finger: null,
    glide: null,
    husk: null,
    shots: 0,
    misses: 0,
    score: 0,
    beat: 0,
    cue: "none",
    event: 0,
  };
}

const levelOfState = (s: Pick<GroveState, "level">) => {
  const l = groveLevel(s.level);
  if (!l) throw new Error(`${s.level} is not a Number Grove level`);
  return l;
};
/** A press or pick is ignored unless a fact waits with nothing in flight: no husk, no glide, no fact moving. */
export const groveLocked = (s: Pick<GroveState, "phase" | "stage" | "husk" | "glide">) => s.phase !== "play" || s.stage !== "ask" || s.husk !== null || s.glide !== null;
/** Play is over: the clearing beat has begun (its result is fixed), or the round has ended. */
export const groveOver = (s: Pick<GroveState, "phase" | "back">) => s.phase === "clearing" || s.phase === "cleared" || (s.phase === "paused" && s.back === "clearing");

const copy = (s: GroveState): GroveState => ({
  ...s,
  values: [...s.values],
  finger: s.finger && { ...s.finger },
  glide: s.glide && { ...s.glide },
  husk: s.husk && { ...s.husk },
});
const cue = (s: GroveState, c: GroveCue) => {
  s.cue = c;
  s.event++;
};
/** Starts the Islander gliding to x; when it is already there, it tosses at once (if this glide tosses). */
function glideTo(s: GroveState, x: number, finger: number | null, tosses: boolean) {
  const to = clampRail(x);
  if (Math.abs(to - s.launcher) < 0.5) {
    s.launcher = to;
    if (tosses) toss(s);
  } else s.glide = { from: s.launcher, to, left: GLIDE_TICKS, finger, toss: tosses };
}
function toss(s: GroveState) {
  s.husk = { x: s.launcher, y: HUSK_START_Y, back: false, slot: slotUnder(s.launcher) };
  s.shots++;
  s.wrong = false;
  cue(s, "toss");
}

export function groveReduce(before: GroveState, input: GroveInput): GroveState {
  if (!input || typeof input !== "object") return before;
  if (input.type === "tick") return before;
  const s = before;
  switch (input.type) {
    case "pause":
      if (s.phase === "play" || s.phase === "clearing") return { ...copy(s), phase: "paused", back: s.phase, carry: 0, finger: null };
      return s;
    case "resume":
      if (s.phase !== "paused") return s;
      // Number Grove comes straight back with no count; a clearing beat that was running finishes at once.
      if (s.back === "clearing") return { ...copy(s), phase: "cleared", back: null, beat: 0 };
      return { ...copy(s), phase: "play", back: null };
    case "helper": {
      if (typeof input.value !== "boolean" || input.value === s.helper || groveOver(s)) return s;
      return { ...copy(s), helper: input.value, helped: s.helped || input.value };
    }
    case "help": {
      if (s.phase !== "play" || s.stage === "net" || s.hint) return s;
      const next = copy(s);
      next.hint = true;
      next.helped = true;
      cue(next, "help");
      return next;
    }
    case "pick": {
      if (groveLocked(s) || ![0, 1, 2].includes(input.slot)) return s;
      const next = copy(s);
      glideTo(next, SLOT_X[input.slot], null, true);
      return next;
    }
    case "slide": {
      if (s.phase !== "play" || s.glide || (s.finger && s.finger.id >= 0) || !finiteX(input.x)) return s;
      const x = clampRail(input.x);
      return x === s.launcher ? s : { ...copy(s), launcher: x };
    }
    case "down": {
      if (s.phase !== "play" || s.finger || !fingerId(input.id) || !finiteX(input.x)) return s;
      const next = copy(s);
      next.finger = { id: input.id, x: input.x };
      // A press while something is in flight only glides the Islander under the finger: it never tosses, then or
      // later. A glide already under way (to a picked beetle) is left to finish.
      if (!groveLocked(s)) glideTo(next, input.x, input.id, true);
      else if (!s.glide) glideTo(next, input.x, input.id, false);
      return next;
    }
    case "move": {
      if (s.phase !== "play" || !s.finger || s.finger.id !== input.id || !finiteX(input.x)) return s;
      const next = copy(s);
      next.finger = { id: input.id, x: input.x };
      // A glide this finger started follows it, on from where the Islander is now; a glide to a picked beetle is
      // not pulled away.
      if (next.glide) {
        if (next.glide.finger === input.id) {
          next.glide.from = next.launcher;
          next.glide.to = clampRail(input.x);
        }
      } else next.launcher = clampRail(input.x);
      return next;
    }
    case "up":
      if (!s.finger || s.finger.id !== input.id) return s;
      return { ...copy(s), finger: null };
  }
  return s;
}

/** A climbing husk meets the beetle in its column (netting the right one, bouncing off a wrong one) or leaves the top. */
function moveHusk(s: GroveState) {
  const h = s.husk;
  if (h && !h.back) {
    h.y -= HUSK_STEP;
    if (h.slot !== null && h.y <= MEET_Y && s.stage === "ask") {
      if (s.values[h.slot] === s.answer) {
        s.husk = null;
        s.stage = "net";
        s.timer = 0;
        s.netted = h.slot;
        s.matched++;
        s.score = Math.min(MAX_SCORE, s.score + POINTS_PER_FACT);
        s.wrong = false;
        cue(s, "net");
      } else {
        h.y = MEET_Y;
        h.back = true;
        s.misses++;
        s.helped = true;
        s.wrong = true;
        cue(s, "wrong");
      }
    } else if (h.y <= HUSK_GONE_Y) s.husk = null;
  } else if (h && h.back) {
    h.y += BOUNCE_STEP;
    if (h.y >= HUSK_START_Y) s.husk = null;
  }
}

/** One tick of play or of the clearing beat. */
function tickOnce(level: GroveLevel, s: GroveState) {
  if (s.phase === "clearing") {
    s.beat--;
    if (s.beat <= 0) {
      s.beat = 0;
      s.phase = "cleared";
    }
    return;
  }
  s.tick++;
  s.timer++;
  // The husk in flight moves first, so a husk tossed at the end of a glide starts this tick at the launch height.
  moveHusk(s);
  if (s.glide) {
    s.glide.left--;
    const g = s.glide;
    const t = 1 - g.left / GLIDE_TICKS,
      ease = t * t * (3 - 2 * t);
    s.launcher = g.left <= 0 ? g.to : g.from + (g.to - g.from) * ease;
    if (g.left <= 0) {
      s.glide = null;
      if (g.toss) toss(s);
    }
  }
  if (s.stage === "enter" && s.timer >= ENTER_TICKS) {
    s.stage = "ask";
    s.timer = 0;
  } else if (s.stage === "net" && s.timer >= NET_TICKS) {
    s.netted = null;
    s.timer = 0;
    if (s.matched >= level.facts) {
      // The last fact is matched: the beat begins with nothing in hand or in flight, and the result is fixed.
      s.stage = "ask";
      s.glide = null;
      s.finger = null;
      s.phase = "clearing";
      s.beat = CLEAR_BEAT_TICKS;
      cue(s, "clear");
    } else {
      const next = drawFact(level, s.matched, s.rng);
      s.rng = next.seed;
      s.prompt = next.prompt;
      s.answer = next.answer;
      s.values = next.values;
      s.hint = false;
      s.wrong = false;
      s.stage = "enter";
    }
  }
}

export function groveStep(s: GroveState, input: GroveInput, dt: number): GroveState {
  if (!input || input.type !== "tick") return groveReduce(s, input);
  const running = (x: GroveState) => x.phase === "play" || x.phase === "clearing";
  if (!running(s) || !Number.isFinite(dt) || dt <= 0) return s;
  const level = levelOfState(s);
  const total = s.carry + Math.min(MAX_STEP_SECONDS, dt),
    // The remainder is kept with its sign, so no time is ever thrown away.
    ticks = Math.max(0, Math.floor(total * TICKS_PER_SECOND + TICK_SLACK)),
    next = copy(s);
  next.carry = total - ticks / TICKS_PER_SECOND;
  for (let i = 0; i < ticks && running(next) && (next.tick < MAX_GROVE_TICKS || next.phase === "clearing"); i++) tickOnce(level, next);
  if (!running(next)) next.carry = 0;
  return next;
}

/** 3 stars for every answer right first time, 2 for at most one wrong answer, 1 for matching every fact. */
export const groveStars = (misses: number): 1 | 2 | 3 => (misses === 0 ? 3 : misses <= 1 ? 2 : 1);

/** The result once the round has ended; null before. The result line is the board's (play/numberGrove.ts). */
export function groveResult(s: GroveState): GroveResult | null {
  return s.phase === "cleared" ? groveFixedResult(s) : null;
}

/**
 * The result as soon as play is over, when the clearing beat starts; null while play goes on. Nothing in the
 * beat can change it (Help and Helper are ignored once play is over), so the screen may save it at once.
 */
export function groveFixedResult(s: GroveState): GroveResult | null {
  if (!groveOver(s)) return null;
  return {
    cleared: true,
    outcome: "cleared",
    stars: groveStars(s.misses),
    score: s.score,
    detail: `${s.matched} facts matched · ${s.misses} retries`,
    facts: { aim: 0 },
    helped: s.helped,
  };
}

/** The worked hint for the fact now asked: its words and countable groups for its exact operands. */
export const groveHint = (s: Pick<GroveState, "prompt" | "answer">) => palmWorkedHint(s);

/** What the board draws: one entry a beetle, left to right. */
export type GroveBeetleView = {
  slot: Slot;
  x: number;
  y: number;
  value: number;
  /** enter: gliding in. hover: waiting. net: netted, 0..1 through its float. leave: flying off as its fact is netted. */
  mode: "enter" | "hover" | "net" | "leave";
  progress: number;
  /** The right answer's warm golden glow: Help for this fact, or Helper on. */
  glow: boolean;
};
export type GroveView = {
  level: LevelId;
  prompt: string;
  beetles: GroveBeetleView[];
  husk: { x: number; y: number; back: boolean } | null;
  islander: number;
  /** Facts matched, of how many. */
  matched: number;
  facts: number;
  score: number;
  /** "Try another" after a wrong answer, until the next toss. */
  notice: string | null;
  /** The worked hint, when Help was asked for this fact. */
  hint: ReturnType<typeof palmWorkedHint> | null;
  /** Help can be asked now. */
  canHelp: boolean;
  /** A press would toss now. */
  ready: boolean;
  over: boolean;
};
export const TRY_ANOTHER = "Try another";

export function groveView(s: GroveState): GroveView {
  const level = levelOfState(s),
    over = groveOver(s);
  const beetles: GroveBeetleView[] = s.values.map((value, i) => {
    const slot = i as Slot;
    let y = HOVER_Y,
      mode: GroveBeetleView["mode"] = "hover",
      progress = 0;
    if (s.stage === "enter") {
      progress = Math.min(1, s.timer / ENTER_TICKS);
      const ease = 1 - (1 - progress) * (1 - progress);
      y = ENTER_FROM_Y + (HOVER_Y - ENTER_FROM_Y) * ease;
      mode = "enter";
    } else if (s.stage === "net") {
      progress = Math.min(1, s.timer / NET_TICKS);
      // The netted beetle floats up in its net; the other two fly off above the canopy, three times as fast.
      mode = slot === s.netted ? "net" : "leave";
      y = HOVER_Y - NET_STEP * s.timer * (mode === "net" ? 1 : 3);
    }
    return { slot, x: SLOT_X[slot], y, value, mode, progress, glow: !over && s.stage !== "net" && value === s.answer && (s.hint || s.helper) };
  });
  return {
    level: s.level,
    prompt: s.prompt,
    beetles,
    husk: s.husk && { x: s.husk.x, y: s.husk.y, back: s.husk.back },
    islander: s.launcher,
    matched: s.matched,
    facts: level.facts,
    score: s.score,
    notice: s.wrong && !over ? TRY_ANOTHER : null,
    hint: s.hint && !over && s.stage !== "net" ? groveHint(s) : null,
    canHelp: s.phase === "play" && s.stage !== "net" && !s.hint,
    ready: !groveLocked(s),
    over,
  };
}
