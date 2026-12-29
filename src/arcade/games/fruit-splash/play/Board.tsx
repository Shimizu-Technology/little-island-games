import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Platform, useWindowDimensions, View, type TextStyle, type ViewStyle } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import Constants from 'expo-constants';
import type { WebGLRenderer } from 'three';
import type { Atmosphere } from '../../../../home/atmosphere';
import { useReducedMotion } from '../../../../components/motion';
import { Text } from '../../../../components/Text';
import { useActiveIslanderLook } from '../../../../islander/active';
import { GLStage } from '../../../kit3d/GLStage';
import type { ShownFrames } from '../../../kit3d/shownFrames';
import type { ArcadeFixedResult } from '../../../plays';
import type { ArcadeLevel, ArcadeResult } from '../../../types';
import type { OutfitId } from '../../../progress';
import type { SplashResult, SplashState } from '../splash/engine';
import { announce, useScreenReader } from '../../../../components/screenReader';
import { countScale, splashFeel } from './cues';
import { splashVibrate } from './haptics';
import { splashFrame } from './frame';
import { SplashHud } from './Hud';
import { SplashRun, type SplashFixed, type SplashHud as Hud } from './run';
import { createSplashWorld, type SplashStage } from './choose';
import { FrameClock, showFrameMeter, splashTally } from './meter';
import { TrailMemory } from './trail';
import { escapeKey, type EscapeKey } from './keys';
import { useFlip } from './useFlip';
import { SplashBackdrop } from './lazy';
import { SplashSurface } from './Surface';
import { NO_INSETS, screenToLagoon, splashView, type Insets, type SplashView } from './view';
import { PUFF_DIGITS, PUFF_INK, PUFF_LABEL_LINE, PUFF_LABEL_SCALE, PUFF_LABEL_SIZE, PUFF_OUTLINE, puffLabelBox } from './puffLabel';
import { PUFFER_COST_WORDS, SURFACE_LABEL, TAP_TO_CONTINUE } from './words';
import { splashTones } from './sounds';
import { freshVoice, splashWords } from './voice';

export type SplashBoardProps = {
  level: ArcadeLevel | 'endless';
  seed: number;
  helper: boolean;
  active: boolean;
  onResult: (result: ArcadeResult, helped?: boolean) => void;
  onEnd?: (fixed: ArcadeFixedResult) => void;
  overlayTop?: number;
  /** The screen's safe insets: every round draws edge to edge, so the board keeps its controls and the band inside them. */
  overlayInsets?: Insets;
  /** Opens the Pause sheet: the board's own Pause calls it when the shared header is hidden (sideways). */
  onPause?: () => void;
  width: number;
  height: number;
  /** Which world draws the round: the 3D lagoon, or the stand-in board (choose.ts, `SPLASH_WORLD`). */
  stage?: SplashStage;
  /** Home's sky and weather, drawn in the 3D lagoon (splash p1.15). Absent: the day sky, clear. */
  atmosphere?: Atmosphere;
  /**
   * The arcade's cue player (src/arcade/audio.ts): each of the round's sounds (sounds.ts) goes to it with no vibration of
   * its own. The board vibrates a slice and a big splash itself, lightly, while the app's haptics setting is on and never
   * under Reduce Motion (cues.ts, haptics.ts).
   */
  onTone?: (tone: string, haptic?: boolean) => void;
  /** The basket design chosen in the Baskets closet, saved as the game's outfit (three/basketLook.ts). */
  outfit?: OutfitId;
};

type HapticsReader = (typeof import('./HapticsSetting'))['default'];
/**
 * The haptics setting's reader, loaded the first time a round shows, beside the round and never in its way. Until it has
 * loaded, or if it can't, the setting reads as off. A load that fails is dropped, so the next round tries again (as
 * haptics.ts does for the feel helper).
 */
