/**
 * What the board, HUD and VoiceOver read about a patrol round: everything they draw for the core
 * patrol, and never the engine's internals (shared PP1.06 contract).
 */
import { arcProgress, bobAt, glowAt, streamsOf } from "./grove";
import { hpOf, type BeetleKind, type Course } from "./levels";
import { ctxOf, patrolAim, TERMINAL, type BeetleMode, type PatrolEnd, type PatrolPhase, type PatrolStage, type PatrolState } from "./engine";
import { COUNT_TICKS, RAIL_Y, SHIELD_BUMPS, SHIELD_X, TICKS_PER_SECOND } from "./tuning";

export const BREATHER_NOTICE = "The beetles rest a moment";
export const CROWN_NOTICE = "Here comes the Crown Beetle!";
export const TAP_TO_CONTINUE = "Tap to continue";

export type BeetleView = {
  id: number;
  kind: BeetleKind;
  mode: BeetleMode;
  x: number;
  y: number;
  /** The bob already in `y`, for a wing or shadow that should not bob. */
  bob: number;
  /** Nets still needed, and the most it had: armor pips and the Crown's bar. */
  hp: number;
  maxHp: number;
  /** Swooping in: the arc's side and how far along it is (0 to 1). */
  entering: { side: "left" | "right"; from: "top" | "side"; progress: number } | null;
  /** The dive telegraph's progress (0 to 1), drawn as the loop-out and the golden rim. */
  telegraph: number | null;
  /** Floating away in a net: how far through the float (0 to 1). */
  netted: number | null;
};
export type PatrolView = {
  phase: PatrolPhase;
  stage: PatrolStage;
  end: PatrolEnd | null;
  wave: number;
  /** null in Endless. */
  waves: number | null;
  islander: { x: number; y: number; sprinting: boolean };
  beetles: BeetleView[];
  husks: { x: number; y: number }[];
  shields: { x: number; bumps: number; max: number; gap: boolean }[];
  /** The glowing teal breeze shield over the palms, and its seconds left (0 while it waits for the palms to clear). */
  breeze: { kind: "start" | "heart"; seconds: number } | null;
  /** The warm side-canopy glow before side arcs. */
  glow: { left: boolean; right: boolean };
  /** "Here comes the Crown Beetle!" during the break before a Crown wave. */
  crownBanner: boolean;
  /** "The beetles rest a moment" during a breather. */
  breather: boolean;
  /** Seconds left in a breather or break. */
  rest: number;
  /** The words shown over the grove, if any. */
  notice: string | null;
  /** Back from a pause: "Tap to continue", then 3, 2, 1. */
  tapToContinue: boolean;
  countdown: 3 | 2 | 1 | null;
  hearts: number;
  maxHearts: number;
  score: number;
  caught: number;
  aim: number;
  helper: boolean;
  helped: boolean;
};

export const patrolView = (s: PatrolState) => viewIn(ctxOf(s).course, s);
export function viewIn(course: Course, s: PatrolState): PatrolView {
  const wave = course.wave(s.wave),
    p = s.entry / s.entryTotal,
    streams = streamsOf(wave);
  // Once the round has ended (cleared, over or Finish), no glow, banner, breather or notice stays up.
  const live = !TERMINAL.includes(s.phase);
  const crownBanner = live && s.stage === "break" && (course.waves === null || s.wave < course.waves) && course.wave(s.wave + 1).slots.some((x) => x.kind === "crown");
  return {
    phase: s.phase,
    stage: s.stage,
    end: s.end,
    wave: s.wave,
    waves: course.waves,
    islander: { x: s.launcher, y: RAIL_Y, sprinting: s.target !== null },
    beetles: s.beetles.map((b) => {
      const slot = wave.slots[b.id];
      return {
        id: b.id,
        kind: slot.kind,
        mode: b.mode,
        x: b.x,
        y: b.y,
        bob: b.mode === "slot" ? bobAt(slot, s.form) : 0,
        hp: b.hp,
        maxHp: hpOf(slot.kind),
        entering: b.mode === "enter" ? { side: streams[b.id].side, from: wave.entry.from, progress: arcProgress(wave, b.id, p) } : null,
        telegraph: b.mode === "tele" ? 1 - b.left / b.total : null,
        netted: b.mode === "net" ? 1 - b.left / b.total : null,
      };
    }),
    husks: s.husks.map((h) => ({ x: h.x, y: h.y })),
    shields: s.shields.map((bumps, i) => ({ x: SHIELD_X[i], bumps, max: SHIELD_BUMPS, gap: i === course.shieldGap })),
    breeze: s.breeze && { kind: s.breeze.kind, seconds: s.breeze.left / TICKS_PER_SECOND },
    glow: live && s.stage === "entry" ? glowAt(wave, p) : { left: false, right: false },
    crownBanner,
    breather: live && s.stage === "breather",
    rest: s.wait / TICKS_PER_SECOND,
    notice: s.phase === "ready" ? TAP_TO_CONTINUE : live && s.stage === "breather" ? BREATHER_NOTICE : crownBanner ? CROWN_NOTICE : null,
    tapToContinue: s.phase === "ready",
    countdown: s.phase === "count" ? (Math.min(3, Math.ceil((s.count / COUNT_TICKS) * 3)) as 3 | 2 | 1) : null,
    hearts: s.lives.hearts,
    maxHearts: s.lives.maxHearts,
    score: s.score,
    caught: s.caught,
    aim: patrolAim(s),
    helper: s.helper,
    helped: s.helped,
  };
}
