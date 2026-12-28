/**
 * A child's finger on the real 3D Reef board (RB1.13, issue #587). The board's touch surface takes points in its own
 * arena; with no safe insets (the tests' default) those are screen points. The board frames itself from its size,
 * the text size and what its score line shows, all of which the round's own state gives, so a test can rebuild the
 * very framing the board drew and put a coral exactly where it means to.
 */
import { reef3DBoardFrame, reef3DGoalText, reef3DNumber, type Reef3DBoardFrame } from "../../src/arcade/games/reef-builder/play/band";
import { CORALS } from "../../src/arcade/games/reef-builder/play/corals";
import { streakDisplayCount } from "../../src/arcade/games/reef-builder/play/engine3d";
import { reef3DGrabOffsetX } from "../../src/arcade/games/reef-builder/play/gesture";
import type { Reef3DLayoutMode } from "../../src/arcade/games/reef-builder/play/layout";
import type { Reef3DState } from "../../src/arcade/games/reef-builder/play/state";

export const modeOfRound = (round: Reef3DState): Reef3DLayoutMode => (round.level === "endless" ? "free" : round.rules.targetSum !== undefined ? "make-ten" : "world");

/** The framing a board of `width × height` draws for `round`, with no safe insets. */
export function boardFrameOf(width: number, height: number, round: Reef3DState, textScale = 1): Reef3DBoardFrame {
  return reef3DBoardFrame({
    width, height, insets: { top: 0, bottom: 0, left: 0, right: 0 }, textScale, mode: modeOfRound(round), helper: round.helper,
    streak: round.rules.targetSum !== undefined ? 0 : (streakDisplayCount(round.streak) ?? 0),
    goalText: reef3DGoalText(round.lines, round.rules.target), scoreText: reef3DNumber(round.score),
  });
}

/** Where a finger goes down on tray slot `slot`, and where it lifts so the coral's top-left lands on (row, col). */
export function fingerPath(frame: Reef3DBoardFrame, round: Reef3DState, slot: number, row: number, col: number) {
  const L = frame.layout, coral = CORALS[round.pieces[slot]!.shape];
  const s = L.tray.slots[slot], down = { x: s.x + s.width / 2, y: s.y + s.height / 2 };
  const grab = reef3DGrabOffsetX(L, slot, coral, down.x);
  return { down, at: { x: L.board.x + col * L.space + grab, y: L.board.y + (row + coral.rows) * L.space + L.lift } };
}

export type Touch = (kind: "down" | "move" | "up" | "cancel", id: number, x: number, y: number) => void | Promise<void>;

/** One drag from the tray to (row, col): down, two moves on the way, up. */
export async function dragCoral(touch: Touch, frame: Reef3DBoardFrame, round: Reef3DState, move: { slot: number; row: number; col: number }) {
  const { down, at } = fingerPath(frame, round, move.slot, move.row, move.col);
  await touch("down", 1, down.x, down.y);
  await touch("move", 1, (down.x + at.x) / 2, (down.y + at.y) / 2);
  await touch("move", 1, at.x, at.y);
  await touch("up", 1, at.x, at.y);
}
