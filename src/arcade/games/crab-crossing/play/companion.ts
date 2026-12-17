/**
 * Companion: Kiko hops a row behind the Islander and one column to the side (spec: Kiko). He joins
 * the scene in p1.09; until then this module draws nothing, and the scene asks it every frame so
 * that ticket only fills it in.
 */
import type { CrossingView } from '../crossing/engine';

export type CompanionFrame = { row: number; col: number; visible: boolean };

export function companionFrame(_view: CrossingView, _out: CompanionFrame): CompanionFrame | null {
  return null;
}
