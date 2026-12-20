/**
 * The patrol's state, inputs and the small questions about them that the rules, the validator and
 * the view share.
 */
import type { Lives } from "../../../lives";
import type { ArcadeResult, LevelId } from "../../../types";
import { courseFor, patrolLevel, type Course, type PatrolLevel, type PatrolWave } from "./levels";
import {
  BUBBLE_SPEED,
  CLEAR_BEAT_TICKS,
  CROWN_BEAT_TICKS,
  END_BEAT_TICKS,
  ENTRY_TICKS,
  HELPER_ENTRY_TICKS,
  HELPER_TELEGRAPH_TICKS,
  HUSK_SPEED,
  MAX_SCORE,
  NET_RISE,
  NET_TICKS,
  POINTS_PER_BEETLE,
  RETURN_SPEED,
  SHIELD_BUMPS,
  SPRINT_SPEED,
  TELEGRAPH_TICKS,
  TICKS_PER_SECOND,
} from "./tuning";

/**
 * play: the round runs (its `stage` says which part). paused: frozen. ready: back from a pause
 * mid-wave, "Tap to continue". count: the 3, 2, 1 count. clearing: the clear beat, 0.6 s while a
 * cleared level's falling bubbles glide to the Islander, or 1.2 s of celebration when its last beetle
 * was the Crown. ending: the 1.0 s ending beat once the hearts
 * are gone. Then cleared, over or stopped. The round's result is fixed when a beat starts.
 */
export type PatrolPhase = "play" | "paused" | "ready" | "count" | "clearing" | "ending" | "cleared" | "over" | "stopped";
export type PatrolBeat = "clearing" | "ending";
/**
 * What a pause returns to. "play" returns through "Tap to continue" mid-wave. A beat that was running when the
 * round was paused finishes at once. "queued" is an ending beat that began behind the Pause sheet (Helper switched
 * off after three or more hits): the round is already over and locked, and closing the sheet plays the full 1.0 s beat.
 */
export type PauseBack = "play" | PatrolBeat | "queued";
/**
 * entry: the wave swoops in. fight: the formation sways and dives. breather: the 2 s rest after 15 s
 * of play. break: the 2 s between waves (the Crown banner plays in the one before a Crown wave).
 */
export type PatrolStage = "entry" | "fight" | "breather" | "break";
/** Why a round ended: cleared, out of hearts, Helper switched off out of hearts, or Finish. */
export type PatrolEnd = "cleared" | "hearts" | "helper" | "finish";
/**
 * enter: swooping in. slot: settled in its own slot, the only mode a dive is picked from. tele: the
 * dive's loop-out telegraph. dive: descending. return: flying straight back to its slot (after a leaf
 * shield, a breeze shield, a breather or a lost heart). net: netted, floating away.
 */
export type BeetleMode = "enter" | "slot" | "tele" | "dive" | "return" | "net";
/**
 * One beetle. `id` is its slot in the wave. `left`/`total` are a telegraph's ticks, or a net's float;
 * `x0`, `y0` where a telegraph and its dive began; `side` the telegraph's outward side (and an S-curve
 * dive's weave); `slope` an aimed dive's drift. Unused numbers are 0.
 */
export type Beetle = {
  id: number;
  hp: number;
  mode: BeetleMode;
  x: number;
  y: number;
  left: number;
  total: number;
  x0: number;
  y0: number;
  side: number;
  slope: number;
};
/** A husk in flight. `volley` is the shot it was tossed in; `landed` once any husk of that volley has hit. */
export type Husk = { x: number; y: number; volley: number; landed: boolean };
/** The one finger the Islander follows. */
export type Finger = { id: number; x: number };
/** A breeze shield guarding the palms: at the start of the round, after a lost heart, or from Leaf Repair. */
export type Breeze = { kind: "start" | "heart" | "repair"; left: number };
/** twin: Twin Toss (golden coconut). repair: Leaf Repair (emerald frond). */
export type PowerUp = "twin" | "repair";
/** A power-up bubble falling straight down from where the beetle that dropped it was netted, and the wave that dropped it. */
export type Bubble = { kind: PowerUp; wave: number; x: number; y: number };
export type PatrolCue =
  | "ready"
  | "toss"
  | "net"
  | "bonk"
  | "shield"
  | "blow"
  | "heart"
  | "dive"
  | "breather"
  | "resume"
  | "wave"
  | "clear"
  | "over"
  | "finish"
  | "drop"
  | "twin"
  | "repair"
  | "pop";
