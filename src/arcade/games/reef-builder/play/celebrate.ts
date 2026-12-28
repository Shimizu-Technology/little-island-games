/**
 * Reef Builder 3D's live animations and celebrations (RB1.14, issue #588; spec *Drag, landing light and drop*,
 * *Clears, streak, Clean Reef and sound*, *A full reef: hearts and the tide*, *Your Islander and Pip*, and *Controls
 * and access*, Reduce Motion). Pure: no clock and no randomness.
 *
 * - **One clock.** Every effect is stamped with its event's `at` and drawn from the round's own play time
 *   (`timeline.playTimeMs`), which stands still under Pause, a sheet and the background. So nothing moves, starts or
 *   ends while the round isn't active, and a celebration resumes where it was.
 * - **Never in the way.** The rules clear at once and take every touch at once (zero lockout): these effects only draw.
 * - **Reduce Motion** keeps every timing and removes or stills the motion: no slot bubbles and no sand puff; the clear's
 *   light fades in place over 0.3 s instead of drifting; freed fish fade where they were; the tide's coral fades in
 *   0.3 s instead of rolling; the Clean Reef school is a still glow and its ripples hold still; Pip's loops become a
 *   still cheer pose; the Islander's cheers and waves are still poses. Nothing shakes and nothing flashes.
 */
import { BOARD_SIZE } from "./corals";
import type { ReefClearResult } from "./clear";
import {
  REEF_3D_CLEAN_REEF_MS,
  REEF_3D_CLEAR_MS,
  REEF_3D_OVER_HOLD_MS,
  REEF_3D_OVER_SETTLE_MS,
  REEF_3D_TIDE_WASH_MS,
  REEF_3D_WIN_LOCK_MS,
  type Reef3DEvent,
  type Reef3DRuntime,
} from "./engine3d";
import type { ReefCelebration, ReefFxPoint } from "../three/frame";
import { REEF3D_CLEAN_REEF, REEF3D_PRAISE } from "./words";

export type { ReefCelebration, ReefFxPoint };

/** The empty slot's ring of small bubbles after a pick-up. */
export const REEF3D_BUBBLES_MS = 270;
/** The small sand puff around a coral as it settles. */
export const REEF3D_PUFF_MS = 320;
/** The pocket fades after a successful drop. With Reduce Motion it clears at the drop. */
const REEF3D_POCKET_FADE_MS = 150;
/** A cleared line's coral glows from 0 ms, lifts as soft light at +120 ms and drifts over the rim from 0.15 to 0.75 s. */
export const REEF3D_CLEAR_GLOW_MS = 120;
export const REEF3D_CLEAR_DRIFT_FROM_MS = 150;
export const REEF3D_CLEAR_DRIFT_TO_MS = REEF_3D_CLEAR_MS;
/** Under Reduce Motion the lifted light fades in place over 0.3 s instead of drifting. */
export const REEF3D_STILL_FADE_MS = 300;
/** The points show at the line's end at +0.60 s, for 0.7 s. */
export const REEF3D_POINTS_AT_MS = 600;
export const REEF3D_POINTS_MS = 700;
/** A new coral dropped on a still-sparkling space fades that space's sparkle in 80 ms. */
export const REEF3D_SPARKLE_FADE_MS = 80;
/** Trapped fish swim free over the rim. */
export const REEF3D_FISH_FREE_MS = 580;
/** Clean Reef: the school sweeps the lagoon and sunlight ripples, for 1.2 s. */
export const REEF3D_CLEAN_MS = REEF_3D_CLEAN_REEF_MS;
/** Pip's loop and Pip's cheer. */
export const REEF3D_PIP_LOOP_MS = 600;
export const REEF3D_PIP_CHEER_MS = 500;
/** The Islander's cheer on a clear (the win's runs the whole 1.2 s ending). */
export const REEF3D_CHEER_MS = 700;

