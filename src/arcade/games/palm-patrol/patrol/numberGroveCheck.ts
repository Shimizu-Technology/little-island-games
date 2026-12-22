/**
 * Number Grove's validator (spec-palm-patrol: "Writes that can't happen"): every state a real round reaches
 * passes, and a damaged one is refused by one of the rules below, never by an exception. The facts are drawn
 * again from the round's seed with the shared generator (`palmFactDraw`), so a changed prompt, answer, beetle number or random
 * state is refused too.
 */
import type { LevelId } from "../../../types";
import {
  drawFact,
  ENTER_TICKS,
  GLIDE_TICKS,
  GROVE_KEYS,
  groveLevel,
  HUSK_GONE_Y,
  MAX_GROVE_TICKS,
  MEET_Y,
  POINTS_PER_FACT,
  slotUnder,
  type GroveState,
} from "./numberGrove";
import { CLEAR_BEAT_TICKS, HUSK_START_Y, MAX_SCORE, NET_TICKS, RAIL_MAX, RAIL_MIN, TICK_SLACK, TICKS_PER_SECOND } from "./tuning";

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);
const exactKeys = (v: Rec, keys: readonly string[]) => {
  const own = Object.keys(v);
  return own.length === keys.length && keys.every((k) => Object.prototype.hasOwnProperty.call(v, k));
};
const num = (v: unknown, lo: number, hi: number): v is number => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;
const int = (v: unknown, lo: number, hi: number): v is number => num(v, lo, hi) && Number.isInteger(v);
const bool = (v: unknown): v is boolean => typeof v === "boolean";
const fingerId = (v: unknown): v is number => num(v, -1e9, 1e9);

const PHASES = new Set(["play", "paused", "clearing", "cleared"]);
const STAGES = new Set(["enter", "ask", "net"]);
const CUES = new Set(["none", "toss", "net", "wrong", "help", "clear"]);
const GLIDE_KEYS = ["from", "to", "left", "finger", "toss"];
const HUSK_KEYS = ["x", "y", "back", "slot"];
const FINGER_KEYS = ["id", "x"];

