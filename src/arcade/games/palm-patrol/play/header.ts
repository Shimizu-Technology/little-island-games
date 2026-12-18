/**
 * Palm Patrol's header while a round plays (spec: "HUD" and "Safe-area framing arithmetic"). The 3D grove
 * wants a slim, panel-free 48 pt bar that shows only Wave, hearts and score, with no title. The shared
 * "controls" mode is exactly that: Back and Pause in a bar 48 pt below the top safe area, with a middle that
 * lets taps through to the board, which draws its own stats there. On a short landscape screen (wider than high,
 * and 450 pt high or less) the header moves into the side margins ("side"), so the grove keeps its full height. Today's 2D board
 * keeps today's header.
 */
import type { ArcadeHeaderMode } from '../../../plays';
import type { ArcadeLevel } from '../../../types';
import { SHORT_LANDSCAPE_MAX_H } from '../three/view';
import { PALM_3D, playsPalm3D, type PalmSwitch } from './choose';

export function palmHeaderMode(
  level: Pick<ArcadeLevel, 'id' | 'world'> | 'endless',
  view: { width: number; height: number; players: 1 | 2 },
  on: PalmSwitch = PALM_3D
): ArcadeHeaderMode | undefined {
  if (!playsPalm3D(level, on)) return undefined;
  // The same test as the grove's own framing (`groveFraming`), so the header and the HUD always agree.
  return view.width > view.height && view.height <= SHORT_LANDSCAPE_MAX_H ? 'side' : 'controls';
}
