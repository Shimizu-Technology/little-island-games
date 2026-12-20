import React, { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, Platform, View, type TextStyle, type ViewStyle } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import type { WebGLRenderer } from 'three';
import { useReducedMotion } from '../../../../components/motion';
import { Text } from '../../../../components/Text';
import { Button } from '../../../../components/ui';
import { announce } from '../../../../components/screenReader';
import type { Atmosphere } from '../../../../atmosphere/palette';
import type { OutfitId } from '../../../progress';
import type { ArcadeTone } from '../../../audio';
import type { ArcadeResult } from '../../../types';
import { equation, type ScrollLevel } from '../../scrolling/content';
import { createRun, isLearning, runFrame, runResult, runTransition, type RunInput, type RunState } from '../track/engine';
import { MARKER_METRES, POWER_SECONDS } from '../track/tuning';
import { GLStage } from '../../../kit3d/GLStage';
import { Shell } from '../World';
import { LagoonWorld } from './LagoonWorld';
import { ARRIVE_SECONDS, CHASE_SAYS, CHASE_SOUND, chaseNews } from './chaseCues';
import { swipeReset, swipeStep, swipeTrack } from './laneSwipe';
import { useActiveIslanderLook } from '../../../../islander/active';

export type Board3DProps = {
  atmosphere?: Atmosphere; level: ScrollLevel | 'endless'; seed: number; active: boolean; helper: boolean; outfit: OutfitId;
  onResult: (result: ArcadeResult, helped: boolean) => void; onEnd?: (fixed: { result: ArcadeResult; helped: boolean }) => void; onTone: ArcadeTone; overlayTop?: number; overlayInsets?: { left: number; right: number; bottom: number };
};

/** What the HUD shows. Published only when a field changes. */
type Hud = { shells: number; markers: number; target: number; hearts: number; max: number; metres: number; answers: number; magnet: number; kite: number; sandals: number; shield: boolean; fact: string };
const hudOf = (s: RunState): Hud => {
  // The question shown is the nearest arch ahead, whatever order the arches were created in.
  const gate = isLearning(s) ? s.gates.reduce<RunState['gates'][number] | undefined>((best, g) => !g.done && g.at > s.distance - 1 && (!best || g.at < best.at) ? g : best, undefined) : undefined;
  return {
    shells: s.shells, markers: s.markers, target: s.level === 'endless' ? 0 : s.level.target, hearts: s.lives.hearts, max: s.lives.maxHearts,
    metres: Math.floor(s.distance), answers: s.answers, magnet: Math.ceil(s.magnet), kite: Math.ceil(s.kite), sandals: Math.ceil(s.sandals), shield: s.shield,
    fact: gate ? equation(gate.fact) : '',
  };
};
const sameHud = (a: Hud, b: Hud) => { for (const k in a) if (a[k as keyof Hud] !== b[k as keyof Hud]) return false; return true; };

/** VoiceOver actions on the track; anything else is ignored rather than guessed. */
const A11Y_ACTIONS: Record<string, RunInput['type']> = { increment: 'right', decrement: 'left', activate: 'jump', magicTap: 'duck' };

/** Sound and haptic per engine cue; hits and the crab have their own (chaseCues.ts). Shell pickups climb in pitch through a quick streak. */
const CUE_SOUND: Partial<Record<RunState['cue'], string>> = {
  step: 'lagoon-lane', jump: 'lagoon-jump', super: 'lagoon-jump', roll: 'lagoon-roll', slam: 'lagoon-roll', land: 'lagoon-land',
  shell: 'lagoon-shell', power: 'lagoon-power', shield: 'lagoon-splash', edge: 'run-edge', answer: 'clear', try: 'shell-0',
};

/**
 * Owns one run outside React: engine state, queued input, sound cues and HUD publishing. The frame
 * loop and input handlers call its methods; React only renders what it publishes.
 */
