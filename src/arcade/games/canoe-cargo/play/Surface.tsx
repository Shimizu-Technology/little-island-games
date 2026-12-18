import React, { memo, useMemo } from 'react';
import { Platform, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { panStart, panStep, panTap, STANDARD_DRAG, TAP_MS, TAP_SLOP } from './gesture';

/** What a screen reader's custom actions on the play area do: the same five moves as the optional buttons. */
export type CargoAction = 'left' | 'right' | 'rotate' | 'drop' | 'hold';
/**
 * The play area's custom actions (spec: "VoiceOver"): Left, Right, Rotate, Drop and Hold, there
 * whether or not "Show buttons" is on. VoiceOver offers them by swiping up or down on the play area.
 */
export const CARGO_ACTIONS: readonly { name: CargoAction; label: string }[] = [
  { name: 'left', label: 'Left' },
  { name: 'right', label: 'Right' },
  { name: 'rotate', label: 'Rotate' },
  { name: 'drop', label: 'Drop' },
  { name: 'hold', label: 'Hold' },
];
const isAction = (name: string): name is CargoAction => CARGO_ACTIONS.some((a) => a.name === name);

export type CargoSurfaceProps = {
  active: boolean;
  /** One hold cell on screen (pt): one cell of finger travel slides one column at the Standard drag feel. */
  cell: number;
  /** The saved Drag feel's scale (feel.ts): 0.80, 1.00 or 1.25 columns per cell of travel. */
  feel?: number;
  label: string;
  /** Where the play area starts below the header bar (pt). */
  top: number;
  begin: () => void;
  slide: (columns: number) => void;
  pull: (on: boolean) => void;
  flick: () => void;
  tap: () => void;
  lift: () => void;
  /** One of the screen reader's custom actions on the play area. */
  act?: (action: CargoAction) => void;
};

/**
 * The whole play area under the header bar. `Gesture.Race(pan, tap)`: a drag or flick activates the
 * pan and cancels the tap, and a still touch is the tap's, so one finger never both turns and slides.
 * The pan reads the finger on the UI thread (gesture.ts) and sends only changed columns, a pull, a
 * flick or a tap across to the round. The Deck card and Finish sit above this surface, so they keep
 * their own touches.
 */
export const CargoSurface = memo(function CargoSurface({ active, cell, feel = STANDARD_DRAG, label, top, begin, slide, pull, flick, tap, lift, act }: CargoSurfaceProps) {
  const touch = useSharedValue(panStart(0));
  // No pointer limit: a second finger does not cancel the first one's drag; panStep ignores it.
  const pan = useMemo(() => Gesture.Pan().enabled(active).minDistance(0).shouldCancelWhenOutside(false)
    .onBegin(() => {
      'worklet';
      touch.value = panStart(Date.now());
      scheduleOnRN(begin);
    })
    .onUpdate(e => {
      'worklet';
      const { track, send } = panStep(touch.value, e, Date.now(), cell, feel);
      if (send.slide !== null) scheduleOnRN(slide, send.slide);
      if (send.flick) scheduleOnRN(flick);
      else if (send.pull !== null) scheduleOnRN(pull, send.pull);
      touch.value = track;
    })
    .onEnd((_e, success) => {
      'worklet';
      const t = touch.value;
      if (panTap(t.distance, t.flicked, success, Date.now() - t.start)) scheduleOnRN(tap);
    })
    .onFinalize(() => {
      'worklet';
      scheduleOnRN(lift);
    }), [active, cell, feel, touch, begin, slide, pull, flick, tap, lift]);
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
      accessibilityActions={act ? CARGO_ACTIONS : undefined}
      onAccessibilityAction={act ? (e) => { const name = e.nativeEvent.actionName; if (isAction(name)) act(name); } : undefined}
      style={{ position: 'absolute', left: 0, right: 0, top, bottom: 0, ...(Platform.OS === 'web' ? { touchAction: 'none' as const } : {}) }}/>
  </GestureDetector>;
});
