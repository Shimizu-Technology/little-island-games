import React from "react";
import { Text, View } from "react-native";
import type { Reef3DBoardFrame } from "./band";
import { REEF3D_CHIP_GAP, REEF3D_CHIP_PADDING, REEF3D_SCORE_FEEDBACK_GAP, reef3DChipWidth, type Reef3DRect } from "./layout";

export type ReefTotalsReading = readonly [row: number, col: number, rowSum: number, colSum: number, bubbles: string];

const INK = "#24414A";
const WATER = "#E2F7F4";
const SUM = "#D5F0F5";
const box = (r: Reef3DRect) => ({ position: "absolute" as const, left: r.x, top: r.y, width: r.width, height: r.height });

type ChipKind = "row-total" | "col-total" | "past-ten-bubble" | "pip-total";
type ChipLabel = { readonly kind: ChipKind; readonly label: string };

export function reefTotalChips(frame: Reef3DBoardFrame, totals: ReefTotalsReading | null, pipLines: readonly string[]) {
  const rows = frame.numberRows;
  if (!rows) return [];
  const { rect, score, fontSize, lineHeight } = frame.scoreLine;
  const widthOf = ({ label }: ChipLabel) => reef3DChipWidth(label, fontSize);
  const widthOfRow = (chips: readonly ChipLabel[]) => chips.reduce((sum, chip) => sum + widthOf(chip), 0) + REEF3D_CHIP_GAP * Math.max(0, chips.length - 1);
  const place = (chips: readonly ChipLabel[], row: Reef3DRect) => {
    const height = Math.min(row.height, lineHeight + 2);
    let x = row.x + row.width - widthOfRow(chips);
    return chips.map((chip) => {
      const width = widthOf(chip);
      const rect = { x, y: row.y + (row.height - height) / 2, width, height };
      x += width + REEF3D_CHIP_GAP;
      return { ...chip, rect };
    });
  };

  const totalLabels: ChipLabel[] = totals ? [
    { kind: "row-total", label: `Row ${totals[0] + 1} · ${totals[2]}` },
    { kind: "col-total", label: `Column ${totals[1] + 1} · ${totals[3]}` },
  ] : [];
  const messages: ChipLabel[] = totals?.[4]
    ? totals[4].split(" · ").map((label) => ({ kind: "past-ten-bubble", label }))
    : pipLines.map((label) => ({ kind: "pip-total", label }));
  const left = score.x + score.width + REEF3D_SCORE_FEEDBACK_GAP;
  const besideScore = { ...rect, x: left, width: rect.x + rect.width - left };
  const totalChips = place(totalLabels, rows.totals);
  const messageWidth = widthOfRow(messages);
  if (messageWidth <= besideScore.width) return [...totalChips, ...place(messages, besideScore)];
  if (rows.sums && messageWidth <= rows.sums.width) return [...totalChips, ...place(messages, rows.sums)];
  // The current aim's totals keep their row. After the aim goes home, two long Pip lines can each take a row.
  // numberRowsFor (layout.ts) reserves a sums row whenever the widest pair can't sit beside the score, so the
  // two branches below never drop a label today; they only guard against that budget falling out of step.
  if (totals) return totalChips;
  if (messageWidth <= rows.totals.width) return place(messages, rows.totals);
  return rows.sums ? [...place(messages.slice(0, 1), rows.totals), ...place(messages.slice(1), rows.sums)] : [];
}

export function ReefTotals({ frame, totals, pipLines, font }: {
  frame: Reef3DBoardFrame;
  totals: ReefTotalsReading | null;
  pipLines: readonly string[];
  font: boolean;
}) {
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={box({ x: 0, y: 0, ...frame.arena })}>
      {reefTotalChips(frame, totals, pipLines).map(({ kind, label, rect }, i) =>
        <Text key={`${kind}-${i}`} testID={`reef3d-${kind}`} allowFontScaling={false} numberOfLines={1}
          style={{ ...box(rect), color: INK, backgroundColor: kind === "row-total" || kind === "col-total" ? WATER : SUM,
            ...(font ? { fontFamily: "Nunito_800ExtraBold", fontWeight: "normal" } : { fontWeight: "800" }),
            fontSize: frame.scoreLine.fontSize, lineHeight: rect.height, includeFontPadding: false,
            paddingHorizontal: REEF3D_CHIP_PADDING, borderRadius: rect.height / 2, textAlign: "center" }}>
          {label}
        </Text>)}
    </View>
  );
}
