import React, { memo } from 'react';
import { View } from 'react-native';
import { readerProps, type FlightSurfaceProps } from './touchSurface';
/** Node fallback; Metro picks the native gesture or the web pointer surface. */
export const FlightSurface = memo(function FlightSurface({ children, active, label, tap }: FlightSurfaceProps) {
  return <View testID="flight3d-touch" accessibilityLabel={label} {...readerProps({ active, tap })} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}>{children}</View>;
});
