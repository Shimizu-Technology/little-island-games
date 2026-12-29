/**
 * A 3D reef round as the shared screen plays it (RB1.13, issue #587). `plays.tsx` hands this to `withReef3D` as the
 * board for every level that plays 3D, so it is only ever drawn behind `REEF_3D`.
 *
 * - **Everything loads with the first 3D round**, never with the arcade: the family-save reads (RoundStore.tsx), the
 *   board with the lagoon, three and the GL surface (Board3D.tsx), and the Pause sheet part (PauseExtra.tsx) load the
 *   first time they draw, and stay loaded, so Try again opens the next reef at once. This file itself imports only
 *   React, the proved seeds and the first-frame wait, so loading `plays.tsx` loads no store, no UI kit and no board.
 * - **The round's first picture:** while that code loads, `FirstFrameWait` keeps the view the round started from on
 *   screen (the hub's round cover), until the board's GL surface draws or the screen's limit, never a bare frame.
 * - **Proved seeds** (RB1.09): a World level plays one of its 8 proved seeds, picked by the screen's start entropy
 *   (`reefScoredSeed`); Free Play plays the raw entropy.
 */
import React, { Suspense, useState } from "react";
import type { ArcadeBoardProps } from "../../../plays";
import type { ArcadeTeachProps } from "../../../PlayTeaching";
import type { ArcadeLevel } from "../../../types";
import { FirstFrameWait } from "../../../kit3d/firstFrame";
import type { Reef3DRoundProps } from "./entry";
import { reefScoredSeed } from "./proved";

const ReefRoundStoreLazy = React.lazy(() => import("./RoundStore").then((m) => ({ default: m.ReefRoundStore })));
const ReefBoard3DLazy = React.lazy(() => import("./Board3D").then((m) => ({ default: m.ReefBoard3D })));
const ReefPauseExtraLazy = React.lazy(() => import("./PauseExtra").then((m) => ({ default: m.ReefPauseExtra })));
const ReefLessonLazy = React.lazy(() => import("./ShowMe").then((m) => ({ default: m.ReefLesson })));

/** The seed a round of `level` plays for the screen's start `entropy`. */
export const reef3DServedSeed = (level: ArcadeBoardProps["level"], entropy: number) => reefScoredSeed(level === "endless" ? "endless" : { id: level.id }, entropy);

function ReefRound3D(p: Reef3DRoundProps) {
  const [seed] = useState(() => reef3DServedSeed(p.level, p.seed));
  return <Suspense fallback={<FirstFrameWait/>}>
    <ReefRoundStoreLazy round={p} board={(reads) => <ReefBoard3DLazy {...p} seed={seed} {...reads}/>}/>
  </Suspense>;
}

/** The board `withReef3D` plays for a level that plays 3D. */
export function reef3DRound(p: Reef3DRoundProps): React.ReactElement {
  return <ReefRound3D {...p}/>;
}

/** The Pause sheet part `withReef3D` shows for a level that plays 3D: the place line and, in Little Island Dev, the frame meter. */
export function reef3DPause(props: { level: ArcadeLevel | "endless" }): React.ReactElement {
  return <Suspense fallback={null}><ReefPauseExtraLazy {...props}/></Suspense>;
}

/** The "Show me" lesson `withReef3D` shows for a level that plays 3D and has one (RB1.17): loaded when the sheet first draws it. */
export function reef3DLesson(props: ArcadeTeachProps): React.ReactElement {
  return <Suspense fallback={null}><ReefLessonLazy {...props}/></Suspense>;
}

/** What `plays.tsx` hands `withReef3D` for the levels that play 3D: the round's board, its Pause sheet part and its lesson. */
export const reef3DParts = { Board3D: reef3DRound, Pause3D: reef3DPause, Teach3D: reef3DLesson } as const;
