import React, { useId } from "react";
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from "react-native-svg";

/** The harbor painted behind each world on Canoe Cargo's level map, and behind the round under the hold. */
export function CargoScene({ world }: { world: string }) {
  const id = useId().replace(/:/g, ""), night = world === "w3", learn = world === "learn";
  return <Svg width="100%" height="100%" viewBox="0 0 600 800" preserveAspectRatio="xMidYMid slice" accessible={false}><Defs><LinearGradient id={`cargoSky-${id}`} x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={night ? "#172B52" : learn ? "#397F85" : "#72BFC3"}/><Stop offset="1" stopColor={night ? "#485784" : "#F4D39C"}/></LinearGradient></Defs><Rect width={600} height={800} fill={`url(#cargoSky-${id})`}/><Circle cx={480} cy={85} r={40} fill={night ? "#FFF0C2" : "#FFE5A4"}/>{night && [40, 95, 180, 275, 370, 540].map((x, i) => <Circle key={x} cx={x} cy={35 + i % 3 * 46} r={3} fill="#FFE7AF"/>)}<Path d="M-40 220Q80 110 190 210Q260 128 380 224L650 230V800H0Z" fill={night ? "#263F57" : "#4B8E7D"}/><Path d="M0 264Q160 228 300 269T600 258V800H0Z" fill={night ? "#244F6A" : "#258E96"}/>{[310, 400, 500, 620, 740].map((y, i) => <Path key={y} d={`M-60 ${y}Q75 ${y - 35} 210 ${y}T480 ${y}T750 ${y}`} stroke={night ? "#7794AC" : "#B5EEE0"} strokeWidth={i % 2 ? 4 : 2} opacity={.5} fill="none"/>)}<Path d="M0 185L38 169L60 185M525 183L549 168L573 183" stroke="#36576A" strokeWidth={4} fill="none"/><Path d="M0 790Q85 712 180 786M410 800Q516 713 600 780" fill="#E6C08B"/></Svg>;
}
