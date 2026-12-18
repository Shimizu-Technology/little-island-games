/**
 * The first playable board's effects, kept in their own module so the choreography ticket (CC1.09)
 * can grow them without touching the board: the 260 ms sea-foam wake over a hard-dropped bundle,
 * a canoe sailing out for each row sent, and the Big Wave Rescue's foam. None of them changes play,
 * and Reduce Motion keeps only the canoes (they carry the news that a row sailed) and the rescue.
 */
import type { CargoState } from '../cargo/engine';
import { RESCUE_MS, RESCUE_ROWS } from '../cargo/tuning';
import type { HarborGridPoint, HarborSceneFrame } from '../three/frame';

/** How long the sea-foam wake shows (s). */
export const WAKE_SECONDS = 0.26;
/** How long a canoe takes to sail across the lagoon (s). */
export const SAIL_SECONDS = 1.6;
/** Canoes sail from just left of the hold to well past its right edge (columns). */
const SAIL_FROM = -2.5;
const SAIL_TO = 12;
/** The harbor has four canoes. */
const MAX_CANOES = 4;

type Wake = { col: number; width: number; fromRow: number; toRow: number; at: number };
type Sail = { row: number; at: number };

export class CargoEffects {
  private wake: Wake | null = null;
  private sails: Sail[] = [];

  /** Notes what the last change started, at `time` seconds of play. */
  note(was: CargoState, next: CargoState, time: number) {
    if (next.loads <= was.loads) return;
    const drop = next.lastDrop;
    if (drop && drop !== was.lastDrop && drop.distance > 0) {
      const cols = drop.cells.map(([, c]) => c), rows = drop.cells.map(([r]) => r);
      this.wake = { col: Math.min(...cols), width: Math.max(...cols) - Math.min(...cols) + 1, fromRow: Math.min(...rows), toRow: Math.min(...rows) + drop.distance, at: time };
    }
    for (const row of next.lastRows) this.sails.push({ row, at: time });
    if (this.sails.length > MAX_CANOES) this.sails = this.sails.slice(-MAX_CANOES);
  }

  /** The effect parts of the harbor frame at `time` seconds of play. */
  frame(s: CargoState, time: number, reduced: boolean): Pick<HarborSceneFrame, 'dropColumn' | 'canoes' | 'rescue' | 'highWater'> {
    this.sails = this.sails.filter((c) => time - c.at < SAIL_SECONDS);
    const canoes: HarborGridPoint[] = this.sails.map((c) => ({ row: c.row, col: SAIL_FROM + ((time - c.at) / SAIL_SECONDS) * (SAIL_TO - SAIL_FROM) }));
    const w = this.wake && time - this.wake.at < WAKE_SECONDS && !reduced ? this.wake : null;
    return {
      dropColumn: w ? { col: w.col, width: w.width, fromRow: w.fromRow, toRow: w.toRow } : null,
      canoes,
      // The foam's front washes down the top rows across the 0.70 s rescue.
      rescue: s.phase === 'rescue' ? { row: Math.min(RESCUE_ROWS, (s.beat / RESCUE_MS) * RESCUE_ROWS) } : null,
      highWater: s.high,
    };
  }
}
