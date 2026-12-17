import React, { memo } from 'react';
import { View } from 'react-native';
import { ACTION_DIRECTION, SURFACE_ACTIONS, type CrossingSurfaceProps } from './touchSurface';
/** Node fallback; Metro picks the native gesture or the web pointer surface. */
export const CrossingSurface = memo(function CrossingSurface({ children, label, hop }: CrossingSurfaceProps) {
  return <View testID="crossing-touch" accessible accessibilityRole="button" accessibilityLabel={label} accessibilityActions={[...SURFACE_ACTIONS]}
    onAccessibilityAction={e => { const d = ACTION_DIRECTION[e.nativeEvent.actionName]; if (d) hop(d); }} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}>{children}</View>;
});
