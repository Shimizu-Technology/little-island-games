/**
 * A tossed object's plain arc (spec-fruit-splash: "Tosses"): speed up and across, plus the pull. Its place on any
 * tick is worked out from its launch, never stepped, so it is the same however time is cut.
 */
import { TICKS_PER_SECOND } from './tuning';

export type SplashObject = {
  /** Unique in the round, in launch order. */
  id: number;
  kind: 'fruit';
  /** Which island fruit it is drawn as; the rules never read it. */
  look: number;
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
