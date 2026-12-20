import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Platform, View, type TextStyle, type ViewStyle } from 'react-native';
import type { WebGLRenderer } from 'three';
import Constants from 'expo-constants';
import { defaultAtmosphere, type Atmosphere } from '../../../../atmosphere/palette';
import { useReducedMotion } from '../../../../components/motion';
import { Text } from '../../../../components/Text';
import { Button } from '../../../../components/ui';
import { useActiveIslanderLook } from '../../../../islander/active';
import { PictureObject } from '../../../../learn/art/Objects';
import { useStore } from '../../../../state/Store';
import { GLStage } from '../../../kit3d/GLStage';
import type { ShownFrames } from '../../../kit3d/shownFrames';
import type { OutfitId } from '../../../progress';
import type { ArcadeResult } from '../../../types';
import type { Direction } from '../../grid/rules';
import { live } from '../parade/engine';
import { paradeServedSeed, type ParadeLevel } from '../parade/levels';
import { colToX, projectPoint, rowToZ } from '../three';
import { announce, useScreenReader } from './announce';
import { PAD_WIDTH, ParadeArrows } from './Arrows';
import { ParadeRun, type ParadeEnding } from './controller';
import { paradeKey } from './keys';
import { FrameClock, showFrameMeter } from './meter';
import { paradeSounds } from './reactions';
import { ParadeStage } from './scene';
import { railArrowsSaved, railArrowsShown } from './settings';
import { ParadeSurface } from './Surface';
import { paradeTerminal, surfaceLabel } from './words';

export type ParadeBoardProps = {
  level: ParadeLevel | 'endless';
  /** Round entropy; the round plays one of the bot's proved seeds. */
  seed: number;
  helper: boolean;
  active: boolean;
  /** Rilla wears the outfit chosen for the round. */
  outfit: OutfitId;
  atmosphere?: Atmosphere;
  /** `helped` is the engine's own: Helper was on at some point in this round. */
  onResult: (result: ArcadeResult, helped: boolean) => void;
  onEnd?: (fixed: { result: ArcadeResult; helped: boolean }) => void;
  onTone: (tone: string, haptic?: boolean) => void;
  /** Endless: the chosen player's saved best on the family board, which Rilla cheers them past; null when they have none. */
  best?: number | null;
  /** The shared header's height: the garden runs on under it, and the top bar sits just below. */
  overlayTop?: number;
  /** The board's size in points. */
  width: number;
  height: number;
};

const ARROW: Record<Direction, string> = { up: '↑', right: '→', down: '↓', left: '←' };
const STEP: Record<Direction, [number, number]> = { up: [0, -1], right: [1, 0], down: [0, 1], left: [-1, 0] };
/** The count's heading arrow sits this many squares ahead of where the Islander is drawn (PR #297 review N-2). */
export const ARROW_AHEAD = 1.35;
/** How long Clever Chicks' short line ("Find 4 first", "Let's make room!") shows, in ms. */
export const NOTE_MS = 1600;
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/**
 * The GL buffer's size in points. GLStage reports pixels (2× on an iPad, 3× on most phones), while
 * `width` and `height` are the board's points. The ratio comes from the areas, so a buffer that has not
 * caught up with a turn yet (still the old way round) keeps its own shape and is framed for it.
 */
export function framePoints(w: number, h: number, width: number, height: number): { width: number; height: number } {
  const scale = width > 0 && height > 0 && w > 0 && h > 0 ? Math.sqrt((w * h) / (width * height)) : 1;
  return { width: w / scale, height: h / scale };
}

/**
 * Every world, Clever Chicks and Endless: the child's own Islander leads Rilla and the chicks
 * through the garden. The round lives outside React (controller.ts); React draws the slim top bar,
 * "Tap to go", the 3, 2, 1 count and Finish from what the round publishes.
 */
