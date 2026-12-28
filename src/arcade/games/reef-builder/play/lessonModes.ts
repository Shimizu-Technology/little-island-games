/**
 * Which kinds of Reef Builder level have their own 3D "Show me" lesson (RB1.17, issue #591). Pure data, loaded with the
 * lesson (lesson.ts and ShowMe.tsx, behind Round3D.tsx's lazy `import("./ShowMe")`), never with the arcade: the entry
 * answers `ownLesson` from the level alone (entry.tsx), and tests/reef-3d-lesson-wiring.test.ts holds the two to the
 * same answer for every level.
 *
 */
import type { Reef3DLayoutMode } from "./layout";

export const REEF_LESSON_MODES = new Set<Reef3DLayoutMode>(["world", "free", "make-ten"]) as ReadonlySet<Reef3DLayoutMode>;

/** The kind of level a level is, for its lesson: Free Play, Make Ten or a world. */
export const reefLessonModeOf = (level: { readonly world: string } | "endless"): Reef3DLayoutMode =>
  level === "endless" ? "free" : level.world === "learn" ? "make-ten" : "world";
