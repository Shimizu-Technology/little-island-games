/**
 * RB1.17 (issue #591): Reef Builder 3D's "Show me" lesson plays the real game (play/lesson.ts). Every check reads the
 * real engine's state as the lesson's own touches leave it, through the board's own run and gesture path: nothing here
 * restates a lesson constant as the answer.
 */
import { describe, expect, it } from "vitest";
import { CORALS } from "../src/arcade/games/reef-builder/play/corals";
import { createReef3D } from "../src/arcade/games/reef-builder/play/engine3d";
import { reef3DTrayCoralRect } from "../src/arcade/games/reef-builder/play/gesture";
import { REEF3D_INTRO_WORDS } from "../src/arcade/games/reef-builder/play/words";
import {
  REEF_LESSON_FADE_MS,
  REEF_LESSON_POINTER_FADE_MS,
  REEF_LESSON_POINTER_LEAD_MS,
  REEF_LESSON_REST_MS,
  REEF_LESSON_LINES,
  REEF_LESSON_READER_LEAD_MS,
  REEF_WORLD_LESSON,
  ReefLessonRound,
  reefLessonFinger,
  reefLessonFor,
  reefLessonFrame,
  reefLessonReef,
  reefLessonSchedule,
  reefLessonStills,
  reefLessonTouches,
  reefLessonVeil,
  type ReefLessonBeat,
} from "../src/arcade/games/reef-builder/play/lesson";
import { REEF_LESSON_MODES } from "../src/arcade/games/reef-builder/play/lessonModes";
import { reefLessonBox, reefLessonScreenFrame, reefLessonView, type ReefLessonScreen } from "../src/arcade/games/reef-builder/play/lessonView";
import { reef3DBoardFrame } from "../src/arcade/games/reef-builder/play/band";
import { rulesForReef3DLevel, validReef3DState } from "../src/arcade/games/reef-builder/play/state";
import { reef3DLevel } from "../src/arcade/games/reef-builder/play/levels3d";

const BOTTOM = [56, 57, 58, 59, 60, 61, 62, 63];
/**
 * The picture on an iPhone and both iPads, and on a small phone upright, with the words under the goal. The small
 * phone's is short, so it is a fitted view.
 */
const SIZES = [{ width: 317, height: 364, compact: false }, { width: 484, height: 440, compact: false }, { width: 484, height: 334, compact: false }, { width: 122, height: 200, compact: true }];
/** The screens whose picture is short: a phone held sideways, a small phone upright, and the iPhone at its largest text. */
const SHORT: readonly (readonly [number, number, number])[] = [[852, 393, 1], [667, 375, 1], [320, 568, 1], [375, 667, 1], [393, 852, 2]];
/** The screens the look stills are made on (pt), a small phone both ways, and the iPhone at the largest text size. */
const SCREENS: [number, number, number][] = [[393, 852, 1], [852, 393, 1], [820, 1180, 1], [1180, 820, 1], [320, 568, 1], [375, 667, 1], [667, 375, 1], [393, 852, 2]];
/** The least room under the drop point (arena pt): the hand is whole there, tilted a little at most (ShowMe.tsx). */
const HAND = { tilted: 30 };
const GOAL = "Fill a line. Let the fish swim free.";
/** The sheet as ShowMe.tsx measures it: the goal and the world intro's words under the picture. */
const sheet = (width: number, height: number, fontScale = 1): ReefLessonScreen => ({ width, height, insets: { top: 0, bottom: 0 }, fontScale, goal: GOAL, detail: REEF3D_INTRO_WORDS });
const screenOf = (s: ReefLessonScreen) => reefLessonScreenFrame(s.width, s.height, { ...s.insets, left: 0, right: 0 }, "world");
const boxFor = (s: ReefLessonScreen) => reefLessonBox(s, screenOf(s));
/** The picture ShowMe.tsx draws on a screen. */
const viewOn = (width: number, height: number, fontScale = 1) => {
  const s = sheet(width, height, fontScale), screen = screenOf(s);
  return reefLessonView(reefLessonBox(s, screen), "world", screen);
};

