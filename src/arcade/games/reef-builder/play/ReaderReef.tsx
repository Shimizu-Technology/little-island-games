/**
 * Reef Builder 3D's accessible tray and reef (RB1.16, issue #590; spec "Controls and access", VoiceOver): the shared
 * primitives Worlds 2–6 and Make Ten reuse. With VoiceOver or TalkBack on, the board draws these over its touch
 * surface, inside it, so a pass-through drag still reaches the surface's gesture:
 *
 * - each tray coral a button ("Coral 2 of 3, Boot, four spaces, fits") over its slot;
 * - each of the 64 reef spaces a button ("Row 3, column 5, empty") over its space, with four custom actions that move
 *   the chosen coral's spot by one space while a coral is chosen (the board then sends the reader to the new spot,
 *   whose label says whether it fits, so the next double tap there places it).
 *
 * iOS sends a VoiceOver double tap only to `onAccessibilityTap` (without one it touches the view's middle), and Android
 * sends an "activate" action, so every button answers both with the same handler: one double tap runs it once on
 * either. No button takes a touch itself, so play by touch is unchanged.
 */
import React, { memo } from "react";
import { View, type ViewStyle } from "react-native";
import type { Reef3DRect } from "./layout";

export type Reef3DReaderMove = "up" | "down" | "left" | "right";
export const REEF3D_READER_MOVES: readonly { readonly name: Reef3DReaderMove; readonly label: string; readonly dRow: -1 | 0 | 1; readonly dCol: -1 | 0 | 1 }[] = [
  { name: "up", label: "Move up", dRow: -1, dCol: 0 },
  { name: "down", label: "Move down", dRow: 1, dCol: 0 },
  { name: "left", label: "Move left", dRow: 0, dCol: -1 },
  { name: "right", label: "Move right", dRow: 0, dCol: 1 },
];
const ACTIVATE = [{ name: "activate" }] as const;
const WITH_MOVES = [...ACTIVATE, ...REEF3D_READER_MOVES.map((m) => ({ name: m.name, label: m.label }))];

export type Reef3DReaderReefProps = {
  /** The tray's three slots and the reef, in the surface's own points. */
  readonly slots: readonly Reef3DRect[];
  readonly board: Reef3DRect;
  /** Each slot's label, or null for an empty slot (no button). */
  readonly corals: readonly (string | null)[];
  /** The 64 spaces' labels, space = 8 · row + col. */
  readonly spaces: readonly string[];
  /** A coral is chosen: the spaces offer the move actions. */
  readonly chosen: boolean;
  readonly onCoral: (slot: number) => void;
  readonly onSpace: (row: number, col: number) => void;
  readonly onMove: (dRow: number, dCol: number) => void;
  /** Where the board keeps each coral's and space's button, to send the reader's focus there. */
  readonly coralRef?: (slot: number, node: View | null) => void;
  readonly spaceRef?: (space: number, node: View | null) => void;
};

type ActionEvent = { readonly nativeEvent: { readonly actionName: string } };
const at = (r: Reef3DRect): ViewStyle => ({ position: "absolute", left: r.x, top: r.y, width: r.width, height: r.height });

/** One accessible button that answers an iOS double tap and Android's "activate" with the same handler. */
export function reef3DReaderButton(label: string, activate: () => void, moves?: (dRow: number, dCol: number) => void) {
  return {
    accessible: true,
    accessibilityRole: "button",
    accessibilityLabel: label,
    accessibilityActions: moves ? WITH_MOVES : [...ACTIVATE],
    onAccessibilityTap: activate,
    onAccessibilityAction: (e: ActionEvent) => {
      const name = e.nativeEvent.actionName;
      if (name === "activate") { activate(); return; }
      const move = moves && REEF3D_READER_MOVES.find((m) => m.name === name);
      if (move) moves(move.dRow, move.dCol);
    },
  } as const;
}

export const Reef3DReaderReef = memo(function Reef3DReaderReef({ slots, board, corals, spaces, chosen, onCoral, onSpace, onMove, coralRef, spaceRef }: Reef3DReaderReefProps) {
  const cell = board.width / 8;
  return <View testID="reef3d-reader" style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0 }}>
    {slots.map((s, slot) => {
      const label = corals[slot];
      return label === null || label === undefined ? null
        : <View key={`coral-${slot}`} testID={`reef3d-reader-coral-${slot}`} ref={(node: View | null) => coralRef?.(slot, node)} style={at(s)} {...reef3DReaderButton(label, () => onCoral(slot))}/>;
    })}
    {spaces.map((label, space) => {
      const row = Math.floor(space / 8), col = space % 8;
      return <View key={`space-${space}`} testID={`reef3d-reader-space-${space}`} ref={(node: View | null) => spaceRef?.(space, node)} style={at({ x: board.x + col * cell, y: board.y + row * cell, width: cell, height: cell })}
        {...reef3DReaderButton(label, () => onSpace(row, col), chosen ? onMove : undefined)}/>;
    })}
  </View>;
});
