/**
 * Pure conversion from a structural v2 `ReefSession` into a validated 3D round.
 *
 * Imports nothing from the 2D engine or `progress.ts`: the v2 session shape is declared
 * locally as a structural type. Looks up the 3D level by `session.state.level.id` for
 * target/pool/hearts (never playing the frozen 2D level object; `"endless"` stays `"endless"`),
 * keeps the session's own `rocks`, marks every preserved tray slot as `source: "converted"`,
 * resets hearts/streak/tides, and runs one-shot welcome-back settlement via `clearReefLines`
 * directly. Never mutates its input.
 */
import { applyReefClear, type ReefClearResult } from "./clear";
import { BOARD_CELLS, findCoralByCells, TRAY_SIZE } from "./corals";
import { reef3DLevel } from "./levels3d";
import {
  REEF_3D_SCORE_CAP,
  REEF_3D_STATE_VERSION,
  rulesForReef3DLevel,
  validReef3DBoardAndAppearance,
  validReef3DState,
  type Reef3DLevelId,
  type Reef3DRules,
  type Reef3DState,
  type Reef3DTrayPiece,
} from "./state";

/** Structural type matching a v2 tray piece without importing the 2D engine. */
export type SavedV2CoralPiece = {
  readonly cells: readonly (readonly [number, number])[];
  readonly value: number;
  readonly color: number;
};

/** Structural type matching a v2 level object without importing the 2D engine. */
export type SavedV2ReefLevel = {
  readonly id: string;
  readonly rocks?: readonly number[];
  readonly targetSum?: number;
};

/** Structural type matching a v2 `ReefState` without importing the 2D engine. */
export type SavedV2ReefState = {
  readonly version: 2;
  readonly appearance: readonly number[];
  readonly level: SavedV2ReefLevel | "endless";
  readonly board: readonly number[];
  readonly fish: readonly number[];
  readonly pieces: readonly (SavedV2CoralPiece | null)[];
  readonly seed: number;
  readonly helper: boolean;
  readonly moves: number;
  readonly lines: number;
  readonly rescued: number;
  readonly score: number;
  readonly status: "playing" | "cleared" | "full" | "stopped";
  readonly event: number;
  readonly lastClear: readonly number[];
  readonly lastFish: number;
  readonly lastFishCells: readonly number[];
  readonly lastPoints: number;
  readonly message: string;
  readonly helped?: boolean;
};

/** Structural type matching a v2 `ReefSession` without importing `progress.ts`. */
export type SavedV2ReefSession = {
  readonly version: 1;
  readonly game: "reef-builder";
  readonly round: string;
  readonly state: SavedV2ReefState;
  readonly dare?: number;
};

export type ConvertedReef3D = {
  /** Preserved round ID from the v2 session. */
  readonly round: string;
  /** Resolved 3D level ID (`w1-1`..`w6-8`, `learn-1`..`learn-8`, or `"endless"`). */
  readonly level: Reef3DLevelId;
  /** Preserved dare slot ID, omitted when none was active. */
  readonly dare?: number;
  /** Validated 3D round state after one-shot welcome-back settlement. */
  readonly state: Reef3DState;
  /** Lines and freed fish cleared during welcome-back settlement (empty when none cleared). */
  readonly welcomeClear: ReefClearResult;
  /** Base points added by welcome-back settlement (`lines * 80 + fish * 50`, no cells or streak). */
  readonly welcomePoints: number;
};

const ROUND_ID_RE = /^[a-zA-Z0-9-]{1,80}$/;

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const isInt = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;

/**
 * Converts a v2 `ReefSession` into a validated 3D round, running one-shot welcome-back
 * settlement for any rocky lines that are now complete under Q4. Returns `null` if the
 * input is malformed, uses an unknown level ID, or fails `validReef3DState`.
 * Never mutates `session`.
 */
