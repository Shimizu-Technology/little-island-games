import React from 'react';
import { View } from 'react-native';
import type { GameCanvasProps } from './GameCanvas.types';
export type { GameCanvasProps } from './GameCanvas.types';
/** Node/test fallback. Metro resolves .native/.web without importing native Skia in Node. */
export function GameCanvas({ width, height, style, testID }: GameCanvasProps) {
  return <View testID={testID} style={[{ width, height }, style]} />;
}
export default GameCanvas;
