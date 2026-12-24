/**
 * Fruit Bat Flight's one remaining switch (amendment 2): the modes, by id, that show the ride and the raised look.
 * Read as `RIDE_LOOK.has(mode)`: the world for a level, 'endless' for Endless and 'learn' for Number Canopy. It ships
 * with every mode, so the Islander rides Tavi through every world's raised look, Number Canopy and Endless; that is
 * the one look the game ships. Only tests empty it, for the glider-era proofs (tests/helpers/ride-switch.ts). To roll
 * the look back, revert its merge commit, not the switch. A follow-up (p1.13b) removes it with the glider-era code.
 *
 * This module imports nothing, so a shared module (the closet's words, the shelf and Home icon, the medallion's
 * pictures) can read it without loading the game's levels.
 */
export const RIDE_LOOK: ReadonlySet<string> = new Set(['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless']);