export function fromSavedReef(session: SavedV2ReefSession): ConvertedReef3D | null {
  if (!isObject(session)) return null;
  if (session.version !== 1 || session.game !== "reef-builder") return null;
  if (typeof session.round !== "string" || !ROUND_ID_RE.test(session.round)) return null;
  if (session.dare !== undefined && !isInt(session.dare, 0, REEF_3D_SCORE_CAP)) return null;

  const s = session.state;
  if (!isObject(s) || s.version !== 2 || s.status !== "playing") return null;
  if (typeof s.helper !== "boolean") return null;
  if (s.helped !== undefined && typeof s.helped !== "boolean") return null;
  if (!isInt(s.seed, 0, 0xffffffff)) return null;
  if (
    !isInt(s.moves, 0, REEF_3D_SCORE_CAP) ||
    !isInt(s.lines, 0, REEF_3D_SCORE_CAP) ||
    !isInt(s.rescued, 0, REEF_3D_SCORE_CAP) ||
    !isInt(s.score, 0, REEF_3D_SCORE_CAP)
  ) {
    return null;
  }

  // Resolve target/pool/hearts from the 3D level by id ("endless" stays "endless"),
  // while keeping the saved session's own rocks so a future 3D rock retune never breaks conversion.
  let levelId: Reef3DLevelId;
  let rules: Reef3DRules;
  if (s.level === "endless") {
    if (session.dare !== undefined) return null;
    levelId = "endless";
    rules = rulesForReef3DLevel("endless");
  } else {
    if (!isObject(s.level) || typeof s.level.id !== "string") return null;
    const targetLevel = reef3DLevel(s.level.id);
    if (!targetLevel) return null;
    levelId = targetLevel.id;

    let sessionRocks: number[];
    if (s.level.rocks === undefined) {
      sessionRocks = [];
    } else {
      if (
        !Array.isArray(s.level.rocks) ||
        s.level.rocks.length >= BOARD_CELLS ||
        !s.level.rocks.every((idx) => isInt(idx, 0, BOARD_CELLS - 1)) ||
        new Set(s.level.rocks).size !== s.level.rocks.length
      ) {
        return null;
      }
      sessionRocks = [...s.level.rocks];
    }
    rules = { ...rulesForReef3DLevel(targetLevel), rocks: sessionRocks };
  }

  if (!Array.isArray(s.fish)) return null;
  if (!Array.isArray(s.pieces) || s.pieces.length !== TRAY_SIZE) return null;

  // Validate input board, appearance and fish BEFORE welcome-back settlement clears cells.
  const rockSet = new Set<number>(rules.rocks);
  const hasTargetSum = rules.targetSum !== undefined;
  if (!validReef3DBoardAndAppearance(s.board, s.appearance, rockSet, hasTargetSum)) return null;
  if (new Set(s.fish).size !== s.fish.length) return null;
  if (!s.fish.every((idx) => isInt(idx, 0, BOARD_CELLS - 1) && !rockSet.has(idx) && s.board[idx] > 0)) {
    return null;
  }

  // Convert tray pieces by exact cell silhouette; mark every preserved slot as "converted".
  const convertedPieces: (Reef3DTrayPiece | null)[] = [];
  for (const raw of s.pieces) {
    if (raw === null) {
      convertedPieces.push(null);
      continue;
    }
    if (!isObject(raw)) return null;
    const coral = findCoralByCells(raw.cells);
    if (!coral) return null;
    if (!isInt(raw.value, 1, 9) || !isInt(raw.color, 0, 3)) return null;
    convertedPieces.push({
      shape: coral.index,
      value: raw.value,
      color: raw.color,
      source: "converted",
    });
  }
  if (!convertedPieces.some((p) => p !== null)) return null;

  // One-shot welcome-back settlement via the single canonical rock-line clear rule.
  const settled = applyReefClear(s.board, s.appearance, s.fish, {
    rocks: rules.rocks,
    targetSum: rules.targetSum,
  });

  const welcomeClear = settled.clear;
  const welcomePoints = welcomeClear.count * 80 + welcomeClear.freedFish.length * 50;

  const lines = s.lines + welcomeClear.count;
  const rescued = s.rescued + welcomeClear.freedFish.length;
  const score = Math.min(REEF_3D_SCORE_CAP, s.score + welcomePoints);
  const helper = s.helper;
  const helped = Boolean(s.helper || s.helped);
  const hearts = rules.hearts === 0 ? 0 : helper ? rules.helperHearts : rules.hearts;
  const status = rules.target !== null && lines >= rules.target ? "cleared" : "playing";

  const state: Reef3DState = {
    version: REEF_3D_STATE_VERSION,
    level: levelId,
    rules,
    board: settled.board,
    appearance: settled.appearance,
    fish: settled.fish,
    pieces: convertedPieces,
    seed: s.seed >>> 0,
    helper,
    helped,
    hearts,
    tides: 0,
    streak: 0,
    emptyDrops: 0,
    moves: s.moves,
    lines,
    rescued,
    score,
    pastTen: 0,
    status,
    lastClear: [...welcomeClear.cells],
    lastFishCells: [...welcomeClear.freedFish],
    lastPoints: welcomePoints,
  };

  if (!validReef3DState(state)) return null;

  return {
    round: session.round,
    level: levelId,
    ...(session.dare !== undefined ? { dare: session.dare } : {}),
    state,
    welcomeClear,
    welcomePoints,
  };
}
