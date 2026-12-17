import React, { useMemo } from 'react';
import { View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { ACTION_DIRECTION, SURFACE_ACTIONS, type CrossingSurfaceProps } from './touchSurface';

/** Raw touches on the JS thread, where the round runs: down crouches, a swipe hops at once, a lift hops forward. */
export function CrossingSurface({ children, active, label, down, move, up, cancel, hop }: CrossingSurfaceProps) {
  const gesture = useMemo(() => Gesture.Manual().runOnJS(true).enabled(active).shouldCancelWhenOutside(false)
    .onTouchesDown((e, manager) => {
      manager.activate();
      // eslint-disable-next-line react-hooks/purity -- Read the clock when a touch lands, not during render.
      for (const p of e.changedTouches) down(p.id, p.absoluteX, p.absoluteY, Date.now());
    })
    .onTouchesMove(e => {
      // eslint-disable-next-line react-hooks/purity -- Read the clock when a touch moves, not during render.
      for (const p of e.changedTouches) move(p.id, p.absoluteX, p.absoluteY, Date.now());
    })
    .onTouchesUp((e, manager) => {
      for (const p of e.changedTouches) up(p.id);
      if (e.numberOfTouches === 0) manager.end();
    })
    .onTouchesCancelled((e, manager) => {
      for (const p of e.changedTouches) cancel(p.id);
      manager.fail();
    })
    // A disabled or interrupted gesture never leaves the Islander crouched.
    .onFinalize(() => cancel(null)), [active, down, move, up, cancel]);
  return <GestureDetector gesture={gesture}>
    <View testID="crossing-touch" collapsable={false} accessible accessibilityRole="button" accessibilityLabel={label} accessibilityActions={[...SURFACE_ACTIONS]}
      onAccessibilityAction={e => { const d = ACTION_DIRECTION[e.nativeEvent.actionName]; if (d) hop(d); }}
      style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}>{children}</View>
  </GestureDetector>;
}
