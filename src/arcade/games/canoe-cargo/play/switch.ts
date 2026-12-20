/**
 * Canoe Cargo's 3D off switch on its own (spec: "Off switch"), so shared modules such as the arcade's
 * audio can read it without loading any of the game's levels, rules or seed pools. It imports nothing
 * at run time. For the family checkpoint (CC1.11) the set holds World 1 and Endless; Worlds 2 to 6 and
 * Number Voyage still play today's 2D game. The off-switch tests (tests/cargo-play-switch.test.ts) still
 * prove that an empty set plays today's 2D game everywhere. play/choose.ts re-exports the set with the
 * helpers that read it.
 */
import type { WorldId } from '../../../types';

export type Cargo3DSwitch = ReadonlySet<WorldId | 'endless'>;

export const CARGO_3D: Cargo3DSwitch = new Set<WorldId | 'endless'>(['w1', 'endless']);
