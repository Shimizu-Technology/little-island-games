/**
 * Which Beach Ball a level plays. For the gate build (BB1.24) the set holds all six worlds, Counting Coast
 * and Free Play, so every level and Free Play play the new 3D beach. The off-switch tests
 * (tests/beach-play-switch.test.ts) still prove that an empty set plays today's 2D Beach Ball everywhere,
 * until the family accepts the gate build and the 2D game is retired. This set is the only switch:
 * turning a world off again is a one-line change.
 */
import type { ArcadeLevel, WorldId } from "../../../types";

export const BEACH_3D: ReadonlySet<WorldId | "endless"> = new Set<WorldId | "endless">(["w1", "w2", "w3", "w4", "w5", "w6", "learn", "endless"]);

/** True when this level, or Free Play, plays the new Beach Ball under the given switch. */
export const playsBeach3D = (level: Pick<ArcadeLevel, "world"> | "endless", set: ReadonlySet<WorldId | "endless"> = BEACH_3D) =>
  set.has(level === "endless" ? "endless" : level.world);
