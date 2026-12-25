import React, { memo } from 'react';
import { View } from 'react-native';
import { readerProps, type ParadeSurfaceProps } from './touchSurface';
/** Node fallback; Metro picks the native gesture or the web pointer surface. */
export const ParadeSurface = memo(function ParadeSurface({ children, label, turn, go }: ParadeSurfaceProps) {
  return <View testID="parade-touch" accessibilityLabel={label} {...readerProps({ turn, go })} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}>{children}</View>;
});