type Space = { readonly space: number; readonly color: number };
type Clear = {
  readonly at: number;
  readonly cells: readonly Space[];
  readonly rows: readonly number[];
  readonly cols: readonly number[];
  readonly points: number;
  readonly praise: boolean;
  /** The space at the end of the first cleared line: its row's right end, or its column's near end. */
  readonly end: number;
  readonly clean: boolean;
  readonly freed: readonly number[];
};
type Sparkle = { readonly space: number; readonly at: number; readonly fadeAt: number | null };

export type Reef3DFx = {
  readonly bubbles: readonly { readonly slot: number; readonly at: number }[];
  readonly puffs: readonly { readonly cells: readonly number[]; readonly at: number }[];
  readonly spentPockets: readonly { readonly slot: number; readonly shape: number; readonly at: number }[];
  readonly clears: readonly Clear[];
  readonly sparkles: readonly Sparkle[];
  readonly pip: { readonly kind: "loop" | "cheer"; readonly at: number } | null;
  readonly cheer: { readonly size: 1 | 2 | 3; readonly at: number; readonly ms: number } | null;
};

export const createReef3DFx = (): Reef3DFx => ({ bubbles: [], puffs: [], spentPockets: [], clears: [], sparkles: [], pip: null, cheer: null });

const spaceOf = (row: number, col: number) => row * BOARD_SIZE + col;
const rowOf = (s: number) => Math.floor(s / BOARD_SIZE);
const colOf = (s: number) => s % BOARD_SIZE;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const easeOut = (t: number) => 1 - (1 - t) * (1 - t);
const easeInOut = (t: number) => t * t * (3 - 2 * t);

/** True when a clear earns the praise word: 2 or more lines at once, or a streak of 3 or more (worlds and Free Play). */
export const reef3DPraised = (lines: number, streak: number, streaks: boolean) => lines >= 2 || (streaks && streak >= 3);

function addClear(fx: Reef3DFx, clear: Omit<Clear, "end">, loop: boolean): Reef3DFx {
  const { at, rows, cols, cells, clean } = clear;
  const end = rows.length ? spaceOf(rows[0]!, BOARD_SIZE - 1) : spaceOf(BOARD_SIZE - 1, cols[0] ?? 0);
  const spaces = new Set(cells.map(({ space }) => space));
  return {
    ...fx,
    clears: [...fx.clears, { ...clear, end }],
    sparkles: [...fx.sparkles.filter((s) => !spaces.has(s.space)), ...cells.map(({ space }) => ({ space, at, fadeAt: null }))],
    cheer: { size: clean ? 3 : rows.length + cols.length >= 2 ? 2 : 1, at, ms: REEF3D_CHEER_MS },
    pip: { kind: loop ? "loop" : "cheer", at },
  };
}

/** Show the coral and fish from a v2 save while its already-settled 3D round opens. */
export function reef3DWelcomeFx(clear: ReefClearResult, appearance: readonly number[], points: number): Reef3DFx {
  const fx = createReef3DFx();
  if (!clear.count) return fx;
  return addClear(fx, {
    at: 0, cells: clear.cells.map((space) => ({ space, color: appearance[space] })),
    rows: clear.rows, cols: clear.cols, points, praise: false, clean: false, freed: clear.freedFish,
  }, clear.freedFish.length > 0);
}

/**
 * Adds what this batch of round events starts. `before` is the runtime the events came from, so a cleared line's coral
 * keeps the colours it had as it glows. `streaks` is false in Make Ten, which has no streak.
 */
