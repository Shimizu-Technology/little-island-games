/**
 * Tall Order's motion between the engine's facts (order p1.18; spec-tall-order L91, L110, L116, L139, L186). Pure: no
 * React and no three, so the 3D beach, the stand-in board and the tests share it. None of it is a rule: the engine
 * judges, scores and bends the tower, and every number here only says how a moment that already happened is drawn.
 *
 * - **A catch settles.** The engine tests a fruit as its bottom meets the catch line and counts the catch then; the fruit
 *   is drawn nestled 0.06 H lower (spec L110). Drawn there at once it would jump, so it is drawn sinking from where it
 *   was tested to its nestled place over the engine's settle, at about the speed it fell, slowing to a stop with a
 *   sink of at most 0.0075 H past its place and back (the spec's settle bounce, at most 0.01 H over 0.17 s). On the catch
 *   tick it is drawn exactly where it was tested, so the 1% rule holds at the moment the catch counts. Reduce Motion
 *   keeps the eased move and drops the sink.
 * - **A miss lands in the sand.** The engine lets go of a missed fruit at the catch line. The beach keeps drawing it:
 *   it falls on from exactly where the engine last had it, faster as it goes, and drifts back onto the sand behind the
 *   tray, where it lands with a soft bump and lies on its side. Once the camera has climbed it falls out of the bottom
 *   of the view instead; it is never left out in mid-air. When the engine's twelve kept misses are full, the oldest one
 *   sinks into the sand rather than blinking out. Reduce Motion drops the tumble and the bump.
 * - **Falling fruit sway** a little as they fall, each to its own beat, and are upright again before they reach the
 *   catch line, so what is tested is what is drawn. None under Reduce Motion.
 * - **The tower leans.** Each kept piece is turned to the slope of the bend through it (the engine's leans), so the bend
 *   reads as a lean, not a shear. Reduce Motion keeps it: it is the engine's bend, drawn.
 */
import { SAND_KEPT, type OrderFruit, type OrderState } from '../order/engine';
import type { FruitKind } from '../order/levels';
import { bottomAt } from '../order/plan';
import { SETTLE_TICKS, type TowerSettle } from '../order/tower';
import { FALL_SPEED, FRUIT_SIZE, STEP_HEIGHT, TICKS_PER_SECOND } from '../order/tuning';

/** How far below where it was tested a caught fruit is drawn once settled: it nestles into the fruit below. */
export const SETTLE_DROP = FRUIT_SIZE - STEP_HEIGHT;
/** The settle's bounce: how far past its place the fruit sinks before it comes back (at most the spec's 0.01 H). */
export const SETTLE_SINK = 0.0075;
/** The share of the settle spent sinking to its lowest point; the rest is the rebound. */
export const SETTLE_LAND = 0.72;

const smooth = (u: number) => u * u * (3 - 2 * u);
const clamp01 = (u: number) => Math.max(0, Math.min(1, u));

/**
 * How far above its nestled place a caught fruit is drawn, `since` ticks after its catch: SETTLE_DROP on the catch tick,
 * then sinking at about the fall speed and slowing to a stop SETTLE_SINK below its place, and back up to it by the end
 * of the engine's settle. Under Reduce Motion the same eased move with no sink: it never passes its place.
 */
export function settleLift(since: number, reduceMotion: boolean): number {
  if (since <= 0) return SETTLE_DROP;
  const u = since / SETTLE_TICKS;
  if (u >= 1) return 0;
  const sink = reduceMotion ? 0 : SETTLE_SINK, land = reduceMotion ? 1 : SETTLE_LAND;
  if (u < land) {
    // A cubic from SETTLE_DROP down to −sink: it starts at the fall speed and ends still.
    const t = u / land, span = SETTLE_DROP + sink, speed = FALL_SPEED * (land * SETTLE_TICKS) / TICKS_PER_SECOND;
    const gone = span * (3 * t * t - 2 * t * t * t) + speed * (t * t * t - 2 * t * t + t);
    return SETTLE_DROP - gone;
  }
  return -sink * (1 - smooth((u - land) / (1 - land)));
}

