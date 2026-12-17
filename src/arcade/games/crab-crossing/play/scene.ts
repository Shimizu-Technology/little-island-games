/**
 * The crossing as drawn: the engine's state in, one 3D frame out. It joins the rules
 * (crossing/) to the world (three/) and the pieces beside it: actors, reactions, the companion and
 * learning rows. The frame loop calls `update` and `render`; nothing here touches React.
 */
import type { WebGLRenderer } from 'three';
import type { IslanderLook } from '../../../../islander/look';
import type { WorldId } from '../../../types';
import { crossingView, crossingWorld, tau, type CrossingState } from '../crossing/engine';
import { CrossingWorld, type CrossingSceneFrame } from '../three/CrossingWorld';
import { createCrossingCamera, rowsVisibleForViewport, REST_SCREEN_Y, type MutableCrossingCameraState } from '../three/camera';
import { hopEaseOut, type HopDirection } from '../three/hop';
import { RowActors, rowKind } from './actors';
import { companionFrame, type CompanionFrame } from './companion';
import { countingLevel } from './learning';
import { RowMark } from './mark3d';
import { react, type IslanderReaction } from './reactions';

const FACING: Record<string, HopDirection> = { up: 'forward', down: 'back', left: 'left', right: 'right' };
/** Rows drawn behind and ahead of the camera's anchor row: more than the widest view needs. */
const BEHIND = 7;
const AHEAD_EXTRA = 6;

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

export class CrossingStage {
  readonly world: CrossingWorld;
  private readonly actors: RowActors;
  private readonly mark: RowMark | null;
  private readonly camera: MutableCrossingCameraState;
  private readonly reaction: IslanderReaction = { crouch: 0, visible: true };
  private readonly companion: CompanionFrame = { row: 0, col: 0, visible: false };
  private readonly frame: Omit<Mutable<CrossingSceneFrame>, 'islander' | 'camera'> & { islander: Mutable<CrossingSceneFrame['islander']>; camera: Mutable<CrossingSceneFrame['camera']> };
  private clock = 0;

  constructor(s: CrossingState, scenery: WorldId, look: IslanderLook, mark: { kind: 'best' | 'finish'; row: number } | null) {
    const view = crossingView(s);
    this.world = new CrossingWorld(scenery, look, { row: view.row, col: view.column });
    this.camera = { ...createCrossingCamera({ row: view.row, col: view.column }), sideOffset: 0 };
    this.world.readCameraState(this.camera);
    this.actors = new RowActors(crossingWorld(s));
    this.mark = mark ? new RowMark(this.world.scene, mark.kind, mark.row) : null;
    this.mark?.place(rowKind(crossingWorld(s).row(Math.max(0, mark!.row))));
    this.frame = {
      rows: [],
      islander: { fromRow: view.row, fromCol: view.column, toRow: view.row, toCol: view.column, progress: 0, direction: 'forward', crouch: 0, visible: true },
      camera: { row: view.row, col: view.column, idleTime: 0, helper: view.helper, reducedMotion: false, countingLevel: view.counting, width: 1, height: 1 },
      clock: 0,
      reducedMotion: false,
    };
  }

  /** Lay out one frame of `s`. `dt` is 0 while paused: nothing moves, the frame is redrawn as it was. */
  update(s: CrossingState, o: { dt: number; width: number; height: number; reduced: boolean; held: boolean; idle: number }) {
    const view = crossingView(s),
      f = this.frame,
      isl = f.islander,
      cam = f.camera;
    this.clock += o.dt;
    const hop = view.hop;
    if (hop) {
      isl.fromRow = hop.fromRow;
      isl.fromCol = hop.fromColumn;
      isl.toRow = hop.toRow;
      isl.toCol = hop.toColumn;
      isl.progress = hop.progress;
    } else {
      isl.fromRow = isl.toRow = view.row;
      isl.fromCol = isl.toCol = view.column;
      isl.progress = 0;
    }
    isl.direction = FACING[view.facing];
    const r = react(this.reaction, s, o.held, o.dt, this.clock, o.reduced);
    isl.crouch = r.crouch;
    isl.visible = r.visible;
    // The camera follows the eased position the Islander is drawn at.
    const e = hop ? hopEaseOut(hop.progress) : 0;
    cam.row = isl.fromRow + (isl.toRow - isl.fromRow) * e;
    cam.col = isl.fromCol + (isl.toCol - isl.fromCol) * e;
    cam.idleTime = o.idle;
    cam.helper = view.helper;
    cam.reducedMotion = o.reduced;
    cam.countingLevel = countingLevel(view);
    cam.width = Math.max(1, o.width);
    cam.height = Math.max(1, o.height);
    f.clock = this.clock;
    f.reducedMotion = o.reduced;
    // Rows from just below the view to just above it, around the camera's anchor row.
    this.world.readCameraState(this.camera);
    const anchor = Math.floor(Math.min(this.camera.camRow, cam.row)),
      rows = rowsVisibleForViewport(cam.width, cam.height);
    f.rows = this.actors.rows(anchor - BEHIND, Math.ceil(this.camera.camRow + rows * REST_SCREEN_Y) + AHEAD_EXTRA, tau(s), s.taken);
    companionFrame(view, this.companion);
    this.world.update(f, o.dt);
  }

  render(renderer: WebGLRenderer) {
    this.world.render(renderer);
  }

  dispose() {
    this.mark?.dispose();
    this.world.dispose();
  }
}
