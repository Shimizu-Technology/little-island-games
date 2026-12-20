import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, Pressable, View, type TextStyle, type ViewStyle } from 'react-native';
import type { WebGLRenderer } from 'three';
import Constants from 'expo-constants';
import { defaultAtmosphere, type Atmosphere } from '../../../../atmosphere/palette';
import { useReducedMotion } from '../../../../components/motion';
import { sendReaderTo } from '../../../../components/readerFocus';
import { Text } from '../../../../components/Text';
import { Button } from '../../../../components/ui';
import { useActiveIslanderLook } from '../../../../islander/active';
import { GLStage } from '../../../kit3d/GLStage';
import type { ShownFrames } from '../../../kit3d/shownFrames';
import type { OutfitId } from '../../../progress';
import type { ArcadeResult } from '../../../types';
import { HOVER_Y, PICK_BOTTOM, PICK_SPLITS, PICK_TOP, SLOT_X, type GroveLevel, type Slot } from '../patrol/numberGrove';
import { BURST_SECONDS } from '../three/bursts';
import type { GroveBurst } from '../three/frame';
import { GROVE_ACTORS } from '../three/look';
import type { CheerReason } from '../three/stance';
import { groveFraming, HUD_BAR_PT, screenToGrove } from '../three/view';
import { stageInsets } from './framing';
import { BADGE_LIFT, BADGE_MIN_PT, BADGE_U, PROMPT_Y } from './groveLayout';
import {
  DOT_TEXT_MAX, dotRows, dotsPerRow, groveHelpPlace, HELP_LINE, HELP_LINES, HELP_TEXT_MAX, HELP_Y, HINT_FONT, HINT_GAP, HINT_LINE, HINT_MAX_W, HINT_PAD, hintLines, hintWidth,
  HINT_TEXT_MAX, NOTICE_LINE, NOTICE_Y, SIDE_STATS_TOP, STAT_GAP, STAT_LINE, STAT_TEXT_MAX,
} from './groveFit';
import { BeetlePresses, groveKey, groveKeyUp, GroveRun, type GroveEnding, type GroveMoment } from './groveRun';
import { NumberGroveStage } from './groveScene';
import { launcherFor } from './launchers';
import { FrameClock, showFrameMeter } from './meter';
import { beetleLabel, GROVE_DONE, GROVE_SURFACE_LABEL, GROVE_TIP, groveServedSeed, groveTerminal, nextFactWords, spokenPrompt } from './numberGrove';
import { cheerFor, patrolTone, WRONG_ANSWER } from './reactions';
import { PatrolSurface } from './Surface';

export type NumberGroveBoardProps = {
  level: GroveLevel;
  /** Round entropy; the round plays one of the bot's proved seeds. */
  seed: number;
  helper: boolean;
  active: boolean;
  /** Coco's launcher and basket design for the round. */
  outfit: OutfitId;
  atmosphere?: Atmosphere;
  /** `helped` is the rules' own: Help, Helper or a wrong answer came at some point in this round. */
  onResult: (result: ArcadeResult, helped: boolean) => void;
  /** Play is over: the result is fixed and passed on, so leaving during the clearing beat still saves it. */
  onEnd?: (fixed: { result: ArcadeResult; helped: boolean }) => void;
  onTone: (tone: string, haptic?: boolean) => void;
  /** Where the board's framing starts below its top (the header's "controls" bar, or 0 beside a "side" header). */
  overlayTop?: number;
  width: number;
  height: number;
};

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
/** Room the "controls" bar keeps for Back and Pause at either end. */
const BAR_SIDE = 66;
/**
 * Where things sit in the playfield (logical units): the prompt and the number badges (groveLayout.ts, shared with
 * the "Show me" lesson so it draws them the same way), and the notice and Help (groveFit.ts) under the beetles.
 */
export { BADGE_LIFT, BADGE_MIN_PT, BADGE_U, PROMPT_Y } from './groveLayout';
export { HELP_Y, NOTICE_Y };

/** Each beetle's tap column, left to right, in logical x: halfway between neighbours, edge to edge. */
const COLUMNS: readonly [number, number][] = [[0, PICK_SPLITS[0]], [PICK_SPLITS[0], PICK_SPLITS[1]], [PICK_SPLITS[1], 360]];
const SAY: Partial<Record<GroveMoment, string>> = { net: 'Right!', wrong: 'Try another', clear: GROVE_DONE };

