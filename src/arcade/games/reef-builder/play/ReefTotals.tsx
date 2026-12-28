import React from "react";
import { Text, View } from "react-native";
import { reef3DOverlaps, type Reef3DBoardFrame } from "./band";
import type { Reef3DRect } from "./layout";

export type ReefTotalsReading = readonly [row: number, col: number, rowSum: number, colSum: number, bubbles: string];

const INK = "#24414A";
const WATER = "#E2F7F4";
const SUM = "#D5F0F5";
const box = (r: Reef3DRect) => ({ position: "absolute" as const, left: r.x, top: r.y, width: r.width, height: r.height });

export function reefTotalBoxes(frame: Reef3DBoardFrame, row: number, col: number, held: Reef3DRect | null) {
  const { board, layout: { space }, arena, tray } = frame;
  const right = board.x + board.width + 1;
  const rowBox = { x: right, y: board.y + (row + 0.5) * space - 8, width: Math.min(18, arena.width - right), height: 16 };
  const rowLeft = { ...rowBox, x: Math.max(0, board.x - rowBox.width - 1) };
  const bottom = board.y + board.height;
  const colBox = { x: board.x + (col + 0.5) * space - 10, y: bottom + 1, width: 20, height: Math.min(14, Math.max(11, tray.y - bottom - 1)) };
  const colAbove = { ...colBox, y: board.y - colBox.height - 1 };
  const afterTray = { ...colBox, y: tray.y + tray.height + 2 };
  const clear = (r: Reef3DRect) => r.y + r.height <= arena.height &&
    [held, frame.showFit, frame.finish, frame.scoreLine.rect, tray].every((other) => !other || !reef3DOverlaps(other, r));
  return {
    row: held && reef3DOverlaps(rowBox, held) ? rowLeft : rowBox,
    col: [colBox, colAbove, afterTray].find(clear) ?? colBox,
  };
}

export function ReefTotals({ frame, totals, pipLine, boxes }: {
  frame: Reef3DBoardFrame;
  totals: ReefTotalsReading | null;
  pipLine: string;
  boxes: ReturnType<typeof reefTotalBoxes> | null;
}) {
  const { rect, score } = frame.scoreLine;
  const badgeLeft = score.x + score.width + 8;
  const equations = totals?.[4] ? totals[4].split(" · ") : [];
  const messages = equations.length ? equations : pipLine ? [pipLine] : [];
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={box({ x: 0, y: 0, ...frame.arena })}>
      {boxes && totals ? (["row", "col"] as const).map((axis, index) => {
        const r = boxes[axis];
        return <Text key={axis} testID={`reef3d-${axis}-total`} allowFontScaling={false} style={{ ...box(r), color: INK, backgroundColor: WATER, fontWeight: "800", fontSize: 11, lineHeight: r.height, borderRadius: r.height / 2, textAlign: "center" }}>{totals[index + 2]}</Text>;
      }) : null}
      {messages.length ? <View style={{ position: "absolute", left: badgeLeft, top: rect.y, width: rect.x + rect.width - badgeLeft, height: rect.height, flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 3 }}>
        {messages.map((message, i) => <Text key={i} testID={equations.length ? "reef3d-past-ten-bubble" : "reef3d-pip-total"} allowFontScaling={false} style={{ color: INK, backgroundColor: SUM, paddingHorizontal: 6, borderRadius: 12, fontSize: 12, lineHeight: 20, fontWeight: "800" }}>{message}</Text>)}
      </View> : null}
    </View>
  );
}