/** Plays a whole showing at 60 fps, noting each change of beat and the play time it came on. */
function playThrough(width = 340, height = 440, frame = reefLessonFrame(width, height, "world")) {
  const round = new ReefLessonRound(REEF_WORLD_LESSON, frame);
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
    expect(reef.appearance.slice(56, 61).every(colour => colour >= 1 && colour <= 3)).toBe(true);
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

  it("plays the same lesson in the picture every screen's sheet frames, upright and sideways, never clamped", () => {
    for (const [w, h, fontScale] of SCREENS) {
      const at = `${w}x${h} at ${fontScale}x`;
      const view = viewOn(w, h, fontScale);
      expect(view.frame.clamped, at).toBe(false);
      const { beats, round } = playThrough(0, 0, view.frame);
      expect(beats.map((b) => b.beat), at).toEqual(["ready", "lift", "light", "glow", "clear"]);
      expect(round.run.runtime.round.lines, at).toBe(1);
      // The drop puts the finger under the tray: the picture keeps water there, so the hand is seen whole, upright
      // where there is room for it and only a little tilted where there is not.
      const drop = reefLessonFinger(view.frame, reefLessonReef(REEF_WORLD_LESSON), REEF_WORLD_LESSON).target;
      const under = view.arena.height - (drop.y - view.frame.origin.y);
      expect(under, at).toBeGreaterThanOrEqual(HAND.tilted);
      // The lagoon is drawn under it too: the stage fills the arena with the same camera.
      expect([view.frame.stage.width, view.frame.stage.height], at).toEqual([view.arena.width, view.arena.height]);
      expect(view.frame.stage.cell, at).toBe(view.frame.layout.space);
    }
  });
});

describe("the picture in the sheet", () => {
  const box = (width: number, height: number) => boxFor(sheet(width, height));
  it("fits whole above the pinned start button on a phone held sideways, where the sheet scrolls to the goal and words", () => {
    // Measured on the 852 × 393 look still: the picture starts 108 pt down, and the start button's footer at 302 pt.
    expect(108 + box(852, 393).height).toBeLessThanOrEqual(302);
    expect(box(852, 393).height).toBeGreaterThanOrEqual(150);
    // A smaller phone sideways: the footer is as tall, 89 pt from the bottom.
    expect(108 + box(667, 375).height).toBeLessThanOrEqual(375 - 89);
  });
  it("leaves room for the words under the goal where they fit, and keeps its size on an iPad", () => {
    expect([box(393, 852), box(820, 1180), box(1180, 820), box(320, 568)]).toEqual(SIZES);
    // The words are measured, not left to overflow: without them the small phone's picture stays the full one.
    expect(boxFor({ ...sheet(320, 568), detail: "" })).toEqual({ width: 244, height: 214, compact: false });
  });
});

describe("the compact picture where the picture is short (review 1, B1)", () => {
  it("at 1180 × 820 the lesson draws the round's two-row tray with the same slots and coral scale", () => {
    const mode = "world";
    const game = reef3DBoardFrame({ width: 1180, height: 820, mode, textScale: 1, helper: false, streak: 0, goalText: "0/3", scoreText: "0" });
    const lesson = viewOn(1180, 820).frame;
    expect(lesson.stage.traySlots).toEqual(game.slots);
    expect(lesson.layout.tray.slots).toEqual(game.layout.tray.slots);
    expect(lesson.stage.trayScale).toBe(game.stage.trayScale);
    const [first, second, third] = lesson.slots;
    expect(second.y).toBe(first.y);
    expect(third.y).toBeCloseTo(first.y + first.height + 8, 9);
  });

  it.each(SCREENS)("matches the game tray at %i × %i / %i× text and plays the whole lesson", (width, height, fontScale) => {
    const view = viewOn(width, height, fontScale), { frame } = view;
    const { board, tray, orientation, traySlots } = frame.stage;
    if (width > height) {
      expect(orientation).toBe("sideways");
      expect(tray.x).toBeGreaterThan(board.x + board.width);
    } else {
      expect(orientation).toBe("upright");
      expect(tray.y).toBeGreaterThan(board.y + board.height);
    }
    expect(traySlots).toEqual(frame.slots);
    const bottom = view.offset.y + (tray.y + tray.height - view.crop) * view.scale;
    expect(bottom).toBeLessThanOrEqual(view.height + 1e-6);
    const round = playThrough(view.arena.width, view.arena.height, frame).round;
    expect(round.run.runtime.round.lines).toBe(1);
  });

  it("is only where the picture is short: the iPhone and the iPads keep the picture as it was", () => {
    for (const [w, h, fontScale] of SCREENS) {
      const short = SHORT.some(([a, b, c]) => a === w && b === h && c === fontScale);
      expect(boxFor(sheet(w, h, fontScale)).compact, `${w}x${h} at ${fontScale}x`).toBe(short);
    }
  });
});

