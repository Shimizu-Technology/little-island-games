/**
 * Clever Chicks, the learning world, in the 3D garden (spec: Clever Chicks). It still plays the old
 * 2D board: `learn` is never in the switch until p1.10, which owns this file and fills these in.
 */
import type { RailTile } from '../three/frame';

const NONE: readonly RailTile[] = [];
/** The number or letter tiles drawn in the garden; none in the arcade worlds. */
export const learningTiles = (): readonly RailTile[] => NONE;
