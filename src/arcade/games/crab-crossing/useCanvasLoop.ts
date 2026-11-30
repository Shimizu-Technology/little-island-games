/* eslint-disable react-hooks/immutability -- Reanimated SharedValue handles are explicitly mutable on the UI runtime; these writes do not mutate React state. */
import { useCallback, useEffect, useState } from 'react';
import { runOnJS, runOnUI, useFrameCallback, useSharedValue } from 'react-native-reanimated';
import { advanceCrabFrame, crabInput, createCrabRuntime, type CrabCue } from './presentation';
import { crabSwipe, type CrabTouch } from './touch';
import type { CrabInput, CrabState } from './engine';

export function crabHudChanged(a: CrabState, b: CrabState) {
  'worklet';
  return a.phase !== b.phase || a.crossed !== b.crossed || a.cursor !== b.cursor || a.bumps !== b.bumps ||
    a.lives.hit !== b.lives.hit || a.lives.hearts !== b.lives.hearts || a.helper !== b.helper || (a.hops < 3 && b.hops >= 3);
}
export function useCrabCanvasLoop(initial: CrabState, active: boolean, helper: boolean, reduced: boolean, onCues: (cues: CrabCue[]) => void) {
  const runtime = useSharedValue(createCrabRuntime(initial)), frameTick = useSharedValue(0);
  const enabled = useSharedValue(active), reduce = useSharedValue(reduced);
  const touch = useSharedValue<CrabTouch>({ id: -1, x: 0, y: 0, time: 0, consumed: false });
  const [snapshot, setSnapshot] = useState(initial);
  const publish = useCallback((s: CrabState, cues: CrabCue[], hud: boolean) => {
    if (hud) setSnapshot(s);
    if (cues.length) onCues(cues);
  }, [onCues]);
  const dispatchUi = useCallback((input: CrabInput) => {
    'worklet';
    if (!enabled.value) return;
    const before = runtime.value.state;
    runtime.modify(r => {
      'worklet';
      r.cues = []; crabInput(r, input, reduce.value); return r;
    });
    const next = runtime.value;
    if (next.cues.length || crabHudChanged(before, next.state)) runOnJS(publish)(next.state, next.cues, crabHudChanged(before, next.state));
    frameTick.value++;
  }, [enabled, runtime, reduce, publish, frameTick]);
  const dispatch = useCallback((input: CrabInput) => { runOnUI(dispatchUi)(input); }, [dispatchUi]);
  const down = useCallback((id: number, x: number, y: number, time: number) => {
    'worklet';
    if (!enabled.value || touch.value.id !== -1) return;
    touch.value = { id, x, y, time, consumed: false };
    runtime.modify(r => { 'worklet'; r.pressed = true; return r; });
    frameTick.value++;
  }, [enabled, touch, runtime, frameTick]);
  const drag = useCallback((id: number, x: number, y: number, time: number) => {
    'worklet';
    const t = touch.value;
    if (!enabled.value || t.id !== id || t.consumed) return;
    const direction = crabSwipe(x - t.x, y - t.y, time - t.time);
    if (!direction) return;
    touch.value = { ...t, consumed: true };
    runtime.modify(r => { 'worklet'; r.pressed = false; return r; });
    dispatchUi({ type: 'hop', direction });
  }, [enabled, touch, runtime, dispatchUi]);
  const release = useCallback((id: number, cancelled: boolean) => {
    'worklet';
    const t = touch.value;
    if (id !== -1 && t.id !== id) return;
    touch.value = { ...t, id: -1 };
    runtime.modify(r => { 'worklet'; r.pressed = false; return r; });
    if (t.id !== -1 && !cancelled && !t.consumed) dispatchUi({ type: 'hop', direction: 'up' });
    frameTick.value++;
  }, [touch, runtime, dispatchUi, frameTick]);
  const frame = useFrameCallback(info => {
    'worklet';
    if (!enabled.value) return;
    const dt = (info.timeSincePreviousFrame ?? 0) / 1000, before = runtime.value.state;
    runtime.modify(r => {
      'worklet';
      r.cues = []; return advanceCrabFrame(r, dt, reduce.value);
    });
    const next = runtime.value, hud = crabHudChanged(before, next.state);
    if (hud || next.cues.length) runOnJS(publish)(next.state, next.cues, hud);
    frameTick.value = info.timestamp;
  }, false);
  useEffect(() => {
    enabled.value = active;
    // Guard also lets static Node renderers omit the clock handle.
    frame?.setActive(active);
    if (!active && touch.value.id !== -1) runOnUI(release)(-1, true);
    return () => { enabled.value = false; frame?.setActive(false); };
  }, [active, enabled, frame, release, touch]);
  useEffect(() => { reduce.value = reduced; }, [reduce, reduced]);
  useEffect(() => { if (active && runtime.value.state.helper !== helper) dispatch({ type: 'helper', value: helper }); }, [active, runtime, helper, dispatch]);
  return { runtime, frameTick, snapshot, dispatch, down, drag, release };
}
