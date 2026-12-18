import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Platform, View, type TextStyle, type ViewStyle } from 'react-native';
import type { WebGLRenderer } from 'three';
import Constants from 'expo-constants';
import { defaultAtmosphere, type Atmosphere } from '../../../../atmosphere/palette';
import { useReducedMotion } from '../../../../components/motion';
import { Text } from '../../../../components/Text';
import { Button } from '../../../../components/ui';
import { useActiveIslanderLook } from '../../../../islander/active';
import { GLStage } from '../../../kit3d/GLStage';
import type { OutfitId } from '../../../progress';
import type { ArcadeResult } from '../../../types';
import { playOver, type PatrolCue, type PatrolState } from '../patrol/engine';
import type { PatrolLevel } from '../patrol/levels';
import type { CheerReason } from '../three/stance';
import { groveFraming, groveToScreen, HUD_BAR_PT, screenToGrove } from '../three/view';
import { passedBest } from './best';
import { PatrolRun, type PatrolEnding } from './controller';
import { Effects, type LiveFx } from './effects';
import { patrolKey, patrolKeyUp } from './keys';
import { launcherFor } from './launchers';
import { FrameClock, showFrameMeter } from './meter';
import { cheerFor, patrolTone } from './reactions';
import { stageInsets } from './framing';
import { PatrolStage } from './scene';
import { sceneryAt, type SceneryWorld } from './scenery';
import { patrolServedSeed } from './seeds';
import { PatrolSurface } from './Surface';
import { dismissTip, TIP_FADE, tipGone } from './tip';
import { patrolTerminal, surfaceLabel, TOSS_TIP } from './words';

export type PatrolBoardProps = {
  level: PatrolLevel | 'endless';
  /** Round entropy; the round plays one of the bot's proved seeds. */
  seed: number;
  helper: boolean;
  active: boolean;
  /** Coco's launcher and basket design for the round. */
  outfit: OutfitId;
  atmosphere?: Atmosphere;
  /** `helped` is the engine's own: Helper was on at some point in this round. */
  onResult: (result: ArcadeResult, helped: boolean) => void;
  onEnd?: () => void;
  onTone: (tone: string, haptic?: boolean) => void;
  /** Where the board's framing starts below its top (the header's "controls" bar, or 0 beside a "side" header). */
  overlayTop?: number;
  /** The board's size in points. */
  width: number;
  height: number;
  /** Endless: the chosen player name's saved best, or null when that name has none (no cheer then). */
  best?: number | null;
  /** The worlds whose scenery the round shows: a level's own world, or Endless's cycle (play/scenery.ts). */
  scenery?: readonly SceneryWorld[];
};

/** A board given no worlds plays in Coconut Cove. */
const COVE: readonly SceneryWorld[] = ['w1'];
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
/** Room the "controls" bar keeps for Back and Pause at either end. */
const BAR_SIDE = 66;

/**
 * World 1 and Endless in 3D (spec: Off switch): the child's own Islander slides along the beach with Coco,
 * tossing nets at the beetles. The round lives outside React (controller.ts) and the grove draws on each
 * frame; React draws the slim bar, the words over the grove, the hit flashes and Finish from what the round
 * publishes.
 */
