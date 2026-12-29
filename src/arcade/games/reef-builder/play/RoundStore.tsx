/**
 * What a 3D reef round reads from the family save as it opens (RB1.13, issue #587). Round3D.tsx loads this lazily
 * with the board, so `plays.tsx` never loads the store, or anything it needs, with the arcade.
 *
 * - **The first-time hint** shows on a new round of a learner's first round (firstDrop.ts), read from the learner's
 *   Reef progress in the family save, which this never writes.
 * - **Free Play's best**: in solo Free Play, the chosen name's saved best on the family board, so the round can raise
 *   "passed best" when it goes past it, and never for a name with no saved score.
 * - **The frame meter** is fed only in Little Island Dev (`showReef3DFrameMeter`), so a family build's board never reads
 *   the frames shown on screen.
 * - **Haptics** (RB1.14): the app's haptics setting as Home's, Tall Order's and Fruit Splash's read it: Sound and
 *   effects both on, from the family's save as the store gives it to the audio preferences.
 * - **A refused round**: a saved round the board can't play (such as a Make Ten line already at exactly 10) opens a new
 *   round, and that is noted in the launch log the app keeps for a grown-up. The Store has already kept such a record's
 *   bytes aside under `reef-3d-preserved-…` and never offers it, so this happens only if one ever got past it.
 */
import React, { useCallback, useContext, useState } from "react";
import Constants from "expo-constants";
import { AudioPreferences } from "../../../../components/Audio";
import { activeLearner } from "../../../../learn/learners";
import { noteLaunch } from "../../../../state/launchLog";
import { useStore } from "../../../../state/Store";
import type { ArcadeBoardProps } from "../../../plays";
import { arcadeLearner, boardName } from "../../../progress";
import { reef3DFreePlayBest } from "./best";
import { noteReef3DFirstDrop, reef3DShowsFirstDropHint } from "./firstDrop";
import { showReef3DFrameMeter } from "./meter";

/** The round's reads, handed to the board Round3D.tsx draws. */
export type Reef3DRoundReads = { firstDropHint: boolean; onFirstDrop: () => void; best: number | null; measureFrames: boolean; onRefusedSave: () => void; haptics: boolean };

/** The app's haptics setting: it follows the Sound and effects switches together (HD-04). */
export const reef3DHaptics = (settings: { readonly sound?: boolean; readonly effects?: boolean }) => settings.sound === true && settings.effects !== false;

/** Notes in the launch log that a saved round of `level` could not be played, so a new round opened. */
export function noteReef3DRefusedRound(level: ArcadeBoardProps["level"]) {
  try { noteLaunch("reef-round-refused", `A saved Reef Builder round (${level === "endless" ? "Free Play" : level.id}) could not be played, so a new round opened.`); } catch { /* The note is only for a grown-up's log. */ }
}

export function ReefRoundStore({ round, board }: { round: ArcadeBoardProps; board: (reads: Reef3DRoundReads) => React.ReactElement }) {
  const store = useStore(), learner = activeLearner(store.save.learning).id;
  // Fixed when the round opens: a resumed round already holds drops, so `savedReef` never shows the hint.
  const [firstDropHint] = useState(() => !round.savedReef && reef3DShowsFirstDropHint(arcadeLearner(store.save.arcade, learner).games["reef-builder"], learner, 0));
  const best = round.level === "endless" && round.family.mode === "solo" ? reef3DFreePlayBest(round.scores, boardName(round.family.names[0] ?? "")) : null;
  const onFirstDrop = useCallback(() => noteReef3DFirstDrop(learner), [learner]);
  const [measureFrames] = useState(() => showReef3DFrameMeter(Constants.expoConfig));
  const level = round.level;
  const onRefusedSave = useCallback(() => noteReef3DRefusedRound(level), [level]);
  const haptics = reef3DHaptics(useContext(AudioPreferences));
  return board({ firstDropHint, onFirstDrop, best, measureFrames, onRefusedSave, haptics });
}
