import React, { memo, useCallback, useMemo } from "react";
import { View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { scheduleOnRN } from "react-native-worklets";
import { feedReefTouches, packReefTouches, reefManagerStep, type ReefSurfaceProps, type ReefTouchKind } from "./touchSurface";

/**
 * Raw touches. The gesture's callbacks run on the UI thread, which owns the manager (begin and activate on the first
 * finger, end when the last lifts, fail when the system takes the touch); every touch then goes to the board on the JS
 * thread, in order, where the next GL frame draws it. A second finger reaches the board too, and the board's gesture
 * ignores it while the first finger owns a coral.
 */
export const ReefSurface = memo(function ReefSurface({ children, active, label, onTouch }: ReefSurfaceProps) {
  const feed = useCallback((kind: ReefTouchKind | "finalize", packed: number[]) => feedReefTouches(onTouch, kind, packed), [onTouch]);
  const gesture = useMemo(() => Gesture.Manual().enabled(active).shouldCancelWhenOutside(false)
    .onTouchesDown((e, manager) => {
      "worklet";
      if (reefManagerStep("down", e.changedTouches.length, e.allTouches.length) === "activate") {
        manager.begin();
        manager.activate();
      }
      scheduleOnRN(feed, "down", packReefTouches(e.changedTouches));
    })
    .onTouchesMove(e => {
      "worklet";
      scheduleOnRN(feed, "move", packReefTouches(e.changedTouches));
    })
    .onTouchesUp((e, manager) => {
      "worklet";
      scheduleOnRN(feed, "up", packReefTouches(e.changedTouches));
      if (reefManagerStep("up", e.changedTouches.length, e.allTouches.length) === "end") manager.end();
    })
    .onTouchesCancelled((e, manager) => {
      "worklet";
      scheduleOnRN(feed, "cancel", packReefTouches(e.changedTouches));
      manager.fail();
    })
    // A disabled or interrupted gesture never leaves a finger owning a coral: it arrives after the lift that ended
    // the gesture, so it never takes back that drop.
    .onFinalize(() => {
      "worklet";
      scheduleOnRN(feed, "finalize", []);
    }), [active, feed]);
  return <GestureDetector gesture={gesture}>
    <View testID="reef-touch" collapsable={false} accessibilityLabel={label} style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0 }}>{children}</View>
  </GestureDetector>;
});
