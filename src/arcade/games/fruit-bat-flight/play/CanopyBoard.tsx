import React, { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Animated, Platform, View, useWindowDimensions, type LayoutChangeEvent, type TextStyle, type ViewStyle } from 'react-native';
import type { WebGLRenderer } from 'three';
import Constants from 'expo-constants';
import type { Atmosphere } from '../../../../atmosphere/palette';
import { useReducedMotion } from '../../../../components/motion';
import { Text } from '../../../../components/Text';
import { useActiveIslanderLook } from '../../../../islander/active';
import { GLStage } from '../../../kit3d/GLStage';
import type { ShownFrames } from '../../../kit3d/shownFrames';
import type { ArcadeResult } from '../../../types';
import { equation } from '../../scrolling/content';
import type { LagoonInsets } from '../../scrolling/Board';
import { RING_RADIUS, type CanopyCue, type CanopyLevel, type CanopyResult, type CanopyView, type RingIndex } from '../flight/canopy';
import type { FlightRingsExtra } from '../three/rings';
import { flightGlider } from '../three/gliders';
import type { OutfitId } from '../../../progress';
import { flightView, projectFlightPoint } from '../three/view';
import { canopyHudFit, canopyHudItems, canopySumCap, HUD_STYLE, hudBox, textWidth } from './layout';
import { announce, useScreenReader } from './announce';
import { CanopyRun, canopyTone, type CanopyHud } from './canopyRun';
import { createCanopyStage } from './canopyStage';
import { CANOPY_SURFACE_LABEL, describeQuestion, ringLabel, sayRight, sayWrong } from './canopyWords';
import { canopyKey } from './keys';
import { RingButton } from './RingButton';
import { FrameClock, flightTally, showFrameMeter } from './meter';
import { FlightSurface } from './Surface';
import { flightTerminal } from './words';

export type CanopyBoardProps = {
  level: CanopyLevel;
  /** Round entropy: it picks today's questions, as today's math world does. */
  seed: number;
  helper: boolean;
  active: boolean;
  atmosphere?: Atmosphere;
  /**
   * The saved outfit: the Islander flies the glider it opens (three/gliders.ts), as in the flying worlds (#193). Where
   * Number Canopy rides ('learn' in RIDE_LOOK), it is the saddle the outfit maps to.
   */
  outfit?: OutfitId;
  /** `helped` is the rules' own: Helper was on, or a ring was wrong, at some point this round. */
  onResult: (result: ArcadeResult, helped: boolean) => void;
  onEnd?: (fixed: { result: ArcadeResult; helped: boolean }) => void;
  onTone: (tone: string, haptic?: boolean) => void;
  overlayTop?: number;
  overlayInsets?: LagoonInsets;
  width: number;
  height: number;
};

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
/** A cleared level's last ring, then the card. */
const RESULT_BEAT = 450;
const RINGS: readonly RingIndex[] = [0, 1, 2];
/** A ring button is never smaller than this (points) across, so a small ring is still easy to tap. */
const MIN_TARGET = 48;
const sizeKey = (b: { width: number; height: number }) => `${b.width}x${b.height}`;

/**
 * Number Canopy in 3D (p2.10, issue #194): the child's own Islander glides up to three rings and waits
 * there until they choose. A tap on a ring picks it; a tap anywhere else steps up one ring. The round's
 * rules live outside React (canopyRun.ts); each ring is a button that follows its drawn ring every frame,
 * so a finger and a screen reader both reach exactly the ring they see.
 */
