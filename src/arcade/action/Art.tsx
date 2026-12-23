import React, { memo, useId } from "react";
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, Rect, Stop } from "react-native-svg";
import type { WorldId } from "../types";
export const AmbientFriend = memo(function AmbientFriend({ night = false }: { night?: boolean }) {
  return (
    <Svg width={44} height={32} viewBox="0 0 44 32" accessible={false}>
      {night ? (
        <G>
          <Circle cx={22} cy={16} r={13} fill="#FFF0A0" opacity={0.1} />
          <Circle cx={22} cy={16} r={6} fill="#FFF1A8" />
          <Ellipse cx={17} cy={9} rx={5} ry={3} fill="#B8EEDE" />
          <Ellipse cx={27} cy={9} rx={5} ry={3} fill="#B8EEDE" />
        </G>
      ) : (
        <Path
          d="M3 20Q12 4 22 17Q32 4 41 20Q30 12 22 22Q14 12 3 20"
          fill="#FFF6D7"
          stroke="#467E8E"
          strokeWidth={1.5}
        />
      )}
    </Svg>
  );
});
export const palettes = {
  w1: ["#086D86", "#4FC7BF", "#FFE1A0"],
  w2: ["#3762A1", "#9BCFDF", "#F6C585"],
  w3: ["#192D68", "#8A7FC8", "#F0B98C"],
  w4: ["#37665D", "#91BC9D", "#DDCA8B"],
  w5: ["#564770", "#BA9AC3", "#E7B6AA"],
  w6: ["#A16153", "#E6AC85", "#FFE1A0"],
  learn: ["#247A67", "#A8D9AB", "#FFE7A0"],
} satisfies Record<WorldId, [string, string, string]>;
const star = "M0-9L3-3L10-2L5 3L6 10L0 7L-6 10L-5 3L-10-2L-3-3Z";
function Palm({ x, y, scale = 1 }: { x: number; y: number; scale?: number }) {
  return (
    <G transform={`translate(${x} ${y}) scale(${scale})`}>
      <Path d="M0 100Q19 39 1 0" stroke="#75472E" strokeWidth={15} fill="none" />
      <Path d="M-1 84L13 87M2 65L16 67M4 44L16 47" stroke="#D69E65" strokeWidth={5} />
      <Path
        d="M0 0Q-48-40-70 1Q-37-8 0 0M0 0Q34-48 67-13Q35-18 0 0M0 0Q-45-8-47 37Q-21 13 0 0M0 0Q46-13 52 29Q25 7 0 0M0 0Q-7-40 18-49Q9-17 0 0"
        fill="#4CAB73"
        stroke="#21674E"
        strokeWidth={2}
      />
      <Circle cx={-6} cy={7} r={9} fill="#C68A4E" />
      <Circle cx={10} cy={7} r={8} fill="#B57542" />
    </G>
  );
}
const groveSkies = {
  w1: ["#83BFC0", "#F9E7AC"],
  w2: ["#7BADBA", "#F8D7A0"],
  w3: ["#878BB6", "#F2CCA2"],
  w4: ["#82AF9A", "#F8E2A1"],
  w5: ["#9E9DB7", "#F4D3AD"],
  w6: ["#DCAF94", "#FFE8AD"],
  learn: ["#8DBF9F", "#F8EAB4"],
} satisfies Record<WorldId, [string, string]>;

