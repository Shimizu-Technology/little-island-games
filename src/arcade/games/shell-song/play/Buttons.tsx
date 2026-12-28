import React, { memo } from 'react';
import { Platform, Pressable, View, type LayoutChangeEvent, type TextStyle, type ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Text } from '../../../../components/Text';
import { theme } from '../../../../ui/theme';
import { SONG3D_SHELLS } from '../song/shells';
import { SONG3D_BUTTON_LABELS, SONG3D_SIDE_LINES, SONG3D_TEXT_CAP, type Song3DButton, type Song3DRect } from './layout';
import { SONG3D_LABEL_PADDING, SONG3D_REPLAY_ICON, SONG3D_REPLAY_ICON_GAP, type Song3DPlacedButton } from './band';

const at = (r: Song3DRect): ViewStyle => ({ position: 'absolute', left: r.x, top: r.y, width: r.width, height: r.height });
/** Touch-down timing as the arcade's other board buttons have it: no press delay. */
const TIMING = Platform.OS === 'web' ? { delayPressIn: 0 } : { unstable_pressDelay: 0 };
/** The board's label text: 15 pt Nunito ExtraBold. */
export const SONG3D_LABEL_FONT: TextStyle = { fontFamily: theme.fontFamily['800'], fontWeight: 'normal', fontSize: 15 };
/** Until Nunito has loaded the app draws in the system font at the same weight (`ui/fonts.tsx`), and so does the board. */
export const SONG3D_LABEL_FALLBACK: TextStyle = { fontWeight: '800', fontSize: 15 };
export const song3DLabelFont = (nunito: boolean): TextStyle => (nunito ? SONG3D_LABEL_FONT : SONG3D_LABEL_FALLBACK);
const INK = '#173D4A';
/** The button's outline sits inside its 12 pt of padding, so the label keeps every measured point. */
const BORDER = 2;

export type Song3DButtonsProps = {
  readonly buttons: readonly Song3DPlacedButton[];
  /** Which buttons can be pressed now. */
  readonly enabled: (button: Song3DButton) => boolean;
  readonly press: (button: Song3DButton) => void;
  /** Replay glows softly: the child's turn has been quiet 10 s (never during the guide, a listen-only dare or Sound a Word). */
  readonly idle: boolean;
  /** The labels' font: Nunito, or the system font until Nunito loads. */
  readonly font: TextStyle;
  /**
   * Every drawn label has been measured in `font`. Until then (the first frame, or the frame after Nunito arrives) the
   * band is sized by other widths, so the labels are held invisible rather than drawn cut off.
   */
  readonly ready: boolean;
};

/**
 * The controls band's own buttons (spec: "The controls band"; "A child who can't hear, or with the sound off"): plain
 * `Pressable`s, as Canoe Cargo's are, so a press gives no haptic and no sound of its own. Never `PressControl` or
 * `PlayButton`, which fire `select` ungated by Sound. The labels grow with the system text size up to 1.3×.
 */
export const Song3DButtons = memo(function Song3DButtons({ buttons, enabled, press, idle, font, ready }: Song3DButtonsProps) {
  return <>
    {buttons.map(({ button, rect, label, wrap }) => {
      const on = enabled(button), glow = idle && button === 'replay';
      return <React.Fragment key={button}>
        {/* A soft, still glow: the same under Reduce Motion. */}
        {glow ? <View testID="song3d-replay-glow" pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
          style={[at({ x: rect.x - 3, y: rect.y - 3, width: rect.width + 6, height: rect.height + 6 }), styles.glow]}/> : null}
        <Pressable testID={`song3d-button-${button}`} accessibilityRole="button" accessibilityLabel={SONG3D_BUTTON_LABELS[button]}
          accessibilityState={{ disabled: !on }} disabled={!on} {...TIMING} onPress={() => press(button)}
          style={({ pressed }) => [at(rect), styles.button, glow && styles.glowing, pressed && on && styles.pressed, !on && styles.off]}>
          {button === 'replay' ? <View testID="song3d-replay-icon" style={styles.icon}><ReplayIcon/></View> : null}
          <Text testID={`song3d-label-${button}`} numberOfLines={wrap ? 2 : 1} maxFontSizeMultiplier={SONG3D_TEXT_CAP} style={[styles.label, font, wrap && styles.wrap, !ready && styles.pending]}>{label ?? SONG3D_BUTTON_LABELS[button]}</Text>
        </Pressable>
      </React.Fragment>;
    })}
  </>;
});

/** A round arrow, our own drawing. */
function ReplayIcon() {
  return <Svg width={SONG3D_REPLAY_ICON} height={SONG3D_REPLAY_ICON} viewBox="0 0 20 20" accessible={false}>
    <Path d="M15.5 10a5.5 5.5 0 1 1-1.8-4.1" stroke={INK} strokeWidth={2.4} strokeLinecap="round" fill="none"/>
    <Path d="M14.6 2.6v3.9h-3.9" stroke={INK} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" fill="none"/>
  </Svg>;
}

