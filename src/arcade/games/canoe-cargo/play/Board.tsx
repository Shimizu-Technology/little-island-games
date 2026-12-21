import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Platform, View, type TextStyle, type ViewStyle } from 'react-native';
import { sendReaderTo } from '../../../../components/readerFocus';
import { announce, useScreenReader } from './announce';
import type { WebGLRenderer } from 'three';
import Constants from 'expo-constants';
import type { Atmosphere } from '../../../../atmosphere/palette';
import { useReducedMotion } from '../../../../components/motion';
import { Text } from '../../../../components/Text';
import { Button, PressableScale } from '../../../../components/ui';
import { useActiveIslanderLook } from '../../../../islander/active';
import { GLStage } from '../../../kit3d/GLStage';
import type { ShownFrames } from '../../../kit3d/shownFrames';
import type { OutfitId } from '../../../progress';
import type { ArcadeResult } from '../../../types';
import type { CargoDragFeel } from '../../../../state/validation';
import { isVoyage } from '../cargo/pace';
import type { HarborWorldId } from '../three/look';
import { harborFraming } from '../three/view';
import { buttonArea, buttonRects } from './buttonLayout';
import { CargoButtons } from './Buttons';
import { DeckCard, NextCard } from './Cards';
import { cargoScoredSeed, type Cargo3DLevel } from './choose';
import { CargoRun, ending, live, wakeable, type CargoCue, type CargoResult } from './controller';
import { dragScale } from './feel';
import { CargoPresses, type PressAction } from './held';
import { handleCargoKey, keepKeysOnGame } from './keys';
import { finishPlace, HINT_TEXT, hintPlace, HUD, hudFit, hudRoom, hudSize, miniCell, nextCell, PROMPT, promptWidth, type HudPill } from './layout';
import { FrameClock, showFrameMeter } from './meter';
import { CargoStage, type CargoView } from './scene';
import { harborWorldOf } from './scenery';
import { cargoSounds } from './sounds';
import { CargoSums, SumTarget } from './Sums';
import { CargoSurface, type CargoAction } from './Surface';
import { CARGO_HINT, continueLabel, PAUSE_CONTINUE, RESCUE_CONTINUE, RESCUE_TITLE, rescueLine, streakBadge, surfaceLabel, TIDE_ROOM } from './words';

export type CargoBoardProps = {
  level: Cargo3DLevel | 'endless';
  /** Round entropy from the shared screen; a level plays one of its proved seeds. */
  seed: number;
  helper: boolean;
  active: boolean;
  /** Poko wears the outfit chosen for the round. */
  outfit: OutfitId;
  atmosphere?: Atmosphere;
  /** Free Play's saved best for the chosen name, or null when that name has none. */
  best: number | null;
  /** `helped` is the engine's own: Helper was on at some point in the round. */
  onResult: (result: ArcadeResult, helped: boolean) => void;
  /** The round is decided: its result, with the engine's own `helped`, is fixed from this moment. Called once. */
  onEnd?: (fixed: { result: ArcadeResult; helped: boolean }) => void;
  onTone: (tone: string, haptic?: boolean) => void;
  /** Where the board frames from below the arena's top: the "controls" bar's height. */
  overlayTop?: number;
  /** The board's size in points. */
  width: number;
  height: number;
  /** Every cue of the round as it happens; the board plays its own sounds and haptics either way. */
  onCue?: (cue: CargoCue) => void;
  /** The saved "Show buttons" setting: the optional five-button bar (portrait) or cluster (landscape). Off when omitted. */
  showButtons?: boolean;
  /** The saved "Drag feel" setting. Standard when omitted. */
  dragFeel?: CargoDragFeel;
  /** Opens the Pause sheet, as the header's Pause button does: the web's P and Escape keys. */
  onPause?: () => void;
  /** The harbors the round shows: a level's own world, or Free Play's cycle (play/scenery.ts). Picnic Harbor when not given. */
  scenery?: readonly HarborWorldId[];
};

