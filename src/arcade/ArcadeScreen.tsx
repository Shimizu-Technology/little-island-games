import { terminalBelongs } from './terminal';
import { DareChoice, DareResult } from './DareCard';
import { arcadeDare, daresFor, dareMet } from './dares';
import { dareMarked } from './saveAction';
import { learningComfort } from '../state/validation';
import { sendReaderTo } from "../components/readerFocus";
import { BadgeResultCard } from '../badges/ResultCard';
import { theme } from '../ui/theme';
import { useNunitoLoaded } from '../ui/fonts';
import { Companion } from "../islander/Companion";
import { LearnerChip } from "../personalization/LearnerChip";
import { bestLabel, bestScope, closetTitle, counted, freePlayBest, nextLevelId, nextStarGoal, shownWorlds } from "./presentation";
import { ShellMedal } from "./games/fruit-bat-flight/Art";
import { useIslandAtmosphere, atmosphereFlightPalette } from "../atmosphere/useIslandAtmosphere";
import { AtmosphereHeader } from "../atmosphere/AtmosphereHeader";
import { GlobalWeatherLayer } from "../atmosphere/GlobalWeatherLayer";
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Animated, Platform, ScrollView, TextInput, View, useWindowDimensions, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { easeOut, nativeDriver, useReducedMotion } from "../components/motion";
import { useScreenReader } from "../components/screenReader";
import { FirstFrame } from "./kit3d/firstFrame";
import { CoverGesture } from "./kit3d/coverGesture";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { newMatch, settle, type Match } from "../games/match";
import { FamilySetup, type ArcadeFamily } from "./FamilySetup";
import { partnerChips, partnerFor, savedLearners, type PartnerChoice } from "./familyLearners";
import { PlayScene } from "./PlayScene";
import { PlayTeaching } from "./PlayTeaching";
import { router, useNavigation } from "expo-router";
import { Button, Chip, Copy, Heading, IconButton, PressableScale, Sheet, ToggleRow, styles, type Measure } from "../components/ui";
import { Settings } from "../components/Settings";
import { CHROME_MAX, LARGE_TEXT, wordFitMultiplier, wordsFit, wordWidth } from "../components/wordFit";
import { roundHeaderText } from "./roundHeaderFit";
import { Text, TextFit, entryRegion } from "../components/Text";
import { SaveStatus } from "../components/SaveStatus";
import { Icon } from "../components/Icon";
import Svg, { Rect } from "react-native-svg";
import { ArcadeScene } from "./Scene";
import { Hero, StarReveal } from "./Juice";
import { StartPieces, startFirstView } from "./startPieces";
import { ChestArt } from "./TreasureArt";
import { activeLearner } from "../learn/learners";
import { useStore } from "../state/Store";
import { reefSeal, type ReefRecord, type ReefSeal } from "../state/reefRecords";
import { GameIcon } from "../components/GameIcon";
import { ArcadeIsland, StarDisplay } from "./Art";
import { TreasureChest } from "./Chest";
import { OutfitCloset, StickerBook } from "./Collection";
import { LevelMap } from "./LevelMap";
import { Teaching } from "./Teaching";
import { useArcadeAudio } from "./audio";
import { acknowledgeArcadeBreak, arcadeBreakDue, markArcadePlaying } from "./breakClock";
import { useArcadeForeground } from "./loop";
import { arcadeShelfGames } from "./registry";
import { arcadePlays, type ArcadeHeaderMode, type ArcadeFixedResult, type ArcadeSavedReef } from "./plays";
import { playSurfaceIn } from "./playSurface";
import { arcadeLearner, gameProgress, levelOpen, endlessOpen, reefSessionHelped, withReefHelp, type ChestOffer, type ReefSession } from "./progress";
import { type ArcadeGame, type ArcadeLevel, type ArcadeResult, type LevelId, starCount } from "./types";
export { START_CUT_SLACK, START_GIVE_MARGIN, startFirstView, startPieceGive, startPieceInset, type StartPiece } from "./startPieces";
/** Run `then` once, at the next frame (where there are frames; otherwise once the current work is done). */
const nextFrame = (then: () => void) => { if (typeof requestAnimationFrame === "function") requestAnimationFrame(then); else queueMicrotask(then); };

const lobbyPaper = "#FFFDF7";
const lobbyBorder = "#E4D5BF";
const lobbyInk = theme.colors.frame;
const lobbyCard = {
  backgroundColor: lobbyPaper,
  borderRadius: 28,
  borderWidth: 1,
  borderColor: lobbyBorder,
  boxShadow: "0 4px 0 rgba(61, 43, 36, 0.16), 0 8px 18px rgba(61, 43, 36, 0.12)",
};

const SHELL_BG = "#FFF6E5";
const SHELL_PAPER = "#FFFDF8";
const SHELL_CREAM = "#FFF8EC";
const SHELL_BORDER = "#E8D8BE";
const SHELL_INK = theme.colors.frame;
const SHELL_MUTED = "#6A5246";
const SHELL_CORAL = theme.colors.coral;
const SHELL_LAGOON = theme.colors.lagoon;
const SHELL_CARD_SHADOW = "0 6px 0 rgba(61, 43, 36, 0.12), 0 12px 24px rgba(61, 43, 36, 0.08)";
/** The one line a refused Start shows on the card it came from (spec *Saves* item 5, W1). */
export const START_REFUSED = "Couldn’t start just now. Your saved reef is safe. Tap Start to try again.";
/** What Continue offers: a device record, or the family save's v2 session. */
type ReefOffer = { kind: "record"; record: ReefRecord } | { kind: "session"; session: ReefSession };
/** A device record's round counts as helped if Helper was on in it, or a Make Ten drop went past ten (U1). */
function recordHelped(record: ReefRecord) {
  // The Store checked this state with `validReef3DState` before it put the record in memory.
  const state = record.state as ArcadeSavedReef;
  return record.helped || !!state.helped || ("pastTen" in state && state.pastTen > 0);
}

/**
 * The longest a round's first picture keeps the view it started from on screen, in ms (`firstFrame`, plays.tsx). A
 * board's first frame takes a frame or two; one that has not drawn by then shows as it is, so the screen never freezes.
 */
export const ARCADE_FIRST_FRAME_LIMIT = 400;
/**
 * The start card's cover while a round's first picture is still to come: whose round, and `view`, the whole drawn copy
 * (header, card and dock, scrolled where the card was, with the words Start said), made once when Start is pressed and
 * drawn unchanged from then on, so nothing Start itself changes (a remembered name's chip, the saved-reef warning, the
 * Helper line) shows on the card while it leaves. It is let go once the round shows or the round goes.
 */
type RoundCover = { round: string; view: React.ReactNode };
/** On the web, takes a view's copy out of the page's focus order and pointer reach (`inert`). */
function inertOnWeb(node: View | null) {
  if (Platform.OS === "web") (node as unknown as { setAttribute?: (name: string, value: string) => void } | null)?.setAttribute?.("inert", "");
}
type DomNode = { setAttribute(name: string, value: string): void; removeAttribute(name: string): void };
/** On the web, a view's page element (react-native-web's views are elements). */
const domOf = (node: View | null) => (node as unknown as DomNode | null)?.setAttribute ? node as unknown as DomNode : null;
/** On the web, the browser's modals open on the page (each Sheet's page, drawn apart from the screen that opened it). */
const openDialogs = () => typeof document === "undefined" || typeof document.querySelectorAll !== "function" ? [] : Array.from(document.querySelectorAll('[role="dialog"]') as unknown as ArrayLike<DomNode>);
/** Every touch that comes down on a held view stays with it: the round below never gets one, nor takes one over. */
const HOLD_TOUCHES = { onStartShouldSetResponder: () => true, onMoveShouldSetResponder: () => true, onResponderTerminationRequest: () => false } as const;
/** What the held sheet's Close, "Hear how to play" and "I'm ready" do while the round is still to show: nothing. */
const stayHeld = () => {};
/** The result's entrance: a fade with a small rise (pt), in about a quarter second. */
export const RESULT_ENTRANCE_MS = 250, RESULT_RISE = 8;
/** Under Reduce Motion the result only fades, and sooner. */
export const RESULT_FADE_MS = 150;
/**
 * How drawn the result is on its first frame, before its fade (hub/card-entrance). The round's scene goes in the frame
 * the result comes, so a fade from nothing showed one frame of the bare page and its header between the game and the
 * card: a blank flash. From half drawn, the card is there on the very frame the scene goes, and settles from there.
 */
export const RESULT_ENTRANCE_FROM = 0.5;
/**
 * The result card's entrance: from half drawn (`RESULT_ENTRANCE_FROM`), a fade with an 8 pt rise, or under Reduce
 * Motion a plain fade with no movement. While a screen reader runs it appears at once, as it always has, so nothing is
 * read or focused before it can be seen. The result mounts and lays out in its first frame with everything it says and
 * every button, and appears when it always did: only how it is drawn changes, for a quarter second.
 */
function ResultEntrance({ reduced, still, fill, onLayout, nodeRef, children }: { reduced: boolean; still: boolean; fill: boolean; onLayout?: (event: LayoutChangeEvent) => void; nodeRef?: React.Ref<View>; children: React.ReactNode }) {
  const [shown] = useState(() => new Animated.Value(still ? 1 : RESULT_ENTRANCE_FROM));
  useEffect(() => {
    if (still) { shown.setValue(1); return; }
    const entrance = Animated.timing(shown, { toValue: 1, duration: reduced ? RESULT_FADE_MS : RESULT_ENTRANCE_MS, easing: easeOut, useNativeDriver: nativeDriver });
    let ended = false;
    entrance.start(() => { ended = true; });
    // The card can go before its entrance ends (Play again, the map): the animation still running goes with it.
    return () => { if (!ended) entrance.stop(); };
  }, [shown, reduced, still]);
  // The rise is made once for the card, and only where it moves (not under Reduce Motion, nor for a screen reader).
  const lift = useMemo(() => reduced || still ? null : shown.interpolate({ inputRange: [RESULT_ENTRANCE_FROM, 1], outputRange: [RESULT_RISE, 0] }), [shown, reduced, still]);
  const rise = lift && { transform: [{ translateY: lift }] };
  return <Animated.View ref={nodeRef} testID="arcade-result-entrance" onLayout={onLayout} style={[fill && { flex: 1 }, { opacity: shown }, rise]}>{children}</Animated.View>;
}

/** How far above the scroll view's bottom edge the result's buttons sit while they are pinned there. */
export const RESULT_PIN_MARGIN = 12;
/** How far the strip behind the pinned buttons reaches above them. */
export const RESULT_PIN_ABOVE = 10;
/**
 * The most of the scroll view the pinned buttons may take: half. Pinned, they and their strip cover the view's lower
 * part, so at most half of it is under them and the card always has the other half, enough for its title, stars and
 * score at the sizes where the buttons pin, while Next level stays in reach. Buttons taller than that (a short window at
 * a large text size, Fruit Bat's extra buttons there) are never pinned: they sit in their place after the card and are
 * reached by scrolling, with "More below" while the result goes on below the edge.
 */
export const RESULT_PIN_MAX_SHARE = 0.5;
/** Where the result's buttons' natural box ends in the scroll content: the sum of each measured place, and their height. */
const resultEnd = (r: { top: number; screen: number; column: number; actions: number; actionsH: number }) => r.top + r.screen + r.column + r.actions + r.actionsH;
/**
 * How far the result's buttons ride up (0 or less) with the scroll view `view` tall and scrolled `y`, their natural box
 * ending `end` down the content and `tall` high: just above the view's bottom edge while their place is below it, and
 * never for buttons that would take more than RESULT_PIN_MAX_SHARE of the view.
 */
export function resultLift(y: number, view: number, end: number, tall: number) {
  if (view <= 0 || tall <= 0 || tall > view * RESULT_PIN_MAX_SHARE) return 0;
  return Math.min(0, y + view - RESULT_PIN_MARGIN - end);
}
/**
 * How far to scroll so a control that has the keyboard focus clears the pinned buttons' strip (`pin`, on screen), or 0
 * where it is not under it. An 8 pt gap is left above the strip.
 */
export function uncoverBy(target: { top: number; bottom: number }, pin: { top: number; bottom: number }) {
  return target.bottom > pin.top && target.top < pin.bottom ? Math.ceil(target.bottom - pin.top + 8) : 0;
}
/**
 * The result's own buttons (Next level or Play again, then Play again and Map), in their place in the result. While
 * that place is below the scroll view's edge they ride up to sit just above it (`liftWith` is handed how far; only
 * buttons that fit in half the view, `resultLift`), with a strip of the page's colour behind them, so the card under them never shows between
 * them. The strip takes up no room, and takes every touch on it, so nothing it covers (the break reminder's button, say)
 * is pressed through it. The same buttons, in the same reading and Tab order, wherever they are drawn.
 */
function ResultActions({ pinned, liftWith, onLayout, nodeRef, children }: { pinned: boolean; liftWith: (set: ((lift: number) => void) | null) => void; onLayout: (event: LayoutChangeEvent) => void; nodeRef?: React.Ref<View>; children: React.ReactNode }) {
  const [lift] = useState(() => new Animated.Value(0));
  useLayoutEffect(() => { liftWith(value => lift.setValue(value)); return () => liftWith(null); }, [lift, liftWith]);
  return <Animated.View ref={nodeRef} testID="arcade-result-actions" onLayout={onLayout} style={{ width: "100%", gap: 10, transform: [{ translateY: lift }] }}>
    {pinned && <View testID="arcade-result-pin" aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: "absolute", top: -RESULT_PIN_ABOVE, bottom: -RESULT_PIN_MARGIN, left: -16, right: -16, backgroundColor: SHELL_BG, borderTopWidth: 1.5, borderColor: SHELL_BORDER }}/>}
    {children}
  </Animated.View>;
}
/** The "controls" bar's height below the top safe area, in points: a 44 pt button with 2 pt above and below. */
export const ARCADE_CONTROLS_BAR = 48;
/** The hero beside the level's name on a phone held sideways (the result card's sideways hero is 76). */
const START_SIDE_HERO = 72;
/** The start card's choices column beside its words column (1) held sideways: wide enough that a star goal such as
 * "Reach row 41 with at most 1 bump" keeps to one line; on a phone, where the choices are the taller column, 2
 * (`START_CHOICES_PHONE`), so a long Helper line such as Beach Ball's takes few enough lines for the star goals and
 * Helper to be in view together. */
const START_CHOICES = 1.5, START_CHOICES_PHONE = 2;
/** The narrowest the start card's words column may be for two columns inside the safe area (its level pill must also
 * keep to one line there): narrower, and a level's name breaks mid-word. */
const START_WORDS_MIN = 200;
/** "More below"'s text size (it grows with the text size up to `CHROME_MAX`), and the height of the light fade above it. */
export const START_MORE_SIZE = 12, START_FADE = 14;
/**
 * "More below", a slim strip under the start card's or result's scroll view (above the start card's dock), at every
 * size, while some of the card is still below the scroll view's bottom edge: an arrow and a short label in the normal layout, never over the card,
 * so a tap there touches nothing and a hidden control is never under it. A screen reader, which scrolls by itself,
 * skips it.
 */
function StartMore({ fontScale, below = 0, testID = "arcade-start-more", onRow, rowRef }: { fontScale: number; below?: number; testID?: string; onRow?: (event: LayoutChangeEvent) => void; rowRef?: React.Ref<View> }) {
  const scale = Math.min(Math.max(1, fontScale), CHROME_MAX);
  return <View testID={testID} aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ paddingTop: START_MORE_PAD_TOP, paddingBottom: START_MORE_PAD_BOTTOM + below, backgroundColor: SHELL_BG }}>
    <View ref={rowRef} onLayout={onRow} style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 }}>
      <Icon name="down" size={Math.round(14 * scale)} color={SHELL_MUTED}/>
      <Copy maxFontSizeMultiplier={CHROME_MAX} style={{ color: SHELL_MUTED, fontSize: START_MORE_SIZE, lineHeight: START_MORE_LINE, fontWeight: "800" }}>More below</Copy>
    </View>
  </View>;
}
/** "More below"'s own height with no room below its words: its line (at the text size, up to `CHROME_MAX`) and padding.
 * Used until its row has been measured. */
const START_MORE_LINE = 16, START_MORE_PAD_TOP = 1, START_MORE_PAD_BOTTOM = 3;
export const startMoreBase = (fontScale: number) => START_MORE_LINE * Math.min(Math.max(1, fontScale), CHROME_MAX) + START_MORE_PAD_TOP + START_MORE_PAD_BOTTOM;
/** A light fade over the scroll view's bottom edge while "More below" shows, so the card reads as going on. Only a tint:
 * what is under it stays readable, and touches pass through to it. */
