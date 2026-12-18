import React, { memo } from 'react';
import { View } from 'react-native';
import { SURFACE_ACTIONS, surfaceAction, type PatrolSurfaceProps } from './touchSurface';
/** Node fallback; Metro picks the native gesture or the web pointer surface. */
export const PatrolSurface = memo(function PatrolSurface({ children, label, tap, slide }: PatrolSurfaceProps) {
  return <View testID="patrol-touch" accessible accessibilityRole="adjustable" accessibilityLabel={label} accessibilityActions={[...SURFACE_ACTIONS]}
    onAccessibilityAction={e => surfaceAction(e.nativeEvent.actionName, { tap, slide })} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}>{children}</View>;
});
