/**
 * What a 3D reef round reads from the family save as it opens (RB1.13, issue #587). Round3D.tsx loads this lazily
 * with the board, so `plays.tsx` never loads the store, or anything it needs, with the arcade.
 *
 * - **The first-time hint** shows on a new round of a learner's first round (firstDrop.ts), read from the learner's
 *   Reef progress in the family save, which this never writes.
 * - **Free Play's best**: in solo Free Play, the chosen name's saved best on the family board, so the round can raise
 *   "passed best" when it goes past it, and never for a name with no saved score.
 */
import React, { useCallback, useState } from "react";
import { activeLearner } from "../../../../learn/learners";
import { useStore } from "../../../../state/Store";
import type { ArcadeBoardProps } from "../../../plays";
import { arcadeLearner, boardName } from "../../../progress";
import { reef3DFreePlayBest } from "./best";
import { noteReef3DFirstDrop, reef3DShowsFirstDropHint } from "./firstDrop";

/** The round's reads, handed to the board Round3D.tsx draws. */
export type Reef3DRoundReads = { firstDropHint: boolean; onFirstDrop: () => void; best: number | null };

export function ReefRoundStore({ round, board }: { round: ArcadeBoardProps; board: (reads: Reef3DRoundReads) => React.ReactElement }) {
  const store = useStore(), learner = activeLearner(store.save.learning).id;
  // Fixed when the round opens: a resumed round already holds drops, so `savedReef` never shows the hint.
  const [firstDropHint] = useState(() => !round.savedReef && reef3DShowsFirstDropHint(arcadeLearner(store.save.arcade, learner).games["reef-builder"], learner, 0));
  const best = round.level === "endless" && round.family.mode === "solo" ? reef3DFreePlayBest(round.scores, boardName(round.family.names[0] ?? "")) : null;
  const onFirstDrop = useCallback(() => noteReef3DFirstDrop(learner), [learner]);
  return board({ firstDropHint, onFirstDrop, best });
}
