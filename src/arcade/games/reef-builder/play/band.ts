/**
 * Reef Builder 3D board framing (RB1.12, issue #586; spec "Screen layout", "The score line", "The streak badge",
 * "Choosing the layout", "Touch targets").
 *
 * Pure. Takes the arena the shared screen gives the board (the safe-area rectangle under the 48 pt "controls" bar)
 * and the safe insets around it, rebuilds the whole screen from them, and asks RB1.07's `reef3DLayout` for the
 * layout. It then places everything the board draws over the 3D stage (the score line's three groups, the streak
 * badge, the band's two buttons) and gives the lagoon stage its framing, in the arena's own points.
 *
 * Two coordinate frames:
 * - screen points, as `reef3DLayout` and `gesture.ts` use them (the touch maths stays in this frame);
 * - arena points (screen less the safe top and left), where the board's views and its GL stage are drawn.
 *
 * Tiny windows (lead note on #586): the board always tries the real layout first, so every window the layout solver
 * can frame plays at its own size (a 600 × 260 window, or a 568 × 320 phone with a bottom inset, plays sideways
 * unclipped). Only when there is no layout, because `reef3DLayout` refuses the arena (144 pt tall or less, or too
 * narrow to hold a board) or the chosen layout's band can't hold the score line (an arena under 292 pt wide), is the
 * arena framed at 320 pt on each short side instead, drawn from its top-left corner and clipped by the board's own
 * view. The board never crashes and never draws an unreadable band.
 */
import type { ReefStageLayout } from "../three/view";
import {
  reef3DLayout,
  reef3DTextWidthWithMargin,
  REEF3D_BADGE_FONT_SIZE,
  REEF3D_BADGE_SHELL_GAP,
  REEF3D_BADGE_SHELL_SIZE,
  REEF3D_BUTTON_SIZE,
  REEF3D_LOWER_GAP,
  REEF3D_NUMBER_ROW_HEIGHT,
  REEF3D_PIP_WIDTH,
  REEF3D_SCORE_FONT_SIZE,
  REEF3D_SCORE_LINE_HEIGHT,
  type Reef3DInsets,
  type Reef3DLayout,
  type Reef3DLayoutMode,
  type Reef3DRect,
} from "./layout";

/** The smallest arena the board frames: a window smaller than this is framed at this size and clipped. */
export const REEF3D_MIN_ARENA = { width: 320, height: 320 } as const;

/** Score line, left to right (spec "The score line"): a 20 pt goal icon, 4 pt, the goal; 8 pt; the score; the hearts. */
export const REEF3D_GOAL_ICON = 20;
export const REEF3D_GOAL_ICON_GAP = 4;
export const REEF3D_SCORE_GAP = 8;
export const REEF3D_HEART_SIZE = 16;
export const REEF3D_HEART_GAP = 2;
/** The score line's budget always holds five hearts (88 pt), so a Helper switch mid-round never moves it. */
export const REEF3D_HEARTS_WIDTH = 5 * REEF3D_HEART_SIZE + 4 * REEF3D_HEART_GAP;

const ZERO: Reef3DInsets = { top: 0, bottom: 0, left: 0, right: 0 };

export type Reef3DBoardInput = {
  /** The arena the shared screen measured for the board (`ArcadeBoardProps.width/height`). */
  readonly width: number;
  readonly height: number;
  /** The screen's safe insets around the arena (zero on the web and in tests that leave them out). */
  readonly insets?: Partial<Reef3DInsets>;
  /** The system text size (1 at the default size). */
  readonly textScale: number;
  readonly mode: Reef3DLayoutMode;
  readonly helper: boolean;
  /** The streak the badge shows (shown from 2). */
  readonly streak: number;
  /** The goal and score as drawn ("12/15", "1,240"): the score line's text size is fitted to them. */
  readonly goalText: string;
  readonly scoreText: string;
  readonly numberFeedback?: boolean;
};

export type Reef3DScoreLineBoxes = {
  /** The text multiplier (1.00 to 1.30): the goal and score are drawn at `15 × scale` pt. */
  readonly scale: number;
  readonly fontSize: number;
  readonly lineHeight: number;
  readonly rect: Reef3DRect;
  readonly icon: Reef3DRect;
  readonly goal: Reef3DRect;
  readonly score: Reef3DRect;
  readonly hearts: Reef3DRect;
};

export type Reef3DBadgeBox = {
  readonly label: string;
  readonly accessibilityLabel: string;
  readonly fontSize: number;
  readonly rect: Reef3DRect;
  readonly shell: Reef3DRect;
  readonly text: Reef3DRect;
};

