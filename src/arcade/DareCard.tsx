import React from "react";
import { Switch, View, useWindowDimensions } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { C, Copy, Heading, font, type Measure } from "../components/ui";
import { Text } from "../components/Text";
import type { ArcadeDare } from "./dares";

/** A scallop shell, never a star, so a dare never reads as a fourth level star. Gold with a sparkle once earned. */
export function DareMark({ earned, size = 30 }: { earned: boolean; size?: number }) {
  // A light backing disc keeps the mark readable on any world colour. Waiting: an empty outline. Earned: solid gold with a sparkle.
  return <Svg width={size} height={size} viewBox="0 0 36 36" accessible={false}>
    <Circle cx={18} cy={18} r={17} fill="#FFF8E6" stroke={earned ? "#C98D33" : "#8F5E28"} strokeWidth={earned ? 1.5 : 2}/>
    <Path d="M18 7 C12 7 7.5 11.5 7.5 17.5 C7.5 19.7 8.4 21.4 9.7 22.7 L15.4 27 Q18 28.8 20.6 27 L26.3 22.7 C27.6 21.4 28.5 19.7 28.5 17.5 C28.5 11.5 24 7 18 7 Z" fill={earned ? "#F2B93E" : "none"} stroke="#6E4419" strokeWidth={earned ? 2.2 : 3.2} strokeLinejoin="round"/>
    <Path d="M18 25.5 L18 10 M18 25.5 L13 11.5 M18 25.5 L23 11.5 M18 25.5 L10 15.5 M18 25.5 L26 15.5" stroke={earned ? "#FFF3D1" : "#6E4419"} strokeWidth={earned ? 1.7 : 2.2} strokeLinecap="round"/>
    {earned && <><Circle cx={28.5} cy={8} r={2.8} fill="#FFFFFF" stroke="#8F5E28" strokeWidth={1}/><Circle cx={31} cy={14} r={1.3} fill="#FFFFFF"/></>}
  </Svg>;
}

/** A dare row's padding, and its border when it is off (2 when on): the start card's first view lets the row lose this
 * much of its bottom, less a margin, never its words (`startPieceInset`). */
export const DARE_ROW_PADDING = 14, DARE_ROW_BORDER = 1;
/** Optional dares before Start, as switches like Helper. Off is the default and changes nothing. */
export function DareChoice({ dares, selected, marked, onSelect, measure }: { dares: readonly ArcadeDare[]; selected: number | null; marked: (slot: number) => boolean; onSelect: (slot: number | null) => void; measure?: Measure }) {
  // At large text the words get the row's full width: the mark and switch sit on their own line above them.
  const stacked = useWindowDimensions().fontScale >= 2;
  // `measure`: the heading, the note and each dare's row, each a piece of the start card's first view.
  return <View testID="arcade-dares" style={{ width: "100%", gap: 8 }}>
    <Heading {...measure?.text("heading")} style={{ fontSize: 18, textAlign: "center" }}>Want a dare?</Heading>
    <Copy {...measure?.text("note")} style={{ fontSize: 14, textAlign: "center", color: "#4E6B70" }}>Just for fun. Your stars stay the same.</Copy>
    {dares.map(d => {
      const on = selected === d.slot, earned = marked(d.slot), label = `Dare: ${d.title}`;
      const words = <View style={{ flex: stacked ? undefined : 1, gap: 2 }}>
        <Text style={{ fontFamily: font, fontSize: 17, fontWeight: "700", color: C.ink }}>{d.title}</Text>
        <Copy style={{ fontSize: 13, lineHeight: 18 }}>{d.detail}{earned ? " You already have this mark." : ""}</Copy>
      </View>;
      const toggle = <Switch accessibilityLabel={`${label}. ${d.detail}`} value={on} onValueChange={value => onSelect(value ? d.slot : null)} trackColor={{ true: "#B9792C", false: "#CBD3CA" }} thumbColor="#FFFFFF" ios_backgroundColor="#CBD3CA"/>;
      return <View key={d.slot} {...measure?.view(String(d.slot))} testID={`dare-${d.slot}`} style={{ flexDirection: stacked ? "column" : "row", alignItems: stacked ? "stretch" : "flex-start", gap: stacked ? 8 : 12, padding: DARE_ROW_PADDING, borderRadius: 16, borderWidth: on ? DARE_ROW_BORDER + 1 : DARE_ROW_BORDER, borderColor: on ? "#C98D33" : C.line, backgroundColor: on ? "#F9E2AE" : C.paper }}>
        {stacked ? <><View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}><DareMark earned={earned} size={32}/>{toggle}</View>{words}</> : <><DareMark earned={earned} size={32}/>{words}{toggle}</>}
      </View>;
    })}
  </View>;
}

/** What happened to the chosen dare. Missing it never costs anything, and nothing was at risk. */
export function dareResultText(dare: ArcadeDare, proved: boolean, marked: boolean): string {
  return proved && marked ? `Dare done: ${dare.title}!` : marked ? "Not this time. Your dare mark stays yours." : "Your dare will wait for you. Try it any time!";
}
export function DareResult({ dare, proved, marked }: { dare: ArcadeDare; proved: boolean; marked: boolean }) {
  const won = proved && marked, text = dareResultText(dare, proved, marked);
  return <View testID="arcade-dare-result" accessible accessibilityLabel={text} style={{ width: "100%", flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 20, backgroundColor: "#FFF1CF", borderWidth: won ? 3 : 2, borderColor: won ? "#DFB363" : "#E3CF9F" }}>
    <DareMark earned={marked} size={won ? 44 : 32}/>
    <Copy style={{ flex: 1, color: "#4A3320", fontWeight: won ? "800" : "600", fontSize: 16 }}>{text}</Copy>
  </View>;
}
