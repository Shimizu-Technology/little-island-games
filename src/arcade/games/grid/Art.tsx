import React, { memo, useId } from "react";
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, Rect, Stop } from "react-native-svg";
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

