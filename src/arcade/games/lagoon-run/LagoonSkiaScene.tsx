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
  drawLagoon2DFrame,
  resolveLagoonPalette,
  resolveRunnerOutfit,
  type LagoonFxState,
} from './skiaTrackDraw';
import { useArenaSize } from './stage';

export type LagoonSkiaSceneProps = {
  state: SharedValue<RunState>;
  fx: SharedValue<LagoonFxState>;
  frameTick: SharedValue<number>;
  world: WorldId;
  atmosphere?: Atmosphere;
  outfit: OutfitId;
  reduced: boolean;
  active: boolean;
};

/**
 * Single 120fps GPU GameCanvas rendering the entire 2D side-scrolling Guam Lagoon Run world.
 * Driven directly by UI-thread shared values + frameTick with zero per-frame React renders.
 */
export const LagoonSkiaScene = memo(function LagoonSkiaScene({
  state,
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
      drawLagoon2DFrame(ctx, w, h, state.value, fx.value, palette, runnerOutfit, reduced);
    },
    [state, fx, palette, runnerOutfit, reduced],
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
