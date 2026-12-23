/**
 * From the stand-in board's touches to the engine's inputs. Only the sideways position counts: a touch's height never
 * reaches the engine, so up-and-down movement does nothing. Positions are in points from the board's left edge.
 */
import type { OrderInput } from '../order/engine';

/** The board's playfield: its height in points and its middle's distance from the board's left edge. */
export type OrderField = { h: number; middle: number };

/** A point's sideways position in H from the middle of the play envelope. */
export const sideways = (field: OrderField, pointX: number) => (pointX - field.middle) / field.h;

export type TouchKind = 'down' | 'move' | 'up';
/** One touch as the engine hears it. A touch with no identifier, such as a mouse, is finger 0. */
export function touchInput(field: OrderField, kind: TouchKind, id: number | undefined, pointX: number): OrderInput {
  const finger = typeof id === 'number' && Number.isFinite(id) ? id : 0;
  if (kind === 'up') return { type: 'up', id: finger };
  return { type: kind, id: finger, x: sideways(field, pointX) };
}
