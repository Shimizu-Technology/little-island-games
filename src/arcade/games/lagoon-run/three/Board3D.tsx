import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import type { WebGLRenderer } from 'three';
import { useReducedMotion } from '../../../../components/motion';
import { Text } from '../../../../components/Text';
import { Button } from '../../../../components/ui';
import type { Atmosphere } from '../../../../atmosphere/palette';
import type { OutfitId } from '../../../progress';
import type { ArcadeTone } from '../../../audio';
import type { ArcadeResult } from '../../../types';
import { equation, type ScrollLevel } from '../../scrolling/content';
import { createRun, isLearning, runFrame, runResult, runTransition, type RunInput, type RunState } from '../track/engine';
import { MARKER_METRES, POWER_SECONDS } from '../track/tuning';
import { GLStage } from './GLStage';
import { Shell } from '../World';
import { LagoonWorld } from './LagoonWorld';

export type Board3DProps = {
  atmosphere?: Atmosphere; level: ScrollLevel | 'endless'; seed: number; active: boolean; helper: boolean; outfit: OutfitId;
  onResult: (result: ArcadeResult, helped: boolean) => void; onTone: ArcadeTone; overlayTop?: number; overlayInsets?: { left: number; right: number; bottom: number };
};

/** What the HUD shows. Published only when a field changes. */
type Hud = { shells: number; markers: number; target: number; hearts: number; max: number; metres: number; answers: number; magnet: number; kite: number; sandals: number; shield: boolean; fact: string };
const hudOf = (s: RunState): Hud => {
  const gate = isLearning(s) ? s.gates.find(g => !g.done && g.at > s.distance - 1) : undefined;
  return {
    shells: s.shells, markers: s.markers, target: s.level === 'endless' ? 0 : s.level.target, hearts: s.lives.hearts, max: s.lives.maxHearts,
    metres: Math.floor(s.distance), answers: s.answers, magnet: Math.ceil(s.magnet), kite: Math.ceil(s.kite), sandals: Math.ceil(s.sandals), shield: s.shield,
    fact: gate ? equation(gate.fact) : '',
  };
};
const sameHud = (a: Hud, b: Hud) => (Object.keys(a) as (keyof Hud)[]).every(k => a[k] === b[k]);

/** Sound and haptic per engine cue. Shell pickups climb in pitch through a quick streak. */
const CUE_SOUND: Partial<Record<RunState['cue'], string>> = {
  step: 'lagoon-lane', jump: 'lagoon-jump', super: 'lagoon-jump', roll: 'lagoon-roll', slam: 'lagoon-roll', land: 'lagoon-land',
  shell: 'lagoon-shell', power: 'lagoon-power', stumble: 'lagoon-snap', crash: 'lagoon-thump', shield: 'lagoon-splash', edge: 'run-edge', answer: 'clear', try: 'shell-0',
};

