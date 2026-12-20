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
import type { ShownFrames } from '../../../kit3d/shownFrames';
import type { OutfitId } from '../../../progress';
import type { ArcadeResult } from '../../../types';
import { playOver } from '../patrol/engine';
import type { PatrolLevel } from '../patrol/levels';
import type { CheerReason } from '../three/stance';
import { groveFraming, HUD_BAR_PT, screenToGrove } from '../three/view';
import { CROWN_NOTICE, TAP_TO_CONTINUE } from '../patrol/view';
import { announce, useScreenReader } from './announce';
import { passedBest } from './best';
import { PatrolRun, type PatrolEnding } from './controller';
import { Effects } from './effects';
import { patrolKey, patrolKeyUp } from './keys';
import { launcherFor } from './launchers';
import { FrameClock, showFrameMeter } from './meter';
import type { PatrolMoment } from './moments';
import { cheerFor, patrolTone } from './reactions';
import { stageInsets } from './framing';
import { PatrolStage } from './scene';
import type { SceneryWorld } from './scenery';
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
  /** Play is over: the result is fixed and passed on, so leaving during the clear or ending beat still saves it. */
  onEnd?: (fixed: { result: ArcadeResult; helped: boolean }) => void;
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

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
/** An ended round as the shared screen saves it and its card shows it. */
const fixedOf = (e: PatrolEnding) => ({ result: patrolTerminal(e.result, e.caught, e.aim, e.heartsLost), helped: e.result.helped });
/** Room the "controls" bar keeps for Back and Pause at either end. */
const BAR_SIDE = 66;
/** The clear sand kept on both sides of a notice or banner, however long its words. */
const NOTICE_MARGIN = 24;
/** On a screen narrower than `CROWN_WIDE`, the Crown's banner keeps to this width, so its words break into two even lines. */
const CROWN_WIDE = 480;
const CROWN_NARROW = 290;

/**
 * The six arcade worlds and Endless in 3D (spec: Off switch): the child's own Islander slides along the beach with Coco,
 * tossing nets at the beetles. The round lives outside React (controller.ts) and the grove draws on each
 * frame; React draws the slim bar, the words over the grove, the Crown's arrival banner and pip bar, and Finish
 * from what the round publishes. Every hit, net, catch and bump is drawn in the grove itself (effects.ts), and
 * every moment plays its own sound, two at once included (moments.ts, reactions.ts).
 */