export type Reef3DBoardFrame = {
  /** RB1.07's layout, in screen points (the frame `gesture.ts` reads). */
  readonly layout: Reef3DLayout;
  /** True when the window was smaller than the board can frame, and a clamped arena was used. */
  readonly clamped: boolean;
  /** The arena's top-left corner in screen points: a point in the arena plus this is the screen point. */
  readonly origin: { readonly x: number; readonly y: number };
  /** The arena as drawn (the board's own view), in arena points. */
  readonly arena: { readonly width: number; readonly height: number };
  /** Everything below is in arena points. */
  readonly board: Reef3DRect;
  readonly band: Reef3DRect;
  readonly tray: Reef3DRect;
  readonly slots: readonly Reef3DRect[];
  readonly scoreLine: Reef3DScoreLineBoxes;
  readonly numberRows: { readonly totals: Reef3DRect; readonly sums: Reef3DRect } | null;
  readonly showFit: Reef3DRect | null;
  readonly finish: Reef3DRect | null;
  readonly islander: Reef3DRect;
  readonly pip: Reef3DRect;
  readonly badge: Reef3DBadgeBox | null;
  /** The lagoon stage's framing (three/view.ts), in arena points, for the GL view that fills the arena. */
  readonly stage: ReefStageLayout;
};

const shift = (r: Reef3DRect, dx: number, dy: number): Reef3DRect => ({ x: r.x - dx, y: r.y - dy, width: r.width, height: r.height });

function layoutFor(screenW: number, screenH: number, insets: Reef3DInsets, input: Reef3DBoardInput): Reef3DLayout | null {
  try {
    return reef3DLayout(screenW, screenH, insets, input.textScale, input.mode, input.helper, input.streak, {
      goalText: input.goalText,
      scoreText: input.scoreText,
      numberFeedback: input.numberFeedback,
    });
  } catch (error) {
    if (error instanceof RangeError) return null;
    throw error;
  }
}

/**
 * The board's framing for an arena of `width × height` points with `insets` around it. Never throws for a finite
 * arena: one the layout solver can't frame readably is framed at `REEF3D_MIN_ARENA` (each side at least that), insets kept.
 */
