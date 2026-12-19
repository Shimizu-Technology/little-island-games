import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Platform, View, type TextStyle, type ViewStyle } from 'react-native';
import type { WebGLRenderer } from 'three';
import Constants from 'expo-constants';
import { defaultAtmosphere, type Atmosphere } from '../../../../atmosphere/palette';
import { feel } from '../../../../components/feel';
import { useReducedMotion } from '../../../../components/motion';
import { sendReaderTo } from '../../../../components/readerFocus';
import { Text } from '../../../../components/Text';
import { Button, PressableScale } from '../../../../components/ui';
import { useActiveIslanderLook } from '../../../../islander/active';
import type { IslanderLook } from '../../../../islander/look';
import { GLStage } from '../../../kit3d/GLStage';
import type { ShownFrames } from '../../../kit3d/shownFrames';
import type { ArcadeFixedResult } from '../../../plays';
import type { OutfitId } from '../../../progress';
import type { ArcadeLevel, ArcadeResult } from '../../../types';
import { coralIslander } from '../../../familyLearners';
import { BeachWorld } from '../three/BeachWorld';
import { CELEBRATE_SECONDS } from '../three/stance';
import { announce, useScreenReader } from './announce';
import { passedBest } from './best';
import type { Mode, Seat } from './controls';
import { BeachEffects } from './effects';
import type { BeachFixed, BeachPlayResult, BeachPlayState, Strength } from './engine';
import { beachFraming, screenToCourt, type Rect } from './framing';
import { beachKey, beachKeyUp } from './keys';
import { FrameClock, showFrameMeter } from './meter';
import { nextOpening } from './opening';
import { BeachRun, type BoardHud } from './run';
import { beachScene, boardInsets } from './scene';
import { beachClips, beachFeels, beachTone } from './sounds';
import { BeachSurface } from './Surface';
import { dismissTip, TIP_FADE, tipGone } from './tip';
import { spokenNames } from './voice';
import { DRAG_TIP, FINISH, PAUSE_LABEL, TAP_TO_CONTINUE, surfaceLabel } from './words';

export type BeachBoard3DProps = {
  level: ArcadeLevel | 'endless';
  seed: number;
  helper: boolean;
  active: boolean;
  /** Seat 0's paddle design for the match, from the child's saved unlock. */
  outfit: OutfitId;
  atmosphere?: Atmosphere;
  mode: Mode;
  strength: Strength;
  /** The shown names, Seat 0 first. In a solo match Seat 1's is Bibi's. */
  names: readonly [string, string];
  /** Player 2's resolved Islander in a two-player match, or the neutral coral Islander when none is given. */
  partner?: IslanderLook;
  /** The seat the opening serve goes to. When absent, solo opens toward Seat 0 and two-player matches take turns. */
  opening?: Seat;
  onResult: (result: ArcadeResult, helped?: boolean, winner?: 0 | 1 | null) => void;
  /** The shared screen's `onEnd`: the board passes the result it fixed when the celebration began. */
  onEnd?: (fixed?: ArcadeFixedResult) => void;
  /**
   * The shared screen's sound player. The board plays its own beach clips through it and feels its own
   * haptics, so it always passes `false` for the player's haptic.
   */
  onTone?: (tone: string, haptic?: boolean) => void;
  /** Opens the Pause sheet; the board draws its own Pause only when the shared header is hidden. */
  onPause?: () => void;
  overlayTop?: number;
  width: number;
  height: number;
  /** Solo Free Play's saved best for the chosen name, or null when that name has none (no cheer then). */
  best?: number | null;
};

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
/** The shared result card takes the plain result: the rules' own extra fields stay with the board. */
export function plainResult(r: BeachPlayResult): ArcadeResult {
  return { cleared: r.cleared, outcome: r.outcome, stars: r.stars, score: r.score, detail: r.detail, ...(r.facts ? { facts: r.facts } : {}) };
}
export const fixedOf = (f: BeachFixed): ArcadeFixedResult => ({ result: plainResult(f.result), helped: f.helped, winner: f.winner });

