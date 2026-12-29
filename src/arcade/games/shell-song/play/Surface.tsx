import React, { memo } from 'react';
import { View } from 'react-native';
import type { Song3DSurfaceProps } from './touch';

/**
 * Node and type-checking fallback; Metro picks the native gesture surface or the web pointer surface. Like both, it is
 * not an accessibility element and carries no reader props.
 */
export const Song3DSurface = memo(function Song3DSurface({ children, testID = 'song3d-touch' }: Song3DSurfaceProps) {
  return <View testID={testID} accessible={false} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}>{children}</View>;
});
