/**
 * The tracer's tosses (splash p1.08): one fruit at a time in a plain arc, from the round's seed. World 1's real
 * pace, clusters and two-fruit tosses arrive in splash p1.09; Helper's higher, slower fruit in p1.10.
 */
import { nextRandom } from '../../../types';
import { landTick, launchSpeed, type SplashObject } from './arc';
import { APEX, BAND_HALF, PULL, SIDEWAYS, SIZE, TICKS_PER_SECOND } from './tuning';

const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
/** How many island fruit the views can draw. */
export const FRUIT_LOOKS = 4;

/**
 * One fruit from the generator's state `rng`, leaving at `launch`. Its size, highest point and sideways speed are
 * drawn inside the tables, and its launch point is chosen so its whole body stays inside the band for its whole arc.
 */
export function tossFruit(rng: number, id: number, launch: number): { rng: number; fruit: SplashObject } {
  let a: number, u: number, s: number, e: number, k: number;
  [rng, a] = nextRandom(rng);
  [rng, u] = nextRandom(rng);
  [rng, s] = nextRandom(rng);
  [rng, e] = nextRandom(rng);
  [rng, k] = nextRandom(rng);
  const r = lerp(SIZE[0], SIZE[1], a) / 2, pull = PULL, vy = launchSpeed(lerp(APEX[0], APEX[1], u), pull);
  // The drift is bounded at the landing tick itself, the first whole tick at or after the centre is back down, so the
  // body stays inside the band on every tick the fruit is drawn, `land` included.
  const land = landTick(launch, vy, pull), vx = lerp(-SIDEWAYS, SIDEWAYS, s), drift = (vx * (land - launch)) / TICKS_PER_SECOND;
  const lo = -BAND_HALF + r + Math.max(0, -drift), hi = BAND_HALF - r - Math.max(0, drift);
  const x0 = lerp(lo, hi, e);
  return { rng, fruit: { id, kind: 'fruit', look: Math.min(FRUIT_LOOKS - 1, Math.floor(k * FRUIT_LOOKS)), launch, land, x0, vx, vy, pull, r } };
}