/**
 * Number Grove in 3D (spec: Number Grove): the child's own Islander and Coco on the beach, three friendly beetles
 * hovering with large number badges, and the math prompt under the slim bar. A tap anywhere in a beetle's column
 * glides the Islander under it and tosses; a press on the beach glides there and tosses, as today. Help shows the
 * worked hint's countable groups and glows the right beetle gold. No timer, no hearts, no dives, no power-ups.
 */
export function NumberGroveBoard({ level, seed, helper, active, outfit, atmosphere, onResult, onEnd, onTone, overlayTop = 0, width, height }: NumberGroveBoardProps) {
  const reduced = useReducedMotion();
  const islander = useActiveIslanderLook();
  const [look] = useState(islander);
  const [run] = useState(() => new GroveRun(level, groveServedSeed(level, seed), helper));
  const launcher = launcherFor(outfit);
  const stage = useMemo(
    () => new NumberGroveStage(look, { launcher, atmosphere }),
    // One stage per round: the board is keyed by round. A new sky is lit in place, not rebuilt.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [run, look]);
  useEffect(() => () => stage.dispose(), [stage]);
  useEffect(() => { stage.grove.setAtmosphere(atmosphere ?? defaultAtmosphere); }, [stage, atmosphere]);
  const [meter] = useState(() => (showFrameMeter(Constants.expoConfig) ? new FrameClock() : null));
  const [hud, setHud] = useState(() => run.currentHud);
  const [ended, setEnded] = useState<GroveEnding | null>(null);
  const [presses] = useState(() => COLUMNS.map(() => new BeetlePresses()));
  const [ending, setEnding] = useState<GroveEnding | null>(null);
  const running = active && !ended;

  const clock = useRef(0);
  const cheer = useRef<{ reason: CheerReason; at: number } | null>(null);
  const bursts = useRef<(GroveBurst & { at: number })[]>([]);
  const serial = useRef(0);

  const onMoment = useCallback((m: GroveMoment) => {
    const t = m === 'wrong' ? WRONG_ANSWER : m === 'toss' || m === 'net' || m === 'clear' ? patrolTone(m) : null;
    if (t) onTone(t.tone, t.haptic);
    // What a screen reader hears is announced, never left to a live region: VoiceOver on iOS does not read a live
    // region by itself, and on Android one would say each answer and the next prompt a second time. Help's hint has its own effect.
    const say = m === 'ask' ? nextFactWords(run.view.prompt) : SAY[m];
    if (say) AccessibilityInfo.announceForAccessibility?.(say);
    if (m === 'net') {
      // The sparkle ring where the beetle was netted; the grove draws none under Reduce Motion.
      const b = run.view.beetles.find(x => x.mode === 'net');
      if (b) bursts.current.push({ kind: 'ring', x: b.x, y: HOVER_Y, t: 0, seed: ++serial.current, at: clock.current });
    }
    // The Islander cheers each fact netted, and the round won.
    const reason = m === 'net' ? cheerFor('wave-clear') : m === 'clear' ? cheerFor('clear') : null;
    if (reason) cheer.current = { reason, at: clock.current };
  }, [onTone, run]);
  useLayoutEffect(() => {
    run.configure({ active, helper, onHud: setHud, onMoment, onEnd: setEnded, onDone: setEnding });
  }, [run, active, helper, onMoment]);

  // Turning the device lets go of every finger and key; Number Grove simply carries on.
  const size = useRef({ width, height });
  useEffect(() => {
    if (size.current.width === width && size.current.height === height) return;
    size.current = { width, height };
    run.hold();
  }, [run, width, height]);

  const framing = useMemo(() => groveFraming(width, height, stageInsets(overlayTop)), [width, height, overlayTop]);

  const frame = useCallback((renderer: WebGLRenderer, _w: number, _h: number, dt: number, shown?: ShownFrames) => {
    run.step(dt);
    if (dt > 0) clock.current += dt;
    const t = clock.current;
    bursts.current = bursts.current.filter(b => t - b.at < BURST_SECONDS[b.kind]);
    const c = cheer.current;
    stage.update(run.view, {
      width, height, overlayTop, clock: t, reducedMotion: reduced, atmosphere, launcher,
      cheer: c ? { reason: c.reason, t: t - c.at } : null,
      bursts: bursts.current.map(b => ({ kind: b.kind, x: b.x, y: b.y, t: t - b.at, seed: b.seed })),
    });
    stage.render(renderer);
    meter?.frame(shown?.() ?? now(), dt > 0 && run.state.phase === 'play');
  }, [run, stage, reduced, meter, width, height, overlayTop, atmosphere, launcher]);

  const told = useRef(false);
  useEffect(() => {
    if (!ended || told.current) return;
    told.current = true;
    onEnd?.({ result: groveTerminal(ended.result, ended.matched, ended.misses), helped: ended.result.helped });
  }, [ended, onEnd]);
  const delivered = useRef(false);
  useEffect(() => {
    if (!ending || !active || delivered.current) return;
    delivered.current = true;
    onResult(groveTerminal(ending.result, ending.matched, ending.misses), ending.result.helped);
  }, [ending, active, onResult]);

  useEffect(() => {
    if (Platform.OS !== 'web' || !running) return;
    const press = (e: KeyboardEvent) => {
      const k = groveKey(e.code, e.target as Element | null);
      if (!k) return;
      e.preventDefault();
      if (!e.repeat) run.key(k, true);
    };
    const lift = (e: KeyboardEvent) => {
      const k = groveKeyUp(e.code);
      if (!k) return;
      if (groveKey(e.code, e.target as Element | null)) e.preventDefault();
      run.key(k, false);
    };
    const blur = () => run.releaseKeys();
    window.addEventListener('keydown', press);
    window.addEventListener('keyup', lift);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', press);
      window.removeEventListener('keyup', lift);
      window.removeEventListener('blur', blur);
    };
  }, [running, run]);

  const toBeach = useCallback((x: number) => screenToGrove(framing, x, 0).x, [framing]);
  const touch = useMemo(() => ({
    down: (id: number, x: number) => run.touchDown(id, toBeach(x)),
    move: (id: number, x: number) => run.touchMove(id, toBeach(x)),
    up: (id: number) => run.touchUp(id),
    cancel: (id: number | null) => run.touchCancel(id),
    tap: () => run.readerTap(),
    slide: (dir: -1 | 1) => run.readerSlide(dir),
  }), [run, toBeach]);

  const { scale, boxLeft, boxTop, boxWidth } = framing;
  const side = framing.sideHud;
  const sideWidth = Math.max(0, framing.sideMargin - 16);
  const at = (y: number) => boxTop + y * scale;
  const badge = Math.max(BADGE_MIN_PT, BADGE_U * scale);
  const promptSize = Math.round(Math.max(26, Math.min(40, 36 * scale)));
  // Help, the hint and "Try another" are placed so that at the largest text they stay whole and clear (groveFit.ts).
  const place = groveHelpPlace(framing, hud.hint?.groups);
  // In Help's own place the hint takes the button's spot, so a screen reader standing on Help would be left nowhere:
  // it moves to the hint, which it then reads once. Where Help stays, the hint is announced instead.
  // (In a browser neither call does anything yet: react-native-web's announcement is empty.)
  const hintRef = useRef(null);
  const hintSays = hud.hint?.text, movesReader = !place.hint && Platform.OS !== 'web';
  // Once for each hint: turning the device while it is open neither says it again nor pulls the reader back to it.
  const hintTold = useRef(false);
  useEffect(() => {
    const before = hintTold.current;
    hintTold.current = !!hintSays;
    if (!hintSays || before) return;
    if (movesReader) sendReaderTo(hintRef.current);
    else AccessibilityInfo.announceForAccessibility?.(hintSays);
  }, [hintSays, movesReader]);
  // The dots are counted to the row for the card's own width, which stops at HINT_MAX_W on a wide column.
  const perRow = dotsPerRow(hintWidth(place), place.grid);
  const stats = <>
    <Text maxFontSizeMultiplier={STAT_TEXT_MAX} style={styles.stat} testID="grove-fact" accessibilityLabel={hud.fact}>{hud.fact}</Text>
    <Text maxFontSizeMultiplier={STAT_TEXT_MAX} style={styles.stat} testID="grove-score" accessibilityLabel={`Score ${hud.score}`}>{hud.score}</Text>
  </>;
  const hint = hud.hint ? <View pointerEvents={place.hint ? 'none' : 'auto'} testID="grove-hint" style={[styles.hint, place.hint ? { position: 'absolute', ...place.hint } : null]}>
    <Text ref={hintRef} maxFontSizeMultiplier={HINT_TEXT_MAX} numberOfLines={hintLines(place)} adjustsFontSizeToFit style={styles.hintText}>{hud.hint.text}</Text>
    {hud.hint.groups.map((g, i) => <View key={i} testID={`grove-dots-${i + 1}`} accessible accessibilityLabel={`${g.filter(Boolean).length} objects${g.some(v => !v) ? `, ${g.filter(v => !v).length} crossed out` : ''}`}
      style={[styles.dots, { gap: place.grid.gap }]}>
      {dotRows(g, perRow).map((row, r) => <View key={r} testID="grove-dot-row" style={[styles.dotRow, { gap: place.grid.gap }]}>
        {row.map((v, j) => <View key={j} style={[styles.cell, { width: place.grid.cell, height: place.grid.cell }]}>
          <Text maxFontSizeMultiplier={DOT_TEXT_MAX} style={[styles.dot, { fontSize: place.grid.glyph, lineHeight: place.grid.cell / DOT_TEXT_MAX, color: v ? (i ? '#99452F' : '#246858') : '#89796E' }]}>{v ? '●' : '×'}</Text>
        </View>)}
      </View>)}
    </View>)}
  </View> : null;
  return <View style={styles.fill} testID="grove-board">
    <GLStage onFrame={frame} active={active} testID="grove-gl"/>
    <PatrolSurface active={running} label={GROVE_SURFACE_LABEL} {...touch}/>
    {side
      ? <View pointerEvents="none" testID="grove-hud" style={[styles.sideHud, { width: sideWidth }]} accessible>{stats}</View>
      : <View pointerEvents="none" testID="grove-hud" style={[styles.bar, { top: Math.max(0, overlayTop - HUD_BAR_PT), height: HUD_BAR_PT }]} accessible>{stats}</View>}
    {/* The math prompt sits at the top of the grove itself, under the slim bar or between the side margins. */}
    <View pointerEvents="none" testID="grove-prompt" style={[styles.prompt, { top: at(PROMPT_Y), left: boxLeft, width: boxWidth }]}
      accessible accessibilityRole="header" accessibilityLabel={`Math fact ${spokenPrompt(hud.prompt)}`}>
      <Text maxFontSizeMultiplier={1.3} numberOfLines={1} adjustsFontSizeToFit style={[styles.promptText, { fontSize: promptSize }]}>{hud.prompt}</Text>
    </View>
    {COLUMNS.map(([x0, x1], i) => {
      const b = hud.beetles[i], slot = i as Slot;
      return <Pressable key={i} testID={`grove-beetle-${i + 1}`} disabled={!running} onPressIn={() => { if (presses[i].pressIn(now())) run.pick(slot); }}
        onPress={e => { if (presses[i].press(e, now())) run.pick(slot); }}
        accessible accessibilityRole="button" accessibilityLabel={beetleLabel(i, b.value)} accessibilityState={{ disabled: !running }}
        accessibilityActions={[{ name: 'activate', label: 'Toss a net' }]} onAccessibilityAction={e => { if (e.nativeEvent.actionName === 'activate') run.pick(slot); }}
        style={[styles.column, { left: boxLeft + x0 * scale, width: (x1 - x0) * scale, top: at(PICK_TOP), height: (PICK_BOTTOM - PICK_TOP) * scale }]}>
        {b.shown ? <View pointerEvents="none" testID={`grove-badge-${i + 1}`} style={[styles.badge, b.glow ? styles.badgeGlow : null, {
          width: badge, height: badge, borderRadius: badge / 2,
          left: (SLOT_X[i] - x0) * scale - badge / 2, top: (b.y - BADGE_LIFT - PICK_TOP) * scale - badge / 2,
        }]}>
          <Text maxFontSizeMultiplier={1} style={[styles.badgeText, { fontSize: Math.round(badge * 0.56) }]}>{b.value}</Text>
        </View> : null}
      </Pressable>;
    })}
    {hud.notice ? <View pointerEvents="none" testID="grove-notice" style={[styles.center, { top: place.notice.top, left: boxLeft, width: boxWidth }]}>
      <Text maxFontSizeMultiplier={place.notice.textMax} numberOfLines={1} adjustsFontSizeToFit style={[styles.notice, { paddingVertical: place.notice.padY }]}>{hud.notice}</Text>
    </View> : null}
    {/* On a tall screen the worked hint takes Help's place, so it ends above the leaf shields and the launcher; it
        keeps its touches, so a second tap on Help tosses nothing. On a short landscape phone the hint sits in the
        right margin instead, beside the beetles, where it has room, and Help stays. */}
    {!hud.over ? <View pointerEvents="box-none" testID="grove-help" style={[styles.helpColumn, place.help]}>
      {hint && !place.hint ? hint : <Button quiet compact disabled={!running || !hud.canHelp} onPress={() => run.help()} maxFontSizeMultiplier={HELP_TEXT_MAX} numberOfLines={HELP_LINES} textStyle={styles.helpText}>Help · count it together</Button>}
    </View> : null}
    {!hud.over && place.hint ? hint : null}
    {!hud.tossed && !hud.over ? <View pointerEvents="none" testID="grove-tip" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={[styles.center, { top: framing.islanderY + 34 * scale, left: 0, right: 0 }]}>
      <Text maxFontSizeMultiplier={1.4} style={styles.tip}>{GROVE_TIP}</Text>
    </View> : null}
  </View>;
}

