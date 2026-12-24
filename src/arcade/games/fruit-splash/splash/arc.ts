/**
 * A tossed object's plain arc (spec-fruit-splash: "Tosses", "Helper"): speed up and across, plus the pull. Its place
 * on any tick is worked out from its launch, never stepped, so it is the same however time is cut.
 *
 * A planned object is variant-neutral (design note §4): its launch tick, launch point, sideways speed, base size and
 * an apex code `u` in [0, 1]. Helper fixes how it flies when its toss leaves:
 *
 * - off: pull 1.30 H/s², highest point lerp(0.65, 0.80, u), its base size;
 * - on: pull 1.05 H/s², highest point lerp(0.78, 0.84, u), 10% bigger.
 *
 * The sideways speed and the launch tick are the same in both, so Helper changes how fruit fly, never which come or
 * when. A toss is wholly one variant, and Helper's toss brings no puffer fish: it tosses the rest without it.
 */
import { APEX, HELPER_APEX, HELPER_PULL, HELPER_SIZE, PULL, TICKS_PER_SECOND } from './tuning';

export type SplashObject = {
  /** Unique in the round, in launch order. */
  id: number;
  /** A fruit, or a sleepy puffer fish (spec-fruit-splash: "The sleepy puffer fish"), which costs 3 points when sliced. */
  kind: 'fruit' | 'puffer';
  /** Which island fruit it is drawn as (0 for a puffer fish); the rules never read it. */
  look: number;
  /** The round-global 0-based index of the toss it came from: from the round's first toss, never restarting. */
  toss: number;
  /** The tick it leaves the water, centre at the waterline. */
  launch: number;
  /** The tick its centre is back at the waterline, when it splashes back. */
  land: number;
  /** Where it leaves the water. */
  x0: number;
  /** Sideways and upward speed at launch, in H/s. */
  vx: number;
  vy: number;
  /** The pull on it, in H/s². */
  pull: number;
  /** Half its size, in H. */
  r: number;
};

/** A planned object, before Helper fixes how it flies. `r` is half its size without Helper. */
export type PlannedObject<K extends string = SplashObject['kind']> = {
  readonly id: number;
  readonly kind: K;
  readonly look: number;
  readonly launch: number;
  readonly x0: number;
  readonly vx: number;
  /** The apex code: 0 is the variant's lowest highest point, 1 its highest. */
  readonly u: number;
  readonly r: number;
};

/** Its centre on `tick`. */
export function objectAt(o: Pick<SplashObject, 'launch' | 'x0' | 'vx' | 'vy' | 'pull'>, tick: number) {
  const t = (tick - o.launch) / TICKS_PER_SECOND;
  return { x: o.x0 + o.vx * t, y: o.vy * t - (o.pull * t * t) / 2 };
}

/** The upward speed that reaches `apex` under `pull`. */
export const launchSpeed = (apex: number, pull: number) => Math.sqrt(2 * pull * apex);
/** Seconds from the centre leaving the waterline to its coming back. */
export const airSeconds = (vy: number, pull: number) => (2 * vy) / pull;
/** The first tick its centre is back at or below the waterline. */
export const landTick = (launch: number, vy: number, pull: number) => launch + Math.ceil(airSeconds(vy, pull) * TICKS_PER_SECOND);

const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
/** The pull a variant flies under. */
export const pullOf = (helper: boolean) => (helper ? HELPER_PULL : PULL);
/** A variant's highest point for apex code `u`. */
export const apexOf = (u: number, helper: boolean) => (helper ? lerp(HELPER_APEX[0], HELPER_APEX[1], u) : lerp(APEX[0], APEX[1], u));

/** How a planned object flies in one variant: its arc, its size and the toss it belongs to. */
export function flown<K extends string>(p: PlannedObject<K>, helper: boolean, toss: number) {
  const pull = pullOf(helper), vy = launchSpeed(apexOf(p.u, helper), pull);
  return { id: p.id, kind: p.kind, look: p.look, toss, launch: p.launch, land: landTick(p.launch, vy, pull), x0: p.x0, vx: p.vx, vy, pull, r: helper ? HELPER_SIZE * p.r : p.r };
}

/** A toss as it flies in one variant: Helper's brings no puffer fish, and tosses the rest without it. */
export function tossFlown<K extends string>(objects: readonly PlannedObject<K>[], helper: boolean, toss: number) {
  return objects.filter(o => !helper || o.kind !== 'puffer').map(o => flown(o, helper, toss));
}
