/**
 * Palm Patrol's off switch on its own (spec: "Off switch (`PALM_3D`) lifecycle"): the worlds, by id, that
 * play the 3D grove, and "endless" for Endless. For the gate build (PP1.16) the set holds all six worlds,
 * Number Grove and Endless, so every level plays the 3D grove. The off-switch test (tests/patrol-switch.test.ts)
 * still proves that an empty set plays today's 2D game everywhere, until the phase's last ticket retires it with
 * the 2D code. This module imports nothing, so a shared module (the arcade's sounds, the closet's words, the
 * pictures) can read the switch without loading Palm Patrol's levels or seeds. `choose.ts` re-exports it, with
 * the questions that read it.
 */
export const PALM_3D: ReadonlySet<string> = new Set(['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless']);