const shadow: TextStyle = { textShadowColor: 'rgba(16,47,57,.85)', textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } };
const styles: Record<string, ViewStyle & TextStyle> = {
  fill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, overflow: 'hidden' },
  bar: { position: 'absolute', left: BAR_SIDE, right: BAR_SIDE, flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center', columnGap: 10 },
  sideHud: { position: 'absolute', right: 8, top: SIDE_STATS_TOP, alignItems: 'flex-end', gap: STAT_GAP },
  stat: { color: '#FFF8E8', fontSize: 18, lineHeight: STAT_LINE, fontWeight: '900', fontVariant: ['tabular-nums'], ...shadow },
  prompt: { position: 'absolute', alignItems: 'center', paddingHorizontal: 6 },
  promptText: { color: '#173D4A', fontWeight: '900', fontVariant: ['tabular-nums'], textAlign: 'center', backgroundColor: 'rgba(255,248,232,.92)', paddingHorizontal: 18, paddingVertical: 4, borderRadius: 18, overflow: 'hidden' },
  column: { position: 'absolute' },
  // Large, high-contrast number badges in the grove's own badge colours: a cream disc, a dark rim and dark digits.
  badge: { position: 'absolute', alignItems: 'center', justifyContent: 'center', backgroundColor: GROVE_ACTORS.badge, borderColor: GROVE_ACTORS.badgeRim, borderWidth: 3 },
  badgeGlow: { borderColor: '#FFD34D', borderWidth: 4, shadowColor: '#FFD34D', shadowOpacity: 0.9, shadowRadius: 8, shadowOffset: { width: 0, height: 0 } },
  badgeText: { color: GROVE_ACTORS.badgeDigit, fontWeight: '900', fontVariant: ['tabular-nums'] },
  center: { position: 'absolute', alignItems: 'center' },
  // Help, or the worked hint in its place, centred under the beetles.
  helpColumn: { position: 'absolute', alignItems: 'center' },
  helpText: { lineHeight: HELP_LINE, textAlign: 'center' },
  notice: { color: '#173D4A', fontSize: 20, lineHeight: NOTICE_LINE, fontWeight: '900', textAlign: 'center', backgroundColor: 'rgba(255,248,232,.9)', paddingHorizontal: 16, borderRadius: 18, overflow: 'hidden' },
  hint: { backgroundColor: '#FFF5D8', padding: HINT_PAD, borderRadius: 18, gap: HINT_GAP, maxWidth: HINT_MAX_W },
  hintText: { color: '#294D43', fontSize: HINT_FONT, lineHeight: HINT_LINE, textAlign: 'center' },
  // Each group of dots is its own block of rows, a fixed number of fixed cells to a row, so its height is known.
  dots: { flexDirection: 'column', alignItems: 'center' },
  dotRow: { flexDirection: 'row', justifyContent: 'center' },
  cell: { alignItems: 'center', justifyContent: 'center' },
  dot: { textAlign: 'center' },
  tip: { color: '#173D4A', fontSize: 15, fontWeight: '800', backgroundColor: 'rgba(255,248,232,.85)', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14, overflow: 'hidden' },
};
