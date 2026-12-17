/**
 * Actors: what stands and moves on each row, read from the engine's world for one drawn frame.
 * Cars, buses, trams, logs, rafts and canoes come from the lanes; palms, hibiscus and boulders from
 * the rest strips; shells until the child picks them up. Hit animations and the tram passing are
 * p1.08's; they join here or beside this module, not in the board.
 *
 * Built for the frame loop: each row keeps one record and one mover list that are rewritten in
 * place, so a frame allocates nothing once the rows in view have been seen.
 */
import type { CrossingMoverData, CrossingRowData, CrossingShellData, TramWarningState } from '../three/CrossingWorld';
import type { CrossingRowKind } from '../three/rows';
import { CAR_PALETTES } from '../three/pieces';
import { laneS, thingX, tramBell, tramReach, type Row, type World } from '../crossing/world';
import { COLS } from '../crossing/tuning';

type Mover = { kind: CrossingMoverData['kind']; col: number; direction: 1 | -1; variant?: number };
type Entry = {
  source: Row;
  data: { row: number; kind: CrossingRowKind; obstacles?: CrossingRowData['obstacles']; shells?: CrossingShellData[]; movers?: Mover[]; tramWarning?: TramWarningState };
  shellsSeen: number;
};

/** Below the start the shore is plain sand. */
const SHORE: Row = { kind: 'rest', ground: 'sand', lane: null, blockers: [], solid: 0, shells: [] };

export const rowKind = (row: Row): CrossingRowKind =>
  row.kind === 'rest' ? (row.ground ?? 'sand') : row.kind === 'water' || row.kind === 'stones' ? 'lagoon' : row.kind;

/** The tram light: ringing before the tram reaches the playfield, then passing while it is on it. */
export function tramWarning(row: Row, tau: number): TramWarningState {
  if (row.kind !== 'tram' || !row.lane || !tramBell(row, tau)) return 'off';
  const l = row.lane;
  for (const t of l.things) if (Math.abs(laneS(l, t, tau)) < tramReach(t)) return 'passing';
  return 'warn';
}

export class RowActors {
  private readonly entries = new Map<number, Entry>();
  private readonly out: CrossingRowData[] = [];
  /** Shell squares (row × 9 + column) taken this round; the engine forgets rows a child can no longer reach. */
  private readonly taken = new Set<number>();
  private lastTaken: readonly number[] | null = null;

  constructor(private readonly world: World) {}

  /** Rows `from` to `to` as the scene draws them at `tau` lane-seconds. */
  rows(from: number, to: number, tau: number, taken: readonly number[]): readonly CrossingRowData[] {
    if (taken !== this.lastTaken) {
      for (const k of taken) this.taken.add(k);
      this.lastTaken = taken;
    }
    const out = this.out;
    out.length = 0;
    for (let r = from; r <= to; r++) {
      const e = this.entry(r);
      this.refreshShells(e);
      const lane = e.source.lane;
      if (lane && e.data.movers) {
        const movers = e.data.movers;
        for (let i = 0; i < lane.things.length; i++) movers[i].col = thingX(lane, lane.things[i], tau);
        if (e.source.kind === 'tram') e.data.tramWarning = tramWarning(e.source, tau);
      }
      out.push(e.data as CrossingRowData);
    }
    // Forget rows far behind or ahead of the view.
    if (this.entries.size > (to - from + 1) * 2 + 16) for (const r of this.entries.keys()) if (r < from - 8 || r > to + 8) this.entries.delete(r);
    return out;
  }

  private entry(r: number): Entry {
    let e = this.entries.get(r);
    if (e) return e;
    const source = r < 0 ? SHORE : this.world.row(r),
      kind = rowKind(source),
      data: Entry['data'] = { row: r, kind };
    if (source.blockers.length) data.obstacles = source.blockers.map((b) => ({ col: b.col, kind: b.kind }));
    if (source.lane) {
      const dir = source.lane.dir;
      data.movers = source.lane.things.map((t, i) => ({
        kind: t.kind,
        col: 0,
        direction: dir,
        ...(t.kind === 'car' ? { variant: (Math.abs(r) * 3 + i) % CAR_PALETTES.length } : {}),
      }));
      if (source.kind === 'tram') data.tramWarning = 'off';
    }
    e = { source, data, shellsSeen: -1 };
    this.entries.set(r, e);
    return e;
  }

  private refreshShells(e: Entry) {
    if (!e.source.shells.length || e.shellsSeen === this.taken.size) return;
    e.shellsSeen = this.taken.size;
    const r = e.data.row;
    e.data.shells = e.source.shells.filter((c) => !this.taken.has(r * COLS + c)).map((col) => ({ col, id: r * COLS + col }));
  }
}
