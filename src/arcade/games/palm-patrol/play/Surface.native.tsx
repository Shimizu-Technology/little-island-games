import React, { memo, useCallback, useMemo } from 'react';
import { View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { SURFACE_ACTIONS, feedTouches, managerStep, packTouches, surfaceAction, type PatrolSurfaceProps, type TouchKind } from './touchSurface';

/**
 * Raw touches. The gesture's callbacks run on the UI thread, which owns the manager; every touch then goes
 * to the round on the JS thread, in order, with its x from the surface's own left edge.
 */
export const PatrolSurface = memo(function PatrolSurface({ children, active, label, down, move, up, cancel, tap, slide }: PatrolSurfaceProps) {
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
    <View testID="patrol-touch" collapsable={false} accessible accessibilityRole="adjustable" accessibilityLabel={label} accessibilityActions={[...SURFACE_ACTIONS]}
      onAccessibilityAction={e => surfaceAction(e.nativeEvent.actionName, { tap, slide })}
      style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}>{children}</View>
  </GestureDetector>;
});
