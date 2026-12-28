/**
 * Reef Builder 3D pure screen-layout solver (RB1.07, issue #581; spec: "Screen layout",
 * "Header", "The score line", "The streak badge", "Upright rules", "Solving them",
 * "Choosing the layout", "Sideways", "Touch targets").
 *
 * Pure function of `(width, height, safeAreaInsets, textScale, mode, helper, streak)` with
 * zero screen, store, renderer, choose or 2D-game imports and zero clock/random reads.
 *
 * Coordinate frame: every `x` and `y` is in screen points from the window's top-left corner,
 * with `width` and `height` the whole screen. All layout rectangles sit strictly inside the
 * safe-area arena, under a fixed 48 pt "controls" bar (`overlayTop = 48`). Widths in the
 * formulas use the arena width `W = width - insets.left - insets.right`; lift and the upright
 * 82.5% tray anchor use the whole screen height `H = height`.
 *
 * Score-line and streak-badge text widths come directly from `roundHeaderFit.ts`'s Nunito
 * ExtraBold advance table and `MARGIN = 0.95` via its exported `headerLines` function (never
 * copied).
 */
import { headerLines } from "../../../roundHeaderFit";
import { BOARD_SIZE, MAX_CORAL_COLS, TRAY_SIZE } from "./corals";
import { REEF_3D_MAX_STREAK } from "./state";
import { reef3DSidewaysSlotHeight, reef3DSidewaysTrayScale } from "./traySize";

export type Reef3DRect = {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
};

export type Reef3DInsets = {
  readonly top: number;
  readonly bottom: number;
  readonly left: number;
  readonly right: number;
};

export type Reef3DLayoutMode = "world" | "free" | "make-ten";
export type Reef3DOrientation = "upright" | "sideways";

export type Reef3DUprightLimit = "width" | "height";
export type Reef3DSidewaysLimit = "height" | "column-320" | "column-6c";

export type Reef3DLayoutOptions = {
  /** Override goal text measured in the score line (defaults to the mode's widest goal). */
  readonly goalText?: string;
  /** Override score text measured in the score line (defaults to the mode's widest score). */
  readonly scoreText?: string;
  /** The Make Ten lesson shows the reef and tray without the round's feedback rows. */
  readonly numberFeedback?: boolean;
};

/** Fixed 48 pt "controls" bar under the top safe area (`overlayTop = 48`). */
export const REEF3D_OVERLAY_TOP = 48;
/** Standard 12 pt gap (board-to-tray upright, sideways top/bottom margins, score/band side insets). */
export const REEF3D_GAP = 12;
/**
 * The band's least height: the spec's 76 pt, raised 10 pt (lead ruling, RB1.12) so the nursery frame's far
 * rim, overhang and lashings sit below the band's top-aligned 44 pt buttons (28 + 44 + the slim frame's
 * reach of at most 11.7 pt), never under them.
 */
export const REEF3D_BAND_MIN = 86;
export const REEF3D_BAND_MAX = 104;
export const REEF3D_SCORE_LINE_HEIGHT = 28;
export const REEF3D_SCORE_LINE_INSET = 12;
/** Make Ten reserves one row for totals and a second only if the widest feedback doesn't fit alongside the score. */
export const REEF3D_NUMBER_ROW_HEIGHT = REEF3D_SCORE_LINE_HEIGHT + 4;
const REEF3D_NUMBER_ROW_CLEARANCE = 18;
export const REEF3D_CHIP_PADDING = 8;
export const REEF3D_CHIP_GAP = 4;
/** Score line, left to right: the goal icon, its gap, the goal, a gap, the score, and the hearts or sum bubbles. */
export const REEF3D_GOAL_ICON = 20;
export const REEF3D_GOAL_ICON_GAP = 4;
export const REEF3D_SCORE_GAP = 8;
export const REEF3D_SCORE_FEEDBACK_GAP = 8;
export const REEF3D_MAKE_TEN_SCORE_PAD = 6;
/** Fixed icon, gaps and five hearts on the score line: 20 + 4 + 8 + 8 + 88 = 128 pt. */
export const REEF3D_SCORE_LINE_FIXED = REEF3D_GOAL_ICON + REEF3D_GOAL_ICON_GAP + REEF3D_SCORE_GAP + REEF3D_SCORE_FEEDBACK_GAP + 88;
export const REEF3D_SCORE_FONT_SIZE = 15;
export const REEF3D_BADGE_FONT_SIZE = 13;
export const REEF3D_TEXT_SCALE_MIN = 1;
export const REEF3D_TEXT_SCALE_CAP = 1.3;
export const REEF3D_TEXT_SCALE_STEP = 0.01;
/** Nunito natural line height (1.364 em, matching `roundHeaderFit.ts`). */
export const REEF3D_LINE_HEIGHT_EM = 1.364;

/** Lower-band controls and characters (spec: "The streak badge", "Touch targets"). */
export const REEF3D_BUTTON_SIZE = 44;
export const REEF3D_ISLANDER_WIDTH = 64;
export const REEF3D_PIP_WIDTH = 36;
export const REEF3D_BADGE_SHELL_SIZE = 20;
export const REEF3D_BADGE_SHELL_GAP = 4;
export const REEF3D_LOWER_GAP = 8;
export const REEF3D_PIP_BADGE_GAP = 4;
/** Minimum streak count at which the streak badge shows. */
export const REEF3D_STREAK_DISPLAY_MIN = 2;

