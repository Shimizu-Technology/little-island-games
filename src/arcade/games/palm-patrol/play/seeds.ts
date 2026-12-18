/**
 * Which seed a 3D round plays (spec: "Planning bot & certification"). Every round plays one of the bot's
 * proved seeds from `patrol/proved.ts`, never today's 2D pools and never an unproved seed. A level with
 * no proved seeds is not served in 3D at all, so the board serves whatever the proved pool holds.
 */
import { provedPatrol } from '../patrol/proved';
import type { PatrolLevel } from '../patrol/levels';

/** The proved seeds for a level or Endless; empty when none are proved. */
export function provedPool(level: Pick<PatrolLevel, 'id'> | 'endless'): readonly number[] {
  return level === 'endless' ? provedPatrol.endless.seeds : (provedPatrol.levels[level.id] ?? []);
}

/** The proved seed a round plays, chosen by the round's own entropy. */
export function patrolServedSeed(level: Pick<PatrolLevel, 'id'> | 'endless', entropy: number): number {
  const pool = provedPool(level);
  if (!pool.length) throw new Error(`${level === 'endless' ? 'Endless' : level.id} has no proved seeds`);
  return pool[(entropy >>> 0) % pool.length];
}
