/**
 * The flight as drawn: the engine's view in, one 3D frame out. It joins the rules (flight/) to the
 * forest (three/). Tavi, effects and the rings come in through FlightWorld's slots, each from its own
 * module (three/companion.ts, three/effects.ts, three/rings.ts), so their tickets change only those.
 * The frame loop calls `update` and `render`; nothing here touches React. No allocation per frame
 * beyond the engine's own view: the frame and its tree and fruit records are reused.
 */
import type { WebGLRenderer } from 'three';
import type { Atmosphere } from '../../../../atmosphere/palette';
import type { IslanderLook } from '../../../../islander/look';
import type { WorldId } from '../../../types';
import type { FlightView as RulesView } from '../flight/engine';
import { FlightWorld, type FlightWorldOptions } from '../three/FlightWorld';
import type { FlightFruitData, FlightSceneFrame, FlightTreeData, FlightWindData } from '../three/frame';
import { frozenPhase, movingPhase } from './phases';

type Mutable<T> = { -readonly [K in keyof T]: T[K] };
type Frame = Omit<Mutable<FlightSceneFrame>, 'islander' | 'trees' | 'fruit' | 'wind'> & {
  islander: Mutable<FlightSceneFrame['islander']>;
  trees: Mutable<FlightTreeData>[];
  fruit: Mutable<FlightFruitData>[];
  wind: Mutable<FlightWindData> | null;
};

export type FlightStageOptions = {
  /** The scenery: a level's own world; Endless stays Sunset Forest in this build. */
  world: WorldId;
  look: IslanderLook;
  atmosphere?: Atmosphere;
} & Pick<FlightWorldOptions, 'companion' | 'effects' | 'rings' | 'gliderDesign'>;

export class FlightStage {
  readonly world: FlightWorld;
  private readonly frame: Frame;
  private readonly treePool: Mutable<FlightTreeData>[] = [];
  private readonly fruitPool: Mutable<FlightFruitData>[] = [];
  private readonly windRecord: Mutable<FlightWindData> = { direction: 1, state: 'coming', secondsRemaining: 0 };
  private clock = 0;
  private clearTop = 0;
  private wantClear = 0;
  private drawn = false;

  constructor({ world, look, atmosphere, ...slots }: FlightStageOptions) {
    this.world = new FlightWorld(world, look, { atmosphere, ...slots });
    this.frame = {
      islander: { x: 0, y: 0.5, secondsSinceLift: 0, hovering: true, visible: true, protected: false },
      trees: [],
      fruit: [],
      wind: null,
      width: 1,
      height: 1,
      clearTop: 0,
      clock: 0,
      reducedMotion: false,
      atmosphere,
    };
  }

  /**
   * The share of the screen the header and HUD cover. The camera never moves in a flight: a new
   * value is taken before the first frame and whenever the world is still (a hover, "Tap to fly", a
   * pause), never while it moves.
   */
  setClearTop(share: number) {
    this.wantClear = Number.isFinite(share) ? Math.max(0, Math.min(0.5, share)) : 0;
  }
  get currentClearTop() {
    return this.clearTop;
  }

  /**
   * Lay out one frame. While the flight is frozen (paused, "Tap to fly", the 3, 2, 1 count) the forest
   * takes no time either, so clouds, fruit, wind and weather stay exactly where they are.
   */
  update(v: RulesView, dt: number, width: number, height: number, reduced: boolean, atmosphere?: Atmosphere) {
    const f = this.frame;
    const step = frozenPhase(v.phase) ? 0 : dt;
    this.clock += step;
    if (!this.drawn || !movingPhase(v.phase)) this.clearTop = this.wantClear;
    this.drawn = true;
    const isl = f.islander;
    isl.x = v.x;
    isl.y = v.y;
    isl.secondsSinceLift = v.sinceLift;
    isl.hovering = v.hovering;
    isl.visible = true;
    isl.protected = v.protection > 0;
    f.trees.length = 0;
    for (let i = 0; i < v.trees.length; i++) {
      const t = v.trees[i],
        out = this.treePool[i] ?? (this.treePool[i] = { x: 0, width: 0, openingY: 0, openingHeight: 0, id: 0 });
      out.x = t.x;
      out.width = t.width;
      out.openingY = t.mid;
      out.openingHeight = t.open;
      out.id = t.index;
      f.trees.push(out);
    }
    f.fruit.length = 0;
    for (let i = 0; i < v.fruit.length; i++) {
      const q = v.fruit[i],
        out = this.fruitPool[i] ?? (this.fruitPool[i] = { x: 0, y: 0, kind: 'golden', taken: false, fading: false });
      out.x = q.x;
      out.y = q.y;
      out.kind = q.kind;
      out.taken = q.taken;
      out.fading = q.fading;
      f.fruit.push(out);
    }
    if (v.wind) {
      const w = this.windRecord;
      w.direction = v.wind.dir;
      w.state = v.wind.state;
      w.secondsRemaining = v.wind.seconds;
      f.wind = w;
    } else f.wind = null;
    f.width = Math.max(1, width);
    f.height = Math.max(1, height);
    f.clearTop = this.clearTop;
    f.clock = this.clock;
    f.reducedMotion = reduced;
    if (atmosphere) f.atmosphere = atmosphere;
    this.world.update(f, step);
  }

  render(renderer: WebGLRenderer) {
    this.world.render(renderer);
  }

  dispose() {
    this.world.dispose();
  }
}