/** Board, tray and lift ratios (spec: "Upright rules", "Solving them", "Sideways"). */
export const REEF3D_UPRIGHT_BOARD_RATIO = 0.89;
export const REEF3D_TRAY_CENTRE_RATIO = 0.825;
export const REEF3D_TRAY_SCALE = 0.45;
/** Lead spec note, RB1.21: the Make Ten tray holds only single-space Polyps. */
const MAKE_TEN_TRAY_SCALE = 0.8;
export const REEF3D_TRAY_SCALE_MIN = 0.3;
export const REEF3D_TRAY_SLOT_HEIGHT_SPACES = 1.9;
/**
 * A phone held sideways (lead decision, 28 Dec, amending "Sideways"): its tray slot and coral scale come from
 * play/traySize.ts, the one place the rule lives (the lagoon's framing calls it too).
 */
export { REEF3D_SIDEWAYS_PHONE_MAX_HEIGHT, REEF3D_SIDEWAYS_PHONE_TRAY_SCALE, REEF3D_TRAY_MARGIN, reef3DSidewaysPhone } from "./traySize";
/** Widest coral at tray scale: 4 spaces × 0.45 = 1.8 c. */
export const REEF3D_TRAY_SLOT_MIN_WIDTH_SPACES = MAX_CORAL_COLS * REEF3D_TRAY_SCALE;
export const REEF3D_UPRIGHT_BOTTOM_SPARE = 8;
export const REEF3D_LIFT_RATIO = 0.088;
export const REEF3D_LIFT_MIN = 56;
export const REEF3D_LIFT_MAX = 96;
export const REEF3D_SIDEWAYS_MARGIN = 16;
export const REEF3D_SIDEWAYS_GAP = 24;
export const REEF3D_SIDEWAYS_CHROME = REEF3D_SIDEWAYS_MARGIN + REEF3D_SIDEWAYS_GAP + REEF3D_SIDEWAYS_MARGIN;
export const REEF3D_SIDEWAYS_MIN_COLUMN = 320;
export const REEF3D_SIDEWAYS_MIN_COLUMN_SPACES = 6;

const EPS = 1e-9;

/** Default widest goal and score strings per mode (spec: "The score line"). */
export const REEF3D_WIDEST_SCORE_TEXT: Readonly<
  Record<Reef3DLayoutMode, { readonly goalText: string; readonly scoreText: string }>
> = {
  world: { goalText: "15/15", scoreText: "99,999,999" },
  free: { goalText: "9,999", scoreText: "99,999,999" },
  "make-ten": { goalText: "5/5", scoreText: "99,999,999" },
};

const rect = (x: number, y: number, width: number, height: number): Reef3DRect => ({
  x,
  y,
  width,
  height,
});

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

/** Clamps system text scale into `[1.0, 1.3]`, defaulting invalid values to `1.0`. */
export function reef3DClampTextScale(textScale: number): number {
  if (!Number.isFinite(textScale) || textScale <= REEF3D_TEXT_SCALE_MIN) {
    return REEF3D_TEXT_SCALE_MIN;
  }
  return Math.min(textScale, REEF3D_TEXT_SCALE_CAP);
}

/**
 * Lift offset in points: the lifted coral's bottom edge sits `clamp(0.088 * H, 56, 96)` above the
 * fingertip, where `H` is the whole screen height.
 */
export function reef3DLiftOffset(screenHeight: number): number {
  return clamp(REEF3D_LIFT_RATIO * screenHeight, REEF3D_LIFT_MIN, REEF3D_LIFT_MAX);
}

// ---------------------------------------------------------------------------
// Text width measurement via `roundHeaderFit.ts` (zero copied advance tables)
// ---------------------------------------------------------------------------

const ADVANCE_OVER_MARGIN_CACHE = new Map<string, number>();

/**
 * Finds the smallest column width `w >= 0` at which `headerLines(text, size, w, "name")`
 * fits on a single line (`=== 1`). Because `headerLines` compares
 * `(advance * size + tracking * count) <= w * MARGIN`, taking the difference at `size = 2000`
 * and `size = 1000` cancels tracking exactly and yields `advance / MARGIN` directly from
 * `roundHeaderFit.ts` with zero duplicated tables or constants.
 */
function singleLineThreshold(text: string, size: number): number {
  let lo = 0;
  let hi = 1;
  while (headerLines(text, size, hi, "name") !== 1) hi *= 2;
  for (let i = 0; i < 64; i++) {
    const mid = (lo + hi) / 2;
    if (headerLines(text, size, mid, "name") === 1) hi = mid;
    else lo = mid;
  }
  return hi;
}

