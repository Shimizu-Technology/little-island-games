/**
 * How big the "Show me" picture is, and how the lesson's lagoon is framed inside it (RB1.17, issue #591). Pure.
 *
 * The picture is as wide as the sheet's frame allows, and as tall as the screen leaves room for the goal, "Hear how
 * to play" and the pinned start button. The sheet and the frame round the picture are shared by every game
 * (components/ui.tsx `Sheet`, arcade/PlayTeaching.tsx and TeachStart.tsx), so their sizes are added up here from what
 * they draw, as Canoe Cargo's lesson does.
 *
 * The lagoon is the board's own framing (band.ts), which needs an arena of at least 320 pt a side. A picture smaller
 * than that is drawn as a bigger arena of the same shape, scaled down to fit, so a small phone sees the same reef as a
 * big one, only smaller. The arena's top 48 pt, where a round's Back and Pause bar sits, is cut off: the lesson has none.
 *
 * A fitted picture follows the full-screen tray layout, including its two-row arrangement on wide sideways screens.
 */
import { REEF3D_MIN_ARENA, type Reef3DBoardFrame } from "./band";
import { reef3DTextWidthWithMargin, REEF3D_OVERLAY_TOP, type Reef3DInsets, type Reef3DLayoutMode } from "./layout";
import { reefLessonFrame } from "./lesson";

/**
 * The tallest the picture is, and the shortest it stays readable at (pt). Where the screen can't hold even that with
 * the goal and "Hear how to play" (a phone held sideways), the sheet scrolls to them, and the picture is as tall as
 * fits above the pinned start button, so the whole lesson shows before any scroll, though never under the floor.
 */
export const REEF_LESSON_MAX_H = 440;
export const REEF_LESSON_MIN_H = 200;
export const REEF_LESSON_FLOOR_H = 150;
/** A tall picture is this many times its width where the screen has room: the upright reef with its band and tray. */
export const REEF_LESSON_TALL = 1.15;

/** Water left under the tray for the hand (arena pt). */
export const REEF_LESSON_HAND_ROOM = 44;

/** The shared sheet and frame (pt). */
const SHEET = {
  wideFrom: 600, wideMax: 560, wideMargin: 24, gutter: 22 + 16,
  above: 12, title: 67, paddings: 16 + 16,
  /** The gaps between the picture, the goal, the words and "Hear how to play", and a little room under it. */
  gaps: 3 * 16, below: 8,
  /** The words under the goal (components/ui.tsx `Copy`). */
  copy: { size: 16, line: 25 },
  footer: { top: 1 + 12, phone: 14, wide: 18 },
  heading: { size: 23, line: 32 },
  button: { text: 20, padding: 28, min: 48, startScale: 2 },
} as const;

export type ReefLessonScreen = {
  readonly width: number;
  readonly height: number;
  readonly insets: { readonly top: number; readonly bottom: number };
  /** The system's text size (1 is the usual size). */
  readonly fontScale: number;
  /** The goal under the picture. */
  readonly goal: string;
  /** The words under the goal (the world intro's, `REEF3D_INTRO_WORDS`), if any. */
  readonly detail?: string;
};

/** The picture's size, and whether the sheet needs to scroll to the instructions. */
export type ReefLessonBox = { readonly width: number; readonly height: number; readonly compact: boolean };

export type ReefLessonView = {
  /** The picture in the sheet (pt). */
  readonly width: number;
  readonly height: number;
  /** The arena the lagoon is drawn in, and how much it is drawn smaller to fit the picture (1 or less). */
  readonly arena: { readonly width: number; readonly height: number };
  readonly scale: number;
  /** How far down the arena the picture starts (arena points): the round's bar, which the lesson has none of. */
  readonly crop: number;
  /** Where the scaled arena's top-left sits in the picture (pt): 0 unless the compact scene is centred in it. */
  readonly offset: { readonly x: number; readonly y: number };
  readonly compact: boolean;
  readonly frame: Reef3DBoardFrame;
};

/** The layout the lesson takes its tray arrangement from, using the round's real viewport. */
export function reefLessonScreenFrame(width: number, height: number, insets: Reef3DInsets, mode: Reef3DLayoutMode): Reef3DBoardFrame {
  const arenaWidth = Math.max(width, REEF3D_MIN_ARENA.width) - insets.left - insets.right;
  const arenaHeight = Math.max(height, REEF3D_MIN_ARENA.height) - insets.top - insets.bottom;
  return reefLessonFrame(arenaWidth, arenaHeight, mode, insets);
}

const FITTED_ARENAS = {
  upright: { width: 320, height: 528 },
  sideways: { width: 660, height: 380 },
} as const;

function hasTwoTrayRows(screen: Reef3DBoardFrame): boolean {
  return screen.slots.some(slot => slot.y !== screen.slots[0]?.y);
}

