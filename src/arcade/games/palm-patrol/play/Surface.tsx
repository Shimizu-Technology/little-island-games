import React, { memo } from 'react';
import { View } from 'react-native';
import { readerProps, type PatrolSurfaceProps } from './touchSurface';
/** Node fallback; Metro picks the native gesture or the web pointer surface. */
export const PatrolSurface = memo(function PatrolSurface({ children, label, tap, slide, quiet }: PatrolSurfaceProps) {
  return <View testID="patrol-touch" accessibilityLabel={label} {...readerProps({ tap, slide, quiet })}
    style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}>{children}</View>;
});