function charAdvanceOverMargin(ch: string): number {
  const cached = ADVANCE_OVER_MARGIN_CACHE.get(ch);
  if (cached !== undefined) return cached;

  const s1 = 1000;
  const s2 = 2000;
  let value: number;
  if (ch === " ") {
    const zero = charAdvanceOverMargin("0");
    const pairDiff = (singleLineThreshold("0 0", s2) - singleLineThreshold("0 0", s1)) / (s2 - s1);
    value = pairDiff - 2 * zero;
  } else {
    value = (singleLineThreshold(ch, s2) - singleLineThreshold(ch, s1)) / (s2 - s1);
  }
  ADVANCE_OVER_MARGIN_CACHE.set(ch, value);
  return value;
}

/**
 * Measures `text` at `fontSize` in Nunito ExtraBold with `roundHeaderFit.ts`'s `MARGIN` applied
 * (`sum(advance(c)) * fontSize / MARGIN`), using `headerLines` from `roundHeaderFit.ts`.
 */
export function reef3DTextWidthWithMargin(text: string, fontSize: number): number {
  let sum = 0;
  // In Nunito ExtraBold, + and = have the same 600/1000 em advance as the digits. The header table only lists digits.
  for (const ch of text) sum += charAdvanceOverMargin(ch === "+" || ch === "=" ? "0" : ch);
  return sum * fontSize;
}

export function reef3DChipWidth(label: string, fontSize: number): number {
  return Math.ceil(reef3DTextWidthWithMargin(label, fontSize)) + 2 * REEF3D_CHIP_PADDING;
}

type NumberRows = 0 | 1 | 2;

function numberRowsFor(bandWidth: number, textScale: number | null): NumberRows {
  if (textScale === null) return 0;
  const fontSize = REEF3D_SCORE_FONT_SIZE * textScale;
  const { goalText, scoreText } = REEF3D_WIDEST_SCORE_TEXT["make-ten"];
  // Budget the widest score up front so scoring and aiming keep the same board and tray framing.
  const scoreWidth = REEF3D_GOAL_ICON + REEF3D_GOAL_ICON_GAP + REEF3D_SCORE_GAP + REEF3D_MAKE_TEN_SCORE_PAD +
    reef3DTextWidthWithMargin(goalText, fontSize) + reef3DTextWidthWithMargin(scoreText, fontSize);
  const besideScore = bandWidth - 2 * REEF3D_SCORE_LINE_INSET - scoreWidth - REEF3D_SCORE_FEEDBACK_GAP;
  const widest = Math.max(reef3DChipWidth("9 + 9 = 18", fontSize), reef3DChipWidth("That makes 18.", fontSize));
  return 2 * widest + REEF3D_CHIP_GAP <= besideScore ? 1 : 2;
}

const numberBandHeight = (rows: NumberRows) => rows ? rows * REEF3D_NUMBER_ROW_HEIGHT + REEF3D_NUMBER_ROW_CLEARANCE : 0;

// ---------------------------------------------------------------------------
// Score-line budget (spec: "The score line")
// ---------------------------------------------------------------------------

export type Reef3DScoreLineBudget = {
  /** Available horizontal room inside the 12 pt side insets (`bandWidth - 24`). */
  readonly room: number;
  readonly goalText: string;
  readonly scoreText: string;
  /** Chosen text multiplier in `[1.0, 1.3]` in 0.01 steps (clamped to `1.0` even if `fitsAtOne` is false). */
  readonly multiplier: number;
  /** Whole line width in points at `multiplier` (`128 + textWidthWithMargin`). */
  readonly width: number;
  /** Whole line width in points at `1.0×`. */
  readonly widthAtOne: number;
  /** Whole line width in points at `1.3×`. */
  readonly widthAtMax: number;
  /** Drawn line height at `multiplier`: `ceil(1.364 * 15 * multiplier)`, always <= 28 pt. */
  readonly lineHeight: number;
  /** True when the line fits inside `room` at `1.0×` with zero wrap. */
  readonly fitsAtOne: boolean;
  /** True when the line fits inside `room` at `multiplier` with zero wrap. */
  readonly fits: boolean;
};

/**
 * Computes the score-line text budget for `room` points (`bandWidth - 24`), stepping from
 * `min(max(textScale, 1), 1.3)` down by `0.01` to `1.0` until the whole line
 * (`128 + textWidthWithMargin(goal + score, 15 * m)`) fits within `room`.
 */
