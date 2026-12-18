/**
 * Number Grove in 3D (spec: Number Grove). It keeps today's 2D board until its own ticket builds the
 * 3D grove's math levels, so it answers "not here" for every level, whatever the off switch holds.
 * Its own module keeps that later work clear of the arcade board.
 */
import type { ArcadeLevel } from '../../../types';

/** The 3D Number Grove level for this one. None is served yet, so every Number Grove level plays in 2D. */
export function numberGrove3D(level: Pick<ArcadeLevel, 'id' | 'world'>): null {
  void level;
  return null;
}
