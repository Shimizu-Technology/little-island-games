/**
 * Which Beach Ball a level plays. For the family checkpoint (BB1.19) the set holds World 1 and Free
 * Play, so Sunny Sands and Free Play play the new 3D beach while Worlds 2 to 6 and Counting Coast still
 * play today's 2D Beach Ball. The off-switch tests (tests/beach-play-switch.test.ts) still prove that an
 * empty set plays today's 2D Beach Ball everywhere. This set is the only switch: turning a world on is
 * a one-line change.
 */
import type { ArcadeLevel, WorldId } from "../../../types";

export const BEACH_3D: ReadonlySet<WorldId | "endless"> = new Set<WorldId | "endless">(["w1", "endless"]);

/** True when this level, or Free Play, plays the new Beach Ball under the given switch. */
export const playsBeach3D = (level: Pick<ArcadeLevel, "world"> | "endless", set: ReadonlySet<WorldId | "endless"> = BEACH_3D) =>
  set.has(level === "endless" ? "endless" : level.world);
