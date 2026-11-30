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

/**
 * Generates smooth overlapping horizontal strips fading from opacity 0 -> 1 over [yStart..yEnd],
 * enabling a 2D horizontal-gradient × vertical-alpha feather with zero SVG <Mask> quirks and
 * exact 100% pixel continuity at y = 560.
 */
const FEATHER_STEPS = [
  { t: 0.0, op: 0.04 },
  { t: 0.09, op: 0.09 },
  { t: 0.18, op: 0.16 },
  { t: 0.27, op: 0.25 },
  { t: 0.36, op: 0.36 },
  { t: 0.45, op: 0.48 },
  { t: 0.54, op: 0.61 },
  { t: 0.63, op: 0.74 },
  { t: 0.72, op: 0.85 },
  { t: 0.81, op: 0.93 },
  { t: 0.9, op: 0.98 },
] as const;

function HorizontalFeatherBands({
  yStart,
  ySolid,
  yBottom,
  fill,
}: {
  yStart: number;
  ySolid: number;
  yBottom: number;
  fill: string;
}) {
  const span = ySolid - yStart;
  const bandH = span / FEATHER_STEPS.length + 1.5;
  return (
    <G>
      {FEATHER_STEPS.map(({ t, op }, idx) => (
        <Rect key={idx} x={-4} y={yStart + t * span} width={808} height={bandH} fill={fill} opacity={op} />
      ))}
      <Rect x={-4} y={ySolid - 1} width={808} height={yBottom - ySolid + 1} fill={fill} opacity={1} />
    </G>
  );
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
              {/* Exact horizontal bottom-row sand palette across x=-600..1400 (0..800 maps to 0.30..0.70) */}
              <LinearGradient id={id("sand-h")} x1="0" y1="0" x2="1" y2="0">
                <Stop offset="0" stopColor="#E9C489" />
                <Stop offset="0.3" stopColor="#E9C489" />
                <Stop offset="0.39" stopColor="#F0CE97" />
                <Stop offset="0.46" stopColor="#F2D19A" />
                <Stop offset="0.515" stopColor="#F9DFA7" />
                <Stop offset="0.59" stopColor="#F3D39B" />
                <Stop offset="0.68" stopColor="#EAC68A" />
                <Stop offset="0.7" stopColor="#E8C384" />
                <Stop offset="1" stopColor="#E8C384" />
              </LinearGradient>
              {/* Gentle warm foreground darkening starting smoothly below y=568 so y=560 has zero brightness jump */}
              <LinearGradient id={id("sand-depth")} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#D7A768" stopOpacity={0} />
                <Stop offset="0.06" stopColor="#D7A768" stopOpacity={0} />
                <Stop offset="0.48" stopColor="#D29E5E" stopOpacity={0.22} />
                <Stop offset="1" stopColor="#C18B4C" stopOpacity={0.42} />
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
              <Path d="M-260 622Q40 594 310 624T880 616T1240 630" stroke="#DDA96B" strokeWidth={6} opacity={0.24} />
              <Path d="M-240 616Q40 588 310 618T880 610" stroke="#FDF2CE" strokeWidth={4} opacity={0.38} />
              <Path d="M-320 692Q-20 722 270 686T850 702T1300 684" stroke="#D7A162" strokeWidth={7} opacity={0.22} />
              <Path d="M-300 684Q-20 714 270 678T850 694" stroke="#FCEFCA" strokeWidth={4} opacity={0.34} />
              <Path d="M-280 776Q80 748 410 786T1020 768" stroke="#D19A5B" strokeWidth={8} opacity={0.2} />
              <Path d="M-260 768Q80 740 410 778T1020 760" stroke="#FBEBC1" strokeWidth={4} opacity={0.3} />
              <Path d="M-340 882Q120 918 490 874T1140 894" stroke="#CB9253" strokeWidth={9} opacity={0.18} />
              <Path d="M-300 1002Q90 966 440 1010T1120 994" stroke="#C58B4D" strokeWidth={10} opacity={0.16} />
            </G>

            {/* Subtle tiny pebbles & beach shells continuing the foreground texture */}
            <G opacity={0.78}>
              <Ellipse cx={142} cy={630} rx={6} ry={3.2} fill="#FBF2DE" stroke="#6B513D" strokeWidth={1.3} />
              <Ellipse cx={166} cy={636} rx={3.4} ry={2} fill="#E5C8A3" stroke="#6B513D" strokeWidth={1.1} />
              <Path d="M620 652Q628 642 636 652Q628 656 620 652Z" fill="#F6D1BD" stroke="#6B513D" strokeWidth={1.3} />
              <Ellipse cx={318} cy={720} rx={5.2} ry={2.8} fill="#F9EED7" stroke="#6B513D" strokeWidth={1.2} />
              <Ellipse cx={708} cy={772} rx={4.5} ry={2.4} fill="#EED3A7" stroke="#6B513D" strokeWidth={1.2} />
              <Path d="M202 852Q211 841 220 852Q211 856 202 852Z" fill="#F5DFC2" stroke="#6B513D" strokeWidth={1.2} />
              <Ellipse cx={518} cy={896} rx={5.5} ry={2.8} fill="#F7ECD3" stroke="#6B513D" strokeWidth={1.2} />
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
              {/* Smooth horizontal gradient matching exact bottom row across sand -> shallows -> lagoon (0..800 maps to 0.30..0.70) */}
              <LinearGradient id={id("bot-h")} x1="0" y1="0" x2="1" y2="0">
                <Stop offset="0" stopColor="#E6BE84" />
                <Stop offset="0.39" stopColor="#EDCB97" />
                <Stop offset="0.435" stopColor="#F0E9D4" />
                <Stop offset="0.475" stopColor="#DCE6CC" />
                <Stop offset="0.52" stopColor="#C3EDE4" />
                <Stop offset="0.57" stopColor="#9FE5DC" />
                <Stop offset="0.64" stopColor="#94DDD5" />
                <Stop offset="0.7" stopColor="#7DC9C7" />
                <Stop offset="1" stopColor="#72BEC0" />
              </LinearGradient>
              <LinearGradient id={id("lagoon-depth")} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#5AAAB0" stopOpacity={0} />
                <Stop offset="0.06" stopColor="#5AAAB0" stopOpacity={0} />
                <Stop offset="0.45" stopColor="#58AEB4" stopOpacity={0.28} />
                <Stop offset="1" stopColor="#428B96" stopOpacity={0.5} />
              </LinearGradient>
              <LinearGradient id={id("sand-diag")} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#EDCB97" />
                <Stop offset="0.5" stopColor="#E4BD84" />
                <Stop offset="1" stopColor="#D4A468" />
              </LinearGradient>
              <LinearGradient id={id("shallows-diag")} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#DCE6CC" stopOpacity={0.85} />
                <Stop offset="0.38" stopColor="#C3EDE4" stopOpacity={0.62} />
                <Stop offset="1" stopColor="#75C8C6" stopOpacity={0.14} />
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

            {/* Side extensions: lush green left foliage, clear lagoon right */}
            <Rect x={-600} y={120} width={604} height={444} fill="#467536" />
            <Rect x={796} y={244} width={604} height={320} fill="#7ADFD9" />

            {/* Below y=560: smooth continuous horizontal base matching exact bottom row */}
            <Rect x={-600} y={556} width={2000} height={1204} fill={`url(#${id("bot-h")})`} />
            <Rect x={-600} y={556} width={2000} height={1204} fill={`url(#${id("lagoon-depth")})`} />

            {/* Organic diagonal shoreline continuation sweeping smoothly down-left from x=255..445 */}
            <Path
              d="M-600 558L445 558Q355 685 215 805Q55 935 -210 1055L-600 1110Z"
              fill={`url(#${id("shallows-diag")})`}
            />
            <Path
              d="M-600 558L260 558Q182 652 75 742Q-55 848 -245 940L-600 980Z"
              fill={`url(#${id("sand-diag")})`}
            />

            {/* Soft organic white surf foam ribbons continuing diagonally into foreground */}
            <G fill="none" strokeLinecap="round">
              <Path d="M268 558Q208 634 104 714T-150 868" stroke="#F4F2E3" strokeWidth={11} opacity={0.78} />
              <Path d="M276 558Q218 636 116 718T-135 876" stroke="#FFFFFF" strokeWidth={4.5} opacity={0.5} />
              <Path d="M332 558Q264 646 154 736T-110 906" stroke="#ECF9F3" strokeWidth={6.5} opacity={0.54} />
              <Path d="M422 558Q346 658 228 762T-45 948" stroke="#E8FAF5" strokeWidth={6.5} opacity={0.48} />
              <Path d="M528 558Q448 666 332 778T65 978" stroke="#DDF8F2" strokeWidth={5.5} opacity={0.4} />
            </G>

            {/* Clear turquoise lagoon water shimmers */}
            <G fill="none" stroke="#E0FBF7" strokeLinecap="round">
              <Path d="M505 636Q558 624 612 638" strokeWidth={4} opacity={0.42} />
              <Path d="M645 676Q698 664 750 676" strokeWidth={3.8} opacity={0.36} />
              <Path d="M425 740Q486 726 548 740" strokeWidth={4} opacity={0.38} />
              <Path d="M590 798Q660 784 726 800" strokeWidth={4} opacity={0.34} />
              <Path d="M340 862Q412 846 485 862" strokeWidth={3.8} opacity={0.32} />
              <Path d="M535 924Q612 908 688 926" strokeWidth={3.8} opacity={0.28} />
            </G>

            {/* Lower hibiscus foliage apron continuing smoothly below y=560 on bottom-left */}
            <G>
              <Path
                d="M-600 554L184 554Q162 620 102 666Q34 714 -64 736L-600 780Z"
                fill="#3E6B30"
              />
              <Ellipse cx={18} cy={612} rx={64} ry={30} transform="rotate(-14 18 612)" fill="#4E803A" stroke="#2D4E22" strokeWidth={1.6} />
              <Ellipse cx={96} cy={594} rx={52} ry={24} transform="rotate(-22 96 594)" fill="#609344" stroke="#2D4E22" strokeWidth={1.6} />
              <Ellipse cx={-56} cy={656} rx={82} ry={38} transform="rotate(-10 -56 656)" fill="#355B29" />
              <G transform="translate(18 650) scale(0.86)" stroke="#753953" strokeWidth={1.4}>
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
 * Feathered edge strips and continuous foreground overlaps laid right over the 800×560 painting
 * perimeter (under AtmosphereLighting and actors) so palm crowns, clouds, beach sand, plaza tiles,
 * surf foam, and hibiscus foliage flow seamlessly across y = 0 and y = 560 with zero horizontal cut.
 */
export const OutdoorEdgeBlend = React.memo(function OutdoorEdgeBlend({ place }: { place: GuamPlaceId }) {
  const uid = React.useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const id = (name: string) => `${uid}-edge-${place}-${name}`;

  return (
    <View
      testID={`outdoor-edge-blend-${place}`}
      pointerEvents="none"
      accessible={false}
      style={{ position: "absolute", left: -4, top: -96, width: 808, height: 736 }}
    >
      <Svg width="100%" height="100%" viewBox="-4 -96 808 736" accessible={false}>
        {place === "tumon-beach" && (
          <>
            <Defs>
              <LinearGradient id={id("top")} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#76D9F7" stopOpacity={1} />
                <Stop offset="0.3" stopColor="#76D9F7" stopOpacity={0.78} />
                <Stop offset="1" stopColor="#76D9F7" stopOpacity={0} />
              </LinearGradient>
              {/* Exact same horizontal sand palette as OutdoorBackdrop (mapped to x=-4..804) */}
              <LinearGradient id={id("sand-h")} x1="0" y1="0" x2="1" y2="0">
                <Stop offset="0" stopColor="#E9C489" />
                <Stop offset="0.22" stopColor="#F0CE97" />
                <Stop offset="0.4" stopColor="#F2D19A" />
                <Stop offset="0.54" stopColor="#F9DFA7" />
                <Stop offset="0.72" stopColor="#F3D39B" />
                <Stop offset="0.95" stopColor="#EAC68A" />
                <Stop offset="1" stopColor="#E8C384" />
              </LinearGradient>
              <LinearGradient id={id("cloud-fade")} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#FCF2D7" stopOpacity={0.96} />
                <Stop offset="0.6" stopColor="#FCF2D7" stopOpacity={0.78} />
                <Stop offset="1" stopColor="#FCF2D7" stopOpacity={0} />
              </LinearGradient>
            </Defs>

            {/* Sky feather across open sky spans */}
            <Rect x={48} y={-4} width={548} height={24} fill={`url(#${id("top")})`} />
            <Rect x={688} y={-4} width={72} height={24} fill={`url(#${id("top")})`} />

            {/* Continuous top-right cloud bridge overlapping y=-32..+12 so zero flat cut shows */}
            <Path
              d="M594 12C590 -10 607 -20 623 -17C635 -32 661 -31 673 -15C686 -15 693 -4 689 12Z"
              fill={`url(#${id("cloud-fade")})`}
            />
            <Path
              d="M594 2C593 -10 607 -20 623 -17C635 -32 661 -31 673 -15C686 -15 691 -5 689 2"
              fill="none"
              stroke="#C9AA83"
              strokeWidth={1.6}
              opacity={0.48}
            />

            {/* Continuous palm frond overlaps extending cleanly down to y=+14 over the top corner cuts */}
            <G stroke="#3B5427" strokeWidth={1.7} strokeLinejoin="round">
              {/* Top-left palm crown */}
              <Path d="M18 14C-6 -18 -40 -44 -92 -42C-48 -22 -14 -4 8 14Z" fill="#5D8E46" />
              <Path d="M32 13C18 -26 -8 -58 -48 -68C-12 -40 8 -14 22 13Z" fill="#72A351" />
              <Path d="M50 11C42 -18 28 -40 12 -52C26 -28 36 -8 42 11Z" fill="#82B35B" />
              {/* Inner center-stem strokes to match painted palm fronds */}
              <Path d="M10 12C-10 -12 -38 -32 -76 -36" fill="none" stroke="#476630" strokeWidth={1.5} opacity={0.8} />
              <Path d="M26 11C12 -20 -10 -46 -40 -58" fill="none" stroke="#476630" strokeWidth={1.5} opacity={0.8} />
              {/* Top-right palm crown */}
              <Path d="M782 14C806 -18 840 -44 892 -42C848 -22 814 -4 792 14Z" fill="#5D8E46" />
              <Path d="M768 13C782 -26 808 -58 848 -68C812 -40 792 -14 778 13Z" fill="#72A351" />
              <Path d="M760 11C768 -18 780 -38 794 -48C780 -26 772 -8 766 11Z" fill="#82B35B" />
              <Path d="M790 12C810 -12 838 -32 876 -36" fill="none" stroke="#476630" strokeWidth={1.5} opacity={0.8} />
              <Path d="M774 11C788 -20 810 -46 840 -58" fill="none" stroke="#476630" strokeWidth={1.5} opacity={0.8} />
            </G>

            {/* Wide 46px horizontal-gradient vertical feather (y=518..564) -> 100% pixel-identical at y=560 */}
            <HorizontalFeatherBands yStart={518} ySolid={558} yBottom={566} fill={`url(#${id("sand-h")})`} />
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
                <Stop offset="0.3" stopColor="#65CAEC" stopOpacity={0.78} />
                <Stop offset="1" stopColor="#65CAEC" stopOpacity={0} />
              </LinearGradient>
              {/* Soft cloud feather bridging top-right cloud (x=560..755) cleanly into sky above */}
              <LinearGradient id={id("cloud-fade")} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#FCFAE3" stopOpacity={0.95} />
                <Stop offset="0.58" stopColor="#FAF3D9" stopOpacity={0.76} />
                <Stop offset="1" stopColor="#FAF3D9" stopOpacity={0} />
              </LinearGradient>
              {/* Exact horizontal bottom-row palette matching OutdoorBackdrop across x=-4..804 (0..1) */}
              <LinearGradient id={id("bot-h")} x1="0" y1="0" x2="1" y2="0">
                <Stop offset="0" stopColor="#467635" />
                <Stop offset="0.21" stopColor="#52823B" />
                <Stop offset="0.24" stopColor="#EDCB97" />
                <Stop offset="0.34" stopColor="#F0E9D4" />
                <Stop offset="0.44" stopColor="#DCE6CC" />
                <Stop offset="0.55" stopColor="#C3EDE4" />
                <Stop offset="0.68" stopColor="#9FE5DC" />
                <Stop offset="0.85" stopColor="#94DDD5" />
                <Stop offset="1" stopColor="#7DC9C7" />
              </LinearGradient>
            </Defs>

            {/* Sky feather across open cyan sky spans */}
            <Rect x={132} y={-4} width={456} height={24} fill={`url(#${id("top")})`} />
            <Rect x={748} y={-4} width={56} height={24} fill={`url(#${id("top")})`} />

            {/* Softly complete & feather the top-right cloud (x=580..752) into the sky above */}
            <Path
              d="M586 14C584 -10 608 -22 636 -19C654 -38 696 -40 718 -20C740 -21 756 -8 750 14Z"
              fill={`url(#${id("cloud-fade")})`}
            />

            {/* Continuous palm crown fronds overlapping cleanly down to y=+14 over the top-left slice */}
            <G stroke="#355625" strokeWidth={1.7} strokeLinejoin="round">
              <Path d="M52 14C16 -22 -36 -54 -106 -46C-42 -26 -2 -4 34 14Z" fill="#4D813C" />
              <Path d="M78 14C52 -32 6 -74 -58 -84C0 -54 36 -18 58 14Z" fill="#5E9347" />
              <Path d="M98 13C94 -30 116 -66 158 -78C128 -46 112 -14 108 13Z" fill="#6BA14E" />
              <Path d="M126 12C138 -20 162 -42 196 -44C166 -26 144 -6 136 12Z" fill="#77AC57" />
              <Path d="M44 12C12 -18 -32 -42 -84 -42" fill="none" stroke="#3F662B" strokeWidth={1.5} opacity={0.8} />
              <Path d="M70 12C46 -26 8 -60 -42 -72" fill="none" stroke="#3F662B" strokeWidth={1.5} opacity={0.8} />
              <Path d="M102 11C104 -22 122 -52 148 -68" fill="none" stroke="#3F662B" strokeWidth={1.5} opacity={0.8} />
            </G>

            {/* Wide 44px horizontal-gradient vertical feather (y=516..568) -> 100% seamless dissolve across y=560 */}
            <HorizontalFeatherBands yStart={516} ySolid={558} yBottom={568} fill={`url(#${id("bot-h")})`} />

            {/* Continuous organic white surf-foam wave arcs crossing y=540..620 so shoreline never breaks */}
            <G fill="none" strokeLinecap="round">
              <Path d="M294 536Q268 564 218 614" stroke="#F4F2E3" strokeWidth={10.5} opacity={0.82} />
              <Path d="M298 538Q274 566 226 616" stroke="#FFFFFF" strokeWidth={4.2} opacity={0.6} />
              <Path d="M358 538Q330 568 276 620" stroke="#EEF9F4" strokeWidth={6.5} opacity={0.62} />
              <Path d="M448 538Q420 568 364 622" stroke="#E8FAF5" strokeWidth={6.5} opacity={0.56} />
              <Path d="M554 538Q526 568 470 622" stroke="#DDF8F2" strokeWidth={5.5} opacity={0.48} />
              <Path d="M676 544Q652 572 608 614" stroke="#D7F7F2" strokeWidth={4.5} opacity={0.38} />
            </G>

            {/* Continuous hibiscus leaves & blossom overlapping y=544..612 so the left bush flows seamlessly */}
            <G>
              <Ellipse cx={146} cy={568} rx={36} ry={16} transform="rotate(-18 146 568)" fill="#6B9C49" stroke="#2D4E22" strokeWidth={1.5} />
              <Ellipse cx={94} cy={584} rx={48} ry={22} transform="rotate(-20 94 584)" fill="#5B8F41" stroke="#2D4E22" strokeWidth={1.5} />
              <Ellipse cx={26} cy={574} rx={44} ry={18} transform="rotate(-10 26 574)" fill="#4A7C38" stroke="#2D4E22" strokeWidth={1.5} />
              <G transform="translate(76 588)" stroke="#6C342B" strokeWidth={1.4}>
                <Circle cx={-12} cy={-8} r={14} fill="#DF7358" />
                <Circle cx={12} cy={-8} r={14} fill="#E47E60" />
                <Circle cx={-10} cy={12} r={13} fill="#D96B52" />
                <Circle cx={11} cy={11} r={13} fill="#E27A5E" />
                <Circle cx={0} cy={1} r={5.8} fill="#F8DF8E" stroke="none" />
              </G>
            </G>
          </>
        )}
      </Svg>
    </View>
  );
});
