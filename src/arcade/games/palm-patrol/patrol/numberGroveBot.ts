/**
 * Number Grove's planning bot and its proofs (spec-palm-patrol: "Planning bot & certification", test 14).
 *
 * The bot plays like a careful child. It sees only the board's own picture (`GroveView`) 0.35 s late, reads the
 * printed prompt and works the sum out itself (never the rules' answer), finds the beetle wearing that number,
 * waits a moment to think, and then taps that beetle, or slides under it and presses. After each press it waits
 * until its picture shows what the press did, so it never presses twice for one answer. Its inputs are kept as
 * compact text, and the proofs replay them through the real rules, checking every state on every tick.
 */
import { palmWorkedHint } from "../engine";
import {
  createGrove,
  drawFact,
  groveResult,
  groveStep,
  groveView,
  HOVER_Y,
  POINTS_PER_FACT,
  SLOT_X,
  type GroveInput,
  type GroveLevel,
  type GroveState,
  type GroveView,
  type Slot,
} from "./numberGrove";
import { validGrove } from "./numberGroveCheck";
import { ticksOf, TICKS_PER_SECOND } from "./tuning";

/** The bot sees each picture 0.35 s after it was drawn. */
export const BOT_DELAY = ticksOf(0.35);
/** It thinks for half a second once a fact waits, before it answers. */
export const BOT_THINK = ticksOf(0.5);
/** A slide-and-press lifts its finger this long after pressing. */
export const PRESS_TICKS = ticksOf(0.1);
/** The finger id the bot's touches use. */
export const BOT_FINGER = 1;
/** No fact may take longer than this to answer, even for a bot that waits 20 s first. */
export const FACT_LIMIT = ticksOf(60);
const DT = 1 / TICKS_PER_SECOND;
const TICK: GroveInput = { type: "tick" };

/** tap: a direct tap on the beetle. slide: a press under it on the beach, then a lift. */
export type GroveHand = "tap" | "slide";
export type BotPlan = {
  hand: GroveHand;
  /** Ticks the bot thinks once a fact waits; 20 s shows the grove waits for ever. */
  think?: number;
  /** Answer each listed fact (by its number from 0) wrong once first, choosing the beetle left of the right one. */
  wrongOn?: readonly number[];
  /** Ask for Help on each listed fact before answering. */
  helpOn?: readonly number[];
  /** Tap twice in a row, 3 ticks apart, as an eager child does. */
  doubleTap?: boolean;
};
export type TimedInput = { tick: number; input: GroveInput };

/** The answer to a printed prompt, worked out from the text alone, or null for a prompt it cannot read. */
export function solvePrompt(prompt: string): number | null {
  const m = /^(\d+) ([+−]) (\d+) = \?$/.exec(prompt);
  if (!m) return null;
  const a = Number(m[1]),
    b = Number(m[3]);
  return m[2] === "+" ? a + b : a - b;
}

/** Inputs as compact text: `tick` then p0 to p2 (pick), d with x (press), u (lift) or h (Help), joined by commas. */
export function encodeGrove(inputs: readonly TimedInput[]): string {
  return inputs
    .map(({ tick, input }) => {
      if (input.type === "pick") return `${tick}p${input.slot}`;
      if (input.type === "down") return `${tick}d${input.x}`;
      if (input.type === "up") return `${tick}u`;
      if (input.type === "help") return `${tick}h`;
      throw new Error(`the bot never sends ${input.type}`);
    })
    .join(",");
}
export function decodeGrove(text: string): TimedInput[] {
  if (!text) return [];
  return text.split(",").map((part) => {
    const m = /^(\d+)([pduh])(-?\d*(?:\.\d+)?)$/.exec(part);
    if (!m) throw new Error(`unreadable input ${part}`);
    const tick = Number(m[1]),
      arg = m[3];
    if (m[2] === "p") return { tick, input: { type: "pick", slot: Number(arg) as Slot } };
    if (m[2] === "d") return { tick, input: { type: "down", id: BOT_FINGER, x: Number(arg) } };
    if (m[2] === "u") return { tick, input: { type: "up", id: BOT_FINGER } };
    return { tick, input: { type: "help" } };
  });
}

