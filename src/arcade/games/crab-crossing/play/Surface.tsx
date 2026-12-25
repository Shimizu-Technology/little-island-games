import React, { memo } from 'react';
import { View } from 'react-native';
import { readerProps, type CrossingSurfaceProps } from './touchSurface';
/** Node fallback; Metro picks the native gesture or the web pointer surface. */
export const CrossingSurface = memo(function CrossingSurface({ children, label, hop, check }: CrossingSurfaceProps) {
  return <View testID="crossing-touch" accessibilityLabel={label} {...readerProps({ hop, check })} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}>{children}</View>;
});
