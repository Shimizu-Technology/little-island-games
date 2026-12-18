import React, { memo } from 'react';
import { Pressable } from 'react-native';
import { RING_ACTIONS, type RingButtonProps } from './ringProps';

/**
 * iOS, Android and Node: a finger counts as it goes down (onPressIn, no press delay on native), and
 * VoiceOver's or TalkBack's activation comes through the 'activate' action instead of a simulated touch,
 * so each press picks once. The web has its own button (RingButton.web.tsx).
 */
export const RingButton = memo(function RingButton({ ring, label, selected, enabled, pick }: RingButtonProps) {
  return <Pressable testID={`canopy3d-ring-${ring}`} style={{ flex: 1, borderRadius: 999 }} accessibilityRole="button" accessibilityLabel={label}
    accessibilityState={{ selected, disabled: !enabled }} accessibilityActions={[...RING_ACTIONS]}
    onAccessibilityAction={(e) => { if (enabled && e.nativeEvent.actionName === 'activate') pick(ring); }}
    onPressIn={() => { if (enabled) pick(ring); }}/>;
});