export function reef3DFxOn(fx: Reef3DFx, before: Reef3DRuntime, events: readonly Reef3DEvent[], options: { readonly streaks: boolean }): Reef3DFx {
  let next = fx;
  for (let i = 0; i < events.length; i++) {
    const e = events[i]!;
    if (e.kind === "pick") {
      next = { ...next, bubbles: [...next.bubbles, { slot: e.slot, at: e.at }] };
    } else if (e.kind === "place") {
      const shape = before.round.pieces[e.slot]?.shape;
      if (shape !== undefined) {
        const spentPockets = next.spentPockets.filter(p => p.slot !== e.slot);
        next = { ...next, spentPockets: [...spentPockets, { slot: e.slot, shape, at: e.at }] };
      }
      // The new coral fades any sparkle still on its spaces, in 80 ms.
      const landed = new Set(e.cells);
      const sparkles = next.sparkles.map((s) => (landed.has(s.space) && s.fadeAt === null ? { ...s, fadeAt: e.at } : s));
      next = { ...next, sparkles, puffs: [...next.puffs, { cells: e.cells, at: e.at }] };
      const clear = events.slice(i + 1).find((n): n is Extract<Reef3DEvent, { kind: "clear-start" }> => n.kind === "clear-start" && n.at === e.at);
      if (!clear) continue;
      const placedColor = before.round.pieces[e.slot]?.color ?? 0;
      const cells = clear.cells.map((space) => ({ space, color: landed.has(space) ? placedColor : Math.max(0, before.round.appearance[space] ?? 0) }));
      const lines = clear.rows.length + clear.cols.length;
      next = addClear(next, {
        at: e.at, cells, rows: clear.rows, cols: clear.cols, points: e.points,
        praise: reef3DPraised(lines, e.streak, options.streaks), clean: clear.cleanReef, freed: clear.freedFish,
      }, (options.streaks && e.streak >= 3) || clear.freedFish.length > 0 || clear.cleanReef);
    } else if (e.kind === "tray-bud-start" && next.spentPockets.length) {
      next = { ...next, spentPockets: [] };
    } else if (e.kind === "ending-start" && e.reason === "cleared") {
      // The win: the Islander's biggest cheer for the whole 1.2 s ending, and Pip's loop.
      next = { ...next, cheer: { size: 3, at: e.at, ms: REEF_3D_WIN_LOCK_MS }, pip: { kind: "loop", at: e.at } };
    }
  }
  return next;
}

/** Free Play's "passed best": Pip cheers (spec *Your Islander and Pip*), unless the same drop already earned a loop. */
export const reef3DFxPassedBest = (fx: Reef3DFx, at: number): Reef3DFx =>
  fx.pip?.kind === "loop" && fx.pip.at === at ? fx : { ...fx, pip: { kind: "cheer", at } };

/** Drops every effect that has finished by `now`, so the lists never grow. */
export function reef3DFxPrune(fx: Reef3DFx, now: number): Reef3DFx {
  const live = <T extends { at: number }>(list: readonly T[], ms: number) => (list.some((x) => now - x.at >= ms) ? list.filter((x) => now - x.at < ms) : list);
  const clearMs = (c: Clear) => Math.max(REEF3D_POINTS_AT_MS + REEF3D_POINTS_MS, c.clean ? REEF3D_CLEAN_MS : 0);
  const bubbles = live(fx.bubbles, REEF3D_BUBBLES_MS), puffs = live(fx.puffs, REEF3D_PUFF_MS);
  const spentPockets = live(fx.spentPockets, REEF3D_POCKET_FADE_MS);
  const clears = fx.clears.some((c) => now - c.at >= clearMs(c)) ? fx.clears.filter((c) => now - c.at < clearMs(c)) : fx.clears;
  const sparkleLive = (s: Sparkle) => now - s.at < REEF_3D_CLEAR_MS && (s.fadeAt === null || now - s.fadeAt < REEF3D_SPARKLE_FADE_MS);
  const sparkles = fx.sparkles.every(sparkleLive) ? fx.sparkles : fx.sparkles.filter(sparkleLive);
  const pip = fx.pip && now - fx.pip.at >= (fx.pip.kind === "loop" ? REEF3D_PIP_LOOP_MS : REEF3D_PIP_CHEER_MS) ? null : fx.pip;
  const cheer = fx.cheer && now - fx.cheer.at >= fx.cheer.ms ? null : fx.cheer;
  if (bubbles === fx.bubbles && puffs === fx.puffs && spentPockets === fx.spentPockets && clears === fx.clears && sparkles === fx.sparkles && pip === fx.pip && cheer === fx.cheer) return fx;
  return { bubbles, puffs, spentPockets, clears, sparkles, pip, cheer };
}

