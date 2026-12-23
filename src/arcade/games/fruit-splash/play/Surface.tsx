import React, { memo } from 'react';
import { View } from 'react-native';
import type { SplashSurfaceProps } from './touch';
/** The Node fallback. Metro picks the native multi-touch gesture or the web pointer surface. */
export const SplashSurface = memo(function SplashSurface({ children, label, tap }: SplashSurfaceProps) {
  return <View testID="splash-touch" accessible accessibilityRole="button" accessibilityLabel={label} onAccessibilityTap={tap}
    style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}>{children}</View>;
});
