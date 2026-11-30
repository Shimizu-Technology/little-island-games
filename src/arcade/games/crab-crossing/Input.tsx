import React from 'react';
import { View } from 'react-native';
import type { CrabSurfaceProps } from './touch';
/** Node fallback; Metro selects the native manual gesture or web pointer surface. */
export function CrabSurface({ children, label, accessibleHop }: CrabSurfaceProps) {
  return <View accessible accessibilityRole="button" accessibilityLabel={label} onAccessibilityTap={accessibleHop}>{children}</View>;
}