class RunController {
  state: RunState;
  private inputs: RunInput[] = [];
  private lastHud: Hud;
  private streak = { count: 0, at: 0 };
  /** Run time when the crab pulls up beside the runner; Infinity when it isn't on its way. */
  private arriveAt = Infinity;
  active = false; helper = false;
  onTone: ArcadeTone = () => {};
  onHud: (hud: Hud) => void = () => {};
  onEnd: (result: ArcadeResult) => void = () => {};
  constructor(level: ScrollLevel | 'endless', seed: number, helper: boolean) {
    this.state = createRun(level, seed, helper);
    this.lastHud = hudOf(this.state);
  }
  configure(o: { active: boolean; helper: boolean; onTone: ArcadeTone; onHud: (hud: Hud) => void; onEnd: (result: ArcadeResult) => void }) {
    this.active = o.active; this.helper = o.helper; this.onTone = o.onTone; this.onHud = o.onHud; this.onEnd = o.onEnd;
  }
  send(input: RunInput) { if (this.active) this.inputs.push(input); }
  step(dt: number) {
    let s = this.state;
    if (dt <= 0 || s.status !== 'playing') return;
    const queued = this.inputs; this.inputs = [];
    if (s.helper !== this.helper) s = runTransition(s, { type: 'helper', value: this.helper });
    const before = s;
    s = runFrame(s, queued, dt);
    this.state = s;
    if (s.event !== before.event) this.cue(s);
    this.chase(before, s);
    const next = hudOf(s);
    if (!sameHud(next, this.lastHud)) { this.lastHud = next; this.onHud(next); }
    const end = runResult(s);
    if (end) this.onEnd(end);
  }
  private cue(s: RunState) {
    const key = CUE_SOUND[s.cue], tone = this.onTone;
    if (!key) return;
    if (s.cue === 'shell' && tone.play) {
      // Shell pickups climb in pitch through a quick streak.
      const st = this.streak; st.count = s.time - st.at < .5 ? st.count + 1 : 0; st.at = s.time;
      tone.play(key, { combo: Math.min(7, st.count) });
    } else tone(key, s.cue === 'jump' || s.cue === 'power');
  }
  private chase(before: RunState, s: RunState) {
    const news = chaseNews(before, s);
    if (news === 'caught') { this.arriveAt = Infinity; this.sound('caught'); announce(CHASE_SAYS.caught); }
    else if (news === 'bump' || news === 'crash') { this.arriveAt = s.time + ARRIVE_SECONDS; this.sound(news); }
    // Sent away before it ever arrived (a kite, the shield): nothing was said about it yet, so nothing is now.
    else if (news === 'away') { if (this.arriveAt === Infinity) announce(CHASE_SAYS.away); this.arriveAt = Infinity; }
    if (s.time >= this.arriveAt && s.wobble > 0 && s.status === 'playing') { this.arriveAt = Infinity; this.sound('arrive'); announce(CHASE_SAYS.arrive); }
  }
  private sound(moment: keyof typeof CHASE_SOUND) { for (const [key, haptic] of CHASE_SOUND[moment]) this.onTone(key, haptic); }
}