function StartFade({ testID = "arcade-start-fade" }: { testID?: string }) {
  return <View testID={testID} pointerEvents="none" aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: START_FADE }}>
    {[0.15, 0.35, 0.6].map((opacity, i) => <View key={i} style={{ position: "absolute", left: 0, right: 0, bottom: (2 - i) * START_FADE / 3, height: START_FADE / 3, backgroundColor: SHELL_BG, opacity }}/>)}
  </View>;
}
/** The space between words, as a share of the text size (Avenir Next's is about 0.28). */
const SPACE_ADVANCE = 0.3;
/** How many lines `text` takes at `size` in `width`, breaking only at plain spaces, with wordFit's safety margin; a word
 * wider than the line counts as never fitting. */
function textLines(text: string, size: number, width: number) {
  const room = Math.max(0, width) * 0.92;
  let count = 1, used = 0;
  for (const word of text.split(/ +/).filter(Boolean)) {
    const w = (wordWidth(word.replace(/\u00a0/g, "")) + SPACE_ADVANCE * (word.split("\u00a0").length - 1)) * size;
    if (w > room) return Infinity;
    const add = (used ? SPACE_ADVANCE * size : 0) + w;
    if (used && used + add > room) { count++; used = w; } else used += add;
  }
  return count;
}
/** The largest text multiplier, from 1 up to `ceiling`, at which `text` takes at most `maxLines` lines of `width`. */
function linesFitMultiplier(text: string, fontSize: number, width: number, maxLines: number, ceiling: number) {
  let multiplier = Math.max(1, Math.floor(ceiling * 100) / 100);
  while (multiplier > 1 && textLines(text, fontSize * multiplier, width) > maxLines) multiplier = Math.max(1, Math.round((multiplier - 0.05) * 100) / 100);
  return multiplier;
}
/** The widest the "side" header's column grows, so it stays inside the side margins of a short landscape phone. */
const SIDE_COLUMN = 200;
/**
 * The height contract between the shared header and the board: how far below the arena's top the board
 * frames from, which the screen passes as `overlayTop`. "overlay" gives the header's measured height, as Crab
 * Crossing, Lagoon Run and the 3D Rail Parade had before modes. "controls" gives the top safe area plus 48 pt,
 * at every text size. "side" and "hidden" leave the whole height to the board and give 0. No mode keeps the
 * header above the arena, which also gives 0.
 */
export function arcadeOverlayTop(mode: ArcadeHeaderMode | undefined, measured: number, topSafe: number) {
  return mode === "overlay" ? measured : mode === "controls" ? topSafe + ARCADE_CONTROLS_BAR : 0;
}

/**
 * Who is playing, and their stickers. A valid name can be 24 wide letters, wider than a phone's line, so the name keeps to one
 * line in its column and ends in an ellipsis rather than breaking mid-word; the full sentence stays in the spoken label.
 * At accessibility sizes the sticker count sits on its own line under the name.
 */
function LearnerSentence({ name, stickers, large }: { name: string; stickers: number; large: boolean }) {
  const words = counted(stickers, "island sticker");
  return <View testID="arcade-learner" accessible accessibilityRole="text" accessibilityLabel={`${name} · ${words}`} style={{ flexDirection: large ? "column" : "row", alignItems: large ? "stretch" : "center", maxWidth: "100%", backgroundColor: lobbyPaper, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14, borderWidth: 1, borderColor: lobbyBorder }}>
    <Copy numberOfLines={1} style={{ color: lobbyInk, flexShrink: 1 }}>{name}</Copy><Copy style={{ color: lobbyInk, flexShrink: 0 }}>{large ? words : ` · ${words}`}</Copy>
  </View>;
}

export function ArcadeLobby({ nunitoLoaded = false }: { nunitoLoaded?: boolean }) {
  const store = useStore(), learner = activeLearner(store.save.learning), person = arcadeLearner(store.save.arcade, learner.id);
  const [sheet, setSheet] = useState<"book" | "settings" | null>(null);
  const lobbyHeading = nunitoLoaded
    ? { fontFamily: theme.fontFamily["800"], fontWeight: "normal", color: lobbyInk } as const
    : { fontWeight: "800", color: lobbyInk } as const;
  // At accessibility sizes the lobby's words stop at 1.5x and fit their line; each world's card stacks its picture over its words.
  const { width, fontScale } = useWindowDimensions(), large = fontScale >= LARGE_TEXT, line = Math.min(width, 1000) - 40;
  // On a narrow row the title starts below the favorite button, retaining the full width beside the art.
  const compactRow = !large && line < 380;
  return <TextFit.Provider value={entryRegion(fontScale, line)}>
    <View style={{ flex: 1, backgroundColor: "#FFF4DE" }}>
      <View pointerEvents="none" style={{ position: "absolute", inset: 0, opacity: 0.28 }}>
        <ArcadeScene game="reef-builder" active={!sheet}/>
      </View>
      <ScrollView contentContainerStyle={[styles.content, { padding: 20, gap: 20, maxWidth: 1000 }]}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 8, padding: 8, marginHorizontal: -8 }}><AtmosphereHeader rounded/>
          <Button quiet compact icon="back" onPress={() => router.replace("/")}>Home</Button>
          <Button quiet compact onPress={() => setSheet("settings")}>Settings</Button>
        </View>
        <View style={{ alignItems: "center", gap: 8 }}>
          <ArcadeIsland size={166}/>
          <Heading style={{ ...lobbyHeading, fontSize: 38, textAlign: "center" }}>Island Arcade</Heading>
          <Copy style={{ color: lobbyInk, textAlign: "center" }}>Pick a world. Let’s play.</Copy>
          <LearnerSentence name={learner.name} stickers={person.stickers.length} large={large}/>
        </View>
        <SaveStatus/>
        <TextFit.Provider value={entryRegion(fontScale, line - 64)}>
          {arcadeShelfGames().map(game => {
            const favorite = (store.save.favoriteGames ?? []).includes(game.id);
            const { stars } = gameProgress(person, game.id);
            const starredLevels = Object.keys(stars);
            // The card counts the worlds the game's map shows; with no level list to read, every world the game has.
            const levels = arcadePlays?.[game.id]?.levels, worlds = levels ? shownWorlds(game, levels) : game.worlds;
            const explored = worlds.filter(world => starredLevels.some(level => level.startsWith(`${world.id}-`))).length;
            const earned = starCount(stars);
            return <View key={game.id} style={lobbyCard}>
              <PressableScale accessibilityRole="button" accessibilityLabel={`Play ${game.name}, open level map`}
                onPress={() => router.push({ pathname: "/arcade", params: { game: game.id } })}
                style={{ padding: 18, gap: 14, borderRadius: 28, flexDirection: large ? "column" : "row", alignItems: "center" }}>
                <GameIcon id={game.id} size={120}/>
                <View style={[{ gap: 6, minWidth: 0 }, large ? { alignSelf: "stretch" } : { flex: 1 }, compactRow && { paddingTop: 38 }]}>
                  <Heading style={{ ...lobbyHeading, fontSize: 25, paddingRight: large || compactRow ? 0 : 48 }}>{game.name}</Heading>
                  <Copy style={{ color: lobbyInk }}>{game.tagline}</Copy>
                  <Copy style={{ alignSelf: "flex-start", maxWidth: "100%", backgroundColor: "#F6EDDC", borderRadius: 14,
                    paddingHorizontal: 10, paddingVertical: 5, color: lobbyInk, fontSize: 14, lineHeight: 19, fontWeight: "700" }}>
                    {`${earned} ${earned === 1 ? "star" : "stars"} · ${explored}/${worlds.length} worlds explored`}
                  </Copy>
                  <Copy style={{ fontSize: 17, color: game.color, fontWeight: "800" }}>Let’s play →</Copy>
                </View>
              </PressableScale>
              <View style={{ position: "absolute", right: 10, top: 10 }}>
                <IconButton label={`${favorite ? "Remove favorite" : "Favorite"} ${game.name}`}
                  icon={favorite ? "star-filled" : "star"} selected={favorite} onPress={() => store.toggleGameFavorite(game.id)}/>
              </View>
            </View>;
          })}
        </TextFit.Provider>
        <Button quiet onPress={() => setSheet("book")}>Open my sticker book</Button>
        <Copy style={{ textAlign: "center", fontSize: 13, color: lobbyInk }}>No timers to wait for. No purchases. Your own little island.</Copy>
      </ScrollView>
    </View>
    <Sheet visible={sheet === "book"} title="Sticker book" onClose={() => setSheet(null)}><StickerBook person={person}/></Sheet>
    <Settings visible={sheet === "settings"} onClose={() => setSheet(null)}/>
  </TextFit.Provider>;
}

