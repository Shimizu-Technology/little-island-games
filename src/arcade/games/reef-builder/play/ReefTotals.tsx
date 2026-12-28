import React from "react";
import { Text, View } from "react-native";
import type { Reef3DBoardFrame } from "./band";
import type { Reef3DRect } from "./layout";

export type ReefTotalsReading = readonly [row: number, col: number, rowSum: number, colSum: number, bubbles: string];

const INK = "#24414A";
const WATER = "#E2F7F4";
const SUM = "#D5F0F5";
const box = (r: Reef3DRect) => ({ position: "absolute" as const, left: r.x, top: r.y, width: r.width, height: r.height });

/** Reserve the right end of the lower band for the totals, above the rim on an upright screen. */
export function reefTotalBoxes(frame: Reef3DBoardFrame) {
  const scoreLine = frame.scoreLine.rect;
  const spot = { x: frame.band.x + frame.band.width - 88, y: scoreLine.y + scoreLine.height + 3, width: 76, height: 16 };
  return { row: spot, col: { ...spot, y: spot.y + spot.height + 2 } };
}

export function ReefTotals({ frame, totals, pipLine }: {
  frame: Reef3DBoardFrame;
  totals: ReefTotalsReading | null;
  pipLine: string;
}) {
  const boxes = reefTotalBoxes(frame);
  const { rect, score } = frame.scoreLine;
  const badgeLeft = score.x + score.width + 8;
  const equations = totals?.[4] ? totals[4].split(" · ") : [];
  const messages = equations.length ? equations : pipLine ? [pipLine] : [];
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={box({ x: 0, y: 0, ...frame.arena })}>
      {totals ? (["row", "col"] as const).map((axis) => {
        const r = boxes[axis];
        const [row, col, rowSum, colSum] = totals;
        const label = axis === "row" ? `Row ${row + 1} · ${rowSum}` : `Column ${col + 1} · ${colSum}`;
        return <Text key={axis} testID={`reef3d-${axis}-total`} allowFontScaling={false} style={{ ...box(r), color: INK, backgroundColor: WATER, fontWeight: "800", fontSize: 11, lineHeight: r.height, borderRadius: r.height / 2, textAlign: "center" }}>{label}</Text>;
      }) : null}
      {messages.length ? <View style={{ position: "absolute", left: badgeLeft, top: rect.y, width: rect.x + rect.width - badgeLeft, height: rect.height, flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 3 }}>
        {messages.map((message, i) => <Text key={i} testID={equations.length ? "reef3d-past-ten-bubble" : "reef3d-pip-total"} allowFontScaling={false} style={{ color: INK, backgroundColor: SUM, paddingHorizontal: 6, borderRadius: 12, fontSize: 12, lineHeight: 20, fontWeight: "800" }}>{message}</Text>)}
      </View> : null}
    </View>
  );
}