export type PatrolState = {
  version: 1;
  level: LevelId | "endless";
  seed: number;
  helper: boolean;
  /** Helper was on at some point this round; it stays set. */
  helped: boolean;
  phase: PatrolPhase;
  back: PauseBack | null;
  end: PatrolEnd | null;
  /** Seconds received but not yet simulated, always under one tick. */
  carry: number;
  /** Ticks of play (not counting a pause or its 3, 2, 1 count). */
  tick: number;
  /** Ticks left in the 3, 2, 1 count. */
  count: number;
  stage: PatrolStage;
  /** The wave on the board, from 1; during a break, the wave just netted. */
  wave: number;
  /** Ticks into the wave's entry, and the entry's length (fixed when the wave began). */
  entry: number;
  entryTotal: number;
  /** Ticks of active play since the wave began or the last breather (AR-05). */
  burst: number;
  /** Ticks left in a breather or a break. */
  wait: number;
  /** Ticks since the wave began: the clock the formation breathes and bobs on. */
  form: number;
  /** The formation's sway (u from the middle) and step-down (u), and which way it sways. */
  marchX: number;
  marchY: number;
  marchDir: 1 | -1;
  /** Ticks toward the next dive. */
  diveClock: number;
  /** The dive picker's random state. */
  rng: number;
  /** The Islander's x on the rail (y = 515). */
  launcher: number;
  finger: Finger | null;
  /** Where the Islander is sprinting to, while more than 18 u away; null when tracking 1:1. */
  target: number | null;
  /** Ticks until the next volley may go. */
  cooldown: number;
  /** A tap waiting for the cooldown: at most one. */
  buffered: boolean;
  husks: Husk[];
  beetles: Beetle[];
  /** Bumps left on the three leaf shields (x = 72, 180, 288). */
  shields: number[];
  breeze: Breeze | null;
  /** Power-up bubbles still falling, oldest wave first. */
  bubbles: Bubble[];
  /** Ticks of Twin Toss left (0 when it isn't running); it counts down only in an entry or a fight. */
  twin: number;
  /** Ticks left in the clear or ending beat; 0 outside them. */
  beat: number;
  lives: Lives;
  /** Volleys tossed, and volleys that netted or bonked at least one beetle. */
  shots: number;
  landed: number;
  /** Beetles netted this round. */
  caught: number;
  score: number;
  cue: PatrolCue;
  event: number;
};
/** Touch is one finger by id (down, move, up). A pause clears it. */
export type PatrolInput =
  | { type: "tick" }
  | { type: "down"; id: number; x: number }
  | { type: "move"; id: number; x: number }
  | { type: "up"; id: number }
  | { type: "pause" }
  | { type: "resume" }
  | { type: "helper"; value: boolean }
  | { type: "finish" };
export type PatrolResult = ArcadeResult & { helped: boolean; end: PatrolEnd };

