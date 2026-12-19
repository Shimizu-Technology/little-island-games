/**
 * Palm Patrol's off switch on its own (spec: "Off switch (`PALM_3D`) lifecycle"): the worlds, by id, that
 * play the 3D grove, and "endless" for Endless. For the family checkpoint the set holds World 1 and Endless;
 * Worlds 2 to 6 and Number Grove still play today's 2D game. The off-switch test (tests/patrol-switch.test.ts)
 * still proves that an empty set plays today's 2D game everywhere. This module imports nothing, so a shared
 * module (the arcade's sounds, the closet's words, the pictures) can read the switch without loading Palm
 * Patrol's levels or seeds. `choose.ts` re-exports it, with the questions that read it.
 */
export const PALM_3D: ReadonlySet<string> = new Set(['w1', 'endless']);