export function reef3DScoreLineBudget(
  room: number,
  textScale: number,
  goalText: string = REEF3D_WIDEST_SCORE_TEXT.world.goalText,
  scoreText: string = REEF3D_WIDEST_SCORE_TEXT.world.scoreText,
): Reef3DScoreLineBudget {
  const safeRoom = Math.max(0, room);
  const textAtOne =
    reef3DTextWidthWithMargin(goalText, REEF3D_SCORE_FONT_SIZE) +
    reef3DTextWidthWithMargin(scoreText, REEF3D_SCORE_FONT_SIZE);
  const widthAt = (m: number) => REEF3D_SCORE_LINE_FIXED + textAtOne * m;

  const widthAtOne = widthAt(REEF3D_TEXT_SCALE_MIN);
  const widthAtMax = widthAt(REEF3D_TEXT_SCALE_CAP);
  const fitsAtOne = widthAtOne <= safeRoom + EPS;

  const requested = reef3DClampTextScale(textScale);
  // Start from requested (rounded to 0.01 if within 1e-9 of a step) and step down by 0.01 to 1.00.
  let multiplier = REEF3D_TEXT_SCALE_MIN;
  for (
    let m = requested;
    m > REEF3D_TEXT_SCALE_MIN + EPS;
    m = Math.round((m - REEF3D_TEXT_SCALE_STEP) * 100) / 100
  ) {
    if (widthAt(m) <= safeRoom + EPS) {
      multiplier = m;
      break;
    }
  }

  const width = widthAt(multiplier);
  const lineHeight = Math.ceil(REEF3D_LINE_HEIGHT_EM * REEF3D_SCORE_FONT_SIZE * multiplier);
  return {
    room: safeRoom,
    goalText,
    scoreText,
    multiplier,
    width,
    widthAtOne,
    widthAtMax,
    lineHeight,
    fitsAtOne,
    fits: width <= safeRoom + EPS,
  };
}

// ---------------------------------------------------------------------------
// Streak badge and lower-band geometry (spec: "The streak badge")
// ---------------------------------------------------------------------------

export type Reef3DStreakBadge = {
  /** Displayed count, held at 999. */
  readonly count: number;
  readonly label: string;
  /** `"full"` for `"Streak ×N"`, `"short"` for `"×N"`. */
  readonly form: "full" | "short";
  /** VoiceOver label, always `"streak N"`. */
  readonly accessibilityLabel: string;
  /** Text scale applied to the 13 pt label (`min(max(textScale, 1), 1.3)`). */
  readonly textScale: number;
  /** Full badge width including the 20 pt shell, 4 pt gap and measured text. */
  readonly width: number;
  /** Full `"Streak ×N"` width at `textScale`. */
  readonly fullWidth: number;
  /** Short `"×N"` width at `textScale`. */
  readonly shortWidth: number;
  /** Room available for the badge in the lower band. */
  readonly availableWidth: number;
  /** Bounding rectangle strictly inside the lower band. */
  readonly rect: Reef3DRect;
};

export type Reef3DLowerBand = {
  /** Inner rectangle of the lower band (below the 28 pt score line, inside 12 pt side insets). */
  readonly rect: Reef3DRect;
  /** 44×44 pt "Show a fit" button when Helper is on, else null. */
  readonly showFit: Reef3DRect | null;
  /** 44×44 pt "Finish" button in Free Play, else null. */
  readonly finish: Reef3DRect | null;
  /** Islander head and shoulders (64 pt wide, resting inside the band behind the frame's far rim). */
  readonly islander: Reef3DRect;
  /** Pip (36 pt wide, beside the Islander inside the band). */
  readonly pip: Reef3DRect;
  /** Horizontal room available for the streak badge beside Pip. */
  readonly badgeRoom: number;
  /** Streak badge when `mode !== "make-ten"` and `streak >= 2`, else null. */
  readonly streakBadge: Reef3DStreakBadge | null;
};

/** Computes the width of a streak badge label (`20 + 4 + 13 pt text * scale / MARGIN`). */
export function reef3DStreakBadgeWidth(label: string, textScale: number): number {
  const scale = reef3DClampTextScale(textScale);
  return (
    REEF3D_BADGE_SHELL_SIZE +
    REEF3D_BADGE_SHELL_GAP +
    reef3DTextWidthWithMargin(label, REEF3D_BADGE_FONT_SIZE * scale)
  );
}

