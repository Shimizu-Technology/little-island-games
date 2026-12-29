import React, { memo, useCallback, useMemo } from 'react';
import { View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { song3DFeedTouches, song3DManagerStep, song3DPackTouches, type Song3DSurfaceProps, type Song3DTouchKind } from './touch';

/**
 * One `Gesture.Manual` surface over the shell field, as Beach Ball's and Palm Patrol's are built, for real multi-touch
 * (spec: round 4 K1). Its callbacks run on the UI thread, which owns the manager; every event then goes to the board on
 * the JS thread, in order, with each touch's point in the surface's own frame. It fires on touch-down with no press
 * delay. It is not an accessibility element and has no reader props (r11): with a screen reader on, the board unmounts
 * it and draws the shells as buttons.
 */
export const Song3DSurface = memo(function Song3DSurface({ children, active, onTouch, onLost, testID = 'song3d-touch' }: Song3DSurfaceProps) {
  const feed = useCallback((kind: Song3DTouchKind, packed: number[]) => song3DFeedTouches({ onTouch, onLost }, kind, packed), [onTouch, onLost]);
  const gesture = useMemo(() => Gesture.Manual().enabled(active).shouldCancelWhenOutside(false)
    .onTouchesDown((e, manager) => {
      'worklet';
      if (song3DManagerStep('down', e.changedTouches.length, e.allTouches.length) === 'activate') {
        manager.begin();
        manager.activate();
      }
      scheduleOnRN(feed, 'down', song3DPackTouches(e.changedTouches));
    })
    .onTouchesMove(e => {
      'worklet';
      scheduleOnRN(feed, 'move', song3DPackTouches(e.changedTouches));
    })
    .onTouchesUp((e, manager) => {
      'worklet';
      scheduleOnRN(feed, 'up', song3DPackTouches(e.changedTouches));
      if (song3DManagerStep('up', e.changedTouches.length, e.allTouches.length) === 'end') manager.end();
    })
    .onTouchesCancelled((e, manager) => {
      'worklet';
      scheduleOnRN(feed, 'cancel', song3DPackTouches(e.changedTouches));
      manager.fail();
    })
    .onFinalize(() => {
      'worklet';
      scheduleOnRN(feed, 'finalize', []);
    }), [active, feed]);
  return <GestureDetector gesture={gesture}>
    <View testID={testID} collapsable={false} accessible={false} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}>{children}</View>
  </GestureDetector>;
});
