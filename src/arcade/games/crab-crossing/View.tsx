import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Platform } from 'react-native';
import { GameCanvas } from '../../../gamekit/GameCanvas';
import { HeartsHud } from '../../LivesHud';
import { Button, Copy, PressableScale } from '../../../components/ui';
import { Text } from '../../../components/Text';
import { useReducedMotion } from '../../../components/motion';
import type { Direction } from '../grid/rules';
import type { ArcadeResult } from '../../types';
import type { OutfitId } from '../../progress';
import type { ArcadeTone } from '../../audio';
import { crabConfig, crabLearning, crabResult, type CrabState } from './engine';
import { drawCrabWorld } from './canvasDraw';
import { CrabSurface } from './Input';
import { useCrabCanvasLoop } from './useCanvasLoop';
import { useCrabCues } from './audio';
import type { Draw2D } from '../../../gamekit/draw2d';
const HUD_TEXT_MAX = 1.5;
const ARROWS_RIGHT = 10 + 44 * 3 + 4 * 2 + 8;
export function CrabBoard({ initial, active, helper, outfit, onResult, onEnd, onTone, size, height, overlayTop = 0, debug }: {
  initial: CrabState; active: boolean; helper: boolean; outfit: OutfitId;
  onResult: (r: ArcadeResult) => void; onEnd?: () => void; onTone: ArcadeTone;
  size: number; height: number; wide: boolean; overlayTop?: number; debug: boolean;
}) {
  const reduced = useReducedMotion();
  const cues = useCrabCues(onTone, active, reduced);
  const { runtime, frameTick, snapshot: s, dispatch, down, drag, release, held, settled } = useCrabCanvasLoop(initial, active, helper, reduced, cues);
  const reported = useRef(false);
  const [arrowHeld, setArrowHeld] = useState(false), [lastActive, setLastActive] = useState(active);
  // Reset a held button at the pause boundary before committing the new active state.
  if (lastActive !== active) { setLastActive(active); if (arrowHeld) setArrowHeld(false); }
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const blur = () => { release(-1, true); setArrowHeld(false); };
    window.addEventListener('blur', blur);
    return () => window.removeEventListener('blur', blur);
  }, [release]);
  const over = !!crabResult(s);
  useEffect(() => { if (over) onEnd?.(); }, [over, onEnd]);
  useEffect(() => {
    const result = crabResult(s);
    if (!result || !active || reported.current || (result.cleared && (held || arrowHeld))) return;
    const timer = setTimeout(() => {
      if (!reported.current) { reported.current = true; onResult(result); }
    }, result.cleared ? 300 : s.phase === 'rest' ? 320 : 0);
    return () => clearTimeout(timer);
  }, [s, active, held, arrowHeld, onResult]);
  const move = useCallback((direction: Direction) => { if (active) dispatch({ type: 'hop', direction }); }, [active, dispatch]);
  useEffect(() => {
    if (Platform.OS !== 'web' || !active) return;
    const keys: Record<string, Direction> = { ArrowUp: 'up', w: 'up', W: 'up', ' ': 'up', ArrowDown: 'down', s: 'down', S: 'down', ArrowLeft: 'left', a: 'left', A: 'left', ArrowRight: 'right', d: 'right', D: 'right' };
    const keydown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      const direction = keys[event.key];
      if (direction) { event.preventDefault(); move(direction); }
    };
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  }, [active, move]);
  const draw = useCallback((ctx: Draw2D, w: number, h: number) => {
    'worklet';
    drawCrabWorld(ctx, w, h, runtime.value, reduced, outfit, debug);
  }, [runtime, reduced, outfit, debug]);
  const learning = crabLearning(s), l = crabConfig(s);
  const compactChip = { backgroundColor: '#102F39DC', borderRadius: 16, paddingHorizontal: 9, minHeight: 38, justifyContent: 'center' as const };
  return <View testID="crab-world"
    style={{ flex: 1, overflow: 'hidden', backgroundColor: '#69BBAF' }}>
    <CrabSurface active={active} down={down} drag={drag} release={release} accessibleHop={() => move('up')}
      label={`Crab Crossing world. Tap to hop forward, swipe left, right, or back. ${s.bumps} bumps.`}>
      <GameCanvas width={Math.max(1, size)} height={Math.max(1, height)} draw={draw} frameTick={frameTick} active={active && !settled} testID="crab-canvas"/>
    </CrabSurface>
      <View testID="crab-hud" pointerEvents="box-none" style={{ position: "absolute", top: overlayTop + 10, left: 10, right: 10, flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" }}>
        <View style={compactChip} accessibilityLabel={`Score ${s.score}. ${s.crossed} of ${s.level === "endless" ? "endless" : l.target} burrows`}>
          <Text maxFontSizeMultiplier={HUD_TEXT_MAX} style={{ fontSize: 36, lineHeight: 42, fontWeight: "900", color: "#FFF4C7", textShadowColor: "#183B44", textShadowRadius: 2, textShadowOffset: { width: 2, height: 3 } }}>{learning ? l.numbers[s.cursor] ?? "HOME" : s.score}</Text>
          <Text maxFontSizeMultiplier={HUD_TEXT_MAX} style={{ fontSize: 12, fontWeight: "900", color: "#FFF4C7" }}>{learning ? "NEXT STONE" : `BURROWS ${s.crossed}/${s.level === "endless" ? "∞" : l.target}`}</Text>
        </View>
        <View style={{ gap: 5, alignItems: "flex-end" }}>
          {!learning && <View style={compactChip}><HeartsHud lives={s.lives}/></View>}
          <View style={compactChip}><Text maxFontSizeMultiplier={HUD_TEXT_MAX} style={{ color: "#FFF4C7", fontWeight: "900", fontSize: 15 }}>⌂ {s.crossed}/{s.level === "endless" ? "∞" : l.target}</Text></View>
        </View>
      </View>
      <View pointerEvents="box-none" style={{ position: "absolute", right: 10, bottom: 12, gap: 4, alignItems: "center" }}>
        <OverlayArrow label="Move forward" glyph="↑" onPressIn={() => { setArrowHeld(true); move("up"); }} onPressOut={() => setArrowHeld(false)} active={active}/>
        <View style={{ flexDirection: "row", gap: 4 }}>
          <OverlayArrow label="Move left" glyph="←" onPressIn={() => { setArrowHeld(true); move("left"); }} onPressOut={() => setArrowHeld(false)} active={active}/>
          <OverlayArrow label="Move back" glyph="↓" onPressIn={() => { setArrowHeld(true); move("down"); }} onPressOut={() => setArrowHeld(false)} active={active}/>
          <OverlayArrow label="Move right" glyph="→" onPressIn={() => { setArrowHeld(true); move("right"); }} onPressOut={() => setArrowHeld(false)} active={active}/>
        </View>
      </View>
      {s.hops < 3 && <View testID="crab-hint" pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
        style={{ position: "absolute", bottom: 12, left: 10, right: ARROWS_RIGHT, alignItems: "flex-start" }}>
        <View style={{ backgroundColor: "#102F39CC", padding: 8, borderRadius: 12 }}>
          <Copy maxFontSizeMultiplier={HUD_TEXT_MAX} style={{ color: "#FFF4C7", fontSize: 13, lineHeight: 18 }}>Tap to hop · swipe to steer</Copy>
        </View>
      </View>}
      {s.level === "endless" && <View style={{ position: "absolute", left: 10, bottom: 48 }}><Button quiet compact maxFontSizeMultiplier={HUD_TEXT_MAX} disabled={!active} onPress={() => dispatch({ type: "finish" })}>Finish crossing</Button></View>}

    </View>;
}

function OverlayArrow({ label, glyph, onPressIn, onPressOut, active }: { label: string; glyph: string; onPressIn: () => void; onPressOut: () => void; active: boolean }) {
  return <PressableScale accessibilityRole="button" accessibilityLabel={label} disabled={!active} onPressIn={onPressIn} onPressOut={onPressOut} style={{ width: 44, height: 44, borderRadius: 13, justifyContent: "center", alignItems: "center", backgroundColor: "#102F39B8", borderWidth: 1, borderColor: "#DDF3D2A8" }}><Text maxFontSizeMultiplier={1} style={{ color: "#FFF7D9", fontSize: 27, fontWeight: "900" }}>{glyph}</Text></PressableScale>;
}