export function CanopyBoard3D({ level, seed, helper, active, atmosphere, outfit = 'island', onResult, onEnd, onTone, overlayTop = 0, overlayInsets, width, height }: CanopyBoardProps) {
  const reduced = useReducedMotion();
  const reader = useScreenReader();
  const islander = useActiveIslanderLook();
  const [look] = useState(islander);
  const [run] = useState(() => new CanopyRun(level, seed, helper));
  const [glider] = useState(() => flightGlider(outfit));
  // Sunset Forest's scenery; with 'learn' in RIDE_LOOK, the ride through the raised forest (play/canopyStage.ts, #465).
  const stage = useMemo(() => createCanopyStage(look, atmosphere, glider),
    // One stage per round: the board is keyed by round. A new sky reaches it through the frame.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [run, look]);
  useEffect(() => () => stage.dispose(), [stage]);
  const [meter] = useState(() => (showFrameMeter(Constants.expoConfig) ? new FrameClock() : null));
  const [hud, setHud] = useState<CanopyHud>(() => run.currentHud);
  const [ending, setEnding] = useState<CanopyResult | null>(null);
  const running = active && !ending;

  const say = useRef(reader);
  useLayoutEffect(() => { say.current = reader; }, [reader]);
  const speak = useCallback((words: string) => { if (say.current) announce(words); }, []);
  const onCue = useCallback((cue: CanopyCue, v: CanopyView) => {
    const t = canopyTone(cue);
    if (t) onTone(t.tone, t.haptic);
    if (cue === 'ring-right') speak(sayRight(v.question, v.index + 1 < v.target ? run.questions[v.index + 1] : null));
    else if (cue === 'ring-wrong' && v.chosen !== null) speak(sayWrong(v.question, v.question.choices[v.chosen]));
  }, [onTone, speak, run]);
  useLayoutEffect(() => {
    run.configure({ active, helper, onHud: setHud, onEnd: setEnding, onCue });
  }, [run, active, helper, onCue]);
  // The first question, when a screen reader comes to the round.
  useEffect(() => { if (reader) speak(describeQuestion(run.currentHud.question)); }, [reader, speak, run]);

  // Turning the device freezes the round, as Pause does; it carries on with no count.
  const size = useRef({ width, height, settled: false });
  useEffect(() => {
    const was = size.current;
    if (was.width === width && was.height === height) return;
    size.current = { width, height, settled: true };
    if (!was.settled && was.width > was.height === width > height) return;
    run.hold();
  }, [run, width, height]);

  // Each ring button follows its ring: placed from the same view the forest was drawn with, every frame.
  const [spots] = useState(() => RINGS.map(() => new Animated.ValueXY({ x: -999, y: -999 })));
  const [target, setTarget] = useState(MIN_TARGET);
  const placed = useRef({ x: [NaN, NaN, NaN], y: [NaN, NaN, NaN], target: MIN_TARGET });
  const box = useRef({ width, height });
  useLayoutEffect(() => { box.current = { width, height }; }, [width, height]);
  /** The board size the forest was last drawn at: the header's clearance is kept for it. */
  const drawnSize = useRef<string | null>(null);
  const ringsRecord = useRef<{ -readonly [K in keyof FlightRingsExtra]: FlightRingsExtra[K] }>({ x: 0, numbers: [0, 0, 0], heights: [0, 0, 0], chosen: null, result: null });
  const ringResult = useRef({ index: 0 as RingIndex, right: true, clock: 0 });
  const point = useRef({ screenX: 0, screenY: 0 });
  const sky = useRef(atmosphere);
  useLayoutEffect(() => { sky.current = atmosphere; }, [atmosphere]);
  const frame = useCallback((renderer: WebGLRenderer, w: number, h: number, dt: number, shown?: ShownFrames) => {
    run.tick(dt);
    const v = run.view(), r = ringsRecord.current;
    r.x = v.rings.x;
    r.numbers = v.rings.numbers;
    r.heights = v.rings.heights;
    r.chosen = v.chosen;
    if (v.result) {
      const res = ringResult.current;
      res.index = v.result.index;
      res.right = v.result.right;
      res.clock = v.result.seconds;
      r.result = res;
    } else r.result = null;
    stage.setRings(r);
    stage.update(run.stage(v), dt, w, h, reduced, sky.current, []);
    drawnSize.current = sizeKey(box.current);
    stage.render(renderer);
    meter?.frame(shown?.() ?? now(), dt > 0 && run.moving, flightTally());
    // The buttons, in points, from the view the forest was just drawn with.
    const view = stage.world.currentView, { width: bw, height: bh } = box.current, p = placed.current;
    const across = Math.max(MIN_TARGET, Math.round(2 * RING_RADIUS * view.playfieldFillY * bh * 1.15));
    if (across !== p.target) {
      p.target = across;
      setTarget(across);
    }
    for (const i of RINGS) {
      projectFlightPoint(view, v.x, v.rings.x, v.rings.heights[i], point.current);
      const x = Math.round(point.current.screenX * bw - across / 2), y = Math.round(point.current.screenY * bh - across / 2);
      if (x !== p.x[i] || y !== p.y[i]) {
        p.x[i] = x;
        p.y[i] = y;
        spots[i].setValue({ x, y });
      }
    }
  }, [run, stage, reduced, meter, spots]);

  useEffect(() => { if (ending) onEnd?.({ result: flightTerminal(ending), helped: ending.helped }); }, [ending, onEnd]);
  useEffect(() => {
    if (!ending || !active) return;
    const t = setTimeout(() => onResult(flightTerminal(ending), ending.helped), RESULT_BEAT);
    return () => clearTimeout(t);
  }, [ending, active, onResult]);

  useEffect(() => {
    if (Platform.OS !== 'web' || !running) return;
    const handler = (e: KeyboardEvent) => {
      const dir = canopyKey(e.code, e.target as Element | null);
      if (!dir) return;
      e.preventDefault();
      if (!e.repeat) run.step(dir);
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [running, run]);

  const away = useCallback(() => run.step(1), [run]);
  const pick = useCallback((ring: RingIndex) => run.ring(ring), [run]);
  const wide = width > height;
  const inset = { left: overlayInsets?.left ?? 0, right: overlayInsets?.right ?? 0, bottom: overlayInsets?.bottom ?? 0 };
  // The HUD's text grows only as far as it leaves the rings and the Islander clear on this screen (play/layout.ts).
  const widestSum = useMemo(() => run.questions.map(equation).reduce((a, b) => (textWidth(b, 1) > textWidth(a, 1) ? b : a), ''), [run]);
  const { fontScale } = useWindowDimensions();
  const { cap, bare, sumSize, estimate } = useMemo(() => {
    const screen = { width, height, overlayTop, fontScale, insets: { top: 0, ...inset }, view: flightView(width, height, undefined, wide ? (overlayTop + 4) / Math.max(1, height) : 0) };
    const fit = canopyHudFit({ target: level.target, widestSum }, screen);
    // The row's bottom as the rules lay it out at this fit (never smaller than what is drawn), and the room below it.
    const box = hudBox(canopyHudItems({ target: level.target, widestSum, sumSize: fit.sumSize }), screen, fit.cap, fit.bare);
    return { ...fit, estimate: box.y1 + HUD_STYLE.below };
  }, [level.target, widestSum, width, height, overlayTop, fontScale, inset.left, inset.right, inset.bottom, wide]); // eslint-disable-line react-hooks/exhaustive-deps
  // The camera never moves up or down in a round (spec: View). Unlike a flight, a round starts moving on its
  // first frame, so the header's clearance is set before it: in portrait the rules' estimate of the HUD row until the
  // row is measured, and once a frame of this size is drawn it is kept, so a late or changed measurement (a
  // wider sum wrapping the row) never moves the camera. A new size (turning the device) sets it afresh.
  const hudBottom = useRef<number | null>(null);
  const clearTop = useCallback((share: number) => {
    if (drawnSize.current !== sizeKey(box.current)) stage.setClearTop(share);
  }, [stage]);
  useLayoutEffect(() => {
    if (wide) clearTop((overlayTop + 4) / Math.max(1, height));
    else clearTop((hudBottom.current ?? estimate) / Math.max(1, height));
  }, [clearTop, wide, overlayTop, width, height, estimate]);
  const onHudLayout = useCallback((e: LayoutChangeEvent) => {
    if (wide) return;
    const { y, height: h } = e.nativeEvent.layout;
    hudBottom.current = y + h + 4;
    clearTop(hudBottom.current / Math.max(1, height));
  }, [clearTop, wide, height]);

  return <View style={styles.fill} testID="canopy3d-board">
    <GLStage onFrame={frame} active={active} testID="canopy3d-gl"/>
    <FlightSurface active={running} label={CANOPY_SURFACE_LABEL} tap={away}/>
    {hud.over ? null : <RingButtons spots={spots} size={target} numbers={hud.question.choices} chosen={hud.chosen} enabled={running} pick={pick}/>}
    <View pointerEvents="none" testID="canopy3d-hud" onLayout={onHudLayout}
      style={[wide ? styles.column : styles.row, { top: overlayTop + 6, left: inset.left + 10 }, !wide && { right: inset.right + 10 }]}>
      <View style={styles.pill} testID="canopy3d-answers" accessible accessibilityLabel={`${hud.score} of ${hud.target} answers`}>
        <Text maxFontSizeMultiplier={cap} style={styles.big}>{`${hud.score}/${hud.target}`}</Text>
        {bare ? null : <Text maxFontSizeMultiplier={cap} style={styles.small}>ANSWERS</Text>}
      </View>
      {hud.over ? null : <View style={styles.sum} testID="canopy3d-sum" accessible accessibilityLabel={describeQuestion(hud.question)}>
        <Text maxFontSizeMultiplier={canopySumCap(cap)} style={[styles.sumText, { fontSize: sumSize }]}>{equation(hud.question)}</Text>
      </View>}
      <View style={styles.pill} testID="canopy3d-score" accessible accessibilityLabel={`Score ${hud.score}`}>
        {bare ? null : <Text maxFontSizeMultiplier={cap} style={styles.small}>SCORE</Text>}
        <Text maxFontSizeMultiplier={cap} style={styles.big}>{hud.score}</Text>
      </View>
    </View>
  </View>;
}

type RingButtonsProps = {
  spots: readonly Animated.ValueXY[];
  size: number;
  numbers: readonly [number, number, number];
  chosen: RingIndex | null;
  enabled: boolean;
  pick: (ring: RingIndex) => void;
};
/**
 * The three rings as buttons over the forest, each over its drawn ring. Above the forest's own surface,
 * so a tap on a ring never also steps. Each platform's RingButton picks once per press, as the finger
 * goes down or as a screen reader activates it, with the same wait as any tap.
 */
const RingButtons = memo(function RingButtons({ spots, size, numbers, chosen, enabled, pick }: RingButtonsProps) {
  return <>
    {RINGS.map((i) => <Animated.View key={i} style={[styles.ring, { width: size, height: size, borderRadius: size / 2, transform: spots[i].getTranslateTransform() }]}>
      <RingButton ring={i} label={ringLabel(i, numbers[i])} selected={chosen === i} enabled={enabled} pick={pick}/>
    </Animated.View>)}
  </>;
});

const styles: Record<string, ViewStyle & TextStyle> = {
  fill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, overflow: 'hidden' },
  row: { position: 'absolute', flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', columnGap: 8, rowGap: 6 },
  column: { position: 'absolute', alignItems: 'flex-start', gap: 6 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 4, borderRadius: 18, backgroundColor: 'rgba(30,24,52,.72)' },
  big: { color: '#FFF8E8', fontSize: 20, fontWeight: '900', fontVariant: ['tabular-nums'] },
  small: { color: '#FFE9A8', fontSize: 12, fontWeight: '900' },
  sum: { paddingHorizontal: 18, paddingVertical: 6, borderRadius: 20, backgroundColor: '#FFF4DA', borderWidth: 2, borderColor: '#3E2A22' },
  sumText: { color: '#173D3A', fontSize: 24, fontWeight: '900', fontVariant: ['tabular-nums'] },
  ring: { position: 'absolute', left: 0, top: 0 },
};
