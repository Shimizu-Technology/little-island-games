/**
 * How far the nursery frame reaches on screen around the reef (RB1.12). Pure functions of a stage layout,
 * shared by the lagoon world, which draws the frame, and the layout tests, which keep the frame below the
 * 48 pt bar and clear of the band's buttons on every window.
 */
import { CORAL_PARTS, coralInkFor, FRAME_OVERHANG, HALO_SIZE, LASHING_LIFT, LASHING_RADIUS, LASHING_REACH, SAND_DEPTH, SAND_SIZE } from './pieces';
import { COS_PITCH, SCORE_LINE_PT, SIN_PITCH, type ReefStageLayout } from './view';

/**
 * The far rim's bamboo: pole radius in screen points, so the band keeps its room on every screen. Upright
 * with a band of at least FULL_POLE_BAND_PT, the full pole. Otherwise the frame has a fixed room above the
 * board: sideways, the SIDEWAYS_ROOM_PT between the bar and the board; on a short upright band, what lies
 * below the band's buttons. There the pole grows with the space size, from the slim one up to the full one,
 * as far as the frame still fits in that room with FRAME_SPARE_PT to spare: big spaces draw a little less
 * past their middle than small ones do, which leaves the pole more room.
 */
export const POLE_RADIUS_PT = 6.5;
export const SLIM_POLE_RADIUS_PT = 3.5;
export const FULL_POLE_BAND_PT = 96;
/** Clear space (pt) between the frame's ink and what the reef draws inside it. */
export const RIM_GAP_PT = 0.5;
/** The frame's cartoon outline, in points (the poles are sized in points too). */
export const FRAME_INK_PT = 1.8;
/** Sideways, the room (pt) between the bar and the board's top. */
export const SIDEWAYS_ROOM_PT = 12;
/** The band's buttons (layout.ts), top-aligned under the score line. */
export const BAND_BUTTON_PT = 44;
/** What the frame leaves clear (pt) below the bar or the band's buttons. */
export const FRAME_SPARE_PT = 0.8;
/** The room (pt) above the board the frame must fit in, when the pole isn't the full one. */
const frameRoomPt = (f: ReefStageLayout) =>
  (f.orientation === 'sideways' ? SIDEWAYS_ROOM_PT : f.band.height - SCORE_LINE_PT - BAND_BUTTON_PT);
export const poleRadiusPt = (f: ReefStageLayout) => {
  if (f.orientation === 'upright' && f.band.height >= FULL_POLE_BAND_PT) return POLE_RADIUS_PT;
  // frameReachPt is (1 + POLE_REACH) poles plus two inks, the gap and the reef's reach past the edge
  // space's middle; solved here for the pole without calling it, as it depends on the pole.
  const fits = (frameRoomPt(f) - FRAME_SPARE_PT - 2 * FRAME_INK_PT - RIM_GAP_PT - (reefReachPt(f) - f.cell / 2)) / (1 + POLE_REACH);
  return Math.min(POLE_RADIUS_PT, Math.max(SLIM_POLE_RADIUS_PT, fits));
};
/**
 * How far (pt) anything drawn on an edge space reaches from its centre toward the frame: its sand face
 * (SAND_SIZE of the space, plus the sliver of the face's top edge the 10° camera shows), a coral's outline
 * (capped in points) and the preview halo. Stones, contact shadows, the landing light and Make Ten tops
 * sit inside these.
 */
export const reefReachPt = (f: ReefStageLayout) =>
  f.cell * Math.max(SAND_SIZE / 2 + SAND_DEPTH * SIN_PITCH, CORAL_PARTS.cell.rx + coralInkFor(f.cell), HALO_SIZE / 2);
/**
 * How far (pt) the frame's pole centres sit outside the reef's edge: the rails are seated against what the
 * reef draws, their ink RIM_GAP_PT clear of it. On a large screen the sand sets this; on a phone an edge
 * coral's outline does.
 */
export const railOffsetPt = (f: ReefStageLayout) => poleRadiusPt(f) + FRAME_INK_PT + RIM_GAP_PT + reefReachPt(f) - f.cell / 2;
/** The top of the far rail on screen (pt): only the Islander's head, shoulders and hands rise above it upright. */
export const railTopY = (f: ReefStageLayout) => f.board.y - railOffsetPt(f) - poleRadiusPt(f);
/**
 * How far (× the pole's radius) a corner lashing's top rises above the rail's centre on screen: a wrap at
 * most LASHING_REACH along its 45° diagonal, its own radius, less the drop from sitting LASHING_LIFT in front.
 */
export const LASHING_RISE = LASHING_REACH * Math.SQRT1_2 * COS_PITCH + LASHING_RADIUS - LASHING_LIFT * SIN_PITCH;
/** How far (× the pole's radius) the frame reaches past the rail's centre: rail, side poles or lashings. */
export const POLE_REACH = Math.max(1, FRAME_OVERHANG, LASHING_RISE);
/**
 * The frame's reach (pt) out from the reef's edge on screen, ink included: the rail, the side poles'
 * FRAME_OVERHANG past it and the corner lashings, whichever reaches farthest. The same on every side.
 */
export const frameReachPt = (f: ReefStageLayout) =>
  railOffsetPt(f) + POLE_REACH * poleRadiusPt(f) + FRAME_INK_PT;
/** The very top of the frame on screen (pt). */
export const frameTopY = (f: ReefStageLayout) => f.board.y - frameReachPt(f);
