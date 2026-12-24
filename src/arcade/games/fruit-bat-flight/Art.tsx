import React from "react";
import Svg, { Circle, Path } from "react-native-svg";

/**
 * Fruit Bat Flight's score medal on the result card (ArcadeScreen.tsx), drawn only for Fruit Bat. The rest of this
 * file was the 2D game's art, which went with it (p1.13).
 */
export function ShellMedal({ score }: { score: number }) {
  const fill = score >= 30 ? "#F4D687" : score >= 15 ? "#DCE5E0" : score >= 5 ? "#D99D7A" : "#C9DECF";
  return <Svg width={78} height={78} viewBox="0 0 78 78" accessible={false}><Circle cx={39} cy={39} r={36} fill="#FFF4D7"/><Circle cx={39} cy={39} r={31} fill="#E8C68E"/><Path d="M39 16Q57 11 63 31Q65 49 48 60H30Q13 49 15 31Q21 11 39 16Z" fill={fill} stroke="#8E674F" strokeWidth={2.5}/><Path d="M39 21V57M39 27Q24 24 21 36M39 27Q54 24 57 36M39 35Q25 35 24 46M39 35Q53 35 54 46M39 43Q30 45 30 52M39 43Q48 45 48 52" stroke="#FFF7DD" strokeWidth={2.6} fill="none" strokeLinecap="round"/><Path d="M29 59H49" stroke="#8E674F" strokeWidth={3}/></Svg>;
}