let hapticsReader: HapticsReader | null = null, readerLoad: Promise<HapticsReader> | null = null;
const loadHapticsReader = () => (readerLoad ??= import('./HapticsSetting').then(m => (hapticsReader = m.default), e => { readerLoad = null; throw e; }));
function HapticsSetting({ onChange }: { onChange: (on: boolean) => void }) {
  const [Reader, setReader] = useState<HapticsReader | null>(() => hapticsReader);
  useEffect(() => {
    if (Reader) return;
    let live = true;
    loadHapticsReader().then(r => { if (live) setReader(() => r); }, () => {});
    return () => { live = false; };
  }, [Reader]);
  return Reader ? <Reader onChange={onChange}/> : null;
}

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** The shared result card takes the plain result: `helped` goes beside it. */
export const plainResult = ({ helped: _, ...r }: SplashResult): ArcadeResult => r;
const fixedOf = (f: SplashFixed): ArcadeFixedResult => ({ result: plainResult(f.result), helped: f.helped });

/**
 * One Fruit Splash round, drawn edge to edge in the view for its screen (view.ts, splash p1.13) by the 3D lagoon (splash
 * p1.14) or the stand-in board (splash p1.08), as choose.ts says. The round lives outside React (run.ts), the
 * board is drawn each frame from the engine's state through `SplashFrame` (frame.ts), and touches reach the engine as
 * lagoon points through the view's mapping (view.ts). The score, Free Play's Finish and sideways the board's own Pause
 * (Hud.tsx), "Tap to continue" and the count are drawn above the touch surface, as its siblings.
 *
 * splash p1.10: any change of size (an iPad turned between upright and sideways) freezes the round as Pause does; a
 * 180° flip that keeps the size ends every touch and plays on (useFlip.ts). On the web, Escape opens Pause (keys.ts).
 *
 * splash p1.14: the Islander is built from the child's saved look as the round starts and keeps it for the round. A
 * lifted finger's trail fades out over 0.18 s (trail.ts). In Little Island Dev, the frames drawn while the round plays
 * count into the Pause sheet's frame meter.
 *
 * splash p1.15: Flip, Home's sky and weather and the juice are drawn from the frame; a slice and a big splash each send
 * a cue that taps lightly, and nothing else does; the 3, 2, 1 count pops in at each number, and under Reduce Motion
 * holds still while the number changes.
 *
 * splash p1.16: the Islander holds the basket chosen in the Baskets closet, for the whole round.
 *
 * splash p1.17: each frame plays the round's own sounds for what its step changed (sounds.ts: the toss splash, a slice,
 * a puffer's puff, a big splash with Flip's cheer), and, with a screen reader on, says the start, the
 * score at each new multiple of 5, big splashes, puffer fish and the result (voice.ts).
 *
 * splash p1.21: the lagoon's plain sky colour lies under the GL surface, so the frame before the lagoon's first is never
 * another scene. The round ends with a beat before the card (endBeat.ts): the result is fixed at the last cut, and the
 * card opens once the last halves are in and Flip has leapt.
 */
