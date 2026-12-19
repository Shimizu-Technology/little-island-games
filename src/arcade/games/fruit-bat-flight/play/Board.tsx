import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Platform, View, useWindowDimensions, type LayoutChangeEvent, type TextStyle, type ViewStyle } from 'react-native';
import type { WebGLRenderer } from 'three';
import Constants from 'expo-constants';
import type { Atmosphere } from '../../../../atmosphere/palette';
import { useReducedMotion } from '../../../../components/motion';
import { Text } from '../../../../components/Text';
import { Button } from '../../../../components/ui';
import { useActiveIslanderLook } from '../../../../islander/active';
import { GLStage } from '../../../kit3d/GLStage';
import type { ShownFrames } from '../../../kit3d/shownFrames';
import type { OutfitId } from '../../../progress';
import type { ArcadeResult } from '../../../types';
import type { LagoonInsets } from '../../scrolling/Board';
import type { FlightResult, FlightView as RulesView } from '../flight/engine';
import type { FlightLevel } from '../flight/levels';
import { flightGlider } from '../three/gliders';
import { flightView } from '../three/view';
import { announce, useScreenReader } from './announce';
import { endlessScenery } from './choose';
import { FlightRun } from './controller';
import { drawFlightFrame } from './frame';
import { liftKey } from './keys';
import { FrameClock, flightTally, showFrameMeter } from './meter';
import { CALLOUT_TEXT_MAX, COUNT_TEXT_MAX, FINISH_TEXT_MAX, flightHudItems, flightKeepBoxes, hudFit, stillSpots, type Box, type StillSpots } from './layout';
import { FlightStage } from './scene';
import { flightTone } from './sounds';
import { StillCue } from './StillCue';
import { FlightSurface } from './Surface';
import { flightTerminal, surfaceLabel } from './words';

export type FlightBoardProps = {
  level: FlightLevel | 'endless';
  /** Round entropy; the round plays one of the bot's proved seeds. */
  seed: number;
  helper: boolean;
  active: boolean;
  atmosphere?: Atmosphere;
  /** The saved outfit: the Islander flies the glider it opens (three/gliders.ts). Their own look never changes. */
  outfit?: OutfitId;
  /** Endless only: the best on the family board for the name on the card, or null for a name with none. */
  best?: number | null;
  /** `helped` is the engine's own: Helper was on at some point in this flight. */
  onResult: (result: ArcadeResult, helped: boolean) => void;
  /** The engine has a result: called before the result's beat, so a later Helper switch can't change it. */
  onEnd?: () => void;
  onTone: (tone: string, haptic?: boolean) => void;
  /** The shared header's height: the forest runs on under it to the screen's edges. */
  overlayTop?: number;
  /** The screen's safe-area insets: the HUD and Finish stay inside them. */
  overlayInsets?: LagoonInsets;
  /** The board's size in points. */
  width: number;
  height: number;
};

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
/** How long the result waits after the engine's: a cleared level's last tree, then the card. Out of hearts the engine has already waited about a second on the leaves. */
const RESULT_BEAT: Record<NonNullable<ArcadeResult['outcome']>, number> = { cleared: 450, 'game-over': 200, stopped: 0 };

const NO_SPOTS: StillSpots = { callout: null, calloutCap: CALLOUT_TEXT_MAX, count: null, finish: null };
/** A still spot as a style: its box, the words centred in it. With none found yet, the middle of the board. */
const spotStyle = (b: Box | null): ViewStyle =>
  b ? { position: 'absolute', left: b.x0, top: b.y0, width: b.x1 - b.x0, height: b.y1 - b.y0, justifyContent: 'center', alignItems: 'center' } : styles.center;
/**
 * What nothing may cover while the forest stands still: the Islander, and the openings they are in or flying to
 * next (the rules' own, H). Built when the forest stops, never per frame.
 */
function keepOf(v: RulesView) {
  const openings = v.trees.filter((t) => t === v.next || Math.abs(t.x - v.x) <= t.width / 2 + 0.15);
  return { x: v.x, y: v.y, openings };
}

/**
 * The GL buffer's size in points. GLStage reports pixels (2x on an iPad, 3x on most phones), while `width` and
 * `height` are the board's points. The ratio comes from the areas, so a buffer that has not caught up with a turn
 * yet (still the old way round) keeps its own shape and is framed for it (as Rail Parade's board does).
 */
export function framePoints(w: number, h: number, width: number, height: number): { width: number; height: number } {
  const scale = width > 0 && height > 0 && w > 0 && h > 0 ? Math.sqrt((w * h) / (width * height)) : 1;
  return { width: w / scale, height: h / scale };
}