function buildLowerBand(
  band: Reef3DRect,
  textScale: number,
  mode: Reef3DLayoutMode,
  helper: boolean,
  streak: number,
  feedbackHeight: number,
): Reef3DLowerBand {
  const scale = reef3DClampTextScale(textScale);
  const scoreHeight = REEF3D_SCORE_LINE_HEIGHT + feedbackHeight;
  const lower = rect(
    band.x + REEF3D_SCORE_LINE_INSET,
    band.y + scoreHeight,
    Math.max(0, band.width - 2 * REEF3D_SCORE_LINE_INSET),
    Math.max(0, band.height - scoreHeight),
  );

  // Top-aligned under the score line, so the frame's far rim stays below them.
  const buttonY = lower.y;
  const showFit = helper
    ? rect(lower.x, buttonY, REEF3D_BUTTON_SIZE, REEF3D_BUTTON_SIZE)
    : null;
  const finish =
    mode === "free"
      ? rect(lower.x + lower.width - REEF3D_BUTTON_SIZE, buttonY, REEF3D_BUTTON_SIZE, REEF3D_BUTTON_SIZE)
      : null;

  const contentLeft = lower.x + (showFit ? REEF3D_BUTTON_SIZE + REEF3D_LOWER_GAP : 0);
  const contentRight =
    lower.x + lower.width - (finish ? REEF3D_BUTTON_SIZE + REEF3D_LOWER_GAP : 0);
  const middleRoom = Math.max(0, contentRight - contentLeft);
  const charactersWidth =
    REEF3D_ISLANDER_WIDTH + REEF3D_LOWER_GAP + REEF3D_PIP_WIDTH;
  const badgeRoom = Math.max(0, middleRoom - charactersWidth - REEF3D_PIP_BADGE_GAP);

  const hasBadge =
    mode !== "make-ten" && Number.isFinite(streak) && Math.floor(streak) >= REEF3D_STREAK_DISPLAY_MIN;

  let badgeMeta:
    | {
        count: number;
        label: string;
        form: "full" | "short";
        width: number;
        fullWidth: number;
        shortWidth: number;
      }
    | null = null;

  if (hasBadge) {
    const count = Math.min(REEF_3D_MAX_STREAK, Math.floor(streak));
    const fullLabel = `Streak ×${count}`;
    const shortLabel = `×${count}`;
    const fullWidth = reef3DStreakBadgeWidth(fullLabel, scale);
    const shortWidth = reef3DStreakBadgeWidth(shortLabel, scale);
    const useFull = fullWidth <= badgeRoom + EPS;
    badgeMeta = {
      count,
      label: useFull ? fullLabel : shortLabel,
      form: useFull ? "full" : "short",
      width: useFull ? fullWidth : shortWidth,
      fullWidth,
      shortWidth,
    };
  }

  const groupWidth =
    charactersWidth + (badgeMeta ? REEF3D_PIP_BADGE_GAP + Math.min(badgeMeta.width, badgeRoom) : 0);
  const groupX = contentLeft + Math.max(0, (middleRoom - groupWidth) / 2);

  // Islander head and shoulders sit inside the lower band, flush to the frame's far rim (zero overlap into board).
  const islanderHeight = Math.min(REEF3D_ISLANDER_WIDTH, lower.height);
  const islander = rect(
    groupX,
    lower.y + lower.height - islanderHeight,
    REEF3D_ISLANDER_WIDTH,
    islanderHeight,
  );

  const pipHeight = Math.min(REEF3D_PIP_WIDTH, lower.height);
  const pip = rect(
    islander.x + islander.width + REEF3D_LOWER_GAP,
    lower.y + (lower.height - pipHeight) / 2,
    REEF3D_PIP_WIDTH,
    pipHeight,
  );

  let streakBadge: Reef3DStreakBadge | null = null;
  if (badgeMeta) {
    const badgeHeight = Math.min(
      lower.height,
      Math.max(
        REEF3D_BADGE_SHELL_SIZE,
        Math.ceil(REEF3D_LINE_HEIGHT_EM * REEF3D_BADGE_FONT_SIZE * scale),
      ),
    );
    const drawnWidth = Math.min(badgeMeta.width, badgeRoom);
    streakBadge = {
      count: badgeMeta.count,
      label: badgeMeta.label,
      form: badgeMeta.form,
      accessibilityLabel: `streak ${badgeMeta.count}`,
      textScale: scale,
      width: badgeMeta.width,
      fullWidth: badgeMeta.fullWidth,
      shortWidth: badgeMeta.shortWidth,
      availableWidth: badgeRoom,
      rect: rect(
        pip.x + pip.width + REEF3D_PIP_BADGE_GAP,
        lower.y + (lower.height - badgeHeight) / 2,
        drawnWidth,
        badgeHeight,
      ),
    };
  }

  return {
    rect: lower,
    showFit,
    finish,
    islander,
    pip,
    badgeRoom,
    streakBadge,
  };
}

// ---------------------------------------------------------------------------
// Candidate solvers: upright and sideways (spec: "Solving them", "Choosing the layout")
// ---------------------------------------------------------------------------

export type Reef3DCandidateChecks = {
  /** Positive board space `c > 0` and positive right column where sideways. */
  readonly hasPositiveSpace: boolean;
  /** Each tray slot is at least 1.8 c wide (`4 * 0.45 * c`). */
  readonly slotFitsWidestCoral: boolean;
  /** Score line fits at 1× inside the band's room (widest world cap). */
  readonly scoreLineFitsAtOne: boolean;
  /** Band height is at least 76 pt. */
  readonly bandMeetsMin: boolean;
};

export type Reef3DLayoutCandidate = {
  readonly orientation: Reef3DOrientation;
  readonly space: number;
  readonly limit: Reef3DUprightLimit | Reef3DSidewaysLimit;
  readonly passed: boolean;
  readonly checks: Reef3DCandidateChecks;
  readonly board: Reef3DRect;
  readonly band: Reef3DRect;
  readonly numberRows: NumberRows;
  /** Right column rectangle for sideways layout; null for upright. */
  readonly rightColumn: Reef3DRect | null;
  readonly tray: Reef3DRect;
  readonly trayCentreY: number;
  readonly slots: readonly Reef3DRect[];
  readonly slotWidth: number;
  readonly slotHeight: number;
  readonly boardToTrayGap: number;
  readonly topRowFingerY: number;
  readonly bottomRowFingerY: number;
  readonly spareBelowTray: number;
};