function fittedView(width: number, height: number, mode: Reef3DLayoutMode, compact: boolean, screen: Reef3DBoardFrame): ReefLessonView {
  const fitted = FITTED_ARENAS[screen.layout.orientation];
  const frame = hasTwoTrayRows(screen) ? screen : reefLessonFrame(fitted.width, fitted.height, mode);
  const arena = { width: frame.arena.width, height: frame.arena.height + REEF_LESSON_HAND_ROOM };
  const visibleHeight = arena.height - REEF3D_OVERLAY_TOP;
  const scale = Math.min(width / arena.width, height / visibleHeight);
  const offset = { x: (width - arena.width * scale) / 2, y: (height - visibleHeight * scale) / 2 };
  return { width, height, arena, scale, crop: REEF3D_OVERLAY_TOP, offset, compact, frame: { ...frame, arena, stage: { ...frame.stage, height: arena.height } } };
}

/** The picture's size on this screen. */
export function reefLessonBox(s: ReefLessonScreen, screen: Reef3DBoardFrame): ReefLessonBox {
  const wide = s.width >= SHEET.wideFrom;
  const width = Math.max(1, Math.floor((wide ? Math.min(SHEET.wideMax, s.width - 2 * SHEET.wideMargin) : s.width) - 2 * SHEET.gutter));
  const scale = Math.max(1, s.fontScale);
  const goalLines = s.goal ? Math.max(1, Math.ceil(reef3DTextWidthWithMargin(s.goal, SHEET.heading.size * scale * 0.8) / width)) : 0;
  const button = (by: number) => Math.max(SHEET.button.min, SHEET.button.text * by + SHEET.button.padding);
  const footer = SHEET.footer.top + button(Math.min(scale, SHEET.button.startScale)) + (wide ? SHEET.footer.wide + s.insets.bottom + SHEET.above : Math.max(s.insets.bottom, SHEET.footer.phone));
  // The words are measured in the heavier heading face, so they never take more lines than this.
  const detailLines = s.detail ? Math.ceil(reef3DTextWidthWithMargin(s.detail, SHEET.copy.size * scale) / width) : 0;
  const rest = SHEET.above + SHEET.title + SHEET.paddings + SHEET.gaps + SHEET.below + goalLines * SHEET.heading.line * scale + detailLines * SHEET.copy.line * scale + button(scale);
  const room = s.height - s.insets.top - rest - footer;
  const tall = Math.min(REEF_LESSON_MAX_H, width * REEF_LESSON_TALL);
  const compact = room < REEF_LESSON_MIN_H;
  // If the sheet needs to scroll, keep the picture above the pinned footer.
  const above = s.height - s.insets.top - (SHEET.above + SHEET.title + SHEET.paddings) - footer;
  const height = Math.floor(compact ? Math.max(REEF_LESSON_FLOOR_H, Math.min(tall, REEF_LESSON_MIN_H, above)) : Math.min(tall, room));
  const orientation = screen.layout.orientation;
  if (!compact && orientation === "upright") return { width, height, compact };
  const fitted = hasTwoTrayRows(screen) ? screen.arena : FITTED_ARENAS[orientation];
  const ratio = fitted.width / (fitted.height + REEF_LESSON_HAND_ROOM - REEF3D_OVERLAY_TOP);
  return {
    width: Math.min(width, Math.floor(height * ratio)),
    height: Math.min(height, Math.floor(width / ratio)),
    compact,
  };
}

/**
 * The lesson's framing for a picture of `width × height`: the arena it draws, scaled to fit, its bar cut off; or, for
 * the compact picture, the compact scene scaled to fit and centred.
 */
export function reefLessonView(box: ReefLessonBox, mode: Reef3DLayoutMode, screen: Reef3DBoardFrame): ReefLessonView {
  const { width, height, compact } = box;
  const orientation = screen.layout.orientation;
  if (compact || orientation === "sideways") return fittedView(width, height, mode, compact, screen);
  const room = REEF_LESSON_HAND_ROOM;
  let k = Math.max(1, REEF3D_MIN_ARENA.width / width, (REEF3D_MIN_ARENA.height - REEF3D_OVERLAY_TOP + room) / height);
  let arena = { width: width * k, height: height * k + REEF3D_OVERLAY_TOP };
  let frame = reefLessonFrame(arena.width, arena.height - room, mode);
  // A shape the layout can't frame at this size: draw it bigger, until it can (never more than a few steps).
  for (let i = 0; frame.clamped && i < 8; i++) {
    k *= 1.15;
    arena = { width: width * k, height: height * k + REEF3D_OVERLAY_TOP };
    frame = reefLessonFrame(arena.width, arena.height - room, mode);
  }
  if (frame.layout.orientation !== orientation) return fittedView(width, height, mode, compact, screen);
  // The lagoon stage fills the whole arena, the water under the tray too: the same camera, only more of it.
  const stage = { ...frame.stage, height: arena.height };
  return { width, height, arena, scale: 1 / k, crop: REEF3D_OVERLAY_TOP, offset: { x: 0, y: 0 }, compact: false, frame: { ...frame, arena: { width: frame.arena.width, height: arena.height }, stage } };
}