/** What every state of a proved round must keep: valid, calm and, with Helper on, glowing on the right beetle. */
function stateProblems(s: GroveState, v: GroveView): string[] {
  const out: string[] = [];
  const valid: boolean = validGrove(s);
  if (!valid) out.push(`invalid state at tick ${s.tick}`);
  if (s.stage === "ask" && !v.over)
    for (const b of v.beetles) {
      if (b.y !== HOVER_Y || b.x !== SLOT_X[b.slot]) out.push(`beetle ${b.slot} off its place at tick ${s.tick}`);
      const want = b.value === s.answer && (s.helper || s.hint);
      if (b.glow !== want) out.push(`beetle ${b.slot} glow ${b.glow} at tick ${s.tick}`);
    }
  return out;
}

export type GroveRun = { state: GroveState; inputs: TimedInput[]; problems: string[]; views: number };

/** The bot plays one round to its end. */
export function playGrove(level: GroveLevel, seed: number, helper: boolean, plan: BotPlan): GroveRun {
  let s = createGrove(level, seed, helper);
  const seen: GroveView[] = [];
  const inputs: TimedInput[] = [];
  const problems = new Set<string>();
  const think = plan.think ?? BOT_THINK;
  /** A second tap an eager child adds a moment after the first. */
  const again: { at: number; input: GroveInput | null } = { at: 0, input: null };
  const wronged = new Set<number>(),
    helped = new Set<number>();
  let waiting: number | null = null,
    free = 0,
    lift: number | null = null,
    lastFact = -1,
    t = 0;
  const send = (input: GroveInput) => {
    inputs.push({ tick: t, input });
    s = groveStep(s, input, 0);
  };
  const limit = FACT_LIMIT * (level.facts + 1) + think * level.facts * 3;
  for (; t < limit && s.phase !== "cleared"; t++) {
    const now = groveView(s);
    seen.push(now);
    const v = t >= BOT_DELAY ? seen[t - BOT_DELAY] : null;
    if (lift !== null && t >= lift) {
      send({ type: "up", id: BOT_FINGER });
      lift = null;
    }
    if (again.input && t >= again.at) {
      send(again.input);
      again.input = null;
    }
    if (v && v.matched !== lastFact) {
      lastFact = v.matched;
      waiting = null;
    }
    if (v && v.ready && !v.over && t >= free && lift === null) {
      if (waiting === null) waiting = t;
      const fact = v.matched;
      if (plan.helpOn?.includes(fact) && !helped.has(fact) && v.canHelp) {
        helped.add(fact);
        send({ type: "help" });
      }
      if (t - waiting >= think) {
        const answer = solvePrompt(v.prompt);
        const found = v.beetles.findIndex((b) => b.value === answer);
        if (found < 0) problems.add(`no beetle shows ${answer} for ${v.prompt}`);
        else {
          let slot = found as Slot;
          if (plan.wrongOn?.includes(fact) && !wronged.has(fact)) {
            wronged.add(fact);
            slot = ((slot + 2) % 3) as Slot;
          }
          if (plan.hand === "tap") {
            send({ type: "pick", slot });
            if (plan.doubleTap) Object.assign(again, { at: t + 3, input: { type: "pick", slot } });
          } else {
            send({ type: "down", id: BOT_FINGER, x: SLOT_X[slot] });
            lift = t + PRESS_TICKS;
          }
          // Wait until the picture shows what this press did.
          free = t + BOT_DELAY + 1;
          waiting = null;
        }
      }
    } else if (v && !v.ready) waiting = null;
    s = groveStep(s, TICK, DT);
    for (const p of stateProblems(s, groveView(s))) problems.add(p);
  }
  if (s.phase !== "cleared") problems.add(`not cleared after ${t} ticks`);
  return { state: s, inputs, problems: [...problems], views: seen.length };
}

