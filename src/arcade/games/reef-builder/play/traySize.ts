/**
 * The tray's size on a phone held sideways (lead decision, 28 Dec, amending "Sideways"; RB1.16, issue #590). Pure, and
 * the one place that holds the rule: both the board's layout (play/layout.ts) and the lagoon's own framing
 * (three/view.ts) call it with the room they have.
 *
 * At 0.45 of a space a sideways phone's tray corals are too small for a child to tell apart and grab, so there each
 * tray coral's cell is 0.7 of a board space, inside its slot with 8 pt to every side. A sideways window counts as a phone
 * when it is at most 500 pt tall (every phone's short side; the smallest iPad's is 744). The slot grows to hold the
 * tallest coral at 0.7 with its margins, never past the room above it; the coral shrinks below 0.7 only where the widest
 * or tallest coral would lose a margin, and never below the usual scale. Upright windows and iPads keep the usual slot
 * and scale. The widest and tallest corals come from `corals.ts`.
 */
import { MAX_CORAL_COLS, MAX_CORAL_ROWS } from "./corals";

export const REEF3D_SIDEWAYS_PHONE_MAX_HEIGHT = 500;
export const REEF3D_SIDEWAYS_PHONE_TRAY_SCALE = 0.7;
export const REEF3D_TRAY_MARGIN = 8;

/** True for a sideways window at most 500 pt tall: a phone held sideways (or a window as short as one). */
export const reef3DSidewaysPhone = (height: number) => height <= REEF3D_SIDEWAYS_PHONE_MAX_HEIGHT;

/**
 * A sideways tray slot's height: `usual` (1.9 spaces), or on a sideways phone tall enough for the tallest coral at 0.7
 * of a space with 8 pt above and below it, but never taller than `room` (what is left above the tray).
 */
export function reef3DSidewaysSlotHeight(height: number, cell: number, usual: number, room: number): number {
  if (!reef3DSidewaysPhone(height)) return usual;
  const wanted = MAX_CORAL_ROWS * REEF3D_SIDEWAYS_PHONE_TRAY_SCALE * cell + 2 * REEF3D_TRAY_MARGIN;
  return Math.max(usual, Math.min(wanted, room));
}

/**
 * A sideways tray coral's scale (of a board space): `usual` (0.45), or on a sideways phone 0.7, less where the widest
 * or tallest coral would not keep 8 pt to every side of its `slotWidth × slotHeight` slot, and never below `usual`.
 */
export function reef3DSidewaysTrayScale(height: number, cell: number, slotWidth: number, slotHeight: number, usual: number): number {
  if (!reef3DSidewaysPhone(height) || !(cell > 0)) return usual;
  const across = (slotWidth - 2 * REEF3D_TRAY_MARGIN) / (MAX_CORAL_COLS * cell);
  const down = (slotHeight - 2 * REEF3D_TRAY_MARGIN) / (MAX_CORAL_ROWS * cell);
  return Math.max(usual, Math.min(REEF3D_SIDEWAYS_PHONE_TRAY_SCALE, across, down));
}

/** Tall sideways arenas give the three equal slots two rows, so the longest coral can grow too. */
export function reefWideColumn(width: number, height: number, cell: number) {
  if (height < 530 || cell <= 0 || width <= 0) return null;
  const slotWidth = width / 2;
  const scale = Math.min(REEF3D_SIDEWAYS_PHONE_TRAY_SCALE, (slotWidth - 2 * REEF3D_TRAY_MARGIN) / (MAX_CORAL_COLS * cell));
  const slotHeight = MAX_CORAL_ROWS * scale * cell + 2 * REEF3D_TRAY_MARGIN;
  // Keep the slots vertically inclusive without giving their row edges the same touch coordinate.
  const rowGap = 8, trayHeight = 2 * slotHeight + rowGap;
  const bandHeight = Math.min(240, height * 0.34, height - trayHeight - 36);
  if (bandHeight < 156 || scale <= 0.45) return null;
  const gap = (height - bandHeight - trayHeight) / 2;
  return { bandHeight, slotWidth, slotHeight, scale, rowGap, trayHeight, trayOffset: bandHeight + gap };
}

/** The band is taller only when the wide sideways layout has room for larger characters. */
export function reefBandCharacterScale(bandHeight: number, bandWidth: number): number {
  if (bandHeight < 156) return 1;
  return bandWidth < 420 ? 1.35 : 1.5;
}
