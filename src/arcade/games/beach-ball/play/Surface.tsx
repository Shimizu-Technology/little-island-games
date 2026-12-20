import React, { memo } from 'react';
import { View } from 'react-native';
import { readerProps, type BeachSurfaceProps } from './touch';
/** This is the Node fallback. Metro picks the native multi-touch gesture or the web pointer surface. */
export const BeachSurface = memo(function BeachSurface({ children, label, tap, slide }: BeachSurfaceProps) {
  return <View testID="beach-touch" accessibilityLabel={label} {...readerProps({ tap, slide })}
    style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}>{children}</View>;
});
