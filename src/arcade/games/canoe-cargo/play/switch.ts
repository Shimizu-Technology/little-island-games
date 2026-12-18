/**
 * Canoe Cargo's 3D off switch on its own (spec: "Off switch"), so shared modules such as the arcade's
 * audio can read it without loading any of the game's levels, rules or seed pools. It imports nothing
 * at run time. The set ships empty until the family asks to try the new game; play/choose.ts
 * re-exports it with the helpers that read it.
 */
import type { WorldId } from '../../../types';

export type Cargo3DSwitch = ReadonlySet<WorldId | 'endless'>;

export const CARGO_3D: Cargo3DSwitch = new Set<WorldId | 'endless'>();
