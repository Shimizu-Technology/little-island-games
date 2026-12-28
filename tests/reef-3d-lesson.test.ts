/**
 * RB1.17 (issue #591): Reef Builder 3D's "Show me" lesson plays the real game (play/lesson.ts). Every check reads the
 * real engine's state as the lesson's own touches leave it, through the board's own run and gesture path: nothing here
 * restates a lesson constant as the answer.
 */
import { describe, expect, it } from "vitest";
import { CORALS } from "../src/arcade/games/reef-builder/play/corals";
import { createReef3D } from "../src/arcade/games/reef-builder/play/engine3d";
import {
  REEF_LESSON_FADE_MS,
  REEF_LESSON_LINES,
  REEF_LESSON_READER_LEAD_MS,
  REEF_WORLD_LESSON,
  ReefLessonRound,
  reefLessonFor,
  reefLessonFrame,
  reefLessonReef,
  reefLessonSchedule,
  reefLessonStills,
  type ReefLessonBeat,
} from "../src/arcade/games/reef-builder/play/lesson";
import { REEF_LESSON_MODES } from "../src/arcade/games/reef-builder/play/lessonModes";
import { rulesForReef3DLevel, validReef3DState } from "../src/arcade/games/reef-builder/play/state";
import { reef3DLevel } from "../src/arcade/games/reef-builder/play/levels3d";

const BOTTOM = [56, 57, 58, 59, 60, 61, 62, 63];
/** Arenas the lesson draws in: the virtual arenas ShowMe.tsx frames the sheet's picture with on the stills' screens. */
const ARENAS: [number, number][] = [[340, 440], [320, 420], [360, 470], [560, 360], [640, 300], [400, 520]];

/** Plays a whole showing at 60 fps, noting each change of beat and the play time it came on. */
function playThrough(width = 340, height = 440) {
  const round = new ReefLessonRound(REEF_WORLD_LESSON, reefLessonFrame(width, height, "world"));
  const beats: { beat: ReefLessonBeat; at: number }[] = [{ beat: round.beat, at: 0 }];
  while (!round.done) {
    round.advance(1000 / 60);
    if (round.beat !== beats.at(-1)!.beat) beats.push({ beat: round.beat, at: round.time });
  }
  return { round, beats };
}

describe("the lesson reef", () => {
  it("is a valid round of W1-1's own rules and opening tray, with a gap the tray's Trio fills", () => {
    const reef = reefLessonReef(REEF_WORLD_LESSON), opening = createReef3D("w1-1", 0);
    expect(validReef3DState(reef)).toBe(true);
    expect(reef.rules).toEqual(rulesForReef3DLevel(reef3DLevel("w1-1")!));
    expect(reef.pieces).toEqual(opening.pieces);
    expect(reef.fish).toEqual(opening.fish);
    const open = BOTTOM.filter((s) => reef.board[s] === 0);
    const trio = CORALS[reef.pieces[REEF_WORLD_LESSON.slot]!.shape]!;
    expect(open.length).toBe(trio.cells.length);
    expect(reef.board.filter((v, i) => v !== 0 && !BOTTOM.includes(i))).toEqual([]);
  });
});

