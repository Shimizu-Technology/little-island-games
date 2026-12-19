import React, { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { Platform, useWindowDimensions, View, type TextStyle, type ViewStyle } from 'react-native';
import type { WebGLRenderer } from 'three';
import Constants from 'expo-constants';
import { useReducedMotion } from '../../../../components/motion';
import { Text } from '../../../../components/Text';
import { Button, PressableScale } from '../../../../components/ui';
import { useActiveIslanderLook } from '../../../../islander/active';
import { GLStage } from '../../../kit3d/GLStage';
import type { ShownFrames } from '../../../kit3d/shownFrames';
import type { ArcadeTone } from '../../../audio';
import type { OutfitId } from '../../../progress';
import type { ArcadeResult } from '../../../types';
import type { Direction } from '../../grid/rules';
import type { CrossingLevel } from '../crossing/levels';
import { crossingSeed } from '../crossing/levels';
import { Shell } from '../../lagoon-run/World';
import { announce, useScreenReader } from './announce';
import { CrossingRun } from './controller';
import { ArrowPresses, keyHop } from './keys';
import { LearningHud } from './LearningHud';
import { FrameClock, showFrameMeter } from './meter';
import { shownBest, showsRowsWord } from './hud';
import { CrossingStage } from './scene';
import { hushTraffic, playCrossing } from './sounds';
import { CrossingSurface } from './Surface';

export type CrossingBoardProps = {
  level: CrossingLevel | 'endless';
  /** Round entropy; a level plays one of its proved seeds. */
  seed: number;
  helper: boolean;
  active: boolean;
  /** The best saved for the name on the card, as a row; null draws no mark. */
  bestRow: number | null;
  /** The outfit chosen for the round; the companion wears it. */
  outfit: OutfitId;
  onResult: (result: ArcadeResult, helped: boolean) => void;
  onEnd?: (fixed: { result: ArcadeResult; helped: boolean }) => void;
  onTone: ArcadeTone;
  overlayTop?: number;
  /** The on-screen arrows; the Pause sheet's switch hides them. Touch, swipe and keys work either way. */
  arrows?: boolean;
};

const ARROWS: readonly { dir: Direction; glyph: string; label: string }[] = [
  { dir: 'up', glyph: '↑', label: 'Hop forward' },
  { dir: 'left', glyph: '←', label: 'Hop left' },
  { dir: 'down', glyph: '↓', label: 'Hop back' },
  { dir: 'right', glyph: '→', label: 'Hop right' },
];
/** Hints fade once the child has hopped this far. */
const HINT_ROWS = 2;
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** The six worlds and Endless in 3D: the child's own Islander hops; React draws only what the round publishes. */
export function CrossingBoard({ level, seed, helper, active, bestRow, outfit, onResult, onEnd, onTone, overlayTop = 0, arrows = true }: CrossingBoardProps) {
  const reduced = useReducedMotion();
  const reader = useScreenReader();
  // The hopper is the child's own Islander; a round keeps the look it started with.
  const islander = useActiveIslanderLook();
  const [look] = useState(islander);
  const [run] = useState(() => new CrossingRun(level, crossingSeed(level, seed), helper, level === 'endless' ? bestRow : null));
  const stage = useMemo(
    () => new CrossingStage(run.state, level === 'endless' ? 'endless' : level.world, look,
      level === 'endless' ? (bestRow ? { kind: 'best', row: bestRow } : null) : level.counting ? null : { kind: 'finish', row: level.distance }, outfit),
    // One stage per round: the board is keyed by round.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [run, look]);
  useEffect(() => () => stage.dispose(), [stage]);
  const [meter] = useState(() => (showFrameMeter(Constants.expoConfig) ? new FrameClock() : null));
  const [hud, setHud] = useState(() => run.currentHud);
  const [result, setResult] = useState<{ result: ArcadeResult; helped: boolean } | null>(null);
  // Input counts from the start; what comes before the first drawn frame waits for it, and that frame applies it before time moves.
  const running = active && !result;
  useLayoutEffect(() => {
    run.configure({ active: running, helper, onHud: setHud, onSound: sound => playCrossing(onTone, sound), onEnd: end => { hushTraffic(onTone); setResult({ result: end, helped: end.helped }); }, onSay: reader ? announce : null });
  }, [run, running, helper, onTone, reader]);

  const frame = useCallback((renderer: WebGLRenderer, w: number, h: number, dt: number, shown?: ShownFrames) => {
    run.step(dt);
    stage.update(run, dt, w, h, reduced);
    stage.render(renderer);
    meter?.frame(shown?.() ?? now(), dt > 0 && (run.state.phase === 'play' || run.state.phase === 'ending'));
  }, [run, stage, reduced, meter]);

  useEffect(() => { if (result) onEnd?.(result); }, [result, onEnd]);
  useEffect(() => {
    if (!result || !active) return;
    const { outcome } = result.result;
    const t = setTimeout(() => onResult(result.result, result.helped), outcome === 'stopped' ? 0 : outcome === 'cleared' ? 450 : 200);
    return () => clearTimeout(t);
  }, [result, active, onResult]);

  const hop = useCallback((d: Direction) => run.hop(d), [run]);
  const check = useCallback(() => announce(run.checkAhead()), [run]);
  const touch = useMemo(() => ({
    down: (id: number, x: number, y: number, t: number) => run.touchDown(id, x, y, t),
    move: (id: number, x: number, y: number, t: number) => run.touchMove(id, x, y, t),
    up: (id: number) => run.touchUp(id),
    cancel: (id: number | null) => run.touchCancel(id),
  }), [run]);

  useEffect(() => {
    if (Platform.OS !== 'web' || !running) return;
    const handler = (e: KeyboardEvent) => {
      // Arrows and WASD hop even with an on-screen arrow focused; a field keeps its keys, a button its Space and Enter.
      const d = keyHop(e.code, e.target as Element | null);
      if (!d) return;
      e.preventDefault();
      if (!e.repeat) run.hop(d);
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [running, run]);

  const endless = level === 'endless';
  const counting = !endless && level.counting;
  // Past the saved best, the pill follows the Islander; the mark on the ground stays at the saved row.
  const best = endless ? shownBest(bestRow, hud.row) : null;
  const top = overlayTop + 8;
  const { width, height, fontScale } = useWindowDimensions();
  // On its side a phone is short: the pattern sits beside the count, clear of the signs and Helper's arrow.
  const patternBeside = counting && width > height;
  // Constant for the round, so a new row never re-renders the gesture; the HUD announces the row.
  const label = endless
    ? 'Crab Crossing, Endless. Tap to hop forward; swipe to hop left, right or back.'
    : counting
      ? `${level.name}. Hop onto the next number. Tap to hop forward; swipe to hop left or right.`
      : `Crab Crossing. Reach row ${run.currentHud.distance}. Tap to hop forward; swipe to hop left, right or back.`;
  const progressPct = counting && hud.lagoon
    ? Math.min(100, (hud.lagoon.solved / Math.max(1, hud.lagoon.total)) * 100)
    : Math.min(100, (hud.row / Math.max(1, hud.distance)) * 100);
  return <View style={styles.fill} testID="crossing-board">
    <GLStage onFrame={frame} active={active} testID="crossing-gl"/>
    <CrossingSurface active={running} label={label} hop={hop} check={check} {...touch}/>
    <View pointerEvents="none" testID="crossing-hud" style={[styles.hud, { top }]}>
      <View style={patternBeside ? [styles.row, styles.rowLeft] : styles.row}>
        <View style={styles.pill} testID="crossing-distance" accessible accessibilityLabel={endless ? `Row ${hud.row}` : counting && hud.lagoon ? `${hud.lagoon.solved} of ${hud.lagoon.total} numbers` : `Row ${hud.row} of ${hud.distance}`}>
          <Text maxFontSizeMultiplier={1.3} style={styles.big}>{endless ? `${hud.row}` : counting && hud.lagoon ? `${hud.lagoon.solved}/${hud.lagoon.total}` : `${Math.min(hud.row, hud.distance)}/${hud.distance}`}</Text>
          {counting || endless || showsRowsWord(width, fontScale) ? <Text maxFontSizeMultiplier={1.3} style={styles.small}>{counting ? 'STONES' : 'ROWS'}</Text> : null}
        </View>
        {patternBeside ? <LearningHud level={level} hud={hud}/> : null}
        {endless
          ? best ? <View style={styles.pill} testID="crossing-best" accessible accessibilityLabel={`Your best is row ${best}`}><Text maxFontSizeMultiplier={1.3} style={styles.small}>BEST</Text><Text maxFontSizeMultiplier={1.3} style={styles.big}>{best}</Text></View> : <View/>
          : !counting ? <View style={styles.pill} testID="crossing-shells" accessible accessibilityLabel={`${hud.shells} of ${hud.shellGoal} shells`}><Shell size={24}/><Text maxFontSizeMultiplier={1.3} style={styles.big}>{hud.shells}/{hud.shellGoal}</Text></View> : null}
        {!counting ? <View style={styles.pill} testID="crossing-hearts" accessible accessibilityLabel={`${hud.hearts} of ${hud.max} hearts`}>
          <Text maxFontSizeMultiplier={1.3} style={styles.hearts}>{'♥'.repeat(hud.hearts)}<Text style={styles.lost}>{'♥'.repeat(Math.max(0, hud.max - hud.hearts))}</Text></Text>
        </View> : null}
      </View>
      {patternBeside ? null : <LearningHud level={level} hud={hud}/>}
      {!endless ? <View style={styles.bar}><View style={[styles.barFill, { width: `${progressPct}%` }]}/></View> : null}
    </View>
    {arrows ? <View pointerEvents="box-none" style={styles.arrows} testID="crossing-arrows">
      <Arrow {...ARROWS[0]} active={running} onHop={hop}/>
      <View style={styles.arrowRow}>{ARROWS.slice(1).map(a => <Arrow key={a.dir} {...a} active={running} onHop={hop}/>)}</View>
    </View> : null}
    {/* One column, anchored at the bottom: Finish keeps its place and the hint stacks above it, at any text size. */}
    <View pointerEvents="box-none" style={arrows ? styles.corner : [styles.corner, styles.cornerWide]}>
      {hud.row < HINT_ROWS && !result ? <View pointerEvents="none" testID="crossing-hint" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Text maxFontSizeMultiplier={1.4} style={styles.hintText}>Tap to hop · swipe to steer</Text>
      </View> : null}
      {endless && !result ? <Button compact quiet disabled={!running} onPress={() => run.finish()} maxFontSizeMultiplier={1.4}>Finish</Button> : null}
    </View>
  </View>;
}

/** Hops on press-in (touch, mouse, or Space and Enter while focused); VoiceOver's click, which has no press-in, hops once too. */
function Arrow({ dir, glyph, label, active, onHop }: { dir: Direction; glyph: string; label: string; active: boolean; onHop: (d: Direction) => void }) {
  const [presses] = useState(() => new ArrowPresses());
  return <PressableScale testID={`crossing-arrow-${dir}`} accessibilityRole="button" accessibilityLabel={label} disabled={!active}
    onPressIn={() => { if (presses.pressIn(now())) onHop(dir); }} onPress={e => { if (presses.press(e, now())) onHop(dir); }} style={styles.arrow}>
    <Text maxFontSizeMultiplier={1} style={styles.glyph}>{glyph}</Text>
  </PressableScale>;
}

const styles: Record<string, ViewStyle & TextStyle> = {
  fill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, overflow: 'hidden' },
  hud: { position: 'absolute', left: 10, right: 10, gap: 6 },
  // Wraps rather than running off the edge: at the largest text with Helper's five hearts, the hearts take a second line.
  row: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', columnGap: 8, rowGap: 6 },
  rowLeft: { justifyContent: 'flex-start' },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 5, borderRadius: 18, backgroundColor: 'rgba(16,47,57,.72)' },
  big: { color: '#FFF8E8', fontSize: 22, fontWeight: '900', fontVariant: ['tabular-nums'] },
  small: { color: '#FFF4C7', fontSize: 12, fontWeight: '900' },
  hearts: { color: '#FF6F61', fontSize: 20, letterSpacing: 1 },
  lost: { color: 'rgba(255,255,255,.35)' },
  bar: { height: 6, borderRadius: 3, backgroundColor: 'rgba(16,47,57,.4)', overflow: 'hidden', marginHorizontal: 4 },
  barFill: { height: 6, backgroundColor: '#FFD15C' },
  corner: { position: 'absolute', left: 10, bottom: 12, right: 170, gap: 8, alignItems: 'flex-start' },
  cornerWide: { right: 10 },
  hintText: { color: '#FFF4C7', fontSize: 14, fontWeight: '800', backgroundColor: 'rgba(16,47,57,.8)', paddingHorizontal: 10, paddingVertical: 7, borderRadius: 12, overflow: 'hidden' },
  arrows: { position: 'absolute', right: 10, bottom: 12, gap: 4, alignItems: 'center' },
  arrowRow: { flexDirection: 'row', gap: 4 },
  arrow: { width: 48, height: 48, borderRadius: 14, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(16,47,57,.72)', borderWidth: 1, borderColor: 'rgba(221,243,210,.66)' },
  glyph: { color: '#FFF7D9', fontSize: 27, fontWeight: '900' },
};
