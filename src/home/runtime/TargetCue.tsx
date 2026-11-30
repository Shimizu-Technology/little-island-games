import React from "react";
import Svg, { Circle, Path } from "react-native-svg";
import { Text, View } from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import type { Target } from "../scene/types";
import type { Interaction } from "./useInteraction";
/** Reads the shared resting state (HM-13): it changes when the proposal's target changes, not per frame. */
function useCueStyle(target: Target, interaction: Interaction) {
  const { restingFlags } = interaction;
  return useAnimatedStyle(() => ({ opacity: restingFlags.value.dragTargets.includes(target.id) ? 1 : 0 }));
}
/** A floor seat lights up under whoever is about to sit, with a small seated figure beside it. Painted just above the rug. */
export function SeatRimCue({ target, interaction }: { target: Target; interaction: Interaction }) {
  const style = useCueStyle(target, interaction), rim = target.rim!;
  return (
    <Animated.View testID="seat-rim" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none"
      style={[{ position: "absolute", left: rim.left, top: rim.top, width: rim.width, height: rim.height }, style]}>
      <View style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0, borderRadius: rim.height, borderWidth: 6, borderColor: "#78B693", backgroundColor: "#E8F7C855" }} />
      <View testID="seat-rim-figure" style={{ position: "absolute", right: -12, top: -34, width: 56, height: 56, borderRadius: 28, backgroundColor: "#FFF8E9", borderWidth: 3, borderColor: "#78B693" }}>
        <View style={{ position: "absolute", left: 21, top: 8, width: 13, height: 13, borderRadius: 7, backgroundColor: "#477D60" }} />
        <View style={{ position: "absolute", left: 18, top: 21, width: 8, height: 18, borderRadius: 4, backgroundColor: "#477D60" }} />
        <View style={{ position: "absolute", left: 18, top: 33, width: 22, height: 7, borderRadius: 4, backgroundColor: "#477D60" }} />
      </View>
    </Animated.View>
  );
}
/** Rounded, pictorial contact cue. It has no input or collision geometry. */
export function TargetCue({ target, interaction, ownerName }: { target: Target; interaction: Interaction; ownerName?: string }) {
  const style = useCueStyle(target, interaction);
  if (target.trash) return null;
  if (target.kind === "floaty") return <Animated.View testID="floaty-landing-cue" pointerEvents="none" accessible={false}
    style={[{ position: "absolute", left: target.core.left - 8, top: target.core.top + target.core.height * .62,
      width: target.core.width + 16, height: 34, borderRadius: 40, borderWidth: 4, borderColor: "#F59FBC", backgroundColor: "#FFDBEA66" }, style]}/>;
  if (target.kind === "mouth") return <Animated.View testID="mouth-target-halo" pointerEvents="none"
    accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
    style={[{ position: "absolute", left: (target.face?.x ?? target.contact.x) - (target.face?.headRadius ?? 40) - 34, top: target.contact.y - 15, width: 24, height: 24 }, style]}>
    <Svg width={24} height={24} viewBox="0 0 24 24"><Path d="M8 3Q1 12 8 21M16 3Q23 12 16 21"
      fill="none" stroke="#FFF5CF" strokeWidth={6} strokeLinecap="round"/><Path d="M8 3Q1 12 8 21M16 3Q23 12 16 21"
      fill="none" stroke="#C68A50" strokeWidth={2} strokeLinecap="round"/></Svg>
  </Animated.View>;
  if (target.kind === "hand") return <Animated.View testID="open-hand-preview" pointerEvents="none"
    accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
    style={[{ position: "absolute", left: (target.projectedContact ?? target.contact).x - 16, top: (target.projectedContact ?? target.contact).y - 22, width: 32, height: 40 }, style]}>
    <View style={{ position: "absolute", left: 7, top: 15, width: 22, height: 22, borderRadius: 10,
      borderWidth: 3, borderColor: "#477D60", backgroundColor: "#E8F7C8AA" }} />
    {[0, 1, 2, 3].map(n => <View key={n} style={{ position: "absolute", left: 7 + n * 6, top: n === 0 || n === 3 ? 5 : 0,
      width: 6, height: 23, borderRadius: 4, borderWidth: 2, borderColor: "#477D60", backgroundColor: "#E8F7C8" }} />)}
    <View style={{ position: "absolute", left: 0, top: 20, width: 14, height: 8, borderRadius: 5,
      borderWidth: 2, borderColor: "#477D60", backgroundColor: "#E8F7C8", transform: [{ rotate: "35deg" }] }} />
  </Animated.View>;
  if (target.kind === 'container') return <Animated.View testID="storage-landing-cue" pointerEvents="none"
    accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
    style={[{ position: 'absolute', left: target.core.left, top: target.core.top, width: target.core.width, height: target.core.height, borderRadius: 16, borderWidth: 4, borderColor: target.closed ? '#A66A32' : '#477D60', backgroundColor: target.closed ? '#FFE4A888' : '#E8F7C855', alignItems: 'center', justifyContent: 'center', gap: 6 }, style]}>
    {target.closed ? <Svg width={32} height={32} viewBox="0 0 32 32"><Path d="M5 12H27L24 28H8ZM9 10V5H14V10M18 10V5H23V10" fill="#D7AE74" stroke="#A66A32" strokeWidth={3}/></Svg> : <Svg width={32} height={32} viewBox="0 0 32 32"><Path d="M16 3V23M8 15L16 23L24 15M5 25V29H27V25" fill="none" stroke="#FFF8E9" strokeWidth={7} strokeLinecap="round" strokeLinejoin="round"/><Path d="M16 3V23M8 15L16 23L24 15M5 25V29H27V25" fill="none" stroke="#477D60" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round"/></Svg>}
    {ownerName && (
      <View style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, backgroundColor: '#FFF8E9F2', borderWidth: 2, borderColor: target.closed ? '#A66A32' : '#477D60' }}>
        <Text maxFontSizeMultiplier={1.2} style={{ fontSize: 13, fontWeight: '700', color: target.closed ? '#8A4F1D' : '#284F4B' }}>
          {target.closed ? `${ownerName} full` : `Put in ${ownerName}`}
        </Text>
      </View>
    )}
  </Animated.View>;
  if (target.kind === 'socket') {
    const region = target.rim ?? target.activation ?? target.core ?? { left: target.contact.x - 26, top: target.contact.y - 12, width: 52, height: 24 };
    const active = target.activation ?? target.core ?? region;
    const pose = target.base === 'lie' ? 'M23 25H54M28 25V35M51 25L59 35'
      : target.base === 'bathe' ? 'M31 25V33M12 32Q32 46 54 32M12 24h1m41-5h1'
      : 'M28 25V34H47V44';
    const localX = target.contact.x - (region.left - 5);
    const localY = target.contact.y - (region.top - 5);
    const matLeft = active.left - (region.left - 5);
    const matTop = active.top - (region.top - 5);
    return <Animated.View testID="socket-landing-outline" pointerEvents="none"
      accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={[{ position: 'absolute', left: region.left - 5, top: region.top - 5, width: region.width + 10, height: region.height + 10,
        borderRadius: 22, borderWidth: 5, borderColor: '#F5BF49', backgroundColor: '#FFD66B2B' }, style]}>
      {target.base === 'lie' && (
        <View testID="bed-hover-silhouette" pointerEvents="none" style={{ position: 'absolute', left: matLeft + 6, top: matTop + 6,
          width: Math.max(48, active.width - 12), height: Math.max(26, active.height - 12), borderRadius: 18,
          backgroundColor: '#FFF8E47A', borderWidth: 2, borderColor: '#F5BF4988', alignItems: 'center', justifyContent: 'center' }}>
          <Svg width={Math.min(110, Math.max(54, active.width - 20))} height={32} viewBox="0 0 110 32">
            <Path d="M18 5A9 9 0 1 1 17.99 5Z" fill="#8F6338" opacity={0.34} />
            <Path d="M30 16Q56 8 88 14Q98 16 102 22H28Z" fill="#3C8D84" opacity={0.32} />
          </Svg>
          <View testID="bed-hover-zzz" style={{ position: 'absolute', left: 10, top: -18, paddingHorizontal: 7, paddingVertical: 2,
            borderRadius: 10, backgroundColor: '#FFF8E9EE', borderWidth: 1.5, borderColor: '#E6AB37' }}>
            <Text maxFontSizeMultiplier={1.1} style={{ fontSize: 11, fontWeight: '800', color: '#8A561F', letterSpacing: 0.5 }}>Zzz</Text>
          </View>
        </View>
      )}
      {target.base === 'sit' && (
        <View testID="seat-hover-silhouette" pointerEvents="none" style={{ position: 'absolute', left: localX - 24, top: localY - 34,
          width: 48, height: 42, borderRadius: 20, backgroundColor: '#FFF8E475', borderWidth: 2, borderColor: '#F5BF4988',
          alignItems: 'center', justifyContent: 'center' }}>
          <Svg width={36} height={34} viewBox="0 0 36 34">
            <Path d="M17 3.5A5.5 5.5 0 1 1 16.99 3.5Z" fill="#8F6338" opacity={0.36} />
            <Path d="M12 16H21V24H28V29H12Z" fill="#477D60" opacity={0.34} />
          </Svg>
        </View>
      )}
      <View testID={`hover-pose-${target.base}`} style={{ position: 'absolute', right: 8, top: -58,
        width: 76, height: 62, borderRadius: 22, borderWidth: 3, borderColor: '#E6AB37', backgroundColor: '#FFF5D9', alignItems: 'center', justifyContent: 'center' }}>
        <Svg width={68} height={52} viewBox="0 0 68 52"><Circle cx={target.base === 'lie' ? 14 : target.base === 'bathe' ? 31 : 28} cy={target.base === 'lie' ? 22 : 14} r={6} fill="none" stroke="#9C6528" strokeWidth={5}/><Path d={pose} fill="none" stroke="#9C6528" strokeWidth={5} strokeLinecap="round" strokeLinejoin="round"/></Svg>
      </View>
    </Animated.View>;
  }
  if (target.kind !== "surface") return null;
  return (
    <Animated.View
      testID="table-landing-spot"
      accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={[
        {
          position: "absolute",
          left: target.contact.x - 26,
          top: target.contact.y - 12,
          width: 52,
          height: 24,
          borderRadius: 30,
          borderWidth: 2.5,
          borderColor: "#78B693",
          backgroundColor: "#72503D33",
          alignItems: "center",
          justifyContent: "center",
        },
        style,
      ]}
    >
      <View
        style={{
          width: 30,
          height: 10,
          borderRadius: 12,
          backgroundColor: "#477D6055",
        }}
      />
    </Animated.View>
  );
}
