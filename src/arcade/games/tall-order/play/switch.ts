/**
 * Tall Order's 3D switch (order p1.09): the modes, by id, whose rounds draw the 3D beach on the shared arcade 3D kit,
 * a world's id for its levels and "endless" for Endless. A mode not listed keeps the plain stand-in board the rules were
 * first built on. Both draw the same engine on the same loop, with the same touches, keys and pauses, so switching never
 * changes a round (tests/order-board-3d.test.tsx). This module imports nothing, so a shared module can read it without
 * loading the game. The game itself stays off for families while `arcadeOffIds` lists it.
 */
export const ORDER_3D: ReadonlySet<string> = new Set(['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless']);
/**
 * Number Stand (order p2.07), Tall Order's learning world, built ahead of Phase 2. Until this is true the family build
 * is unchanged: the play entry lists only World 1's levels, the game's worlds are World 1 alone, and no level id or save
 * reaches Number Stand. Order p2.09 turns it on with the rest of Phase 2.
 */
export const NUMBER_STAND_SHOWN = false;