export const NO_CELEBRATION: ReefCelebration = {
  bubbles: [], puffs: [], glowing: [], lights: [], lightOpacity: 0, sparkles: [], swimming: [], swimOpacity: 0, clean: null, tide: null, calm: false, islander: null, pip: null,
};

/** Which way a cleared line's light (or a freed fish) leaves the reef: out over the nearer side rim. */
const outward = (col: number): 1 | -1 => (col < (BOARD_SIZE - 1) / 2 ? -1 : 1);
/** From `col`, past the rim on the side it leaves by, 1.5 spaces out over the wild reef. */
const pastRim = (col: number, heading: 1 | -1) => (heading > 0 ? BOARD_SIZE + 1.5 - col : col + 2.5);

/**
 * Which ways things may leave the reef. Upright, the band is above the board, so the clear's light and the freed fish
 * go out over the nearer side rim and the tide's coral rolls right. Sideways, the band stands beside the board on the
 * right (`bandRight`), so nothing goes that way: a row's light drifts out over the left rim, a column's down over the
 * bottom rim into the wild reef under the frame, and fish and the tide's coral leave to the left.
 */
export type ReefFxSides = { readonly bandRight: boolean };

/** Everything the lagoon draws of the celebrations at the round's play time now. */
export function reef3DCelebration(fx: Reef3DFx, runtime: Reef3DRuntime, reduced: boolean, sides: ReefFxSides = { bandRight: false }): ReefCelebration {
  const away = (col: number): 1 | -1 => (sides.bandRight ? -1 : outward(col));
  const now = runtime.timeline.playTimeMs, stage = runtime.timeline.stage;
  const bubbles = reduced ? [] : fx.bubbles.map((b) => ({ slot: b.slot, t: (now - b.at) / REEF3D_BUBBLES_MS })).filter((b) => b.t >= 0 && b.t < 1);
  const puffs = reduced ? [] : fx.puffs.flatMap((p) => {
    const t = (now - p.at) / REEF3D_PUFF_MS;
    return t >= 0 && t < 1 ? p.cells.map((space) => ({ space, t })) : [];
  });

  const glowing: Space[] = [];
  const lights: (ReefFxPoint & { lift: number; size: number })[] = [];
  let lightOpacity = 0;
  const swimming: (ReefFxPoint & { heading: 1 | -1 })[] = [];
  let swimOpacity = 0;
  let clean: ReefCelebration["clean"] = null;
  for (const c of fx.clears) {
    const age = now - c.at;
    if (age < 0) continue;
    if (age < REEF3D_CLEAR_GLOW_MS) glowing.push(...c.cells);
    else if (reduced) {
      // A 0.3 s fade where the line was, from the moment it lifts.
      const fade = 1 - (age - REEF3D_CLEAR_GLOW_MS) / REEF3D_STILL_FADE_MS;
      if (fade > 0) {
        for (const s of c.cells) lights.push({ row: rowOf(s.space), col: colOf(s.space), lift: 0, size: 1 });
        lightOpacity = Math.max(lightOpacity, fade);
      }
    } else if (age < REEF3D_CLEAR_DRIFT_TO_MS) {
      // Lifts from +120 ms; drifts out over the nearer open rim from 0.15 s, gone past it by 0.75 s (`ReefFxSides`).
      const lift = easeOut(clamp((age - REEF3D_CLEAR_GLOW_MS) / (REEF3D_CLEAR_DRIFT_FROM_MS - REEF3D_CLEAR_GLOW_MS), 0, 1));
      const drift = easeInOut(clamp((age - REEF3D_CLEAR_DRIFT_FROM_MS) / (REEF3D_CLEAR_DRIFT_TO_MS - REEF3D_CLEAR_DRIFT_FROM_MS), 0, 1));
      for (const s of c.cells) {
        const row = rowOf(s.space), col = colOf(s.space), heading = away(col);
        const down = sides.bandRight && c.cols.includes(col) && !c.rows.includes(row);
        lights.push(down ? { row: row + (BOARD_SIZE - row) * drift, col, lift, size: 1 - 0.55 * drift } : { row, col: col + heading * pastRim(col, heading) * drift, lift, size: 1 - 0.55 * drift });
      }
      lightOpacity = 1;
    }
    // Fish swim free over the rim in 580 ms (a fade where they were under Reduce Motion).
    if (c.freed.length && age < REEF3D_FISH_FREE_MS) {
      const t = age / REEF3D_FISH_FREE_MS;
      for (const f of c.freed) {
        const row = rowOf(f), col = colOf(f), heading = away(col);
        swimming.push({ row, col: reduced ? col : col + heading * pastRim(col, heading) * easeInOut(t), heading });
      }
      swimOpacity = Math.max(swimOpacity, reduced ? 1 - t : 1);
    }
    if (c.clean && age < REEF3D_CLEAN_MS) clean = { t: age / REEF3D_CLEAN_MS, still: reduced };
  }

  const sparkles = fx.sparkles.flatMap((s) => {
    const age = now - s.at;
    if (age < 0 || age >= REEF_3D_CLEAR_MS) return [];
    // A soft twinkle that fades out over the clear; a coral landing on it fades it in 80 ms.
    let opacity = reduced ? 0.7 * (1 - age / REEF_3D_CLEAR_MS) : 0.7 * (1 - age / REEF_3D_CLEAR_MS) * (0.75 + 0.25 * Math.cos(age / 60));
    if (s.fadeAt !== null) opacity *= Math.max(0, 1 - (now - s.fadeAt) / REEF3D_SPARKLE_FADE_MS);
    return opacity > 0 ? [{ space: s.space, opacity }] : [];
  });

  // The tide: the coral of its three rows rolls off sideways over the 0.9 s wash, its trapped fish swimming off to the
  // left, unharmed. Under Reduce Motion the coral and fish fade where they were in 0.3 s.
  let tide: ReefCelebration["tide"] = null;
  if (stage.kind === "tide" && stage.phase === "wash") {
    const elapsed = REEF_3D_TIDE_WASH_MS - stage.remainingMs, t = clamp(elapsed / REEF_3D_TIDE_WASH_MS, 0, 1);
    const snap = stage.snapshot, washed = new Set(snap.washedCells);
    const opacity = reduced ? Math.max(0, 1 - elapsed / REEF3D_STILL_FADE_MS) : 1 - easeInOut(clamp((t - 0.6) / 0.4, 0, 1));
    if (opacity > 0) {
      // The coral rolls right (left sideways, away from the band), each row as one, a whole board's width, so every
      // coral reaches the rim's inner edge within the wash; the lagoon shrinks each to nothing as it gets there, so none
      // draws over the bamboo. Its fish swim off to the left.
      const roll = easeInOut(t), rollTo: 1 | -1 = sides.bandRight ? -1 : 1;
      tide = {
        opacity,
        coral: [...washed].map((space) => {
          const row = rowOf(space), col = colOf(space);
          return { space, color: Math.max(0, snap.preAppearance[space] ?? 0), row, col: reduced ? col : col + rollTo * BOARD_SIZE * roll, size: reduced ? 1 : 1 - 0.4 * roll };
        }),
      };
      for (const f of snap.washedFish) {
        const row = rowOf(f), col = colOf(f);
        swimming.push({ row, col: reduced ? col : col - pastRim(col, -1) * roll, heading: -1 });
      }
      swimOpacity = Math.max(swimOpacity, opacity);
    }
  }

  // The Islander: cheers on clears (bigger for 2 or more lines, biggest for a Clean Reef and the win), waves in the
  // tide's wash, and looks hopeful through the out-of-hearts ending. Pip loops, cheers, and nuzzles the Islander as the
  // reef settles.
  let islander: ReefCelebration["islander"] = null;
  let pip: ReefCelebration["pip"] = null;
  let calm = false;
  if (stage.kind === "tide" && stage.phase === "wash") islander = { kind: "wave", t: clamp(1 - stage.remainingMs / REEF_3D_TIDE_WASH_MS, 0, 1), size: 1, still: reduced };
  else if (stage.kind === "ending" && stage.reason === "over") {
    const elapsed = stage.phase === "hold" ? REEF_3D_OVER_HOLD_MS - stage.remainingMs : REEF_3D_OVER_HOLD_MS + REEF_3D_OVER_SETTLE_MS - stage.remainingMs;
    islander = { kind: "hopeful", t: clamp(elapsed / (REEF_3D_OVER_HOLD_MS + REEF_3D_OVER_SETTLE_MS), 0, 1), size: 1, still: reduced };
    if (stage.phase === "settle") {
      calm = true;
      pip = { kind: "nuzzle", t: clamp(1 - stage.remainingMs / REEF_3D_OVER_SETTLE_MS, 0, 1), still: reduced };
    }
  } else if (stage.kind === "ended" && stage.reason === "over") {
    calm = true;
    islander = { kind: "hopeful", t: 1, size: 1, still: reduced };
    pip = { kind: "nuzzle", t: 1, still: reduced };
  } else if (fx.cheer && now - fx.cheer.at >= 0 && now - fx.cheer.at < fx.cheer.ms) islander = { kind: "cheer", t: (now - fx.cheer.at) / fx.cheer.ms, size: fx.cheer.size, still: reduced };
  if (!pip && fx.pip) {
    const ms = fx.pip.kind === "loop" ? REEF3D_PIP_LOOP_MS : REEF3D_PIP_CHEER_MS, t = (now - fx.pip.at) / ms;
    if (t >= 0 && t < 1) pip = { kind: fx.pip.kind, t, still: reduced };
  }
  const pocketFades = reduced ? [] : fx.spentPockets.flatMap(({ slot, shape, at }) => {
    const age = now - at;
    return age >= 0 && age < REEF3D_POCKET_FADE_MS ? [{ slot, shape, opacity: 1 - age / REEF3D_POCKET_FADE_MS }] : [];
  });
  return { bubbles, puffs, ...(pocketFades.length ? { pocketFades } : {}), glowing, lights, lightOpacity, sparkles, swimming, swimOpacity, clean, tide, calm, islander, pip };
}

