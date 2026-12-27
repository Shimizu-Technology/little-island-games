/**
 * Reef Builder 3D's first-time hint (RB1.13, issue #587; spec *Controls and access*, "First-time hint"). Pure.
 *
 * "Drag a coral onto the reef" shows on a learner's first round only, until its first drop, then fades for good. No
 * guidance line stays on screen.
 *
 * - **A learner's first round** is one played while they have no Reef progress at all: no level stars and a best of 0.
 *   Every finished Reef round raises one of those (the finish reducer raises `best` from any round's score), so the
 *   hint never comes back once a round has finished. Nothing new is saved for it: the family save stays as it is.
 * - **Within the app's session**, a learner whose first drop has happened never sees it again, even if that first
 *   round was left unfinished and another one started.
 * - A resumed round already holds drops, so it never shows the hint.
 */

/** The hint fades out over this long after the first drop. */
export const REEF3D_FIRST_DROP_FADE_MS = 400;

/** The learner's Reef progress as the family save keeps it, or undefined when they have none. */
export type Reef3DProgressSeen = { readonly stars: Readonly<Record<string, number | undefined>>; readonly best: number } | undefined;

/** True when this learner has never finished a Reef round. */
export function reef3DFirstRound(progress: Reef3DProgressSeen): boolean {
  if (!progress) return true;
  return progress.best === 0 && !Object.values(progress.stars).some((s) => (s ?? 0) > 0);
}

/** Learners whose first drop has happened in this app session. */
const dropped = new Set<string>();
export const reef3DFirstDropDone = (learner: string) => dropped.has(learner);
export const noteReef3DFirstDrop = (learner: string) => {
  dropped.add(learner);
};
/** For tests: forgets the session's first drops, as a fresh launch does. */
export const forgetReef3DFirstDrops = () => {
  dropped.clear();
};

/** True when a round opening now shows the hint: the learner's first round, no drop yet this session, and no drops in it. */
export function reef3DShowsFirstDropHint(progress: Reef3DProgressSeen, learner: string, moves: number): boolean {
  return moves === 0 && reef3DFirstRound(progress) && !reef3DFirstDropDone(learner);
}

/** The hint's opacity `sinceDropMs` after the first drop (null before it): 1 until then, fading to 0 after. */
export function reef3DFirstDropOpacity(sinceDropMs: number | null): number {
  if (sinceDropMs === null) return 1;
  return Math.max(0, 1 - sinceDropMs / REEF3D_FIRST_DROP_FADE_MS);
}
