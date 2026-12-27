/**
 * A 3D reef round as the shared screen plays it (RB1.13, issue #587). `plays.tsx` hands this to `withReef3D` as the
 * board for every level that plays 3D, so it is only ever drawn behind `REEF_3D`.
 *
 * - **The board loads with its first round**, never with the arcade: the lagoon, three and the GL surface load the
 *   first time a 3D round draws, and stay loaded, so Try again opens the next reef at once.
 * - **Proved seeds** (RB1.09): a World level plays one of its 8 proved seeds, picked by the screen's start entropy
 *   (`reefScoredSeed`); Free Play plays the raw entropy.
 * - **The first-time hint** shows on a new round of a learner's first round (firstDrop.ts), read from the learner's
 *   Reef progress in the family save, which this never writes.
 * - **Free Play's best**: in solo Free Play, the chosen name's saved best on the family board, so the round can raise
 *   "passed best" when it goes past it, and never for a name with no saved score.
 */
import React, { Suspense, useCallback, useState } from "react";
import { activeLearner } from "../../../../learn/learners";
import { useStore } from "../../../../state/Store";
import type { ArcadeBoardProps } from "../../../plays";
import { arcadeLearner, boardName } from "../../../progress";
import { reef3DFreePlayBest } from "./best";
import { noteReef3DFirstDrop, reef3DShowsFirstDropHint } from "./firstDrop";
import { ReefPauseExtra } from "./PauseExtra";
import { reefScoredSeed } from "./proved";

const ReefBoard3DLazy = React.lazy(() => import("./Board3D").then((m) => ({ default: m.ReefBoard3D })));

/** The seed a round of `level` plays for the screen's start `entropy`. */
export const reef3DServedSeed = (level: ArcadeBoardProps["level"], entropy: number) => reefScoredSeed(level === "endless" ? "endless" : { id: level.id }, entropy);

function ReefRound3D(p: ArcadeBoardProps) {
  const store = useStore(), learner = activeLearner(store.save.learning).id;
  const [seed] = useState(() => reef3DServedSeed(p.level, p.seed));
  // Fixed when the round opens: a resumed round already holds drops, so `savedReef` never shows the hint.
  const [hint] = useState(() => !p.savedReef && reef3DShowsFirstDropHint(arcadeLearner(store.save.arcade, learner).games["reef-builder"], learner, 0));
  const best = p.level === "endless" && p.family.mode === "solo" ? reef3DFreePlayBest(p.scores, boardName(p.family.names[0] ?? "")) : null;
  const firstDrop = useCallback(() => noteReef3DFirstDrop(learner), [learner]);
  return <Suspense fallback={null}>
    <ReefBoard3DLazy {...p} seed={seed} firstDropHint={hint} onFirstDrop={firstDrop} best={best}/>
  </Suspense>;
}

/** The board `withReef3D` plays for a level that plays 3D. */
export function reef3DRound(p: ArcadeBoardProps): React.ReactElement {
  return <ReefRound3D {...p}/>;
}

/** What `plays.tsx` hands `withReef3D` for the levels that play 3D: the round's board and its Pause sheet part. */
export const reef3DParts = { Board3D: reef3DRound, Pause3D: ReefPauseExtra } as const;
