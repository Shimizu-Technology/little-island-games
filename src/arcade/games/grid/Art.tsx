import React, { memo, useId } from "react";
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, Rect, Stop } from "react-native-svg";
import type { OutfitId } from "../../progress";
import type { WorldId } from "../../types";
export const palettes = {
  rail: {
    w1: { sky: "#2B6A49", ground: "#4E9259", light: "#C6E38B", accent: "#FFD87A" },
    w2: { sky: "#1F5864", ground: "#377B72", light: "#8FD6AB", accent: "#FFB47B" },
    w3: { sky: "#353E66", ground: "#4F6472", light: "#B7CF94", accent: "#FFE69F" },
    w4: { sky: "#456B52", ground: "#7E9860", light: "#D3E2A0", accent: "#FFE5A3" },
    w5: { sky: "#5E4D6B", ground: "#8A748C", light: "#DFC8DC", accent: "#FAD0DC" },
    w6: { sky: "#8C5D4B", ground: "#B58A5E", light: "#EED69C", accent: "#FFECA6" },
    learn: { sky: "#5B5478", ground: "#797E92", light: "#CBE09B", accent: "#FFE7A3" },
  },
  crab: {
    w1: { sky: "#0B5466", ground: "#0C8C9C", light: "#A9E4D7", accent: "#FFD481" },
    w2: { sky: "#365180", ground: "#277D9C", light: "#AFDCD8", accent: "#FFC99B" },
    w3: { sky: "#242D5C", ground: "#3B5F8E", light: "#B6DDDD", accent: "#FFE8A6" },
    w4: { sky: "#316159", ground: "#599B86", light: "#C1E4B8", accent: "#F5DF96" },
    w5: { sky: "#564C75", ground: "#80739D", light: "#D6C9E6", accent: "#F4C3D6" },
    w6: { sky: "#9B6253", ground: "#BA8C74", light: "#F3D6AF", accent: "#FFE697" },
    learn: { sky: "#375E69", ground: "#4397A0", light: "#D3E9BC", accent: "#FFE49B" },
  },
} satisfies Record<"rail" | "crab", Record<WorldId, { sky: string; ground: string; light: string; accent: string }>>;
function Outfit({ outfit }: { outfit: OutfitId }) {
  return outfit === "sunhat" ? (
    <G stroke="#493528" strokeWidth={2}>
      <Ellipse cx={50} cy={29} rx={29} ry={5} fill="#EFAF49" />
      <Path d="M33 29Q32 9 50 11Q68 9 67 29Z" fill="#FFE7A1" />
      <Path d="M34 24H67" stroke="#EE8664" strokeWidth={5} />
    </G>
  ) : outfit === "explorer" ? (
    <G stroke="#233E4F" strokeWidth={3}>
      <Rect x={29} y={31} width={42} height={17} rx={7} fill="#9EF2E7" />
      <Path d="M72 38H81V17" stroke="#FFCE69" fill="none" />
    </G>
  ) : outfit === "starlight" ? (
    <G fill="#FFE68A" stroke="#8A5D32">
      <Path d="M50 4L54 15L65 16L57 23L60 34L50 28L40 34L43 23L35 16L46 15Z" />
      <Circle cx={23} cy={26} r={3} />
      <Circle cx={78} cy={21} r={3} />
    </G>
  ) : null;
}
export const GridHero = memo(function GridHero({
  chick = false,
  size = 100,
  outfit = "island",
  happy = false,
}: {
  chick?: boolean;
  size?: number;
  outfit?: OutfitId;
  happy?: boolean;
}) {
  const gradient = useId();
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" accessible={false}>
      <Defs>
        <LinearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={chick ? "#FFE8A3" : "#D7B18B"} />
          <Stop offset="1" stopColor={chick ? "#E6AF43" : "#916347"} />
        </LinearGradient>
      </Defs>
      <Ellipse cx={50} cy={88} rx={32} ry={6} fill="#132B3C" opacity={0.18} />
      <G stroke="#533D35" strokeWidth={2.7} strokeLinejoin="round">
        <Path d="M41 77L36 89L27 89M61 77L64 89L73 89" fill="none" stroke="#D6A461" strokeWidth={4} />
        <Path d="M29 57L12 48L20 69" fill="#856146" />
        <Ellipse cx={47} cy={62} rx={29} ry={22} fill={`url(#${gradient})`} />
        <Path d="M31 61Q43 45 54 61Q50 78 32 72" fill={chick ? "#F8CD66" : "#91684D"} />
        <Circle cx={63} cy={40} r={22} fill={`url(#${gradient})`} />
        <Path d="M80 41L97 47L80 52" fill="#E9B568" />
        <Path d="M48 29Q59 19 71 27" stroke="#F8DBB5" strokeWidth={4} fill="none" />
        <Circle cx={67} cy={38} r={7} fill="#FFFAEA" />
        <Circle cx={69} cy={39} r={3.5} fill="#263E4D" />
        <Circle cx={70} cy={37} r={1.2} fill="white" />
      </G>
      <Path
        d={happy ? "M73 50Q78 57 82 49Z" : "M73 50Q78 54 82 49"}
        stroke="#603D3E"
        strokeWidth={2.5}
        fill={happy ? "#6D3D43" : "none"}
        strokeLinecap="round"
      />
      <Ellipse cx={58} cy={50} rx={5} ry={3} fill="#F48C77" opacity={0.7} />
      {!chick && <G transform={outfit === "sunhat" ? "translate(12 -6)" : "translate(12 0)"}><Outfit outfit={outfit} /></G>}
    </Svg>
  );
});
export const GridObject = memo(function GridObject({ kind, size = 60 }: { kind: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" accessible={false}>
      {kind === "snake-body" ? (
        <G>
          <Path d="M-5 54Q23 25 51 50Q75 74 105 46" stroke="#4C352E" strokeWidth={30} fill="none" />
          <Path d="M-5 49Q23 20 51 45Q75 69 105 41" stroke="#AD7546" strokeWidth={21} fill="none" />
          <Path d="M23 31L21 50M53 40L47 57M80 49L76 64" stroke="#DEAF6A" strokeWidth={6} />
        </G>
      ) : kind === "snake" ? (
        <G>
          <Path
            d="M13 54Q28 31 49 52Q72 74 90 47"
            stroke="#4C352E"
            strokeWidth={30}
            fill="none"
            strokeLinecap="round"
          />
          <Path
            d="M13 49Q28 27 49 48Q72 70 90 43"
            stroke="#AD7546"
            strokeWidth={21}
            fill="none"
            strokeLinecap="round"
          />
          <Path d="M23 40L26 58M46 43L41 59M66 53L63 69" stroke="#DEAF6A" strokeWidth={6} />
          <Circle cx={85} cy={38} r={5} fill="#FFF5D5" />
          <Circle cx={86} cy={38} r={2.5} fill="#2D3433" />
          <Path d="M90 51L99 55" stroke="#DF7A77" strokeWidth={3} />
        </G>
      ) : kind === "hedge" ? (
        <G stroke="#1C4A40" strokeWidth={3}>
          <Rect x={10} y={24} width={80} height={66} rx={20} fill="#356647" />
          <Circle cx={30} cy={34} r={22} fill="#65A25F" />
          <Circle cx={68} cy={35} r={24} fill="#73B067" />
          <Path d="M25 23L35 18M57 23L70 20" stroke="#A8D483" strokeWidth={5} />
          <Circle cx={51} cy={51} r={7} fill="#FFA58B" />
        </G>
      ) : null}
    </Svg>
  );
});
/** The world-coloured backdrop behind a grid game's map, cards and board. `crab` picks Crab Crossing's coast colours. */
export const GridBackdrop = memo(function GridBackdrop({
  crab,
  world = "w1",
  width,
  height,
}: {
  crab: boolean;
  world?: WorldId;
  width: number;
  height: number;
}) {
  const gradient = useId();
  const p = palettes[crab ? "crab" : "rail"][world];
  return (
    <Svg
      width={width}
      height={height}
      viewBox="0 0 400 480"
      preserveAspectRatio="none"
      style={{ position: "absolute" }}
      accessible={false}
    >
      <Defs>
        <LinearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={p.sky} />
          <Stop offset="1" stopColor={p.ground} />
        </LinearGradient>
      </Defs>
      <Rect width={400} height={480} fill={`url(#${gradient})`} />
      {Array.from({ length: 32 }, (_, i) => (
        <G key={i} opacity={crab ? 0.35 : 0.16}>
          <Path
            d={`M${(i * 73) % 390} ${(i * 97) % 480}q8 -8 16 0t16 0`}
            fill="none"
            stroke={p.light}
            strokeWidth={2}
          />
          {!crab && <Circle cx={(i * 83) % 390} cy={(i * 101) % 480} r={(i % 3) + 2} fill={p.accent} />}
        </G>
      ))}
      {[0, 1, 2, 3].map((i) => (
        <G key={i} transform={`translate(${i % 2 ? 390 : 0} ${60 + i * 125}) rotate(${i % 2 ? 160 : -20})`}>
          <Path
            d="M0 0Q30-20 67 10Q28 28 0 0M0 0Q15-42 43-46Q50-13 0 0M0 0Q28 35 49 55Q10 60 0 0"
            fill={p.light}
            stroke={p.sky}
            strokeWidth={3}
            opacity={crab ? 0.6 : 0.28}
          />
        </G>
      ))}
    </Svg>
  );
});