function PalmGrove({ width, height, world, id }: { width: number; height: number; world: WorldId; id: string }) {
  const [sky, horizon] = groveSkies[world];
  return (
    <Svg width={width} height={height} viewBox="0 0 360 600" preserveAspectRatio="xMidYMid slice" style={{ position: "absolute" }} accessible={false}>
      <Defs>
        <LinearGradient id={`palm-sky-${id}`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={sky} />
          <Stop offset=".68" stopColor={horizon} />
        </LinearGradient>
        <LinearGradient id={`palm-sand-${id}`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#FBE3A5" />
          <Stop offset="1" stopColor="#D8A46A" />
        </LinearGradient>
      </Defs>
      <Rect width={360} height={600} fill={`url(#palm-sky-${id})`} />
      {world === "w3" && [22, 75, 135, 202, 330].map((x, i) => (
        <Path key={x} d={star} fill="#FFF2CB" opacity={0.55 + (i % 3) * 0.18} transform={`translate(${x} ${42 + (i % 3) * 35}) scale(.35)`} />
      ))}
      <G fill="#FFF5C5">
        <Circle cx={285} cy={115} r={78} opacity={0.12} />
        <Circle cx={285} cy={115} r={57} opacity={0.23} />
        <Circle cx={285} cy={115} r={34} opacity={0.9} />
        <Path d="M241 126L71 445L130 447L275 132ZM297 134L268 448L306 447L319 129Z" opacity={0.16} />
      </G>
      <Path d="M0 192C53 212 76 169 133 196S245 225 360 185V471H0Z" fill="#C7DABB" opacity={0.55} />
      <Path d="M0 272Q71 233 141 258T273 252Q324 233 360 260V467H0Z" fill="#A9CCAC" opacity={0.66} />
      <Path d="M0 345Q68 300 133 340Q201 355 274 314Q315 302 360 318V466H0Z" fill="#84B49C" opacity={0.55} />
      <G opacity={0.24}>
        <Palm x={12} y={295} scale={0.74} />
        <Palm x={53} y={337} scale={0.47} />
        <Palm x={348} y={260} scale={0.88} />
        <Palm x={317} y={335} scale={0.55} />
      </G>
      <Path d="M0 404Q94 366 174 393T360 380V485H0Z" fill="#8FB984" />
      <Path d="M0 446Q98 421 181 444T360 429V600H0Z" fill={`url(#palm-sand-${id})`} />
      <Path d="M0 447Q94 422 175 444T360 430" stroke="#FFF2BD" strokeWidth={4} fill="none" opacity={0.68} />
      <Path d="M0 507Q72 481 143 514L71 517L0 550ZM360 492Q315 507 279 555L360 528Z" fill="#986E50" opacity={0.12} />
      <Palm x={-8} y={422} scale={0.83} />
      <Palm x={361} y={409} scale={0.87} />
      <Palm x={33} y={573} scale={0.47} />
      <Palm x={330} y={581} scale={0.42} />
      <Path d="M15 545Q58 535 87 541M277 557Q311 548 349 549M113 580Q174 563 236 575" stroke="#956745" strokeWidth={1.8} strokeLinecap="round" opacity={0.3} fill="none" />
      {[42, 93, 138, 248, 294, 336].map((x, i) => (
        <Ellipse key={x} cx={x} cy={589 - (i % 3) * 21} rx={3 + i % 2} ry={1.6} fill="#B28359" opacity={0.55} />
      ))}
    </Svg>
  );
}

const beachPalettes = {
  w1: { sky: ["#45A8C5", "#9EE4DE", "#FFF0BE"], water: ["#2596AA", "#6BD5C9"], sand: ["#FDE8AE", "#E1AB6B"], hill: "#8EC6B5" },
  w2: { sky: ["#518EC4", "#AADEE8", "#FDE4B6"], water: ["#2E86AE", "#75C5D2"], sand: ["#FCE2A4", "#DDA668"], hill: "#8CBAC4" },
  w3: { sky: ["#2D3F7B", "#817CBE", "#F2C397"], water: ["#275380", "#629EB5"], sand: ["#F4D79F", "#CE9E6B"], hill: "#6F79A7" },
  w4: { sky: ["#43897E", "#9ED4BA", "#FAF0BC"], water: ["#29867F", "#72CBB5"], sand: ["#F8E4A5", "#DAAC6C"], hill: "#7EB9A2" },
  w5: { sky: ["#675486", "#C39EC9", "#F8CEB8"], water: ["#496E94", "#89B3C1"], sand: ["#F7DAB0", "#D6A172"], hill: "#8D7EA6" },
  w6: { sky: ["#B16857", "#ECAE82", "#FFE6AB"], water: ["#348795", "#76C0B7"], sand: ["#FDE5A7", "#DC9D60"], hill: "#B88C7B" },
  learn: { sky: ["#389E8E", "#A7E0BC", "#FFF0BC"], water: ["#289B98", "#74D4BF"], sand: ["#FDEAB0", "#DFAD6E"], hill: "#80C4A9" },
} satisfies Record<WorldId, { sky: [string, string, string]; water: [string, string]; sand: [string, string]; hill: string }>;

function BeachCove({
  width,
  height,
  world,
  id,
}: {
  width: number;
  height: number;
  world: WorldId;
  id: string;
}) {
  const c = beachPalettes[world];
  return (
    <Svg
      width={width}
      height={height}
      viewBox="0 0 360 600"
      preserveAspectRatio="xMidYMid slice"
      style={{ position: "absolute" }}
      accessible={false}
    >
      <Defs>
        <LinearGradient id={`beach-sky-${id}`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={c.sky[0]} />
          <Stop offset=".42" stopColor={c.sky[1]} />
          <Stop offset="1" stopColor={c.sky[2]} />
        </LinearGradient>
        <LinearGradient id={`beach-water-${id}`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={c.water[0]} />
          <Stop offset="1" stopColor={c.water[1]} />
        </LinearGradient>
        <LinearGradient id={`beach-sand-${id}`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={c.sand[0]} />
          <Stop offset="1" stopColor={c.sand[1]} />
        </LinearGradient>
      </Defs>
      <Rect width={360} height={600} fill={`url(#beach-sky-${id})`} />
      {world === "w3" &&
        [28, 84, 146, 212, 326].map((x, i) => (
          <Path key={x} d={star} fill="#FFF2CB" opacity={0.6 + (i % 3) * 0.16} transform={`translate(${x} ${36 + (i % 3) * 28}) scale(.36)`} />
        ))}
      {/* Warm tropical sun / moon halo and soft diagonal sunbeams */}
      <G fill="#FFF6C9">
        <Circle cx={288} cy={88} r={74} opacity={0.14} />
        <Circle cx={288} cy={88} r={52} opacity={0.24} />
        <Circle cx={288} cy={88} r={30} opacity={0.92} />
        <Path d="M248 96L86 356L138 356L278 104ZM298 104L260 356L302 356L320 100Z" opacity={0.11} />
      </G>
      {/* Soft storybook clouds */}
      <G fill="#FFF9E6" opacity={world === "w3" ? 0.34 : 0.62}>
        <Path d="M36 96Q44 82 60 86Q72 72 90 82Q104 80 110 96Z" />
        <Path d="M168 68Q176 57 188 61Q198 51 212 60Q222 59 226 68Z" opacity={0.78} />
      </G>
      {/* Distant coastal headlands */}
      <Path d="M0 162Q64 128 134 156Q204 176 286 140Q328 124 360 144V210H0Z" fill={c.hill} opacity={0.5} />
      {/* Sparkling turquoise lagoon */}
      <Path d="M0 164Q88 150 180 164T360 158V290H0Z" fill={`url(#beach-water-${id})`} opacity={0.86} />
      <Path d="M0 184Q80 172 168 186T360 180" fill="none" stroke="#E0FCF4" strokeWidth={2.4} opacity={0.55} />
      <Path d="M0 206Q92 194 184 208T360 202" fill="none" stroke="#D3F8EE" strokeWidth={2} opacity={0.42} />
      {/* Crisp sunlit water glints */}
      <G fill="#FFF9DC" opacity={0.72}>
        <Rect x={48} y={176} width={22} height={3} rx={1.5} />
        <Rect x={144} y={192} width={28} height={3} rx={1.5} />
        <Rect x={246} y={173} width={26} height={3} rx={1.5} />
        <Rect x={274} y={196} width={18} height={2.5} rx={1.2} />
        <Path d="M96 184Q97.5 188.5 102 190Q97.5 191.5 96 196Q94.5 191.5 90 190Q94.5 188.5 96 184Z" />
        <Path d="M222 179Q223.2 182.8 227 184Q223.2 185.2 222 189Q220.8 185.2 217 184Q220.8 182.8 222 179Z" />
      </G>
      {/* Scalloped lagoon foam and sunlit golden sand cove */}
      <Path d="M0 226Q92 206 182 226T360 216V600H0Z" fill="#C9EDE1" opacity={0.78} />
      <Path d="M0 236Q96 218 186 238T360 226V600H0Z" fill={`url(#beach-sand-${id})`} />
      <Path d="M0 234Q96 216 186 236T360 224" fill="none" stroke="#FFF9E6" strokeWidth={6} opacity={0.82} />
      {/* Warm sunlit coastal palm framing */}
      <Path d="M0 442Q46 432 76 456L0 472ZM360 156Q318 166 296 196L360 184Z" fill="#7D5435" opacity={0.12} />
      <Palm x={-10} y={388} scale={0.62} />
      <Palm x={370} y={108} scale={0.6} />
      {/* Subtle coastal shell, starfish, and sand pebble motifs along outer margins */}
      <G opacity={0.65}>
        <Path d="M28 552Q34 542 40 552Q34 557 28 552Z" fill="#FFF2D6" stroke="#8B5A38" strokeWidth={1.1} />
        <Path d="M322 558L325 552L328 558L334 559L329 563L330 569L325 566L320 569L321 563L316 559Z" fill="#F59B78" stroke="#7A422B" strokeWidth={0.9} />
        <Path d="M324 252Q331 243 338 252Q331 257 324 252Z" fill="#FBE5B8" stroke="#8B5A38" strokeWidth={1} />
      </G>
      {[28, 76, 142, 218, 294, 334].map((x, i) => (
        <G key={x} opacity={0.42}>
          <Ellipse cx={x} cy={574 - (i % 3) * 34} rx={3.2} ry={1.6} fill="#966A43" />
          <Circle cx={x + 7} cy={580 - (i % 3) * 34} r={1.5} fill="#FFF5D8" />
        </G>
      ))}
      <Path
        d="M34 118Q40 111 46 118Q52 111 58 118M114 78Q120 71 126 78Q132 71 138 78"
        fill="none"
        stroke="#FFF8DF"
        strokeWidth={2}
        strokeLinecap="round"
        opacity={0.72}
      />
    </Svg>
  );
}

/** This is the backdrop behind Palm Patrol's and Beach Ball's level map, level cards and rounds. */
export const Scene = memo(function Scene({
  palm,
  world = "w1",
  width,
  height,
}: {
  palm: boolean;
  world?: WorldId;
  width: number;
  height: number;
}) {
  const id = useId().replace(/:/g, "");
  if (palm) return <PalmGrove width={width} height={height} world={world} id={id} />;
  return <BeachCove width={width} height={height} world={world} id={id} />;
});
export function ChestArt({ size = 150, open = false }: { size?: number; open?: boolean }) {
  const id = useId().replace(/:/g, "");
  return (
    <Svg width={size} height={size} viewBox="0 0 140 140" accessible={false}>
      <Defs>
        <LinearGradient id={`action-chest-${id}`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#DA9A4D" />
          <Stop offset="1" stopColor="#9C5638" />
        </LinearGradient>
      </Defs>
      <Ellipse cx={70} cy={122} rx={54} ry={8} fill="#6D4A30" opacity={0.15} />
      {open && (
        <G fill="#FFDD67">
          {[0, 1, 2, 3, 4].map((i) => (
            <Path key={i} d={star} transform={`translate(${16 + i * 27} ${30 - (i % 2) * 12}) scale(.7)`} />
          ))}
        </G>
      )}
      <Rect
        x={20}
        y={65}
        width={100}
        height={54}
        rx={10}
        fill={`url(#action-chest-${id})`}
        stroke="#613D2C"
        strokeWidth={4}
      />
      <Path
        d={open ? "M20 62L28 25Q72 4 112 25L120 62Z" : "M20 68V53Q20 25 70 25Q120 25 120 53V68Z"}
        fill="#CC8542"
        stroke="#613D2C"
        strokeWidth={4}
      />
      <Path d="M35 44V116M105 44V116M20 70H120" stroke="#F9CC66" strokeWidth={9} />
      <Rect x={58} y={63} width={24} height={28} rx={5} fill="#FFE092" stroke="#8B5E30" strokeWidth={3} />
      <Path d={star} transform="translate(70 76) scale(.6)" fill="#B56F33" />
    </Svg>
  );
}