/**
 * World 1 and Free Play in 3D (spec-beach-ball). The match lives outside React (run.ts) and the beach is
 * drawn each frame from the engine's state (scene.ts), with its living effects (effects.ts), sounds and
 * haptics (sounds.ts) read from the engine's own cues. React draws only the board's own few controls:
 * the drag hint, "Tap to continue" and the 3, 2, 1 count, its own Pause when the shared header is
 * hidden, and Finish in solo Free Play. The drawn HUD (scores, pops, the Match point ribbon and the
 * banners) is a separate layer a later ticket adds over this board.
 */
export function BeachBoard3D({
  level, seed, helper, active, outfit, atmosphere, mode, strength, names, partner, opening,
  onResult, onEnd, onTone, onPause, overlayTop = 0, width, height, best = null,
}: BeachBoard3DProps) {
  const reduced = useReducedMotion();
  const reader = useScreenReader();
  // Seat 0 is the child's own Islander, and a match keeps the looks it started with.
  const islander = useActiveIslanderLook();
  const [looks] = useState(() => ({ seat0: islander, seat1: mode === 'together' ? partner ?? coralIslander : null }));
  const [run] = useState(() => new BeachRun({
    level: level === 'endless' ? level : level.id, seed, helper, mode, strength, opening: opening ?? nextOpening(mode), names: spokenNames(mode, names),
  }));
  // One beach per match: the board is keyed by round. A new sky is lit in place, never rebuilt.
  const world = useMemo(() => new BeachWorld(looks.seat0, looks.seat1, { atmosphere, designs: [outfit] }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [run, looks]);
  useEffect(() => () => world.dispose(), [world]);
  useEffect(() => { world.setAtmosphere(atmosphere ?? defaultAtmosphere); }, [world, atmosphere]);
  const [meter] = useState(() => (showFrameMeter(Constants.expoConfig) ? new FrameClock() : null));
  const [hud, setHud] = useState<BoardHud>(() => run.currentHud);
  const [tip, setTip] = useState(() => (tipGone() ? 0 : 1));

  // The latest callbacks, so the match calls the shared screen's current ones.
  const latest = useRef({ onResult, onEnd, onTone });
  useLayoutEffect(() => { latest.current = { onResult, onEnd, onTone }; }, [onResult, onEnd, onTone]);
  const ended = useCallback((fixed: BeachFixed) => latest.current.onEnd?.(fixedOf(fixed)), []);
  const done = useCallback((r: BeachPlayResult) => latest.current.onResult(plainResult(r), r.helped, r.winner), []);
  useLayoutEffect(() => {
    run.configure({ active, helper, onHud: setHud, onEnd: ended, onDone: done, onSay: reader ? announce : null });
  }, [run, active, helper, ended, done, reader]);
  useEffect(() => () => run.release(), [run]);

  // Turning the device, or any change of size, freezes the match as Pause does.
  const size = useRef({ width, height });
  useEffect(() => {
    if (size.current.width === width && size.current.height === height) return;
    size.current = { width, height };
    run.hold();
  }, [run, width, height]);

  const insets = useMemo(() => boardInsets(overlayTop), [overlayTop]);
  const framing = useMemo(() => beachFraming(width, height, insets, mode), [width, height, insets, mode]);

  // The living effects, sounds and haptics read each frame's cues and state; one tracker serves one match.
  const [fx] = useState(() => new BeachEffects());
  const [scratch] = useState(() => ({ clips: [] as number[], feels: [] as ReturnType<typeof beachFeels> }));
  // Scene time and the Free Play best cheer run only on frames that move play.
  const clock = useRef(0);
  const cheer = useRef<number | null>(null);
  const tipFade = useRef<number | null>(null);
  const frame = useCallback((renderer: WebGLRenderer, _w: number, _h: number, dt: number, shown?: ShownFrames) => {
    const before: BeachPlayState = run.state;
    run.step(dt);
    const s = run.state;
    const moving = dt > 0 && s.hold === 'none';
    if (moving) clock.current += dt;
    const t = clock.current;
    fx.step(s, run.heard, t);
    if (s !== before) {
      // Every cue plays, even two in one frame; the haptics follow Reduce Motion and the platform's own guards.
      const tone = latest.current.onTone;
      if (tone) for (const clip of beachClips(before, s, run.heard, scratch.clips)) tone(beachTone(clip), false);
      for (const kind of beachFeels(run.heard, scratch.feels)) feel(kind, { reduceMotion: reduced });
    }
    if (cheer.current === null && s.phase === 'play' && passedBest(best, s.score)) cheer.current = t;
    if (tipFade.current !== null) {
      const left = Math.max(0, 1 - (t - tipFade.current) / TIP_FADE);
      setTip(left);
      if (left === 0) tipFade.current = null;
    }
    const since = cheer.current === null ? Infinity : t - cheer.current;
    world.update(beachScene(s, {
      width, height, insets, clock: t, reducedMotion: reduced, atmosphere, design: outfit,
      celebrate: [since <= CELEBRATE_SECONDS ? { kind: 'cheer', t: since } : null, null],
      fx: fx.frame(s, reduced),
    }));
    world.render(renderer);
    meter?.frame(shown?.() ?? now(), moving && s.phase === 'play');
  }, [run, world, fx, scratch, reduced, meter, best, width, height, insets, atmosphere, outfit]);

  // The hint fades for good after the first touch or key.
  const firstTouch = useCallback(() => {
    if (tipGone()) return;
    dismissTip();
    tipFade.current = clock.current;
  }, []);

  const running = active && !hud.over;
  useEffect(() => {
    if (Platform.OS !== 'web' || !running) return;
    const press = (e: KeyboardEvent) => {
      const k = beachKey(e.code, e.target as Element | null, mode);
      if (!k) return;
      e.preventDefault();
      if (e.repeat) return;
      if (k.kind === 'slide') firstTouch();
      run.key(k, true);
    };
    // A held key is let go wherever focus has moved since, so a paddle never keeps sliding.
    const lift = (e: KeyboardEvent) => {
      const k = beachKeyUp(e.code);
      if (!k) return;
      if (beachKey(e.code, e.target as Element | null, mode)) e.preventDefault();
      run.key(k, false);
    };
    // Another window or tab took focus, and its key-ups never reach this page.
    const blur = () => run.releaseKeys();
    window.addEventListener('keydown', press);
    window.addEventListener('keyup', lift);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', press);
      window.removeEventListener('keyup', lift);
      window.removeEventListener('blur', blur);
    };
  }, [running, run, mode, firstTouch]);

  // Touches arrive in points from the board's top-left corner; the rules take court units.
  const touch = useMemo(() => ({
    down: (id: number, x: number, y: number) => {
      const c = screenToCourt(framing, x, y);
      firstTouch();
      run.touchDown(id, c.x, c.y);
    },
    move: (id: number, x: number, y: number) => {
      const c = screenToCourt(framing, x, y);
      run.touchMove(id, c.x, c.y);
    },
    up: (id: number) => run.touchUp(id),
    cancel: (id: number | null) => run.touchCancel(id),
    tap: () => run.readerTap(),
    slide: (dir: -1 | 1) => {
      firstTouch();
      run.readerSlide(dir);
    },
  }), [run, framing, firstTouch]);
  const label = useMemo(() => surfaceLabel(mode), [mode]);

  // With the shared header hidden (two players, or a short landscape window) the board draws its own Pause,
  // and sends a screen reader there when play comes back from a sheet. The header picks its mode from the
  // window, and gives the board an overlay top of 0 only when it is hidden; a header that is there keeps its
  // own Pause, even over a short arena that uses the side layout, so the board never draws a second one.
  const ownPause = overlayTop === 0;
  const pauseRef = useRef(null);
  const wasActive = useRef(active);
  useEffect(() => {
    if (active && !wasActive.current && ownPause) sendReaderTo(pauseRef.current);
    wasActive.current = active;
  }, [active, ownPause]);

  const solo = mode === 'solo';
  const freePlay = level === 'endless' && solo;
  const court = framing.court, scale = framing.scale;
  const at = (r: Rect): ViewStyle => ({ position: 'absolute', left: r.x, top: r.y, width: r.width, height: r.height });
  const tipAt = (y: number, turned: boolean): ViewStyle => ({ position: 'absolute', left: court.x, width: court.width, top: court.y + y * scale - 16, alignItems: 'center', transform: turned ? [{ rotate: '180deg' }] : undefined });
  const countScale = reduced || hud.count === null ? 1 : 1 + 0.25 * (1 - hud.countAt);
  return <View style={styles.fill} testID="beach-board">
    <GLStage onFrame={frame} active={active} testID="beach-gl"/>
    <BeachSurface active={running} label={label} {...touch}/>
    {tip > 0 && !hud.over ? <>
      <View pointerEvents="none" testID="beach-tip" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[tipAt(470, false), { opacity: tip }]}>
        <Text maxFontSizeMultiplier={1.4} style={styles.tip}>{DRAG_TIP}</Text>
      </View>
      {!solo ? <View pointerEvents="none" testID="beach-tip-top" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[tipAt(130, true), { opacity: tip }]}>
        <Text maxFontSizeMultiplier={1.4} style={styles.tip}>{DRAG_TIP}</Text>
      </View> : null}
    </> : null}
    {hud.hold === 'tap' && !hud.over ? <View pointerEvents="none" testID="beach-tap" style={[styles.center, { top: court.y + 260 * scale }]}>
      <Text maxFontSizeMultiplier={1.6} style={styles.notice}>{TAP_TO_CONTINUE}</Text>
    </View> : null}
    {hud.count !== null ? <View pointerEvents="none" testID="beach-count" style={[styles.center, { top: court.y + 250 * scale }]} accessibilityLiveRegion="polite" accessibilityLabel={`${hud.count}`}>
      <Text maxFontSizeMultiplier={1.2} style={[styles.count, { transform: [{ scale: countScale }] }]}>{hud.count}</Text>
    </View> : null}
    {ownPause && !hud.over ? <PressableScale testID="beach-pause" accessibilityRole="button" accessibilityLabel={PAUSE_LABEL} onPress={() => onPause?.()}
      style={[at(framing.hud.pause), styles.pause]} {...{ ref: pauseRef }}>
      <Text maxFontSizeMultiplier={1.2} style={styles.pauseText} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">||</Text>
    </PressableScale> : null}
    {freePlay && framing.hud.finish && !hud.over ? <View pointerEvents="box-none" testID="beach-finish" style={[at(framing.hud.finish), styles.finish]}>
      <Button compact quiet disabled={!running} onPress={() => run.finish()} maxFontSizeMultiplier={1.4}>{FINISH}</Button>
    </View> : null}
  </View>;
}

const shadow: TextStyle = { textShadowColor: 'rgba(16,47,57,.85)', textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } };
const styles: Record<string, ViewStyle & TextStyle> = {
  fill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, overflow: 'hidden' },
  center: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  tip: { color: '#173D4A', fontSize: 15, fontWeight: '800', backgroundColor: 'rgba(255,248,232,.85)', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14, overflow: 'hidden' },
  notice: { color: '#173D4A', fontSize: 22, fontWeight: '900', textAlign: 'center', backgroundColor: 'rgba(255,248,232,.88)', paddingHorizontal: 18, paddingVertical: 10, borderRadius: 20, overflow: 'hidden' },
  count: { color: '#FFF8E8', fontSize: 72, fontWeight: '900', ...shadow, textShadowRadius: 8 },
  pause: { borderRadius: 22, backgroundColor: 'rgba(23,61,74,.72)', alignItems: 'center', justifyContent: 'center' },
  pauseText: { color: '#FFF8E8', fontSize: 18, fontWeight: '900' },
  finish: { alignItems: 'center', justifyContent: 'center' },
};