export function SplashBoard({ level, seed, helper, active, onResult, onEnd, onPause, overlayTop = 0, overlayInsets = NO_INSETS, width, height, stage, atmosphere, onTone, outfit }: SplashBoardProps) {
  const reduced = useReducedMotion();
  const reader = useScreenReader();
  const look = useActiveIslanderLook();
  const { fontScale } = useWindowDimensions();
  const [run] = useState(() => new SplashRun({ level: level === 'endless' ? level : level.id, seed, helper }));
  // One world per round: the board is keyed by round, and the Islander keeps the look and basket the round started with.
  const [world] = useState(() => createSplashWorld(look, stage, outfit));
  useEffect(() => () => world.dispose(), [world]);
  const [lifted] = useState(() => new TrailMemory());
  const [meter] = useState(() => (showFrameMeter(Constants.expoConfig) ? new FrameClock() : null));
  const [hud, setHud] = useState<Hud>(() => run.currentHud);
  const { top, bottom, left, right } = overlayInsets;
  const view = useMemo(() => splashView(width, height, { top, bottom, left, right }, overlayTop, fontScale), [width, height, top, bottom, left, right, overlayTop, fontScale]);

  const latest = useRef({ onResult, onEnd });
  useLayoutEffect(() => { latest.current = { onResult, onEnd }; }, [onResult, onEnd]);
  const ended = useCallback((fixed: SplashFixed) => latest.current.onEnd?.(fixedOf(fixed)), []);
  const done = useCallback((r: SplashResult) => latest.current.onResult(plainResult(r), r.helped), []);
  useLayoutEffect(() => { run.configure({ active, helper, reduced, onHud: setHud, onEnd: ended, onDone: done }); }, [run, active, helper, reduced, ended, done]);
  useEffect(() => () => run.detach(), [run]);

  // Any change of size freezes the round, as Pause does.
  const size = useRef({ width, height });
  useEffect(() => {
    if (size.current.width === width && size.current.height === height) return;
    size.current = { width, height };
    run.hold();
  }, [run, width, height]);

  // A 180° flip that keeps the size: every touch ends as if lifted, and the round plays on.
  useFlip(useCallback(() => run.flip(), [run]), active);

  // On the web, Escape opens Pause, on the way up, while the round is in front.
  const pauseNow = useRef(onPause);
  useLayoutEffect(() => { pauseNow.current = onPause; }, [onPause]);
  useEffect(() => {
    if (Platform.OS !== 'web' || !active || typeof window === 'undefined') return;
    const held = { escape: false };
    const key = (e: KeyboardEvent) => { escapeKey(held, e as unknown as EscapeKey, () => pauseNow.current?.()); };
    // An Escape that went down before the window lost focus opens nothing when it comes up later.
    const blur = () => { held.escape = false; };
    window.addEventListener('keydown', key);
    window.addEventListener('keyup', key);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', key);
      window.removeEventListener('keyup', key);
      window.removeEventListener('blur', blur);
    };
  }, [active]);

  const clock = useRef(0);
  // The app's haptics setting, from the family's save (HapticsSetting); off until it has loaded.
  const [setting, setSetting] = useState(false);
  const haptics = setting && !reduced;
  const cue = useRef({ onTone, active, haptics, reader });
  useLayoutEffect(() => { cue.current = { onTone, active, haptics, reader }; }, [onTone, active, haptics, reader]);
  const felt = useRef<SplashState>(run.state);
  const [voice] = useState(freshVoice);
  const [heard] = useState<string[]>(() => []);
  const [pop, setPop] = useState(1);
  const frame = useCallback((renderer: WebGLRenderer, _w: number, _h: number, dt: number, shown?: ShownFrames) => {
    run.step(dt);
    const s = run.state, playing = dt > 0 && s.hold === 'none' && s.phase === 'play';
    if (dt > 0 && s.hold === 'none') clock.current += dt;
    // The frame's sounds, each once, while the round is in front, and one light tap for a slice or a big splash. With a
    // screen reader on, the frame's words.
    const before = felt.current, kind = splashFeel(before, s);
    felt.current = s;
    const words = splashWords(voice, before, s, cue.current.active && cue.current.reader);
    if (cue.current.active) {
      for (const key of splashTones(before, s, heard)) cue.current.onTone?.(key, false);
      if (kind && cue.current.haptics) splashVibrate(kind, { reduceMotion: reduced });
      if (words) announce(words);
    }
    setPop(countScale(s, reduced));
    world.update(splashFrame(s, view, clock.current, reduced, lifted.see(s), atmosphere, run.afterEnd));
    world.render(renderer);
    meter?.frame(shown?.() ?? now(), playing, splashTally());
  }, [run, world, view, reduced, lifted, meter, atmosphere, voice, heard]);

  // Touches arrive in points from the board's top-left; the rules take lagoon points.
  const touch = useMemo(() => ({
    down: (id: number, x: number, y: number) => { const p = screenToLagoon(view, x, y); run.touchDown(id, p.x, p.y); },
    move: (id: number, x: number, y: number) => { const p = screenToLagoon(view, x, y); run.touchMove(id, p.x, p.y); },
    up: (id: number) => run.touchUp(id),
    cancel: (id: number | null) => run.touchCancel(id),
    tap: () => run.readerTap(),
  }), [run, view]);
  const finish = useCallback(() => run.finish(), [run]);

  const notice: ViewStyle = { position: 'absolute', left: view.band.x, width: view.band.width, top: view.band.y + view.band.height * 0.35, alignItems: 'center' };
  return <View style={styles.fill} testID="splash-board">
    {/* The status bar is hidden while a round's board is up, and given back when it goes: the app's own bar is mounted first. */}
    <StatusBar hidden style="dark"/>
    <HapticsSetting onChange={setSetting}/>
    {/* The lagoon's plain sky under the GL surface: until the lagoon's first frame is drawn, this shows, never another scene. */}
    <SplashBackdrop atmosphere={atmosphere} testID="splash-backdrop"/>
    <GLStage onFrame={frame} active={active} testID="splash-gl"/>
    <SplashSurface active={active && !hud.over} label={SURFACE_LABEL} {...touch}/>
    {hud.hold === 'tap' && !hud.over ? <View pointerEvents="none" testID="splash-tap" style={notice}>
      <Text maxFontSizeMultiplier={1.6} style={styles.notice}>{TAP_TO_CONTINUE}</Text>
    </View> : null}
    {hud.count !== null && !hud.over ? <View pointerEvents="none" testID="splash-count" style={notice} accessibilityLiveRegion="polite" accessibilityLabel={`${hud.count}`}>
      <Text maxFontSizeMultiplier={1.2} style={[styles.count, { transform: [{ scale: pop }] }]}>{hud.count}</Text>
    </View> : null}
    {hud.puff && !hud.over ? <PuffCost view={view} at={hud.puff}/> : null}
    <SplashHud view={view} score={hud.score} freePlay={level === 'endless'} active={active} over={hud.over} onPause={onPause} onFinish={finish}/>
  </View>;
}

