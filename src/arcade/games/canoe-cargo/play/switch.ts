/**
 * Canoe Cargo's 3D off switch on its own (spec: "Off switch"), so shared modules such as the arcade's
 * audio can read it without loading any of the game's levels, rules or seed pools. It imports nothing
 * at run time. For the gate build (CC1.17) the set holds all six worlds, Number Voyage and Endless, so
 * every Canoe Cargo level plays the 3D hold. The off-switch tests (tests/cargo-play-switch.test.ts) still
 * prove that an empty set plays today's 2D game everywhere. play/choose.ts re-exports the set with the
 * helpers that read it.
 */
import type { WorldId } from '../../../types';

export type Cargo3DSwitch = ReadonlySet<WorldId | 'endless'>;

export const CARGO_3D: Cargo3DSwitch = new Set<WorldId | 'endless'>(['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless']);