describe("one showing on the real engine", () => {
  it("lifts, shows the landing light, glows the row, then drops and clears it with the fish swimming free, in that order", () => {
    const { round, beats } = playThrough();
    expect(beats.map((b) => b.beat)).toEqual(["ready", "lift", "light", "glow", "clear"]);
    const r = round.run.runtime.round;
    expect(r.lines).toBe(1);
    expect(r.moves).toBe(1);
    expect(r.rescued).toBe(1);
    expect(r.lastClear.sort((a, b) => a - b)).toEqual(BOTTOM);
    expect(BOTTOM.every((s) => r.board[s] === 0)).toBe(true);
    expect(r.lastFishCells).toEqual(reefLessonReef(REEF_WORLD_LESSON).fish);
    expect(r.status).toBe("playing");
  });

  it("lifts the coral the moment the finger comes down, before it moves", () => {
    const round = new ReefLessonRound(REEF_WORLD_LESSON, reefLessonFrame(340, 440, "world"));
    round.seek(REEF_WORLD_LESSON.times.down);
    expect(round.run.gesture.drag?.slot).toBe(REEF_WORLD_LESSON.slot);
    expect(round.scene(0, false).held).not.toBeNull();
    expect(round.scene(0, false).landing).toEqual([]);
  });

  it("each still is its beat, as the round itself shows it: the light alone, then the row's glow, then the clear", () => {
    const frame = reefLessonFrame(340, 440, "world"), round = new ReefLessonRound(REEF_WORLD_LESSON, frame);
    for (const still of reefLessonStills(REEF_WORLD_LESSON)) {
      round.seek(still.at);
      expect(round.beat, still.beat).toBe(still.beat);
      const scene = round.scene(0, true);
      if (still.beat === "light") {
        expect(scene.landing!.length).toBe(3);
        expect(scene.preview).toBeNull();
      }
      if (still.beat === "glow") {
        expect([...scene.landing!].sort((a, b) => a - b)).toEqual(BOTTOM.filter((s) => reefLessonReef(REEF_WORLD_LESSON).board[s] === 0));
        // The whole row glows: its coral and the spaces the coral is about to fill.
        expect([...scene.preview!.spaces].sort((a, b) => a - b)).toEqual(BOTTOM);
      }
      if (still.beat === "clear") expect(scene.celebration!.swimming.length).toBe(1);
    }
  });

  it("the freed fish swims out over the rim in motion", () => {
    const round = new ReefLessonRound(REEF_WORLD_LESSON, reefLessonFrame(340, 440, "world"));
    round.seek(REEF_WORLD_LESSON.times.drop + 50);
    const a = round.scene(1, false).celebration!.swimming[0]!;
    round.seek(REEF_WORLD_LESSON.times.drop + 400);
    const b = round.scene(1.35, false).celebration!.swimming[0]!;
    expect(Math.abs(b.col - a.col)).toBeGreaterThan(0.5);
  });

  it("plays the same lesson in every arena the sheet frames, upright and sideways, never clamped", () => {
    for (const [w, h] of ARENAS) {
      const frame = reefLessonFrame(w, h, "world");
      expect(frame.clamped, `${w}x${h}`).toBe(false);
      const { beats, round } = playThrough(w, h);
      expect(beats.map((b) => b.beat), `${w}x${h}`).toEqual(["ready", "lift", "light", "glow", "clear"]);
      expect(round.run.runtime.round.lines, `${w}x${h}`).toBe(1);
    }
  });
});

describe("Reduce Motion", () => {
  it("every still holds: the same picture at any clock and on every redraw, with the fish fading where it was", () => {
    const round = new ReefLessonRound(REEF_WORLD_LESSON, reefLessonFrame(340, 440, "world"));
    for (const still of reefLessonStills(REEF_WORLD_LESSON)) {
      round.seek(still.at);
      const first = round.scene(0, true);
      expect(first.reducedMotion).toBe(true);
      for (const clock of [0.5, 3, 11.25]) expect(round.scene(clock, true), `${still.beat} at ${clock}`).toEqual(first);
      if (still.beat === "clear") {
        const fish = first.celebration!.swimming[0]!, origin = round.run.runtime.round.lastFishCells[0]!;
        expect({ row: fish.row, col: fish.col }).toEqual({ row: Math.floor(origin / 8), col: origin % 8 });
      }
    }
  });
});

describe("a screen reader", () => {
  it("hears each step once, in order, each line at least the lead after the last, with no sound of the lesson's own between", () => {
    const schedule = reefLessonSchedule(REEF_WORLD_LESSON, true);
    expect(schedule.map((s) => s.line)).toEqual(reefLessonStills(REEF_WORLD_LESSON).map((s) => REEF_LESSON_LINES[s.beat]));
    expect(schedule[0]!.start).toBeGreaterThanOrEqual(REEF_LESSON_READER_LEAD_MS);
    for (let i = 1; i < schedule.length; i++) expect(schedule[i]!.start - schedule[i - 1]!.start).toBeGreaterThanOrEqual(REEF_LESSON_READER_LEAD_MS + REEF_LESSON_FADE_MS);
    // Reduce Motion alone says nothing.
    expect(reefLessonSchedule(REEF_WORLD_LESSON, false).every((s) => s.line === null)).toBe(true);
  });
});

describe("which levels have it", () => {
  it("the worlds and Free Play; Make Ten keeps the screen's lesson until RB1.21 brings its own", () => {
    expect(reefLessonFor("world")).toBe(REEF_WORLD_LESSON);
    expect(reefLessonFor("free")).toBe(REEF_WORLD_LESSON);
    expect(reefLessonFor("make-ten")).toBeNull();
    // The entry answers `ownLesson` from lessonModes.ts without loading the lesson: the same kinds, exactly.
    for (const mode of ["world", "free", "make-ten"] as const) expect(REEF_LESSON_MODES.has(mode), mode).toBe(reefLessonFor(mode) !== null);
  });
});
