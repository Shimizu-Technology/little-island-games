import React, { memo, useCallback, useMemo } from 'react';
import { View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { SURFACE_ACTIONS, SURFACE_HINT, feedTouches, surfaceAction, managerStep, packTouches, type CrossingSurfaceProps, type TouchKind } from './touchSurface';

/**
 * Raw touches. The gesture's callbacks run on the UI thread, which owns the manager (begin and
 * activate on the first finger, end when the last lifts, fail on cancel) and reads each touch's
 * time as it arrives; every touch then goes to the round on the JS thread, in order.
 */
export const CrossingSurface = memo(function CrossingSurface({ children, active, label, down, move, up, cancel, hop, check }: CrossingSurfaceProps) {
  const feed = useCallback((kind: TouchKind, packed: number[], time: number) => feedTouches({ down, move, up, cancel }, kind, packed, time), [down, move, up, cancel]);
  const gesture = useMemo(() => Gesture.Manual().enabled(active).shouldCancelWhenOutside(false)
    .onTouchesDown((e, manager) => {
      'worklet';
      const time = Date.now();
      if (managerStep('down', e.changedTouches.length, e.allTouches.length) === 'activate') {
        manager.begin();
        manager.activate();
      }
      scheduleOnRN(feed, 'down', packTouches(e.changedTouches), time);
    })
    .onTouchesMove(e => {
      'worklet';
      const time = Date.now();
      scheduleOnRN(feed, 'move', packTouches(e.changedTouches), time);
    })
    .onTouchesUp((e, manager) => {
      'worklet';
      scheduleOnRN(feed, 'up', packTouches(e.changedTouches), 0);
      if (managerStep('up', e.changedTouches.length, e.allTouches.length) === 'end') manager.end();
    })
    .onTouchesCancelled((e, manager) => {
      'worklet';
      scheduleOnRN(feed, 'cancel', packTouches(e.changedTouches), 0);
      manager.fail();
    })
    // A disabled or interrupted gesture never leaves the Islander crouched. It arrives after the
    // lift that ended the gesture, so it never takes that hop back.
    .onFinalize(() => {
      'worklet';
      scheduleOnRN(feed, 'finalize', [], 0);
    }), [active, feed]);
  return <GestureDetector gesture={gesture}>
    <View testID="crossing-touch" collapsable={false} accessible accessibilityRole="button" accessibilityLabel={label} accessibilityHint={SURFACE_HINT} accessibilityActions={[...SURFACE_ACTIONS]}
      onAccessibilityAction={e => surfaceAction(e.nativeEvent.actionName, { hop, check })}
      style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}>{children}</View>
  </GestureDetector>;
});
