import type { HarborCover, HarborFraming } from './view';

/**
 * The sailing canoes' lane on an upright screen. The hold fills an upright screen's width, so a canoe sailing
 * behind it shows only as a sliver at each edge, and it is the reward for a full row. Where there is open water
 * below the hold's cells, the canoes cross there instead, in front of the hull, in full view. Held sideways, or
 * with no open water, they keep their path behind the hold (`canoeOnLagoon`).
 */
export type CanoeLane = {
  /** The lane's top and bottom edges on screen (pt). Scenery keeps out of it. */
  readonly top: number;
  readonly bottom: number;
  /** Where the canoes' waterline is drawn (pt), and their size (1 is full size). */
  readonly waterline: number;
  readonly scale: number;
  /** How much wider than the hold's own columns the crossing is (1 on a phone). */
  readonly stretch: number;
};

/** How far a sailing canoe is drawn above and below its waterline, in cells (pieces.ts `sailingCanoeGeometry`, its ink included). */
export const CANOE_REACH = { up: 1.82, down: 0.24 } as const;
const TALL = CANOE_REACH.up + CANOE_REACH.down;
/** Half a canoe's length, and how far from the hold's middle a crossing starts, in cells (play/effects.ts `SAIL_FROM`). */
const HALF_CANOE = 1.35;
const START_CELLS = 6.5;
/** The smallest a canoe sails: under this it no longer reads as a reward. */
const LEAST = 0.5;
/** It gives up water to the pieces only while it stays at least this size. */
const SHARED_LEAST = 0.6;
/** The lane's gap under the hold's lowest cells, and how far down the hull and its outrigger pole reach, in cells. */
const UNDER_CELLS = 0.1;
const HULL_CELLS = 1.12;
/** The lane leaves this share of the open water to the world's own pieces, where that is room enough for one (pt). */
const SHARE = 0.4;
const PIECE_ROOM = 20;
/** Room kept under the lane at the bottom of the screen, and over it from a cover such as the button bar (pt). */
const EDGE = 4;
const COVER_ROOM = 3;

export function canoeLane(f: HarborFraming, covers: readonly HarborCover[] = []): CanoeLane | null {
  if (f.orientation !== 'portrait') return null;
  const c = f.cell, keel = f.hold.y + f.hold.height, start = keel + UNDER_CELLS * c, end = f.height - EDGE;
  // What stays in the way while canoes sail. The hint is gone before the first one, since it goes when the first bundle lands.
  const solid = covers.filter(r => !r.brief && r.y + r.height > start && r.y < end);
  return laneAmong(f, solid, start, end)
    // A cover on one side only, as Finish is, may stand in front of the lane where nothing else is open: the canoe shows on its way past.
    ?? laneAmong(f, solid.filter(r => r.width > f.width * 0.6), start, end);
}

function laneAmong(f: HarborFraming, solid: readonly HarborCover[], start: number, end: number): CanoeLane | null {
  const c = f.cell, keel = f.hold.y + f.hold.height;
  let best: CanoeLane | null = null, from = start;
  for (const r of [...solid].sort((a, b) => a.y - b.y).concat({ x: 0, y: end, width: f.width, height: 0 })) {
    const room = r.y - from, shared = (room * (1 - SHARE)) / (TALL * c);
    const scale = Math.min(1, room * SHARE >= PIECE_ROOM && shared >= SHARED_LEAST ? shared : room / (TALL * c));
    if (scale >= LEAST && scale > (best?.scale ?? 0) + 0.05) {
      const tall = TALL * c * scale;
      // Clear of the hull where the water is deep enough for that and for the world's pieces under it.
      const top = Math.max(from, Math.min(keel + HULL_CELLS * c, r.y - tall - Math.min(room - tall, 1.4 * c)));
      best = { top, bottom: top + tall, waterline: top + CANOE_REACH.up * c * scale, scale, stretch: Math.max(1, (f.width / 2 / c + HALF_CANOE * scale) / START_CELLS) };
    }
    from = Math.max(from, r.y + r.height + COVER_ROOM);
  }
  return best;
}
