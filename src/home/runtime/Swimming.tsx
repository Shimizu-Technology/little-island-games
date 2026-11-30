import React, { memo } from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { HomeMotionContext } from './HomeMotionContext';

/**
 * Layered animated SVG lagoon water collar, seafoam wave crest, concentric ripples,
 * and waterline-only splash droplets; gated by HomeMotionContext and Reduce Motion.
 */
export const WaterRipples = memo(function WaterRipples({
  slot,
  width,
  height,
  reduced,
  live,
  buoyant,
  surface,
}: {
  slot: number;
  width: number;
  height: number;
  reduced: boolean;
  live: boolean;
  buoyant: boolean;
  surface?: number;
}) {
  const motionLive = React.useContext(HomeMotionContext);
  const animating = motionLive && live && !reduced;
  const pulse = useSharedValue(0);
  React.useEffect(() => {
    if (!animating) {
      cancelAnimation(pulse);
      pulse.set(0);
      return;
    }
    pulse.set(withRepeat(withTiming(1, { duration: 1500, easing: Easing.inOut(Easing.sin) }), -1, true));
    return () => {
      cancelAnimation(pulse);
      pulse.set(0);
    };
  }, [pulse, animating]);

  const outer = useAnimatedStyle(() => ({
    opacity: animating ? 0.8 - pulse.value * 0.42 : 0.65,
    transform: [
      { scaleX: animating ? 0.9 + pulse.value * 0.24 : 1 },
      { scaleY: animating ? 0.88 + pulse.value * 0.18 : 1 },
    ],
  }));

  const inner = useAnimatedStyle(() => ({
    opacity: animating ? 0.42 + pulse.value * 0.48 : 0.78,
    transform: [
      { scaleX: animating ? 1.08 - pulse.value * 0.16 : 1 },
      { scaleY: animating ? 1.06 - pulse.value * 0.12 : 1 },
    ],
  }));

  const waveCollar = useAnimatedStyle(() => ({
    transform: [
      { translateX: animating ? (pulse.value - 0.5) * 6 : 0 },
      { translateY: animating ? (0.5 - pulse.value) * 2.2 : 0 },
    ],
  }));

  const kicks = useAnimatedStyle(() => ({
    opacity: animating ? 0.42 + pulse.value * 0.54 : 0.6,
    transform: [
      { translateY: animating ? -pulse.value * 4.5 : 0 },
      { scale: animating ? 0.88 + pulse.value * 0.22 : 1 },
    ],
  }));

  const ringW = Math.max(88, width * (buoyant ? 1.28 : 1.08));
  const collarH = Math.max(30, Math.min(42, height * 0.22));
  const surfaceY = surface ?? height * (buoyant ? 0.69 : 0.83);
  const top = surfaceY - collarH * 0.44;
  const splashW = ringW + 26;
  const splashH = 22;

  return (
    <View
      testID={`water-ripples-${slot}`}
      pointerEvents="none"
      accessible={false}
      style={{
        position: 'absolute',
        left: (width - ringW) / 2,
        top,
        width: ringW,
        height: collarH,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {/* Expanding outer lagoon ripple ring */}
      <Animated.View style={[{ position: 'absolute', width: ringW, height: collarH }, outer]}>
        <Svg width={ringW} height={collarH} viewBox="0 0 120 40" accessible={false}>
          <Path
            d="M 5 20 A 55 15 0 1 0 115 20 A 55 15 0 1 0 5 20 Z"
            fill="rgba(56, 196, 206, 0.24)"
            stroke="#82F0EE"
            strokeWidth={2.2}
          />
        </Svg>
      </Animated.View>

      {/* Staggered inner pearlescent ripple ring */}
      <Animated.View style={[{ position: 'absolute', width: ringW, height: collarH }, inner]}>
        <Svg width={ringW} height={collarH} viewBox="0 0 120 40" accessible={false}>
          <Path
            d="M 18 20 A 42 10.5 0 1 0 102 20 A 42 10.5 0 1 0 18 20 Z"
            fill="none"
            stroke="#E8FFFF"
            strokeWidth={1.8}
          />
        </Svg>
      </Animated.View>

      {/* Sculpted wavy turquoise water collar + scalloped white seafoam wave crest softening the clip seam */}
      <Animated.View
        testID={`water-collar-${slot}`}
        style={[{ position: 'absolute', width: ringW, height: collarH }, waveCollar]}
      >
        <Svg width={ringW} height={collarH} viewBox="0 0 120 40" accessible={false}>
          <Path
            d="M 6 17 Q 20 11 35 16 T 65 15.5 T 95 15.5 Q 105 13 114 17 C 111 28 92 36 60 36 C 28 36 9 28 6 17 Z"
            fill="rgba(48, 184, 196, 0.56)"
          />
          <Path
            d="M 12 18.5 Q 27 14 44 17.5 T 78 17 T 108 18.5 C 102 25 84 29.5 60 29.5 C 36 29.5 18 25 12 18.5 Z"
            fill="rgba(122, 234, 236, 0.44)"
          />
          <Path
            d="M 10 17 Q 22 11.5 36 16 T 62 15.5 T 88 15.5 Q 100 13 110 17"
            fill="none"
            stroke="#F4FFFF"
            strokeWidth={3.4}
            strokeLinecap="round"
          />
          <Path
            d="M 22 22.5 Q 38 19.5 56 22.5 T 96 22"
            fill="none"
            stroke="#D6FFFF"
            strokeWidth={2}
            strokeLinecap="round"
          />
        </Svg>
      </Animated.View>

      {/* Waterline-only side splash droplets & foam spray (strictly at the sides, never over the face) */}
      <Animated.View
        testID={`swim-kicks-${slot}`}
        style={[
          {
            position: 'absolute',
            left: -13,
            top: collarH * 0.14,
            width: splashW,
            height: splashH,
          },
          kicks,
        ]}
      >
        <Svg width={splashW} height={splashH} viewBox="0 0 146 24" accessible={false}>
          {/* Left side waterline droplets & spray arc */}
          <Path
            d="M 8 15 C 6 11 9 7 11 10 C 13 13 10 17 8 15 Z"
            fill="#E8FFFF"
          />
          <Path
            d="M 16 11 C 15 8 18 6 19.5 8.5 C 20.5 10.5 17.5 13 16 11 Z"
            fill="#BFFBFF"
          />
          <Path
            d="M 12 19 Q 19 14 27 18"
            fill="none"
            stroke="#F2FFFF"
            strokeWidth={2.2}
            strokeLinecap="round"
          />
          {/* Right side waterline droplets & spray arc */}
          <Path
            d="M 138 15 C 140 11 137 7 135 10 C 133 13 136 17 138 15 Z"
            fill="#E8FFFF"
          />
          <Path
            d="M 130 11 C 131 8 128 6 126.5 8.5 C 125.5 10.5 128.5 13 130 11 Z"
            fill="#BFFBFF"
          />
          <Path
            d="M 134 19 Q 127 14 119 18"
            fill="none"
            stroke="#F2FFFF"
            strokeWidth={2.2}
            strokeLinecap="round"
          />
        </Svg>
      </Animated.View>
    </View>
  );
});

/** Drives the gentle swimming bob loop only for mounted swimming characters, gated by HomeMotionContext so resting furniture never re-renders on overview/room changes. */
export const SwimBobDriver = memo(function SwimBobDriver({
  live,
  reduced,
  swimBob,
}: {
  live: boolean;
  reduced: boolean;
  swimBob: SharedValue<number>;
}) {
  const motionLive = React.useContext(HomeMotionContext);
  const animating = motionLive && live && !reduced;
  React.useEffect(() => {
    if (!animating) {
      cancelAnimation(swimBob);
      swimBob.set(0);
      return;
    }
    swimBob.set(withRepeat(withTiming(1, { duration: 1400, easing: Easing.inOut(Easing.sin) }), -1, true));
    return () => {
      cancelAnimation(swimBob);
      swimBob.set(0);
    };
  }, [animating, swimBob]);
  return null;
});

/** Translucent animated underwater kicking legs refracted below the wave crest (no extra timers; driven by swimBob). */
export const UnderwaterLegs = memo(function UnderwaterLegs({
  slot,
  width,
  surface,
  swimBob,
  reduced = false,
  live = true,
}: {
  slot: number;
  width: number;
  surface: number;
  swimBob?: SharedValue<number>;
  reduced?: boolean;
  live?: boolean;
}) {
  const motionLive = React.useContext(HomeMotionContext);
  const animating = motionLive && live && !reduced && !!swimBob;
  const leftKick = useAnimatedStyle(() => {
    const k = animating && swimBob ? swimBob.value : 0.35;
    return {
      transform: [{ translateY: k * 3.5 }, { rotate: `${14 - k * 24}deg` }],
    };
  });
  const rightKick = useAnimatedStyle(() => {
    const k = animating && swimBob ? swimBob.value : 0.35;
    return {
      transform: [{ translateY: (1 - k) * 3.5 }, { rotate: `${-14 + k * 24}deg` }],
    };
  });
  const boxW = Math.max(44, width * 0.44);
  const legW = boxW * 0.44;
  return (
    <View
      testID={`water-submerged-${slot}`}
      pointerEvents="none"
      accessible={false}
      style={{
        position: 'absolute',
        top: surface + 2,
        left: (width - boxW) / 2,
        width: boxW,
        height: 38,
        overflow: 'hidden',
      }}
    >
      <Animated.View
        style={[
          {
            position: 'absolute',
            left: boxW * 0.08,
            top: -4,
            width: legW,
            height: 36,
            transformOrigin: '50% 0%',
          },
          leftKick,
        ]}
      >
        <Svg width={legW} height={36} viewBox="0 0 24 36" accessible={false}>
          <Path
            d="M 8 2 C 7 12 6 22 6 28 C 6 32 10 34 15 33 C 18 32.5 19 29 17 26 C 16 20 16 11 16 2 Z"
            fill="rgba(22, 122, 140, 0.28)"
          />
          <Path
            d="M 10 6 Q 11 16 10 25"
            fill="none"
            stroke="rgba(166, 246, 246, 0.26)"
            strokeWidth={2}
            strokeLinecap="round"
          />
        </Svg>
      </Animated.View>
      <Animated.View
        style={[
          {
            position: 'absolute',
            right: boxW * 0.08,
            top: -4,
            width: legW,
            height: 36,
            transformOrigin: '50% 0%',
          },
          rightKick,
        ]}
      >
        <Svg width={legW} height={36} viewBox="0 0 24 36" accessible={false}>
          <Path
            d="M 8 2 C 8 11 8 20 7 26 C 5 29 6 32.5 9 33 C 14 34 18 32 18 28 C 18 22 17 12 16 2 Z"
            fill="rgba(22, 122, 140, 0.24)"
          />
          <Path
            d="M 14 6 Q 13 16 14 25"
            fill="none"
            stroke="rgba(166, 246, 246, 0.22)"
            strokeWidth={2}
            strokeLinecap="round"
          />
        </Svg>
      </Animated.View>
    </View>
  );
});