/**
 * World 1 and Endless in 3D (spec: "The off switch"): the child's own Islander flies the woven leaf
 * glider. The flight lives outside React (controller.ts); React draws the HUD, "Tap to fly", the
 * 3, 2, 1 count and Finish from what the flight publishes.
 */
export function FlightBoard3D({ level, seed, helper, active, atmosphere, outfit = 'island', best = null, onResult, onEnd, onTone, overlayTop = 0, overlayInsets, width, height }: FlightBoardProps) {
  const reduced = useReducedMotion();
  const reader = useScreenReader();
  // The pilot is the child's own Islander; a round keeps the look it started with.
  const islander = useActiveIslanderLook();
  const [look] = useState(islander);
  // A round keeps the glider and the best it started with.
  const [glider] = useState(() => flightGlider(outfit));
  const [run] = useState(() => new FlightRun(level, seed, helper, best));
  const stage = useMemo(
    // A level flies through its own world; Endless travels through every switched-on world, 25 trees each
    // (play/choose.ts: only Sunset Forest at the checkpoint). Tavi flies alongside (three/tavi.ts).
    () => {
      if (level !== 'endless') return new FlightStage({ world: level.world, look, atmosphere, gliderDesign: glider });
      const scenery = endlessScenery();
      return new FlightStage({ world: scenery[0], scenery, look, atmosphere, gliderDesign: glider });
    },
    // One stage per round: the board is keyed by round. A new sky reaches it through the frame.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [run, look]);
  useEffect(() => () => stage.dispose(), [stage]);
  const [meter] = useState(() => (showFrameMeter(Constants.expoConfig) ? new FrameClock() : null));
  const [hud, setHud] = useState(() => run.currentHud);
  const [ending, setEnding] = useState<FlightResult | null>(null);
  const running = active && !ending;
  useLayoutEffect(() => {
    run.configure({
      active, helper, onHud: setHud, onEnd: setEnding,
      // Every cue, each on its own: two on one frame both play.
      onSound: (cue, moment) => { const t = flightTone(cue, moment.inLine); if (t) onTone(t.tone, t.haptic); },
      // Tavi's cheer plays through the same sound path.
      onCheer: () => { const t = flightTone('cheer'); if (t) onTone(t.tone, t.haptic); },
      // VoiceOver hears "Tap to fly", the count, hits, hearts left, every fifth tree and the result (play/voice.ts).
      onSay: reader ? announce : null,
    });
  }, [run, active, helper, onTone, reader]);

  // Turning the device (or any later change of size) freezes a moving flight, as Pause does. The arena's
  // first measurement as the flight appears is no turn: it only settles the estimated size, keeping the
  // same orientation, so it never freezes a flight a quick first tap has already started.
  const size = useRef({ width, height, settled: false });
  useEffect(() => {
    const was = size.current;
    if (was.width === width && was.height === height) return;
    size.current = { width, height, settled: true };
    if (!was.settled && was.width > was.height === width > height) return;
    run.hold();
  }, [run, width, height]);

  const sky = useRef(atmosphere);
  useLayoutEffect(() => { sky.current = atmosphere; }, [atmosphere]);
  // The size, sky and clock for each frame. GLStage reports its buffer in pixels; the forest is framed in points.
  const points = useRef({ width, height });
  // Places "Tap to fly", the count and Finish after each frame (set below, after every render).
  const placeStillRef = useRef(() => {});
  useLayoutEffect(() => { points.current = { width, height }; }, [width, height]);
  const frame = useCallback((renderer: WebGLRenderer, w: number, h: number, dt: number, shown?: ShownFrames) => {
    const size = framePoints(w, h, points.current.width, points.current.height);
    drawFlightFrame(run, stage, dt, size.width, size.height, reduced, sky.current);
    stage.render(renderer);
    meter?.frame(shown?.() ?? now(), dt > 0 && run.moving, flightTally());
    placeStillRef.current();
  }, [run, stage, reduced, meter]);

  // The round's result is fixed as soon as the engine reports it, before the result's beat.
  useEffect(() => { if (ending) onEnd?.(); }, [ending, onEnd]);
  useEffect(() => {
    if (!ending || !active) return;
    const t = setTimeout(() => onResult(flightTerminal(ending), ending.helped), RESULT_BEAT[ending.outcome ?? 'game-over']);
    return () => clearTimeout(t);
  }, [ending, active, onResult]);

  useEffect(() => {
    if (Platform.OS !== 'web' || !running) return;
    const handler = (e: KeyboardEvent) => {
      if (!liftKey(e.code, e.target as Element | null)) return;
      e.preventDefault();
      if (!e.repeat) run.tap();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [running, run]);

  const tap = useCallback(() => run.tap(), [run]);
  const endless = level === 'endless';
  const label = useMemo(() => surfaceLabel(endless), [endless]);
  const wide = width > height;
  const inset = { left: overlayInsets?.left ?? 0, right: overlayInsets?.right ?? 0, bottom: overlayInsets?.bottom ?? 0 };
  // The playfield starts below the header, and in portrait below the HUD row too; in landscape the HUD stands at the left, behind the Islander.
  // The HUD row's last measured bottom is kept, so a new board height or header re-divides it even when the row itself doesn't move.
  const hudBottom = useRef<number | null>(null);
  const clearAsked = useRef(0);
  // The HUD's measured box, and what the still spots were last placed for.
  const hudBoxRef = useRef<Box | null>(null);
  const placedRef = useRef('');
  const setClear = useCallback((share: number) => {
    clearAsked.current = share;
    stage.setClearTop(share);
  }, [stage]);
  useEffect(() => {
    if (wide) setClear((overlayTop + 4) / Math.max(1, height));
    else if (hudBottom.current !== null) setClear(hudBottom.current / Math.max(1, height));
  }, [setClear, wide, overlayTop, height]);
  const onHudLayout = useCallback((e: LayoutChangeEvent) => {
    const { x, y, width: w, height: h } = e.nativeEvent.layout;
    hudBoxRef.current = { x0: x, y0: y, x1: x + w, y1: y + h };
    placedRef.current = '';
    if (wide) return;
    hudBottom.current = y + h + 4;
    setClear(hudBottom.current / Math.max(1, height));
  }, [setClear, wide, height]);

  // The HUD's text grows only as far as it leaves the flight clear on this screen, under this header (play/layout.ts).
  const insets = useMemo(() => ({ top: 0, ...inset }), [inset.left, inset.right, inset.bottom]); // eslint-disable-line react-hooks/exhaustive-deps
  const { fontScale } = useWindowDimensions();
  const screen = useMemo(() => ({ width, height, insets, overlayTop, fontScale, view: flightView(width, height, undefined, wide ? (overlayTop + 4) / Math.max(1, height) : 0) }), [width, height, insets, overlayTop, fontScale, wide]);
  const { cap, bare } = useMemo(() => hudFit(flightHudItems({ target: hud.target, fruitGoal: hud.fruitGoal, maxHearts: 5 }), { ...screen, slot: reduced }), [screen, hud.target, hud.fruitGoal, reduced]);

  // "Tap to fly", the count and Finish: placed while the forest stands still, from the view it was just drawn with.
  const [spots, setSpots] = useState<StillSpots>(NO_SPOTS);
  useLayoutEffect(() => {
    placeStillRef.current = () => {
      const h = run.currentHud;
      if (!(h.tapToFly || h.count !== null) || h.over) {
        placedRef.current = '';
        return;
      }
      // The forest's view as the stage frames it while it stands still: this size, under the clearance the board asked for.
      const v = run.view(), sv = flightView(width, height, undefined, clearAsked.current);
      const key = `${h.count}|${v.x.toFixed(4)}|${v.y.toFixed(4)}|${width}x${height}|${clearAsked.current}|${JSON.stringify(hudBoxRef.current)}|${overlayTop}`;
      if (key === placedRef.current) return;
      placedRef.current = key;
      setSpots(stillSpots({ width, height, insets, overlayTop, hud: hudBoxRef.current, keep: flightKeepBoxes(sv, keepOf(v), width, height), finish: endless }));
    };
  });
  const hearts = <Text maxFontSizeMultiplier={cap} style={styles.hearts}>{'♥'.repeat(hud.hearts)}<Text style={styles.lost}>{'♥'.repeat(Math.max(0, hud.max - hud.hearts))}</Text></Text>;
  const pills = <>
    {hud.target !== null ? <View style={styles.pill} testID="flight3d-trees" accessible accessibilityLabel={`${hud.passed} of ${hud.target} trees`}>
      <Text maxFontSizeMultiplier={cap} style={styles.big}>{`${hud.passed}/${hud.target}`}</Text>
      {bare ? null : <Text maxFontSizeMultiplier={cap} style={styles.small}>TREES</Text>}
    </View> : null}
    {hud.fruitGoal !== null ? <View style={styles.pill} testID="flight3d-golden" accessible accessibilityLabel={`${hud.golden} of ${hud.fruitGoal} golden fruit`}>
      <View style={styles.gold}/>
      <Text maxFontSizeMultiplier={cap} style={styles.big}>{`${hud.golden}/${hud.fruitGoal}`}</Text>
    </View> : null}
    <View style={styles.pill} testID="flight3d-score" accessible accessibilityLabel={`Score ${hud.score}`}>
      {bare ? null : <Text maxFontSizeMultiplier={cap} style={styles.small}>SCORE</Text>}
      <Text maxFontSizeMultiplier={cap} style={styles.big}>{hud.score}</Text>
    </View>
    <View style={styles.pill} testID="flight3d-hearts" accessible accessibilityLabel={`${hud.hearts} of ${hud.max} hearts`}>{hearts}</View>
  </>;
  return <View style={styles.fill} testID="flight3d-board">
    <GLStage onFrame={frame} active={active} testID="flight3d-gl"/>
    <FlightSurface active={running} label={label} tap={tap}/>
    <View pointerEvents="none" testID="flight3d-hud" onLayout={onHudLayout}
      style={[wide ? styles.column : reduced ? styles.rowWithCue : styles.row, { top: overlayTop + 6, left: inset.left + 10 }, !wide && { right: inset.right + 10 }]}>
      {/* Reduce Motion's still gust arrow and tailwind chevron: one slot, always laid out, empty while neither shows. In portrait it
          stands first in the row and the pills wrap in their own box beside it, so a cue never wraps or moves them; in landscape it
          ends the column. Either way it stays at the left, where the Islander has already flown, never over an opening still to come. */}
      {reduced && !wide ? <StillCue gust={hud.gust} blowing={hud.gustBlowing} tailwind={hud.tailwindStep}/> : null}
      {!wide && reduced ? <View style={styles.pills} testID="flight3d-hud-pills">{pills}</View> : pills}
      {reduced && wide ? <StillCue gust={hud.gust} blowing={hud.gustBlowing} tailwind={hud.tailwindStep}/> : null}
    </View>
    {/* While the forest stands still: each in the nearest spot clear of the Islander, the openings that matter and the HUD (play/layout.ts).
        VoiceOver hears them from play/voice.ts. */}
    {hud.tapToFly && !hud.over ? <View pointerEvents="none" style={spotStyle(spots.callout)} testID="flight3d-tap-to-fly">
      <Text maxFontSizeMultiplier={spots.calloutCap} style={styles.callout}>Tap to fly</Text>
    </View> : null}
    {hud.count !== null ? <View pointerEvents="none" style={spotStyle(spots.count)} testID="flight3d-count" accessibilityLabel={`${hud.count}`}>
      <Text maxFontSizeMultiplier={COUNT_TEXT_MAX} style={styles.count}>{hud.count}</Text>
    </View> : null}
    {/* Endless's Finish, while the flight waits for a tap: never over a flight in motion. Pause, then Finish, ends one mid-air. */}
    {endless && hud.tapToFly && !hud.over ? <View pointerEvents="box-none" style={spotStyle(spots.finish)} testID="flight3d-finish">
      <Button compact quiet disabled={!running} onPress={() => run.finish()} maxFontSizeMultiplier={FINISH_TEXT_MAX}>Finish</Button>
    </View> : null}
  </View>;
}

const styles: Record<string, ViewStyle & TextStyle> = {
  fill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, overflow: 'hidden' },
  // Portrait: one row under the header; it wraps rather than running off the edge at the largest text with Helper's five hearts.
  row: { position: 'absolute', flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', columnGap: 8, rowGap: 6 },
  // Portrait under Reduce Motion: the still cue's slot at the top left, never wrapped, and the same wrapping pills beside it.
  rowWithCue: { position: 'absolute', flexDirection: 'row', alignItems: 'flex-start', columnGap: 8 },
  pills: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', columnGap: 8, rowGap: 6 },
  // Landscape: a column at the left, behind the Islander, so the playfield needs only the header's height.
  column: { position: 'absolute', alignItems: 'flex-start', gap: 6 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 4, borderRadius: 18, backgroundColor: 'rgba(30,24,52,.72)' },
  big: { color: '#FFF8E8', fontSize: 20, fontWeight: '900', fontVariant: ['tabular-nums'] },
  small: { color: '#FFE9A8', fontSize: 12, fontWeight: '900' },
  gold: { width: 14, height: 16, borderRadius: 8, backgroundColor: '#FFC93C', borderWidth: 1.5, borderColor: '#7A4B12' },
  hearts: { color: '#FF6F61', fontSize: 18, letterSpacing: 1 },
  lost: { color: 'rgba(255,255,255,.35)' },
  center: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, justifyContent: 'center', alignItems: 'center' },
  callout: { color: '#FFF8E8', fontSize: 26, fontWeight: '900', backgroundColor: 'rgba(30,24,52,.82)', paddingHorizontal: 22, paddingVertical: 12, borderRadius: 22, overflow: 'hidden' },
  count: { color: '#FFF8E8', fontSize: 72, fontWeight: '900', textShadowColor: 'rgba(30,24,52,.8)', textShadowRadius: 8, textShadowOffset: { width: 0, height: 2 } },
};