/** The top fruit's lift on this tick, from the engine's settle: nothing before a catch. */
export const topLift = (settle: TowerSettle | null, tick: number, reduceMotion: boolean) => (settle ? settleLift(tick - settle.at, reduceMotion) : 0);

/** A falling fruit's sway: its greatest turn (radians), its period, and how far above the catch line it is upright again. */
export const SWAY_TURN = 0.12, SWAY_SECONDS = 1.5, SWAY_CLEAR = 0.15;
const beat = (n: number) => { const s = Math.sin(n * 91.7 + 13.1) * 43758.5453; return s - Math.floor(s); };
/**
 * A falling fruit's turn about its middle (radians, anticlockwise), its bottom `above` H over the catch line: a slow
 * sway to its own beat, fading out over the last SWAY_CLEAR above the line so it is upright as it is tested. None under
 * Reduce Motion.
 */
export function fallTurn(n: number, tick: number, above: number, reduceMotion: boolean): number {
  if (reduceMotion) return 0;
  const t = tick / TICKS_PER_SECOND, phase = beat(n) * Math.PI * 2;
  return SWAY_TURN * Math.sin((2 * Math.PI * t) / SWAY_SECONDS + phase) * smooth(clamp01(above / SWAY_CLEAR));
}

/**
 * Each kept piece's turn (radians, anticlockwise) to the slope of the bend through it, bottom first: the mean of its
 * lean from the piece below and the next piece's lean from it, over one step. The top piece takes its own lean only,
 * so a settling top fruit's slide onto the one below never tilts it. A tower leaning right turns its pieces clockwise.
 */
export function pieceTilts(lean: readonly number[]): number[] {
  return lean.map((l, i) => -Math.atan((i + 1 < lean.length ? (l + lean[i + 1]) / 2 : l) / STEP_HEIGHT));
}

/**
 * How big a falling fruit is drawn as it comes in through the window's top edge (three/window.ts): grown about its
 * bottom, which stays at the engine's place, so the whole fruit is always below the window plane and is never drawn cut.
 * `bottom` is how far its bottom point is inside the plane (the plane's n · p + c there), `normalY` the plane's normal's
 * height (below 0: it points down into the playfield) and `reach` the radius round the fruit's middle that holds all of
 * it, outline and any turn included, at full size; its middle is FRUIT_SIZE/2 above its bottom. 0 while its bottom is at
 * or above the edge, so it shows the moment its bottom comes in, as before, and whole once there is room. It follows the
 * fruit's own fall, so it is the same under Reduce Motion.
 */
export function entryScale(bottom: number, normalY: number, reach: number): number {
  return clamp01(bottom / (reach - normalY * (FRUIT_SIZE / 2)));
}

/** A missed fruit falls on faster (H/s²), and lies in the sand this far behind the fruit plane, behind the tray. */
export const MISS_PULL = 2.5, SAND_DEPTH = -1;
/** Its bump on landing: how high and how long; and how long the oldest kept miss takes to sink into the sand. */
export const BUMP_HEIGHT = 0.015, BUMP_SECONDS = 0.22, SINK_SECONDS = 0.4;

/** A missed fruit falling on: the engine's fruit as last seen, and the drawing clock (seconds) when its fall-on began. */
export type MissFlight = { readonly miss: number; readonly fruit: OrderFruit; readonly tick: number; readonly clock: number };
/** One of the engine's kept misses pushed out by a newer one, sinking into the sand from the drawing clock's `clock`. */
export type SandLeaving = { readonly kind: FruitKind; readonly x: number; readonly clock: number };

/**
 * Where a missed fruit is, `after` seconds of drawing after its fall-on began: its middle's height in the fruit plane's
 * terms and its depth, how far it has turned toward lying down, and whether it has landed. `restY` is its middle's
 * height lying in the sand (the sand's height plus half its lying height).
 */
