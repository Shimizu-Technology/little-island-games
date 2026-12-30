import { Text } from "./Text";
import React, { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { stillGesture } from "./stillPress";
import {
  Animated,
  BackHandler,
  Keyboard,
  KeyboardAvoidingView,
  LayoutChangeEvent,
  Modal,
  PanResponder,
  Pressable,
  PressableProps,
  ScrollView,
  StyleProp,
  StyleSheet,
  Switch,
  View,
  ViewStyle,
  TextStyle,
  TextProps,
  Platform,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as fonts from "../ui/fonts";
import { SHEET_ORIENTATIONS } from "../ui/orientations";
import { Icon, IconName } from "./Icon";
import { easeOut, nativeDriver, useReducedMotion } from "./motion";
import { sendReaderTo } from "./readerFocus";
import { useSheetPresence } from "./sheetPresence";
import { LARGE_TEXT } from "./wordFit";
export const C = {
  ink: "#3D2B24",
  muted: "#665247",
  cream: "#FFF6E5",
  paper: "#FFFDF8",
  line: "#E8D8BE",
  teal: "#1E6B66",
  soft: "#FFF0D2",
  /** WCAG AA coral foreground for text, icons, and accents on paper/cream. */
  coral: "#C0442B",
  /** Bright coral fill surface (primary buttons, badges) paired with C.ink text. */
  coralFill: "#FF7A5C",
  gold: "#E1B251",
  blue: "#386C9A",
  /** Success surface (finished rounds, matched cards, found letters). */
  success: "#E2F2E4",
  /** Neutral status surface. */
  sand: "#F6EBD4",
  /** Error text on cream. */
  error: "#A33B22",
};
export const font = Platform.OS === "ios" ? "AvenirNext-Regular" : undefined;

const readNunitoLoaded: () => boolean =
  typeof fonts.useNunitoLoaded === "function" ? fonts.useNunitoLoaded : () => false;

const nunitoFamily = {
  "600": "Nunito_600SemiBold",
  "700": "Nunito_700Bold",
  "800": "Nunito_800ExtraBold",
} as const;

/** Guards Nunito until loaded and matches explicit bold weights without breaking monospace faces. */
function useNunitoStyle(baseWeight: keyof typeof nunitoFamily, extraStyle?: StyleProp<TextStyle>): TextStyle | undefined {
  const loaded = readNunitoLoaded();
  if (!loaded) return undefined;
  const flat = extraStyle ? (StyleSheet.flatten(extraStyle) as TextStyle | undefined) : undefined;
  if (flat?.fontFamily && flat.fontFamily !== font) return undefined;
  const w = flat?.fontWeight;
  const family =
    w === "900"
      ? "Nunito_900Black"
      : w === "800"
        ? "Nunito_800ExtraBold"
        : w === "700" || w === "bold"
          ? "Nunito_700Bold"
          : nunitoFamily[baseWeight];
  return { fontFamily: family, fontWeight: "normal" };
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
/**
 * Press feedback: scale to 0.97 on touch-down (fast ease-out) and settle back.
 * Instant visual confirmation that the app heard the tap; no delay before the action.
 */
export function usePressScale(amount = 0.97) {
  const [scale] = useState(() => new Animated.Value(1));
  const reduced = useReducedMotion();
  const to = (value: number, duration: number) =>
    Animated.timing(scale, { toValue: value, duration, easing: easeOut, useNativeDriver: nativeDriver }).start();
  return {
    scale,
    onPressIn: () => {
      if (!reduced) to(amount, 90);
    },
    onPressOut: () => to(1, 160),
  };
}
/** A Pressable whose whole surface scales on press. Use for board cells, cards and tiles. */
export function PressableScale({
  style,
  amount,
  children,
  ...rest
}: Omit<PressableProps, "style"> & { style?: ViewStyle | (ViewStyle | false | null | undefined)[]; amount?: number; ref?: React.Ref<View> }) {
  const press = usePressScale(amount);
  const [focused, setFocused] = useState(false);
  return (
    <AnimatedPressable
      {...rest}
      onPressIn={(e) => {
        press.onPressIn();
        rest.onPressIn?.(e);
      }}
      onPressOut={(e) => {
        press.onPressOut();
        rest.onPressOut?.(e);
      }}
      onFocus={(e) => {
        setFocused(true);
        rest.onFocus?.(e);
      }}
      onBlur={(e) => {
        setFocused(false);
        rest.onBlur?.(e);
      }}
      style={[
        style,
        { transform: [{ scale: press.scale }] },
        focused && { outlineColor: C.blue, outlineWidth: 3, outlineStyle: "solid" },
      ]}
    >
      {children as React.ReactNode}
    </AnimatedPressable>
  );
}
export function Label({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  const nunito = useNunitoStyle("800", style);
  return <Text style={[styles.label, style, nunito]}>{children}</Text>;
}
export function Copy({ children, style, ...props }: TextProps) {
  const nunito = useNunitoStyle("600", style);
  return <Text {...props} style={[styles.copy, style, nunito]}>{children}</Text>;
}
export function Heading({ children, style, maxFontSizeMultiplier, ref, onLayout, onTextLayout }: { children: React.ReactNode; style?: StyleProp<TextStyle>; maxFontSizeMultiplier?: number; ref?: React.Ref<React.ComponentRef<typeof Text>>; onLayout?: TextProps["onLayout"]; onTextLayout?: TextProps["onTextLayout"] }) {
  const nunito = useNunitoStyle("800", style);
  return (
    <Text ref={ref} {...onLayout && { onLayout }} {...onTextLayout && { onTextLayout }} accessibilityRole="header" maxFontSizeMultiplier={maxFontSizeMultiplier} style={[styles.heading, style, nunito]}>
      {children}
    </Text>
  );
}
/** A text field's padding and border (`styles.input`), and a button's: its vertical padding, a compact one's, and a quiet
 * button's bottom border (`styles.button`, `styles.quiet`). The start card's first view lets a box lose its own bottom
 * padding under the edge, never its words (`startPieceInset`), so it reads them from here. */
export const INPUT_PADDING = 15, INPUT_BORDER = 1;
export const BUTTON_PADDING_V = 12, BUTTON_COMPACT_PADDING_V = 9, QUIET_BORDER_BOTTOM = 2;
export function Button({
  children,
  onPress,
  quiet = false,
  disabled = false,
  selected = false,
  compact = false,
  label,
  icon,
  leading,
  style,
  textStyle,
  numberOfLines,
  maxFontSizeMultiplier,
  stillOnly = false,
  pressRef,
}: {
  children: React.ReactNode;
  onPress: () => void;
  quiet?: boolean;
  disabled?: boolean;
  selected?: boolean;
  compact?: boolean;
  label?: string;
  icon?: IconName;
  leading?: React.ReactNode;
  style?: ViewStyle;
  textStyle?: TextStyle;
  numberOfLines?: number;
  maxFontSizeMultiplier?: number;
  /** Press only when the finger did not slide: for keys beside a board or a scrolling page. */
  stillOnly?: boolean;
  /** The button's own view, for a sheet that gives it the focus (`Sheet` `focusOnOpen`). */
  pressRef?: React.Ref<View>;
}) {
  const [pressed, setPressed] = useState(false);
  const [still] = useState(stillGesture);
  const nunito = useNunitoStyle("800", textStyle);
  const textColor = selected ? C.paper : C.ink;
  return (
    <PressableScale
      {...pressRef && { ref: pressRef }}
      onPressIn={(e) => { setPressed(true); if (stillOnly) still.onPressIn(e); }}
      onPressOut={() => setPressed(false)}
      onPressMove={stillOnly ? still.onPressMove : undefined}
      onTouchStart={stillOnly ? still.onTouchStart : undefined}
      onTouchMove={stillOnly ? still.onTouchMove : undefined}
      onTouchEnd={stillOnly ? still.onTouchEnd : undefined}
      onTouchCancel={stillOnly ? still.onTouchCancel : undefined}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      onPress={stillOnly ? () => { if (still.take()) onPress(); } : onPress}
      style={[
        styles.button,
        quiet && styles.quiet,
        compact && { minHeight: 44, paddingHorizontal: 13, paddingVertical: BUTTON_COMPACT_PADDING_V },
        selected && { backgroundColor: C.teal, borderColor: "#144F4B" },
        disabled && { opacity: 0.45 },
        pressed && { opacity: 0.85 },
        icon || leading ? { flexDirection: "row", gap: 7 } : null,
        style ?? null,
      ]}
    >
      {leading}
      {icon && <Icon name={icon} size={compact ? 18 : 20} color={typeof textStyle?.color === "string" ? textStyle.color : textColor} />}
      <Text maxFontSizeMultiplier={maxFontSizeMultiplier} numberOfLines={numberOfLines} style={[styles.buttonText, { color: textColor }, textStyle, nunito]}>{children}</Text>
    </PressableScale>
  );
}
/** A 44pt round control with an icon and a required spoken label. */
export function IconButton({
  icon,
  label,
  onPress,
  disabled = false,
  selected = false,
  size = 44,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  selected?: boolean;
  size?: number;
}) {
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      onPress={onPress}
      amount={0.92}
      hitSlop={4}
      style={[
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: selected ? C.teal : C.paper,
          borderWidth: 1,
          borderColor: selected ? C.teal : C.line,
        },
        disabled && { opacity: 0.45 },
      ]}
    >
      <Icon name={icon} size={Math.round(size * 0.5)} color={selected ? C.paper : C.ink} />
    </PressableScale>
  );
}
export function Chip({
  children,
  onPress,
  selected = false,
  disabled = false,
  maxFontSizeMultiplier,
  numberOfLines,
  label,
}: {
  children: React.ReactNode;
  onPress: () => void;
  selected?: boolean;
  disabled?: boolean;
  maxFontSizeMultiplier?: number;
  /** A person's name or any text of unknown length: one line within the chip's column, ending in an ellipsis. Give `label` the full text. */
  numberOfLines?: number;
  label?: string;
}) {
  return (
    <Button
      onPress={onPress}
      quiet
      selected={selected}
      disabled={disabled}
      maxFontSizeMultiplier={maxFontSizeMultiplier}
      numberOfLines={numberOfLines}
      label={label}
      textStyle={numberOfLines ? { flexShrink: 1 } : undefined}
      style={{ borderRadius: 24, paddingHorizontal: 16, minHeight: 44, flexShrink: numberOfLines ? 1 : 0, ...(numberOfLines ? { maxWidth: "100%" } : {}) }}
    >
      {children}
    </Button>
  );
}
/** The layout props a card gives a piece it measures: its ref and its layout callback, and a text's lines. */
export type MeasureProps = { ref?: (node: unknown) => void; onLayout?: (event: LayoutChangeEvent) => void };
export type TextMeasureProps = MeasureProps & { onTextLayout?: TextProps["onTextLayout"] };
/** What a card gives a component whose parts it measures one by one (the start card's first view): each part's props,
 * by its name, for a view and for a text (whose lines are measured too). */
export type Measure = { view: (part: string) => MeasureProps | undefined; text: (part: string) => TextMeasureProps | undefined };
/**
 * A labelled on/off setting row. The whole row is the one switch, at least 44 pt tall and as wide as its words, so a
 * small finger can't miss it: the switch at its end is only the picture of it. On iOS and Android that picture is the
 * platform switch (about 51×31 pt on iOS, its native size), kept out of touch and out of the screen reader so
 * VoiceOver and TalkBack meet one element: the row, with its label, its on or off state, and the detail as a hint.
 * React Native Web's Switch is always a checkbox of its own with a keyboard stop, so the web draws the picture instead.
 */
export function ToggleRow({
  label,
  detail,
  value,
  disabled,
  onChange,
  measure,
}: {
  label: string;
  detail?: string;
  value: boolean;
  disabled?: boolean;
  onChange: (value: boolean) => void;
  /** The row, and its label, detail and switch, each measured for a card (the start card's first view). */
  measure?: Measure;
}) {
  // At accessibility text sizes a switch beside the words leaves them a word or two per line, so it moves below.
  const stacked = useWindowDimensions().fontScale >= LARGE_TEXT;
  const nunito = useNunitoStyle("700");
  const [focused, setFocused] = useState(false);
  const toggle = () => { if (!disabled) onChange(!value); };
  // Web counts only Enter as a press on a role other than button; a switch also turns over on Space.
  const keyDown = (event: { key?: string; preventDefault?: () => void }) => {
    if (event.key !== " " && event.key !== "Spacebar") return;
    event.preventDefault?.();
    toggle();
  };
  // The web drops accessibilityHint, and a switch's own name hides the words inside it, so the detail is tied to the row by id.
  const detailId = `toggle-detail-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const webProps = (Platform.OS === "web" ? { onKeyDown: keyDown, ...(detail ? { "aria-describedby": detailId } : {}) } : {}) as object;
  return (
    <Pressable
      {...measure?.view("row")}
      testID="toggle-row"
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityHint={detail}
      accessibilityState={{ checked: value, disabled: !!disabled }}
      aria-checked={value}
      disabled={disabled}
      onPress={toggle}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={[
        stacked ? { gap: 10 } : styles.row,
        { minHeight: 44, backgroundColor: C.paper, borderRadius: 16, borderWidth: 1, borderColor: C.line, padding: 14 },
        !stacked && { gap: 12 },
        focused && { outlineColor: C.blue, outlineWidth: 3, outlineStyle: "solid" },
      ]}
      {...webProps}
    >
      <View style={stacked ? undefined : { flex: 1 }}>
        <Text {...measure?.text("label")} style={[{ fontFamily: font, fontSize: 17, fontWeight: "700", color: C.ink }, nunito]}>{label}</Text>
        {detail && <Copy {...measure?.text("detail")} nativeID={detailId} style={{ fontSize: 13, lineHeight: 18 }}>{detail}</Copy>}
      </View>
      <View
        {...measure?.view("switch")}
        testID="toggle-picture"
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={stacked ? { alignSelf: "flex-start" } : undefined}
      >
        {Platform.OS === "web" ? (
          <View
            aria-hidden
            style={{
              width: 48, height: 28, borderRadius: 14, padding: 3, justifyContent: "center",
              alignItems: value ? "flex-end" : "flex-start",
              backgroundColor: value ? C.teal : "#DFCEB4",
              opacity: disabled ? 0.5 : 1,
            }}
          >
            <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: "#FFFDF8", boxShadow: "0 1px 2px rgba(61, 43, 36, 0.3)" }} />
          </View>
        ) : (
          <Switch
            value={value}
            disabled={disabled}
            trackColor={{ true: C.teal, false: "#DFCEB4" }}
            thumbColor="#FFFDF8"
            ios_backgroundColor="#DFCEB4"
          />
        )}
      </View>
    </Pressable>
  );
}
/**
 * Compact game bar: back, the game's name, then sound and help as icons.
 * Keeps the board as the first big thing on screen.
 */
export function GameHeader({
  title,
  onBack,
  backLabel = "Games",
  sound,
  onHelp,
  children,
  titleMax,
}: {
  title: string;
  onBack: () => void;
  backLabel?: string;
  sound?: { on: boolean; toggle: () => void };
  onHelp?: () => void;
  children?: React.ReactNode;
  /**
   * Large-text bar: Back becomes an icon like Sound and Help, and the title stops growing at this multiplier
   * (where its longest word still fits) and wraps between words onto two lines instead of shrinking to "Crab Com…".
   */
  titleMax?: number;
}) {
  const { width, fontScale } = useWindowDimensions();
  const backName = backLabel === "Leave" ? "Leave this round" : backLabel === "Back" ? "Go back" : `Back to ${backLabel.toLowerCase()}`;
  const nunito = useNunitoStyle("800");
  const hasExtra = React.Children.toArray(children).length > 0;
  const large = fontScale >= LARGE_TEXT;
  const compactExtra = hasExtra && (width < 520 || large || !!titleMax);
  const iconBack = !!titleMax || (compactExtra && large);
  const effectiveTitleMax = titleMax ?? (compactExtra && large ? 1.5 : undefined);
  const backButton = iconBack ? (
    <IconButton icon="back" label={backName} onPress={onBack} />
  ) : (
    <Button compact quiet icon="back" label={backName} onPress={onBack} style={{ paddingLeft: 9 }}>
      {backLabel}
    </Button>
  );
  const heading = effectiveTitleMax ? (
    <Text accessibilityRole="header" numberOfLines={2} maxFontSizeMultiplier={effectiveTitleMax} style={[styles.heading, { flex: 1, minWidth: 0, fontSize: 21, letterSpacing: -0.3 }, nunito]}>
      {title}
    </Text>
  ) : (
    <Text accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={[styles.heading, { flex: 1, minWidth: 0, fontSize: 21, letterSpacing: -0.3 }, nunito]}>
      {title}
    </Text>
  );
  const trailing = (
    <>
      {children}
      {sound && (
        <IconButton
          icon={sound.on ? "sound-on" : "sound-off"}
          label={sound.on ? "Sound on. Turn sound off" : "Sound off. Turn sound on"}
          onPress={sound.toggle}
        />
      )}
      {onHelp && <IconButton icon="help" label={`How to play ${title}`} onPress={onHelp} />}
    </>
  );
  if (compactExtra) {
    return (
      <View testID="game-header-compact" style={{ paddingVertical: 8, gap: 8 }}>
        <View style={[styles.row, { gap: 8 }]}>
          {backButton}
          {heading}
        </View>
        <View style={[styles.row, { gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }]}>
          {trailing}
        </View>
      </View>
    );
  }
  return (
    <View style={[styles.row, { paddingVertical: 8, gap: 8 }]}>
      {backButton}
      {heading}
      {trailing}
    </View>
  );
}
/** How a sheet's own content hands it a footer: each `SheetFooter` sets its own, and takes away only its own. */
type PinnedFooter = { owner: object; footer: React.ReactNode } | null;
const SheetFooterSlot = createContext<React.Dispatch<React.SetStateAction<PinnedFooter>> | null>(null);
/**
 * Pins its children at the bottom of the sheet around it, for content that owns the sheet's primary action (a
 * lesson's start button). The action then shows without scrolling, however tall the content is. A sheet whose
 * caller has the action passes `footer` instead. Outside a sheet, the children are drawn in place. A sheet shows
 * one footer, the latest; one that unmounts after another took its place leaves that one alone.
 */
export function SheetFooter({ children }: { children: React.ReactNode }) {
  const pin = useContext(SheetFooterSlot), [owner] = useState(() => ({}));
  useLayoutEffect(() => { pin?.({ owner, footer: children }); }, [pin, owner, children]);
  useLayoutEffect(() => () => pin?.(now => now?.owner === owner ? null : now), [pin, owner]);
  return pin ? null : <>{children}</>;
}
/** The space after a sheet's last control, above the safe area's bottom inset (a phone sheet's home bar). */
export const SHEET_END_SPACE = 16;
/**
 * "More below", a slim strip under a sheet's scroll view while some of its content is still below the view's bottom
 * edge: an arrow and a short label in the normal layout, never over the content, so a tap there touches nothing and a
 * hidden control is never under it. It goes once the content's end is in view. A screen reader, which scrolls by itself,
 * skips it. The arcade start card's own strip (ArcadeScreen's StartMore) looks the same. On a phone sheet with no
 * footer it is the sheet's last view, so it keeps clear of the home bar (`bottom`, the safe area's bottom inset).
 */
function SheetMore({ bottom }: { bottom: number }) {
  const { fontScale } = useWindowDimensions();
  const scale = Math.min(Math.max(1, fontScale || 1), 1.5);
  return <View testID="sheet-more" aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingTop: 1, paddingBottom: 3 + bottom, backgroundColor: C.cream }}>
    <Icon name="down" size={Math.round(14 * scale)} color={C.muted}/>
    <Text maxFontSizeMultiplier={1.5} style={{ fontFamily: font, color: C.muted, fontSize: 12, lineHeight: 16, fontWeight: "800" }}>More below</Text>
  </View>;
}
/**
 * Bottom sheet on phones, centred card on tablets. The primary action goes in `footer`,
 * which stays pinned above the keyboard and never scrolls out of reach.
 */
export function Sheet({
  visible,
  onClose,
  title,
  children,
  footer: ownFooter,
  scrollKey,
  presence = true,
  fill = false,
  overGame = false,
  returnFocusTo,
  focusOnOpen,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  scrollKey?: string | number;
  /** Auto-presented sheets that wait for others (the islander creator) opt out. */
  presence?: boolean;
  /** Use the whole sheet and let the content manage its own scrolling, so pinned content stays pinned. */
  fill?: boolean;
  /**
   * For a sheet that closes onto a running game. Drawn in the screen itself, not in a native modal: a closing modal
   * takes every touch until it has gone, and iOS can lose its dismissal and leave an unseen one blocking the game.
   * This one lets touches through from the moment it starts to close. Render it directly inside a full-screen parent.
   */
  overGame?: boolean;
  /**
   * Web only: where the keyboard focus goes once the sheet has closed, in place of the control that opened it (the
   * Pause sheet hands it to the round's play surface). Asked after the sheet has gone; null keeps the usual return.
   * Every other sheet leaves it out. iOS and Android ignore it.
   */
  returnFocusTo?: () => HTMLElement | null;
  /**
   * A button in the sheet to give the focus to as it opens (the Pause sheet, back from How to play, gives its How to
   * play button), asked once each time it opens; null keeps the usual focus. On iOS and Android it is used only by an
   * `overGame` sheet: VoiceOver and TalkBack go to it, in place of the title, once the open animation has finished (a
   * native modal sends the reader to itself, and ignores it). On the web the keyboard focus moves to it a task after the
   * sheet opens, once the browser's modal has taken the focus; null leaves it where the modal put it.
   */
  focusOnOpen?: () => View | null;
}) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const nunito = useNunitoStyle("800");
  const wide = width >= 600;
  // The browser's modal has no such trouble and keeps the keyboard focus inside, so the web uses it and closes it at once.
  const web = Platform.OS === "web", inScreen = overGame && !web, atOnce = overGame && web;
  const [shown, setShown] = useState(visible);
  const [pinned, setPinned] = useState<PinnedFooter>(null), footer = ownFooter ?? pinned?.footer;
  useSheetPresence(shown, presence);
  const heading = useRef<React.ComponentRef<typeof Text>>(null);
  // "More below": the scroll view's height, its content's height and how far it is scrolled. Showing the strip shortens
  // the scroll view and hiding it at the content's end lengthens it, and neither undoes the other: shown, more of the
  // content is below the edge than before; hidden at the end, the content's end stays in view.
  const extent = useRef({ view: 0, content: 0, y: 0 }), [more, setMore] = useState(false);
  const measureMore = useCallback(() => {
    const box = extent.current, next = box.view > 0 && box.content - box.y > box.view + 1;
    setMore(previous => previous === next ? previous : next);
  }, []);
  // A sheet that closes, turns into a `fill` sheet or changes `scrollKey` gets a new scroll view, which starts at the
  // top and reports its sizes again: what the old one reported (how far it was scrolled, above all) goes with it.
  useLayoutEffect(() => {
    extent.current = { view: 0, content: 0, y: 0 };
    // eslint-disable-next-line react-hooks/set-state-in-effect -- The strip goes with the scroll view it measured.
    setMore(false);
  }, [shown, fill, scrollKey]);
  const [progress] = useState(() => new Animated.Value(visible ? 1 : 0));
  const focusTarget = useRef(focusOnOpen);
  useLayoutEffect(() => { focusTarget.current = focusOnOpen; }, [focusOnOpen]);
  const [drag] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (visible) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Keeps the modal mounted while its exit animation plays.
      setShown(true);
      drag.setValue(0);
      Animated.timing(progress, {
        toValue: 1,
        duration: reduced ? 150 : 260,
        easing: easeOut,
        useNativeDriver: nativeDriver,
      }).start(({ finished }) => {
        // A native modal sends a screen reader to itself. This waits until it can be seen, or the reader passes it over.
        if (finished && inScreen) sendReaderTo(focusTarget.current?.() ?? heading.current);
      });
    } else if (atOnce) {
      progress.setValue(0);
      setShown(false);
    } else {
      Animated.timing(progress, {
        toValue: 0,
        duration: reduced ? 120 : 180,
        easing: easeOut,
        useNativeDriver: nativeDriver,
      }).start(({ finished }) => {
        if (finished) setShown(false);
      });
    }
  }, [visible, inScreen, atOnce, reduced, progress, drag]);
  // On the web the browser's modal takes the focus as it opens; a sheet with `focusOnOpen` then moves it to that button.
  useEffect(() => {
    if (!visible || !web || !focusTarget.current) return;
    const move = setTimeout(() => { (focusTarget.current?.() as unknown as { focus?: () => void } | null)?.focus?.(); }, 0);
    return () => clearTimeout(move);
  }, [visible, web]);
  // The modal hands focus back to its opener as it leaves the page, and so does the page cover (webModalCover.ts) a
  // moment later, in a microtask. A sheet with `returnFocusTo` moves it on from there, in the next task, once both have
  // run, and only if focus is still where they left it: on the opener, on nothing, or in the sheet that has gone. Focus
  // the child moved on purpose in between stays put. The target is asked either way, so its owner can let go of its
  // choice; reopening or unmounting the sheet before then calls the move off.
  const returnTo = useRef(returnFocusTo);
  useLayoutEffect(() => { returnTo.current = returnFocusTo; }, [returnFocusTo]);
  const refocus = useRef<ReturnType<typeof setTimeout> | undefined>(undefined), opener = useRef<Element | null>(null);
  useLayoutEffect(() => {
    if (!visible) return;
    clearTimeout(refocus.current);
    // Before the modal takes the focus: the control that opened the sheet.
    if (web && typeof document !== "undefined") opener.current = document.activeElement;
  }, [visible, web]);
  useEffect(() => () => clearTimeout(refocus.current), []);
  const dismissed = useCallback(() => {
    clearTimeout(refocus.current);
    refocus.current = setTimeout(() => {
      const target = returnTo.current?.(), now = typeof document === "undefined" ? null : document.activeElement;
      const untouched = !now || now === document.body || now === opener.current || !now.isConnected;
      if (target && untouched) target.focus();
    }, 0);
  }, []);
  // A native modal also puts the keyboard away and closes with Android's Back.
  const close = useRef(onClose);
  useLayoutEffect(() => { close.current = onClose; }, [onClose]);
  useEffect(() => {
    if (!inScreen || !visible) return;
    Keyboard.dismiss();
    const back = BackHandler.addEventListener("hardwareBackPress", () => { close.current(); return true; });
    return () => back.remove();
  }, [inScreen, visible]);
  // Swipe the grabber/title down to dismiss (phone sheets only).
  const pan = useMemo(
    () =>
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => g.dy > 6 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderMove: (_, g) => drag.setValue(Math.max(0, g.dy)),
      onPanResponderRelease: (_, g) => {
        if (g.dy > 90 || g.vy > 0.9) onClose();
        else Animated.spring(drag, { toValue: 0, useNativeDriver: nativeDriver, bounciness: 0 }).start();
      },
      onPanResponderTerminate: () => Animated.spring(drag, { toValue: 0, useNativeDriver: nativeDriver, bounciness: 0 }).start(),
    }),
    [drag, onClose]
  );
  const enter = reduced
    ? []
    : wide
      ? [{ scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }]
      : [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [56, 0] }) }];
  const body = (
    <SheetFooterSlot.Provider value={setPinned}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(61,43,36,.36)", opacity: progress }]}>
        <Pressable accessible={false} importantForAccessibility="no" tabIndex={-1} style={StyleSheet.absoluteFill} onPress={onClose} />
      </Animated.View>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        pointerEvents="box-none"
        style={{
          flex: 1,
          justifyContent: wide ? "center" : "flex-end",
          alignItems: "center",
          paddingTop: insets.top + 12,
          paddingHorizontal: wide ? 24 : 0,
          paddingBottom: wide ? insets.bottom + 12 : 0,
        }}
      >
        <Animated.View
          accessibilityViewIsModal
          style={[
            styles.sheet,
            wide
              ? { borderRadius: 26 }
              : { borderTopLeftRadius: 26, borderTopRightRadius: 26, borderBottomLeftRadius: 0, borderBottomRightRadius: 0, maxWidth: undefined },
            fill && { flex: 1, maxWidth: wide ? 900 : undefined },
            { opacity: progress, transform: [...enter, { translateY: drag }] },
          ]}
        >
          <View {...(wide ? {} : pan.panHandlers)} style={{ paddingTop: wide ? 20 : 8, paddingHorizontal: 22 }}>
            {!wide && <View style={styles.grabber} />}
            <View style={styles.row}>
              <Text ref={heading} accessibilityRole="header" maxFontSizeMultiplier={1.3} style={[styles.heading, { fontSize: 24, flex: 1 }, nunito]}>{title}</Text>
              <Button maxFontSizeMultiplier={1.3} compact quiet onPress={onClose} label={`Close ${title}`}>
                Close
              </Button>
            </View>
          </View>
          {fill ? <View style={{ flex: 1, minHeight: 0, paddingTop: 10, paddingBottom: 8, paddingHorizontal: 14 }}>{children}</View> : <ScrollView key={scrollKey}
            style={{ flexShrink: 1 }}
            keyboardShouldPersistTaps="handled"
            onLayout={event => { extent.current.view = event.nativeEvent.layout.height; measureMore(); }}
            onContentSizeChange={(_, tall) => { extent.current.content = tall; measureMore(); }}
            onScroll={event => { extent.current.y = event.nativeEvent.contentOffset.y; measureMore(); }}
            scrollEventThrottle={32}
            contentContainerStyle={{ paddingTop: 16, paddingBottom: footer ? 8 : SHEET_END_SPACE + (wide ? 0 : insets.bottom), paddingHorizontal: 22, gap: 16 }}
          >
            {children}
          </ScrollView>}
          {!fill && more && <SheetMore bottom={footer || wide ? 0 : insets.bottom}/>}
          {footer && (
            <View style={[styles.sheetFooter, { paddingBottom: wide ? 18 : Math.max(insets.bottom, 14) }]}>{footer}</View>
          )}
        </Animated.View>
      </KeyboardAvoidingView>
    </SheetFooterSlot.Provider>
  );
  if (inScreen) return shown ? (
    <View
      testID="sheet-over-game"
      pointerEvents={visible ? "auto" : "none"}
      accessibilityViewIsModal={visible}
      accessibilityElementsHidden={!visible}
      importantForAccessibility={visible ? "auto" : "no-hide-descendants"}
      onAccessibilityEscape={onClose}
      style={[StyleSheet.absoluteFill, { zIndex: 100 }]}
    >
      {body}
    </View>
  ) : null;
  return <Modal visible={shown} transparent animationType="none" onRequestClose={onClose} onDismiss={web && returnFocusTo ? dismissed : undefined} statusBarTranslucent supportedOrientations={SHEET_ORIENTATIONS}>{body}</Modal>;
}
export function Status({ title, detail, success = false }: { title: string; detail?: string; success?: boolean }) {
  return (
    <View accessibilityLiveRegion="polite" style={[styles.status, success && { backgroundColor: C.success }]}>
      <Heading style={{ fontSize: 20 }}>{title}</Heading>
      {detail && <Copy style={{ marginTop: 4, fontSize: 14, lineHeight: 21 }}>{detail}</Copy>}
    </View>
  );
}
export function Controls({ children }: { children: React.ReactNode }) {
  return <View style={[styles.row, { flexWrap: "wrap", justifyContent: "center", marginTop: 18 }]}>{children}</View>;
}
export const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: C.cream },
  content: { width: "100%", maxWidth: 1080, alignSelf: "center", paddingHorizontal: 22, paddingBottom: 36 },
  heading: { fontFamily: font, fontSize: 32, fontWeight: "700", color: C.ink, letterSpacing: -0.6 },
  copy: { fontFamily: font, fontSize: 16, lineHeight: 25, color: C.muted },
  label: {
    fontFamily: font,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1.6,
    textTransform: "uppercase",
    color: C.teal,
  },
  button: {
    minHeight: 48,
    paddingHorizontal: 20,
    paddingVertical: BUTTON_PADDING_V,
    borderRadius: 16,
    borderWidth: 1,
    borderBottomWidth: 3,
    borderColor: "#E06346",
    backgroundColor: C.coralFill,
    alignItems: "center",
    justifyContent: "center",
  },
  quiet: { backgroundColor: C.paper, borderColor: C.line, borderBottomWidth: QUIET_BORDER_BOTTOM },
  buttonText: { fontFamily: font, fontSize: 15, fontWeight: "800", color: C.ink },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(61,43,36,.36)",
    justifyContent: "center",
    alignItems: "center",
    padding: 18,
  },
  sheet: { width: "100%", maxWidth: 560, flexShrink: 1, borderRadius: 26, backgroundColor: C.cream, overflow: "hidden" },
  grabber: { alignSelf: "center", width: 40, height: 5, borderRadius: 3, backgroundColor: "#D7C5AA", marginBottom: 10 },
  sheetFooter: { paddingHorizontal: 22, paddingTop: 12, gap: 10, backgroundColor: C.cream, borderTopWidth: 1, borderTopColor: C.line },
  status: { alignSelf: "stretch", padding: 12, borderRadius: 16, backgroundColor: C.sand, marginBottom: 12 },
  board: { alignSelf: "center", overflow: "hidden", borderRadius: 20, borderWidth: 2, borderColor: C.ink },
  input: {
    borderWidth: INPUT_BORDER,
    borderColor: C.line,
    borderRadius: 14,
    padding: INPUT_PADDING,
    fontFamily: font,
    fontSize: 18,
    color: C.ink,
    backgroundColor: C.paper,
    minHeight: 52,
  },
});
