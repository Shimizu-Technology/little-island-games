/**
 * The flight as drawn: the engine's view in, one 3D frame out. It joins the rules (flight/) to the
 * forest (three/). Tavi, effects and the rings come in through FlightWorld's slots, each from its own
 * module (three/tavi.ts, three/effects.ts, three/rings.ts), so their tickets change only those.
 * Tavi (p2.09) reads the rules' next opening and the cheers the flight brings (play/cheers.ts).
 * The effects slot is the flight's own (p2.08): a frame's moments (play/moments.ts) start its hit
 * burst and soft touches.
 * The frame loop calls `update` and `render`; nothing here touches React. No allocation per frame
 * beyond the engine's own view: the frame and its tree and fruit records are reused.
 */
import type { WebGLRenderer } from 'three';
import type { Atmosphere } from '../../../../atmosphere/palette';
import type { IslanderLook } from '../../../../islander/look';
import type { WorldId } from '../../../types';
import type { FlightView as RulesView } from '../flight/engine';
import type { FlightCheerReason, FlightNextOpening } from '../three/companion';
import { createFlightEffectsSlot, type FlightCollectEvent, type FlightHitEvent, type FlightSoftTouchEvent } from '../three/effects';
import { createTaviSlot } from '../three/tavi';
import { createEmptyCompanionSlot } from '../three/companion';
import { rideSwitch } from '../three/ride/switch';
import { rideLookFor } from '../three/ride/hooks';
import { FlightWorld, type FlightWorldOptions } from '../three/FlightWorld';
import type { FlightFruitData, FlightSceneFrame, FlightTailwindData, FlightTreeData, FlightWindData } from '../three/frame';
import type { FlightRingsExtra } from '../three/rings';
import type { FlightMoment } from './moments';
import { frozenPhase, movingPhase } from './phases';

type Mutable<T> = { -readonly [K in keyof T]: T[K] };
type Frame = Omit<Mutable<FlightSceneFrame>, 'islander' | 'trees' | 'fruit' | 'wind' | 'effects' | 'companion'> & {
  islander: Mutable<FlightSceneFrame['islander']>;
  trees: Mutable<FlightTreeData>[];
  fruit: Mutable<FlightFruitData>[];
  wind: Mutable<FlightWindData> | null;
  effects: { hit: FlightHitEvent | null; collected: FlightCollectEvent[]; soft: FlightSoftTouchEvent | null };
  companion: { cheer: { clock: number; reason: FlightCheerReason } | null; next: Mutable<FlightNextOpening> | null };
};
const SOFT: Partial<Record<FlightMoment['cue'], FlightSoftTouchEvent['kind']>> = { cloud: 'cloud', leaves: 'leaves', land: 'landing' };

/** Endless changes scenery every this many trees (spec: Endless). */
export const ENDLESS_SCENERY_TREES = 25;
/** The next world's scenery is built, a piece a frame, from this many trees before a change. */
export const SCENERY_PREPARE_TREES = 4;

/** The world Endless shows while the next tree to fly through is tree `index` (from 0), given the worlds it travels through. */
export const sceneryAt = (index: number, worlds: readonly WorldId[]) => worlds[Math.floor(Math.max(0, index) / ENDLESS_SCENERY_TREES) % worlds.length];

export type FlightStageOptions = {
  /** The scenery: a level's own world, or the first of Endless's worlds. */
  world: WorldId;
  /**
   * Endless only: the worlds it travels through, 25 trees each, in order, then again (play/choose.ts
   * `endlessScenery`). The scenery never touches the rules: the stage only reads the flight.
   */
  scenery?: readonly WorldId[];
  look: IslanderLook;
  atmosphere?: Atmosphere;
  /** Tavi flies with every stage unless a caller passes its own companion slot. */
} & Pick<FlightWorldOptions, 'companion' | 'effects' | 'rings' | 'gliderDesign'>;

export class FlightStage {
  readonly world: FlightWorld;
  private readonly frame: Frame;
  private readonly treePool: Mutable<FlightTreeData>[] = [];
  private readonly fruitPool: Mutable<FlightFruitData>[] = [];
  private readonly windRecord: Mutable<FlightWindData> = { direction: 1, state: 'coming', secondsRemaining: 0 };
  private readonly nextRecord: Mutable<FlightNextOpening> = { x: 0, width: 0, openingY: 0.5, openingHeight: 0 };
  private clock = 0;
  private clearTop = 0;
  private wantClear = 0;
  private drawn = false;
  private rings: FlightRingsExtra | undefined = undefined;
  private readonly scenery: readonly WorldId[];
  private reached = 0;