const NO_INSETS = { top: 0, bottom: 0, left: 0, right: 0 } as const;
/** How many of the callout's points fit across the hold for its longest words, "Full Voyage!", to stay on one line. */
const CALLOUT_FIT = 8;
/**
 * The callout's size in points: 30, or 34 for a Full Voyage, until the hold is too narrow for that. A
 * 667 by 375 phone held sideways has a hold about 198 points wide, so the words shrink to 24 points
 * there and stay on one line; the Text's own fit-to-width keeps larger system text on one line too.
 */
export const calloutSize = (holdWidth: number, voyage: boolean) => Math.min(voyage ? 34 : 30, Math.floor(holdWidth / CALLOUT_FIT));
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/**
 * Every world, Number Voyage and Free Play in 3D (spec: "What ships at the gate"). The child's own Islander and Poko stand on
 * the dock above a carved canoe hold. The round lives outside React (controller.ts); React draws the
 * slim bar's canoes, hearts and score, the Deck and Next cards, the first-bundle hint, Continue, the
 * 3, 2, 1 count and Finish from what the round publishes.
 */
export function CargoBoard3D({ level, seed, helper, active, outfit, atmosphere, best, onResult, onEnd, onTone, overlayTop = 0, width, height, onCue, showButtons = false, dragFeel, onPause, scenery }: CargoBoardProps) {
  const reduced = useReducedMotion();
  // The loader is the child's own Islander; a round keeps the look it started with.
  const islander = useActiveIslanderLook();
  const [look] = useState(islander);
  const [run] = useState(() => new CargoRun(level, cargoScoredSeed(level, seed), helper, best));
  // The round keeps the harbors it started with: a new list from the parent never rebuilds the stage.
  const [worlds] = useState(() => scenery ?? (level === 'endless' ? ['w1' as const] : [harborWorldOf(level.world)]));
  const stage = useMemo(() => new CargoStage(look, outfit, atmosphere, worlds),
    // One harbor per round: the board is keyed by round. A new sky is applied each frame, not rebuilt.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [run, look]);
  useEffect(() => () => stage.dispose(), [stage]);
  const [meter] = useState(() => (showFrameMeter(Constants.expoConfig) ? new FrameClock() : null));
  const [hud, setHud] = useState(() => run.currentHud);
  const [ended, setEnded] = useState<CargoResult | null>(null);
  const [done, setDone] = useState<CargoResult | null>(null);
  // Every cue plays on the frame the rules report it; two cues on one frame each play their own sound.
  const cue = useCallback((c: CargoCue) => {
    for (const t of cargoSounds(c)) onTone(t.tone, t.haptic);
    onCue?.(c);
  }, [onTone, onCue]);
  // A screen reader hears the round (voice.ts) only while one is on.
  const reader = useScreenReader();
  useLayoutEffect(() => {
    run.configure({ active, helper, onHud: setHud, onCue: cue, onEnd: setEnded, onDone: setDone, onSay: reader ? announce : null });
  }, [run, active, helper, cue, reader]);
  useEffect(() => () => run.release(), [run]);
  // Held buttons and keys (held.ts). Pause, another sheet or the board going away lets go of all of them.
  const [presses] = useState(() => new CargoPresses(run));
  useEffect(() => {
    if (!active) presses.releaseAll();
  }, [active, presses]);
  useEffect(() => () => presses.releaseAll(), [presses]);

  const endless = level === 'endless';
  // Number Voyage frames its sum band (portrait) or sum card (landscape) and numbers every parcel.
  const voyage = !endless && isVoyage(level.id);
  const view = useMemo<CargoView>(() => ({ width, height, overlayTop, mode: endless ? 'endless' : voyage ? 'number-voyage' : 'normal', showButtons }), [width, height, overlayTop, endless, voyage, showButtons]);
  const framing = useMemo(() => harborFraming(width, height, NO_INSETS, overlayTop, showButtons, view.mode), [width, height, overlayTop, showButtons, view.mode]);
  // Turning the device mid-round freezes the hold behind Continue and 3, 2, 1, as Pause does. Only a real
  // flip between portrait and landscape counts: the shared screen's first layout fixes the arena's
  // height without turning it, so a fresh round still opens straight into play. The buttons move between
  // the bottom bar and the right dock on a turn, so every held button or key is let go first.
  const shape = useRef({ width, height });
  useLayoutEffect(() => {
    const was = shape.current;
    shape.current = { width, height };
    if (was.width > was.height === width > height) return;
    presses.releaseAll();
    run.hold();
  }, [width, height, run, presses]);
  const viewRef = useRef(view);
  const atmosphereRef = useRef(atmosphere);
  useLayoutEffect(() => { viewRef.current = view; atmosphereRef.current = atmosphere; }, [view, atmosphere]);

  const frame = useCallback((renderer: WebGLRenderer, _w: number, _h: number, dt: number, shown?: ShownFrames) => {
    run.step(dt);
    stage.update(run, viewRef.current, reduced, atmosphereRef.current);
    stage.render(renderer);
    // Frames held on Continue, the count or the rescue wait are not play: the meter skips them as it skips Pause.
    meter?.frame(shown?.() ?? now(), dt > 0 && run.active && live(run.state) && !ending(run.state));
  }, [run, stage, reduced, meter]);

  // The round's result is fixed the moment its beat begins; the shared screen hears it then, once, so leaving or the
  // background during the beat saves the result the child saw.
  const told = useRef(false);
  useEffect(() => {
    if (!ended || told.current) return;
    told.current = true;
    onEnd?.({ result: ended, helped: ended.helped });
  }, [ended, onEnd]);
  const delivered = useRef(false);
  useEffect(() => {
    if (!done || !active || delivered.current) return;
    delivered.current = true;
    onResult(done, done.helped);
  }, [done, active, onResult]);

  // On the web, the keyboard plays (keys.ts) while the board is active: never while the Pause sheet or another sheet is open.
  // While the round waits for Continue, Space and Enter only wake it, and never land a bundle.
  const pauseRef = useRef(onPause);
  useLayoutEffect(() => { pauseRef.current = onPause; }, [onPause]);
  useEffect(() => {
    if (Platform.OS !== 'web' || !active) return;
    const handler = (e: KeyboardEvent) => { handleCargoKey(run, presses, pauseRef.current, e); };
    // Before the browser moves focus to a pressed card or button, so Space and Enter stay the round's.
    const pressed = (e: MouseEvent) => { keepKeysOnGame(e, document.activeElement); };
    window.addEventListener('keydown', handler);
    window.addEventListener('keyup', handler);
    window.addEventListener('mousedown', pressed, true);
    return () => {
      window.removeEventListener('mousedown', pressed, true);
      window.removeEventListener('keydown', handler);
      window.removeEventListener('keyup', handler);
    };
  }, [active, run, presses]);

  // On the web, a window that loses focus mid-drag never sees the pointer or key lift: let go of the touch and every held button or key.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const letGo = () => {
      run.release();
      presses.releaseAll();
    };
    window.addEventListener('blur', letGo);
    return () => window.removeEventListener('blur', letGo);
  }, [run, presses]);

  // A button pressed while the round waits for Continue only wakes it, as a touch on the play area does.
  const buttonDown = useCallback((id: string, action: PressAction) => {
    if (wakeable(run.state)) run.wake();
    else presses.down(id, action);
  }, [run, presses]);
  const buttonUp = useCallback((id: string) => presses.up(id), [presses]);
  // An accessibility activation acts once, and the soft-drop button lowers one row; waiting, it only wakes.
  const buttonStep = useCallback((id: string, action: PressAction) => {
    if (wakeable(run.state)) run.wake();
    else presses.step(id, action);
  }, [run, presses]);
  const rects = useMemo(() => buttonRects(framing), [framing]);
  const area = useMemo(() => buttonArea(framing), [framing]);

  const touch = useMemo(() => ({
    begin: () => run.touchBegin(),
    slide: (columns: number) => run.slide(columns),
    pull: (on: boolean) => run.pull(on),
    flick: () => run.flick(),
    tap: () => run.tap(),
    lift: () => run.lift(),
    // A screen reader's custom action is one move, as one press of a button is; waiting for Continue, it only wakes.
    // The surface offers none during the 3, 2, 1 count or the ending, and the round itself ignores a move sent then.
    act: (action: CargoAction) => {
      if (wakeable(run.state)) run.wake();
      else if (action === 'hold') run.deck();
      else run.press(action);
    },
  }), [run]);
  const label = surfaceLabel(endless, hud.sum, Platform.OS, hud.count !== null ? 'count' : hud.waiting ? 'tap' : null);
  // After a full hold (a Big Wave Rescue, or Number Voyage's "Tide makes room!" wave), VoiceOver moves
  // to Continue, which names what happened. A Pause opened during the rescue wait closes its sheet when
  // it ends, and the shared screen then sends the reader to its own place first; this effect runs after
  // that call, so Continue still keeps the focus (tests/cargo-sheet-focus.test.tsx covers that order).
  const continueRef = useRef(null);
  const rescueWait = hud.waiting === 'rescue' && !hud.ending;
  useEffect(() => {
    if (rescueWait && active) sendReaderTo(continueRef.current);
  }, [rescueWait, active]);
  // When a paused timed round comes back to the board, VoiceOver moves to the same Continue, which then names the
  // 3, 2, 1 count. The Pause sheet closing also makes the shared screen send the reader to the game's name or its
  // Pause button in that same moment, so the board waits until that call has gone and then moves the reader, and
  // Continue keeps it. Pausing again first calls the move off. A turn of the device that freezes the hold behind
  // Continue moves the reader there too; no sheet closes then. A round paused during a rescue wait goes back to
  // that wait, so only the move above runs for it.
  const pauseWait = active && hud.waiting === 'pause' && !hud.ending;
  useEffect(() => {
    if (!pauseWait) return;
    const later = setTimeout(() => sendReaderTo(continueRef.current), 0);
    return () => clearTimeout(later);
  }, [pauseWait]);
  const playing = active && !hud.ending;
  // VoiceOver's custom moves are offered only while a move can count, or while Continue waits for them to wake the
  // round: none while paused, during the 3, 2, 1 count, or while the round ends, so the reader does not list them then.
  const moving = playing && hud.count === null;
  const deck = framing.items.find(i => i.id === 'deck')!, next = framing.items.find(i => i.id === 'next')!;
  const mini = miniCell(framing);
  const { scale: hintScale, ...hint } = hintPlace(framing), finish = finishPlace(framing);
  const callout = hud.callout && !hud.ending ? hud.callout : null;
  // Each number of the 3, 2, 1 count slides down into place; under Reduce Motion it ticks in place.
  const slide = reduced ? null : { opacity: 0.35 + 0.65 * hud.countIn, transform: [{ translateY: -28 * (1 - hud.countIn) }] };
  // The slim bar's text grows to 1.2 times while its pills fit one row, and stops at its own size where they wrap (layout.ts hudFit).
  const pills: HudPill[] = [];
  if (!endless) pills.push({ big: `${Math.min(hud.canoes, hud.target ?? 0)}/${hud.target}`, small: 'CANOES' });
  if (voyage) { if (framing.orientation === 'portrait') pills.push({ small: 'MAKE', big: `${hud.sum}` }); } else pills.push({ hearts: hud.max });
  pills.push({ big: `★ ${hud.score}` });
  // A bar too narrow for the round's widest pills draws them closer from the start, so the score never drops to a second line.
  const widest = pills.map(p => (p.small === 'CANOES' ? { ...p, big: `${hud.target}/${hud.target}` } : p.big?.startsWith('★') ? { big: `★ ${Math.max(9999, hud.score)}` } : p));
  const size = hudSize(framing, widest), room = hudRoom(framing), barScale = hudFit(framing, pills, size).scale;
  const snug = size === HUD ? null : { pill: { paddingHorizontal: size.padX, gap: size.inner }, big: { fontSize: size.big }, small: { fontSize: size.small }, hearts: { fontSize: size.heart, letterSpacing: size.heartSpacing } };
  const hearts = <Text maxFontSizeMultiplier={barScale} style={[styles.hearts, snug?.hearts]}>{'♥'.repeat(hud.hearts)}<Text style={styles.lost}>{'♥'.repeat(Math.max(0, hud.max - hud.hearts))}</Text></Text>;
  return <View style={styles.fill} testID="cargo3d-board">
    <GLStage onFrame={frame} active={active} testID="cargo3d-gl"/>
    <CargoSurface active={playing} cell={framing.cell} feel={dragScale(dragFeel)} label={label} top={overlayTop} {...touch} act={moving ? touch.act : undefined}/>
    {/* The slim bar: canoes (or Free Play's score), hearts and score, between the header's Back and Pause. */}
    <View pointerEvents="none" testID="cargo3d-hud" style={[styles.bar, { left: room.x, width: room.width, height: room.height, columnGap: size.columnGap }]}>
      {endless ? null : <View style={[styles.pill, snug?.pill]} testID="cargo3d-canoes" accessible accessibilityLabel={`${Math.min(hud.canoes, hud.target ?? 0)} of ${hud.target} canoes`}>
        <Text maxFontSizeMultiplier={barScale} style={[styles.big, snug?.big]}>{`${Math.min(hud.canoes, hud.target ?? 0)}/${hud.target}`}</Text>
        <Text maxFontSizeMultiplier={barScale} style={[styles.small, snug?.small]}>CANOES</Text>
      </View>}
      {/* Number Voyage has no hearts. In portrait its sum takes their place; in landscape the right dock's own pill shows it. */}
      {voyage ? framing.orientation === 'portrait' ? <View style={[styles.pill, snug?.pill]} testID="cargo3d-sum" accessible accessibilityLabel={`Make rows that add up to ${hud.sum}`}>
        <Text maxFontSizeMultiplier={barScale} style={[styles.small, snug?.small]}>MAKE</Text>
        <Text maxFontSizeMultiplier={barScale} style={[styles.big, snug?.big]}>{`${hud.sum}`}</Text>
      </View> : null : <View style={[styles.pill, snug?.pill]} testID="cargo3d-hearts" accessible accessibilityLabel={`${hud.hearts} of ${hud.max} hearts`}>{hearts}</View>}
      <View style={[styles.pill, snug?.pill]} testID="cargo3d-score" accessible accessibilityLabel={`Score ${hud.score}`}>
        <Text maxFontSizeMultiplier={barScale} style={[styles.big, snug?.big]}>{`★ ${hud.score}`}</Text>
      </View>
    </View>
    <DeckCard rect={deck.rect} held={hud.held} used={hud.holdUsed} cell={mini} disabled={!playing} onPress={() => run.deck()} numbered={voyage}/>
    <NextCard rect={next.rect} next={hud.next} cell={nextCell(framing, hud.next.length)} numbered={voyage}/>
    {voyage && hud.sum !== null && !hud.ending ? <>
      <SumTarget framing={framing} sum={hud.sum}/>
      <CargoSums framing={framing} rows={hud.rows} sum={hud.sum}/>
    </> : null}
    {rects && area && !hud.ending ? <CargoButtons rects={rects} area={area} disabled={!playing} down={buttonDown} up={buttonUp} step={buttonStep}/> : null}
    {hud.loads === 0 && !hud.ending ? <View pointerEvents="none" testID="cargo3d-hint" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={[styles.hint, hint]}>
      <Text maxFontSizeMultiplier={hintScale} style={styles.hintText}>{CARGO_HINT}</Text>
    </View> : null}
    {hud.waiting && !hud.ending ? <View pointerEvents="box-none" style={styles.center} testID={`cargo3d-continue-${hud.waiting}`}>
      <View pointerEvents="box-none" style={[styles.prompt, { maxWidth: promptWidth(framing) }]}>
        {hud.waiting === 'rescue' ? <Text testID="cargo3d-rescue-title" maxFontSizeMultiplier={PROMPT.titleScale} style={styles.tideTitle} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">{hud.wave ? TIDE_ROOM : RESCUE_TITLE}</Text> : null}
        {hud.waiting === 'rescue' && !hud.wave ? <Text maxFontSizeMultiplier={PROMPT.scale} style={styles.promptText} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">{rescueLine(hud.hearts)}</Text> : null}
        <PressableScale testID="cargo3d-continue" accessibilityRole="button" onPress={() => { run.wake(); }} style={styles.go}
          {...{ ref: continueRef }}
          accessibilityLabel={continueLabel(hud.waiting, hud.wave, hud.hearts)}>
          <Text maxFontSizeMultiplier={PROMPT.scale} style={styles.goText}>Continue</Text>
        </PressableScale>
        <Text maxFontSizeMultiplier={PROMPT.scale} style={styles.promptText}>{hud.waiting === 'rescue' ? RESCUE_CONTINUE : PAUSE_CONTINUE}</Text>
      </View>
    </View> : null}
    {hud.count !== null && !hud.ending ? <View pointerEvents="none" style={styles.center} testID="cargo3d-count" accessibilityLiveRegion="polite" accessibilityLabel={`${hud.count}`}>
      <View testID="cargo3d-count-number" style={slide ?? undefined}>
        <Text maxFontSizeMultiplier={1.2} style={styles.count}>{hud.count}</Text>
      </View>
    </View> : null}
    {/* While Number Voyage's wave washes the top rows, its words float over the hold; then Continue says them. */}
    {hud.wave && !hud.waiting && !hud.ending ? <View pointerEvents="none" testID="cargo3d-tide" accessibilityLabel={TIDE_ROOM}
      style={[styles.callout, { left: framing.hold.x, width: framing.hold.width, top: framing.hold.y + framing.hold.height * 0.2 }]}>
      <Text maxFontSizeMultiplier={1.3} numberOfLines={1} adjustsFontSizeToFit style={[styles.calloutText, styles.tideText, { fontSize: calloutSize(framing.hold.width, false) }]}>{TIDE_ROOM}</Text>
    </View> : null}
    {/* The celebration words and streak badge float over the top of the hold and never take a touch. */}
    {callout ? <View pointerEvents="none" testID="cargo3d-callout"
      accessibilityLabel={[callout.text, callout.streak ? streakBadge(callout.streak) : null].filter(Boolean).join('. ')}
      style={[styles.callout, { left: framing.hold.x, width: framing.hold.width, top: framing.hold.y + framing.hold.height * 0.2 }]}>
      {callout.text ? <Text testID="cargo3d-callout-text" maxFontSizeMultiplier={1.3} numberOfLines={1} adjustsFontSizeToFit
        style={[styles.calloutText, callout.rows >= 4 ? styles.voyage : null, { fontSize: calloutSize(framing.hold.width, callout.rows >= 4) }]}>{callout.text}</Text> : null}
      {callout.streak ? <Text testID="cargo3d-streak" maxFontSizeMultiplier={1.3} style={styles.streak}>{streakBadge(callout.streak)}</Text> : null}
    </View> : null}
    {endless && !hud.ending ? <View pointerEvents="box-none" testID="cargo3d-finish"
      style={finish ? { position: 'absolute', left: finish.x, top: finish.y, width: finish.width } : null}>
      <Button compact quiet disabled={!playing} onPress={() => run.finish()} maxFontSizeMultiplier={1.4}>Finish</Button>
    </View> : null}
  </View>;
}

const styles: Record<string, ViewStyle & TextStyle> = {
  fill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, overflow: 'hidden' },
  // Sits in the middle of the header's see-through bar, between Back and Pause and above the dock cards (layout.ts hudRoom).
  bar: { position: 'absolute', top: 0, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', alignContent: 'center', columnGap: HUD.columnGap, rowGap: HUD.rowGap },
  pill: { flexDirection: 'row', alignItems: 'center', gap: HUD.inner, paddingHorizontal: HUD.padX, paddingVertical: HUD.padY, borderRadius: 16, backgroundColor: 'rgba(16,47,57,.72)' },
  big: { color: '#FFF8E8', fontSize: HUD.big, lineHeight: HUD.line, fontWeight: '900', fontVariant: ['tabular-nums'] },
  small: { color: '#FFF4C7', fontSize: HUD.small, lineHeight: HUD.line, fontWeight: '900' },
  hearts: { color: '#FF6F61', fontSize: HUD.heart, lineHeight: HUD.line, letterSpacing: HUD.heartSpacing },
  lost: { color: 'rgba(255,255,255,.35)' },
  hint: { position: 'absolute', alignItems: 'center' },
  hintText: { color: '#FFF4C7', fontSize: HINT_TEXT.size, lineHeight: HINT_TEXT.line, fontWeight: '800', backgroundColor: 'rgba(16,47,57,.8)', paddingHorizontal: HINT_TEXT.padX, paddingVertical: HINT_TEXT.padY, borderRadius: 12, overflow: 'hidden', textAlign: 'center' },
  center: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, justifyContent: 'center', alignItems: 'center' },
  // The prompt's width comes from layout.ts promptWidth, so it stays between the side docks in landscape.
  prompt: { alignItems: 'center', gap: PROMPT.gap, paddingHorizontal: PROMPT.padX, paddingVertical: PROMPT.padY, borderRadius: 22, backgroundColor: 'rgba(16,47,57,.86)' },
  promptText: { color: '#FFF8E8', fontSize: PROMPT.text, lineHeight: Math.round(PROMPT.text * PROMPT.line), fontWeight: '800', textAlign: 'center' },
  go: { minHeight: PROMPT.goMin, minWidth: 160, paddingHorizontal: PROMPT.goPadX, borderRadius: 24, justifyContent: 'center', alignItems: 'center', backgroundColor: '#FFD15C' },
  goText: { color: '#173D4A', fontSize: PROMPT.go, fontWeight: '900' },
  tideTitle: { color: '#FFE08A', fontSize: PROMPT.title, fontWeight: '900', textAlign: 'center' },
  callout: { position: 'absolute', alignItems: 'center', gap: 6 },
  calloutText: { color: '#FFE08A', fontSize: 30, fontWeight: '900', textAlign: 'center', textShadowColor: 'rgba(16,47,57,.85)', textShadowRadius: 6, textShadowOffset: { width: 0, height: 2 } },
  // Over the wave's white foam the words need their own dark ground.
  tideText: { backgroundColor: 'rgba(16,47,57,.88)', paddingHorizontal: 14, paddingVertical: 4, borderRadius: 18, overflow: 'hidden' },
  voyage: { color: '#FFC89A', fontSize: 34 },
  streak: { color: '#173D4A', fontSize: 15, fontWeight: '900', backgroundColor: '#FFD15C', paddingHorizontal: 12, paddingVertical: 4, borderRadius: 14, overflow: 'hidden' },
  count: { color: '#FFF8E8', fontSize: 72, fontWeight: '900', textShadowColor: 'rgba(16,47,57,.8)', textShadowRadius: 8, textShadowOffset: { width: 0, height: 2 } },
};
