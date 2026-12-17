import React from 'react';
import { View } from 'react-native';

/** Node tests have no GL context: GLView renders an empty View and never calls onContextCreate. */
export function GLView(props: { style?: unknown; testID?: string }) {
  return React.createElement(View, { style: props.style as never, testID: props.testID ?? 'gl-view' });
}
export type ExpoWebGLRenderingContext = WebGL2RenderingContext & { endFrameEXP(): void };