export function PatrolBoard({ level, seed, helper, active, outfit, atmosphere, onResult, onEnd, onTone, overlayTop = 0, width, height, best = null, scenery }: PatrolBoardProps) {
  const reduced = useReducedMotion();
  // A screen reader hears each wave, the Crown, dives, hearts, catches, rests and the result (voice.ts).
  const reader = useScreenReader();
  // The hero is the child's own Islander; a round keeps the look it started with.
  const islander = useActiveIslanderLook();
  const [look] = useState(islander);
  const [run] = useState(() => new PatrolRun(level, patrolServedSeed(level, seed), helper));
  const launcher = launcherFor(outfit);
  // A round keeps the worlds it started with: the stage is built once, and follows the wave through them.
  const stage = useMemo(
    () => new PatrolStage(look, { launcher, atmosphere, worlds: scenery }),
    // One stage per round: the board is keyed by round. A new sky is lit in place, not rebuilt.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [run, look]);
  useEffect(() => () => stage.dispose(), [stage]);
  useEffect(() => { stage.grove.setAtmosphere(atmosphere ?? defaultAtmosphere); }, [stage, atmosphere]);
  const [meter] = useState(() => (showFrameMeter(Constants.expoConfig) ? new FrameClock() : null));
  const [effects] = useState(() => new Effects());
  const [hud, setHud] = useState(() => run.currentHud);
  const [ended, setEnded] = useState<PatrolEnding | null>(null);
  const [ending, setEnding] = useState<PatrolEnding | null>(null);
  const [tip, setTip] = useState(() => (tipGone() ? 0 : 1));
  const running = active && !ended;

  // Scene time, the running cheer and the Endless best, all counted on drawn frames only.
  const clock = useRef(0);
  const cheer = useRef<{ reason: CheerReason; at: number } | null>(null);
  const cheeredBest = useRef(false);
  const tipFade = useRef<number | null>(null);
  const lastWave = useRef(run.state.wave);

  const onCue = useCallback((moment: PatrolMoment) => {
    const t = patrolTone(moment);
    // The clear beat's chime plays as its bubbles pop on screen (below), so the rules' later pop is not heard again.
    if (t && !(moment === 'pop' && effects.chimed)) onTone(t.tone, t.haptic);
    effects.moment(moment, run.view, clock.current);
    const reason = cheerFor(moment);
    if (reason) cheer.current = { reason, at: clock.current };
  }, [onTone, effects, run]);
  useLayoutEffect(() => {
    run.configure({ active, helper, onHud: setHud, onCue, onEnd: setEnded, onDone: setEnding, onSay: reader ? announce : null });
  }, [run, active, helper, onCue, reader]);

  // Turning the device (or any change of size) freezes the round as Pause does. The arena's opening layout is
  // not a turn: the round itself ignores a size change before it has really started (PatrolRun.hold).
  const size = useRef({ width, height });
  useEffect(() => {
    if (size.current.width === width && size.current.height === height) return;
    size.current = { width, height };
    run.hold();
  }, [run, width, height]);

  const framing = useMemo(() => groveFraming(width, height, stageInsets(overlayTop)), [width, height, overlayTop]);

  const frame = useCallback((renderer: WebGLRenderer, _w: number, _h: number, dt: number, shown?: ShownFrames) => {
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
    if (effects.observe(v, s, t, s.wave !== lastWave.current)) {
      const chime = patrolTone('pop');
      if (chime) onTone(chime.tone, chime.haptic);
    }
    lastWave.current = s.wave;
    const fx = effects.frame(v, t);
    const c = cheer.current;
    stage.update(v, { width, height, overlayTop, clock: t, reducedMotion: reduced, cheer: c ? { reason: c.reason, t: t - c.at } : null, atmosphere, launcher, fx });
    stage.render(renderer);
    meter?.frame(shown?.() ?? now(), dt > 0 && s.phase === 'play');
  }, [run, stage, reduced, meter, effects, best, width, height, overlayTop, atmosphere, launcher, onTone]);

  // The round's result, `helped` included, is fixed the moment play is over, before any beat plays. It is told once.
  const told = useRef(false);
  useEffect(() => {
    if (!ended || told.current) return;
    told.current = true;
    onEnd?.(fixedOf(ended));
  }, [ended, onEnd]);
  const delivered = useRef(false);
  useEffect(() => {
    if (!ending || !active || delivered.current) return;
    delivered.current = true;
    const { result, helped } = fixedOf(ending);
    onResult(result, helped);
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
  // Changes only as the round waits and starts again, so a new score still never re-renders the gesture.
  const label = surfaceLabel(endless, Platform.OS === 'web', hud.countdown !== null ? 'count' : hud.notice === TAP_TO_CONTINUE ? 'tap' : null);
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
    {hud.crown && !hud.over ? <View pointerEvents="none" testID="patrol-crown-bar" accessible accessibilityLabel={`Crown Beetle: ${hud.crown.hp} of ${hud.crown.of} nets to go`}
      style={[styles.crownBar, side ? { top: framing.boxTop + 4, left: framing.boxLeft, right: undefined, width: framing.boxWidth } : { top: overlayTop + 4 }]}>
      <Text maxFontSizeMultiplier={1.2} style={styles.crownMark} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">♛</Text>
      {Array.from({ length: hud.crown.of }, (_, i) => <View key={i} testID={i < hud.crown!.hp ? 'patrol-crown-pip-on' : 'patrol-crown-pip-off'} style={i < hud.crown!.hp ? styles.pipOn : styles.pipOff}/>)}
    </View> : null}
    {side
      ? <View pointerEvents="none" testID="patrol-hud" style={[styles.sideHud, { width: sideWidth }]} accessible>{stats}</View>
      : <View pointerEvents="none" testID="patrol-hud" style={[styles.bar, { top: Math.max(0, overlayTop - HUD_BAR_PT), height: HUD_BAR_PT }]} accessible>{stats}</View>}
    {hud.notice ? <View pointerEvents="none" style={[styles.center, { top: framing.boxTop + 230 * framing.scale }]} testID={hud.notice === CROWN_NOTICE ? 'patrol-crown-banner' : 'patrol-notice'}>
      {/* The Crown's arrival is a joyful gold banner, never a warning. */}
      <Text maxFontSizeMultiplier={1.6} style={hud.notice === CROWN_NOTICE ? [styles.crownBanner, width < CROWN_WIDE ? { maxWidth: CROWN_NARROW } : null] : styles.notice}>{hud.notice}</Text>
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
  // Never wider than the screen less a clear margin on each side.
  center: { position: 'absolute', left: 0, right: 0, paddingHorizontal: NOTICE_MARGIN, alignItems: 'center' },
  notice: { color: '#173D4A', fontSize: 22, fontWeight: '900', textAlign: 'center', backgroundColor: 'rgba(255,248,232,.88)', paddingHorizontal: 18, paddingVertical: 10, borderRadius: 20, overflow: 'hidden' },
  count: { color: '#FFF8E8', fontSize: 72, fontWeight: '900', ...shadow, textShadowRadius: 8 },
  tip: { color: '#173D4A', fontSize: 15, fontWeight: '800', backgroundColor: 'rgba(255,248,232,.85)', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14, overflow: 'hidden' },
  crownBanner: { color: '#4A1E5C', fontSize: 23, fontWeight: '900', textAlign: 'center', backgroundColor: '#FFD34D', borderColor: '#FFF4C2', borderWidth: 3, paddingHorizontal: 20, paddingVertical: 11, borderRadius: 22, overflow: 'hidden' },
  // The Crown's slim pip bar along the top of the grove: a gold pip for every net it still needs. On a short
  // landscape phone it sits over the top of the playfield itself, clear of the header card in the left margin and
  // of the stats and Pause in the right one.
  crownBar: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', columnGap: 5 },
  crownMark: { color: '#FFD34D', fontSize: 16, fontWeight: '900', marginRight: 2, ...shadow },
  pipOn: { width: 13, height: 13, borderRadius: 7, backgroundColor: '#FFD34D', borderWidth: 2, borderColor: '#4A1E5C' },
  pipOff: { width: 13, height: 13, borderRadius: 7, backgroundColor: 'rgba(255,255,255,.35)', borderWidth: 2, borderColor: 'rgba(74,30,92,.6)' },
  finish: { position: 'absolute', right: 10 },
  sideFinish: { position: 'absolute', right: 8, bottom: 12, alignItems: 'flex-end' },
};