export function ParadeBoard({ level, seed, helper, active, outfit, atmosphere, onResult, onEnd, onTone, best = null, overlayTop = 0, width, height }: ParadeBoardProps) {
  const reduced = useReducedMotion();
  const reader = useScreenReader();
  // Rail Parade's own arrows setting, hidden unless switched on; a screen reader shows the pad anyway
  // and leaves the saved choice alone.
  const arrows = railArrowsShown(railArrowsSaved(useStore().save.settings), reader);
  // The leader is the child's own Islander; a round keeps the look and outfit it started with.
  const islander = useActiveIslanderLook();
  const [look] = useState(islander);
  const [run] = useState(() => new ParadeRun(level, paradeServedSeed(level, seed), helper, best));
  const stage = useMemo(
    () => new ParadeStage({ world: level === 'endless' ? 'w1' : level.world, look, outfit, atmosphere }),
    // One stage per round: the board is keyed by round. A new sky is lit below, not rebuilt.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [run, look]);
  useEffect(() => () => stage.dispose(), [stage]);
  useEffect(() => { if (stage.garden.sky !== (atmosphere ?? defaultAtmosphere)) stage.garden.setAtmosphere(atmosphere ?? defaultAtmosphere); }, [stage, atmosphere]);
  const [meter] = useState(() => (showFrameMeter(Constants.expoConfig) ? new FrameClock() : null));
  const [hud, setHud] = useState(() => run.currentHud);
  const [ending, setEnding] = useState<ParadeEnding | null>(null);
  const [done, setDone] = useState(false);
  const running = active && !ending;
  useLayoutEffect(() => {
    run.configure({
      active: running, helper, onHud: setHud, onEnd: setEnding, onDone: () => setDone(true),
      // Each sound starts on the frame its moment happens, with no wait.
      onSound: (sound, heading = run.state.direction) => { for (const p of paradeSounds(sound, heading)) onTone(p.key, p.haptic); },
      // A screen reader hears the start, turns, chicks, the snake row, bumps, hearts and the result.
      onSay: reader ? announce : null,
    });
  }, [run, running, helper, onTone, reader]);

  // Turning the device (or any change of size) holds a moving parade, as Pause does.
  const size = useRef({ width, height });
  useEffect(() => {
    if (size.current.width === width && size.current.height === height) return;
    size.current = { width, height };
    run.hold();
  }, [run, width, height]);

  // The GL surface reports its buffer in pixels; the garden's framing (the pad's band, the top bar)
  // is in points, as the pad and everything else React draws is.
  const frame = useCallback((renderer: WebGLRenderer, w: number, h: number, dt: number, shown?: ShownFrames) => {
    run.step(dt);
    const s = run.state;
    const p = framePoints(w, h, width, height);
    stage.update(s, dt, p.width, p.height, reduced, run.cheers, arrows);
    stage.render(renderer);
    meter?.frame(shown?.() ?? now(), dt > 0 && live(s) && !s.hold);
  }, [run, stage, reduced, meter, arrows, width, height]);

  // The round's result is fixed as soon as the engine reports it, before the ending's beat.
  const fixed = useMemo(() => ending && { result: paradeTerminal(ending.result, ending.collected, ending.bumps, ending.wrong), helped: ending.result.helped }, [ending]);
  useEffect(() => { if (fixed) onEnd?.(fixed); }, [fixed, onEnd]);
  const delivered = useRef(false);
  useEffect(() => {
    if (!fixed || !done || !active || delivered.current) return;
    delivered.current = true;
    onResult(fixed.result, fixed.helped);
  }, [fixed, done, active, onResult]);

  useEffect(() => {
    if (Platform.OS !== 'web' || !running) return;
    const handler = (e: KeyboardEvent) => {
      const k = paradeKey(e.code, e.target as Element | null);
      if (!k) return;
      e.preventDefault();
      if (e.repeat) return;
      if (k.kind === 'turn') run.turn(k.direction);
      else run.go();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [running, run]);

  const turn = useCallback((d: Direction) => run.turn(d), [run]);
  const go = useCallback(() => run.go(), [run]);
  const touch = useMemo(() => ({
    down: (id: number, x: number, y: number) => run.touchDown(id, x, y),
    move: (id: number, x: number, y: number) => run.touchMove(id, x, y),
    up: (id: number) => run.touchUp(id),
    cancel: (id: number | null) => run.touchCancel(id),
  }), [run]);

  const endless = level === 'endless';
  const learning = level !== 'endless' && level.world === 'learn';
  const label = useMemo(() => surfaceLabel(endless, learning), [endless, learning]);
  // Clever Chicks' short line after a wrong tile or an unfold shows for a moment, afresh for each.
  const [expired, setExpired] = useState(-1);
  useEffect(() => {
    if (!hud.note) return;
    const at = hud.event, t = setTimeout(() => setExpired(at), NOTE_MS);
    return () => clearTimeout(t);
  }, [hud.note, hud.event]);
  const note = hud.note && expired !== hud.event ? hud.note : null;
  // The heading arrow sits ahead of the Islander as the garden draws them, even held mid-step.
  const f = stage.garden.framing, cols = level === 'endless' ? 12 : level.cols, rows = level === 'endless' ? 16 : level.rows;
  const counting = hud.hold === 'count' && !ending;
  let arrowAt: { x: number; y: number } | null = null;
  if (counting && f) {
    const k = width / f.width, [dc, dr] = STEP[hud.heading];
    const p = projectPoint(f, colToX(cols, hud.at.col + dc * ARROW_AHEAD), 0, rowToZ(rows, hud.at.row + dr * ARROW_AHEAD));
    arrowAt = { x: p.x * k, y: p.y * k };
  }
  const chicks = hud.target === null ? `${hud.collected}` : `${hud.collected}/${hud.target}`;
  // The board is inactive while the Pause sheet (or any of the round's sheets) is open over it: a screen
  // reader then reaches only the sheet. The web reads none of React Native's hiding props, so there the
  // board is `aria-hidden` and `inert` too, which also keeps its buttons out of the Tab order.
  const covered = !active;
  return <View style={styles.fill} testID="parade-board" collapsable={false}
    accessibilityElementsHidden={covered} importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'}
    {...(Platform.OS === 'web' && covered ? webCovered : null)}>
    <GLStage onFrame={frame} active={active} testID="parade-gl"/>
    <ParadeSurface active={running} label={label} turn={turn} go={go} {...touch}/>
    <View pointerEvents="none" testID="parade-hud" style={[styles.bar, { top: overlayTop + 6 }]}>
      {hud.learning ? <>
        <View style={styles.pill} testID="parade-next" accessible accessibilityLabel={hud.learning.next ? `Next: ${hud.learning.next}` : 'All found'}>
          <Text maxFontSizeMultiplier={1.3} style={styles.small}>NEXT</Text>
          <Text maxFontSizeMultiplier={1.3} style={styles.big}>{hud.learning.next ?? '✓'}</Text>
        </View>
        {/* Spelling: the word's picture and its letter slots, in Rail Parade's own bar under the shared header. */}
        {/* The label reads the word once: the picture's own name and the slots' underscores are for the eyes. */}
        {hud.learning.word ? <View style={styles.word} testID="parade-word" accessible accessibilityLabel={`Spelling ${hud.learning.word}: ${hud.learning.slots.map(c => (c === '_' ? 'blank' : c)).join(', ')}`}>
          <View testID="parade-word-picture" {...forEyesOnly}>
            <PictureObject name={hud.learning.word} size={34}/>
          </View>
          <Text maxFontSizeMultiplier={1.3} style={styles.slots} testID="parade-slots" {...forEyesOnly}>{hud.learning.slots.join(' ')}</Text>
        </View> : null}
      </> : <>
        <View style={styles.pill} testID="parade-chicks" accessible accessibilityLabel={hud.target === null ? `${hud.collected} chicks` : `${hud.collected} of ${hud.target} chicks`}>
          <Text maxFontSizeMultiplier={1.3} style={styles.big}>{chicks}</Text>
          <Text maxFontSizeMultiplier={1.3} style={styles.small}>CHICKS</Text>
        </View>
        {/* No live region: the announcement says the hearts once, on every platform. */}
        <View style={styles.pill} testID="parade-hearts" accessible accessibilityLabel={`${hud.hearts} of ${hud.max} hearts`}>
          <Text maxFontSizeMultiplier={1.3} style={styles.hearts}>{'♥'.repeat(hud.hearts)}<Text style={styles.lost}>{'♥'.repeat(Math.max(0, hud.max - hud.hearts))}</Text></Text>
        </View>
      </>}
      <View style={styles.pill} testID="parade-score" accessible accessibilityLabel={`Score ${hud.score}`}>
        <Text maxFontSizeMultiplier={1.3} style={styles.small}>SCORE</Text>
        <Text maxFontSizeMultiplier={1.3} style={styles.big}>{hud.score}</Text>
      </View>
    </View>
    {/* The screen reader hears these from the round's own words; here they are for the eyes. */}
    {note && !ending ? <View pointerEvents="none" style={[styles.noteBox, { top: overlayTop + 58 }]} testID="parade-note" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Text maxFontSizeMultiplier={1.4} style={styles.note}>{note}</Text>
    </View> : null}
    {hud.hold === 'held' && !ending ? <View pointerEvents="none" style={styles.center} testID="parade-tap-to-go" accessibilityLiveRegion="polite">
      <Text maxFontSizeMultiplier={1.6} style={styles.callout}>Tap to go</Text>
    </View> : null}
    {counting ? <View pointerEvents="none" style={styles.center} testID="parade-count" accessibilityLiveRegion="polite" accessibilityLabel={`${hud.count}`}>
      <Text maxFontSizeMultiplier={1.2} style={styles.count}>{hud.count}</Text>
    </View> : null}
    {counting && arrowAt ? <View pointerEvents="none" testID="parade-heading" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={[styles.arrow, { left: arrowAt.x - 22, top: arrowAt.y - 22 }]}>
      <Text maxFontSizeMultiplier={1} style={styles.arrowGlyph}>{ARROW[hud.heading]}</Text>
    </View> : null}
    {arrows ? <ParadeArrows active={running} landscape={width > height} onTurn={turn}/> : null}
    <View pointerEvents="box-none" style={arrows && width <= height ? [styles.corner, styles.cornerBeside] : styles.corner}>
      {hud.waiting && !hud.hold && !ending ? <View pointerEvents="none" testID="parade-hint" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Text maxFontSizeMultiplier={1.4} style={styles.hint}>{learning ? 'Swipe to step' : 'Swipe to go'}</Text>
      </View> : null}
      {endless && !ending ? <Button compact quiet disabled={!running} onPress={() => run.finish()} maxFontSizeMultiplier={1.4}>Finish</Button> : null}
    </View>
  </View>;
}

/** Hidden from every screen reader: React Native's two props, and `aria-hidden` for the web. */
const forEyesOnly = { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants', 'aria-hidden': true } as const;
/** The web's own hiding for a covered board; React Native's View types don't list `inert`, React Native Web forwards it. */
const webCovered = { 'aria-hidden': true, inert: true } as object;

const styles: Record<string, ViewStyle & TextStyle> = {
  fill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, overflow: 'hidden' },
  // One slim bar: wraps rather than running off the edge at the largest text with Helper's five hearts.
  bar: { position: 'absolute', left: 10, right: 10, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', columnGap: 8, rowGap: 6 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 4, borderRadius: 18, backgroundColor: 'rgba(16,47,57,.72)' },
  big: { color: '#FFF8E8', fontSize: 20, fontWeight: '900', fontVariant: ['tabular-nums'] },
  small: { color: '#FFF4C7', fontSize: 12, fontWeight: '900' },
  hearts: { color: '#FF6F61', fontSize: 18, letterSpacing: 1 },
  lost: { color: 'rgba(255,255,255,.35)' },
  center: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, justifyContent: 'center', alignItems: 'center' },
  callout: { color: '#FFF8E8', fontSize: 26, fontWeight: '900', backgroundColor: 'rgba(16,47,57,.82)', paddingHorizontal: 22, paddingVertical: 12, borderRadius: 22, overflow: 'hidden' },
  count: { color: '#FFF8E8', fontSize: 72, fontWeight: '900', textShadowColor: 'rgba(16,47,57,.8)', textShadowRadius: 8, textShadowOffset: { width: 0, height: 2 } },
  arrow: { position: 'absolute', width: 44, height: 44, borderRadius: 22, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(255,248,232,.85)' },
  arrowGlyph: { color: '#173D4A', fontSize: 28, fontWeight: '900' },
  corner: { position: 'absolute', left: 10, bottom: 12, right: 10, gap: 8, alignItems: 'flex-start' },
  // In portrait the pad sits at the bottom right: the hint and Finish keep to its left.
  cornerBeside: { right: 10 + PAD_WIDTH + 10 },
  word: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 14, backgroundColor: '#FFEDC6' },
  slots: { color: '#384B4C', fontSize: 20, fontWeight: '900', letterSpacing: 2 },
  noteBox: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  note: { color: '#FFF8E8', fontSize: 18, fontWeight: '900', backgroundColor: 'rgba(16,47,57,.82)', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 16, overflow: 'hidden' },
  hint: { color: '#FFF4C7', fontSize: 14, fontWeight: '800', backgroundColor: 'rgba(16,47,57,.8)', paddingHorizontal: 10, paddingVertical: 7, borderRadius: 12, overflow: 'hidden' },
};
