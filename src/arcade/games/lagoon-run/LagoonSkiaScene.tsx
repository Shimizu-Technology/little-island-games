import React, { memo, useCallback, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';
import type { Atmosphere } from '../../../atmosphere/palette';
import { GameCanvas } from '../../../gamekit/GameCanvas';
import type { Draw2D } from '../../../gamekit/draw2d';
import type { OutfitId } from '../../progress';
import type { WorldId } from '../../types';
import type { RunState } from './engine';
import {
  drawLagoon3DFrame,
  resolveLagoonPalette,
  resolveRunnerOutfit,
  type LagoonFxState,
} from './skiaTrackDraw';
import { useArenaSize } from './stage';

export type LagoonSkiaSceneProps = {
  state: SharedValue<RunState>;
  renderAlpha: SharedValue<number>;
  fx: SharedValue<LagoonFxState>;
  frameTick: SharedValue<number>;
  world: WorldId;
  atmosphere?: Atmosphere;
  outfit: OutfitId;
  reduced: boolean;
  active: boolean;
};

/**
 * Single GPU GameCanvas rendering the entire behind-the-back 3D Guam Lagoon Run world.
 * Interpolates prev -> curr by fixed-clock remainder for smooth 120 Hz motion with zero per-frame allocations.
 */
export const LagoonSkiaScene = memo(function LagoonSkiaScene({
  state,
  renderAlpha,
  fx,
  frameTick,
  world,
  atmosphere,
  outfit,
  reduced,
  active,
}: LagoonSkiaSceneProps) {
  const { width, height } = useArenaSize();
  const palette = useMemo(
    () => resolveLagoonPalette(world, atmosphere),
    [world, atmosphere],
  );
  const runnerOutfit = useMemo(() => resolveRunnerOutfit(outfit), [outfit]);

  const draw = useCallback(
    (ctx: Draw2D, w: number, h: number) => {
      'worklet';
      const curr = state.value;
      const fxState = fx.value;
      drawLagoon3DFrame(
        ctx,
        w,
        h,
        curr,
        fxState,
        palette,
        runnerOutfit,
        reduced,
        fxState.prevState ?? curr,
        renderAlpha.value,
      );
    },
    [state, renderAlpha, fx, palette, runnerOutfit, reduced],
  );

  return (
    <View
      testID="run-art"
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={StyleSheet.absoluteFill}
    >
      <GameCanvas
        testID="lagoon-skia-canvas"
        width={width}
        height={height}
        draw={draw}
        frameTick={frameTick}
        active={active}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
});
