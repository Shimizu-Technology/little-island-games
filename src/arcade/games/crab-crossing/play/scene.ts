/**
 * The crossing as drawn: the engine's state in, one 3D frame out. It joins the rules
 * (crossing/) to the world (three/) and the pieces beside it: actors, reactions, the companion and
 * learning rows. Each piece is built here with the 3D scene, updated every drawn frame and
 * disposed with the round, so its own ticket changes only its own module. The frame loop calls
 * `update` and `render`; nothing here touches React.
 */
import type { WebGLRenderer } from 'three';
import type { IslanderLook } from '../../../../islander/look';
import type { OutfitId } from '../../../progress';
import { crossingView, crossingWorld, tau, type CrossingState } from '../crossing/engine';
import { CrossingWorld, type CrossingSceneFrame } from '../three/CrossingWorld';
import {
  cameraPose,
  createCameraPoseScratch,
  createCrossingCamera,
  stepCrossingCamera,
  visibleRowBounds,
  type MutableCrossingCameraState,
  type VisibleRowBounds,
} from '../three/camera';
import type { Scenery } from '../three/scenery';
import { hopEaseOut, type HopDirection } from '../three/hop';
import { RowActors } from './actors';
import { Companion } from './companion';
import { countingLevel, LearningRows } from './learning';
import { RowMark } from './mark3d';
import { shownArea, type ShownArea } from './hits';
import { IslanderReactions } from './reactions';
import { CrossingAmbience, type AmbientCue } from './sounds';

const FACING: Record<string, HopDirection> = { up: 'forward', down: 'back', left: 'left', right: 'right' };

type Mutable<T> = { -readonly [K in keyof T]: T[K] };
/** What the scene reads from the round each frame. */
export type CrossingRound = { readonly state: CrossingState; readonly held: boolean; readonly idle: number; readonly hear?: (cue: AmbientCue) => void };
const unheard = () => {};

export class CrossingStage {
  readonly world: CrossingWorld;
  /** The rows asked for this frame: every row the world can draw with the camera before or after the frame's step. */
  readonly rows: VisibleRowBounds = { minRow: 0, maxRow: 0 };
  private readonly actors: RowActors;
  private readonly mark: RowMark | null;
  private readonly reactions: IslanderReactions;
  private readonly ambience: CrossingAmbience;
  private readonly companion: Companion;
  private readonly learning: LearningRows;
  private readonly camera: MutableCrossingCameraState;
  private readonly stepped: MutableCrossingCameraState = { camRow: 0, camCol: 0, sideOffset: 0, retreating: false };
  private readonly pose = createCameraPoseScratch();
  private readonly after: VisibleRowBounds = { minRow: 0, maxRow: 0 };
  /** What the camera will show once this frame's step is taken; a hit stays inside it. */
  private readonly shown: ShownArea = { middle: 0, half: 0, bottom: 0 };
  private readonly frame: Omit<Mutable<CrossingSceneFrame>, 'islander' | 'camera'> & { islander: Mutable<CrossingSceneFrame['islander']>; camera: Mutable<CrossingSceneFrame['camera']> };
  private clock = 0;

  constructor(s: CrossingState, scenery: Scenery, look: IslanderLook, mark: { kind: 'best' | 'finish'; row: number } | null, outfit: OutfitId) {
    const view = crossingView(s);
    this.world = new CrossingWorld(scenery, look, { row: view.row, col: view.column });
    this.camera = { ...createCrossingCamera({ row: view.row, col: view.column }), sideOffset: 0 };
    this.world.readCameraState(this.camera);
    this.actors = new RowActors(crossingWorld(s));
    this.mark = mark ? new RowMark(this.world.scene, mark.kind, mark.row) : null;
    this.reactions = new IslanderReactions(this.world.scene, crossingWorld(s), this.world.materials);
    this.ambience = new CrossingAmbience(crossingWorld(s));
    this.companion = new Companion(this.world.scene, outfit, crossingWorld(s), this.world.materials, mark);
    this.learning = new LearningRows(this.world.scene);
    const r = this.reactions.frame;
    this.frame = {
      rows: [],
      islander: { fromRow: view.row, fromCol: view.column, toRow: view.row, toCol: view.column, progress: 0, direction: 'forward', crouch: 0, visible: true, offset: r.offset, turn: 0, scale: r.scale, pose: this.reactions.pose },
      camera: { row: view.row, col: view.column, idleTime: 0, helper: view.helper, reducedMotion: false, countingLevel: view.counting, width: 1, height: 1 },
      clock: 0,
      reducedMotion: false,
    };
  }

