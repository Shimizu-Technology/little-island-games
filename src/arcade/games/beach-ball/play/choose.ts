/**
 * Which Beach Ball a level plays. While this set is empty, as it ships, every world, Counting Coast
 * and Free Play play today's 2D Beach Ball exactly as before. This set is the only switch: turning
 * a world on is a one-line change.
 */
import type { ArcadeLevel, WorldId } from "../../../types";

export const BEACH_3D: ReadonlySet<WorldId | "endless"> = new Set<WorldId | "endless">();

/** True when this level, or Free Play, plays the new Beach Ball under the given switch. */
export const playsBeach3D = (level: Pick<ArcadeLevel, "world"> | "endless", set: ReadonlySet<WorldId | "endless"> = BEACH_3D) =>
  set.has(level === "endless" ? "endless" : level.world);