export function missAt(flight: MissFlight, after: number, restY: number, reduceMotion: boolean): { y: number; z: number; lie: number; landed: boolean } {
  const f = flight.fruit, from = bottomAt(f.from, f.at, flight.tick, f.fall) + FRUIT_SIZE / 2, v = f.fall, drop = Math.max(0, from - restY);
  const fallFor = (-v + Math.sqrt(v * v + 2 * MISS_PULL * drop)) / MISS_PULL, t = Math.max(0, after);
  if (t < fallFor) {
    const y = from - v * t - (MISS_PULL / 2) * t * t, u = drop > 0 ? clamp01((from - y) / drop) : 1;
    return { y, z: SAND_DEPTH * u, lie: reduceMotion ? 0 : smooth(u), landed: false };
  }
  const b = t - fallFor, bump = reduceMotion || b >= BUMP_SECONDS ? 0 : BUMP_HEIGHT * Math.sin((Math.PI * b) / BUMP_SECONDS);
  return { y: restY + bump, z: SAND_DEPTH, lie: reduceMotion ? 0 : 1, landed: b >= BUMP_SECONDS || reduceMotion };
}

/**
 * The beach's memory of misses between frames (drawing only). Each frame it is shown the round: a fruit that left the
 * air as the engine's miss count rose, matched to the new misses it kept (kind and x), falls on from where it was; a
 * kept miss pushed out of the engine's twelve sinks away. A state it can't follow (a new round, a restore) starts it
 * afresh, with every kept miss lying in the sand.
 */
export class MissTracker {
  private air = new Map<number, OrderFruit>();
  private missed = 0;
  private tick = -1;
  private sand: readonly { kind: FruitKind; x: number }[] = [];
  readonly flights: MissFlight[] = [];
  readonly leaving: SandLeaving[] = [];

  update(s: Pick<OrderState, 'tick' | 'missed' | 'sand' | 'fruit'>, clock: number): void {
    if (s.tick < this.tick || s.missed < this.missed || this.tick < 0) {
      this.flights.length = this.leaving.length = 0;
    } else if (s.missed > this.missed) {
      const fresh = s.missed - this.missed, gone = [...this.air.values()].filter(f => !s.fruit.some(g => g.n === f.n));
      const kept = s.sand.slice(-Math.min(fresh, s.sand.length));
      kept.forEach((k, j) => {
        const i = gone.findIndex(f => f.kind === k.kind && f.x === k.x);
        if (i < 0) return;
        const [fruit] = gone.splice(i, 1);
        this.flights.push({ miss: s.missed - kept.length + j, fruit, tick: s.tick, clock });
      });
      // The engine keeps the last twelve: the ones it let go of sink into the sand.
      const out = Math.max(0, this.sand.length + fresh - s.sand.length);
      for (const k of this.sand.slice(0, Math.min(out, this.sand.length))) this.leaving.push({ kind: k.kind, x: k.x, clock });
      // At most SAND_KEPT sink at once (the oldest goes first), so the beach's fruit slots always hold them.
      if (this.leaving.length > SAND_KEPT) this.leaving.splice(0, this.leaving.length - SAND_KEPT);
    }
    const first = s.missed - s.sand.length;
    for (let i = this.flights.length - 1; i >= 0; i--) if (this.flights[i].miss < first) this.flights.splice(i, 1);
    for (let i = this.leaving.length - 1; i >= 0; i--) if (clock - this.leaving[i].clock >= SINK_SECONDS || clock < this.leaving[i].clock) this.leaving.splice(i, 1);
    this.air = new Map(s.fruit.map(f => [f.n, f]));
    this.missed = s.missed;
    this.tick = s.tick;
    this.sand = s.sand;
  }

  /** The fall-on of kept miss number `miss` (counted from the round's first miss), if it is still being drawn. */
  flightOf(miss: number): MissFlight | undefined {
    return this.flights.find(f => f.miss === miss);
  }

  /** Forgets a flight that has landed. */
  landed(miss: number): void {
    const i = this.flights.findIndex(f => f.miss === miss);
    if (i >= 0) this.flights.splice(i, 1);
  }
}
