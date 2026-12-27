import React, { memo } from "react";
import { View } from "react-native";
import type { ReefSurfaceProps } from "./touchSurface";

/** Node fallback: Metro picks the native gesture surface or the web pointer surface. Tests call `onTouch` directly. */
export const ReefSurface = memo(function ReefSurface({ children, label }: ReefSurfaceProps) {
  return <View testID="reef-touch" accessibilityLabel={label} style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0 }}>{children}</View>;
});
