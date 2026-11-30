import React from "react";
import { View } from "react-native";
import * as RNSvg from "react-native-svg";
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, Rect, Stop, type MaskProps } from "react-native-svg";
import type { Atmosphere } from "../atmosphere";
import type { GuamPlaceId } from "../locations";

/** Runtime SVG Mask (present on iOS, Android, and Web; gracefully optional for minimal test mocks). */
const SvgMask: React.ComponentType<MaskProps> | undefined = (() => {
  try {
    return "Mask" in RNSvg ? ((RNSvg as Record<string, unknown>).Mask as React.ComponentType<MaskProps>) : undefined;
  } catch {
    return undefined;
  }
})();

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
 * Shared Cocos Island shoreline geometry used identically in BOTH OutdoorBackdrop (y >= 556) and
 * the monotonically masked dissolve in OutdoorEdgeBlend (y = 514..562). Sharing the exact same
 * paths and gradient stops guarantees pixel-for-pixel continuity where the mask reaches opacity 1.
 */
function CocosShorelineLayers({
  id,
  includeLowerDetails = false,
}: {
  id: (name: string) => string;
  includeLowerDetails?: boolean;
}) {
  return (
    <G>
      {/* Continuous horizontal lagoon/sand base */}
      <Rect x={-600} y={512} width={2000} height={1248} fill={`url(#${id("cocos-bot-h")})`} />
      {includeLowerDetails && (
        <Rect x={-600} y={558} width={2000} height={1202} fill={`url(#${id("cocos-lagoon-depth")})`} />
      )}

      {/* Diagonal shallow sandy-turquoise sweep continuing seamlessly across y = 514..560..1100 */}
      <Path
        d="M-600 512L488 512Q398 632 232 782Q62 928 -210 1055L-600 1110Z"
        fill={`url(#${id("cocos-shallows-diag")})`}
      />

      {/* Diagonal golden beach sand sweep continuing seamlessly across y = 514..560..980 */}
      <Path
        d="M-600 512L292 512Q208 624 84 734Q-52 848 -245 940L-600 980Z"
        fill={`url(#${id("cocos-sand-diag")})`}
      />

      {/* Soft organic white surf-foam arcs flowing diagonally without interruption across y = 514..560..970 */}
      <G fill="none" strokeLinecap="round">
        <Path d="M312 512Q248 594 128 696T-150 868" stroke="#F4F2E3" strokeWidth={10.5} opacity={0.8} />
        <Path d="M318 512Q256 596 138 700T-135 876" stroke="#FFFFFF" strokeWidth={4.2} opacity={0.56} />
        <Path d="M376 512Q302 606 172 720T-110 906" stroke="#ECF9F3" strokeWidth={6.5} opacity={0.56} />
        <Path d="M466 512Q384 618 246 746T-45 948" stroke="#E8FAF5" strokeWidth={6.2} opacity={0.5} />
        <Path d="M572 512Q486 626 350 762T65 978" stroke="#DDF8F2" strokeWidth={5.2} opacity={0.44} />
        <Path d="M694 516Q624 606 508 712" stroke="#D7F7F2" strokeWidth={4.4} opacity={0.36} />
      </G>

      {includeLowerDetails && (
        <G fill="none" stroke="#E0FBF7" strokeLinecap="round">
          <Path d="M505 636Q558 624 612 638" strokeWidth={4} opacity={0.42} />
          <Path d="M645 676Q698 664 750 676" strokeWidth={3.8} opacity={0.36} />
          <Path d="M425 740Q486 726 548 740" strokeWidth={4} opacity={0.38} />
          <Path d="M590 798Q660 784 726 800" strokeWidth={4} opacity={0.34} />
          <Path d="M340 862Q412 846 485 862" strokeWidth={3.8} opacity={0.32} />
          <Path d="M535 924Q612 908 688 926" strokeWidth={3.8} opacity={0.28} />
        </G>
      )}

      {/* Lower-left tropical hibiscus foliage bush sweeping organically from y=532 across y=560 into foreground */}
      <G>
        <Path
          d="M-600 526L186 536Q176 606 112 658Q40 712 -64 736L-600 780Z"
          fill="#3E6B30"
        />
        <Ellipse cx={146} cy={566} rx={38} ry={17} transform="rotate(-18 146 566)" fill="#6B9C49" stroke="#2D4E22" strokeWidth={1.5} />
        <Ellipse cx={94} cy={584} rx={50} ry={23} transform="rotate(-20 94 584)" fill="#5B8F41" stroke="#2D4E22" strokeWidth={1.5} />
        <Ellipse cx={26} cy={574} rx={46} ry={19} transform="rotate(-10 26 574)" fill="#4A7C38" stroke="#2D4E22" strokeWidth={1.5} />
        <Ellipse cx={18} cy={614} rx={64} ry={30} transform="rotate(-14 18 614)" fill="#4E803A" stroke="#2D4E22" strokeWidth={1.6} />
        <Ellipse cx={-56} cy={656} rx={82} ry={38} transform="rotate(-10 -56 656)" fill="#355B29" />
        <G transform="translate(76 588)" stroke="#6C342B" strokeWidth={1.4}>
          <Circle cx={-12} cy={-8} r={14} fill="#DF7358" />
          <Circle cx={12} cy={-8} r={14} fill="#E47E60" />
          <Circle cx={-10} cy={12} r={13} fill="#D96B52" />
          <Circle cx={11} cy={11} r={13} fill="#E27A5E" />
          <Circle cx={0} cy={1} r={5.8} fill="#F8DF8E" stroke="none" />
        </G>
        <G transform="translate(18 650) scale(0.86)" stroke="#753953" strokeWidth={1.4}>
          <Circle cx={-11} cy={-7} r={13} fill="#E889A2" />
          <Circle cx={11} cy={-7} r={13} fill="#EE96AD" />
          <Circle cx={-9} cy={11} r={12} fill="#DE7B95" />
          <Circle cx={10} cy={10} r={12} fill="#E787A0" />
          <Circle cx={0} cy={1} r={5.5} fill="#FAE296" stroke="none" />
        </G>
      </G>
    </G>
  );
}

