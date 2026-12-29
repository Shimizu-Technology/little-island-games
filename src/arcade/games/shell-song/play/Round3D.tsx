/**
 * A 3D Shell Song round as the shared screen plays it (SS1.16, issue #615). `entry.tsx` (`withSong3D`) uses this for
 * every level that plays 3D, so it is only ever drawn behind `SONG_3D`.
 *
 * - **Everything loads with the first 3D round**, never with the arcade: the board with the shore, three and the GL
 *   surface (`RoundBoard.tsx` -> `Board3D.tsx`), and the Pause sheet part (`PauseExtra.tsx`) load the first time they
 *   draw, and stay loaded, so Try again opens the next shore at once (well inside 0.15 s). This file itself imports
 *   React and the round-cover context, which has no other runtime dependency.
 * - **Proved seeds** (SS1.07): `Board3D.tsx` maps each world level's start entropy to one of its 8 proved seeds
 *   through `songScoredSeed`, and keeps Free Play's raw entropy.
 */
import React, { Suspense } from 'react';
import { FirstFrameWait } from '../../../kit3d/firstFrame';
import type { ArcadeBoardProps } from '../../../plays';
import type { ArcadeTeachProps } from '../../../PlayTeaching';
import type { ArcadeLevel } from '../../../types';

const SongRoundBoardLazy = React.lazy(() => import('./RoundBoard').then(m => ({ default: m.SongRoundBoard })));
const SongPauseExtraLazy = React.lazy(() => import('./PauseExtra').then(m => ({ default: m.SongPauseExtra })));
const SongLessonLazy = React.lazy(() => import('./ShowMe').then(m => ({ default: m.SongLesson })));

/** Shared teaching frame content. The screen picks this only when the entry's ownLesson is true. */
export function song3DLesson(props: ArcadeTeachProps): React.ReactElement {
  return <Suspense fallback={null}><SongLessonLazy {...props}/></Suspense>;
}

/** The board `withSong3D` plays for a level that plays 3D. */
export function song3DRound(p: ArcadeBoardProps): React.ReactElement {
  return <Suspense fallback={<FirstFrameWait/>}><SongRoundBoardLazy {...p}/></Suspense>;
}

/** The Pause sheet part `withSong3D` shows for a level that plays 3D: the place line and, in Little Island Dev, the frame meter. */
export function song3DPause(props: { level: ArcadeLevel | 'endless' }): React.ReactElement {
  return <Suspense fallback={null}><SongPauseExtraLazy {...props}/></Suspense>;
}

/** What `withSong3D` uses for the levels that play 3D: the round's board and its Pause sheet part. */
export const song3DParts = { Board3D: song3DRound, Pause3D: song3DPause } as const;
