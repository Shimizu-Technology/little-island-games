/**
 * The round drawn in the 3D harbor. `harborFrame` turns the engine's state into the plain frame
 * three/HarborWorld draws, read fresh every drawn frame, so the lantern light and the falling bundle
 * are always where the rules have them, with no frame of lag. `CargoStage` owns one harbor per round
 * and frees it when the round goes. It shows the round's own world, or in Free Play eases from one
 * world's harbor to the next as the rows are sent (play/scenery.ts); either way it only reads the round.
 */
import type { WebGLRenderer } from 'three';
import type { Atmosphere } from '../../../../atmosphere/palette';
import type { IslanderLook } from '../../../../islander/look';
import type { OutfitId } from '../../../progress';
import { cellsAt, landingCells, type CargoState } from '../cargo/engine';
import { isVoyage } from '../cargo/pace';
import { COLS } from '../cargo/tuning';
import type { HarborCell, HarborGridPoint, HarborSceneFrame } from '../three/frame';
import { HarborWorld } from '../three/HarborWorld';
import type { HarborWorldId } from '../three/look';
import type { HarborMode } from '../three/view';
import type { HarborScenery } from '../three/worldScenery';
import type { CargoRun } from './controller';
import { boardCovers } from './covers';
import { SceneryEase } from './scenery';

/**
 * What the board knows about the screen, in points: the arena's size, where its framing starts below
 * the header, and whether the saved "Show buttons" setting makes room for the button bar or cluster.
 */
export type CargoView = { readonly width: number; readonly height: number; readonly overlayTop: number; readonly mode: HarborMode; readonly showButtons?: boolean };

/** The arena already sits inside the safe area, so the harbor frames it with no insets of its own. */
const NO_INSETS = { top: 0, bottom: 0, left: 0, right: 0 } as const;

/** Settled parcels and stuck crates, at their grid cells. In Number Voyage each one carries its number. */
export function settledCells(s: Pick<CargoState, 'board' | 'level'>): HarborCell[] {
  const out: HarborCell[] = [];
  const numbered = isVoyage(s.level);
  s.board.forEach((p, i) => {
    if (p) out.push({ row: Math.floor(i / COLS), col: i % COLS, kind: p.kind, ...(p.stuck ? { stuck: true } : {}), ...(numbered ? { value: p.value } : {}) });
  });
  return out;
}

/** A bundle is in the child's hands: falling, resting, or waiting for Continue after a rescue. */
export const bundleShown = (s: Pick<CargoState, 'phase'>) => s.phase === 'play' || s.phase === 'wait';

/**
 * The active bundle's cells, ceiling rows included: a Bamboo Plank or Canoe Mast turned on its first
 * frame reaches row -1, and the harbor draws it there.
 */
export function activeCells(s: Pick<CargoState, 'phase' | 'piece' | 'row' | 'col' | 'level'>): HarborCell[] {
  if (!bundleShown(s)) return [];
  const value = isVoyage(s.level) ? { value: s.piece.value } : {};
  return cellsAt(s.piece, s.row, s.col).map(([row, col]) => ({ row, col, kind: s.piece.kind, ...value }));
}

/** The lantern landing light: exactly (landingRow(s) + r, s.col + c) for every cell of the bundle. */
export function landingPoints(s: Pick<CargoState, 'phase' | 'board' | 'piece' | 'row' | 'col'>): HarborGridPoint[] {
  if (!bundleShown(s)) return [];
  return landingCells(s).map(([row, col]) => ({ row, col }));
}

/** How long one breath of Helper's shimmer takes (s), and its faintest and brightest strengths. */
export const HINT_SHIMMER = { period: 1.6, low: 0.55, high: 1 } as const;
/** Helper's shimmer strength at `clock` seconds: a slow breath, never dark, and steady under Reduce Motion. */
export const hintGlow = (clock: number, reduced: boolean) =>
  reduced ? HINT_SHIMMER.high : HINT_SHIMMER.low + (HINT_SHIMMER.high - HINT_SHIMMER.low) * (0.5 + 0.5 * Math.cos((2 * Math.PI * clock) / HINT_SHIMMER.period));

export function harborFrame(run: CargoRun, view: CargoView, reduced: boolean, outfit: OutfitId, atmosphere?: Atmosphere, scenery?: HarborScenery): HarborSceneFrame {
  const s = run.state;
  const { board, wave, ...fx } = run.effects.frame(s, run.time, reduced);
  return {
    width: view.width,
    height: view.height,
    insets: NO_INSETS,
    overlayTop: view.overlayTop,
    showButtons: view.showButtons ?? false,
    mode: view.mode,
    // While a clear beat runs, the effects draw the hold as the beat has it: the full rows flashing, then the collapse.
    board: board ?? settledCells(s),
    active: activeCells(s),
    landing: landingPoints(s),
    // Helper's golden shimmer on the hint's spot (Number Voyage with Helper on); it breathes softly, and holds steady under Reduce Motion.
    hint: run.hintCells ? { cells: run.hintCells, glow: hintGlow(run.time, reduced) } : null,
    ...fx,
    islander: { steer: reduced ? 0 : run.pose.steer, lift: run.pose.lift, wave },
    outfit,
    clock: run.time,
    reducedMotion: reduced,
    atmosphere,
    ...(scenery ? { scenery } : {}),
  };
}

export class CargoStage {
  readonly world: HarborWorld;
  private readonly outfit: OutfitId;
  private last: HarborSceneFrame | null = null;
  private readonly ease: SceneryEase;
  /** `worlds` is the round's harbor cycle: a level's own world, or Free Play's worlds in order (Picnic Harbor when not given). */
  constructor(look: IslanderLook, outfit: OutfitId, atmosphere?: Atmosphere, worlds: readonly HarborWorldId[] = ['w1']) {
    this.outfit = outfit;
    this.ease = new SceneryEase(worlds);
    this.world = new HarborWorld(look, { outfit, atmosphere, world: worlds[0] ?? 'w1', worlds, covers: boardCovers });
  }
  /** The frame last drawn, for tests. */
  get frame() {
    return this.last;
  }
  update(run: CargoRun, view: CargoView, reduced: boolean, atmosphere?: Atmosphere) {
    this.last = harborFrame(run, view, reduced, this.outfit, atmosphere, this.ease.at(run.state.lines, run.time));
    this.world.update(this.last);
  }
  render(renderer: WebGLRenderer) {
    this.world.render(renderer);
  }
  dispose() {
    this.world.dispose();
  }
}
