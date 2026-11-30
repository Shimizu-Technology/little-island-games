import React from "react";
import { View } from "react-native";
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, Rect, Stop } from "react-native-svg";
import type { Atmosphere } from "../atmosphere";
import type { GuamPlaceId } from "../locations";

/** Room-coordinate bounds for extended outdoor sky, ground, sides, and unified atmosphere wash. */
export const OUTDOOR_EXTENT = {
  left: -600,
  top: -1200,
  width: 2000,
  height: 2960,
} as const;

/** Exact alpha-blended fallback sky color matching each outdoor place and atmosphere time of day. */
const FALLBACK_COLORS: Record<GuamPlaceId, Record<Atmosphere["timeOfDay"], string>> = {
  "tumon-beach": {
    day: "#4CBDE9",
    sunset: "#69B4D2",
    night: "#3B7BA2",
  },
  "chamorro-village": {
    day: "#142B3E",
    sunset: "#3C3E47",
    night: "#1E2E49",
  },
  "cocos-island": {
    day: "#44B5E5",
    sunset: "#63AECE",
    night: "#3776A0",
  },
};

export function outdoorFallbackColor(place: GuamPlaceId, timeOfDay: Atmosphere["timeOfDay"]): string {
  return FALLBACK_COLORS[place][timeOfDay];
}

/** Exact perspective grout x-coordinates measured at room y = 550 in chamorro-village.webp (VP ≈ 399.2, 195). */
const CHAMORRO_VP_X = 399.2;
const CHAMORRO_VP_Y = 195;
const CHAMORRO_GROUT_X_550 = [
  -238, -155, -72, 11, 94.2, 166.7, 225.8, 307.5, 399.2, 490.8, 572.5, 631.7, 705.8, 789, 872, 955, 1038,
] as const;
const CHAMORRO_H_GROUTS = [606, 688, 790, 916, 1072, 1265, 1505] as const;

function chamorroGroutX(x550: number, y: number): number {
  return CHAMORRO_VP_X + ((x550 - CHAMORRO_VP_X) * (y - CHAMORRO_VP_Y)) / (550 - CHAMORRO_VP_Y);
}

/** Soft four-point storybook twilight star matching chamorro-village.webp. */
function TwilightStar({ x, y, r }: { x: number; y: number; r: number }) {
  const inner = r * 0.28;
  return (
    <G>
      <Circle cx={x} cy={y} r={r * 1.45} fill="#FBE192" opacity={0.2} />
      <Path
        d={`M${x} ${y - r}L${x + inner} ${y - inner}L${x + r} ${y}L${x + inner} ${y + inner}L${x} ${y + r}L${x - inner} ${y + inner}L${x - r} ${y}L${x - inner} ${y - inner}Z`}
        fill="#FFF1BF"
        opacity={0.92}
      />
    </G>
  );
}

/** Soft tropical cloud matching the warm cream clouds of Tumon Beach and Cocos Island. */
function TropicalCloud({ x, y, scale = 1, opacity = 0.92 }: { x: number; y: number; scale?: number; opacity?: number }) {
  return (
    <G transform={`translate(${x} ${y}) scale(${scale})`} opacity={opacity}>
      <Path
        d="M-78 14C-96 14 -102 -4 -84 -12C-80 -34 -52 -42 -32 -30C-18 -54 22 -56 38 -32C58 -40 84 -26 84 -6C102 0 98 18 78 18Z"
        fill="#FFF8E5"
      />
      <Path
        d="M-76 14C-46 18 46 18 76 16C84 12 84 4 74 4C48 10 -46 10 -76 6C-84 6 -84 12 -76 14Z"
        fill="#F4E2BE"
        opacity={0.72}
      />
      <Path
        d="M-78 14C-96 14 -102 -4 -84 -12C-80 -34 -52 -42 -32 -30C-18 -54 22 -56 38 -32C58 -40 84 -26 84 -6C102 0 98 18 78 18Z"
        fill="none"
        stroke="#CCA980"
        strokeWidth={1.6}
        opacity={0.38}
      />
    </G>
  );
}

/**
 * Extended seamless backdrop for Guam outdoor places, rendered inside the camera-transformed layer
 * behind the 800×560 painted stage so zooming out on any phone or tablet fills the entire viewport
 * with matching sky, sides, and foreground terrain.
 */
