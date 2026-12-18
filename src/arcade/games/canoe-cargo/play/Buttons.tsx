import React, { memo, useRef } from 'react';
import { Platform, Pressable, View, type TextStyle, type ViewStyle } from 'react-native';
import { Text } from '../../../../components/Text';
import type { Rect } from '../three/view';
import { buttonAction, buttonGlyph, buttonLabel } from './buttonLayout';
import type { PressAction } from './held';

export type CargoButtonsProps = {
  /** The five buttons' rectangles in the board's frame (buttonLayout.ts). */
  rects: readonly Rect[];
  /** The bar or cluster behind them. */
  area: Rect;
  disabled: boolean;
  /** A finger came down on button `id` (its action, held until `up`). */
  down: (id: string, action: PressAction) => void;
  up: (id: string) => void;
  /** One accessibility activation of button `id`, with no finger held: one action, or one row lowered. */
  step: (id: string, action: PressAction) => void;
};

/** Touch-down timing as the arcade's other held controls have it: no press delay. */
const TIMING = Platform.OS === 'web' ? { delayPressIn: 0 } : { unstable_pressDelay: 0 };
const at = (r: Rect): ViewStyle => ({ position: 'absolute', left: r.x, top: r.y, width: r.width, height: r.height });

/**
 * The optional five-button bar (spec: "Show buttons" on Pause, off by default): Left and Right repeat
 * with DAS 170 ms and ARR 50 ms, Turn, hold-to-lower and Land. Each acts on the touch-down itself and
 * is let go on the lift, through the same held presses the keyboard uses (held.ts).
 *
 * An activation with no finger held (VoiceOver's double tap on iOS, TalkBack's on Android, which
 * reports only the press, or a keyboard activation) is one step: one slide, turn, landing, or one row
 * lowered by the soft-drop button. The bar's own background takes a tap that misses every button and
 * does nothing with it, so a thumb landing between two buttons never turns the bundle.
 */
export const CargoButtons = memo(function CargoButtons({ rects, area, disabled, down, up, step }: CargoButtonsProps) {
  // Buttons pressed in by a finger: the onPress that follows the lift in the same release is that press,
  // already handled. The mark clears a moment after the lift, so a cancelled press never eats a later activation.
  const pressedIn = useRef(new Set<string>());
  const lifted = (id: string) => {
    up(id);
    setTimeout(() => pressedIn.current.delete(id), 0);
  };
  return <>
    <View testID="cargo3d-buttons" style={[at(area), styles.area]} onStartShouldSetResponder={() => true} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"/>
    {rects.map((r, i) => {
      const id = `button-${i}`, action = buttonAction(i);
      return <Pressable key={id} testID={`cargo3d-button-${i}`} accessibilityRole="button" accessibilityLabel={buttonLabel(i)} accessibilityState={{ disabled }}
        disabled={disabled} {...TIMING}
        onPressIn={() => { pressedIn.current.add(id); down(id, action); }}
        onPressOut={() => lifted(id)}
        onPress={() => { if (!pressedIn.current.delete(id)) step(id, action); }}
        onBlur={() => { pressedIn.current.delete(id); up(id); }}
        onAccessibilityTap={() => step(id, action)}
        style={({ pressed }) => [at(r), styles.button, pressed && styles.pressed, disabled && styles.off]}>
        <Text maxFontSizeMultiplier={1.2} style={styles.glyph}>{buttonGlyph(i)}</Text>
      </Pressable>;
    })}
  </>;
});

const styles: Record<string, ViewStyle & TextStyle> = {
  area: { borderRadius: 18, backgroundColor: 'rgba(16,47,57,.42)' },
  button: { borderRadius: 14, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(255,248,232,.92)', borderWidth: 2, borderColor: '#173D4A' },
  pressed: { backgroundColor: '#FFD15C' },
  off: { opacity: 0.55 },
  glyph: { color: '#173D4A', fontSize: 24, fontWeight: '900' },
};