function solveUprightCandidate(
  width: number,
  height: number,
  insets: Reef3DInsets,
  arena: Reef3DRect,
  lift: number,
  feedbackScale: number | null,
): Reef3DLayoutCandidate {
  const barBottom = insets.top + REEF3D_OVERLAY_TOP;
  const numberRows = numberRowsFor(arena.width, feedbackScale);
  const feedbackHeight = numberBandHeight(numberRows);
  const cWidth = (REEF3D_UPRIGHT_BOARD_RATIO * arena.width) / BOARD_SIZE;
  // Exact arithmetic: `(H - safeBottom - T - 106) / 9.9` (the band's minimum, the 12 pt gap and the 8 pt
  // spare) written as `* 10 / 99` to avoid 9.9 binary rounding drift.
  const bandMin = REEF3D_BAND_MIN + feedbackHeight;
  const below = bandMin + REEF3D_GAP + REEF3D_UPRIGHT_BOTTOM_SPARE;
  const cHeight = ((height - insets.bottom - barBottom - below) * 10) / 99;
  const limit: Reef3DUprightLimit = cWidth <= cHeight + EPS ? "width" : "height";
  const c = Math.min(cWidth, cHeight);

  const hasPositiveSpace = Number.isFinite(c) && c > 0 && arena.width > 0;
  const safeC = hasPositiveSpace ? c : 0;
  const boardSize = BOARD_SIZE * safeC;
  const slotHeight = REEF3D_TRAY_SLOT_HEIGHT_SPACES * safeC;
  const halfSlot = slotHeight / 2;

  const tcMin = barBottom + bandMin + boardSize + REEF3D_GAP + halfSlot;
  const tcMax = height - insets.bottom - halfSlot - REEF3D_UPRIGHT_BOTTOM_SPARE;
  const trayCentreY = Math.min(tcMax, Math.max(REEF3D_TRAY_CENTRE_RATIO * height, tcMin));
  const bandHeight = Math.min(
    REEF3D_BAND_MAX + feedbackHeight,
    trayCentreY - halfSlot - REEF3D_GAP - barBottom - boardSize,
  );

  const band = rect(arena.x, barBottom, arena.width, Math.max(0, bandHeight));
  const boardX = arena.x + (arena.width - boardSize) / 2;
  const boardY = barBottom + bandHeight;
  const board = rect(boardX, boardY, boardSize, boardSize);

  const trayTop = trayCentreY - halfSlot;
  const tray = rect(arena.x, trayTop, arena.width, slotHeight);
  const slotWidth = arena.width / TRAY_SIZE;
  const slots = Array.from({ length: TRAY_SIZE }, (_, i) =>
    rect(arena.x + i * slotWidth, trayTop, slotWidth, slotHeight),
  );

  const scoreCheck = reef3DScoreLineBudget(
    band.width - 2 * REEF3D_SCORE_LINE_INSET,
    REEF3D_TEXT_SCALE_MIN,
  );
  const checks: Reef3DCandidateChecks = {
    hasPositiveSpace,
    slotFitsWidestCoral: hasPositiveSpace && slotWidth + EPS >= REEF3D_TRAY_SLOT_MIN_WIDTH_SPACES * safeC,
    scoreLineFitsAtOne: scoreCheck.fitsAtOne,
    bandMeetsMin: bandHeight + EPS >= bandMin,
  };
  const passed =
    checks.hasPositiveSpace &&
    checks.slotFitsWidestCoral &&
    checks.scoreLineFitsAtOne &&
    checks.bandMeetsMin;

  return {
    orientation: "upright",
    space: safeC,
    limit,
    passed,
    checks,
    board,
    band,
    numberRows,
    rightColumn: null,
    tray,
    trayCentreY,
    slots,
    slotWidth,
    slotHeight,
    boardToTrayGap: trayTop - (boardY + boardSize),
    topRowFingerY: boardY + safeC + lift,
    bottomRowFingerY: boardY + boardSize + lift,
    spareBelowTray: height - insets.bottom - (trayTop + slotHeight),
  };
}

