import { useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { lessonBox, type LessonBox, type LessonShape } from './lessonBox';

/** The size of a "Show me" picture on the screen as it is now (lessonBox.ts). It follows rotation and text size. */
export function useLessonBox(shape?: LessonShape): LessonBox {
  const { width, height, fontScale } = useWindowDimensions(), { top, bottom } = useSafeAreaInsets();
  return lessonBox({ width, height, insets: { top, bottom }, fontScale }, shape);
}