export function Board3D(props: Board3DProps) {
  const { level, seed, helper, active, outfit, onTone, onResult, onEnd } = props;
  const reduced = useReducedMotion();
  // The runner is the child's own Islander, as built in the wardrobe; a run keeps the look it started with.
  const islander = useActiveIslanderLook();
  const [look] = useState(islander);
  const world = useMemo(() => new LagoonWorld(level === 'endless' ? 'w3' : level.world, outfit, look), [level, outfit, look]);
  useEffect(() => () => world.dispose(), [world]);
  const [run] = useState(() => new RunController(level, seed, helper));
  const [hud, setHud] = useState(() => hudOf(run.state));
  const [result, setResult] = useState<ArcadeResult | null>(null);
  // A short ready beat so the first frame is drawn before time runs.
  const [ready, setReady] = useState(false);
  useEffect(() => { const t = setTimeout(() => setReady(true), 250); return () => clearTimeout(t); }, []);
  const running = active && ready && !result;
  useLayoutEffect(() => { run.configure({ active: running, helper, onTone, onHud: setHud, onEnd: setResult }); }, [run, running, helper, onTone]);
  const send = useCallback((input: RunInput) => run.send(input), [run]);
  const frame = useCallback((renderer: WebGLRenderer, w: number, h: number, dt: number) => {
    run.step(dt);
    world.update(run.state, dt, w / h, reduced);
    world.render(renderer);
  }, [run, world, reduced]);

  useEffect(() => { if (result) onEnd?.({ result, helped: run.state.helped }); }, [result, onEnd, run]);
  useEffect(() => {
    if (!result || !active) return;
    const t = setTimeout(() => onResult(result, run.state.helped), result.outcome === 'stopped' ? 0 : result.outcome === 'cleared' ? 500 : 900);
    return () => clearTimeout(t);
  }, [result, active, onResult, run]);

  useEffect(() => {
    if (Platform.OS !== 'web' || !running) return;
    const map: Record<string, RunInput['type']> = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'jump', KeyW: 'jump', Space: 'jump', ArrowDown: 'duck', KeyS: 'duck' };
    const handler = (e: KeyboardEvent) => { const type = map[e.code]; if (!type) return; e.preventDefault(); if (!e.repeat) send({ type } as RunInput); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [running, send]);

  const swipe = useMemo(() => runSwipe(send).enabled(running), [running, send]);
  // iOS has no live regions: announce each new arch question to VoiceOver.
  useEffect(() => { if (hud.fact && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(hud.fact); }, [hud.fact]);

  const learn = level !== 'endless' && level.world === 'learn';
  const top = (props.overlayTop ?? 0) + 6, inset = props.overlayInsets;
  return <View style={styles.fill} testID="run-field">
    {/* Frames keep flowing after the run ends so the crash finishes; the engine stops itself once not playing. */}
    <GLStage onFrame={frame} active={active && ready} testID="lagoon-gl"/>
    <GestureDetector gesture={swipe} touchAction="none">
      <View collapsable={false} testID="run-touch" accessible accessibilityRole="adjustable" accessibilityLabel="Lagoon track"
        accessibilityHint="With VoiceOver, swipe up to move right and down to move left. Double-tap to jump. Two-finger double-tap to roll."
        accessibilityActions={[{ name: 'increment', label: 'Move right' }, { name: 'decrement', label: 'Move left' }, { name: 'activate', label: 'Jump' }, { name: 'magicTap', label: 'Roll' }]}
        onAccessibilityAction={e => { const type = A11Y_ACTIONS[e.nativeEvent.actionName]; if (type) send({ type } as RunInput); }}
        style={[styles.fill, Platform.OS === 'web' ? { touchAction: 'none' } as object : null]}/>
    </GestureDetector>
    <View pointerEvents="none" testID="run-top" style={[styles.hud, { top, left: 12 + (inset?.left ?? 0), right: 12 + (inset?.right ?? 0) }]}>
      <View style={styles.row}>
        <View style={styles.pill} testID="run-shells"><Shell size={24}/><Text maxFontSizeMultiplier={1.3} style={styles.big}>{hud.shells}</Text></View>
        <View style={styles.pill} testID="run-progress">
          <Text maxFontSizeMultiplier={1.3} style={styles.big}>{learn ? `${hud.answers}/${hud.target}` : level === 'endless' ? `${hud.metres} m` : `${Math.min(hud.markers, hud.target)}/${hud.target}`}</Text>
        </View>
        {learn ? <View/> : <View style={styles.pill} testID="run-hearts" accessible accessibilityLabel={`${hud.hearts} of ${hud.max} hearts`}><Text maxFontSizeMultiplier={1.3} style={styles.hearts}>{'♥'.repeat(hud.hearts)}<Text style={styles.lost}>{'♥'.repeat(Math.max(0, hud.max - hud.hearts))}</Text></Text></View>}
      </View>
      {!learn && level !== 'endless' ? <View style={styles.bar}><View style={[styles.barFill, { width: `${Math.min(100, hud.metres / (hud.target * MARKER_METRES) * 100)}%` }]}/></View> : null}
      {learn && hud.fact ? <View style={styles.fact}><Text testID="math-fact" accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.4} style={styles.factText}>{hud.fact}</Text></View> : null}
    </View>
    <View pointerEvents="none" style={[styles.powers, { bottom: (level === 'endless' ? 64 : 18) + (inset?.bottom ?? 0) }]} testID="run-powers">
      {hud.magnet > 0 ? <PowerBar label="Shell Magnet" left={hud.magnet} total={POWER_SECONDS.magnet}/> : null}
      {hud.kite > 0 ? <PowerBar label="Kite Glide" left={hud.kite} total={POWER_SECONDS.kite}/> : null}
      {hud.sandals > 0 ? <PowerBar label="Spring Sandals" left={hud.sandals} total={POWER_SECONDS.sandals}/> : null}
      {hud.shield ? <PowerBar label="Turtle Shield"/> : null}
    </View>
    {level === 'endless' && !result ? <View style={[styles.finish, { bottom: 14 + (inset?.bottom ?? 0) }]}><Button compact quiet onPress={() => send({ type: 'finish' })}>Finish free run</Button></View> : null}
  </View>;
}

/** Swipes fire as soon as the finger has moved far enough, not on release: same-frame response. */
function runSwipe(send: (input: RunInput) => void) {
  const track = swipeTrack();
  return Gesture.Pan().runOnJS(true).minDistance(0).maxPointers(1)
    .onBegin(() => swipeReset(track))
    .onUpdate(e => { const type = swipeStep(track, e.translationX, e.translationY); if (type) send({ type } as RunInput); });
}

/** A 10-segment bar that drains as the power runs out, green to red. The shield has no clock. */
function PowerBar({ label, left, total }: { label: string; left?: number; total?: number }) {
  const lit = left && total ? Math.ceil(left / total * 10) : 10;
  const color = lit > 5 ? '#4CC46A' : lit > 2 ? '#F2B441' : '#E8553F';
  return <View style={styles.power} accessible accessibilityLabel={left ? `${label}, ${left} seconds left` : label}>
    <Text maxFontSizeMultiplier={1.2} style={styles.powerText}>{label}</Text>
    <View style={styles.segments}>{Array.from({ length: 10 }, (_, i) => <View key={i} style={[styles.segment, { backgroundColor: i < lit ? color : 'rgba(255,255,255,.25)' }]}/>)}</View>
  </View>;
}

const styles: Record<string, ViewStyle & TextStyle> = {
  fill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 },
  hud: { position: 'absolute', gap: 6 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, paddingVertical: 5, borderRadius: 18, backgroundColor: 'rgba(20,39,62,.62)' },
  big: { color: '#FFF8E8', fontSize: 20, fontWeight: '900', fontVariant: ['tabular-nums'] },
  hearts: { color: '#FF6F61', fontSize: 20, letterSpacing: 1 },
  lost: { color: 'rgba(255,255,255,.35)' },
  bar: { height: 6, borderRadius: 3, backgroundColor: 'rgba(20,39,62,.35)', overflow: 'hidden', marginHorizontal: 4 },
  barFill: { height: 6, backgroundColor: '#FFD15C' },
  fact: { alignSelf: 'center', paddingHorizontal: 16, paddingVertical: 8, borderRadius: 16, backgroundColor: '#192B49' },
  factText: { color: '#FFF4D3', fontSize: 30, fontWeight: '900' },
  powers: { position: 'absolute', alignSelf: 'center', gap: 6, alignItems: 'center' },
  power: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12, backgroundColor: 'rgba(20,39,62,.62)', alignItems: 'center', gap: 3 },
  powerText: { color: '#FFF8E8', fontSize: 12, fontWeight: '800' },
  segments: { flexDirection: 'row', gap: 2 },
  segment: { width: 13, height: 7, borderRadius: 2 },
  finish: { position: 'absolute', alignSelf: 'center' },
};
