/**
 * Which kinds of Reef Builder level have their own 3D "Show me" lesson (RB1.17, issue #591). Pure data, loaded with the
 * lesson (lesson.ts and ShowMe.tsx, behind Round3D.tsx's lazy `import("./ShowMe")`), never with the arcade: the entry
 * answers `ownLesson` from the level alone (entry.tsx), and tests/reef-3d-lesson-wiring.test.ts holds the two to the
 * same answer for every level.
 *
 * The worlds and Free Play have one. Make Ten's ("make-ten", a 6 going beside the 4) comes with RB1.21, which adds it
 * here, its script in lesson.ts and its case in entry.tsx; until then a Make Ten level keeps the screen's own lesson.
 */
import type { Reef3DLayoutMode } from "./layout";

export const REEF_LESSON_MODES = new Set<Reef3DLayoutMode>(["world", "free"]) as ReadonlySet<Reef3DLayoutMode>;

/** The kind of level a level is, for its lesson: Free Play, Make Ten or a world. */
export const reefLessonModeOf = (level: { readonly world: string } | "endless"): Reef3DLayoutMode =>
  level === "endless" ? "free" : level.world === "learn" ? "make-ten" : "world";
