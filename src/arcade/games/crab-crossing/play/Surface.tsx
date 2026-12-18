import React, { memo } from 'react';
import { View } from 'react-native';
import { SURFACE_ACTIONS, SURFACE_HINT, surfaceAction, type CrossingSurfaceProps } from './touchSurface';
/** Node fallback; Metro picks the native gesture or the web pointer surface. */
export const CrossingSurface = memo(function CrossingSurface({ children, label, hop, check }: CrossingSurfaceProps) {
  return <View testID="crossing-touch" accessible accessibilityRole="button" accessibilityLabel={label} accessibilityHint={SURFACE_HINT} accessibilityActions={[...SURFACE_ACTIONS]}
    onAccessibilityAction={e => surfaceAction(e.nativeEvent.actionName, { hop, check })} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}>{children}</View>;
});
