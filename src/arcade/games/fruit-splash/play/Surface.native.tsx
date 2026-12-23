import React, { memo, useCallback, useMemo } from 'react';
import { View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { feedTouches, managerStep, packTouches, type SplashSurfaceProps, type TouchKind } from './touch';

/**
 * Raw multi-touch with stable ids. The gesture's callbacks run on the UI thread; every finger then goes to the round
 * on the JS thread, in order, with its position from the surface's top-left.
 */
export const SplashSurface = memo(function SplashSurface({ children, active, label, down, move, up, cancel, tap }: SplashSurfaceProps) {
  const feed = useCallback((kind: TouchKind, packed: number[]) => feedTouches({ down, move, up, cancel }, kind, packed), [down, move, up, cancel]);
  const gesture = useMemo(() => Gesture.Manual().enabled(active).shouldCancelWhenOutside(false)
    .onTouchesDown((e, manager) => {
      'worklet';
      if (managerStep('down', e.changedTouches.length, e.allTouches.length) === 'activate') {
        manager.begin();
        manager.activate();
      }
      scheduleOnRN(feed, 'down', packTouches(e.changedTouches));
    })
    .onTouchesMove(e => {
      'worklet';
      scheduleOnRN(feed, 'move', packTouches(e.changedTouches));
    })
    .onTouchesUp((e, manager) => {
      'worklet';
      scheduleOnRN(feed, 'up', packTouches(e.changedTouches));
      if (managerStep('up', e.changedTouches.length, e.allTouches.length) === 'end') manager.end();
    })
    .onTouchesCancelled((e, manager) => {
      'worklet';
      scheduleOnRN(feed, 'cancel', packTouches(e.changedTouches));
      manager.fail();
    })
    .onFinalize(() => {
      'worklet';
      scheduleOnRN(feed, 'finalize', []);
    }), [active, feed]);
  return <GestureDetector gesture={gesture}>
    <View testID="splash-touch" collapsable={false} accessible accessibilityRole="button" accessibilityLabel={label} onAccessibilityTap={tap}
      style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}>{children}</View>
  </GestureDetector>;
});
