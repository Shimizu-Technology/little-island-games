import React, { memo, useMemo } from 'react';
import { Platform, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { panStart, panStep, panTap, STANDARD_DRAG, TAP_MS, TAP_SLOP } from './gesture';
import { CARGO_ACTIONS, type CargoAction } from './voice';

export type { CargoAction };

const isAction = (name: string): name is CargoAction => CARGO_ACTIONS.some((a) => a.name === name);
/**
 * A double tap turns the bundle. iOS sends it to `onAccessibilityTap`. Android never does: it sends an action named
 * "activate", so there the turn goes by that name.
 */
const ANDROID_ACTIONS = CARGO_ACTIONS.map((a) => (a.name === 'rotate' ? { ...a, name: 'activate' } : a));
/** On the web the surface is the round's play surface: closing Pause back into play gives it the keyboard (src/arcade/playSurface.ts). */
const PLAY_SURFACE_WEB: object = Platform.OS === 'web' ? { dataSet: { playSurface: '' } } : {};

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
  /** One of the screen reader's custom actions on the play area. They are offered only while `active` is true and this is given. */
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
    <View testID="cargo3d-touch" collapsable={false} accessible accessibilityRole="button" accessibilityLabel={label} {...PLAY_SURFACE_WEB}
      onAccessibilityTap={() => { begin(); tap(); lift(); }}
      accessibilityActions={active && act ? (Platform.OS === 'android' ? ANDROID_ACTIONS : CARGO_ACTIONS) : undefined}
      onAccessibilityAction={active && act ? (e) => { const sent = e.nativeEvent.actionName, name = Platform.OS === 'android' && sent === 'activate' ? 'rotate' : sent; if (isAction(name)) act(name); } : undefined}
      style={{ position: 'absolute', left: 0, right: 0, top, bottom: 0, ...(Platform.OS === 'web' ? { touchAction: 'none' as const } : {}) }}/>
  </GestureDetector>;
});