export type Song3DReaderShellsProps = {
  /** Each shell's touch area, by slot. */
  readonly areas: readonly Song3DRect[];
  /** One activation: the shell plays once, for 180 ms, as a tap does. */
  readonly play: (slot: number) => void;
  readonly word?: string;
};

/** "Shell 1 of 6, striped turban, diamond". */
export const song3DShellLabel = (slot: number, count: number) => `Shell ${slot + 1} of ${count}, ${SONG3D_SHELLS[slot].shell}, ${SONG3D_SHELLS[slot].symbol}`;

/**
 * With a screen reader on (r11), each shell is an ordinary, haptic-free button at its shell's rectangle with its label,
 * which VoiceOver and TalkBack activate as any button. The gesture surface is unmounted meanwhile, so nothing is ever
 * layered over it.
 */
export const Song3DReaderShells = memo(function Song3DReaderShells({ areas, play, word }: Song3DReaderShellsProps) {
  return <>
    {areas.map((r, slot) => <Pressable key={slot} testID={`song3d-reader-shell-${slot}`} accessibilityRole="button" accessibilityLabel={word?.[slot] ?? song3DShellLabel(slot, areas.length)}
      onPress={() => play(slot)} style={at(r)}/>)}
  </>;
});

export type Song3DMeasurerProps = {
  /** Each text's width at 1×, as it lays out in `font`. */
  readonly onMeasure: (text: string, width: number) => void;
  /** The labels' font, and its name: a new font lays every text out afresh. */
  readonly font: TextStyle;
  readonly fontKey: string;
};

/** The hidden measurer's width: far wider than any label, so no label is ever capped by it. */
export const SONG3D_MEASURER_WIDTH = 4000;

/**
 * Added to every measured width. The web reports a laid-out width in whole points, rounded to the nearest
 * (`offsetWidth`), so a label can be up to half a point wider than its report: "Finish" at 42.4 pt came back as 42,
 * and at 1.3× its last letters were cut. Native widths are exact; half a point more costs them nothing.
 */
export const SONG3D_MEASURE_SLACK = 0.5;

/** Every label and side-layout line the board measures. */
export const SONG3D_MEASURED_TEXTS: readonly string[] = [...new Set([...Object.values(SONG3D_BUTTON_LABELS), ...SONG3D_SIDE_LINES])];

/**
 * Real text measurement for the layout (lead note on #611): each label laid out once at 1×, off screen, hidden from
 * screen readers and touch. The layout scales each width to the board's text size.
 */
export const Song3DMeasurer = memo(function Song3DMeasurer({ onMeasure, font, fontKey }: Song3DMeasurerProps) {
  return <View testID="song3d-measurer" pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.measurer}>
    {SONG3D_MEASURED_TEXTS.map(t => <Text key={`${fontKey}:${t}`} testID={`song3d-measure-${t}`} allowFontScaling={false} numberOfLines={1} style={[font, styles.measured]}
      onLayout={(e: LayoutChangeEvent) => {
        // A 0-wide pass (before the text settles, or in a hidden box) is no measurement: it would mark the label
        // measured and shrink its button to the padding. Wait for a real width.
        const w = e.nativeEvent.layout.width;
        if (w > 0) onMeasure(t, w + SONG3D_MEASURE_SLACK);
      }}>{t}</Text>)}
  </View>;
});

const styles: Record<string, ViewStyle & TextStyle> = {
  button: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingHorizontal: SONG3D_LABEL_PADDING - BORDER, borderRadius: 26,
    backgroundColor: 'rgba(255,248,232,.94)', borderWidth: BORDER, borderColor: INK,
  },
  pressed: { backgroundColor: '#FFE7A6' },
  off: { opacity: 0.5 },
  glowing: { borderColor: '#E0A400' },
  glow: { borderRadius: 29, backgroundColor: 'rgba(255,214,90,.55)' },
  icon: { width: SONG3D_REPLAY_ICON, height: SONG3D_REPLAY_ICON, marginRight: SONG3D_REPLAY_ICON_GAP },
  label: { color: INK },
  wrap: { flexShrink: 1, textAlign: 'center' },
  pending: { opacity: 0 },
  // Wide on purpose: on the web a one-line Text is capped at its parent's width (max-width 100%), so a narrow box
  // would measure every label as 0 and the band would draw bare icons.
  measurer: { position: 'absolute', left: -10000, top: 0, width: SONG3D_MEASURER_WIDTH, opacity: 0 },
  measured: { position: 'absolute', left: 0, top: 0, alignSelf: 'flex-start' },
};
