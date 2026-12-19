/**
 * Rail Parade's off switch on its own (spec: Off switch): the worlds, by id, that play the 3D parade,
 * "learn" for Clever Chicks and "endless" for Endless. Every mode is on: the six worlds, Clever Chicks
 * and Endless switched on together, so no build mixes old and new worlds after World 1. This module
 * imports nothing, so a shared module (the shelf and Home icon) can read the switch without loading Rail
 * Parade's levels. `choose.ts` hands on this same Set, with the questions that read it.
 */
export const RAIL_3D: ReadonlySet<string> = new Set(['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless']);

/**
 * Whether every mode plays the 3D parade. Only then do the pictures that are not one level's change:
 * the shelf and Home icon, and the closet. Read each time, so it follows the set. The modes are written
 * out here because this file imports nothing; tests/rail-play-switch.test.ts checks them against the
 * arcade's own world list.
 */
export const railWholeGame = () => ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless'].every(mode => RAIL_3D.has(mode));