/** A sliced puffer fish's −3, where it was cut, above the touch surface and touching nothing. */
function PuffCost({ view, at }: { view: SplashView; at: { x: number; y: number } }) {
  const { left, top, width, height, side } = puffLabelBox(view, at);
  // Above the fish the digits are centred; beside it they stand at the box's edge nearest the fish.
  const align: TextStyle = { textAlign: side === 0 ? 'center' : side > 0 ? 'left' : 'right' };
  // A dark outline: the digits drawn dark at eight small offsets behind the light ones, so they read on every sky.
  return <View pointerEvents="none" testID="splash-puff" style={{ position: 'absolute', left, top, width, height }}>
    {OUTLINE_OFFSETS.map(([dx, dy], k) => <Text key={k} maxFontSizeMultiplier={PUFF_LABEL_SCALE} importantForAccessibility="no" accessibilityElementsHidden testID="splash-puff-outline"
      style={[styles.cost, align, styles.costInk, { transform: [{ translateX: dx }, { translateY: dy }] }]}>{PUFFER_COST_WORDS}</Text>)}
    <Text maxFontSizeMultiplier={PUFF_LABEL_SCALE} style={[styles.cost, align]}>{PUFFER_COST_WORDS}</Text>
  </View>;
}

const OUTLINE_OFFSETS = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]].map(([x, y]) => [x * PUFF_OUTLINE, y * PUFF_OUTLINE] as const);


const styles: Record<string, ViewStyle & TextStyle> = {
  // The digits sit at the bottom of the label's box, the outline copies stacked exactly on them.
  cost: { position: 'absolute', left: 0, right: 0, bottom: 0, textAlign: 'center', color: PUFF_DIGITS, fontSize: PUFF_LABEL_SIZE, lineHeight: PUFF_LABEL_LINE, fontWeight: '900', textShadowColor: 'rgba(16,47,57,.85)', textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } },
  costInk: { color: PUFF_INK, textShadowRadius: 0 },
  fill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, overflow: 'hidden' },
  notice: { color: '#173D4A', fontSize: 22, fontWeight: '900', textAlign: 'center', backgroundColor: 'rgba(255,248,232,.88)', paddingHorizontal: 18, paddingVertical: 10, borderRadius: 20, overflow: 'hidden' },
  count: { color: '#FFF8E8', fontSize: 72, fontWeight: '900', textShadowColor: 'rgba(16,47,57,.85)', textShadowRadius: 8, textShadowOffset: { width: 0, height: 1 } },
};
