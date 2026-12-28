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
 * The reef is framed a little short of the picture's bottom, and the lagoon's water goes on under the tray: a drop on
 * the bottom row puts the finger under the tray (the lifted coral rides above it), and the lesson's hand needs room
 * there to be seen whole.
 *
 * A phone held sideways, or a small phone with the words under the goal, leaves a short picture. The board's own
 * framing would choose its sideways layout there: a small reef at one end and the tray, the Islander and Pip on a long
 * rail at the other, with water between. So the lesson draws one compact scene there instead (`reefLessonCompactFrame`): the upright reef with the Islander and Pip just behind its far
 * rim, and the tray's three slots right beside it, the picture cut to just that. It is still the board's own framing,
 * the tray moved: the round's touches, the lift and the lagoon all read the same frame.
 */
import { REEF3D_MIN_ARENA, type Reef3DBoardFrame } from "./band";
import { reef3DTextWidthWithMargin, REEF3D_OVERLAY_TOP, type Reef3DLayoutMode, type Reef3DRect } from "./layout";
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

/** The picture's size, and whether it is the short picture of the compact scene (`reefLessonCompactFrame`). */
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

/**
 * The compact scene of a phone held sideways (arena pt): the upright framing it starts from, a 320 pt reef with the
 * Islander and Pip behind its far rim; then the sky kept over their heads, the water left of the reef, between the reef
 * and the tray and right of the tray; how wide a tray slot is (spaces); and the water under the drop for the hand.
 */
export const REEF_LESSON_COMPACT = { arena: { width: 360, height: 636 }, sky: 10, left: 36, gap: 20, right: 30, slot: 2, hand: 32 } as const;

const moved = (r: Reef3DRect, dx: number, dy: number): Reef3DRect => ({ x: r.x - dx, y: r.y - dy, width: r.width, height: r.height });

/**
 * The compact scene's framing: the upright framing of `REEF_LESSON_COMPACT.arena`, its tray's three slots moved right
 * beside the reef, level with its bottom row, and the arena cut to the Islander's head, the reef, the tray and the
 * water under the drop. The layout (the frame the touches use) and the lagoon's stage move the tray alike.
 */
export function reefLessonCompactFrame(mode: Reef3DLayoutMode): Reef3DBoardFrame {
  const C = REEF_LESSON_COMPACT, base = reefLessonFrame(C.arena.width, C.arena.height, mode);
  const L = base.layout, slotW = C.slot * L.space, slotH = L.tray.slotHeight;
  const tray: Reef3DRect = { x: L.board.x + L.board.width + C.gap, y: L.board.y + L.board.height - slotH, width: 3 * slotW, height: slotH };
  const slots = [0, 1, 2].map((i): Reef3DRect => ({ x: tray.x + i * slotW, y: tray.y, width: slotW, height: slotH }));
  const layout = { ...L, tray: { ...L.tray, rect: tray, centreY: tray.y + slotH / 2, centreShare: (tray.y + slotH / 2) / L.window.height, slotWidth: slotW, slots } };
  // The picture's window in screen points (the base framing has no insets: its arena points are its screen points).
  const x0 = L.board.x - C.left, y0 = L.band.lower.islander.y - C.sky;
  const width = tray.x + tray.width + C.right - x0, height = L.board.y + L.board.height + L.lift + C.hand - y0;
  const at = (r: Reef3DRect) => moved(r, x0, y0);
  const stage = {
    ...base.stage, width, height, board: at(L.board), band: at(L.band.rect), tray: at(tray),
    islanderX: base.stage.islanderX - x0, pipFrom: base.stage.pipFrom - x0, pipTo: base.stage.pipTo - x0,
  };
  return {
    ...base, layout, origin: { x: x0, y: y0 }, arena: { width, height },
    board: stage.board, band: stage.band, tray: stage.tray, slots: slots.map(at),
    islander: at(base.islander), pip: at(base.pip), showFit: base.showFit && at(base.showFit), finish: base.finish && at(base.finish),
    stage,
  };
}

/** The compact scene's width over its height: the same for every kind of level. */
let compactShape = 0;
const compactAspect = () => compactShape || (compactShape = ((f) => f.arena.width / f.arena.height)(reefLessonCompactFrame("world")));

/** The picture's size on this screen. */
export function reefLessonBox(s: ReefLessonScreen): ReefLessonBox {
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
  if (room >= REEF_LESSON_MIN_H) return { width, height: Math.floor(Math.min(tall, room)), compact: false };
  // The sheet scrolls: the picture starts under the title and the frame's top padding, and ends above the footer.
  const above = s.height - s.insets.top - (SHEET.above + SHEET.title + SHEET.paddings) - footer;
  const height = Math.floor(Math.max(REEF_LESSON_FLOOR_H, Math.min(tall, REEF_LESSON_MIN_H, above)));
  // The short picture is the compact scene, as wide as it needs (a phone held sideways), or as tall (a small phone
  // upright, or very large text): the board's own framing would choose its sideways layout here, a small reef apart
  // from a long rail.
  const shown = Math.min(width, Math.ceil(height * compactAspect()));
  return { width: shown, height: Math.min(height, Math.ceil(shown / compactAspect())), compact: true };
}

/**
 * The lesson's framing for a picture of `width × height`: the arena it draws, scaled to fit, its bar cut off; or, for
 * the compact picture, the compact scene scaled to fit and centred.
 */
export function reefLessonView(width: number, height: number, mode: Reef3DLayoutMode, compact = false): ReefLessonView {
  if (compact) {
    const frame = reefLessonCompactFrame(mode), arena = frame.arena;
    const scale = Math.min(width / arena.width, height / arena.height);
    return { width, height, arena, scale, crop: 0, offset: { x: (width - arena.width * scale) / 2, y: (height - arena.height * scale) / 2 }, compact, frame };
  }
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
  // The lagoon stage fills the whole arena, the water under the tray too: the same camera, only more of it.
  const stage = { ...frame.stage, height: arena.height };
  return { width, height, arena, scale: 1 / k, crop: REEF3D_OVERLAY_TOP, offset: { x: 0, y: 0 }, compact: false, frame: { ...frame, arena: { width: frame.arena.width, height: arena.height }, stage } };
}