export function ChestArt({ size = 140, open = false }: { size?: number; open?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 140 140" accessible={false}>
      <Ellipse cx={70} cy={123} rx={55} ry={8} fill="#243A4A" opacity={0.15} />
      {open && (
        <G stroke="#F4BA57" strokeWidth={4}>
          {[0, 45, 90, 135, 180].map((a) => (
            <Path key={a} d="M70 56V10" transform={`rotate(${a - 90} 70 56)`} />
          ))}
        </G>
      )}
      <Path d="M18 68H122V112Q70 131 18 112Z" fill="#C07F45" stroke="#623F32" strokeWidth={4} />
      <Path
        d={open ? "M18 55V23Q70 3 122 23V55Z" : "M18 68V43Q70 15 122 43V68Z"}
        fill="#E6AA57"
        stroke="#623F32"
        strokeWidth={4}
      />
      <Path d={open ? "M39 19V53M101 19V53" : "M39 36V68M101 36V68"} stroke="#FFE39A" strokeWidth={10} />
      <Path d="M40 72V117M100 72V117" stroke="#F5CC70" strokeWidth={10} />
      <Rect x={59} y={61} width={22} height={29} rx={5} fill="#FFE29B" stroke="#623F32" strokeWidth={3} />
      <Circle cx={70} cy={72} r={4} fill="#623F32" />
      <Path d="M70 73V80" stroke="#623F32" strokeWidth={3} />
    </Svg>
  );
}

