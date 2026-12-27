/**
 * Reef Builder 3D's idle prompt (RB1.13, issue #587; spec *Controls and access*, "Idle prompt"). Pure.
 *
 * In the worlds and Free Play, after 10 s without a drop, a soft see-through hand shows one coral that fits sliding
 * from its tray slot to its spot on the reef, again and again. It is a prompt only, never a penalty, and the next touch
 * stops it. Make Ten has no prompt.
 *
 * Only play time counts: the idle clock moves on the board's own frame steps, and not while the reef is paused, under
 * a sheet, in the background, holding for a tide or an ending, or while a finger is down. A drop, a tide and a touch
 * each start it again from 0.
 */
import { CORALS } from "./corals";
import { legalReef3DMoves } from "./engine3d";
import { reef3DTrayCoralRect } from "./gesture";
import type { Reef3DLayout, Reef3DLayoutMode, Reef3DRect } from "./layout";
import { reef3DHintKey, reef3DTouchLocked, type Reef3DBoardRun } from "./run";

/** Time without a drop before the prompt shows. */
export const REEF3D_IDLE_MS = 10_000;
/** One pass of the prompt: the hand slides the coral over 1.2 s, rests on its spot 0.4 s, then fades 0.4 s. */
export const REEF3D_IDLE_SLIDE_MS = 1_200;
export const REEF3D_IDLE_REST_MS = 400;
export const REEF3D_IDLE_FADE_MS = 400;
export const REEF3D_IDLE_LOOP_MS = REEF3D_IDLE_SLIDE_MS + REEF3D_IDLE_REST_MS + REEF3D_IDLE_FADE_MS;
/** How see-through the prompt is at its most visible. */
export const REEF3D_IDLE_OPACITY = 0.55;

export type Reef3DIdle = {
  /** Play time since the last drop, tide or touch. */
  readonly ms: number;
  /** The drop and tide count the clock was last reset at (`moves|tides`). */
  readonly at: string;
};

export const createReef3DIdle = (run: Reef3DBoardRun): Reef3DIdle => ({ ms: 0, at: idleKey(run) });
const idleKey = (run: Reef3DBoardRun) => `${run.runtime.round.moves}|${run.runtime.round.tides}`;

/** True for the modes that have a prompt: the worlds and Free Play, never Make Ten. */
export const reef3DHasIdlePrompt = (mode: Reef3DLayoutMode) => mode !== "make-ten";

/** True while idle time counts: play on, nothing locked, no finger down and nothing held. */
export function reef3DIdleCounts(run: Reef3DBoardRun, mode: Reef3DLayoutMode, active: boolean): boolean {
  if (!active || !reef3DHasIdlePrompt(mode) || reef3DTouchLocked(run)) return false;
  return run.gesture.activeFinger === null && run.gesture.drag === null;
}

/** The idle clock after one frame of `ms`: a drop or a tide since the last frame starts it again. */
export function reef3DIdleStep(idle: Reef3DIdle, run: Reef3DBoardRun, mode: Reef3DLayoutMode, active: boolean, ms: number): Reef3DIdle {
  const at = idleKey(run);
  if (at !== idle.at) return { ms: 0, at };
  if (!reef3DIdleCounts(run, mode, active) || !(ms > 0)) return idle;
  return { ms: idle.ms + ms, at };
}

/** A touch starts the idle clock again, and stops a prompt that is showing. */
export const reef3DIdleTouched = (idle: Reef3DIdle): Reef3DIdle => (idle.ms === 0 ? idle : { ...idle, ms: 0 });

/** True when the prompt shows this frame. */
export function reef3DIdleShowing(idle: Reef3DIdle, run: Reef3DBoardRun, mode: Reef3DLayoutMode, active: boolean): boolean {
  return idle.ms >= REEF3D_IDLE_MS && reef3DIdleCounts(run, mode, active);
}

export type Reef3DIdleMove = { readonly slot: number; readonly row: number; readonly col: number; readonly shape: number };

/**
 * The coral the prompt shows and its spot: "Show a fit"'s plan when one is ready for this tray, otherwise the engine's
 * first legal move. Null when no coral fits (the reef is about to hold for a tide).
 */
export function reef3DIdleMove(run: Reef3DBoardRun): Reef3DIdleMove | null {
  const round = run.runtime.round;
  const plan = run.hint?.key === reef3DHintKey(run.runtime) ? run.hint.fit : null;
  const move = plan ?? legalReef3DMoves(round)[0] ?? null;
  const piece = move ? round.pieces[move.slot] : null;
  return move && piece ? { slot: move.slot, row: move.row, col: move.col, shape: piece.shape } : null;
}

export type Reef3DIdlePose = {
  /** The see-through coral's spaces this frame, in screen points. */
  readonly cells: readonly Reef3DRect[];
  /** Where the hand's fingertip rests this frame (the coral's bottom centre), in screen points. */
  readonly hand: { readonly x: number; readonly y: number };
  /** The space size the coral is drawn at this frame. */
  readonly space: number;
  readonly opacity: number;
};

const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t));
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/**
 * The prompt drawn `sinceMs` after it began: the coral slides from its tray slot (at the tray's size) to its spot
 * (full size), rests there and fades, then starts again. Reduce Motion keeps it resting on its spot, still.
 */
export function reef3DIdlePose(layout: Reef3DLayout, move: Reef3DIdleMove, sinceMs: number, reducedMotion = false): Reef3DIdlePose | null {
  const coral = CORALS[move.shape];
  if (!coral) return null;
  const from = reef3DTrayCoralRect(layout, move.slot, coral);
  const to: Reef3DRect = { x: layout.board.x + move.col * layout.space, y: layout.board.y + move.row * layout.space, width: coral.cols * layout.space, height: coral.rows * layout.space };
  const at = reducedMotion ? REEF3D_IDLE_SLIDE_MS : ((sinceMs % REEF3D_IDLE_LOOP_MS) + REEF3D_IDLE_LOOP_MS) % REEF3D_IDLE_LOOP_MS;
  const t = ease(clamp01(at / REEF3D_IDLE_SLIDE_MS));
  const fadeIn = reducedMotion ? 1 : clamp01(at / 200);
  const fadeOut = reducedMotion ? 1 : 1 - clamp01((at - REEF3D_IDLE_SLIDE_MS - REEF3D_IDLE_REST_MS) / REEF3D_IDLE_FADE_MS);
  const x = from.x + (to.x - from.x) * t, y = from.y + (to.y - from.y) * t;
  const space = (from.width / coral.cols) + (layout.space - from.width / coral.cols) * t;
  const cells = coral.cells.map(([dr, dc]) => ({ x: x + dc * space, y: y + dr * space, width: space, height: space }));
  return { cells, hand: { x: x + (coral.cols * space) / 2, y: y + coral.rows * space }, space, opacity: REEF3D_IDLE_OPACITY * Math.min(fadeIn, fadeOut) };
}