export function PatrolBoard({ level, seed, helper, active, outfit, atmosphere, onResult, onEnd, onTone, overlayTop = 0, width, height, best = null, scenery = COVE }: PatrolBoardProps) {
  const reduced = useReducedMotion();
  // The hero is the child's own Islander; a round keeps the look it started with.
  const islander = useActiveIslanderLook();
  const [look] = useState(islander);
  const [run] = useState(() => new PatrolRun(level, patrolServedSeed(level, seed), helper));
  const launcher = launcherFor(outfit);
  // A round keeps the worlds it started with.
  const [worlds] = useState(scenery);
  const stage = useMemo(
    () => new PatrolStage(look, { launcher, atmosphere, worlds }),
    // One stage per round: the board is keyed by round. A new sky is lit in place, not rebuilt.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [run, look]);
  useEffect(() => () => stage.dispose(), [stage]);
  useEffect(() => { stage.grove.setAtmosphere(atmosphere ?? defaultAtmosphere); }, [stage, atmosphere]);
  const [meter] = useState(() => (showFrameMeter(Constants.expoConfig) ? new FrameClock() : null));
  const [effects] = useState(() => new Effects());
  const [hud, setHud] = useState(() => run.currentHud);
  const [ended, setEnded] = useState(false);
  const [ending, setEnding] = useState<PatrolEnding | null>(null);
  const [fx, setFx] = useState<LiveFx[]>([]);
  const [tip, setTip] = useState(() => (tipGone() ? 0 : 1));
  const running = active && !ended;

  // Scene time, the running cheer and the Endless best, all counted on drawn frames only.
  const clock = useRef(0);
  const cheer = useRef<{ reason: CheerReason; at: number } | null>(null);
  const cheeredBest = useRef(false);
  const tipFade = useRef<number | null>(null);
  const lastWave = useRef(run.state.wave);

  const onCue = useCallback((cue: PatrolCue, s: PatrolState) => {
    const t = patrolTone(cue);
    if (t) onTone(t.tone, t.haptic);
    const reason = cheerFor(cue, s.stage);
    if (reason) cheer.current = { reason, at: clock.current };
  }, [onTone]);
  useLayoutEffect(() => {
    run.configure({ active, helper, onHud: setHud, onCue, onEnd: () => setEnded(true), onDone: setEnding });
  }, [run, active, helper, onCue]);

  // Turning the device (or any change of size) freezes the round as Pause does. The arena's opening layout is
  // not a turn: the round itself ignores a size change before it has really started (PatrolRun.hold).
  const size = useRef({ width, height });
  useEffect(() => {
    if (size.current.width === width && size.current.height === height) return;
    size.current = { width, height };
    run.hold();
  }, [run, width, height]);

  const framing = useMemo(() => groveFraming(width, height, stageInsets(overlayTop)), [width, height, overlayTop]);

  const frame = useCallback((renderer: WebGLRenderer, _w: number, _h: number, dt: number) => {
    run.step(dt);
    const s = run.state, v = run.view;
    // Scenery sways only while the round runs: "Tap to continue" and the count hold the grove still.
    if (dt > 0 && s.phase !== 'ready' && s.phase !== 'count') clock.current += dt;
    const t = clock.current;
    if (best !== null && !cheeredBest.current && passedBest(best, s.score) && !playOver(s)) {
      cheeredBest.current = true;
      cheer.current = { reason: 'endless-best', at: t };
    }
    // The tip fades for good after the first toss.
    if (s.shots > 0 && tipFade.current === null && !tipGone()) { dismissTip(); tipFade.current = t; }
    if (tipFade.current !== null) {
      const left = Math.max(0, 1 - (t - tipFade.current) / TIP_FADE);
      setTip(left);
      if (left === 0) tipFade.current = null;
    }
    effects.observe(v.beetles, t, s.wave !== lastWave.current);
    lastWave.current = s.wave;
    const live = effects.live(t, reduced);
    setFx(previous => (previous.length === 0 && live.length === 0 ? previous : live));
    const c = cheer.current;
    stage.update(v, { width, height, overlayTop, clock: t, reducedMotion: reduced, cheer: c ? { reason: c.reason, t: t - c.at } : null, atmosphere, launcher, scenery: sceneryAt(v, worlds) });
    stage.render(renderer);
    meter?.frame(now(), dt > 0 && s.phase === 'play');
  }, [run, stage, reduced, meter, effects, best, width, height, overlayTop, atmosphere, launcher, worlds]);

  // The round's result, `helped` included, is fixed the moment play is over, before any beat plays.
  useEffect(() => { if (ended) onEnd?.(); }, [ended, onEnd]);
  const delivered = useRef(false);
  useEffect(() => {
    if (!ending || !active || delivered.current) return;
    delivered.current = true;
    onResult(patrolTerminal(ending.result, ending.caught, ending.aim, ending.heartsLost), ending.result.helped);
  }, [ending, active, onResult]);

  useEffect(() => {
    if (Platform.OS !== 'web' || !running) return;
    const press = (e: KeyboardEvent) => {
      const k = patrolKey(e.code, e.target as Element | null);
      if (!k) return;
      e.preventDefault();
      if (!e.repeat) run.key(k, true);
    };
    // A key held down is let go wherever focus has moved since, so the Islander never keeps sliding or tossing.
    const lift = (e: KeyboardEvent) => {
      const k = patrolKeyUp(e.code);
      if (!k) return;
      if (patrolKey(e.code, e.target as Element | null)) e.preventDefault();
      run.key(k, false);
    };
    // Another window or tab took focus: its key-ups never reach this page.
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

  // Touches arrive in points from the board's left edge; the rules take logical x on the beach.
  const toBeach = useCallback((x: number) => screenToGrove(framing, x, 0).x, [framing]);
  const touch = useMemo(() => ({
    down: (id: number, x: number) => run.touchDown(id, toBeach(x)),
    move: (id: number, x: number) => run.touchMove(id, toBeach(x)),
    up: (id: number) => run.touchUp(id),
    cancel: (id: number | null) => run.touchCancel(id),
    tap: () => run.readerTap(),
    slide: (dir: -1 | 1) => run.readerSlide(dir),
  }), [run, toBeach]);

  const endless = level === 'endless';
  const label = useMemo(() => surfaceLabel(endless), [endless]);
  const side = framing.sideHud;
  // The side stats keep inside the margin beside the grove, however narrow a short web window makes it.
  const sideWidth = Math.max(0, framing.sideMargin - 16);
  const stats = <>
    <Text maxFontSizeMultiplier={1.3} style={styles.stat} testID="patrol-wave" accessibilityLabel={hud.wave}>{hud.wave}</Text>
    <Text maxFontSizeMultiplier={1.3} style={styles.hearts} testID="patrol-hearts" accessibilityLabel={`${hud.hearts} of ${hud.maxHearts} hearts`}>
      {'♥'.repeat(hud.hearts)}<Text style={styles.lost}>{'♥'.repeat(Math.max(0, hud.maxHearts - hud.hearts))}</Text>
    </Text>
    <Text maxFontSizeMultiplier={1.3} style={styles.stat} testID="patrol-score" accessibilityLabel={`Score ${hud.score}`}>{hud.score}</Text>
  </>;
  return <View style={styles.fill} testID="patrol-board">
    <GLStage onFrame={frame} active={active} testID="patrol-gl"/>
    <PatrolSurface active={running} label={label} {...touch}/>
    {fx.map(f => {
      const p = groveToScreen(framing, f.x, f.y), r = 22 * framing.scale * (f.sparkle === null ? 1 : 0.8 + f.sparkle * 0.9);
      return <View key={f.key} pointerEvents="none" testID={f.flash ? 'patrol-flash' : 'patrol-sparkle'} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
        style={[f.flash ? styles.flash : styles.sparkle, { left: p.x - r, top: p.y - r, width: 2 * r, height: 2 * r, borderRadius: r, opacity: f.flash ? 0.9 : 1 - (f.sparkle ?? 0) }]}/>;
    })}
    {side
      ? <View pointerEvents="none" testID="patrol-hud" style={[styles.sideHud, { width: sideWidth }]} accessible accessibilityLiveRegion="polite">{stats}</View>
      : <View pointerEvents="none" testID="patrol-hud" style={[styles.bar, { top: Math.max(0, overlayTop - HUD_BAR_PT), height: HUD_BAR_PT }]} accessible accessibilityLiveRegion="polite">{stats}</View>}
    {hud.notice ? <View pointerEvents="none" style={[styles.center, { top: framing.boxTop + 230 * framing.scale }]} testID="patrol-notice" accessibilityLiveRegion="polite">
      <Text maxFontSizeMultiplier={1.6} style={styles.notice}>{hud.notice}</Text>
    </View> : null}
    {hud.countdown !== null ? <View pointerEvents="none" style={[styles.center, { top: framing.boxTop + 240 * framing.scale }]} testID="patrol-count" accessibilityLiveRegion="polite" accessibilityLabel={`${hud.countdown}`}>
      <Text maxFontSizeMultiplier={1.2} style={styles.count}>{hud.countdown}</Text>
    </View> : null}
    {tip > 0 && !hud.over ? <View pointerEvents="none" testID="patrol-tip" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={[styles.center, { top: framing.islanderY + 34 * framing.scale, opacity: tip }]}>
      <Text maxFontSizeMultiplier={1.4} style={styles.tip}>{TOSS_TIP}</Text>
    </View> : null}
    {endless && !hud.over ? <View pointerEvents="box-none" style={side ? [styles.sideFinish, { width: sideWidth }] : [styles.finish, { top: overlayTop + 6 }]}>
      <Button compact quiet disabled={!running} onPress={() => run.finish()} maxFontSizeMultiplier={1.4}>Finish</Button>
    </View> : null}
  </View>;
}

const shadow: TextStyle = { textShadowColor: 'rgba(16,47,57,.85)', textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } };
const styles: Record<string, ViewStyle & TextStyle> = {
  fill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, overflow: 'hidden' },
  // The slim, panel-free bar between the header's Back and Pause: Wave, hearts and score, no backing.
  bar: { position: 'absolute', left: BAR_SIDE, right: BAR_SIDE, flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center', columnGap: 10 },
  // On a short landscape phone the stats sit in the right margin, under Pause.
  sideHud: { position: 'absolute', right: 8, top: 60, alignItems: 'flex-end', gap: 6 },
  stat: { color: '#FFF8E8', fontSize: 18, fontWeight: '900', fontVariant: ['tabular-nums'], ...shadow },
  hearts: { color: '#FF6F61', fontSize: 17, letterSpacing: 1, ...shadow },
  lost: { color: 'rgba(255,255,255,.45)' },
  center: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  notice: { color: '#173D4A', fontSize: 22, fontWeight: '900', textAlign: 'center', backgroundColor: 'rgba(255,248,232,.88)', paddingHorizontal: 18, paddingVertical: 10, borderRadius: 20, overflow: 'hidden' },
  count: { color: '#FFF8E8', fontSize: 72, fontWeight: '900', ...shadow, textShadowRadius: 8 },
  tip: { color: '#173D4A', fontSize: 15, fontWeight: '800', backgroundColor: 'rgba(255,248,232,.85)', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14, overflow: 'hidden' },
  flash: { position: 'absolute', backgroundColor: '#FFFFFF' },
  sparkle: { position: 'absolute', borderWidth: 3, borderColor: '#FFE7A3' },
  finish: { position: 'absolute', right: 10 },
  sideFinish: { position: 'absolute', right: 8, bottom: 12, alignItems: 'flex-end' },
};
