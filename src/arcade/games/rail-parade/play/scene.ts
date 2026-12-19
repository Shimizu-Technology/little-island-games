/**
 * Garden and scenery wiring: the engine's state in, one 3D frame out (spec: View and camera). It
 * joins the rules (parade/) to the garden (three/) through the shared contract's plain frame, and
 * builds the pieces beside it: reactions and effects, Rilla, and Clever Chicks' tiles. Each piece
 * is built here with the garden, updated every drawn frame and disposed with the round, so its own
 * ticket changes only its own module. The frame loop calls `update` and `render`; nothing here
 * touches React.
 */
import type { WebGLRenderer } from 'three';
import type { Atmosphere } from '../../../../atmosphere/palette';
import type { IslanderLook } from '../../../../islander/look';
import type { OutfitId } from '../../../progress';
import type { WorldId } from '../../../types';
import { paradeView, type ParadeState, type Square } from '../parade/engine';
import { DELTA } from '../parade/garden';
import type { RailGardenFrame } from '../three/frame';
import { RailGarden } from '../three/GardenWorld';
import { paradeAhead } from './ahead';
import { learningTiles } from './learning';
import { ParadeReactions } from './reactions';
import { Rilla } from './rilla';

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

const near = (a: Square, b: Square) => Math.abs(a.col - b.col) + Math.abs(a.row - b.row) <= 1;

/** Endless wears the next world's scenery every this many chicks (spec: "What makes each world different", Endless). */
export const ENDLESS_SCENERY_EVERY = 15;
const SCENERY_ORDER: readonly WorldId[] = ['w1', 'w2', 'w3', 'w4', 'w5', 'w6'];
/**
 * The scenery an Endless garden wears with this many chicks gathered: Garden Parade's first, then each
 * world's in turn every 15 chicks, round again after Sunrise Nest. Only the drawing changes: the
 * garden's hedges, snake and rules stay Endless's own.
 */
export const endlessScenery = (collected: number): WorldId =>
  SCENERY_ORDER[Math.floor(Math.max(0, collected) / ENDLESS_SCENERY_EVERY) % SCENERY_ORDER.length];

export type ParadeStageSetup = {
  /** Whose scenery the garden wears first: Endless starts in Garden Parade's and moves on every 15 chicks. */
  readonly world: WorldId;
  readonly look: IslanderLook;
  readonly outfit: OutfitId;
  readonly atmosphere?: Atmosphere;
};

export class ParadeStage {
  readonly garden: RailGarden;
  private readonly reactions: ParadeReactions;
  private readonly rilla: Rilla;
  private readonly frame: Mutable<RailGardenFrame>;
  private head: Square | null = null;
  /** The square a certain turn goes into after `next`, reused frame to frame. */
  private readonly ahead: Square = { col: 0, row: 0 };
  private length = 0;
  private event = -1;
  private cheers = 0;

  constructor(setup: ParadeStageSetup) {
    this.garden = new RailGarden({ world: setup.world, look: setup.look, outfit: setup.outfit, atmosphere: setup.atmosphere });
    this.reactions = new ParadeReactions(this.garden.scene, this.garden);
    this.rilla = new Rilla(this.garden, setup.outfit);
    this.frame = {
      cols: 1, rows: 1, body: [], next: null, ahead: null, progress: 0, tailHold: false, snake: null, hedges: [], pickup: null,
      tiles: learningTiles(), helper: false, reduceMotion: false, learning: false, arrows: false, width: 1, height: 1,
    };
  }

  /**
   * Lay out one frame. `dt` is 0 while paused: nothing moves and the garden is redrawn as it was.
   * The engine keeps a held step's frozen pose in its view, so this draws exactly what it is given.
   * A held round ("Tap to go" and the 3, 2, 1 count, after Pause or a turn of the screen) gets live
   * frames, but its garden stays frozen too: no sway, bob or easing until the count ends.
   * `cheers` counts Rilla's cheers so far this round (the round's controller decides them): each
   * new one starts her cheer. `arrows` is true while the arrow pad shows: the garden is framed
   * clear of it.
   */
  update(s: ParadeState, dt: number, width: number, height: number, reduced: boolean, cheers = 0, arrows = false) {
    const v = paradeView(s),
      f = this.frame,
      still = s.hold ? 0 : dt;
    // A line that regroups or unfolds starts its walk afresh where it now stands: on the regroup's or
    // the unfold's own cue, whenever the line gets shorter, and whenever the head jumps more than one square.
    const head = v.body[0];
    const regrouped = s.event !== this.event && (s.cue === 'regroup' || s.cue === 'soft' || s.cue === 'unfold');
    if (this.head && head && (regrouped || v.body.length < this.length || !near(this.head, head))) this.garden.restart();
    this.head = head ? { col: head.col, row: head.row } : null;
    this.length = v.body.length;
    this.event = s.event;
    f.cols = v.cols;
    f.rows = v.rows;
    f.body = v.body;
    f.next = v.next;
    // A queued turn the rules will certainly take is drawn from now, not from the next square.
    const way = v.next ? paradeAhead(s) : null;
    if (way && v.next) {
      this.ahead.col = v.next.col + DELTA[way].col;
      this.ahead.row = v.next.row + DELTA[way].row;
    }
    f.ahead = way && v.next ? this.ahead : null;
    f.progress = v.progress;
    f.tailHold = v.tailHold;
    f.snake = v.snake;
    f.hedges = v.hedges;
    f.pickup = v.pickup;
    f.tiles = learningTiles(v);
    f.helper = v.helper;
    f.learning = v.learning;
    f.reduceMotion = reduced;
    f.arrows = arrows;
    f.width = Math.max(1, width);
    f.height = Math.max(1, height);
    if (cheers > this.cheers) this.rilla.cheer();
    this.cheers = cheers;
    // Endless moves on to the next world's scenery every 15 chicks; the frame drawn is the same.
    if (s.level === 'endless') this.garden.setWorld(endlessScenery(s.collected));
    // The moments' clocks and the line's hops first, so the garden walks everyone with them; then
    // what the moments do to the Islander and Rilla, and Rilla's cheer, over the walk.
    this.reactions.update(s, v, still, reduced);
    this.garden.update(f, still);
    this.reactions.pose(s, v, reduced);
    this.rilla.update(s, still, reduced);
  }

  render(renderer: WebGLRenderer) {
    this.garden.render(renderer);
  }

  dispose() {
    this.reactions.dispose();
    this.rilla.dispose();
    this.garden.dispose();
  }
}