function solveSidewaysCandidate(
  width: number,
  height: number,
  insets: Reef3DInsets,
  arena: Reef3DRect,
  lift: number,
  feedbackScale: number | null,
): Reef3DLayoutCandidate {
  const barBottom = insets.top + REEF3D_OVERLAY_TOP;
  const boardTop = barBottom + REEF3D_GAP;
  const cHeight = (height - insets.bottom - REEF3D_GAP - lift - boardTop) / BOARD_SIZE;
  const cCol320 = (arena.width - REEF3D_SIDEWAYS_CHROME - REEF3D_SIDEWAYS_MIN_COLUMN) / BOARD_SIZE;
  const cCol6c =
    (arena.width - REEF3D_SIDEWAYS_CHROME) / (BOARD_SIZE + REEF3D_SIDEWAYS_MIN_COLUMN_SPACES);

  const c = Math.min(cHeight, cCol320, cCol6c);
  let limit: Reef3DSidewaysLimit;
  if (cHeight <= cCol320 + EPS && cHeight <= cCol6c + EPS) {
    limit = "height";
  } else if (cCol320 <= cCol6c + EPS) {
    limit = "column-320";
  } else {
    limit = "column-6c";
  }

  const hasPositiveSpace = Number.isFinite(c) && c > 0;
  const safeC = hasPositiveSpace ? c : 0;
  const boardSize = BOARD_SIZE * safeC;
  const boardX = arena.x + REEF3D_SIDEWAYS_MARGIN;
  const board = rect(boardX, boardTop, boardSize, boardSize);

  const colX = boardX + boardSize + REEF3D_SIDEWAYS_GAP;
  const colWidth = arena.width - REEF3D_SIDEWAYS_CHROME - boardSize;
  const numberRows = numberRowsFor(colWidth, feedbackScale);
  const feedbackHeight = numberBandHeight(numberRows);
  const trayBottom = height - insets.bottom - REEF3D_GAP;
  // The slot never reaches past the band and the 12 pt gap above it.
  const bandMax = REEF3D_BAND_MAX + feedbackHeight;
  const slotHeight = reef3DSidewaysSlotHeight(height, safeC, REEF3D_TRAY_SLOT_HEIGHT_SPACES * safeC, trayBottom - boardTop - bandMax - REEF3D_GAP);
  const trayTop = trayBottom - slotHeight;
  const trayCentreY = trayTop + slotHeight / 2;

  const bandHeight = Math.min(bandMax, trayTop - REEF3D_GAP - boardTop);
  const band = rect(colX, boardTop, Math.max(0, colWidth), Math.max(0, bandHeight));
  const rightColumn = rect(colX, boardTop, Math.max(0, colWidth), Math.max(0, trayBottom - boardTop));
  const tray = rect(colX, trayTop, Math.max(0, colWidth), slotHeight);
  const slotWidth = Math.max(0, colWidth) / TRAY_SIZE;
  const slots = Array.from({ length: TRAY_SIZE }, (_, i) =>
    rect(colX + i * slotWidth, trayTop, slotWidth, slotHeight),
  );

  const scoreCheck = reef3DScoreLineBudget(
    colWidth - 2 * REEF3D_SCORE_LINE_INSET,
    REEF3D_TEXT_SCALE_MIN,
  );
  const checks: Reef3DCandidateChecks = {
    hasPositiveSpace: hasPositiveSpace && colWidth > 0,
    slotFitsWidestCoral:
      hasPositiveSpace &&
      colWidth > 0 &&
      slotWidth + EPS >= REEF3D_TRAY_SLOT_MIN_WIDTH_SPACES * safeC,
    scoreLineFitsAtOne: colWidth > 0 && scoreCheck.fitsAtOne,
    bandMeetsMin: bandHeight + EPS >= REEF3D_BAND_MIN + feedbackHeight,
  };
  const passed =
    checks.hasPositiveSpace &&
    checks.slotFitsWidestCoral &&
    checks.scoreLineFitsAtOne &&
    checks.bandMeetsMin;

  return {
    orientation: "sideways",
    space: safeC,
    limit,
    passed,
    checks,
    board,
    band,
    numberRows,
    rightColumn,
    tray,
    trayCentreY,
    slots,
    slotWidth,
    slotHeight,
    boardToTrayGap: colX - (boardX + boardSize),
    topRowFingerY: boardTop + safeC + lift,
    bottomRowFingerY: boardTop + boardSize + lift,
    spareBelowTray: height - insets.bottom - trayBottom,
  };
}

// ---------------------------------------------------------------------------
// Public layout output and solver
// ---------------------------------------------------------------------------

export type Reef3DLayout = {
  readonly window: { readonly width: number; readonly height: number };
  readonly insets: Reef3DInsets;
  /** Safe-area arena rectangle inside the screen. */
  readonly arena: Reef3DRect;
  /** Fixed 48 pt "controls" header bar (`overlayTop = 48`). */
  readonly bar: Reef3DRect;
  readonly overlayTop: typeof REEF3D_OVERLAY_TOP;
  readonly mode: Reef3DLayoutMode;
  readonly helper: boolean;
  readonly streak: number;
  readonly textScale: number;
  readonly orientation: Reef3DOrientation;
  /** True only when neither candidate passed and the upright fallback was used. */
  readonly fallback: boolean;
  /** Both computed candidates before selection. */
  readonly candidates: {
    readonly upright: Reef3DLayoutCandidate;
    readonly sideways: Reef3DLayoutCandidate;
  };
  /** Chosen board space size `c` in points. */
  readonly space: number;
  /** Lifted coral bottom-edge offset `L = clamp(0.088 * H, 56, 96)` in points. */
  readonly lift: number;
  readonly board: Reef3DRect;
  readonly band: {
    readonly rect: Reef3DRect;
    readonly numberRows: NumberRows;
    readonly scoreLineRect: Reef3DRect;
    readonly scoreLine: Reef3DScoreLineBudget;
    readonly lower: Reef3DLowerBand;
  };
  /** Right column rectangle when `orientation === "sideways"`, else null. */
  readonly rightColumn: Reef3DRect | null;
  readonly tray: {
    readonly rect: Reef3DRect;
    readonly centreY: number;
    /** Tray centre as a share of whole screen height `H` (`centreY / height`). */
    readonly centreShare: number;
    /** Tray scale: 0.8 in Make Ten, otherwise 0.45 normally, up to 0.7 on a sideways phone, or >= 0.30 in fallback. */
    readonly scale: number;
    readonly slotWidth: number;
    readonly slotHeight: number;
    readonly slots: readonly Reef3DRect[];
  };
  readonly boardToTrayGap: number;
  readonly topRowFingerY: number;
  readonly bottomRowFingerY: number;
  readonly spareBelowTray: number;
};