export const OutdoorBackdrop = React.memo(function OutdoorBackdrop({ place }: { place: GuamPlaceId }) {
  const uid = React.useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const id = (name: string) => `${uid}-${place}-${name}`;

  return (
    <View
      testID={`outdoor-backdrop-${place}`}
      pointerEvents="none"
      accessible={false}
      style={{ position: "absolute", ...OUTDOOR_EXTENT }}
    >
      <Svg width="100%" height="100%" viewBox="-600 -1200 2000 2960" accessible={false}>
        {place === "tumon-beach" && (
          <>
            <Defs>
              {/* Ends at y=4 so offset=1.0 hits the exact pixel-sampled #76D9F7 top row at y=0 */}
              <LinearGradient id={id("sky")} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#3BACE2" />
                <Stop offset="0.58" stopColor="#56C5EE" />
                <Stop offset="0.86" stopColor="#6BD3F5" />
                <Stop offset="1" stopColor="#76D9F7" />
              </LinearGradient>
              <LinearGradient id={id("sky-side")} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#76D9F7" />
                <Stop offset="1" stopColor="#9CE7F7" />
              </LinearGradient>
              {/* Exact horizontal bottom-row sand palette across x=-600..1400 */}
              <LinearGradient id={id("sand-h")} x1="0" y1="0" x2="1" y2="0">
                <Stop offset="0" stopColor="#E9C489" />
                <Stop offset="0.33" stopColor="#EBC78D" />
                <Stop offset="0.44" stopColor="#F2D19A" />
                <Stop offset="0.51" stopColor="#FAE0A7" />
                <Stop offset="0.59" stopColor="#F3D39B" />
                <Stop offset="0.69" stopColor="#EAC68A" />
                <Stop offset="1" stopColor="#E8C384" />
              </LinearGradient>
              {/* Gentle warm foreground darkening so sand right below y=560 stays luminous */}
              <LinearGradient id={id("sand-depth")} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#D7A768" stopOpacity={0} />
                <Stop offset="0.14" stopColor="#D7A768" stopOpacity={0.08} />
                <Stop offset="0.52" stopColor="#D29E5E" stopOpacity={0.24} />
                <Stop offset="1" stopColor="#C18B4C" stopOpacity={0.44} />
              </LinearGradient>
              <LinearGradient id={id("ocean-side")} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#4FC3D8" />
                <Stop offset="0.55" stopColor="#7ADBE2" />
                <Stop offset="1" stopColor="#BCECE9" />
              </LinearGradient>
            </Defs>

            {/* Upper sky ending at y=4 -> exact #76D9F7 match at y=0 */}
            <Rect x={-600} y={-1200} width={2000} height={1204} fill={`url(#${id("sky")})`} />
            <Rect x={-600} y={0} width={604} height={260} fill={`url(#${id("sky-side")})`} />
            <Rect x={796} y={0} width={604} height={260} fill={`url(#${id("sky-side")})`} />

            {/* Upper sky clouds continuing the open tropical sky */}
            <TropicalCloud x={195} y={-130} scale={0.95} opacity={0.92} />
            <TropicalCloud x={560} y={-215} scale={1.08} opacity={0.88} />
            <TropicalCloud x={-60} y={-285} scale={1.05} opacity={0.84} />
            <TropicalCloud x={855} y={-150} scale={0.92} opacity={0.86} />
            <TropicalCloud x={340} y={-375} scale={1.12} opacity={0.8} />
            <TropicalCloud x={720} y={-445} scale={0.95} opacity={0.74} />

            {/* Softly complete the top-right cloud clipped at y=0 (exact span x = 594..689) */}
            <Path
              d="M594 8C592 -10 607 -20 623 -17C635 -32 661 -31 673 -15C686 -15 692 -4 689 8Z"
              fill="#FCF2D7"
            />
            <Path
              d="M594 3C593 -10 607 -20 623 -17C635 -32 661 -31 673 -15C686 -15 691 -5 689 3"
              fill="none"
              stroke="#C9AA83"
              strokeWidth={1.6}
              opacity={0.48}
            />

            {/* Illustrated palm frond tips continuing exact top-left (x=0..52) & top-right (x=760..800) crowns */}
            <G stroke="#3E5629" strokeWidth={1.8} strokeLinejoin="round">
              <Path d="M12 6C-10 -24 -44 -48 -98 -44C-52 -24 -16 -6 4 6Z" fill="#5F9047" />
              <Path d="M28 6C16 -30 -10 -60 -52 -68C-14 -42 6 -16 18 6Z" fill="#73A452" />
              <Path d="M48 6C42 -22 30 -44 12 -54C26 -32 34 -12 38 6Z" fill="#82B35B" />
              <Path d="M788 6C810 -24 844 -48 898 -44C852 -24 816 -6 796 6Z" fill="#5F9047" />
              <Path d="M772 6C784 -30 810 -60 852 -68C814 -42 794 -16 782 6Z" fill="#73A452" />
              <Path d="M762 6C768 -20 778 -40 794 -50C780 -30 774 -12 770 6Z" fill="#82B35B" />
            </G>

            {/* Left/right side continuations for wide tablets/landscape */}
            <Path d="M-600 250L-600 185Q-380 155 -160 178Q-65 186 4 176L4 252Z" fill="#629957" />
            <Path d="M796 252L796 164Q940 148 1120 175L1400 190L1400 252Z" fill="#5D9452" />
            <Rect x={-600} y={248} width={604} height={116} fill={`url(#${id("ocean-side")})`} />
            <Rect x={796} y={248} width={604} height={82} fill={`url(#${id("ocean-side")})`} />
            <Path d="M-600 356Q-320 342 4 362" stroke="#F7F8EF" strokeWidth={5} fill="none" opacity={0.85} />
            <Rect x={-600} y={358} width={604} height={206} fill="#F1D39E" />
            <Rect x={796} y={322} width={604} height={242} fill="#F3D69F" />

            {/* Golden Tumon beach sand continuing below y=560 down behind the dock */}
            <Rect x={-600} y={556} width={2000} height={1204} fill={`url(#${id("sand-h")})`} />
            <Rect x={-600} y={556} width={2000} height={1204} fill={`url(#${id("sand-depth")})`} />

            {/* Soft illustrated sand wave contours & dune highlights */}
            <G fill="none" strokeLinecap="round">
              <Path d="M-260 618Q40 590 310 620T880 612T1240 626" stroke="#DDA96B" strokeWidth={6} opacity={0.26} />
              <Path d="M-240 612Q40 584 310 614T880 606" stroke="#FDF2CE" strokeWidth={4} opacity={0.4} />
              <Path d="M-320 688Q-20 718 270 682T850 698T1300 680" stroke="#D7A162" strokeWidth={7} opacity={0.24} />
              <Path d="M-300 680Q-20 710 270 674T850 690" stroke="#FCEFCA" strokeWidth={4} opacity={0.36} />
              <Path d="M-280 772Q80 744 410 782T1020 764" stroke="#D19A5B" strokeWidth={8} opacity={0.22} />
              <Path d="M-260 764Q80 736 410 774T1020 756" stroke="#FBEBC1" strokeWidth={4} opacity={0.32} />
              <Path d="M-340 878Q120 914 490 870T1140 890" stroke="#CB9253" strokeWidth={9} opacity={0.2} />
              <Path d="M-300 998Q90 962 440 1006T1120 990" stroke="#C58B4D" strokeWidth={10} opacity={0.18} />
            </G>

            {/* Subtle tiny pebbles & beach shells continuing the foreground texture */}
            <G opacity={0.78}>
              <Ellipse cx={142} cy={626} rx={6} ry={3.2} fill="#FBF2DE" stroke="#6B513D" strokeWidth={1.3} />
              <Ellipse cx={166} cy={632} rx={3.4} ry={2} fill="#E5C8A3" stroke="#6B513D" strokeWidth={1.1} />
              <Path d="M620 648Q628 638 636 648Q628 652 620 648Z" fill="#F6D1BD" stroke="#6B513D" strokeWidth={1.3} />
              <Ellipse cx={318} cy={716} rx={5.2} ry={2.8} fill="#F9EED7" stroke="#6B513D" strokeWidth={1.2} />
              <Ellipse cx={708} cy={768} rx={4.5} ry={2.4} fill="#EED3A7" stroke="#6B513D" strokeWidth={1.2} />
              <Path d="M202 848Q211 837 220 848Q211 852 202 848Z" fill="#F5DFC2" stroke="#6B513D" strokeWidth={1.2} />
              <Ellipse cx={518} cy={892} rx={5.5} ry={2.8} fill="#F7ECD3" stroke="#6B513D" strokeWidth={1.2} />
            </G>
          </>
        )}

        {place === "chamorro-village" && (
          <>
            <Defs>
              {/* Ends at y=4 so offset=1.0 hits the exact pixel-sampled #244F5C top row at y=0 */}
              <LinearGradient id={id("night-sky")} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#0B1829" />
                <Stop offset="0.54" stopColor="#12273B" />
                <Stop offset="0.84" stopColor="#1B3A4D" />
                <Stop offset="1" stopColor="#244F5C" />
              </LinearGradient>
              <LinearGradient id={id("plaza-side")} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#9C573D" />
                <Stop offset="0.35" stopColor="#B56C49" />
                <Stop offset="1" stopColor="#AC6244" />
              </LinearGradient>
              <LinearGradient id={id("plaza-floor")} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#AE6445" />
                <Stop offset="0.22" stopColor="#A45B3E" />
                <Stop offset="0.56" stopColor="#944E34" />
                <Stop offset="1" stopColor="#81412B" />
              </LinearGradient>
            </Defs>

            {/* Full twilight night sky ending at y=4 -> exact #244F5C match at y=0 */}
            <Rect x={-600} y={-1200} width={2000} height={1204} fill={`url(#${id("night-sky")})`} />
            <Rect x={-600} y={0} width={604} height={320} fill="#244F5C" />
            <Rect x={796} y={0} width={604} height={320} fill="#244F5C" />

            {/* Matching golden twinkling stars continuing naturally upward */}
            <G>
              <TwilightStar x={128} y={-54} r={7.5} />
              <TwilightStar x={338} y={-82} r={8.5} />
              <TwilightStar x={516} y={-46} r={6.8} />
              <TwilightStar x={662} y={-96} r={8} />
              <TwilightStar x={218} y={-172} r={7} />
              <TwilightStar x={436} y={-198} r={9} />
              <TwilightStar x={604} y={-236} r={7.2} />
              <TwilightStar x={86} y={-248} r={6.5} />
              <TwilightStar x={742} y={-192} r={7.4} />
              <TwilightStar x={302} y={-308} r={8.2} />
              <TwilightStar x={534} y={-344} r={7.5} />
              <TwilightStar x={148} y={-388} r={6.8} />
              <TwilightStar x={682} y={-396} r={8} />
              <TwilightStar x={412} y={-458} r={7.2} />
              {[
                [64, -36, 2], [204, -32, 1.8], [278, -62, 2.2], [412, -38, 1.9], [468, -74, 2.1],
                [574, -68, 1.8], [718, -42, 2], [164, -118, 2], [268, -134, 1.7], [386, -126, 2.2],
                [494, -142, 1.8], [626, -148, 2.1], [756, -122, 1.9], [46, -158, 1.8], [322, -228, 2],
                [142, -296, 2.1], [472, -278, 1.9], [662, -298, 2.2], [238, -368, 1.8], [376, -382, 2],
                [592, -422, 1.9], [862, -92, 2.1], [-94, -112, 2], [-148, -218, 1.8], [912, -234, 1.9],
              ].map(([cx, cy, r], idx) => (
                <Circle key={idx} cx={cx} cy={cy} r={r} fill="#FFF2C6" opacity={0.78} />
              ))}
            </G>

            {/* Dark twilight palm frond tips completing top-left (x=18..41) & top-right (x=767..790) corners */}
            <G stroke="#1E3026" strokeWidth={1.6} strokeLinejoin="round">
              <Path d="M22 8C-4 -16 -38 -34 -82 -28C-38 -14 -8 -2 10 8Z" fill="#3A5540" />
              <Path d="M36 8C24 -22 -4 -50 -44 -56C-6 -32 14 -12 24 8Z" fill="#4B6948" />
              <Path d="M778 8C804 -16 838 -34 882 -28C838 -14 808 -2 790 8Z" fill="#3A5540" />
              <Path d="M764 8C776 -22 804 -50 844 -56C806 -32 786 -12 776 8Z" fill="#4B6948" />
            </G>

            {/* Side foliage + terracotta plaza extension for wide screens */}
            <Path d="M-600 320L-600 180Q-340 155 -120 190Q-40 202 4 190L4 320Z" fill="#2D433A" />
            <Path d="M796 320L796 190Q880 202 1020 185L1400 175L1400 320Z" fill="#2D433A" />
            <Rect x={-600} y={316} width={604} height={248} fill={`url(#${id("plaza-side")})`} />
            <Rect x={796} y={316} width={604} height={248} fill={`url(#${id("plaza-side")})`} />

            {/* Terracotta plaza floor continuing seamlessly below y=560 down to the dock */}
            <Rect x={-600} y={556} width={2000} height={1204} fill={`url(#${id("plaza-floor")})`} />
            <Ellipse cx={400} cy={560} rx={320} ry={135} fill="#C67B53" opacity={0.14} />

            {/* Perspective horizontal terracotta tile rows */}
            {CHAMORRO_H_GROUTS.map((y) => (
              <G key={y}>
                <Path d={`M-600 ${y}H1400`} stroke="#783E2A" strokeWidth={2.2} opacity={0.5} />
                <Path d={`M-600 ${y + 2}H1400`} stroke="#C77E58" strokeWidth={1.4} opacity={0.16} />
              </G>
            ))}

            {/* Perspective radial terracotta grout lines aligned to exact bottom intersections */}
            {CHAMORRO_GROUT_X_550.map((x550) => (
              <Path
                key={x550}
                d={`M${chamorroGroutX(x550, 556)} 556L${chamorroGroutX(x550, 1760)} 1760`}
                stroke="#783E2A"
                strokeWidth={2.1}
                opacity={0.52}
              />
            ))}
          </>
        )}

        {place === "cocos-island" && (
          <>
            <Defs>
              {/* Ends at y=4 so offset=1.0 hits the exact pixel-sampled #65CAEC top row at y=0 */}
              <LinearGradient id={id("sky")} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#32A0DA" />
                <Stop offset="0.58" stopColor="#4BBBE7" />
                <Stop offset="0.86" stopColor="#5DC6EC" />
                <Stop offset="1" stopColor="#65CAEC" />
              </LinearGradient>
              <LinearGradient id={id("sky-side")} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#65CAEC" />
                <Stop offset="1" stopColor="#94E2F3" />
              </LinearGradient>
              {/* One smooth horizontal gradient matching exact bottom row across sand -> shallows -> lagoon -> reef */}
              <LinearGradient id={id("bot-h")} x1="0" y1="0" x2="1" y2="0">
                <Stop offset="0" stopColor="#E6BE84" />
                <Stop offset="0.4" stopColor="#EDCB97" />
                <Stop offset="0.435" stopColor="#F0E9D4" />
                <Stop offset="0.47" stopColor="#DCE4C4" />
                <Stop offset="0.515" stopColor="#C8EFE4" />
                <Stop offset="0.55" stopColor="#9EE7E0" />
                <Stop offset="0.61" stopColor="#A6E3D4" />
                <Stop offset="0.66" stopColor="#8FD7D3" />
                <Stop offset="0.7" stopColor="#7DC7C5" />
                <Stop offset="1" stopColor="#72BEC0" />
              </LinearGradient>
              <LinearGradient id={id("lagoon-depth")} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#5AAAB0" stopOpacity={0} />
                <Stop offset="0.18" stopColor="#63B8BC" stopOpacity={0.14} />
                <Stop offset="0.55" stopColor="#53A3AA" stopOpacity={0.34} />
                <Stop offset="1" stopColor="#428B96" stopOpacity={0.54} />
              </LinearGradient>
              <LinearGradient id={id("sand-diag")} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#EDCB97" />
                <Stop offset="0.5" stopColor="#E4BD84" />
                <Stop offset="1" stopColor="#D4A468" />
              </LinearGradient>
              <LinearGradient id={id("shallows-diag")} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#DCE4C6" stopOpacity={0.88} />
                <Stop offset="0.38" stopColor="#C4EAE0" stopOpacity={0.68} />
                <Stop offset="1" stopColor="#75C8C6" stopOpacity={0.18} />
              </LinearGradient>
            </Defs>

            {/* Tropical cyan sky ending at y=4 -> exact #65CAEC match at y=0 */}
            <Rect x={-600} y={-1200} width={2000} height={1204} fill={`url(#${id("sky")})`} />
            <Rect x={-600} y={0} width={604} height={260} fill={`url(#${id("sky-side")})`} />
            <Rect x={796} y={0} width={604} height={260} fill={`url(#${id("sky-side")})`} />

            {/* Soft cream clouds in upper sky */}
            <TropicalCloud x={285} y={-142} scale={1.0} opacity={0.92} />
            <TropicalCloud x={595} y={-255} scale={1.06} opacity={0.86} />
            <TropicalCloud x={115} y={-355} scale={0.98} opacity={0.82} />
            <TropicalCloud x={790} y={-125} scale={0.94} opacity={0.85} />
            <TropicalCloud x={430} y={-465} scale={1.1} opacity={0.76} />

            {/* Softly complete the top-right cloud clipped at y=0 (exact span x = 592..749) */}
            <Path
              d="M592 8C590 -10 612 -22 638 -19C655 -38 696 -40 718 -20C739 -21 754 -8 749 8Z"
              fill="#FCFAE3"
            />
            <Path
              d="M598 3C634 8 708 7 744 3"
              stroke="#F3E2C4"
              strokeWidth={4}
              fill="none"
              opacity={0.7}
            />

            {/* Illustrated coconut palm crown fronds continuing exact top-left span (x = 33..133) */}
            <G stroke="#365726" strokeWidth={1.8} strokeLinejoin="round">
              <Path d="M46 6C12 -26 -38 -56 -110 -48C-44 -28 -4 -8 28 6Z" fill="#4E823D" />
              <Path d="M72 6C48 -36 4 -76 -62 -86C-2 -56 32 -22 54 6Z" fill="#5F9448" />
              <Path d="M96 6C92 -34 114 -68 158 -78C128 -48 110 -18 106 6Z" fill="#6CA24F" />
              <Path d="M124 6C136 -22 162 -44 198 -44C166 -28 144 -8 134 6Z" fill="#77AC57" />
            </G>

            {/* Side extensions: lush green left foliage, clear lagoon right */}
            <Rect x={-600} y={120} width={604} height={444} fill="#467536" />
            <Rect x={796} y={244} width={604} height={320} fill="#7ADFD9" />

            {/* Below y=560: smooth continuous horizontal base matching exact bottom row */}
            <Rect x={-600} y={556} width={2000} height={1204} fill={`url(#${id("bot-h")})`} />
            <Rect x={-600} y={556} width={2000} height={1204} fill={`url(#${id("lagoon-depth")})`} />

            {/* Organic diagonal shoreline continuation sweeping smoothly down-left from x=255..440 */}
            <Path
              d="M-600 558L445 558Q355 685 215 805Q55 935 -210 1055L-600 1110Z"
              fill={`url(#${id("shallows-diag")})`}
            />
            <Path
              d="M-600 558L260 558Q182 652 75 742Q-55 848 -245 940L-600 980Z"
              fill={`url(#${id("sand-diag")})`}
            />

            {/* Soft organic white surf foam ribbons aligned to exact painting foam peaks (268, 330, 420, 530) */}
            <G fill="none" strokeLinecap="round">
              <Path d="M268 558Q208 634 104 714T-150 868" stroke="#F4F2E3" strokeWidth={11} opacity={0.82} />
              <Path d="M276 558Q218 636 116 718T-135 876" stroke="#FFFFFF" strokeWidth={4.5} opacity={0.55} />
              <Path d="M332 558Q264 646 154 736T-110 906" stroke="#ECF9F3" strokeWidth={6.5} opacity={0.58} />
              <Path d="M422 558Q346 658 228 762T-45 948" stroke="#E8FAF5" strokeWidth={6.5} opacity={0.52} />
              <Path d="M528 558Q448 666 332 778T65 978" stroke="#DDF8F2" strokeWidth={5.5} opacity={0.44} />
            </G>

            {/* Clear turquoise lagoon water shimmers */}
            <G fill="none" stroke="#E0FBF7" strokeLinecap="round">
              <Path d="M505 628Q558 616 612 630" strokeWidth={4} opacity={0.42} />
              <Path d="M645 668Q698 656 750 668" strokeWidth={3.8} opacity={0.36} />
              <Path d="M425 734Q486 720 548 734" strokeWidth={4} opacity={0.38} />
              <Path d="M590 792Q660 778 726 794" strokeWidth={4} opacity={0.34} />
              <Path d="M340 856Q412 840 485 856" strokeWidth={3.8} opacity={0.32} />
              <Path d="M535 918Q612 902 688 920" strokeWidth={3.8} opacity={0.28} />
            </G>

            {/* Illustrated foreground tropical hibiscus foliage on bottom-left (x=-600..186) */}
            <G>
              <Path
                d="M-600 554L184 554Q162 618 102 664Q34 712 -64 734L-600 778Z"
                fill="#3E6B30"
              />
              <Ellipse cx={18} cy={608} rx={64} ry={30} transform="rotate(-14 18 608)" fill="#4E803A" stroke="#2D4E22" strokeWidth={1.6} />
              <Ellipse cx={96} cy={590} rx={52} ry={24} transform="rotate(-22 96 590)" fill="#609344" stroke="#2D4E22" strokeWidth={1.6} />
              <Ellipse cx={148} cy={572} rx={36} ry={16} transform="rotate(-18 148 572)" fill="#6E9F4B" stroke="#2D4E22" strokeWidth={1.5} />
              <Ellipse cx={-56} cy={654} rx={82} ry={38} transform="rotate(-10 -56 654)" fill="#355B29" />
              {/* Matching outlined coral & pink hibiscus blossoms */}
              <G transform="translate(76 588)" stroke="#6C342B" strokeWidth={1.4}>
                <Circle cx={-12} cy={-8} r={14} fill="#DF7358" />
                <Circle cx={12} cy={-8} r={14} fill="#E47E60" />
                <Circle cx={-10} cy={12} r={13} fill="#D96B52" />
                <Circle cx={11} cy={11} r={13} fill="#E27A5E" />
                <Circle cx={0} cy={1} r={5.8} fill="#F8DF8E" stroke="none" />
              </G>
              <G transform="translate(18 648) scale(0.86)" stroke="#753953" strokeWidth={1.4}>
                <Circle cx={-11} cy={-7} r={13} fill="#E889A2" />
                <Circle cx={11} cy={-7} r={13} fill="#EE96AD" />
                <Circle cx={-9} cy={11} r={12} fill="#DE7B95" />
                <Circle cx={10} cy={10} r={12} fill="#E787A0" />
                <Circle cx={0} cy={1} r={5.5} fill="#FAE296" stroke="none" />
              </G>
            </G>
          </>
        )}
      </Svg>
    </View>
  );
});