export function ArcadeGameScreen({ game, debug = false }: { game: ArcadeGame; debug?: boolean }) {
  const nunitoLoaded = useNunitoLoaded();
  const headingFace = nunitoLoaded
    ? ({ fontFamily: theme.fontFamily["800"], fontWeight: "normal" } as const)
    : ({ fontWeight: "800" } as const);
  const titleFace = nunitoLoaded
    ? ({ fontFamily: theme.fontFamily["700"], fontWeight: "normal" } as const)
    : ({ fontWeight: "700" } as const);
  const { width, height, fontScale } = useWindowDimensions(), insets = useSafeAreaInsets(), play = arcadePlays[game.id];
  // Read from the screen's first frame, so each is known well before a result card makes its entrance.
  const reduced = useReducedMotion(), screenReader = useScreenReader();
  // The "overlay" header's measured height, and the top safe area its padding held when it was measured (`top`; none
  // for the first guess). See `overlayHeight`.
  const [headerHeight, setHeaderHeight] = useState<{ height: number; top?: number }>({ height: 62 });
  const [arena, setArena] = useState({ width: width - insets.left - insets.right, height: height - insets.top - insets.bottom - 62 });
  const { atmosphere } = useIslandAtmosphere(), flightPalette = atmosphereFlightPalette(atmosphere);
  const store = useStore(), owner = activeLearner(store.save.learning), expected = useMemo(() => ({ epoch: store.epoch, learner: owner.id }), [store.epoch, owner.id]);
  const person = arcadeLearner(store.save.arcade, owner.id), p = gameProgress(person, game.id), foreground = useArcadeForeground();
  const comfort = learningComfort(store.save, owner.id), marked = (slot: number) => dareMarked(store.save, owner.id, slot);
  const [level, setLevel] = useState<ArcadeLevel | "endless" | null>(null), [playing, setPlaying] = useState(false), [paused, setPaused] = useState(false);
  const [sheet, setSheet] = useState<"book" | "outfits" | "settings" | "teach" | "chest" | "leave" | null>(null), [result, setResult] = useState<ArcadeResult | null>(null);
  const [savedReef, setSavedReef] = useState<ArcadeSavedReef | undefined>(undefined);
  // A device-kept round's own Helper (`savedRound`): set while one plays, null for every other round, which follows
  // the learner's Helper as before.
  const [roundHelper, setRoundHelper] = useState<boolean | null>(null);
  // Where a refused Start shows its line: the level card (Start, Free Play, "Show me") or the result card.
  const [startRefused, setStartRefused] = useState<"card" | "result" | null>(null);
  const [round, setRound] = useState(""), [seed, setSeed] = useState(1), [name, setName] = useState(owner.id === "family" ? store.save.players?.[0] ?? "Family" : owner.name);
  const [mode, setMode] = useState<ArcadeFamily["mode"]>("solo"), [strength, setStrength] = useState<ArcadeFamily["strength"]>("gentle");
  const [match, setMatch] = useState(() => newMatch(store.save.players));
  const together = !!play.familyMatch && mode === "together";
  // This holds Player 2's saved-learner choice, which counts only where the play entry turns on `familyLearners` for this level.
  // The choice is kept for the session across the map and other levels, where it is not used, and shows again on the next such level.
  const [partner, setPartner] = useState<PartnerChoice>({}), learnersOn = together && !!level && !!play.familyLearners?.(level);
  // Turning 2 players off drops the choice. A change of learner or restore drops it in the identity effect below.
  const [wasTogether, setWasTogether] = useState(together);
  if (wasTogether !== together) { setWasTogether(together); if (!together) setPartner({}); }
  // A picked learner who is no longer saved drops the choice too, so a later restore can never bring that pick back.
  if (partner.learner !== undefined && !savedLearners(store.save).some(p => p.id === partner.learner)) setPartner({});
  // On a level without the saved-learner chips, editing Player 2's name drops the held choice as typing does on the chips' level.
  // Tidying the names when the input closes, as `newMatch` does, is not an edit, and neither is the tidy that Start makes.
  const editMatch = (next: React.SetStateAction<Match>) => {
    const after = typeof next === "function" ? next(match) : next;
    if (!learnersOn && after.names[1] !== newMatch(match.names).names[1]) setPartner(previous => previous.text === undefined && previous.learner === undefined ? previous : {});
    setMatch(next);
  };
  const seat1 = useMemo(() => learnersOn ? partnerFor(store.save, partner) : undefined, [learnersOn, store.save, partner]);
  const family: ArcadeFamily = { mode, strength, names: together ? match.names : [name, { gentle: "Bibi", steady: "Bibi ••", zippy: "Bibi •••" }[strength]], ...(seat1 && { partner: seat1 }) };
  const helperUsed = useRef(person.helper);
  // Reef Builder's device-kept rounds (`savedRound`, plays.tsx). Every other game leaves it out, and none of this acts.
  const saved = play.savedRound;
  const record: ReefRecord | undefined = saved ? store.reefRecords[owner.id] : undefined;
  const recordUnsure = !!saved && store.reefUnsure.includes(owner.id);
  // Only a key the load could not read (Z4) is ever removed with no record in memory. A Z7 timeout alone gates Start
  // but removes nothing, so a finished round's device removal still waits for its finish's family write (Z8).
  const recordUnread = !!saved && store.reefUnread.includes(owner.id);
  const plays3D = (at: ArcadeLevel | "endless") => !!saved && saved.plays3D(at);
  const levelById = (id: LevelId | "endless"): ArcadeLevel | "endless" => id === "endless" ? id : play.level(id);
  // The one Start gate (W1, Y1, Z1, Z5): some level or Free Play keeps its round on the device, or this learner holds a
  // device record, or had a record read or operation fail this session.
  const startGated = !!saved && (play.levels.some(l => plays3D(l)) || plays3D("endless") || !!record || recordUnsure);
  // The one Continue rule, which the level card's warning and the leaving sheet read too: a record that passed every
  // check, else the v2 session. With both, the same round's record (it is newer), or a different round's session (it is
  // newer, and the older record goes). A record of a world switched back off is held untouched and never offered (R5).
  const session = person.session?.game === game.id ? person.session : undefined;
  const offer: ReefOffer | null = !saved || !record ? (session ? { kind: "session", session } : null)
    : session && session.round !== record.round ? { kind: "session", session }
      : plays3D(levelById(record.level)) ? { kind: "record", record }
        : session ? { kind: "session", session } : null;
  const staleRecord = !!saved && !!record && !!session && session.round !== record.round;
  // A held round a new Start would replace, offered or not, so the child is always warned first.
  const holdsReef = !!offer || !!record;
  // The last state a device-kept round sent, and the seal its record carries: its learner's Reef progress when it began (R10).
  const lastReef = useRef<ArcadeSavedReef | undefined>(undefined), roundSeal = useRef<ReefSeal>("none");
  // The round whose play has ended, the Helper its board had then, and the result the board fixed, if it passed one.
  // From that moment the result is fixed: a Helper switch in the Pause sheet during the clear or ending beat counts from the next round.
  // The ref holds the same value at once, so a save in the same moment as `onEnd` reads the fixed result.
  const [ended, setEndedState] = useState<{ round: string; helper: boolean; fixed?: ArcadeFixedResult } | null>(null), endedNow = useRef(ended);
  const setEnded = useCallback((next: typeof ended) => { endedNow.current = next; setEndedState(next); }, []);
  // `credited` is the round whose result is saved, and `cardRound` the round whose result card has opened.
  const startAfterTeach = useRef(false), credited = useRef(""), cardRound = useRef(""), [reminder, setReminder] = useState(false), scroll = useRef<ScrollView>(null);
  const [finishError, setFinishError] = useState(""), [invalidResult,setInvalidResult]=useState(false);
  const failedResult = useRef<{ result: ArcadeResult; helped: boolean; winner?: 0 | 1 | null } | null>(null);
  const [chestOffer, setChestOffer] = useState<ChestOffer | null>(null);
  const identity = `${owner.id}:${store.epoch}`;
  const lastIdentity = useRef(identity), liveRound = useRef('');
  // The launch descriptor's dare: chosen before Start, bound to the round, never saved mid-round (except inside a paused reef).
  const [dare, setDare] = useState<number | null>(null), launchDare = useRef<number | null>(null), [roundDare, setRoundDare] = useState<number | null>(null);
  // A round's first picture (`firstFrame`, plays.tsx). For the round that started from the start card: whether its
  // board may still ask to wait (`open`, its first commit only), whether the cover is up, how many of the board's
  // pictures are still to come, and where the card was. `cover` draws the start card over the round while it waits;
  // `teachHold` keeps the Show me sheet the round started from on screen with it, from the round's first commit (`teach`:
  // the sheet stays open, `sheet === "teach"`, until the round shows). `limit` is the wait's bound, cleared at the reveal.
  const firstFrames = useRef<{ round: string; open: boolean; covering: boolean; waiting: number; cover: RoundCover | null; teach: boolean; limit: ReturnType<typeof setTimeout> | undefined }>({ round: "", open: false, covering: false, waiting: 0, cover: null, teach: false, limit: undefined });
  const [cover, setCover] = useState<RoundCover | null>(null), [teachHold, setTeachHold] = useState("");
  // Pause's How to play button, and whether Pause is opening again from How to play (`pauseFocus`, below).
  const pauseHowTo = useRef<View>(null), fromPauseTeach = useRef(false);
  // The round whose board is up, and whether the start card's copy (`cover`) or the Show me sheet is held over it. Pause
  // ends the card's cover (it opens over the round, never over a copy of the card). The held sheet keeps Pause waiting,
  // and the cover stays under it: the sheet's backdrop is see-through, and the round below it is not drawn yet.
  const boardRound = level && playing ? round : "";
  const teachHeld = !!teachHold && teachHold === boardRound && sheet === "teach", coverOn = !!cover && cover.round === boardRound && (!paused || teachHeld);
  useEffect(() => {
    if (lastIdentity.current === identity) return;
    lastIdentity.current = identity; liveRound.current = ''; launchDare.current = null; setDare(null); setRoundDare(null);
    // Invalidate the old round without closing Settings or moving the map.
    setPlaying(false); setPaused(false); setResult(null); setRound(""); setLevel(null);
    startAfterTeach.current = false; credited.current = ""; cardRound.current = ""; failedResult.current = null; setFinishError("");
    setSheet(current => current === "settings" ? current : null);
    setSavedReef(undefined); setChestOffer(null); setEnded(null); setRoundHelper(null); setStartRefused(null); lastReef.current = undefined;
    setName(owner.id === "family" ? "Family" : owner.name); setPartner({});
    // The old round's cover copy goes with it (and the gate's, as its board goes, below).
    setCover(null);
  }, [identity, owner.id, owner.name, setEnded]);
  function openChest() { if (person.chest?.game !== game.id) return; setChestOffer(person.chest); setSheet("chest"); }
  function closeChest() { setSheet(null); setChestOffer(null); }
  // A game may pause its music loop while a round of a level plays (`quietDuringPlay`); the map and cards keep it.
  const quiet = playing && !!level && !!play.quietDuringPlay?.(level);
  // The held Show me sheet is the only sheet a round plays under: drawn over it until its first picture, and closed then.
  const active = foreground && playing && !paused && (!sheet || teachHeld) && !finishError;
  // How to play narrates from Pause as it does from the level card: the voice is on while the Show me sheet is up, even
  // over a paused round. Only the voice: the music and every effect stay off under any sheet (`!!sheet`), and the round
  // itself keeps to `active`, so it stays paused, with no tick and no round sound.
  const lessonActive = foreground && sheet === "teach";
  const narrationActive = foreground && (!paused || lessonActive);
  const sound = useArcadeAudio(game.id, store.save.settings, store.save.arcade?.music ?? false, narrationActive, !!sheet, quiet, level);
  // From Pause the voice comes on with the sheet, a commit after How to play is pressed: its intro waits for it, and plays
  // then (a line that is not recorded, or narration off, stays quiet as it would from the card).
  const pendingIntro = useRef<string | null>(null);
  const sayIntro = sound.say;
  useLayoutEffect(() => {
    if (sheet !== "teach") { pendingIntro.current = null; return; }
    const key = pendingIntro.current;
    if (!key || !narrationActive) return;
    pendingIntro.current = null;
    sayIntro(key);
  }, [sheet, narrationActive, sayIntro]);
  // Back from How to play, Pause gives the focus to its How to play button (`Sheet` `focusOnOpen`).
  const pauseFocus = useCallback(() => { const back = fromPauseTeach.current; fromPauseTeach.current = false; return back ? pauseHowTo.current : null; }, []);
  useEffect(() => { markArcadePlaying(active); return () => markArcadePlaying(false); }, [active]);
  const { arcade, reefRecordRemove } = store;
  // The round's own Helper while a device-kept round plays (R11), and the learner's otherwise, as before.
  const helperOn = roundHelper ?? person.helper;
  // Each device-kept round's record operations, read when a board or a result calls them, never during render.
  const reefNow = useRef<{ round3D: boolean; write: (round: string, state: ArcadeSavedReef) => boolean; saved2D: (round: string) => void; finished: (round: string) => void }>({ round3D: false, write: () => false, saved2D: () => {}, finished: () => {} });
  useLayoutEffect(() => {
    const learner = owner.id, epoch = store.epoch, at = level;
    reefNow.current = {
      round3D: !!at && plays3D(at),
      write: (id, state) => !!at && store.reefRecordWrite({ version: 1, learner, round: id, level: at === "endless" ? at : at.id, ...(launchDare.current !== null && liveRound.current === id ? { dare: launchDare.current } : {}), helped: helperUsed.current || !!state.helped, seal: roundSeal.current, state }, epoch),
      // An accepted 2D save of a round drops the same round's record (Q5), or the key a failed read left unread (Z4).
      saved2D: id => {
        if (!saved) return;
        if (record?.round === id) reefRecordRemove(learner, epoch);
        else if (!record && recordUnread) reefRecordRemove(learner, epoch);
      },
      // A credited finish: the record leaves memory now and the device once the finish's family write has landed (Z8).
      finished: id => { if (saved && ((!!at && plays3D(at)) || record?.round === id)) store.reefRoundFinished(learner, id, epoch); },
    };
  });
  // A different round's session is newer than the record, so the record goes (*Which round Continue offers*). This runs
  // when Reef Builder's screen opens rather than at load: until then nothing offers either round, and the record stays
  // whole on the device, so the order changes nothing a child sees or keeps.
  useEffect(() => { if (staleRecord) reefRecordRemove(owner.id, store.epoch); }, [staleRecord, reefRecordRemove, owner.id, store.epoch]);
  useEffect(() => {
    if (!playing || !helperOn || endedNow.current?.round === liveRound.current) return;
    helperUsed.current = true;
    // Helper switched on from the pause sheet reaches no reef move, so mark the saved round helped now: a device-kept
    // round in its record, at once (R17), and never through `save-round`.
    // A 3D board sends its own state on every Helper change (plays.tsx), and that write carries the round's helper and
    // hearts. Only a last state not yet marked helped is written here, so a resumed helped round writes nothing twice.
    if (reefNow.current.round3D) { if (lastReef.current && !lastReef.current.helped) reefNow.current.write(liveRound.current, lastReef.current); return; }
    const session = person.session;
    if (session && session.round === liveRound.current && !session.state.helped) arcade({ type: "save-round", session: { ...session, state: withReefHelp(session.state, true) } }, expected);
    // Only a change of Helper or play state latches; the session is read fresh each time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, helperOn]);
  useEffect(() => { arcade({ type: "visit", game: game.id }, expected); }, [arcade, expected, game.id]);
  // A game may hold the phone upright or sideways while its screen is open (never both: an entry asks for one hold);
  // closing the screen gives back the app's own rotation.
  const hold = play.lockUpright ?? play.lockSideways;
  useEffect(() => hold?.(), [hold]);
  // A game's own per-visit state (Crab Crossing's frame meter) starts again on the level map and when the screen goes.
  const onMap = play.onMap;
  useEffect(() => { if (!level) onMap?.(); }, [level, onMap]);
  useEffect(() => () => onMap?.(), [onMap]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- Latch a visible pause after external focus/background loss; returning never silently resumes a round.
  useEffect(() => { if (playing && !foreground) setPaused(true); }, [playing, foreground]);
  // The start card's scroll view, its card's place in the content and how far it is scrolled, for "More below". The
  // measure reads only refs: React Native Web may keep the first layout callback it was given (from the map).
  const startBox = useRef({ tracked: false, view: 0, y: 0, top: 0, bottom: 0 }), [moreBelow, setMoreBelow] = useState(false);
  // The start card's first view ends on whole lines (`startFirstView`, hub/card-entrance). Its pieces (`StartPieces`)
  // are measured in the content; `area` is the start area's height (the scroll view and "More below" together, which
  // the snap never changes), `row` "More below"'s own row, `keep` whether the card is two columns on a phone held
  // sideways, and `scale` the text size. `startSnap` is how much shorter the scroll view is drawn at the card's top.
  const [pieces] = useState(() => new StartPieces());
  const firstView = useRef({ area: 0, row: 0, keep: false, scale: 1 }), [startSnap, setStartSnap] = useState(0);
  // The result in the same scroll view: its entrance's place in the content, the result screen's in the entrance, the
  // buttons' column in the screen (held sideways; 0 upright, where there is none), and the buttons' box in that, for
  // "More below" and the pinned buttons.
  const resultBox = useRef({ tracked: false, top: 0, bottom: 0, screen: 0, column: 0, actions: 0, actionsH: 0 });
  const [resultMore, setResultMore] = useState(false), [actionsPinned, setActionsPinned] = useState(false);
  // The buttons' box sets how far they ride up (`ResultActions`), and is told it again when it mounts.
  const liftTo = useRef<((lift: number) => void) | null>(null), lastLift = useRef(0);
  const liftWith = useCallback((set: ((lift: number) => void) | null) => { liftTo.current = set; set?.(lastLift.current); }, []);
  const measureMore = useCallback(() => {
    const box = startBox.current, next = box.tracked && box.view > 0 && box.bottom > 0 && box.top + box.bottom - box.y > box.view + 1;
    setMoreBelow(previous => previous === next ? previous : next);
    // Only at the card's top: once it scrolls, the scroll view is drawn at its natural height again.
    const f = firstView.current;
    const natural = f.area - (f.row > 0 ? f.row + START_MORE_PAD_TOP + START_MORE_PAD_BOTTOM : startMoreBase(f.scale));
    const snap = next && box.y <= 0.5 && f.area > 0 ? startFirstView(natural, pieces.intervals(f.keep, box.top)) : 0;
    setStartSnap(previous => Math.abs(previous - snap) < 0.01 ? previous : snap);
    // While the round's buttons would be below the scroll view's edge (less a margin), they ride up to sit just above it,
    // over the card, until the child scrolls to them: Next level (or Play again) is always on screen, and it is the same
    // button, in the same place in the reading and Tab order. Where they fit at rest, they never move.
    // Buttons that would take more than half the view stay in their place (RESULT_PIN_MAX_SHARE), so the card can always
    // be read.
    const r = resultBox.current, end = resultEnd(r);
    const lift = r.tracked ? resultLift(box.y, box.view, end, r.actionsH) : 0;
    lastLift.current = lift; liftTo.current?.(lift);
    setActionsPinned(previous => previous === lift < 0 ? previous : lift < 0);
    const more = r.tracked && box.view > 0 && r.bottom > 0 && r.top + r.bottom - box.y > box.view + 1;
    setResultMore(previous => previous === more ? previous : more);
  }, [pieces]);
  // A scroll without animation may not report itself, so the offset it leaves is taken as read.
  function toTop() { startBox.current.y = 0; scroll.current?.scrollTo({ y: 0, animated: false }); measureMore(); }
  function choose(id: LevelId | "endless") {
    liveRound.current = ''; setDare(null); setStartRefused(null);
    if (id === "endless" ? !endlessOpen(p) : !levelOpen(p, id)) return;
    setLevel(id === "endless" ? id : play.level(id)); setResult(null); setPlaying(false); setPaused(false); setSheet(null); toTop();
  }
  function start() {
    if (lastIdentity.current !== identity || !level || (level === 'endless' ? !endlessOpen(p) : !levelOpen(p,level.id))) {
      startAfterTeach.current = false; setLevel(null); setSheet(null); return;
    }
    failedResult.current = null; setFinishError(''); setStartRefused(null);
    // A held round goes only on an accepted drop (W1): the family save's session first, then any device record. With no
    // record in memory and no key left unread by a failed load read (Z4), the device holds none of this learner's but a
    // finished round's, whose own removal waits for its finish to reach the family save (Z8). A Z7 timeout gates this
    // Start, but is no reason to remove anything.
    if (startGated && ((!!person.session && !arcade({ type: "drop-round" }, expected)) || ((!!record || recordUnread) && !reefRecordRemove(owner.id, store.epoch)))) {
      startAfterTeach.current = false; setSheet(null); setStartRefused(result ? "result" : "card"); return;
    }
    // eslint-disable-next-line react-hooks/purity -- This user-invoked Start handler creates round entropy, never called by render.
    const round = `arcade-${Date.now().toString(36)}-${Math.floor(Math.random() * 0x1000000).toString(36)}`;
    // eslint-disable-next-line react-hooks/purity -- User-invoked Start handler, not a render calculation.
    const nextSeed = Math.floor(Math.random() * 0x100000000);
    liveRound.current = round;
    // From the start card, or the Show me sheet over it, that view stays on screen until the board's first picture is
    // drawn, if the board asks (`firstFrame`). The sheet is kept from this very commit, so it never closes and opens again.
    const fromCard = startShown, heldTeach = fromCard && sheet === "teach";
    firstFrames.current = { round, open: fromCard, covering: false, waiting: 0, cover: fromCard ? { round, view: coverView(startBox.current.y, startTracked && moreBelow, p.coached) } : null, teach: heldTeach, limit: undefined };
    setTeachHold(heldTeach ? round : "");
    // Dares are personal marks: none in a two-player match, and young-child mode hides them.
    launchDare.current = !together && !comfort.youngChild && dare !== null && level !== "endless" && arcadeDare(dare)?.level === level.id ? dare : null; setRoundDare(launchDare.current);
    setSavedReef(undefined); setEnded(null); setRound(round); setSeed(nextSeed === seed ? (seed + 1) >>> 0 : nextSeed); setResult(null); setPaused(false); setPlaying(true); setSheet(heldTeach ? "teach" : null);
    helperUsed.current = person.helper;
    // A device-kept round keeps its own Helper from its start, and its record's seal is the learner's progress now.
    lastReef.current = undefined; roundSeal.current = reefSeal(store.save, owner.id); setRoundHelper(plays3D(level) ? person.helper : null);
    if (together) setMatch(previous => ({ ...previous, names: newMatch(previous.names).names }));
    // A typed Player 2 name is matched to a saved learner when the round starts, and that learner's id is then held,
    // so Play again never works the learner out again from a name that a rename may since have changed.
    if (seat1?.learner && partner.learner === undefined) setPartner(previous => ({ ...previous, learner: seat1.learner! }));
    if (level === "endless" || play.familyMatch) store.rememberPlayers(together ? newMatch(match.names).names : [name]);
    sound.say((play.startSpeech ?? play.speech)(level !== "endless" && level?.world === "learn", together, level ?? undefined)); toTop();
  }
  // A device-kept round's state goes into its record, never the family save; a 2D round's is today's `save-round`.
  const onSaveReef = useCallback((state: ArcadeSavedReef) => {
    if (!round) return;
    if (reefNow.current.round3D) { lastReef.current = state; reefNow.current.write(round, state); return; }
    if (state.version !== 2) return;
    if (arcade({ type: "save-round", session: { version: 1, game: "reef-builder", round, state: withReefHelp(state, helperUsed.current), ...(launchDare.current !== null && liveRound.current === round ? { dare: launchDare.current } : {}) } }, expected)) reefNow.current.saved2D(round);
  }, [arcade, round, expected]);
  function resumeReef() {
    if (!offer) return;
    if (offer.kind === "record") {
      // The Store checked this state with `validReef3DState`; the board plays it as it was left, Helper included.
      const r = offer.record, state = r.state as ArcadeSavedReef;
      liveRound.current = r.round; launchDare.current = r.dare ?? null; setDare(r.dare ?? null); setRoundDare(r.dare ?? null);
      lastReef.current = state; roundSeal.current = r.seal;
      setSavedReef(state); setEnded(null); setRound(r.round); setLevel(levelById(r.level));
      helperUsed.current = recordHelped(r); setRoundHelper(state.helper);
    } else {
      const s = offer.session, byId = levelById(s.state.level === "endless" ? "endless" : s.state.level.id), round3D = plays3D(byId);
      liveRound.current = s.round; launchDare.current = s.dare ?? null; setDare(s.dare ?? null); setRoundDare(s.dare ?? null);
      // A 3D level is found by id and the board converts the v2 round itself; a 2D level plays the saved level as today.
      setSavedReef(s.state); setEnded(null); setRound(s.round); setLevel(round3D ? byId : s.state.level);
      // A same-id record held while its world is switched off latches its Helper mark into the 2D round (U1).
      helperUsed.current = reefSessionHelped(s) || (!!record && record.round === s.round && recordHelped(record));
      lastReef.current = undefined; roundSeal.current = reefSeal(store.save, owner.id); setRoundHelper(round3D ? s.state.helper : null);
    }
    setResult(null); setPaused(false); setPlaying(true); setSheet(null); toTop();
  }
  const helperNow = useRef(helperOn);
  useLayoutEffect(() => { helperNow.current = helperOn; }, [helperOn]);
  const onEnd = useCallback((fixed?: ArcadeFixedResult) => {
    if (endedNow.current?.round !== round) setEnded({ round, helper: helperNow.current, ...(fixed ? { fixed } : {}) });
  }, [round, setEnded]);
  function teach(andStart: boolean) {
    startAfterTeach.current = andStart; setSheet("teach");
    const key = play.speech(level !== "endless" && level?.world === "learn", together, level ?? undefined);
    if (!narrationActive) { pendingIntro.current = key; return; }
    sound.say(key);
  }
  // Every save of a round's result passes through `saveRound`, and `credited` lets it save each round at most once.
  // It answers true when the round's result is saved, by this call or an earlier one. When the save fails, it says so
  // on the Pause sheet and keeps the round open, so the child can try again or choose to return to the map.
  const saveRound = useCallback((next: ArcadeResult, helped = false, winner?: 0 | 1 | null) => {
    if (lastIdentity.current !== `${expected.learner}:${expected.epoch}` || !level || !round || liveRound.current!==round) return false;
    if (credited.current === round) return true;
    if (!terminalBelongs(liveRound.current,round,next)) { setInvalidResult(true); failedResult.current=null; setPaused(true); setFinishError("This result could not be checked. Return to the level map to start another round. Your earned progress is kept."); return false; }
    setInvalidResult(false);
    if (!arcade({ type: "finish", game: game.id, level: level === "endless" ? level : level.id, stars: next.cleared ? next.stars : 0, score: next.score, round, name: together ? match.names.join(" & ").slice(0, 24) : name, ...(launchDare.current !== null ? { dare: launchDare.current, helped: helped || helperUsed.current } : {}), ...(next.facts ? { facts: next.facts } : {}) }, expected)) {
      failedResult.current = { result: next, helped, winner }; setPaused(true);
      setFinishError("Your result could not be saved. Keep this round open and try again, or return to your map."); return false;
    }
    credited.current = round; failedResult.current = null; setFinishError('');
    reefNow.current.finished(round);
    if (together && winner != null) setMatch(previous => settle(previous, winner));
    if (level !== "endless" && level.world === "learn" && next.cleared) {
      const credit = play.learningSkill(level);
      if (credit) {
        const { skill, config } = credit, assisted = helped || helperUsed.current;
        store.recordArcadeLearning({ game: game.id, level: level.id, round, skill, helped: assisted, config }, expected.epoch); store.notePractice(skill, assisted, expected.epoch);
      }
    }
    return true;
    // Store entry points are stable; these snapshots deliberately bind a result to this exact owned round.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arcade, game.id, level, round, name, expected, together, match.names, play]);
  // The result the board fixed at `onEnd`, when it passed one, is what every path saves and what the card shows.
  const fixedResult = useCallback(() => endedNow.current?.round === round ? endedNow.current.fixed : undefined, [round]);
  // The round shows: the start view held over it (the card's cover, or the Show me sheet the round started from) goes.
  const reveal = useCallback((id: string) => {
    const gate = firstFrames.current;
    if (gate.round === id) {
      gate.open = false; gate.covering = false; gate.cover = null;
      clearTimeout(gate.limit); gate.limit = undefined;
      // The Show me sheet the round started from closes now, as it closed at the start before.
      if (gate.teach) { gate.teach = false; setSheet(now => now === "teach" ? null : now); }
    }
    setCover(now => now?.round === id ? null : now);
    setTeachHold(now => now === id ? "" : now);
  }, []);
  // A repeated `onResult` for a round whose result card has opened does nothing, as before. A round that ends while its
  // start view is still held over it shows first, so the result card never opens under the Show me sheet.
  const onResult = useCallback((next: ArcadeResult, helped = false, winner?: 0 | 1 | null) => {
    if (firstFrames.current.round === round) reveal(round);
    const kept = fixedResult() ?? { result: next, helped, winner };
    if (cardRound.current === round || !saveRound(kept.result, kept.helped, kept.winner)) return;
    cardRound.current = round;
    if (game.id !== "fruit-bat-flight" || kept.result.outcome === "stopped") sound.tone(kept.result.cleared ? "clear" : "shell-0");
    setReminder(arcadeBreakDue(store.save.arcade?.breakMinutes ?? 0)); setResult(kept.result); setPlaying(false); setPaused(false); toTop();
    // The sound and break settings are read fresh when the card opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saveRound, fixedResult, game.id, round, reveal]);
  // Leaving to the map or going to the background during the beat saves the fixed result before the screen leaves it.
  // It answers true when nothing of the round is left unsaved.
  const saveFixed = useCallback(() => {
    const kept = fixedResult();
    return !kept || saveRound(kept.result, kept.helped, kept.winner);
  }, [fixedResult, saveRound]);
  // Both ways back to the map leave the round the same way. A round whose result is fixed is saved first; if that save
  // fails, the screen stays and offers to keep it. Once a save has failed and been shown, leaving lets the round go.
  function leaveRound() {
    setSheet(null);
    if (!finishError && !saveFixed()) return;
    liveRound.current = ""; failedResult.current = null; setFinishError(""); setStartRefused(null);
    setPaused(false); setPlaying(false); setLevel(null); setResult(null); setEnded(null); setRoundHelper(null);
  }
  // A reef left in play can be continued, but a round that has ended with a fixed result is saved as it is left.
  // After a failed save, leaving gives the finished round up, so the leave sheet must not promise to save it.
  const finishedRound = !finishError && ended?.round === round && !!ended.fixed;
  // A phone may close the app while it waits in the background, so the fixed result is saved as it goes there. Going there
  // can also end a round that was playing out its last moment, so a result fixed in the background is saved as it arrives.
  // eslint-disable-next-line react-hooks/set-state-in-effect -- The save writes the store as the app leaves the screen; state changes only to show a failed save or the two-player tally.
  useEffect(() => { if (playing && !foreground) saveFixed(); }, [playing, foreground, ended, saveFixed]);
  const isLearning = !!level && level !== "endless" && level.world === "learn", levels = play.levels;
  // The next level comes from the game's own list, so a game that ships World 1 first offers none after W1-8.
  const nextId = level && level !== "endless" ? nextLevelId(levels, level.id) : undefined;
  const nextOpen = nextId && levelOpen(p, nextId);
  const goal = level ? play.goal?.(level, together) ?? (level === "endless" ? "Make it your own." : level.goals[0]) : "";
  const onTeachPlay = () => { if (lastIdentity.current !== identity) return; arcade({ type: "coached", game: game.id }, expected); const andStart = startAfterTeach.current; startAfterTeach.current = false; if (andStart) start(); else setSheet(null); };
  const onHear = () => sound.say(play.speech(isLearning, together, level ?? undefined));
  // Crab and Lagoon draw under a translucent header and place their HUDs below its measured height.
  // Header and start-dock text stop growing at 2x: at the largest sizes they otherwise fill the screen and leave the
  // start card, with its Helper and Dare choices, only a sliver to scroll in.
  // Held sideways and at least 560 pt wide (every phone held sideways, every iPad held sideways), the start card has room
  // for two columns. `sideways` (below) is the short case of this: a phone held sideways, at most 500 pt tall.
  const twoColumns = width > height && width >= 560;
  // On a sideways screen at standard text sizes, the start card's words sit in the left column and its choices (star
  // goals or the free-play line, Helper, a dare, the family board name) in the right, so the star goals and Helper are on
  // screen above the dock without scrolling. At accessibility sizes two columns would leave a few words a line, so the
  // card stays one wide column, as before.
  // Two columns need room inside the safe area: a words column of at least 200 pt, with the level's pill on one line in
  // it at the drawn text size. On a phone the choices column takes 2 parts to the words column's 1 only where it needs
  // them: where, measured at 1.5 to 1, it is the taller column, and 2 to 1 then makes the card shorter (a narrower words
  // column can push the name under the picture and make that column the taller one). Else, and wherever 2 to 1 would
  // wrap the pill, it is 1.5 to 1; and where that wraps the pill too, the card is one column, which scrolls with "More
  // below".
  const usableWidth = width - insets.left - insets.right, shortSide = twoColumns && height <= 500;
  const columnsRoom = Math.min(960, usableWidth - 32) - 2 * (shortSide ? 12 : 22) - 3 - (shortSide ? 16 : 24);
  // The pill's text stops growing at 2x, the start card's `headerTextMax` (defined with the header below).
  const pillScale = Math.min(Math.max(1, fontScale), 2);
  // The level the start card shows: its own, and the cover's copy of it until the round's first picture is drawn.
  const levelNow = (!playing && !result) || coverOn ? level : null;
  const pillNow = levelNow === "endless" ? "Free play" : levelNow ? `${game.worlds.find(w => w.id === levelNow.world)?.name} · Level\u00a0${levelNow.index}` : "";
  const splitFits = (flex: number) => columnsRoom / (1 + flex) >= START_WORDS_MIN && textLines(pillNow, 13 * pillScale, columnsRoom / (1 + flex) - 30) === 1;
  const splitKey = twoColumns && shortSide && fontScale < LARGE_TEXT && levelNow ? `${levelNow === "endless" ? "endless" : levelNow.id}|${usableWidth}|${fontScale}` : "";
  // The split is measured once for each card, width and text size, so a later choice (a dare) never moves the columns
  // under the child's finger. The window's height is not in it: neither column's height depends on it, and a change of
  // height alone (a mobile browser's toolbars) would flash the card from 2 to 1 to 1.5 to 1 and back. It is measured
  // at 1.5 to 1 ("measure"), then, where the choices are the taller column, at 2 to 1 ("try"), which stays only if the
  // card is shorter.
  type Split = { key: string; stage: "measure" | "try" | "final"; wide: boolean };
  const [splitDone, setSplit] = useState<Split>({ key: "", stage: "final", wide: false });
  const split: Split = splitDone.key === splitKey ? splitDone : { key: splitKey, stage: "measure", wide: false };
  const wideNow = split.stage === "try" || (split.stage === "final" && split.wide);
  const choicesFlex = splitKey && wideNow && splitFits(START_CHOICES_PHONE) ? START_CHOICES_PHONE : START_CHOICES;
  const wordsColumn = columnsRoom / (1 + choicesFlex);
  const startColumns = twoColumns && fontScale < LARGE_TEXT && splitFits(choicesFlex);
  const splitBox = useRef({ key: "", stage: "final" as Split["stage"], canWide: false, tall: 0, about: 0, choices: 0 });
  const measureSplit = useCallback((part: "about" | "choices", tall: number) => {
    const box = splitBox.current;
    if (!box.key) return;
    box[part] = tall;
    if (!(box.about > 0 && box.choices > 0)) return;
    const key = box.key, card = Math.max(box.about, box.choices);
    box.key = "";
    if (box.stage === "measure" && box.choices > box.about + 1 && box.canWide) { splitBox.current.tall = card; setSplit({ key, stage: "try", wide: false }); }
    else if (box.stage === "try") setSplit({ key, stage: "final", wide: card < box.tall - 1 });
    else setSplit({ key, stage: "final", wide: false });
  }, []);
  const canWide = splitFits(START_CHOICES_PHONE);
  useLayoutEffect(() => {
    // Each stage measures afresh; the height at 1.5 to 1 is kept for the try.
    const box = splitBox.current;
    if (splitKey && split.stage !== "final") splitBox.current = { key: splitKey, stage: split.stage, canWide, tall: split.stage === "try" ? box.tall : 0, about: 0, choices: 0 };
    else splitBox.current = { ...box, key: "", about: 0, choices: 0 };
  }, [splitKey, split.stage, canWide]);
  // A wider start card in landscape wraps large text into fewer lines, so Helper and the Dare are fewer scrolls away.
  const cardMax = startColumns ? 960 : width > height ? 640 : 480;
  // In landscape at large text the hero would fill most of the short scroll window above the card.
  const cardHero = width > height && fontScale >= 2 ? 72 : 108;
  // Where the child's Islander plays (Crab Crossing's 3D worlds), the pictures show them with the hero beside them.
  const withIslander = !!level && !!play.heroWithIslander?.(level === "endless" ? "endless" : level.world);
  // Where the Islander plays with no hero beside them (Number Lagoon), the pictures show the Islander alone.
  const islanderAlone = !withIslander && !!level && !!play.islanderAlone?.(level === "endless" ? "endless" : level.world);
  const heroPicture = withIslander ? "pair" : islanderAlone ? "islander" : undefined;
  // Each game chooses its header for the round from its own play entry; before and after a round the header sits above.
  const headerMode = playing && level ? play.headerMode?.(level, { width, height, players: together ? 2 : 1, fontScale, topInset: insets.top }) : undefined;
  const overlaid = headerMode === "overlay", headerTextMax = 2;
  // The header for the map and the start card is the view an "overlay" round would keep. On the web that view would
  // never measure itself: react-native-web watches a view's size only from its mount, and only a view that had
  // `onLayout` then, and starting the round changes only the header's border and padding, which its observer does not
  // see either. So each time "overlay" begins, the header gets a new key and mounts fresh, and is measured. It keeps
  // that key when the round ends, so the Back button a closing sheet hands focus back to stays the same view; nothing
  // in the header holds focus as a round starts. A turn mid-round changes the header's width, which is measured; a change
  // to the top safe area alone changes only its padding, which `overlayHeight` adds in.
  const [overlayHeader, setOverlayHeader] = useState({ overlaid, count: overlaid ? 1 : 0 });
  if (overlayHeader.overlaid !== overlaid) setOverlayHeader({ overlaid, count: overlayHeader.count + (overlaid ? 1 : 0) });
  const flightChrome = playing && game.id === "fruit-bat-flight";
  // A board that draws its own weather (the game's `ownWeather`) gets no shared 2D weather layer over it; Fruit Bat never has it.
  const ownWeather = flightChrome || (!!level && !!play.ownWeather?.(level));
  const lagoonGame = game.id === "lagoon-run", lagoonChrome = playing && lagoonGame;
  // An edge-to-edge round (the game's `edgeToEdge`) reaches out past the safe areas, as Lagoon Run's route does.
  const edgeToEdge = playing && !!level && !!play.edgeToEdge?.(level), edgeChrome = lagoonChrome || edgeToEdge;
  // Lagoon Run's route draws edge to edge (src/app/arcade.tsx), so this screen keeps it clear of the safe areas
  // itself, as it does an edge-to-edge round. Every other game's route already keeps this screen inside them.
  const topSafe = lagoonGame || edgeToEdge ? insets.top : 0, leftSafe = lagoonGame || edgeToEdge ? insets.left : 0, rightSafe = lagoonGame || edgeToEdge ? insets.right : 0;
  // Back and Pause in "controls" and "side" sit over the scene with no dark bar behind them, so they keep the
  // shell border. Only the "side" column's text sits on a dark fill, so it uses the light ink.
  const darkOverlayHeader = overlaid || lagoonChrome, lightInk = darkOverlayHeader || headerMode === "side";
  const headerBg = lagoonChrome ? "#204946CE" : overlaid || headerMode === "side" ? "#173D4AAA" : flightChrome ? flightPalette.chrome : SHELL_BG;
  const headerInk = lightInk ? "#FFFDF8" : flightChrome ? flightPalette.ink : SHELL_INK;
  const headerSubInk = lightInk ? "#EBF6F2" : flightChrome ? flightPalette.muted : SHELL_MUTED;
  // The header's Pause button and a board's own Pause (`onPause`) are this one action. It does nothing once the
  // round's result is credited, outside a round, or behind another sheet, so a late call from a board never opens
  // Pause over the result or waits behind "Back to the map?". Save-retry and a board's ending beat still pause.
  // It reads the round and sheet as last drawn, so a board holding an older copy is stopped the same way.
  const pauseGate = useRef({ playing, sheet });
  useLayoutEffect(() => { pauseGate.current = { playing, sheet }; }, [playing, sheet]);
  const pause = useCallback(() => {
    if (!pauseGate.current.playing || credited.current === liveRound.current || pauseGate.current.sheet) return;
    setPaused(true);
  }, [setPaused]);
  // On the web, closing Pause back into play (Resume, Close or Escape) puts the keyboard on the round's play surface,
  // not back on the Pause button, so Space plays on (playSurface.ts). Every other way out of Pause keeps the sheet's usual return.
  // The choice lasts from Resume, Close or Escape until the sheet asks for it once it has gone; Pause opening again, or
  // the screen leaving, lets go of it.
  const web = Platform.OS === "web", arenaRef = useRef<View>(null), backToPlay = useRef(false);
  const resume = () => { backToPlay.current = !finishError; setPaused(false); };
  const playFocus = useCallback(() => {
    const back = backToPlay.current;
    backToPlay.current = false;
    return back && pauseGate.current.playing && !pauseGate.current.sheet ? playSurfaceIn(arenaRef.current, game.name) : null;
  }, [game.name]);
  // The top safe area in the header's own padding, and the board's "overlay" height from the header's last measure.
  // A change to the top safe area alone (Safari's or an installed web app's safe area, iPad Split View) changes only
  // that padding. On the web the header is not measured again then (react-native-web watches its content box), so
  // the measured height moves by the change here, and the header is kept, with the focus on Back or Pause. On native
  // the padding change is measured, with the new safe area as its `top`, so this is the measured height itself.
  // A measure records the padding drawn when it is read, not when it was asked for: react-native-web takes the
  // handler as its observer fires and reads the height a task later, and the safe area may change in between (a
  // turn whose resize comes before the safe area's). So `onLayout` reads the padding last committed (`headerTopNow`).
  // What a board's GLStage (through FirstFrame) or the board itself calls as it mounts: see `firstFrame` in plays.tsx.
  const firstFrame = useCallback(() => {
    const gate = firstFrames.current;
    if (!gate.open && !gate.covering) return () => {};
    gate.waiting++;
    let drawn = false;
    return () => {
      if (drawn) return;
      drawn = true;
      gate.waiting--;
      // Read again a moment later: a stage that lets go and asks again at once (React's strict mode) keeps the cover.
      if (!gate.waiting && gate.covering) queueMicrotask(() => { if (!gate.waiting && gate.covering && firstFrames.current === gate) reveal(gate.round); });
    };
  }, [reveal]);
  const headerTop = edgeChrome ? insets.top : 0, headerTopNow = useRef(headerTop);
  useLayoutEffect(() => { headerTopNow.current = headerTop; }, [headerTop]);
  const overlayHeight = headerHeight.top === undefined || headerHeight.top === headerTop ? headerHeight.height : headerHeight.height - headerHeight.top + headerTop;
  const board = level && playing ? <FirstFrame.Provider value={firstFrame}><play.Board atmosphere={atmosphere} key={round} savedReef={savedReef} onSaveReef={onSaveReef} level={level} seed={seed} helper={ended?.round === round ? ended.helper : helperOn} active={active} outfit={p.outfit} onResult={onResult} onEnd={onEnd} onTone={sound.tone} onSay={sound.say} debug={debug || (__DEV__ && !flightChrome)} scores={store.save.arcade?.scores ?? []} arrows={store.save.settings.crossingArrows !== false} dare={roundDare !== null ? arcadeDare(roundDare) : undefined} {...arena} overlayTop={arcadeOverlayTop(headerMode, overlayHeight, topSafe)} overlayInsets={edgeChrome ? insets : undefined} family={family} onPause={pause} firstFrame={firstFrame}/></FirstFrame.Provider> : null;
  // The round shows once every picture its board asked to wait for is drawn, or at the limit, whichever comes first.
  useLayoutEffect(() => {
    // After the round's first commit, the board's own layout effects included: nothing asked, and it shows as it is.
    const gate = firstFrames.current;
    // A round whose board has gone (left, or a change of learner) lets go of its cover copy, shown or not, and of its
    // hold: a late first frame from its board then reveals nothing (and never closes a later Show me sheet).
    if (!boardRound) { Object.assign(gate, { cover: null, open: false, covering: false, teach: false }); return; }
    if (gate.round !== boardRound || !gate.open) return;
    gate.open = false;
    if (!gate.waiting || !gate.cover) { reveal(boardRound); return; }
    gate.covering = true;
    setCover(gate.cover);
    gate.limit = setTimeout(() => reveal(boardRound), ARCADE_FIRST_FRAME_LIMIT);
    return () => { clearTimeout(gate.limit); gate.limit = undefined; };
  }, [boardRound, reveal]);
  // Pause (the app going to the background, say) ends the card's cover at once, so only Pause is up over the round.
  useLayoutEffect(() => {
    const gate = firstFrames.current;
    if (paused && boardRound && gate.round === boardRound && gate.covering && !gate.teach) reveal(boardRound);
  }, [paused, boardRound, reveal]);
  // Nothing reaches the round while it is held: the cover and the held sheet take every touch, the round is hidden from
  // screen readers (`covered`), and on the web it is inert and no key reaches it (every board listens on the window),
  // nor moves the focus.
  const holding = coverOn || teachHeld, underSheets = useRef<View>(null);
  useLayoutEffect(() => {
    if (!holding || Platform.OS !== "web" || typeof window === "undefined") return;
    const hold = (event: KeyboardEvent) => { event.preventDefault(); event.stopImmediatePropagation(); };
    window.addEventListener("keydown", hold, true);
    window.addEventListener("keyup", hold, true);
    return () => { window.removeEventListener("keydown", hold, true); window.removeEventListener("keyup", hold, true); };
  }, [holding]);
  useLayoutEffect(() => {
    if (!holding || Platform.OS !== "web") return;
    // The round (its header and arena) under the cover, and the held Show me sheet's own page (the browser's modal,
    // drawn apart from this screen; only one sheet is ever up, so it is the one open modal): out of the focus order, the
    // pointer's reach and the accessibility tree until the round shows.
    const held = [domOf(underSheets.current), ...teachHeld ? openDialogs() : []].filter((n): n is DomNode => !!n);
    for (const node of held) { node.setAttribute("inert", ""); node.setAttribute("aria-hidden", "true"); }
    return () => { for (const node of held) { node.removeAttribute("inert"); node.removeAttribute("aria-hidden"); } };
  }, [holding, teachHeld]);
  const helperCopy = typeof play.helperDetail === "function" ? play.helperDetail(isLearning, level ?? undefined) : play.helperDetail ?? "Slower play. Five hearts. Same stars.";
  // Free Play shows the screen's own Helper line unless the game gives its own (ArcadePlay.helperDetailInFreePlay).
  const helperLine = level === "endless" && !(play.helperDetailInFreePlay && typeof play.helperDetail === "function") ? "Slower play. No level stars in free play." : helperCopy;
  const showNextPrimary = !!(nextOpen && result?.cleared);
  // On a phone held sideways the screen is too short for the result's pictures, card and buttons in one column, so
  // the summary takes the left column and the round's own buttons start at the top of the right one, with any
  // rewards under them: Next level, Play again and Map are on screen without scrolling. Their text stops growing at
  // 2x there, as the start dock's does. Reading order stays the same as upright: summary, buttons, rewards.
  // Every phone held sideways is at least 568 pt wide; a narrower short window (a small web or Stage Manager window)
  // keeps one column, so each column is never too narrow for the buttons' words.
  const sideways = shortSide, actionText = sideways ? headerTextMax : undefined;
  // The start card's pieces, drawn in one column upright and at accessibility sizes, or in two columns held sideways.
  const startShown = !playing && !!level && !result, startLevel = startShown || coverOn ? level : null, phoneColumns = startColumns && sideways;
  const startAlign = phoneColumns ? "left" as const : "center" as const;
  // A short window (a phone held sideways, or any window at most 500 pt tall) with the card in one column: the picture
  // above the card is left out, so the level's pill and name are in the first view.
  const startShortWindow = height <= 500;
  // The start card's pieces, as the first view measures them (`StartPieces`); the cover's copy of the card has none.
  const piece = (copy: boolean, id: string) => copy ? undefined : pieces.props(id);
  const textPiece = (copy: boolean, id: string) => copy ? undefined : pieces.textProps(id);
  // A part of the card made of rows (Helper, the dare, the family setup): each row, and each line of its words, a piece.
  const pieceRows = (copy: boolean, id: string): Measure | undefined => copy ? undefined : { view: part => pieces.props(`${id}-${part}`), text: part => pieces.textProps(`${id}-${part}`) };
  const startCardWidth = Math.min(cardMax, width - insets.left - insets.right - 32);
  // On a phone held sideways the picture sits beside the level's name and its pill, so the words start near the top,
  // when they fit there whole: the name with no word broken, and the pill on one line. Otherwise it sits above them.
  const startName = startLevel === "endless" ? "Make it your own" : startLevel?.name ?? "";
  const startPill = pillNow;
  const besideHero = wordsColumn - START_SIDE_HERO - 12;
  const heroBeside = phoneColumns && wordsFit(startName, 28, besideHero) && textLines(startPill, 13 * pillScale, besideHero - 30) === 1;
  // The level name's line: the whole card upright; held sideways, its column (beside the picture, there).
  const titleLine = startColumns ? wordsColumn - (heroBeside ? START_SIDE_HERO + 12 : 0) : startCardWidth - 50;
  // In a column the pill keeps to one line: its words stop growing where they would wrap.
  const pillMax = startColumns ? linesFitMultiplier(startPill, 13, titleLine - 30, 1, headerTextMax) : headerTextMax;
  const startBadge = (copy: boolean) => startLevel && (
    <View {...piece(copy, "pill")} style={{ backgroundColor: SHELL_BG, borderRadius: 999, borderWidth: 1, borderColor: SHELL_BORDER, paddingHorizontal: 14, paddingVertical: 4 }}>
      <Copy maxFontSizeMultiplier={pillMax} style={{ color: SHELL_LAGOON, fontSize: 13, lineHeight: 18, fontWeight: "800", textAlign: "center" }}>
        {startPill}
      </Copy>
    </View>
  );
  const startTitle = (copy: boolean) => startLevel && (
    <Heading
      {...textPiece(copy, "title")}
      maxFontSizeMultiplier={wordFitMultiplier(startLevel === "endless" ? "Make it your own" : startLevel.name, 28, titleLine, headerTextMax)}
      style={{ ...headingFace, textAlign: startAlign, fontSize: 28, lineHeight: 33, color: SHELL_INK }}
    >
      {startLevel === "endless" ? "Make it your own" : startLevel.name}
    </Heading>
  );
  const startWords = (copy: boolean) => startLevel && <>
    <Heading {...textPiece(copy, "goal")} maxFontSizeMultiplier={headerTextMax} style={{ ...titleFace, textAlign: startAlign, fontSize: 20, lineHeight: 25, color: SHELL_MUTED }}>
      {goal}
    </Heading>

    {holdsReef && (
      <Copy {...textPiece(copy, "reef")} style={{ textAlign: startAlign, fontSize: 14, color: SHELL_MUTED }}>Starting a new round replaces your saved reef. Use Map to continue it instead.</Copy>
    )}

    {startRefused === "card" && <Copy {...textPiece(copy, "refused")} testID="arcade-start-refused" style={{ textAlign: startAlign, fontSize: 14, color: SHELL_INK, fontWeight: "700" }}>{START_REFUSED}</Copy>}
  </>;
  const startChoices = (copy: boolean) => startLevel && <>
    <View {...piece(copy, "goals")} style={{ width: "100%", gap: phoneColumns ? 6 : 10, backgroundColor: SHELL_CREAM, borderRadius: 20, borderWidth: 1, borderColor: "#EFE0C6", padding: phoneColumns ? 10 : 14 }}>
      {startLevel === "endless" ? (
        <Copy {...textPiece(copy, "goals-free")} style={{ textAlign: "center", color: SHELL_INK }}>Your own pace. Finish whenever you like.</Copy>
      ) : (
        startLevel.goals.map((goalLine, i) => (
          <View key={i} {...piece(copy, `goals-${i}`)} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <StarDisplay stars={i + 1} size={18} />
            <Copy style={{ flex: 1, color: i === 0 ? SHELL_INK : SHELL_MUTED, fontSize: i === 0 ? 17 : 14, lineHeight: i === 0 ? 22 : 19, fontWeight: i === 0 ? "800" : "600" }}>
              {goalLine}
            </Copy>
          </View>
        ))
      )}
    </View>

    <View style={{ width: "100%" }}>
      <ToggleRow
        label="Helper"
        detail={helperLine}
        value={person.helper}
        onChange={value => arcade({ type: "helper", value }, expected)}
        measure={pieceRows(copy, "helper")}
      />
    </View>

    {startLevel !== "endless" && !together && !comfort.youngChild && daresFor(game.id, startLevel.id).length > 0 && (
      <DareChoice measure={pieceRows(copy, "dare")} dares={daresFor(game.id, startLevel.id)} selected={dare} marked={marked} onSelect={slot => { setDare(slot); if (slot !== null) setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 0); }} />
    )}

    {play.familyMatch && <FamilySetup measure={pieceRows(copy, "family")} mode={mode} strength={strength} match={match} onMode={setMode} onStrength={setStrength} onMatch={editMatch} learners={learnersOn ? { people: partnerChips(store.save, owner.id), choice: partner, onChoice: setPartner } : undefined} />}

    {startLevel === "endless" && !together && (
      <View style={{ width: "100%", gap: 10 }}>
        <Copy {...textPiece(copy, "name-label")} style={{ color: SHELL_INK, fontWeight: "700" }}>Name for the local family board</Copy>
        <TextInput {...piece(copy, "name-field")} accessibilityLabel="Free-play player name" value={name} maxLength={24} onChangeText={setName} style={[styles.input, { borderColor: SHELL_BORDER, backgroundColor: SHELL_PAPER, color: SHELL_INK }]} />
        <View {...piece(copy, "name-chips")} style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>{store.save.players?.map(n => <Chip key={n} selected={name === n} onPress={() => setName(n)}>{n}</Chip>)}</View>
      </View>
    )}
  </>;
  // Upright, "How to play" ends the card. Held sideways it sits in the dock beside Start, once Start says "Let's play"
  // (`startDock`'s `howTo`).
  // Its words stop growing where they would take more than two lines of their share of the dock (its 1 to Start's 1.25,
  // less a 12 pt gap and the button's padding and border), and at 1.5x on a phone held sideways.
  const howToMax = linesFitMultiplier("How to play · show me", 16, (Math.min(960, usableWidth - 32) - 12) / 2.25 - 29, 2, sideways ? CHROME_MAX : headerTextMax);
  const startHowTo = (copy: boolean) => twoColumns ? (
    <Button
      quiet
      compact
      maxFontSizeMultiplier={howToMax}
      onPress={() => teach(true)}
      style={{ flex: 1, minHeight: sideways ? 48 : 54, borderRadius: 20, backgroundColor: SHELL_CREAM, borderWidth: 1.5, borderColor: SHELL_BORDER }}
      textStyle={{ color: SHELL_INK, fontSize: 16, fontWeight: "700", textAlign: "center" }}
    >
      How to play · show me
    </Button>
  ) : (
    <View {...piece(copy, "howto")} style={{ width: "100%" }}>
      <Button
        quiet
        compact
        onPress={() => teach(true)}
        style={{ width: "100%", minHeight: 46, borderRadius: 16, backgroundColor: SHELL_CREAM, borderWidth: 1.5, borderColor: SHELL_BORDER }}
        textStyle={{ color: SHELL_INK, fontSize: 15, fontWeight: "700" }}
      >
        How to play · show me
      </Button>
    </View>
  );
  // At every size, while some of the start card is below the scroll view's bottom edge, "More below" shows between that
  // edge and the dock, so the card plainly scrolls and nothing looks cut off by the dock. It goes once the card's end is
  // in view. Showing it shortens the scroll view and hiding it at the card's end lengthens it, and neither undoes the
  // other: shown, more of the card is below the edge than before; hidden at the end, the card's end stays in view.
  const startTracked = startShown;
  // What the box holds goes with what it measured, and its offset is always the scroll view's own: wherever it starts
  // again at the top, the scroll view is sent there too. A round unmounts the scroll view (it comes back at the top and
  // reports its size again); a new level, a result or the map opens at the top; and turning the device with a card open
  // starts the card at the top, as the layout changes under it. A card that goes (or turns upright) takes its place in
  // the content with it, and reports it again where it is drawn. The result does the same when it turns between one
  // column and two (`sideways`), or between upright and sideways at any size (a tablet, a tall window): it starts again
  // at the top. Between one column and two its buttons are drawn again in a new place, so they rest until they report
  // it, and upright they have no column; in the same column they keep their box (nothing reports it again) and pin
  // from the top as before.
  const resultShape = `${sideways}:${width > height}`;
  const startWas = useRef({ level: startLevel, sideways: twoColumns, playing, result, resultShape, resultSideways: sideways });
  useLayoutEffect(() => {
    const box = startBox.current, was = startWas.current;
    const turned = !!startLevel && was.level === startLevel && was.sideways !== twoColumns;
    const shownResult = !playing && !!result, resultTurned = shownResult && was.result === result && was.resultShape !== resultShape;
    const resultRedrawn = resultTurned && was.resultSideways !== sideways;
    if (playing) box.view = 0;
    if (turned || resultTurned || was.level !== startLevel || (playing && !was.playing)) { box.y = 0; scroll.current?.scrollTo({ y: 0, animated: false }); }
    if (!startTracked) { box.top = 0; box.bottom = 0; }
    // The pieces' places go with the card they were taken from: a turn, another level or the card going starts them
    // again, and the pieces are measured where they are drawn next. The start area's height and "More below"'s row stay
    // while they are drawn (a card opened in an area of the same size reports no new layout), and go with them.
    if (!startTracked || turned || was.level !== startLevel) pieces.reset();
    startWas.current = { level: startLevel, sideways: twoColumns, playing, result, resultShape, resultSideways: sideways };
    box.tracked = startTracked;
    if (!shownResult) Object.assign(resultBox.current, { top: 0, bottom: 0, screen: 0, column: 0, actions: 0, actionsH: 0 });
    // Between one column and two, the buttons are drawn again (in a column of their own, or out of it), and report it there.
    if (resultRedrawn) { lastLift.current = 0; liftTo.current?.(0); Object.assign(resultBox.current, { actions: 0, actionsH: 0, ...!sideways && { column: 0 } }); }
    resultBox.current.tracked = shownResult; measureMore();
  }, [startTracked, startLevel, twoColumns, playing, result, sideways, resultShape, measureMore, pieces]);
  // What the first view is measured with: whether the star goals and Helper stay in view (two columns on a phone held
  // sideways), and the text size "More below" is drawn at. A sweep measures the start area's height (the scroll view
  // and "More below" together, which the snap never changes), "More below"'s own row and every piece: on native each
  // piece against the card's area, its ancestor, and the area and row by their own size (`measure`), each answering
  // later and measuring the first view again when it does; on the web from the page, with the area's and the card's
  // places, which react-native-web never reports when only they move. Every piece that lays out or whose lines change
  // asks for a sweep, and the asks of one frame make one. The screen sweeps at once when the card's shape may have
  // changed (another card, a turn, a new size or text size, a sheet closing, "More below" coming or going). Nothing is
  // read while the card is scrolled (the first view is only at its top: it sweeps again on the way back) or a sheet
  // is over it.
  const startAreaNode = useRef<View | null>(null), startMoreRow = useRef<View | null>(null), startCardNode = useRef<View>(null);
  const startArea = useCallback((node: View | null) => { startAreaNode.current = node; if (!node) firstView.current.area = 0; }, []);
  const startRow = useCallback((node: View | null) => { startMoreRow.current = node; if (!node) firstView.current.row = 0; }, []);
  const startCovered = useRef(false), startAsked = useRef(false);
  const remeasureStart = useCallback(() => {
    startAsked.current = false;
    const box = startBox.current;
    if (!box.tracked || box.y > 0.5 || startCovered.current) return;
    const f = firstView.current;
    if (web) {
      const rect = (node: unknown) => (node as { getBoundingClientRect?: () => { top: number; bottom: number; height: number } } | null)?.getBoundingClientRect?.();
      const area = rect(pieces.area), content = rect((pieces.area as { parentElement?: unknown } | null)?.parentElement), card = rect(startCardNode.current);
      f.area = rect(startAreaNode.current)?.height ?? 0; f.row = rect(startMoreRow.current)?.height ?? 0;
      if (area && content) box.top = area.top - content.top;
      if (area && card) box.bottom = card.bottom - area.top;
      pieces.readDom();
      measureMore();
    } else {
      StartPieces.measureHeight(startAreaNode.current, tall => { f.area = tall; measureMore(); });
      StartPieces.measureHeight(startMoreRow.current, tall => { f.row = tall; measureMore(); });
      pieces.measureNative(measureMore);
    }
  }, [web, pieces, measureMore]);
  const askStart = useCallback(() => {
    if (startAsked.current) return;
    startAsked.current = true;
    nextFrame(remeasureStart);
  }, [remeasureStart]);
  const startShape = `${startTracked}:${startLevel === "endless" ? "endless" : startLevel?.id ?? ""}:${twoColumns}:${phoneColumns}:${width}x${height}:${fontScale}:${!!sheet}:${moreBelow}`;
  const sweptShape = useRef("");
  useLayoutEffect(() => {
    Object.assign(firstView.current, { keep: phoneColumns, scale: fontScale });
    startCovered.current = !!sheet;
    pieces.listen(askStart);
    if (sweptShape.current !== startShape) { sweptShape.current = startShape; remeasureStart(); }
  });
  const onStartFrame = (event: LayoutChangeEvent) => { firstView.current.area = event.nativeEvent.layout.height; askStart(); };
  const onStartMoreRow = (event: LayoutChangeEvent) => { firstView.current.row = event.nativeEvent.layout.height; askStart(); };
  // On the web a view reports its size, never its place (react-native-web watches each view's box), so the buttons'
  // place goes stale when what is above them changes height (the break reminder going, the save banner coming or going,
  // a resized window) and they keep their own size. There, while the result shows, its places are read from the page
  // itself after every draw of the screen (each of those draws it again), as react-native-web's own measure reads them:
  // a view's offset in its parent, the parent's border included. Four reads, and only on the result.
  const entranceNode = useRef<View>(null), screenNode = useRef<View>(null), columnNode = useRef<View>(null), actionsNode = useRef<View>(null);
  const remeasureResult = useCallback(() => {
    if (!web || !resultBox.current.tracked) return;
    const offset = (node: View | null) => {
      const el = node as unknown as { offsetTop?: number; offsetParent?: { clientTop?: number } | null } | null;
      return typeof el?.offsetTop === "number" ? el.offsetTop + (el.offsetParent?.clientTop ?? 0) : undefined;
    };
    const top = offset(entranceNode.current), screen = offset(screenNode.current), actions = offset(actionsNode.current), column = sideways ? offset(columnNode.current) : 0;
    if (top === undefined || screen === undefined || actions === undefined || column === undefined) return;
    Object.assign(resultBox.current, { top, screen, column, actions });
    measureMore();
  }, [web, sideways, measureMore]);
  // After every draw, on purpose (no dependency list): see above.
  useLayoutEffect(() => { remeasureResult(); });
  // A control the keyboard focuses under the pinned buttons (Tab, on the web) is scrolled up to clear them: the browser
  // brings it only to the scroll view's edge, where the buttons sit. The browser has scrolled before the focus arrives,
  // and the scroll view may not have reported it yet, so this reads the live offset from the page, works out where the
  // strip sits at that offset (not where it was last drawn), and only ever scrolls on from there.
  const uncoverFocus = (event: { target?: unknown }) => {
    if (!web || !resultBox.current.tracked) return;
    type Box = { top: number; bottom: number };
    const rect = (node: unknown) => (node as { getBoundingClientRect?: () => Box } | null)?.getBoundingClientRect?.();
    const page = (scroll.current as unknown as { getScrollableNode?: () => unknown } | null)?.getScrollableNode?.() as { scrollTop?: number } | null | undefined;
    const box = startBox.current, r = resultBox.current;
    if (typeof page?.scrollTop === "number") box.y = page.scrollTop;
    const actions = actionsNode.current as unknown as { contains?: (node: unknown) => boolean } | null;
    const target = rect(event.target), frame = rect(page);
    if (resultLift(box.y, box.view, resultEnd(r), r.actionsH) < 0 && target && frame && !actions?.contains?.(event.target)) {
      const bottom = frame.top + box.view;
      const by = uncoverBy(target, { top: bottom - RESULT_PIN_MARGIN - r.actionsH - RESULT_PIN_ABOVE, bottom });
      if (by > 0) { box.y += by; scroll.current?.scrollTo({ y: box.y, animated: false }); }
    }
    measureMore();
  };
  const resultColumn = (testID: string, children: React.ReactNode, buttons = false) => sideways
    ? <View testID={testID} {...buttons && { ref: columnNode, onLayout: (event: LayoutChangeEvent) => { resultBox.current.column = event.nativeEvent.layout.y; measureMore(); } }} style={{ flex: 1, minWidth: 0, gap: 14, alignItems: "center" }}>{children}</View>
    : children;

  // The round's own sheets are drawn in this screen (Sheet `overGame`), beside everything they cover.
  const pauseOpen = playing && paused && !sheet;
  // Pause's way back to How to play (`pauseFocus`) is only for the Pause that How to play closes onto. Any other way out
  // (Resume, the map, a result, a reef resumed, Start, a change of learner) has neither sheet up, and lets go of it.
  useLayoutEffect(() => { if (!pauseOpen && sheet !== "teach") fromPauseTeach.current = false; }, [pauseOpen, sheet]);
  useEffect(() => { if (pauseOpen) backToPlay.current = false; }, [pauseOpen]);
  useEffect(() => () => { backToPlay.current = false; }, []);
  const covered = pauseOpen || sheet === "leave" || sheet === "teach" || coverOn;
  // iOS's swipe in from the left edge would leave the game with no question asked: past an open sheet, or in a round
  // where a swipe is also how the child plays.
  const navigation = useNavigation<{ setOptions(options: { gestureEnabled: boolean }): void }>(), mayLeave = !playing && !covered;
  useEffect(() => { navigation.setOptions({ gestureEnabled: mayLeave }); }, [navigation, mayLeave]);
  useEffect(() => () => { navigation.setOptions({ gestureEnabled: true }); }, [navigation]);
  // A closing sheet leaves a screen reader with nothing to read: send it to the game's name, not to the Map button beside it.
  // The "controls" bar has no title, so there the reader goes to its Pause button instead.
  const gameName = useRef<React.ComponentRef<typeof Text>>(null), pauseRef = useRef<View>(null), wasCovered = useRef(false);
  useEffect(() => {
    if (wasCovered.current && !covered) sendReaderTo(gameName.current ?? pauseRef.current);
    wasCovered.current = covered;
  }, [covered]);

  // The header's pieces, shared by every header mode.
  const roundLine = level === "endless" ? "Free play" : `${game.worlds.find(w => w.id === level?.world)?.name ?? ""} · Level\u00a0${level?.index}${roundDare !== null ? `\u00a0· Dare: ${arcadeDare(roundDare)?.title ?? ""}` : ""}`;
  // On a phone at large text the usual header keeps to 120 pt in portrait and 80 pt in landscape during a round
  // (roundHeaderFit.ts): the name and the round line grow together. Elsewhere, and wherever it already fits, both stop at 2x.
  const roundText = playing && level && (headerMode === undefined || overlaid)
    ? roundHeaderText({ width, height, fontScale, name: game.name, line: roundLine, cap: headerTextMax, headerWidth: width - insets.left - insets.right })
    : { name: headerTextMax, line: headerTextMax };
  // `shell` draws it as the map and the start card have it, for the round's cover.
  const backButtonOf = (shell: boolean) => (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={level ? "Map" : "Arcade"}
      onPress={() => { if (playing) setSheet("leave"); else if (level) { setLevel(null); setResult(null); setStartRefused(null); toTop(); } else router.replace("/arcade"); }}
      style={{
        minWidth: 44,
        minHeight: 44,
        width: 44,
        height: 44,
        borderRadius: 22,
        backgroundColor: flightChrome && !shell ? "#F2E6D6" : SHELL_PAPER,
        borderWidth: 1.5,
        borderColor: darkOverlayHeader && !shell ? "rgba(255, 253, 248, 0.45)" : SHELL_BORDER,
        alignItems: "center",
        justifyContent: "center",
        boxShadow: "0 2px 0 rgba(61, 43, 36, 0.1)",
      }}
    >
      <Icon name="back" color={SHELL_INK} />
    </PressableScale>
  );
  const backButton = backButtonOf(false);
  const settingsButton = (
    <Button
      quiet
      compact
      maxFontSizeMultiplier={headerTextMax}
      onPress={() => setSheet("settings")}
      style={{
        minHeight: 44,
        borderRadius: 999,
        paddingHorizontal: 14,
        paddingVertical: 8,
        backgroundColor: SHELL_PAPER,
        borderWidth: 1.5,
        borderColor: SHELL_BORDER,
        boxShadow: "0 2px 0 rgba(61, 43, 36, 0.08)",
      }}
      textStyle={{ color: SHELL_INK, fontSize: 14, fontWeight: "700" }}
    >
      Settings
    </Button>
  );
  const pauseButton = (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel="Pause"
      {...headerMode === "controls" && { ref: pauseRef }}
      onPress={pause}
      style={{
        minWidth: 44,
        minHeight: 44,
        width: 44,
        height: 44,
        borderRadius: 22,
        backgroundColor: flightChrome ? "#F2E6D6" : SHELL_PAPER,
        borderWidth: 1.5,
        borderColor: darkOverlayHeader ? "rgba(255, 253, 248, 0.45)" : SHELL_BORDER,
        alignItems: "center",
        justifyContent: "center",
        boxShadow: "0 2px 0 rgba(61, 43, 36, 0.1)",
      }}
    >
      <Svg width={22} height={22} viewBox="0 0 24 24" accessible={false}>
        <Rect x={5} y={4} width={5} height={16} rx={2} fill={SHELL_INK} />
        <Rect x={14} y={4} width={5} height={16} rx={2} fill={SHELL_INK} />
      </Svg>
    </PressableScale>
  );

  // Never collapsed: hiding it from screen readers would otherwise make it a real native view each time a sheet opens,
  // which moves the running board to a new parent, and Android then throws its 3D surface away.
  // The start card and its dock, as the start area draws them, or as the round's cover draws a copy of them (`copy`:
  // no test IDs and no measures, so the copy never stands in for the card the start area measures).
  // The card's area moving (the save banner, the top padding on a turn) or the card changing measures the first view again.
  const onStartArea = (event: LayoutChangeEvent) => { startBox.current.top = event.nativeEvent.layout.y; measureMore(); askStart(); };
  const onStartCard = (event: LayoutChangeEvent) => { const { y, height: tall } = event.nativeEvent.layout; startBox.current.bottom = y + tall; measureMore(); askStart(); };
  const onStartAbout = (event: LayoutChangeEvent) => measureSplit("about", event.nativeEvent.layout.height);
  const onStartChoices = (event: LayoutChangeEvent) => measureSplit("choices", event.nativeEvent.layout.height);
  const onDockStart = () => { if (p.coached) start(); else teach(true); };
  const startCard = (copy: boolean) => (
        <View style={{ flexGrow: 1, minHeight: Math.max(0, height - insets.top - insets.bottom - 162), justifyContent: "center", alignItems: "center", paddingHorizontal: 16, paddingBottom: 12, gap: 12 }} ref={copy ? undefined : pieces.setArea} onLayout={copy ? undefined : onStartArea}>
          {!startColumns && !startShortWindow && <Hero game={game.id} size={cardHero} outfit={p.outfit} active={!copy && foreground && !sheet} companion={heroPicture} />}
          <View
            {...!copy && { ref: startCardNode }}
            testID={copy ? undefined : "arcade-start-card"}
            onLayout={copy ? undefined : onStartCard}
            style={{
              width: "100%",
              maxWidth: cardMax,
              backgroundColor: SHELL_PAPER,
              borderRadius: 28,
              borderWidth: 1.5,
              borderColor: SHELL_BORDER,
              padding: startColumns && sideways ? 12 : 22,
              gap: startColumns ? sideways ? 16 : 24 : 14,
              alignItems: startColumns ? "flex-start" : "center",
              boxShadow: SHELL_CARD_SHADOW,
              ...startColumns && { flexDirection: "row" as const },
            }}
          >
            {startColumns ? <>
              <View testID={copy ? undefined : "arcade-start-about"} onLayout={copy ? undefined : onStartAbout} style={{ flex: 1, minWidth: 0, gap: sideways ? 10 : 14, alignItems: sideways ? "stretch" : "center" }}>
                {sideways ? (
                  // A phone held sideways: the picture beside the level's name, so the words start near the top, or above
                  // it where the name or its pill would not fit beside it whole.
                  <View style={heroBeside ? { flexDirection: "row", alignItems: "center", gap: 12 } : { gap: 8, alignItems: "flex-start" }}>
                    <Hero game={game.id} size={START_SIDE_HERO} outfit={p.outfit} active={!copy && foreground && !sheet} companion={heroPicture} />
                    <View style={{ ...heroBeside && { flex: 1 }, minWidth: 0, gap: 6, alignItems: "flex-start" }}>{startBadge(copy)}{startTitle(copy)}</View>
                  </View>
                ) : <>
                  <Hero game={game.id} size={cardHero} outfit={p.outfit} active={!copy && foreground && !sheet} companion={heroPicture} />
                  {startBadge(copy)}{startTitle(copy)}
                </>}
                {startWords(copy)}
              </View>
              <View testID={copy ? undefined : "arcade-start-choices"} onLayout={copy ? undefined : onStartChoices} style={{ flex: choicesFlex, minWidth: 0, gap: sideways ? 10 : 14 }}>
                {startChoices(copy)}
              </View>
            </> : <>
              {startBadge(copy)}
              {startTitle(copy)}
              {startWords(copy)}
              {startChoices(copy)}
              {/* Held sideways, "How to play" sits in the dock beside Start instead, so it is never cut at the dock's edge. */}
              {!twoColumns && startHowTo(copy)}
            </>}
          </View>
        </View>
  );
  const startDock = (copy: boolean, coached = p.coached, howTo = twoColumns && coached) => (
      <View
        testID={copy ? undefined : "arcade-start-dock"}
        style={{
          paddingHorizontal: 16,
          paddingVertical: sideways ? 6 : 12,
          backgroundColor: SHELL_BG,
          borderTopWidth: 1.5,
          borderColor: SHELL_BORDER,
        }}
      >
        {/* Held sideways, "How to play" sits on the left of Start, in the order the card upright reads them and a screen
            reader and the Tab key meet them. Before the child has been shown the game, Start itself says "Show me & play"
            and does the same, so it stands alone. */}
        <View style={{ width: "100%", maxWidth: twoColumns ? 960 : cardMax, alignSelf: "center", ...howTo && { flexDirection: "row" as const, gap: 12 } }}>
          {howTo && startHowTo(copy)}
          <Button
            maxFontSizeMultiplier={headerTextMax}
            onPress={onDockStart}
            style={{
              ...howTo ? { flex: 1.25 } : { width: "100%" },
              minHeight: sideways ? 48 : 54,
              borderRadius: 20,
              backgroundColor: SHELL_CORAL,
              borderWidth: 1.5,
              borderColor: "#D95D42",
              boxShadow: "0 4px 0 #C8573D",
              ...sideways && { paddingVertical: 8 },
            }}
            textStyle={{ ...headingFace, color: SHELL_INK, fontSize: 18 }}
          >
            {coached ? "Let’s play" : "Show me & play"}
          </Button>
        </View>
      </View>
  );
  // While a round's first picture is still to come (`firstFrame`), a still copy of the start card over the round: its
  // header, card and dock as the child last saw them, scrolled where they were. It is only drawn, never read, focused or
  // pressed, and it keeps every touch from the round below. Under the sheet the round started from, the same.
  const coverEdge = (side: "top" | "bottom" | "left" | "right") => lagoonGame || edgeToEdge ? insets[side] : 0;
  // The cover's whole drawn copy of the start card, scrolled where the card was: made once, at Start (`RoundCover.view`).
  const coverView = (y: number, more: boolean, coached: boolean) => (
      <View pointerEvents="none" style={{ flex: 1 }}>
        <View style={{ paddingHorizontal: 14, paddingVertical: 8, gap: 8, backgroundColor: SHELL_BG, borderBottomWidth: 1, borderBottomColor: "#EFE2CB" }}>
          <AtmosphereHeader/>
          <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
            {backButtonOf(true)}
            <View style={{ flex: 1, alignItems: "center" }}>
              <Heading maxFontSizeMultiplier={headerTextMax} style={{ ...headingFace, fontSize: 19, color: SHELL_INK, textAlign: "center" }}>{game.name}</Heading>
            </View>
            {settingsButton}
          </View>
        </View>
        <View style={{ flex: 1, minHeight: 0 }}>
          <View style={{ flex: 1, minHeight: 0, overflow: "hidden" }}>
            <View style={{ flexGrow: 1, width: "100%", paddingTop: startColumns && sideways ? 4 : 10, paddingBottom: 24, gap: 12, transform: [{ translateY: -y }] }}>
              <SaveStatus/>
              {startCard(true)}
            </View>
            {more && <StartFade/>}
          </View>
          {more && <StartMore fontScale={fontScale} below={startSnap}/>}
        </View>
        {startDock(true, coached)}
      </View>
  );
  const roundCover = coverOn && cover ? (
    <CoverGesture><View testID="arcade-round-cover" ref={inertOnWeb} {...HOLD_TOUCHES} aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{
      position: "absolute", top: 0, bottom: 0, left: 0, right: 0, zIndex: 30, backgroundColor: SHELL_BG,
      paddingTop: coverEdge("top"), paddingBottom: coverEdge("bottom"), paddingLeft: coverEdge("left"), paddingRight: coverEdge("right"),
    }}>
      {cover.view}
    </View></CoverGesture>
  ) : null;

  return <><View ref={underSheets} testID="arcade-under-sheets" collapsable={false} accessibilityElementsHidden={covered} importantForAccessibility={covered ? "no-hide-descendants" : "auto"} style={[{ flex: 1, backgroundColor: playing ? game.color : SHELL_BG }, lagoonGame && !playing && {
    paddingTop: insets.top, paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right,
  }, edgeToEdge && {
    marginTop: -insets.top, marginBottom: -insets.bottom, marginLeft: -insets.left, marginRight: -insets.right,
  }]}>
    {playing && !flightChrome && <PlayScene atmosphere={{ ...atmosphere, weather: "clear" }} Scene={play.Scene} game={game.id} world={level && level !== "endless" ? level.world : "w1"} active={foreground && !paused && !sheet}/>}

    {/* Clean Sunlit Floating Header. A game's header mode may swap it for a smaller one while a round plays. */}
    {headerMode === "controls" ? (
      // Only Back and Pause, 48 pt below the top safe area at every text size. Taps in the middle reach the board.
      <View
        testID="arcade-header"
        pointerEvents="box-none"
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          zIndex: 10,
          height: topSafe + ARCADE_CONTROLS_BAR,
          paddingTop: topSafe,
          paddingLeft: 14 + leftSafe,
          paddingRight: 14 + rightSafe,
          flexDirection: "row",
          alignItems: "center",
        }}
      >
        {backButton}
        <View testID="arcade-header-middle" pointerEvents="box-none" style={{ flex: 1, alignSelf: "stretch" }}/>
        {pauseButton}
      </View>
    ) : headerMode === "side" ? (
      // Back and the title in the left margin, Pause in the right, so the board keeps the full height.
      <View
        testID="arcade-header"
        pointerEvents="box-none"
        style={{
          position: "absolute",
          top: 0,
          bottom: 0,
          left: 0,
          right: 0,
          zIndex: 10,
          paddingTop: topSafe + 8,
          paddingLeft: 8 + leftSafe,
          paddingRight: 8 + rightSafe,
          flexDirection: "row",
          justifyContent: "space-between",
          alignItems: "flex-start",
        }}
      >
        <View testID="arcade-header-side" style={{ maxWidth: SIDE_COLUMN, padding: 8, gap: 6, borderRadius: 18, backgroundColor: headerBg, alignItems: "flex-start" }}>
          {backButton}
          <Heading ref={gameName} maxFontSizeMultiplier={headerTextMax} style={{ ...headingFace, fontSize: 15, color: headerInk }}>
            {game.name}
          </Heading>
          <Copy maxFontSizeMultiplier={headerTextMax} style={{ color: headerSubInk, fontSize: 12, lineHeight: 16 }}>
            {roundLine}
          </Copy>
        </View>
        {pauseButton}
      </View>
    ) : headerMode === "hidden" ? null : (
    // Each "overlay" round gets a freshly mounted header (`overlayHeader`), so it measures itself. See there.
    <View
      key={`header-${overlayHeader.count}`}
      testID="arcade-header"
      onLayout={overlaid ? event => { const next = Math.ceil(event.nativeEvent.layout.height), top = headerTopNow.current; setHeaderHeight(previous => previous.height === next && previous.top === top ? previous : { height: next, top }); } : undefined}
      style={[
        {
          paddingHorizontal: 14,
          paddingVertical: 8,
          gap: 8,
          backgroundColor: headerBg,
          borderBottomWidth: darkOverlayHeader || flightChrome ? 0 : 1,
          borderBottomColor: "#EFE2CB",
        },
        overlaid && { position: "absolute", top: 0, left: 0, right: 0, zIndex: 10 },
        edgeChrome && {
          paddingTop: 8 + headerTop,
          paddingLeft: 14 + insets.left,
          paddingRight: 14 + insets.right,
        },
      ]}
    >
      {!playing && <AtmosphereHeader/>}
      <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
        {backButton}

        <View style={{ flex: 1, alignItems: "center" }}>
          <Heading ref={gameName} maxFontSizeMultiplier={roundText.name} style={{ ...headingFace, fontSize: playing ? 17 : 19, color: headerInk, textAlign: "center" }}>
            {game.name}
          </Heading>
          {playing && (
            <Copy maxFontSizeMultiplier={roundText.line} style={[{ color: headerSubInk, fontSize: 12, lineHeight: 16, textAlign: "center" }]}>
              {roundLine}
            </Copy>
          )}
        </View>

        {playing ? pauseButton : settingsButton}
      </View>
    </View>
    )}

    {!!finishError && !paused && <View style={{ padding: 12, gap: 8, backgroundColor: "#FFF5D8", borderBottomWidth: 1, borderBottomColor: SHELL_BORDER }}><Copy style={{ color: SHELL_INK }}>{finishError}</Copy><Button onPress={() => setPaused(true)}>{invalidResult ? 'Result options' : 'Save my result'}</Button></View>}

    {/* On the web the arena is the play surface for a board that has none of its own: focusable, but no tab stop. It is
        named only when it takes the focus that way (playSurface.ts), so a board's own surface is never named twice.
        The arena and the start area have their own keys, so starting a round mounts a fresh arena instead of reusing
        the start area's view. A reused view never measures itself on the web (react-native-web watches a view's size
        only from its mount), so every board would keep the first guess at its height, 62 pt short. */}
    {playing ? <View key="arena" ref={arenaRef} testID="arcade-arena" {...web && { tabIndex: -1 as const }} style={[{ flex: 1, minHeight: 0, overflow: "hidden" }, web && { outlineWidth: 0 }]} onLayout={event => {
      const { width, height } = event.nativeEvent.layout;
      setArena(previous => previous.width === width && previous.height === height ? previous : { width, height });
    }}><SaveStatus/>{board}{!ownWeather && <GlobalWeatherLayer atmosphere={atmosphere} width={arena.width} height={arena.height} active={active} tint={false} sky={false} subtle/>}</View> : <View key="start" ref={startArea} testID="arcade-start-area" onLayout={onStartFrame} style={{ flex: 1, minHeight: 0 }}><View style={{ flex: 1, minHeight: 0 }}><ScrollView ref={scroll}
      // Always reported, from the level map on: a scroll view reports its size only when it changes, which may be before the card opens.
      onLayout={(event: LayoutChangeEvent) => { startBox.current.view = event.nativeEvent.layout.height; measureMore(); }}
      onScroll={(event: NativeSyntheticEvent<NativeScrollEvent>) => {
        const box = startBox.current, down = box.y > 0.5;
        box.y = event.nativeEvent.contentOffset.y;
        if (box.tracked || resultBox.current.tracked) measureMore();
        // Back at the card's top, its first view is measured again: nothing was read while it was scrolled.
        if (box.tracked && down && box.y <= 0.5) askStart();
      }}
      scrollEventThrottle={16}
      contentContainerStyle={{ flexGrow: 1, width: "100%", paddingTop: startShown && startColumns && sideways ? 4 : 10, paddingBottom: 24, gap: 12 }}>
      <SaveStatus/>
      {!level ? <>
        {!!offer && (
          <View style={{ paddingHorizontal: 16, maxWidth: 740, width: "100%", alignSelf: "center", gap: 6 }}>
            <View style={{ backgroundColor: SHELL_PAPER, borderRadius: 24, borderWidth: 1.5, borderColor: SHELL_BORDER, padding: 16, gap: 8, boxShadow: SHELL_CARD_SHADOW }}>
              <Button onPress={resumeReef} style={{ backgroundColor: SHELL_CORAL, borderColor: "#D95D42", borderRadius: 18, boxShadow: "0 4px 0 #C8573D" }} textStyle={{ ...headingFace, color: SHELL_INK, fontSize: 17 }}>
                Continue saved Reef Builder round
              </Button>
              <Copy style={{ color: SHELL_MUTED, textAlign: "center", fontSize: 14 }}>Your reef, pieces and moves are saved.</Copy>
            </View>
          </View>
        )}
        <LevelMap
          learnerChip={<LearnerChip/>}
          game={game}
          person={person}
          levels={levels}
          onLevel={choose}
          onOutfits={() => setSheet("outfits")}
          onChest={openChest}
          freeBest={freePlayBest(store.save.arcade, game.id)}
          active={foreground && !sheet}
          Scene={play.Scene}
          worldNote={play.worldNote}
          heroWithIslander={play.heroWithIslander}
          islanderAlone={play.islanderAlone}
          dareMark={comfort.youngChild ? undefined : id => { const own = daresFor(game.id, id); return !own.length ? null : own.some(d => marked(d.slot)) ? "earned" : "open"; }}
        />
        <View style={{ paddingHorizontal: 16, gap: 12, maxWidth: 740, width: "100%", alignSelf: "center" }}>
          <Button
            quiet
            onPress={() => setSheet("book")}
            style={{ backgroundColor: SHELL_PAPER, borderColor: SHELL_BORDER, borderWidth: 1.5, borderRadius: 22, minHeight: 50, boxShadow: "0 3px 0 rgba(61, 43, 36, 0.08)" }}
            textStyle={{ color: SHELL_INK, fontSize: 16, fontWeight: "800" }}
          >
            My sticker book
          </Button>
          {!!store.save.arcade?.scores.some(s => s.game === game.id) && (
            <View style={{ padding: 18, gap: 8, borderRadius: 24, backgroundColor: SHELL_PAPER, borderWidth: 1.5, borderColor: SHELL_BORDER, boxShadow: SHELL_CARD_SHADOW }}>
              <Heading style={{ ...headingFace, fontSize: 21, color: SHELL_INK }}>Family free-play board</Heading>
              {store.save.arcade.scores.filter(s => s.game === game.id).sort((a, b) => b.score - a.score).map(s => (
                <Copy key={s.name} style={{ color: SHELL_INK, fontWeight: "700" }}>{s.name} · {s.score} points</Copy>
              ))}
            </View>
          )}
        </View>
      </> : result ? (
        /* Elevated Warm Storybook Result Screen */
        <ResultEntrance key={round} nodeRef={entranceNode} reduced={reduced} still={screenReader} fill={!sideways} onLayout={event => { const { y, height: tall } = event.nativeEvent.layout; Object.assign(resultBox.current, { top: y, bottom: tall }); measureMore(); }}>
        <View testID="arcade-result-screen" ref={screenNode} {...web && { onFocus: uncoverFocus }} onLayout={event => { resultBox.current.screen = event.nativeEvent.layout.y; measureMore(); }} style={sideways
          ? { flexDirection: "row", alignItems: "flex-start", gap: 16, paddingHorizontal: 16, maxWidth: 960, width: "100%", alignSelf: "center" }
          : { flex: 1, minHeight: Math.max(0, height - insets.top - insets.bottom - 96), justifyContent: "center", gap: 14, alignItems: "center", paddingHorizontal: 16, maxWidth: 580, width: "100%", alignSelf: "center" }}>
          {resultColumn("arcade-result-summary", <>
          <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "center", gap: 16 }}>
            <Companion event={result.cleared ? "complete" : result.outcome === "stopped" ? "draw" : "loss"} size={sideways ? 84 : 120} active={foreground && !sheet} />
            {game.id !== "lagoon-run" && !islanderAlone && (
              <Hero game={game.id} size={sideways ? 76 : 108} outfit={p.outfit} mood={result.cleared ? "happy" : result.outcome === "stopped" ? "idle" : "dizzy"} active={foreground && !sheet} companion={withIslander ? "alone" : undefined} />
            )}
          </View>

          <View
            testID="arcade-result-card"
            style={{
              width: "100%",
              backgroundColor: SHELL_PAPER,
              borderRadius: 28,
              borderWidth: 1.5,
              borderColor: SHELL_BORDER,
              padding: 22,
              gap: 14,
              alignItems: "center",
              boxShadow: SHELL_CARD_SHADOW,
            }}
          >
            <Heading style={{ ...headingFace, textAlign: "center", fontSize: 28, lineHeight: 33, color: SHELL_INK }}>
              {result.cleared ? typeof play.clearedTitle === "function" ? play.clearedTitle(level ?? "endless") : play.clearedTitle : result.outcome === "stopped" ? "A lovely place to stop" : "So close!"}
            </Heading>

            {result.cleared && <StarReveal stars={result.stars} onTone={sound.tone} active={foreground && !sheet} />}

            <View style={{ width: "100%", gap: 10, backgroundColor: SHELL_CREAM, padding: 14, borderRadius: 20, borderWidth: 1, borderColor: "#EFE0C6" }}>
              {game.id === "fruit-bat-flight" ? (
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 18 }}>
                  <ShellMedal score={result.score} />
                  <View style={{ gap: 2 }}>
                    <Copy style={{ color: SHELL_INK, fontWeight: "900", fontSize: 24, lineHeight: 28 }}>Score {result.score}</Copy>
                    <Copy style={{ color: SHELL_LAGOON, fontWeight: "800", fontSize: 18, lineHeight: 22 }}>{bestLabel} {Math.max(p.best, result.score)}</Copy>
                    <Copy style={{ color: SHELL_MUTED, fontSize: 12, lineHeight: 16 }}>In {bestScope}</Copy>
                  </View>
                </View>
              ) : (
                <>
                  <Copy style={{ textAlign: "center", color: SHELL_INK, fontSize: 16, lineHeight: 22, fontWeight: "700" }}>{result.detail}</Copy>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 10 }}>
                    <View style={{ backgroundColor: SHELL_PAPER, borderRadius: 14, borderWidth: 1, borderColor: SHELL_BORDER, paddingHorizontal: 12, paddingVertical: 6 }}>
                      <Copy style={{ color: SHELL_INK, fontWeight: "800", fontSize: 15, lineHeight: 20 }}>Score {result.score}</Copy>
                    </View>
                    <View style={{ backgroundColor: SHELL_PAPER, borderRadius: 14, borderWidth: 1, borderColor: SHELL_BORDER, paddingHorizontal: 12, paddingVertical: 6 }}>
                      <Copy style={{ color: SHELL_INK, fontWeight: "800", fontSize: 15, lineHeight: 20 }}>{bestLabel} {Math.max(p.best, result.score)}</Copy>
                    </View>
                  </View>
                </>
              )}
            </View>

            {level !== "endless" && (
              <View style={{ width: "100%", backgroundColor: "#FFF5D8", borderRadius: 16, borderWidth: 1, borderColor: "#E8CF96", paddingHorizontal: 14, paddingVertical: 10 }}>
                <Copy style={{ color: "#5A3E24", textAlign: "center", fontSize: 14, lineHeight: 20, fontWeight: "700" }}>
                  {nextStarGoal(level.goals, Math.max(result.stars, p.stars[level.id] ?? 0))}
                </Copy>
              </View>
            )}

            {roundDare !== null && arcadeDare(roundDare) && <DareResult dare={arcadeDare(roundDare)!} proved={dareMet(arcadeDare(roundDare)!, result.cleared, result.facts)} marked={marked(roundDare)}/>}

            {together && (
              <View style={{ width: "100%", backgroundColor: SHELL_CREAM, borderRadius: 16, borderWidth: 1, borderColor: SHELL_BORDER, padding: 10 }}>
                <Heading style={{ ...headingFace, fontSize: 20, textAlign: "center", color: SHELL_INK }}>
                  {match.names[0]} {match.wins[0]} : {match.wins[1]} {match.names[1]}
                </Heading>
              </View>
            )}
          </View>

          {reminder && (
            <View style={{ width: "100%", padding: 18, gap: 10, backgroundColor: "#FFF5D8", borderRadius: 24, borderWidth: 1.5, borderColor: "#E8CF96" }}>
              <Heading style={{ ...headingFace, fontSize: 22, color: SHELL_INK }}>A little island break?</Heading>
              <Copy style={{ color: SHELL_MUTED }}>Your stars are saved. Stretch, have a drink, or keep playing together.</Copy>
              <Button quiet onPress={() => { acknowledgeArcadeBreak(); setReminder(false); }} style={{ backgroundColor: SHELL_PAPER, borderColor: SHELL_BORDER, borderRadius: 16 }} textStyle={{ color: SHELL_INK }}>
                Thanks · I’m comfortable
              </Button>
            </View>
          )}
          </>)}

          {resultColumn("arcade-result-next", <>
          <ResultActions pinned={actionsPinned} liftWith={liftWith} nodeRef={actionsNode} onLayout={(event: LayoutChangeEvent) => { const { y, height: tall } = event.nativeEvent.layout; Object.assign(resultBox.current, { actions: y, actionsH: tall }); measureMore(); }}>
            {startRefused === "result" && <Copy testID="arcade-start-refused" style={{ textAlign: "center", fontSize: 14, color: SHELL_INK, fontWeight: "700" }}>{START_REFUSED}</Copy>}
            {showNextPrimary && (
              <Button
                maxFontSizeMultiplier={actionText}
                onPress={() => choose(nextId!)}
                style={{ width: "100%", minHeight: 54, borderRadius: 20, backgroundColor: SHELL_CORAL, borderWidth: 1.5, borderColor: "#D95D42", boxShadow: "0 4px 0 #C8573D" }}
                textStyle={{ ...headingFace, color: SHELL_INK, fontSize: 18 }}
              >
                Next level
              </Button>
            )}
            {game.id === "fruit-bat-flight" && (
              <Button
                maxFontSizeMultiplier={actionText}
                quiet={showNextPrimary}
                onPress={start}
                style={showNextPrimary
                  ? { width: "100%", minHeight: 48, borderRadius: 18, backgroundColor: SHELL_PAPER, borderWidth: 1.5, borderColor: SHELL_BORDER }
                  : { width: "100%", minHeight: 54, borderRadius: 20, backgroundColor: SHELL_CORAL, borderWidth: 1.5, borderColor: "#D95D42", boxShadow: "0 4px 0 #C8573D" }}
                textStyle={{ ...headingFace, color: SHELL_INK, fontSize: showNextPrimary ? 16 : 18 }}
              >
                Fly again
              </Button>
            )}
            {game.id !== "fruit-bat-flight" && !showNextPrimary && (
              <Button
                maxFontSizeMultiplier={actionText}
                onPress={start}
                style={{ width: "100%", minHeight: 54, borderRadius: 20, backgroundColor: SHELL_CORAL, borderWidth: 1.5, borderColor: "#D95D42", boxShadow: "0 4px 0 #C8573D" }}
                textStyle={{ ...headingFace, color: SHELL_INK, fontSize: 18 }}
              >
                {result.cleared || result.outcome === "stopped" ? "Play again" : "Try again"}
              </Button>
            )}
            <View style={{ flexDirection: "row", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
              {game.id !== "fruit-bat-flight" && showNextPrimary && (
                <Button
                  maxFontSizeMultiplier={actionText}
                  quiet
                  compact
                  onPress={start}
                  style={{ minHeight: 46, paddingHorizontal: 20, borderRadius: 999, backgroundColor: SHELL_PAPER, borderWidth: 1.5, borderColor: SHELL_BORDER, boxShadow: "0 2px 0 rgba(61, 43, 36, 0.08)" }}
                  textStyle={{ color: SHELL_INK, fontSize: 15, fontWeight: "800" }}
                >
                  Play again
                </Button>
              )}
              <Button
                maxFontSizeMultiplier={actionText}
                quiet
                compact
                onPress={() => { setLevel(null); setResult(null); setStartRefused(null); toTop(); }}
                style={{ minHeight: 46, paddingHorizontal: 20, borderRadius: 999, backgroundColor: SHELL_PAPER, borderWidth: 1.5, borderColor: SHELL_BORDER, boxShadow: "0 2px 0 rgba(61, 43, 36, 0.08)" }}
                textStyle={{ color: SHELL_INK, fontSize: 15, fontWeight: "800" }}
              >
                Map
              </Button>
            </View>
          </ResultActions>

          {/* Rewards come after the round's own actions, so Next level (or Play again) is on screen without scrolling
              when a new badge and a chest both show, and a screen reader reaches the next step before the rewards.
              The badge, earned once, comes before the chest, which also waits on the map until it is opened. */}
          <BadgeResultCard round={round} />
          {result.cleared && person.chest?.round === round && (
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel="A sticker chest · see what’s inside"
              onPress={() => { sound.say("arcade-chest"); openChest(); }}
              style={{
                width: "100%",
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
                gap: 16,
                padding: 12,
                borderRadius: 26,
                backgroundColor: "#FFF5D8",
                borderWidth: 2,
                borderColor: "#E5B552",
                boxShadow: "0 4px 0 rgba(196, 142, 42, 0.25)",
              }}
            >
              <ChestArt sticker={person.chest.sticker} size={104} active={foreground && !sheet} />
              <View style={{ flexShrink: 1 }}>
                <Heading style={{ ...headingFace, fontSize: 21, color: SHELL_INK }}>A sticker chest!</Heading>
                <Copy style={{ fontSize: 14, color: SHELL_MUTED, fontWeight: "700" }}>See what’s inside →</Copy>
              </View>
            </PressableScale>
          )}
          </>, true)}
        </View>
        </ResultEntrance>
      ) : !playing ? (
        /* Elevated Warm Storybook Start Card */
        startCard(false)
      ) : board}
    </ScrollView>{startTracked && moreBelow && <StartFade/>}</View>{startTracked && moreBelow && <StartMore fontScale={fontScale} below={startSnap} rowRef={startRow} onRow={onStartMoreRow}/>}{!startTracked && resultMore && <StartMore testID="arcade-result-more" fontScale={fontScale}/>}</View>}

    {/* Coral Primary CTA Start Dock */}
    {!playing && level && !result && startDock(false)}
    {roundCover}
    </View>
    <Sheet overGame visible={pauseOpen} title={finishError ? "Keep your result" : "Your game is paused"} onClose={resume} returnFocusTo={web ? playFocus : undefined} focusOnOpen={pauseFocus}>
      <View style={{ alignItems: "center" }}><Hero game={game.id} size={96} outfit={p.outfit} active={false} companion={heroPicture} /></View>
      {finishError ? (
        <>
          <Copy style={{ color: SHELL_INK }}>{finishError}</Copy>
          {!invalidResult && (
            <Button onPress={() => { const pending = failedResult.current; if (pending) onResult(pending.result, pending.helped, pending.winner); }} style={{ backgroundColor: SHELL_CORAL, borderColor: "#D95D42", borderRadius: 18, boxShadow: "0 4px 0 #C8573D" }} textStyle={{ ...headingFace, color: SHELL_INK, fontSize: 17 }}>
              Try saving again
            </Button>
          )}
        </>
      ) : (
        <Button onPress={resume} style={{ backgroundColor: SHELL_CORAL, borderColor: "#D95D42", borderRadius: 18, boxShadow: "0 4px 0 #C8573D" }} textStyle={{ ...headingFace, color: SHELL_INK, fontSize: 17 }}>
          Resume play
        </Button>
      )}
      {play.PauseExtra && level && !finishError ? <play.PauseExtra level={level}/> : null}
      <ToggleRow label="Helper" detail={helperLine} value={helperOn} onChange={value => { if (roundHelper !== null) setRoundHelper(value); arcade({ type: "helper", value }, expected); }} />
      <Button quiet pressRef={pauseHowTo} onPress={() => { fromPauseTeach.current = true; teach(false); }} style={{ backgroundColor: SHELL_PAPER, borderColor: SHELL_BORDER, borderRadius: 16 }} textStyle={{ color: SHELL_INK }}>How to play</Button>
      <Button quiet onPress={leaveRound} style={{ backgroundColor: SHELL_PAPER, borderColor: SHELL_BORDER, borderRadius: 16 }} textStyle={{ color: SHELL_INK }}>Back to level map</Button>
    </Sheet>

    <Sheet overGame visible={sheet === "leave"} title="Back to the map?" onClose={() => setSheet(null)}>
      <Copy style={{ color: SHELL_MUTED }}>{finishedRound ? "Your finished round will be saved." : person.session?.round === round || (!!record && record.round === round) ? "Your reef is saved. Continue this round from the map next time." : "This round will start fresh next time. Your earned stars and stickers are saved."}</Copy>
      <Button onPress={leaveRound} style={{ backgroundColor: SHELL_CORAL, borderColor: "#D95D42", borderRadius: 18, boxShadow: "0 4px 0 #C8573D" }} textStyle={{ ...headingFace, color: SHELL_INK, fontSize: 17 }}>Leave round · back to map</Button>
      <Button quiet onPress={() => setSheet(null)} style={{ backgroundColor: SHELL_PAPER, borderColor: SHELL_BORDER, borderRadius: 16 }} textStyle={{ color: SHELL_INK }}>Keep playing</Button>
    </Sheet>

    <Sheet overGame visible={sheet === "teach"} title="Show me" onClose={teachHeld ? stayHeld : () => { startAfterTeach.current = false; setSheet(null); }}>{play.Teach && (!play.ownLesson || (!!level && play.ownLesson(level))) ? <PlayTeaching goal={goal} detail={play.teachingDetail?.(isLearning, together, level ?? undefined) ?? ""} onHear={teachHeld ? stayHeld : onHear} onPlay={teachHeld ? stayHeld : onTeachPlay}><play.Teach learning={isLearning} together={together} goal={goal} onTone={sound.tone} outfit={p.outfit} active={lessonActive} level={level ?? undefined} {...(teachHeld ? { held: true } : {})}/></PlayTeaching> : <Teaching game={game} learning={isLearning} onHear={teachHeld ? stayHeld : onHear} onPlay={teachHeld ? stayHeld : onTeachPlay}/>}</Sheet>
    {/* Held, the sheet stays as the child left it until the round shows, its lesson still moving. Its tones through
        `onTone` are silent (no tone plays while a sheet is open); a lesson with its own voices or announcements is told
        `held` and must hold them itself (ArcadeTeachProps). Over it, every touch (the lesson's, Close, the backdrop, the swipe, "Hear how to
        play", "I'm ready") comes here and does nothing. A drag too: it carries the cover's do-nothing gesture
        as well as its responder, so the sheet's scroll never moves under it. */}
    {teachHeld && <CoverGesture><View testID="arcade-show-me-hold" {...HOLD_TOUCHES} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0, zIndex: 101 }}/></CoverGesture>}
    <Sheet visible={sheet === "book"} title="Sticker book" onClose={() => setSheet(null)}><StickerBook person={person}/></Sheet>
    <Sheet visible={sheet === "outfits"} title={closetTitle(game)} onClose={() => setSheet(null)}><OutfitCloset game={game} person={person} onSelect={outfit => arcade({ type: "outfit", game: game.id, outfit }, expected)}/></Sheet>
    <Sheet visible={sheet === "chest"} title="A little treasure" onClose={closeChest}>{chestOffer?.game === game.id && <TreasureChest key={chestOffer.round} offer={chestOffer} game={game} expected={expected} active={foreground && sheet === "chest"} onClose={closeChest}/>}</Sheet>
    <Settings visible={sheet === "settings"} onClose={() => setSheet(null)}/>
  </>;
}
