/**
 * The flight's phases as the board and the scene see them (flight/engine.ts, FlightPhase). One place,
 * so the controller and the scene can't disagree about when the world moves.
 */
import type { FlightPhase } from '../flight/engine';

const MOVING: ReadonlySet<FlightPhase> = new Set<FlightPhase>(['fly', 'count', 'landing']);
const FROZEN: ReadonlySet<FlightPhase> = new Set<FlightPhase>(['paused', 'ready', 'count']);

/** The rules move time: flying, the 3, 2, 1 count or landing. A turn of the device freezes these. */
export const movingPhase = (phase: FlightPhase) => MOVING.has(phase);
/**
 * Nothing on screen moves (spec: Pausing): paused, "Tap to fly" and the 3, 2, 1 count. The count
 * moves the rules' clock but not the forest. A hover keeps its gentle motion.
 */
export const frozenPhase = (phase: FlightPhase) => FROZEN.has(phase);