/**
 * Thin feathered edge strips laid right over the 800×560 painting perimeter (under lighting & actors)
 * so there is zero hard rectangular seam between the painted illustration and OutdoorBackdrop.
 */
export const OutdoorEdgeBlend = React.memo(function OutdoorEdgeBlend({ place }: { place: GuamPlaceId }) {
  const uid = React.useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const id = (name: string) => `${uid}-edge-${place}-${name}`;

  return (
    <View
      testID={`outdoor-edge-blend-${place}`}
      pointerEvents="none"
      accessible={false}
      style={{ position: "absolute", left: -4, top: -4, width: 808, height: 568 }}
    >
      <Svg width="100%" height="100%" viewBox="-4 -4 808 568" accessible={false}>
        {place === "tumon-beach" && (
          <>
            <Defs>
              <LinearGradient id={id("top")} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#76D9F7" stopOpacity={1} />
                <Stop offset="0.3" stopColor="#76D9F7" stopOpacity={0.76} />
                <Stop offset="1" stopColor="#76D9F7" stopOpacity={0} />
              </LinearGradient>
              <LinearGradient id={id("bot")} x1="0" y1="1" x2="0" y2="0">
                <Stop offset="0" stopColor="#F0CE96" stopOpacity={0.92} />
                <Stop offset="0.34" stopColor="#F0CE96" stopOpacity={0.56} />
                <Stop offset="1" stopColor="#F0CE96" stopOpacity={0} />
              </LinearGradient>
            </Defs>
            {/* Sky feather strictly in open sky spans (leaving palm fronds & top-right cloud crisp) */}
            <Rect x={54} y={-4} width={538} height={22} fill={`url(#${id("top")})`} />
            <Rect x={691} y={-4} width={67} height={22} fill={`url(#${id("top")})`} />
            {/* Continuous seamless full-width sand bottom feather with soft sunlit center warmth */}
            <Rect x={-4} y={536} width={808} height={28} fill={`url(#${id("bot")})`} />
            <Ellipse cx={426} cy={562} rx={190} ry={16} fill="#FAE0A7" opacity={0.42} />
          </>
        )}

        {place === "chamorro-village" && (
          <>
            <Defs>
              <LinearGradient id={id("top")} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#244F5C" stopOpacity={1} />
                <Stop offset="0.3" stopColor="#244F5C" stopOpacity={0.76} />
                <Stop offset="1" stopColor="#244F5C" stopOpacity={0} />
              </LinearGradient>
              <LinearGradient id={id("bot")} x1="0" y1="1" x2="0" y2="0">
                <Stop offset="0" stopColor="#AE6445" stopOpacity={0.92} />
                <Stop offset="0.34" stopColor="#AE6445" stopOpacity={0.58} />
                <Stop offset="1" stopColor="#AE6445" stopOpacity={0} />
              </LinearGradient>
            </Defs>
            <Rect x={44} y={-4} width={720} height={22} fill={`url(#${id("top")})`} />
            <Rect x={-4} y={538} width={808} height={26} fill={`url(#${id("bot")})`} />
            {/* Bridge the painted terracotta grout lines smoothly over the bottom feather */}
            {CHAMORRO_GROUT_X_550.filter((x) => x >= 0 && x <= 800).map((x550) => (
              <Path
                key={x550}
                d={`M${chamorroGroutX(x550, 546)} 546L${chamorroGroutX(x550, 564)} 564`}
                stroke="#783E2A"
                strokeWidth={2.1}
                opacity={0.48}
              />
            ))}
          </>
        )}

        {place === "cocos-island" && (
          <>
            <Defs>
              <LinearGradient id={id("top")} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#65CAEC" stopOpacity={1} />
                <Stop offset="0.3" stopColor="#65CAEC" stopOpacity={0.76} />
                <Stop offset="1" stopColor="#65CAEC" stopOpacity={0} />
              </LinearGradient>
              <LinearGradient id={id("bot-water")} x1="0" y1="1" x2="0" y2="0">
                <Stop offset="0" stopColor="#A6E2D6" stopOpacity={0.52} />
                <Stop offset="0.45" stopColor="#A6E2D6" stopOpacity={0.22} />
                <Stop offset="1" stopColor="#A6E2D6" stopOpacity={0} />
              </LinearGradient>
            </Defs>
            {/* Sky feather strictly in open sky spans (leaving left palms & right cloud crisp) */}
            <Rect x={136} y={-4} width={454} height={22} fill={`url(#${id("top")})`} />
            <Rect x={751} y={-4} width={53} height={22} fill={`url(#${id("top")})`} />
            {/* Soft organic water/sand/foliage bridge right across y=560 (zero vertical block steps) */}
            <Rect x={260} y={544} width={544} height={20} fill={`url(#${id("bot-water")})`} />
            <Ellipse cx={224} cy={561} rx={52} ry={12} fill="#EDCB97" opacity={0.62} />
            <Ellipse cx={334} cy={561} rx={82} ry={11} fill="#DCE4C5" opacity={0.5} />
            <Ellipse cx={755} cy={561} rx={68} ry={12} fill="#84CECC" opacity={0.44} />
            {/* Soft surf foam bridge strokes crossing y=560 naturally */}
            <Path d="M276 548Q271 556 266 564" stroke="#F4F2E3" strokeWidth={8} strokeLinecap="round" fill="none" opacity={0.68} />
            <Path d="M430 550Q425 557 420 564" stroke="#E8FAF5" strokeWidth={5.5} strokeLinecap="round" fill="none" opacity={0.48} />
            <Path d="M535 550Q530 557 526 564" stroke="#DDF8F2" strokeWidth={5} strokeLinecap="round" fill="none" opacity={0.42} />
            {/* Subtle overlapping hibiscus leaf tips bridging y=552..566 on bottom-left */}
            <Ellipse cx={136} cy={560} rx={26} ry={10} transform="rotate(-14 136 560)" fill="#588A3F" opacity={0.85} />
            <Ellipse cx={32} cy={561} rx={36} ry={11} transform="rotate(-8 32 561)" fill="#457233" opacity={0.85} />
          </>
        )}
      </Svg>
    </View>
  );
});