describe("the hand and the coral it carries (review 1, S1)", () => {
  const frame = () => viewOn(393, 852).frame;
  it(`comes to the tray coral ${REEF_LESSON_POINTER_LEAD_MS} ms before it presses, on the very point the touch comes down, fading in`, () => {
    const f = frame(), round = new ReefLessonRound(REEF_WORLD_LESSON, f), t = REEF_WORLD_LESSON.times;
    const touches = reefLessonTouches(f, reefLessonReef(REEF_WORLD_LESSON), REEF_WORLD_LESSON);
    const press = touches[0]![1] as { x: number; y: number };
    // The round's own touches are unchanged: the first is the press, on the slot's middle, at the script's time.
    const slot = f.layout.tray.slots[REEF_WORLD_LESSON.slot]!;
    expect(touches[0]).toEqual([t.down, { kind: "down", fingerId: 1, x: slot.x + slot.width / 2, y: slot.y + slot.height / 2 }]);
    round.seek(t.down - REEF_LESSON_POINTER_LEAD_MS - 1);
    expect(round.pointer).toBeNull();
    round.seek(t.down - REEF_LESSON_POINTER_LEAD_MS);
    expect(round.pointer).toEqual({ x: press.x, y: press.y, opacity: 0 });
    round.seek(t.down - REEF_LESSON_POINTER_LEAD_MS + REEF_LESSON_POINTER_FADE_MS / 2);
    expect(round.pointer!.opacity).toBeCloseTo(0.5, 6);
    round.seek(t.down - 1);
    expect(round.pointer).toEqual({ x: press.x, y: press.y, opacity: 1 });
    expect(round.run.gesture.drag).toBeNull();
    round.seek(t.down);
    expect(round.pointer).toEqual({ x: press.x, y: press.y, opacity: 1 });
    expect(round.run.gesture.drag?.slot).toBe(REEF_WORLD_LESSON.slot);
    // And the lift is the board's own: the coral rides the layout's lift above the finger.
    expect(round.run.gesture.drag!.pose.bottomY).toBeCloseTo(press.y - f.layout.lift, 6);
  });
  it("arrives 300 ms before the scripted 700 ms press, fading in over 150 ms (written out, not read from the lesson)", () => {
    const round = new ReefLessonRound(REEF_WORLD_LESSON, frame());
    expect(REEF_WORLD_LESSON.times.down).toBe(700);
    round.seek(399);
    expect(round.pointer).toBeNull();
    round.seek(400);
    expect(round.pointer?.opacity).toBe(0);
    round.seek(475);
    expect(round.pointer?.opacity).toBeCloseTo(0.5, 6);
    round.seek(550);
    expect(round.pointer?.opacity).toBe(1);
    round.seek(699);
    expect(round.pointer?.opacity).toBe(1);
    expect(round.run.gesture.drag).toBeNull();
  });

  it("while lifted, the coral's outline stays in its slot; all the carry, a quiet line joins fingertip and coral, clear of the landing light", () => {
    for (const [w, h, fontScale] of SCREENS) {
      const f = viewOn(w, h, fontScale).frame, L = f.layout, round = new ReefLessonRound(REEF_WORLD_LESSON, f), at = `${w}x${h}`;
      const trio = CORALS[reefLessonReef(REEF_WORLD_LESSON).pieces[REEF_WORLD_LESSON.slot]!.shape]!;
      let outlined = 0, linked = 0, carried = 0;
      while (!round.done) {
        round.advance(1000 / 60);
        const { from, link } = round.cue, drag = round.run.gesture.drag;
        if (!drag) { expect(from, at).toBeNull(); expect(link, at).toBeNull(); continue; }
        carried++;
        if (round.beat === "lift") {
          expect(from, `${at} ${round.time}`).toEqual(reef3DTrayCoralRect(L, REEF_WORLD_LESSON.slot, trio));
          outlined++;
        } else expect(from, `${at} ${round.time}`).toBeNull();
        if (!link) continue;
        linked++;
        const finger = round.finger!;
        expect(link.x).toBe(finger.x);
        expect(link.bottom).toBeLessThan(finger.y);
        expect(link.top).toBeGreaterThan(drag.pose.rect.y + drag.pose.rect.height);
        // Never across a landing space.
        for (const cell of drag.landing?.cells ?? []) {
          const x = L.board.x + cell.col * L.space, y = L.board.y + cell.row * L.space;
          const crosses = link.x > x && link.x < x + L.space && link.top < y + L.space && link.bottom > y;
          expect(crosses, `${at} ${round.time} cell ${cell.row},${cell.col}`).toBe(false);
        }
      }
      expect(outlined, at).toBeGreaterThan(10);
      // Shown for most of the carry: everywhere but the moments the light lies right under the fingertip.
      expect(linked, at).toBeGreaterThan(carried * 0.6);
    }
  });

  it("the first Reduce Motion still shows where the coral came from, with the hand on it", () => {
    const round = new ReefLessonRound(REEF_WORLD_LESSON, frame()), lift = reefLessonStills(REEF_WORLD_LESSON)[0]!;
    round.seek(lift.at);
    expect(lift.beat).toBe("lift");
    expect(round.cue.from).not.toBeNull();
    expect(round.cue.link).not.toBeNull();
    expect(round.pointer?.opacity).toBe(1);
  });
});