  /** Lay out one frame of the round. `dt` is 0 while paused: nothing moves, the frame is redrawn as it was. */
  update(round: CrossingRound, dt: number, width: number, height: number, reduced: boolean) {
    const s = round.state,
      view = crossingView(s),
      f = this.frame,
      isl = f.islander,
      cam = f.camera;
    this.clock += dt;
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
    // The camera follows the eased position the Islander is drawn at.
    const e = hop ? hopEaseOut(hop.progress) : 0;
    cam.row = isl.fromRow + (isl.toRow - isl.fromRow) * e;
    cam.col = isl.fromCol + (isl.toCol - isl.fromCol) * e;
    cam.idleTime = round.idle;
    cam.helper = view.helper;
    cam.reducedMotion = reduced;
    cam.countingLevel = countingLevel(view);
    cam.width = Math.max(1, width);
    cam.height = Math.max(1, height);
    f.clock = this.clock;
    f.reducedMotion = reduced;
    this.rowsFor(isl, dt);
    const r = this.reactions.update(s, view, round.held, round.idle, dt, this.shown, reduced);
    isl.crouch = r.crouch;
    isl.visible = r.visible;
    isl.turn = r.turn;
    // One row past each edge: the world reads a row's neighbours (lane dashes, tram posts, border palms).
    f.rows = this.actors.rows(this.rows.minRow - 1, this.rows.maxRow + 1, tau(s), s.taken);
    // A counting level hears nothing from the world: no traffic, tram, bell or milestone.
    if (!view.counting) this.ambience.update(s, tau(s), f.rows, dt, round.hear ?? unheard);
    this.companion.update(view, dt, this.clock, reduced, cam.width > cam.height);
    this.learning.update(view, this.rows, this.clock, reduced);
    this.world.update(f, dt);
  }

  /**
   * The rows the world culls to (`visibleRowBounds`), for the camera as it stands and as this
   * frame's step will leave it, plus the Islander's own rows, into `rows`; and what that camera shows, into `shown`.
   */
  private rowsFor(isl: CrossingSceneFrame['islander'], dt: number) {
    const cam = this.frame.camera,
      before = this.rows,
      after = this.after;
    this.world.readCameraState(this.camera);
    const pose = cameraPose(this.camera, cam.width, cam.height, this.pose, cam.countingLevel);
    visibleRowBounds(this.camera.camRow, pose.rowsVisible, pose.frustumWidth, before, this.camera.sideOffset);
    stepCrossingCamera(this.camera, cam, dt, this.stepped);
    visibleRowBounds(this.stepped.camRow, pose.rowsVisible, pose.frustumWidth, after, this.stepped.sideOffset);
    shownArea(this.shown, this.stepped, pose.frustumWidth, pose.frustumHeight);
    before.minRow = Math.min(before.minRow, after.minRow, Math.floor(Math.min(isl.fromRow, isl.toRow)));
    before.maxRow = Math.max(before.maxRow, after.maxRow, Math.ceil(Math.max(isl.fromRow, isl.toRow)));
  }

  render(renderer: WebGLRenderer) {
    this.world.render(renderer);
  }

  dispose() {
    this.learning.dispose();
    this.companion.dispose();
    this.reactions.dispose();
    this.mark?.dispose();
    this.world.dispose();
  }
}