export function reef3DBoardFrame(input: Reef3DBoardInput): Reef3DBoardFrame {
  const insets: Reef3DInsets = {
    top: Math.max(0, input.insets?.top ?? ZERO.top),
    bottom: Math.max(0, input.insets?.bottom ?? ZERO.bottom),
    left: Math.max(0, input.insets?.left ?? ZERO.left),
    right: Math.max(0, input.insets?.right ?? ZERO.right),
  };
  const arenaW = Number.isFinite(input.width) ? Math.max(0, input.width) : 0;
  const arenaH = Number.isFinite(input.height) ? Math.max(0, input.height) : 0;
  // The real layout first; framed at 320 pt and clipped only when there is none.
  const real = arenaW > 0 && arenaH > 0 ? layoutFor(arenaW + insets.left + insets.right, arenaH + insets.top + insets.bottom, insets, input) : null;
  let layout = real && real.candidates[real.orientation].checks.scoreLineFitsAtOne ? real : null;
  let clamped = false;
  if (!layout) {
    clamped = true;
    const w = Math.max(arenaW, REEF3D_MIN_ARENA.width), h = Math.max(arenaH, REEF3D_MIN_ARENA.height);
    layout = layoutFor(w + insets.left + insets.right, h + insets.top + insets.bottom, insets, input)
      ?? reef3DLayout(REEF3D_MIN_ARENA.width, REEF3D_MIN_ARENA.height, ZERO, 1, input.mode, input.helper, input.streak, { numberFeedback: input.numberFeedback });
  }
  const ox = layout.insets.left, oy = layout.insets.top;
  const at = (r: Reef3DRect) => shift(r, ox, oy);

  // The score line (spec "The score line"): goal left, the score 8 pt after the goal group, the hearts right.
  const sl = layout.band.scoreLine, slRect = at(layout.band.scoreLineRect);
  const scale = sl.multiplier, fontSize = REEF3D_SCORE_FONT_SIZE * scale;
  const goalW = reef3DTextWidthWithMargin(input.goalText, fontSize);
  const scoreW = reef3DTextWidthWithMargin(input.scoreText, fontSize) + (input.mode === "make-ten" ? 6 : 0);
  const mid = slRect.y + REEF3D_SCORE_LINE_HEIGHT / 2;
  const icon = { x: slRect.x, y: mid - REEF3D_GOAL_ICON / 2, width: REEF3D_GOAL_ICON, height: REEF3D_GOAL_ICON };
  const goal = { x: icon.x + REEF3D_GOAL_ICON + REEF3D_GOAL_ICON_GAP, y: slRect.y, width: goalW, height: REEF3D_SCORE_LINE_HEIGHT };
  const score = { x: goal.x + goalW + REEF3D_SCORE_GAP, y: slRect.y, width: scoreW, height: REEF3D_SCORE_LINE_HEIGHT };
  const hearts = { x: slRect.x + slRect.width - REEF3D_HEARTS_WIDTH, y: mid - REEF3D_HEART_SIZE / 2, width: REEF3D_HEARTS_WIDTH, height: REEF3D_HEART_SIZE };

  const lower = layout.band.lower;
  let badge: Reef3DBadgeBox | null = null;
  if (lower.streakBadge) {
    const b = lower.streakBadge, r = at(b.rect);
    const badgeFont = REEF3D_BADGE_FONT_SIZE * b.textScale;
    const shell = { x: r.x, y: r.y + (r.height - REEF3D_BADGE_SHELL_SIZE) / 2, width: REEF3D_BADGE_SHELL_SIZE, height: REEF3D_BADGE_SHELL_SIZE };
    const textX = r.x + REEF3D_BADGE_SHELL_SIZE + REEF3D_BADGE_SHELL_GAP;
    badge = { label: b.label, accessibilityLabel: b.accessibilityLabel, fontSize: badgeFont, rect: r, shell, text: { x: textX, y: r.y, width: Math.max(0, r.x + r.width - textX), height: r.height } };
  }

  const board = at(layout.board), band = at(layout.band.rect), tray = at(layout.tray.rect);
  const totals = { x: slRect.x - 6, y: slRect.y + slRect.height, width: slRect.width + 12, height: REEF3D_NUMBER_ROW_HEIGHT };
  const numberRows = input.mode === "make-ten" && input.numberFeedback !== false ? { totals, sums: { ...totals, y: totals.y + totals.height } } : null;
  const islander = at(lower.islander), pip = at(lower.pip);
  // Pip swims from its resting spot beside the Islander toward the band's right end, behind the badge and short of
  // Finish (spec "The streak badge": Pip swims behind the badge, never over it).
  const pipFrom = pip.x + pip.width / 2;
  const rightEnd = band.x + band.width - 12 - (lower.finish ? REEF3D_BUTTON_SIZE + REEF3D_LOWER_GAP : 0) - REEF3D_PIP_WIDTH / 2;
  const stage: ReefStageLayout = {
    width: layout.window.width - ox - layout.insets.right,
    height: layout.window.height - oy - layout.insets.bottom,
    insets: ZERO,
    orientation: layout.orientation,
    cell: layout.space,
    board,
    band,
    tray,
    trayScale: layout.tray.scale,
    islanderX: islander.x + islander.width / 2,
    pipFrom,
    pipTo: Math.max(pipFrom, rightEnd),
  };

  return {
    layout,
    clamped,
    origin: { x: ox, y: oy },
    arena: { width: stage.width, height: stage.height },
    board,
    band,
    tray,
    slots: layout.tray.slots.map(at),
    scoreLine: { scale, fontSize, lineHeight: sl.lineHeight, rect: slRect, icon, goal, score, hearts },
    numberRows,
    showFit: lower.showFit ? at(lower.showFit) : null,
    finish: lower.finish ? at(lower.finish) : null,
    islander,
    pip,
    badge,
    stage,
  };
}

/** "99,999,999": digits in threes with commas, as the score line draws numbers. */
export function reef3DNumber(n: number): string {
  const v = Math.max(0, Math.floor(Number.isFinite(n) ? n : 0));
  return `${v}`.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** The goal as the score line draws it: "lines/target" in a world, lines cleared in Free Play. */
export function reef3DGoalText(lines: number, target: number | null): string {
  return target === null ? reef3DNumber(lines) : `${Math.min(lines, target)}/${target}`;
}

/** True when two rectangles share any area (touching edges don't count). */
export function reef3DOverlaps(a: Reef3DRect, b: Reef3DRect): boolean {
  const e = 1e-6;
  return a.x < b.x + b.width - e && b.x < a.x + a.width - e && a.y < b.y + b.height - e && b.y < a.y + a.height - e;
}