export const KEYS = [
  "version", "level", "seed", "helper", "helped", "phase", "back", "end", "carry", "tick", "count", "stage", "wave", "entry",
  "entryTotal", "burst", "wait", "form", "marchX", "marchY", "marchDir", "diveClock", "rng", "launcher", "finger", "target",
  "cooldown", "buffered", "husks", "beetles", "shields", "breeze", "bubbles", "twin", "beat", "lives", "shots", "landed", "caught", "score", "cue", "event",
];
export const BEETLE_KEYS = ["id", "hp", "mode", "x", "y", "left", "total", "x0", "y0", "side", "slope"];
export const TERMINAL: readonly PatrolPhase[] = ["cleared", "over", "stopped"];
export const BEATS: readonly PatrolPhase[] = ["clearing", "ending"];
/** The beat a round is in, paused or not, or null. */
export const beatOf = (s: Pick<PatrolState, "phase" | "back">): PatrolBeat | null => {
  if (s.phase === "clearing" || s.phase === "ending") return s.phase;
  if (s.phase !== "paused") return null;
  // A queued ending beat counts as the ending beat: play is over and its result is fixed, though it hasn't run yet.
  return s.back === "clearing" || s.back === "ending" ? s.back : s.back === "queued" ? "ending" : null;
};
/** Play is over: a beat has started (its result is fixed) or the round has ended. */
export const playOver = (s: Pick<PatrolState, "phase" | "back">) => TERMINAL.includes(s.phase) || beatOf(s) !== null;
export const SPRINT_STEP = SPRINT_SPEED / TICKS_PER_SECOND;
export const BUBBLE_STEP = BUBBLE_SPEED / TICKS_PER_SECOND;
export const HUSK_STEP = HUSK_SPEED / TICKS_PER_SECOND;
export const RETURN_STEP = RETURN_SPEED / TICKS_PER_SECOND;
export const NET_STEP = NET_RISE / TICKS_PER_SECOND;

export type Ctx = { course: Course; level: PatrolLevel | null };
export const levelOf = (s: Pick<PatrolState, "level">) => (s.level === "endless" ? null : patrolLevel(s.level));
export function ctxOf(s: Pick<PatrolState, "level" | "seed">): Ctx {
  const level = levelOf(s);
  if (s.level !== "endless" && !level) throw new Error(`${s.level} is not a patrol level`);
  return { course: courseFor(level ?? "endless", s.seed), level };
}

export const living = (b: Beetle) => b.mode !== "net";
export const livingIds = (s: Pick<PatrolState, "beetles">) => s.beetles.filter(living).map((b) => b.id);
export const kindOf = (wave: PatrolWave, b: Beetle) => wave.slots[b.id].kind;
/**
 * In a level's clear beat: its last beetle was the Crown. A beat freezes the beetles on the tick it starts, so the
 * one netted on that tick still has its whole float left, and nothing more needs keeping in the state.
 */
export const crownLast = (wave: PatrolWave, s: Pick<PatrolState, "beetles">) =>
  s.beetles.some((b) => b.mode === "net" && b.left === NET_TICKS && kindOf(wave, b) === "crown");
/** How long a beat runs, in ticks: a clear beat started by the Crown lasts its whole 1.2 s celebration. */
export const beatTicks = (beat: PatrolBeat, wave: PatrolWave, s: Pick<PatrolState, "beetles">) =>
  beat === "ending" ? END_BEAT_TICKS : crownLast(wave, s) ? CROWN_BEAT_TICKS : CLEAR_BEAT_TICKS;
export const entryTicksFor = (helper: boolean) => (helper ? HELPER_ENTRY_TICKS : ENTRY_TICKS);
export const telegraphTicksFor = (helper: boolean) => (helper ? HELPER_TELEGRAPH_TICKS : TELEGRAPH_TICKS);
/** A shield that began the round empty (a W5–W6 gap) stays empty. */
export const startShields = (gap: number) => [0, 1, 2].map((i) => (i === gap ? 0 : SHIELD_BUMPS));
export const patrolScore = (caught: number) => Math.min(MAX_SCORE, caught * POINTS_PER_BEETLE);
/** A finger id the rules keep: any whole or fractional number within ±1e9. */
export const fingerId = (id: unknown): id is number => typeof id === "number" && Number.isFinite(id) && Math.abs(id) <= 1e9;
export const volleysInFlight = (husks: readonly Husk[]) => new Set(husks.map((h) => h.volley)).size;