function validState(v: unknown): v is GroveState {
  if (!isRec(v) || !exactKeys(v, GROVE_KEYS) || v.version !== 1) return false;
  const level = typeof v.level === "string" ? groveLevel(v.level as LevelId) : null;
  if (!level) return false;
  if (!int(v.seed, 0, 0xffffffff) || !int(v.rng, 0, 0xffffffff)) return false;
  if (!bool(v.helper) || !bool(v.helped) || !bool(v.hint) || !bool(v.wrong)) return false;
  if (typeof v.phase !== "string" || !PHASES.has(v.phase) || typeof v.stage !== "string" || !STAGES.has(v.stage)) return false;
  if (typeof v.cue !== "string" || !CUES.has(v.cue) || !int(v.event, 0, Number.MAX_SAFE_INTEGER)) return false;
  // A pause remembers what it returns to, and nothing else does.
  if (v.phase === "paused" ? v.back !== "play" && v.back !== "clearing" : v.back !== null) return false;
  if (!num(v.carry, (-2 * TICK_SLACK) / TICKS_PER_SECOND, 1 / TICKS_PER_SECOND) || v.carry >= 1 / TICKS_PER_SECOND) return false;
  if (v.carry !== 0 && v.phase !== "play" && v.phase !== "clearing") return false;
  if (!int(v.tick, 0, MAX_GROVE_TICKS) || !int(v.timer, 0, MAX_GROVE_TICKS) || v.timer > v.tick) return false;
  if (!int(v.matched, 0, level.facts) || !int(v.shots, 0, Number.MAX_SAFE_INTEGER) || !int(v.misses, 0, Number.MAX_SAFE_INTEGER)) return false;
  // Every net and every miss followed a toss of its own.
  if (v.matched + v.misses > v.shots || !int(v.score, 0, MAX_SCORE) || v.score !== Math.min(MAX_SCORE, v.matched * POINTS_PER_FACT)) return false;
  if (!num(v.launcher, RAIL_MIN, RAIL_MAX)) return false;
  // Helper, Help and a wrong answer each mark the round helped.
  if ((v.helper || v.hint || v.misses > 0) && !v.helped) return false;
  // "Try another" shows only while the fact it was wrong about is still asked.
  if (v.wrong && (v.misses === 0 || v.stage !== "ask")) return false;

  // Play is over once the last fact is matched: the beat, then the end, with nothing in hand or in flight.
  const over = v.phase === "clearing" || v.phase === "cleared" || v.back === "clearing";
  if (over) {
    if (v.matched !== level.facts || v.stage !== "ask" || v.husk !== null || v.glide !== null || v.finger !== null || v.netted !== null || v.wrong) return false;
    if (v.phase === "cleared" ? v.beat !== 0 : !int(v.beat, 1, CLEAR_BEAT_TICKS)) return false;
  } else if (v.beat !== 0) return false;
  else if (v.stage === "net" ? v.matched < 1 : v.matched >= level.facts) return false;

  // Stage clocks: a fact glides in for 0.5 s and is netted for 0.45 s; a fact waits for as long as it takes.
  if (v.stage === "enter" && v.timer >= ENTER_TICKS) return false;
  if (v.stage === "net" && v.timer >= NET_TICKS) return false;

  // The fact on show is the one the seed draws after the facts before it, and nothing else.
  const shown = over || v.stage === "net" ? v.matched - 1 : v.matched;
  let rng = v.seed,
    fact = drawFact(level, 0, rng);
  rng = fact.seed;
  for (let k = 1; k <= shown; k++) {
    fact = drawFact(level, k, rng);
    rng = fact.seed;
  }
  if (v.rng !== rng || v.prompt !== fact.prompt || v.answer !== fact.answer) return false;
  if (!Array.isArray(v.values) || v.values.length !== 3 || v.values.some((n, i) => n !== fact.values[i])) return false;

  // The netted beetle is the right one, and only in the net stage.
  if (v.stage === "net" ? !int(v.netted, 0, 2) || v.values[v.netted] !== v.answer : v.netted !== null) return false;

  if (v.finger !== null && (!isRec(v.finger) || !exactKeys(v.finger, FINGER_KEYS) || !fingerId(v.finger.id) || !num(v.finger.x, -1e6, 1e6))) return false;
  if (v.phase === "paused" && v.finger !== null) return false;

  const g = v.glide;
  if (g !== null) {
    if (!isRec(g) || !exactKeys(g, GLIDE_KEYS) || !num(g.from, RAIL_MIN, RAIL_MAX) || !num(g.to, RAIL_MIN, RAIL_MAX) || !int(g.left, 1, GLIDE_TICKS)) return false;
    if (!bool(g.toss) || (g.finger !== null && !fingerId(g.finger))) return false;
    // The Islander is somewhere on its way.
    if (v.launcher < Math.min(g.from, g.to) - 1e-9 || v.launcher > Math.max(g.from, g.to) + 1e-9) return false;
    // A glide that tosses started with a fact waiting and nothing in flight, and nothing has moved on since.
    if (g.toss && (v.husk !== null || v.stage !== "ask")) return false;
  }

  const h = v.husk;
  if (h !== null) {
    if (!isRec(h) || !exactKeys(h, HUSK_KEYS) || !num(h.x, RAIL_MIN, RAIL_MAX) || !bool(h.back)) return false;
    // A husk is thrown only while a fact waits, and it climbs in the column of the beetle above it, if any.
    if (v.stage !== "ask" || h.slot !== slotUnder(h.x)) return false;
    if (h.back) {
      // Only a wrong beetle sends a husk back, from where it met that beetle down to the Islander.
      if (h.slot === null || v.values[h.slot as number] === v.answer || !v.wrong) return false;
      if (!num(h.y, MEET_Y, HUSK_START_Y) || h.y >= HUSK_START_Y) return false;
    } else {
      // A climbing husk has not reached a beetle yet, or climbs between the columns to the top.
      if (!num(h.y, HUSK_GONE_Y, HUSK_START_Y) || h.y <= HUSK_GONE_Y) return false;
      if (h.slot !== null && h.y <= MEET_Y) return false;
      if (v.wrong) return false;
    }
  }
  return true;
}

/** Refuses anything a real Number Grove round cannot reach. */
export const validGrove = (v: unknown): v is GroveState => {
  try {
    return validState(v);
  } catch {
    return false;
  }
};
