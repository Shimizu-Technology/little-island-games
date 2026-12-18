import React, { memo, useMemo } from 'react';
import { Platform, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { flickVelocity, panTap, readDrag, TAP_MS, TAP_SLOP } from './gesture';

export type CargoSurfaceProps = {
  active: boolean;
  /** One hold cell on screen (pt): one cell of finger travel slides one column. */
  cell: number;
  label: string;
  /** Where the play area starts below the header bar (pt). */
  top: number;
  begin: () => void;
  slide: (columns: number) => void;
  pull: (on: boolean) => void;
  flick: () => void;
  tap: () => void;
  lift: () => void;
};

/**
 * The whole play area under the header bar. `Gesture.Race(pan, tap)`: a drag or flick activates the
 * pan and cancels the tap, and a still touch is the tap's, so one finger never both turns and slides.
 * The pan reads the finger on the UI thread (gesture.ts) and sends only changed columns, a pull, a
 * flick or a tap across to the round. The Deck card and Finish sit above this surface, so they keep
 * their own touches.
 */
export const CargoSurface = memo(function CargoSurface({ active, cell, label, top, begin, slide, pull, flick, tap, lift }: CargoSurfaceProps) {
  const touch = useSharedValue({ start: 0, time: 0, y: 0, columns: 0, pull: false, flicked: false, distance: 0 });
  const pan = useMemo(() => Gesture.Pan().enabled(active).minDistance(0).maxPointers(1).shouldCancelWhenOutside(false)
    .onBegin(() => {
      'worklet';
      const now = Date.now();
      touch.value = { start: now, time: now, y: 0, columns: 0, pull: false, flicked: false, distance: 0 };
      scheduleOnRN(begin);
    })
    .onUpdate(e => {
      'worklet';
      const old = touch.value;
      if (old.flicked) return;
      const now = Date.now();
      const read = readDrag(e.translationX, e.translationY, now - old.start, cell, flickVelocity(e.translationY, old.y, now - old.time, e.velocityY));
      if (read.columns !== old.columns) scheduleOnRN(slide, read.columns);
      if (read.flick) scheduleOnRN(flick);
      else if (read.pull !== old.pull) scheduleOnRN(pull, read.pull);
      touch.value = { ...old, time: now, y: e.translationY, columns: read.columns, pull: read.pull && !read.flick, flicked: read.flick, distance: Math.max(old.distance, Math.hypot(e.translationX, e.translationY)) };
    })
    .onEnd((_e, success) => {
      'worklet';
      if (panTap(touch.value.distance, touch.value.flicked, success)) scheduleOnRN(tap);
    })
    .onFinalize(() => {
      'worklet';
      scheduleOnRN(lift);
    }), [active, cell, touch, begin, slide, pull, flick, tap, lift]);
  // iOS never activates a pan for a finger that does not move, so a still tap has its own recogniser.
  const still = useMemo(() => Gesture.Tap().enabled(active).maxDistance(TAP_SLOP + 2).maxDuration(TAP_MS)
    .onEnd((_e, success) => {
      'worklet';
      if (success) scheduleOnRN(tap);
    }), [active, tap]);
  const gesture = useMemo(() => Gesture.Race(pan, still), [pan, still]);
  return <GestureDetector gesture={gesture}>
    <View testID="cargo3d-touch" collapsable={false} accessible accessibilityRole="button" accessibilityLabel={label}
      onAccessibilityTap={() => { begin(); tap(); lift(); }}
      style={{ position: 'absolute', left: 0, right: 0, top, bottom: 0, ...(Platform.OS === 'web' ? { touchAction: 'none' as const } : {}) }}/>
  </GestureDetector>;
});