/** The words the board draws over the reef this frame, in fractional spaces (Board3D.tsx places them). */
export type ReefFxLabels = {
  /** The drop's points at the line's end, from +0.60 s, rising a little as they fade. */
  readonly points: readonly { readonly text: string; readonly space: number; readonly opacity: number; readonly rise: number }[];
  /** The praise word, with the points (rising with them): only for 2 or more lines at once or a streak of 3 or more. */
  readonly praise: { readonly text: string; readonly row: number; readonly opacity: number; readonly rise: number } | null;
  /** "Clean Reef!" over the empty reef for the 1.2 s. */
  readonly cleanReef: { readonly text: string; readonly opacity: number } | null;
};

const fadeInOut = (t: number, edge = 0.18) => clamp(Math.min(t / edge, (1 - t) / edge), 0, 1);

export function reef3DFxLabels(fx: Reef3DFx, runtime: Reef3DRuntime, reduced: boolean): ReefFxLabels {
  const now = runtime.timeline.playTimeMs;
  const points: { text: string; space: number; opacity: number; rise: number }[] = [];
  let praise: ReefFxLabels["praise"] = null;
  let cleanReef: ReefFxLabels["cleanReef"] = null;
  for (const c of fx.clears) {
    const age = now - c.at - REEF3D_POINTS_AT_MS;
    if (age >= 0 && age < REEF3D_POINTS_MS) {
      const t = age / REEF3D_POINTS_MS;
      const rise = reduced ? 0 : easeOut(t);
      points.push({ text: `+${c.points}`, space: c.end, opacity: fadeInOut(t), rise });
      if (c.praise) praise = { text: REEF3D_PRAISE, row: c.rows.length ? c.rows[0]! : (BOARD_SIZE - 1) / 2, opacity: fadeInOut(t), rise };
    }
    const cleanAge = now - c.at;
    if (c.clean && cleanAge >= 0 && cleanAge < REEF3D_CLEAN_MS) cleanReef = { text: REEF3D_CLEAN_REEF, opacity: fadeInOut(cleanAge / REEF3D_CLEAN_MS, 0.12) };
  }
  return { points, praise, cleanReef };
}