/**
 * Pure Reef Builder 3D screen-layout solver.
 *
 * Signature: `(width, height, safeAreaInsets, textScale, mode, helper, streak, options?)`.
 * Operates strictly inside the safe-area arena under the fixed 48 pt "controls" header, computes
 * both upright and sideways candidates, checks the three spec rules, picks the passing candidate
 * with the larger space `c` (upright on a tie), and falls back to upright with tray scale
 * `>= 0.30 c` if neither passes.
 */
export function reef3DLayout(
  width: number,
  height: number,
  safeAreaInsets: Reef3DInsets,
  textScale: number,
  mode: Reef3DLayoutMode,
  helper: boolean,
  streak: number,
  options: Reef3DLayoutOptions = {},
): Reef3DLayout {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new RangeError(`Invalid window size: ${width}×${height}`);
  }
  const insets: Reef3DInsets = {
    top: Math.max(0, safeAreaInsets.top),
    bottom: Math.max(0, safeAreaInsets.bottom),
    left: Math.max(0, safeAreaInsets.left),
    right: Math.max(0, safeAreaInsets.right),
  };
  const arena = rect(
    insets.left,
    insets.top,
    width - insets.left - insets.right,
    height - insets.top - insets.bottom,
  );
  if (arena.width <= 0 || arena.height <= REEF3D_OVERLAY_TOP) {
    throw new RangeError(`Safe-area arena too small for Reef 3D layout: ${arena.width}×${arena.height}`);
  }

  const clampedTextScale = reef3DClampTextScale(textScale);
  const bar = rect(arena.x, arena.y, arena.width, REEF3D_OVERLAY_TOP);
  const lift = reef3DLiftOffset(height);

  const feedbackScale = mode === "make-ten" && options.numberFeedback !== false ? clampedTextScale : null;
  const upright = solveUprightCandidate(width, height, insets, arena, lift, feedbackScale);
  const sideways = solveSidewaysCandidate(width, height, insets, arena, lift, feedbackScale);

  let chosen: Reef3DLayoutCandidate;
  let fallback = false;
  if (upright.passed && sideways.passed) {
    // Larger space wins; upright on a tie (guarded against floating-point dust).
    chosen = sideways.space > upright.space + EPS ? sideways : upright;
  } else if (upright.passed) {
    chosen = upright;
  } else if (sideways.passed) {
    chosen = sideways;
  } else {
    if (!upright.checks.hasPositiveSpace) {
      throw new RangeError(`Window ${width}×${height} cannot hold a Reef 3D board`);
    }
    chosen = upright;
    fallback = true;
  }

  const trayScale = mode === "make-ten" ? MAKE_TEN_TRAY_SCALE : fallback
    ? clamp(chosen.slotWidth / (MAX_CORAL_COLS * chosen.space), REEF3D_TRAY_SCALE_MIN, REEF3D_TRAY_SCALE)
    : chosen.orientation === "sideways"
      ? reef3DSidewaysTrayScale(height, chosen.space, chosen.slotWidth, chosen.slotHeight, REEF3D_TRAY_SCALE)
      : REEF3D_TRAY_SCALE;

  const defaults = REEF3D_WIDEST_SCORE_TEXT[mode];
  const goalText = options.goalText ?? defaults.goalText;
  const scoreText = options.scoreText ?? defaults.scoreText;
  const scoreLineRect = rect(
    chosen.band.x + REEF3D_SCORE_LINE_INSET,
    chosen.band.y,
    Math.max(0, chosen.band.width - 2 * REEF3D_SCORE_LINE_INSET),
    REEF3D_SCORE_LINE_HEIGHT,
  );
  const scoreLine = reef3DScoreLineBudget(scoreLineRect.width, clampedTextScale, goalText, scoreText);
  const lower = buildLowerBand(chosen.band, clampedTextScale, mode, helper, streak, numberBandHeight(chosen.numberRows));

  return {
    window: { width, height },
    insets,
    arena,
    bar,
    overlayTop: REEF3D_OVERLAY_TOP,
    mode,
    helper,
    streak,
    textScale: clampedTextScale,
    orientation: chosen.orientation,
    fallback,
    candidates: { upright, sideways },
    space: chosen.space,
    lift,
    board: chosen.board,
    band: {
      rect: chosen.band,
      numberRows: chosen.numberRows,
      scoreLineRect,
      scoreLine,
      lower,
    },
    rightColumn: chosen.rightColumn,
    tray: {
      rect: chosen.tray,
      centreY: chosen.trayCentreY,
      centreShare: chosen.trayCentreY / height,
      scale: trayScale,
      slotWidth: chosen.slotWidth,
      slotHeight: chosen.slotHeight,
      slots: chosen.slots,
    },
    boardToTrayGap: chosen.boardToTrayGap,
    topRowFingerY: chosen.topRowFingerY,
    bottomRowFingerY: chosen.bottomRowFingerY,
    spareBelowTray: chosen.spareBelowTray,
  };
}