/** Shared gradient definitions for Cocos Island shoreline so OutdoorBackdrop and OutdoorEdgeBlend match identically. */
function CocosShorelineDefs({ id }: { id: (name: string) => string }) {
  return (
    <>
      {/* userSpaceOnUse guarantees identical horizontal color stops regardless of Rect/View width */}
      <LinearGradient id={id("cocos-bot-h")} x1="-600" y1="0" x2="1400" y2="0" gradientUnits="userSpaceOnUse">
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
      <LinearGradient id={id("cocos-lagoon-depth")} x1="0" y1="558" x2="0" y2="1760" gradientUnits="userSpaceOnUse">
        <Stop offset="0" stopColor="#5AAAB0" stopOpacity={0} />
        <Stop offset="0.06" stopColor="#5AAAB0" stopOpacity={0} />
        <Stop offset="0.45" stopColor="#58AEB4" stopOpacity={0.28} />
        <Stop offset="1" stopColor="#428B96" stopOpacity={0.5} />
      </LinearGradient>
      <LinearGradient id={id("cocos-sand-diag")} x1="0" y1="512" x2="0" y2="980" gradientUnits="userSpaceOnUse">
        <Stop offset="0" stopColor="#EDCB97" />
        <Stop offset="0.52" stopColor="#E4BD84" />
        <Stop offset="1" stopColor="#D4A468" />
      </LinearGradient>
      <LinearGradient id={id("cocos-shallows-diag")} x1="0" y1="512" x2="0" y2="1110" gradientUnits="userSpaceOnUse">
        <Stop offset="0" stopColor="#DCE6CC" stopOpacity={0.85} />
        <Stop offset="0.38" stopColor="#C3EDE4" stopOpacity={0.62} />
        <Stop offset="1" stopColor="#75C8C6" stopOpacity={0.14} />
      </LinearGradient>
    </>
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
              {/* Exact horizontal bottom-row sand palette in room userSpaceOnUse (-600..1400) */}
              <LinearGradient id={id("sand-h")} x1="-600" y1="0" x2="1400" y2="0" gradientUnits="userSpaceOnUse">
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
              <LinearGradient id={id("sand-depth")} x1="0" y1="556" x2="0" y2="1760" gradientUnits="userSpaceOnUse">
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
              <CocosShorelineDefs id={id} />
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

            {/* Identical shared shoreline/hibiscus/surf geometry below y=560 (zero step where edge mask ends) */}
            <CocosShorelineLayers id={id} includeLowerDetails />
          </>
        )}
      </Svg>
    </View>
  );
});