describe("the loop's soft fade (review 1, S4)", () => {
  const fade = REEF_LESSON_FADE_MS / 1000, rest = REEF_LESSON_REST_MS / 1000;
  it("fades out to the cover after the rest and back in on the next showing, both on the lesson's own frame time", () => {
    // The first showing starts clear, and stays clear while it plays and rests.
    for (const clock of [0, 1, 6.3]) expect(reefLessonVeil({ first: true, clock, rest: 0 })).toBe(0);
    expect(reefLessonVeil({ first: true, clock: 6.3, rest: rest })).toBe(0);
    // Out: over the fade, evenly, to the whole cover.
    expect(reefLessonVeil({ first: true, clock: 6.3, rest: rest + fade / 2 })).toBeCloseTo(0.5, 9);
    expect(reefLessonVeil({ first: true, clock: 6.3, rest: rest + fade })).toBe(1);
    // In: the next showing starts under the whole cover and clears over the same time.
    expect(reefLessonVeil({ first: false, clock: 0, rest: 0 })).toBe(1);
    expect(reefLessonVeil({ first: false, clock: fade / 2, rest: 0 })).toBeCloseTo(0.5, 9);
    expect(reefLessonVeil({ first: false, clock: fade, rest: 0 })).toBe(0);
    expect(reefLessonVeil({ first: false, clock: 3, rest: 0 })).toBe(0);
    // At 60 frames a second no frame moves the cover by more than one frame's share of the fade.
    let last = 0;
    for (let r = rest; r <= rest + fade + 0.05; r += 1 / 60) {
      const v = reefLessonVeil({ first: true, clock: 6.3, rest: r });
      expect(v - last).toBeLessThanOrEqual(1 / (60 * fade) + 1e-9);
      last = v;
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
    // The lesson's table of kinds (lessonModes.ts) and its scripts agree; the entry's own answer is held to the table in
    // tests/reef-3d-lesson-wiring.test.ts.
    for (const mode of ["world", "free", "make-ten"] as const) expect(REEF_LESSON_MODES.has(mode), mode).toBe(reefLessonFor(mode) !== null);
  });
});
