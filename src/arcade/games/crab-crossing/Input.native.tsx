import React, { useMemo } from 'react';
import { View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import type { CrabSurfaceProps } from './touch';
export function CrabSurface({ children, active, label, down, drag, release, accessibleHop }: CrabSurfaceProps) {
  const gesture = useMemo(() => Gesture.Manual().enabled(active).shouldCancelWhenOutside(false)
    .onTouchesDown((event, manager) => {
      'worklet';
      if (event.allTouches.length !== 1) { manager.fail(); return; }
      const point = event.changedTouches[0];
      if (!point) return;
      manager.begin(); manager.activate();
      // eslint-disable-next-line react-hooks/purity -- The native touch callback runs after render on the UI thread.
      down(point.id, point.absoluteX, point.absoluteY, Date.now());
    })
    .onTouchesMove(event => {
      'worklet';
      const point = event.changedTouches[0];
      // eslint-disable-next-line react-hooks/purity -- Read the UI clock only when a native touch moves.
      if (point) drag(point.id, point.absoluteX, point.absoluteY, Date.now());
    })
    .onTouchesUp((event, manager) => {
      'worklet';
      const point = event.changedTouches[0];
      if (point) release(point.id, false);
      manager.end();
    })
    .onTouchesCancelled((event, manager) => {
      'worklet';
      const point = event.changedTouches[0];
      if (point) release(point.id, true);
      manager.fail();
    })
    .onFinalize(() => {
      'worklet';
      // Cancellation/disable/multi-touch never leaves anticipation held down.
      release(-1, true);
    }), [active, down, drag, release]);
  return <GestureDetector gesture={gesture}><View accessible accessibilityRole="button" accessibilityLabel={label}
    onAccessibilityTap={accessibleHop} collapsable={false}>{children}</View></GestureDetector>;
}
