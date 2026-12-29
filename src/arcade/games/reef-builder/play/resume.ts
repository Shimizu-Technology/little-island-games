/**
 * How a 3D reef round opens (RB1.13, issue #587; spec *Score, stars, saves and dares*, items 3–5, and *Pausing,
 * leaving and turning*). Pure.
 *
 * - **A new round** starts from the level, the seed and Helper: the shared screen's start entropy is mapped to one of
 *   the level's 8 proved seeds by the caller (`reefScoredSeed`); Free Play keeps the raw entropy.
 * - **A device record's round** (`version: 1`) resumes exactly as it was left, with its own Helper and hearts
 *   (`resumeReef3DRuntime`): a `playing` round plays on, a `cleared` round replays its 1.2 s win from the start, an
 *   `over` round its 1.6 s out-of-hearts ending, and a `stopped` Free Play round opens ended. The Store has already
 *   checked the state with `validReef3DState`; one that fails here is never played.
 * - **Today's v2 round** (`version: 2`, from the family save) is converted once with `fromSavedReef`, which settles any
 *   line the 3D rule calls complete as a welcome-back clear. One that reaches its target opens straight into the win.
 * - **A Make Ten line already at exactly 10** (lead note from RB1.08): `validReef3DState` refuses such a state, so the
 *   Store keeps that record's bytes aside and never offers it (R6), and Continue falls back to the v2 session or a
 *   fresh Start. If such a state ever reached the board, it opens a fresh round instead of playing it, so the planning
 *   bot never meets a board the engine would clear on the next drop. Nothing earned is in a record, so nothing earned
 *   is lost either way.
 *
 * `opened` says which happened, so the board knows whether the round is new.
 */
import { createReef3DRuntime, resumeReef3DRuntime, type Reef3DRuntime } from "./engine3d";
import { createReef3DFx, reef3DWelcomeFx, type Reef3DFx } from "./celebrate";
import { fromSavedReef, type SavedV2ReefState } from "./fromSavedReef";
import { validReef3DState, type Reef3DLevelId, type Reef3DState } from "./state";

export type Reef3DOpening = {
  readonly runtime: Reef3DRuntime;
  readonly fx: Reef3DFx;
  /** "new" for a fresh round, "record" for a device record's round, "converted" for a v2 round converted now. */
  readonly opened: "new" | "record" | "converted";
};

/** A saved round as the shared screen hands it to the board: the device record's 3D state, or today's v2 state. */
export type Reef3DSaved = Reef3DState | { readonly version: 2 } | undefined;

/** The saved state, if it can be played as a round of `level`: a valid 3D state, or a v2 state that converts. */
function reef3DSavedRound(level: Reef3DLevelId, saved: Reef3DSaved): { state: Reef3DState; opened: "record" | "converted"; fx: Reef3DFx } | null {
  if (!saved || typeof saved !== "object") return null;
  if (saved.version === 1) {
    return validReef3DState(saved) && saved.level === level ? { state: saved, opened: "record", fx: createReef3DFx() } : null;
  }
  if (saved.version === 2) {
    const state = saved as SavedV2ReefState;
    const converted = fromSavedReef({ version: 1, game: "reef-builder", round: "resumed", state });
    return converted && converted.level === level ? {
      state: converted.state, opened: "converted",
      fx: reef3DWelcomeFx(converted.welcomeClear, state.appearance, converted.welcomePoints),
    } : null;
  }
  return null;
}

/** The round the board opens: the saved one when it can be played, else a new round from `seed` and `helper`. */
export function reef3DOpening(level: Reef3DLevelId, seed: number, helper: boolean, saved?: Reef3DSaved): Reef3DOpening {
  const resumed = reef3DSavedRound(level, saved);
  if (resumed) return { runtime: resumeReef3DRuntime(resumed.state), opened: resumed.opened, fx: resumed.fx };
  return { runtime: createReef3DRuntime(level, seed, helper), opened: "new", fx: createReef3DFx() };
}