/** Replays recorded inputs through the real rules, one tick at a time, checking every state as the proof did. */
export function replayGrove(level: GroveLevel, seed: number, helper: boolean, inputs: readonly TimedInput[], tickLimit = FACT_LIMIT * 8): { state: GroveState; problems: string[] } {
  let s = createGrove(level, seed, helper);
  const problems = new Set<string>();
  let i = 0;
  for (let t = 0; t < tickLimit && s.phase !== "cleared"; t++) {
    while (i < inputs.length && inputs[i].tick === t) s = groveStep(s, inputs[i++].input, 0);
    s = groveStep(s, TICK, DT);
    for (const p of stateProblems(s, groveView(s))) problems.add(p);
  }
  if (i < inputs.length) problems.add(`${inputs.length - i} inputs left over`);
  if (s.phase !== "cleared") problems.add("not cleared");
  return { state: s, problems: [...problems] };
}

/** The facts a round of this level and seed asks, in order, when every fact is matched. */
export function roundFacts(level: GroveLevel, seed: number) {
  const out: ReturnType<typeof drawFact>[] = [];
  let rng = seed >>> 0;
  for (let k = 0; k < level.facts; k++) {
    const f = drawFact(level, k, rng);
    out.push(f);
    rng = f.seed;
  }
  return out;
}

/**
 * A seed's facts are fair: every prompt reads and adds up to its answer, exactly one beetle shows it and the
 * others show other numbers within 0 to 21, the worked hint's groups count its exact operands, no fact comes
 * straight after itself (a child who has just netted it would think the net had not counted), and the answer is
 * not in the same place every time.
 */
export function factProblems(level: GroveLevel, seed: number): string[] {
  const out: string[] = [];
  const facts = roundFacts(level, seed);
  const slots = new Set<number>();
  facts.forEach((f, k) => {
    const tag = `fact ${k + 1} (${f.prompt})`;
    if (solvePrompt(f.prompt) !== f.answer) out.push(`${tag} does not add up to ${f.answer}`);
    if (f.values.filter((n) => n === f.answer).length !== 1) out.push(`${tag} shows its answer ${f.values.filter((n) => n === f.answer).length} times`);
    if (new Set(f.values).size !== 3) out.push(`${tag} repeats a number`);
    if (f.values.some((n) => !Number.isInteger(n) || n < 0 || n > 21)) out.push(`${tag} shows a number outside 0 to 21`);
    const [a, b] = f.prompt.match(/\d+/g)!.map(Number);
    const hint = palmWorkedHint(f);
    const counts = hint.groups.map((g) => [g.filter(Boolean).length, g.filter((x) => !x).length]);
    const subtract = f.prompt.includes("−");
    const right = subtract ? counts.length === 1 && counts[0][0] === f.answer && counts[0][1] === b && a - b === f.answer : counts.length === 2 && counts[0][0] === a && counts[1][0] === b && counts.every((c) => c[1] === 0);
    if (!right || hint.answer !== f.answer) out.push(`${tag} hint groups do not count its operands`);
    slots.add(f.values.indexOf(f.answer));
    if (k > 0 && facts[k - 1].prompt === f.prompt) out.push(`${tag} repeats the fact just before it`);
  });
  if (facts.length > 1 && slots.size === 1) out.push("the answer is in the same place for every fact");
  return out;
}

/** A proved round's own checks once it has ended: cleared, every fact matched first time, 3 stars, 100 a fact. */
export function runProblems(level: GroveLevel, run: { state: GroveState; problems: readonly string[] }, helper: boolean): string[] {
  const out = [...run.problems];
  const s = run.state,
    r = groveResult(s);
  if (!r) return [...out, "no result"];
  if (r.stars !== 3) out.push(`${r.stars} stars`);
  if (s.misses !== 0) out.push(`${s.misses} wrong answers`);
  if (s.matched !== level.facts) out.push(`${s.matched} of ${level.facts} facts`);
  if (s.score !== level.facts * POINTS_PER_FACT) out.push(`score ${s.score}`);
  if (s.shots !== level.facts) out.push(`${s.shots} tosses for ${level.facts} facts`);
  if (r.helped !== helper) out.push(`helped ${r.helped}`);
  return out;
}

/** The runs a pool seed must pass: a direct tap Helper off and on, and a slide-and-press Helper off. */
export const POOL_RUNS: readonly { key: "tap" | "tapHelper" | "slide"; hand: GroveHand; helper: boolean }[] = [
  { key: "tap", hand: "tap", helper: false },
  { key: "tapHelper", hand: "tap", helper: true },
  { key: "slide", hand: "slide", helper: false },
];
