import React, { useMemo } from 'react';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

/**
 * A tap and a pan on the round cover that do nothing, so a gesture handler on the round below never takes a touch that
 * came down on the cover. On iOS the cover already wins: it is the view the touch hits, and UIKit gives a touch only to
 * the recognizers of that view and the views that hold it, never to a sibling's below. On Android the gesture handler
 * looks through the views under a touch for one with a handler of its own, so the cover carries these two. The
 * Android half is reasoned from the gesture handler's code, not yet seen on a device.
 */
export function CoverGesture({ children }: { children: React.ReactElement }) {
  const claim = useMemo(() => Gesture.Race(Gesture.Tap(), Gesture.Pan()), []);
  return <GestureDetector gesture={claim}>{children}</GestureDetector>;
}
