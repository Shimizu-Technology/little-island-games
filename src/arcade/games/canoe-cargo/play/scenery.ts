/**
 * Which world's harbor the 3D hold shows (spec: "What makes each world different" and "Endless
 * scenery": cycles cleanly to the next world palette and backdrop every 15 cleared rows, without
 * pausing play or changing rules; it stayed in Picnic Harbor in the checkpoint build).
 *
 * A level plays in its own world's harbor from start to end. Free Play starts in Picnic Harbor and
 * moves on to the next world every 15 rows sent, then starts again after the last. It sails only
 * through the worlds the off switch plays in 3D: with every world on (the gate build, CC1.17) it
 * sails through all six, and with only World 1 and Free Play on (the checkpoint build) it stays in
 * Picnic Harbor, as the spec asks. The move is drawn, never
 * played: the harbor eases over two seconds of play while the round goes on, and nothing here is
 * read by the rules.
 *
 * Pure, and loaded with the arcade: it builds nothing, so the 3D board still loads only when a round
 * shows it.
 */
import type { ArcadeLevel } from '../../../types';
import type { HarborWorldId } from '../three/look';
import type { HarborScenery } from '../three/worldScenery';
import { CARGO_3D, cargo3DLevel, type Cargo3DSwitch } from './choose';

/** Free Play rows sent in each world before the harbor moves on. */
export const ROWS_PER_WORLD = 15;
/** How long the harbor takes to ease into the next world, in seconds of play. */
export const SCENERY_EASE_SECONDS = 2;
/** The arcade worlds in the order Free Play meets them. */
const ORDER: readonly HarborWorldId[] = ['w1', 'w2', 'w3', 'w4', 'w5', 'w6'];

/** The world whose harbor a level shows: its own (Number Voyage keeps Picnic Harbor's). */
export const harborWorldOf = (world: ArcadeLevel['world']): HarborWorldId => (world === 'learn' ? 'w1' : world);

/**
 * The harbors a round can show, in order: a level's own world, or Free Play's cycle. Free Play always
 * starts in Picnic Harbor and adds each later world the switch plays in 3D (a world plays in 3D only
 * while it has proved seeds), so the cycle follows the switch a test passes.
 */
export function cargoSceneryCycle(level: Pick<ArcadeLevel, 'world'> | 'endless', on: Cargo3DSwitch = CARGO_3D): readonly HarborWorldId[] {
  if (level !== 'endless') return [harborWorldOf(level.world)];
  return ORDER.filter((world, i) => i === 0 || cargo3DLevel({ id: `${world}-1`, world, index: 0, name: '' }, on) !== null);
}

/** Free Play's world after `rows` rows sent: a new one every 15 rows, repeating after the last. */
export function worldForRows(cycle: readonly HarborWorldId[], rows: number): HarborWorldId {
  return cycle[Math.floor(Math.max(0, rows) / ROWS_PER_WORLD) % cycle.length];
}

const smooth = (u: number) => {
  const t = Math.max(0, Math.min(1, u));
  return t * t * (3 - 2 * t);
};

/**
 * The harbor a round shows as it goes. When the rows sent reach the next world, the harbor eases from
 * the world it shows to the next over two seconds of play (smoothly from 0 to 1, so no frame jumps),
 * while the round plays on untouched. It reads the rows and the round's clock, and nothing else.
 */
export class SceneryEase {
  private shown: HarborWorldId;
  private ease: { readonly to: HarborWorldId; readonly at: number } | null = null;
  constructor(private readonly cycle: readonly HarborWorldId[]) {
    this.shown = cycle[0] ?? 'w1';
  }
  /** The scenery for `rows` rows sent at `time` seconds of play. */
  at(rows: number, time: number): HarborScenery {
    if (this.cycle.length < 2) return { from: this.shown, to: this.shown, t: 0 };
    const next = worldForRows(this.cycle, rows);
    // A world reached while an ease still runs finishes that ease first.
    if (this.ease && this.ease.to !== next) { this.shown = this.ease.to; this.ease = null; }
    if (!this.ease && next !== this.shown) this.ease = { to: next, at: time };
    if (!this.ease) return { from: this.shown, to: this.shown, t: 0 };
    const t = smooth((time - this.ease.at) / SCENERY_EASE_SECONDS);
    if (t >= 1) {
      this.shown = this.ease.to;
      this.ease = null;
      return { from: this.shown, to: this.shown, t: 0 };
    }
    return { from: this.shown, to: this.ease.to, t };
  }
}
