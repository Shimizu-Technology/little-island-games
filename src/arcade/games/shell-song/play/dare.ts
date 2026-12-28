/**
 * Shell Song's own reading of the round's dare (SS1.16, issue #615). The shared screen passes the chosen dare as-is
 * (`ArcadeBoardProps.dare`); this game decides what it means for its board. Kept apart from the board so a test can
 * check it against the dare table without loading the 3D board.
 */
import type { ArcadeDare } from '../../../dares';

/** Whether the chosen dare is a listen-only dare (zero Replays allowed), keeping the idle Replay glow off. */
export const isSong3DListenOnlyDare = (dare: ArcadeDare | undefined): boolean =>
  dare?.fact === 'replays' && dare.at === 'most' && dare.value === 0;
