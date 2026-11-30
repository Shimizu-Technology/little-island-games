import type { StyleProp, ViewStyle } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';
import type { DrawFrame } from './draw2d';
export type SpriteSource = number | string | Readonly<{ uri: string }>;
export type SpriteSources = Readonly<Record<string, SpriteSource>>;
export type GameCanvasProps = {
  width: number;
  height: number;
  /** Must start with 'worklet'; capture shared values, never React state or JS functions. */
  draw: DrawFrame;
  /** Optional externally owned tick. With no tick, the canvas owns its frame clock. */
  frameTick?: SharedValue<number>;
  active?: boolean;
  sprites?: SpriteSources;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};