  constructor({ world, look, atmosphere, scenery, ...slots }: FlightStageOptions) {
    this.scenery = scenery && scenery.length > 1 ? scenery : [];
    const first = this.scenery.length ? this.scenery[0] : world;
    // PROTOTYPE (p1.21): the web-only look switch (?ride=A|B|now, ?look=raised). It changes only what is drawn.
    const proto = rideSwitch();
    const protoSlots = rideLookFor(proto, slots.gliderDesign);
    this.world = new FlightWorld(first, look, {
      atmosphere,
      effects: createFlightEffectsSlot,
      companion: proto.ride === 'A' ? createEmptyCompanionSlot : createTaviSlot,
      ...slots,
      ...protoSlots,
    });
    this.frame = {
      islander: { x: 0, y: 0.5, secondsSinceLift: 0, hovering: true, visible: true, protected: false },
      trees: [],
      fruit: [],
      wind: null,
      effects: { hit: null, collected: [], soft: null },
      companion: { cheer: null, next: null },
      width: 1,
      height: 1,
      clearTop: 0,
      clock: 0,
      reducedMotion: false,
      atmosphere,
      tailwind: null,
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
  /** Number Canopy's rings for the next frames (p2.10), or undefined for none. The flying worlds never set them. */
  setRings(rings: FlightRingsExtra | undefined) {
    this.rings = rings;
  }

  /**
   * Lay out one frame. While the flight is frozen (paused, "Tap to fly", the 3, 2, 1 count) the forest
   * takes no time either, so clouds, fruit, wind and weather stay exactly where they are.
   */
  update(
    v: RulesView,
    dt: number,
    width: number,
    height: number,
    reduced: boolean,
    atmosphere?: Atmosphere,
    moments: readonly FlightMoment[] = [],
    cheers: readonly FlightCheerReason[] = [],
    tailwind: FlightTailwindData | null = null,
  ) {
    const f = this.frame;
    this.travel(v);
    const step = frozenPhase(v.phase) ? 0 : dt;
    this.clock += step;
    this.take(moments);
    // Tavi's latest cheer stays in the frame, stamped with the scene clock, so he starts each once.
    if (cheers.length) f.companion.cheer = { clock: this.clock, reason: cheers[cheers.length - 1] };
    if (v.next) {
      const n = this.nextRecord;
      n.x = v.next.x;
      n.width = v.next.width;
      n.openingY = v.next.mid;
      n.openingHeight = v.next.open;
      f.companion.next = n;
    } else f.companion.next = null;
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
    f.rings = this.rings;
    f.tailwind = tailwind;
    (f as { protoPhase?: string }).protoPhase = v.phase;
    // PROTOTYPE (p1.21): a probe for the stills (the rules' view) and a freeze that holds the drawn moment.
    const probe = ((globalThis as { __rideProto?: { view: RulesView | null; freeze: boolean; clock: number; stage: FlightStage | null } }).__rideProto ??= { view: null, freeze: false, clock: 0, stage: null });
    probe.view = v;
    probe.stage = this;
    probe.clock = this.clock;
    if (probe.freeze) return;
    this.world.update(f, step);
  }

  /**
   * Endless's travel: the scenery is the world of the next tree to fly through. The next world is
   * prepared a few trees ahead, so the frame that changes world only swaps scenery that is ready.
   */
  private travel(v: RulesView) {
    const worlds = this.scenery;
    if (!worlds.length) return;
    if (v.next) this.reached = v.next.index;
    const want = sceneryAt(this.reached, worlds);
    if (want !== this.world.worldId) this.world.setWorld(want);
    else if (this.reached % ENDLESS_SCENERY_TREES >= ENDLESS_SCENERY_TREES - SCENERY_PREPARE_TREES)
      this.world.prepareWorld(sceneryAt(this.reached + SCENERY_PREPARE_TREES, worlds));
  }

  /**
   * What this frame's moments start: the latest hit and soft touch stay in the frame, stamped with the
   * scene clock, so the effects slot starts each once. Golden and trail fruit are listed for this frame only.
   */
  private take(moments: readonly FlightMoment[]) {
    const e = this.frame.effects;
    e.collected.length = 0;
    for (const m of moments) {
      if (m.cue === 'bump') e.hit = { clock: this.clock, x: m.x, y: m.y, treeX: m.treeX ?? m.x } satisfies FlightHitEvent;
      else if (m.cue === 'golden' || m.cue === 'trail') e.collected.push({ clock: this.clock, x: m.x, y: m.y, kind: m.cue, inLine: m.inLine });
      else {
        const kind = SOFT[m.cue];
        if (kind) e.soft = { clock: this.clock, kind, x: m.x, y: m.y };
      }
    }
  }

  render(renderer: WebGLRenderer) {
    this.world.render(renderer);
  }

  dispose() {
    this.world.dispose();
  }
}
