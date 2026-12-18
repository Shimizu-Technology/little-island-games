import React, { memo, useMemo } from 'react';
import { View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { SURFACE_ACTIONS, tapsFor, type FlightSurfaceProps } from './touchSurface';

/**
 * Raw touches: a tap counts when the finger goes down (spec: Lift and fall). The gesture's callbacks
 * run on the UI thread; each finger down reaches the flight on the JS thread, in order, and waits
 * there for the next drawn frame. The gesture begins with the first finger and ends with the last,
 * so a second finger never cuts the first short and is a tap of its own.
 */
export const FlightSurface = memo(function FlightSurface({ children, active, label, tap }: FlightSurfaceProps) {
  const gesture = useMemo(() => {
    const taps = (n: number) => tapsFor(n, tap);
    return Gesture.Manual().enabled(active).shouldCancelWhenOutside(false)
      .onTouchesDown((e, manager) => {
        'worklet';
        if (e.allTouches.length <= e.changedTouches.length) {
          manager.begin();
          manager.activate();
        }
        scheduleOnRN(taps, e.changedTouches.length);
      })
      .onTouchesUp((e, manager) => {
        'worklet';
        if (e.allTouches.length <= e.changedTouches.length) manager.end();
      })
      .onTouchesCancelled((_e, manager) => {
        'worklet';
        manager.fail();
      });
  }, [active, tap]);
  return <GestureDetector gesture={gesture}>
    <View testID="flight3d-touch" collapsable={false} accessible accessibilityRole="button" accessibilityLabel={label} accessibilityActions={[...SURFACE_ACTIONS]}
      onAccessibilityAction={e => { if (active && e.nativeEvent.actionName === 'activate') tap(); }}
      style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}>{children}</View>
  </GestureDetector>;
});