/**
 * Monotonic smooth SVG <Mask> dissolves and continuous contour bridges laid over the 800×560
 * painting perimeter (under AtmosphereLighting and actors) so palm crowns, clouds, beach sand,
 * plaza tiles, surf foam, and hibiscus foliage flow seamlessly across y = 0 and y = 560 with zero
 * horizontal stripe or rectangular seam.
 */
export const OutdoorEdgeBlend = React.memo(function OutdoorEdgeBlend({ place }: { place: GuamPlaceId }) {
  const uid = React.useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const id = (name: string) => `${uid}-edge-${place}-${name}`;

  return (
    <View
      testID={`outdoor-edge-blend-${place}`}
      pointerEvents="none"
      accessible={false}
      style={{ position: "absolute", left: -4, top: -96, width: 808, height: 660 }}
    >
      <Svg width="100%" height="100%" viewBox="-4 -96 808 660" accessible={false}>
        {place === "tumon-beach" && (
          <>
            <Defs>
              <LinearGradient id={id("top")} x1="0" y1="-4" x2="0" y2="14" gradientUnits="userSpaceOnUse">
                <Stop offset="0" stopColor="#76D9F7" stopOpacity={1} />
                <Stop offset="0.24" stopColor="#76D9F7" stopOpacity={1} />
                <Stop offset="0.56" stopColor="#76D9F7" stopOpacity={0.55} />
                <Stop offset="1" stopColor="#76D9F7" stopOpacity={0} />
              </LinearGradient>
              {/* Exact same horizontal sand palette as OutdoorBackdrop in room userSpaceOnUse */}
              <LinearGradient id={id("sand-h")} x1="-600" y1="0" x2="1400" y2="0" gradientUnits="userSpaceOnUse">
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
              <LinearGradient id={id("sand-mask-grad")} x1="0" y1="516" x2="0" y2="562" gradientUnits="userSpaceOnUse">
                <Stop offset="0" stopColor="#000000" />
                <Stop offset="0.32" stopColor="#3D3D3D" />
                <Stop offset="0.68" stopColor="#C4C4C4" />
                <Stop offset="0.93" stopColor="#FFFFFF" />
                <Stop offset="1" stopColor="#FFFFFF" />
              </LinearGradient>
              <LinearGradient id={id("sand-fallback")} x1="0" y1="516" x2="0" y2="562" gradientUnits="userSpaceOnUse">
                <Stop offset="0" stopColor="#F1D099" stopOpacity={0} />
                <Stop offset="0.93" stopColor="#F1D099" stopOpacity={1} />
                <Stop offset="1" stopColor="#F1D099" stopOpacity={1} />
              </LinearGradient>
              <LinearGradient id={id("cloud-mask-grad")} x1="0" y1="-34" x2="0" y2="10" gradientUnits="userSpaceOnUse">
                <Stop offset="0" stopColor="#FFFFFF" />
                <Stop offset="0.76" stopColor="#FFFFFF" />
                <Stop offset="0.9" stopColor="#888888" />
                <Stop offset="1" stopColor="#000000" />
              </LinearGradient>
              <LinearGradient id={id("palm-mask-grad")} x1="0" y1="4" x2="0" y2="26" gradientUnits="userSpaceOnUse">
                <Stop offset="0" stopColor="#FFFFFF" />
                <Stop offset="0.45" stopColor="#A6A6A6" />
                <Stop offset="0.82" stopColor="#333333" />
                <Stop offset="1" stopColor="#000000" />
              </LinearGradient>
              {SvgMask && (
                <>
                  <SvgMask id={id("sand-mask")} x={-4} y={516} width={808} height={46} maskUnits="userSpaceOnUse">
                    <Rect x={-4} y={516} width={808} height={46} fill={`url(#${id("sand-mask-grad")})`} />
                  </SvgMask>
                  <SvgMask id={id("cloud-mask")} x={586} y={-34} width={112} height={44} maskUnits="userSpaceOnUse">
                    <Rect x={586} y={-34} width={112} height={44} fill={`url(#${id("cloud-mask-grad")})`} />
                  </SvgMask>
                  <SvgMask id={id("palm-mask")} x={-100} y={-80} width={1000} height={108} maskUnits="userSpaceOnUse">
                    <Rect x={-100} y={-80} width={1000} height={84} fill="#FFFFFF" />
                    <Rect x={-100} y={4} width={1000} height={24} fill={`url(#${id("palm-mask-grad")})`} />
                  </SvgMask>
                </>
              )}
            </Defs>

            {/* Continuous sky feather across top edge behind palm fronds (softens any clipped y=0 raster leaf stubs) */}
            <Rect x={-4} y={-4} width={600} height={18} fill={`url(#${id("top")})`} />
            <Rect x={686} y={-4} width={118} height={18} fill={`url(#${id("top")})`} />

            {/* Smoothly dissolved top-right cloud bridge (monotonic fade into painted cloud below y=0) */}
            <G mask={SvgMask ? `url(#${id("cloud-mask")})` : undefined}>
              <Path
                d="M596 10C593 -10 608 -20 623 -17C635 -32 661 -31 673 -15C686 -15 691 -4 686 10Z"
                fill="#FCF2D7"
              />
              <Path
                d="M596 1C595 -10 608 -20 623 -17C635 -32 661 -31 673 -15C685 -15 690 -5 688 1"
                fill="none"
                stroke="#C9AA83"
                strokeWidth={1.6}
                opacity={0.45}
              />
            </G>

            {/* Tapered palm frond overlaps monotonically dissolved into painted top corner crowns (zero flat bottom cuts) */}
            <G
              mask={SvgMask ? `url(#${id("palm-mask")})` : undefined}
              stroke="#3B5427"
              strokeWidth={1.7}
              strokeLinejoin="round"
            >
              <Path d="M4 34C-10 -8 -44 -38 -92 -42C-48 -20 -12 4 4 34Z" fill="#5D8E46" />
              <Path d="M22 36C14 -16 -10 -54 -48 -68C-10 -38 10 -4 22 36Z" fill="#72A351" />
              <Path d="M36 34C42 -8 34 -36 16 -54C30 -24 42 4 36 34Z" fill="#84B558" />
              <Path d="M4 30C-12 -6 -40 -28 -76 -36" fill="none" stroke="#476630" strokeWidth={1.5} opacity={0.8} />
              <Path d="M20 32C10 -14 -10 -42 -40 -58" fill="none" stroke="#476630" strokeWidth={1.5} opacity={0.8} />
              <Path d="M796 34C810 -8 844 -38 892 -42C848 -20 812 4 796 34Z" fill="#5D8E46" />
              <Path d="M778 36C786 -16 810 -54 848 -68C810 -38 790 -4 778 36Z" fill="#72A351" />
              <Path d="M764 34C758 -8 766 -36 784 -54C770 -24 758 4 764 34Z" fill="#84B558" />
              <Path d="M796 30C812 -6 840 -28 876 -36" fill="none" stroke="#476630" strokeWidth={1.5} opacity={0.8} />
              <Path d="M780 32C790 -14 810 -42 840 -58" fill="none" stroke="#476630" strokeWidth={1.5} opacity={0.8} />
            </G>

            {/* True monotonic smooth GPU mask dissolve (y=516..562) -> pixel-identical to OutdoorBackdrop at y=560 */}
            {SvgMask ? (
              <Rect x={-4} y={516} width={808} height={46} fill={`url(#${id("sand-h")})`} mask={`url(#${id("sand-mask")})`} />
            ) : (
              <Rect x={-4} y={516} width={808} height={46} fill={`url(#${id("sand-fallback")})`} />
            )}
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
            <Rect x={-4} y={538} width={808} height={24} fill={`url(#${id("bot")})`} />
            {/* Bridge the painted terracotta grout lines smoothly over the bottom feather */}
            {CHAMORRO_GROUT_X_550.filter((x) => x >= 0 && x <= 800).map((x550) => (
              <Path
                key={x550}
                d={`M${chamorroGroutX(x550, 546)} 546L${chamorroGroutX(x550, 562)} 562`}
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
              <LinearGradient id={id("top")} x1="0" y1="-4" x2="0" y2="14" gradientUnits="userSpaceOnUse">
                <Stop offset="0" stopColor="#65CAEC" stopOpacity={1} />
                <Stop offset="0.24" stopColor="#65CAEC" stopOpacity={1} />
                <Stop offset="0.56" stopColor="#65CAEC" stopOpacity={0.55} />
                <Stop offset="1" stopColor="#65CAEC" stopOpacity={0} />
              </LinearGradient>
              {/* Soft painterly cloud colors matching cocos-island.webp top-right cloud (no dark outline) */}
              <LinearGradient id={id("cocos-cloud-fill")} x1="0" y1="-38" x2="0" y2="24" gradientUnits="userSpaceOnUse">
                <Stop offset="0" stopColor="#FDFAE4" />
                <Stop offset="0.58" stopColor="#FAF3D8" />
                <Stop offset="1" stopColor="#F5E6C9" />
              </LinearGradient>
              <LinearGradient id={id("cocos-cloud-mask-grad")} x1="0" y1="-42" x2="0" y2="24" gradientUnits="userSpaceOnUse">
                <Stop offset="0" stopColor="#FFFFFF" />
                <Stop offset="0.62" stopColor="#FFFFFF" />
                <Stop offset="0.8" stopColor="#A6A6A6" />
                <Stop offset="1" stopColor="#000000" />
              </LinearGradient>
              {/* Monotonic smooth vertical dissolve for shared shoreline/foliage/surf layers (y=514..562) */}
              <LinearGradient id={id("cocos-bot-mask-grad")} x1="0" y1="514" x2="0" y2="562" gradientUnits="userSpaceOnUse">
                <Stop offset="0" stopColor="#000000" />
                <Stop offset="0.3" stopColor="#3B3B3B" />
                <Stop offset="0.65" stopColor="#B8B8B8" />
                <Stop offset="0.92" stopColor="#FFFFFF" />
                <Stop offset="1" stopColor="#FFFFFF" />
              </LinearGradient>
              <LinearGradient id={id("cocos-bot-fallback")} x1="0" y1="514" x2="0" y2="562" gradientUnits="userSpaceOnUse">
                <Stop offset="0" stopColor="#A6E2D6" stopOpacity={0} />
                <Stop offset="0.92" stopColor="#A6E2D6" stopOpacity={1} />
                <Stop offset="1" stopColor="#A6E2D6" stopOpacity={1} />
              </LinearGradient>
              <LinearGradient id={id("cocos-palm-mask-grad")} x1="0" y1="5" x2="0" y2="30" gradientUnits="userSpaceOnUse">
                <Stop offset="0" stopColor="#FFFFFF" />
                <Stop offset="0.45" stopColor="#A6A6A6" />
                <Stop offset="0.82" stopColor="#333333" />
                <Stop offset="1" stopColor="#000000" />
              </LinearGradient>
              <CocosShorelineDefs id={id} />
              {SvgMask && (
                <>
                  <SvgMask id={id("cocos-bot-mask")} x={-4} y={514} width={808} height={48} maskUnits="userSpaceOnUse">
                    <Rect x={-4} y={514} width={808} height={48} fill={`url(#${id("cocos-bot-mask-grad")})`} />
                  </SvgMask>
                  <SvgMask id={id("cocos-cloud-mask")} x={578} y={-42} width={182} height={66} maskUnits="userSpaceOnUse">
                    <Rect x={578} y={-42} width={182} height={66} fill={`url(#${id("cocos-cloud-mask-grad")})`} />
                  </SvgMask>
                  <SvgMask id={id("cocos-palm-mask")} x={-110} y={-90} width={320} height={122} maskUnits="userSpaceOnUse">
                    <Rect x={-110} y={-90} width={320} height={95} fill="#FFFFFF" />
                    <Rect x={-110} y={5} width={320} height={27} fill={`url(#${id("cocos-palm-mask-grad")})`} />
                  </SvgMask>
                </>
              )}
            </Defs>

            {/* Continuous cyan sky feather across top edge behind palm fronds (eliminates clipped y=0 raster leaf cuts) */}
            <Rect x={-4} y={-4} width={592} height={18} fill={`url(#${id("top")})`} />
            <Rect x={750} y={-4} width={54} height={18} fill={`url(#${id("top")})`} />

            {/* Soft painterly top-right cloud bridge dissolved smoothly over y=0..24 (zero horizontal splice) */}
            <G mask={SvgMask ? `url(#${id("cocos-cloud-mask")})` : undefined}>
              <Path
                d="M584 24C584 0 598 -18 626 -18C644 -39 692 -41 716 -19C738 -20 756 -4 752 24Z"
                fill={`url(#${id("cocos-cloud-fill")})`}
              />
            </G>

            {/* Tapered palm fronds converging toward painted crown center (84, 64), monotonically dissolved across y=5..30 */}
            <G
              mask={SvgMask ? `url(#${id("cocos-palm-mask")})` : undefined}
              stroke="#335323"
              strokeWidth={1.6}
              strokeLinejoin="round"
            >
              <Path d="M68 46C30 4 -24 -40 -96 -38C-36 -20 22 6 68 46Z" fill="#4B7E3A" />
              <Path d="M78 48C50 -14 10 -64 -54 -78C4 -48 48 -6 78 48Z" fill="#5D9246" />
              <Path d="M80 48C64 0 42 -36 14 -54C44 -24 70 8 80 48Z" fill="#689D4B" />
              <Path d="M86 48C80 -18 102 -62 142 -78C118 -40 100 2 86 48Z" fill="#6BA04E" />
              <Path d="M96 46C116 -12 148 -42 190 -48C156 -24 124 8 96 46Z" fill="#82B052" />
              <Path d="M64 42C28 0 -22 -34 -74 -35" fill="none" stroke="#3D642B" strokeWidth={1.4} opacity={0.8} />
              <Path d="M76 44C50 -14 12 -52 -38 -68" fill="none" stroke="#3D642B" strokeWidth={1.4} opacity={0.8} />
              <Path d="M88 44C94 -16 110 -48 134 -66" fill="none" stroke="#3D642B" strokeWidth={1.4} opacity={0.8} />
              <Path d="M98 42C118 -8 148 -32 176 -40" fill="none" stroke="#3D642B" strokeWidth={1.4} opacity={0.8} />
            </G>

            {/* True monotonic smooth GPU mask dissolve into IDENTICAL CocosShorelineLayers (zero stripe or step at y=560) */}
            {SvgMask ? (
              <G mask={`url(#${id("cocos-bot-mask")})`}>
                <CocosShorelineLayers id={id} />
              </G>
            ) : (
              <Rect x={-4} y={514} width={808} height={48} fill={`url(#${id("cocos-bot-fallback")})`} />
            )}
          </>
        )}
      </Svg>
    </View>
  );
});