export function Board3D(props: Board3DProps) {
  const { level, seed, helper, active, outfit, onTone, onResult } = props;
  const reduced = useReducedMotion();
  const world = useMemo(() => new LagoonWorld(level === 'endless' ? 'w3' : level.world, outfit), [level, outfit]);
  useEffect(() => () => world.dispose(), [world]);
  const state = useRef<RunState>(createRun(level, seed, helper));
  const inputs = useRef<RunInput[]>([]);
  const live = useRef({ active, helper, onTone });
  live.current = { active, helper, onTone };
  const [hud, setHud] = useState(() => hudOf(state.current));
  const [result, setResult] = useState<ArcadeResult | null>(null);
  const lastHud = useRef(hud), streak = useRef({ count: 0, at: 0 });
  // A short ready beat so the first frame is drawn before time runs.
  const [ready, setReady] = useState(false);
  useEffect(() => { const t = setTimeout(() => setReady(true), 250); return () => clearTimeout(t); }, []);
  const running = active && ready && !result;

  const send = useCallback((input: RunInput) => { if (live.current.active) inputs.current.push(input); }, []);

  const frame = useCallback((renderer: WebGLRenderer, w: number, h: number, dt: number) => {
    let s = state.current;
    if (dt > 0 && s.status === 'playing') {
      const queued = inputs.current; inputs.current = [];
      if (s.helper !== live.current.helper) s = runTransition(s, { type: 'helper', value: live.current.helper });
      const before = s;
      s = runFrame(s, queued, dt);
      state.current = s;
      if (s.event !== before.event) {
        const key = CUE_SOUND[s.cue], tone = live.current.onTone;
        if (key && s.cue === 'shell' && tone.play) {
          const st = streak.current; st.count = s.time - st.at < .5 ? st.count + 1 : 0; st.at = s.time;
          tone.play(key, { combo: Math.min(7, st.count) });
        } else if (key) tone(key, s.cue === 'crash' || s.cue === 'jump' || s.cue === 'power' || s.cue === 'stumble');
      }
      const next = hudOf(s);
      if (!sameHud(next, lastHud.current)) { lastHud.current = next; setHud(next); }
      const end = runResult(s);
      if (end) setResult(end);
    }
    world.update(state.current, dt, w / h, reduced);
    world.render(renderer);
  }, [world, reduced]);

  useEffect(() => {
    if (!result || !active) return;
    const t = setTimeout(() => onResult(result, state.current.helped), result.outcome === 'stopped' ? 0 : result.outcome === 'cleared' ? 500 : 900);
    return () => clearTimeout(t);
  }, [result, active, onResult]);

  useEffect(() => {
    if (Platform.OS !== 'web' || !running) return;
    const map: Record<string, RunInput['type']> = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'jump', KeyW: 'jump', Space: 'jump', ArrowDown: 'duck', KeyS: 'duck' };
    const handler = (e: KeyboardEvent) => { const type = map[e.code]; if (!type) return; e.preventDefault(); if (!e.repeat) send({ type } as RunInput); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [running, send]);

  // Swipes fire as soon as the finger has moved far enough, not on release: same-frame response.
  const swipe = useMemo(() => {
    let ox = 0, oy = 0, fired = false;
    return Gesture.Pan().runOnJS(true).minDistance(0).maxPointers(1)
      .onBegin(() => { ox = 0; oy = 0; fired = false; })
      .onUpdate(e => {
        const dx = e.translationX - ox, dy = e.translationY - oy, ax = Math.abs(dx), ay = Math.abs(dy);
        if (Math.max(ax, ay) < 18) return;
        if (fired && Math.max(ax, ay) < 36) return;
        const type: RunInput['type'] = ax > ay ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'jump' : 'duck';
        send({ type } as RunInput);
        ox = e.translationX; oy = e.translationY; fired = true;
      })
      .enabled(running);
  }, [running, send]);

  const learn = level !== 'endless' && level.world === 'learn';
  const top = (props.overlayTop ?? 0) + 6, inset = props.overlayInsets;
  return <View style={styles.fill} testID="run-field">
    <GLStage onFrame={frame} active={running} testID="lagoon-gl"/>
    <GestureDetector gesture={swipe} touchAction="none">
      <View collapsable={false} testID="run-touch" accessible accessibilityRole="adjustable" accessibilityLabel="Lagoon track. Swipe left or right to change lanes, up to jump, down to roll"
        accessibilityActions={[{ name: 'increment', label: 'Move right' }, { name: 'decrement', label: 'Move left' }, { name: 'activate', label: 'Jump' }, { name: 'magicTap', label: 'Roll' }]}
        onAccessibilityAction={e => send({ type: e.nativeEvent.actionName === 'increment' ? 'right' : e.nativeEvent.actionName === 'decrement' ? 'left' : e.nativeEvent.actionName === 'activate' ? 'jump' : 'duck' } as RunInput)}
        style={[styles.fill, Platform.OS === 'web' ? { touchAction: 'none' } as object : null]}/>
    </GestureDetector>
    <View pointerEvents="none" testID="run-top" style={[styles.hud, { top, left: 12 + (inset?.left ?? 0), right: 12 + (inset?.right ?? 0) }]}>
      <View style={styles.row}>
        <View style={styles.pill} testID="run-shells"><Shell size={24}/><Text maxFontSizeMultiplier={1.3} style={styles.big}>{hud.shells}</Text></View>
        <View style={styles.pill} testID="run-progress">
          <Text maxFontSizeMultiplier={1.3} style={styles.big}>{learn ? `${hud.answers}/${hud.target}` : level === 'endless' ? `${hud.metres} m` : `${Math.min(hud.markers, hud.target)}/${hud.target}`}</Text>
        </View>
        <View style={styles.pill} testID="run-hearts" accessibilityLabel={`${hud.hearts} hearts`}><Text maxFontSizeMultiplier={1.3} style={styles.hearts}>{'♥'.repeat(hud.hearts)}<Text style={styles.lost}>{'♥'.repeat(Math.max(0, hud.max - hud.hearts))}</Text></Text></View>
      </View>
      {!learn && level !== 'endless' ? <View style={styles.bar}><View style={[styles.barFill, { width: `${Math.min(100, (hud.metres % (hud.target * MARKER_METRES + 1)) / (hud.target * MARKER_METRES) * 100)}%` }]}/></View> : null}
      {learn && hud.fact ? <View style={styles.fact}><Text testID="math-fact" maxFontSizeMultiplier={1.4} style={styles.factText}>{hud.fact}</Text></View> : null}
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

/** A 10-segment bar that drains as the power runs out, green to red. The shield has no clock. */
function PowerBar({ label, left, total }: { label: string; left?: number; total?: number }) {
  const lit = left && total ? Math.ceil(left / total * 10) : 10;
  const color = lit > 5 ? '#4CC46A' : lit > 2 ? '#F2B441' : '#E8553F';
  return <View style={styles.power} accessibilityLabel={left ? `${label}, ${left} seconds left` : label}>
    <Text maxFontSizeMultiplier={1.2} style={styles.powerText}>{label}</Text>
    <View style={styles.segments}>{Array.from({ length: 10 }, (_, i) => <View key={i} style={[styles.segment, { backgroundColor: i < lit ? color : 'rgba(255,255,255,.25)' }]}/>)}</View>
  </View>;
}

const styles = StyleSheet.create({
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
});
