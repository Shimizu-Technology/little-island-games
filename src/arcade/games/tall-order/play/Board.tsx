/**
 * Tall Order's stand-in board: plain views over the real engine, until the 3D beach comes (`order p1.09`). It draws the
 * order card, the falling fruit, the tray and its bending tower with each order's ribbon, and the missed fruit in the
 * sand, under the engine's climbing camera. The tower's bend is the engine's; only the settle's bounce is drawing. A
 * finger, a mouse or a pen drags the tray; only its sideways position counts. On the web the arrow keys (and A and D)
 * move it too, and Escape pauses. The round runs on the arcade's shared loop, so pausing, a sheet or leaving the app
 * stops it exactly where it is. Coming back, and after the screen changes size (an iPad turned), the engine holds the
 * round until a tap, then counts 3, 2, 1. Nothing of a round is saved.
 */
import React, { useEffect, useMemo, useRef } from 'react';
import { Platform, Text, View, type GestureResponderEvent } from 'react-native';
import { useArcadeLoop } from '../../../loop';
import type { ArcadeResult } from '../../../types';
import { cameraBottom } from '../order/camera';
import { createOrder, orderReduce, orderResult, orderStep, type OrderInput, type OrderState } from '../order/engine';
import type { FruitKind, OrderLevel } from '../order/levels';
import { bottomAt } from '../order/plan';
import { pieceOffsets, settleBounce } from '../order/tower';
import { ENVELOPE_WIDTH } from '../three/view';
import { COUNT_TICKS, FRUIT_SIZE, HELPER_TRAY_WIDTH, STEP_HEIGHT, TRAY_WIDTH } from '../order/tuning';
import { heldDirection, orderKeyAction } from './keys';
import { touchInput, type OrderField, type TouchKind } from './touch';

export const FRUIT_COLOURS: Record<FruitKind, string> = {
  mango: '#F29B30', banana: '#F2D33A', papaya: '#E8643C', starfruit: '#C9D94A', breadfruit: '#6FA94C', lime: '#3E8E41',
};
export const FRUIT_NAMES: Record<FruitKind, string> = {
  mango: 'mango', banana: 'banana', papaya: 'papaya', starfruit: 'starfruit', breadfruit: 'breadfruit', lime: 'lime',
};
export const TAP_TO_CONTINUE = 'Tap to continue';
/** The number the 3, 2, 1 count shows, or null when it isn't counting. */
export const countShown = (s: Pick<OrderState, 'hold' | 'count'>) => (s.hold === 'count' && s.count > 0 ? Math.ceil((s.count * 3) / COUNT_TICKS) : null);

/** Room for the order card above the playfield, and below the tray's line for the sand. */
const CARD_ROOM = 78;
const SAND_SHARE = 0.1;
/** The play envelope is 0.52 H wide; a narrow board scales down to keep it whole. */
const ENVELOPE = ENVELOPE_WIDTH;

/** The stand-in board's framing: the playfield's height, where its top and the tray's line sit, and its middle. */
export function orderBoardFrame(width: number, height: number, top = 0) {
  const h = Math.max(1, Math.min((height - top - CARD_ROOM) / (1 + SAND_SHARE), (width - 16) / ENVELOPE));
  const fieldTop = top + CARD_ROOM;
  return { h, fieldTop, line: fieldTop + h, middle: width / 2 };
}

const TICK: OrderInput = { type: 'tick' };

export type OrderBoardProps = {
  level: OrderLevel | 'endless';
  seed: number;
  helper: boolean;
  active: boolean;
  width: number;
  height: number;
  overlayTop?: number;
  onResult: (result: ArcadeResult, helped?: boolean) => void;
  onEnd?: (fixed: { result: ArcadeResult; helped: boolean }) => void;
  /** The shared screen's Pause, for Escape on the web. */
  onPause?: () => void;
};

export function OrderBoard({ level, seed, helper, active, width, height, overlayTop = 0, onResult, onEnd, onPause }: OrderBoardProps) {
  const initial = useMemo(() => createOrder(level, seed, helper), [level, seed]); // eslint-disable-line react-hooks/exhaustive-deps
  const { snapshot: s, dispatch, state } = useArcadeLoop<OrderState, OrderInput>({ initial, step: orderStep, reduce: orderReduce, input: TICK, active, measureBudget: false });
  const frame = orderBoardFrame(width, height, overlayTop), field: OrderField = { h: frame.h, middle: frame.middle };
  const reported = useRef(false);

  useEffect(() => {
    if (active && state.current.helper !== helper) dispatch({ type: 'helper', on: helper });
  }, [active, helper, dispatch, state]);
  // The steering keys held down on the web, last pressed last. Only a key pressed while the round plays goes in, and a
  // hold empties it, so a key from before a pause, or one pressed while it waits for the tap or counts, never steers:
  // when the count ends it is empty, and only a key pressed after the count moves the tray.
  const held = useRef<('left' | 'right')[]>([]);
  // While the round is paused, covered or in the background, the loop stands still and drops every touch, a lift or a
  // cancel included. So whenever it plays again, the engine's own pause lets go of the tray and the keys, and the round
  // waits for a tap, then counts 3, 2, 1: no finger or key from before steers, only a new one after the count.
  const was = useRef(active);
  useEffect(() => {
    if (active && !was.current) { held.current.length = 0; dispatch({ type: 'pause' }); dispatch({ type: 'resume' }); }
    was.current = active;
  }, [active, dispatch]);
  // Any change of size mid-round (an iPad turned) holds the round the same way. A phone stays upright, so it never does.
  const size = useRef({ width, height });
  useEffect(() => {
    if (size.current.width === width && size.current.height === height) return;
    size.current = { width, height };
    const now = state.current;
    if (now.phase === 'play' && now.tick > 0) { held.current.length = 0; dispatch({ type: 'pause' }); dispatch({ type: 'resume' }); }
  }, [width, height, dispatch, state]);
  // The web's keys, only while the round plays: arrows (and A and D) steer, Space and Enter tap, Escape pauses. A held
  // key's repeats change nothing. When the window loses focus or the page is hidden, no key-up will come, so every key
  // lets go then.
  const pauseRef = useRef(onPause);
  useEffect(() => { pauseRef.current = onPause; }, [onPause]);
  useEffect(() => {
    if (Platform.OS !== 'web' || !active || typeof window === 'undefined') return;
    const keys = held.current;
    let escape = false;
    const steer = () => dispatch({ type: 'keys', dir: heldDirection(keys) });
    // Held by Pause, nothing steers: any key pressed now waits for its next press after the count.
    const playing = () => {
      if (state.current.hold === 'none') return true;
      keys.length = 0;
      return false;
    };
    const down = (e: KeyboardEvent) => {
      const action = orderKeyAction(e);
      if (!action) return;
      e.preventDefault();
      if (action === 'pause') { escape = true; return; }
      if (e.repeat) return;
      if (action === 'tap') { dispatch({ type: 'tap' }); return; }
      if (playing() && !keys.includes(action)) { keys.push(action); steer(); }
    };
    const up = (e: KeyboardEvent) => {
      const action = orderKeyAction({ key: e.key, code: e.code });
      if (action === 'pause') { if (escape && orderKeyAction(e)) { e.preventDefault(); pauseRef.current?.(); } escape = false; return; }
      if (action !== 'left' && action !== 'right') return;
      const i = keys.indexOf(action);
      if (i >= 0) { keys.splice(i, 1); if (playing()) steer(); }
    };
    const release = () => {
      escape = false;
      keys.length = 0;
      dispatch({ type: 'keys', dir: 0 });
      dispatch({ type: 'cancel' });
    };
    const hidden = () => { if (typeof document !== 'undefined' && document.hidden) release(); };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', release);
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', hidden);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', release);
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', hidden);
      keys.length = 0;
    };
  }, [active, dispatch, state]);
  useEffect(() => {
    const result = orderResult(s);
    if (result) onEnd?.({ result, helped: result.helped });
  }, [s, onEnd]);
  useEffect(() => {
    const result = orderResult(s);
    if (!result || !active || reported.current) return;
    // The celebration plays for a short beat, then the result shows.
    const timer = setTimeout(() => {
      if (reported.current) return;
      reported.current = true;
      onResult(result, result.helped);
    }, result.cleared ? 1500 : 0);
    return () => clearTimeout(timer);
  }, [s, active, onResult]);

  const feed = (kind: TouchKind, e: GestureResponderEvent) => {
    const touches = e.nativeEvent.changedTouches?.length ? e.nativeEvent.changedTouches : [e.nativeEvent];
    for (const t of touches) dispatch(touchInput(field, kind, t.identifier === undefined ? undefined : Number(t.identifier), t.locationX));
  };
  // The system took the touch: the steering finger lets go.
  const lift = () => { dispatch({ type: 'cancel' }); };

  const cam = cameraBottom(s.camera, s.height, s.tick, s.tune.easeTicks), px = (x: number) => frame.middle + x * frame.h, py = (y: number) => frame.line - (y - cam) * frame.h;
  const fruit = FRUIT_SIZE * frame.h, need = s.card.need, trayWidth = s.helper ? HELPER_TRAY_WIDTH : TRAY_WIDTH, count = countShown(s);
  // Each kept piece stands at its bent place; below them the tower stands straight on the tray. The top fruit bounces as it settles.
  const bent = pieceOffsets(s.bend, s.tick, s.tray.x), straight = s.height - bent.length, bounce = settleBounce(s.bend, s.tick);
  const towerX = (i: number) => s.tray.x + (i >= straight ? bent[i - straight] : 0);
  const below = s.height - s.tower.length, shownTower = s.tower.map((kind, k) => ({ kind, i: below + k, y: (below + k + 1) * STEP_HEIGHT - FRUIT_SIZE / 2 + (below + k === s.height - 1 ? bounce : 0) })).filter(f => f.y >= cam - 0.2 && f.y <= cam + 1.05);
  const ended = s.phase !== 'play';
  return (
    <View testID="order-board" style={{ width, height, overflow: 'hidden', backgroundColor: '#BFE6F2' }}
      onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true}
      onResponderGrant={e => feed('down', e)} onResponderStart={e => feed('down', e)} onResponderMove={e => feed('move', e)}
      onResponderRelease={e => feed('up', e)} onResponderEnd={e => feed('up', e)} onResponderTerminate={lift} onResponderTerminationRequest={() => false}
      accessible accessibilityLabel={`Tall Order. Catch ${need} ${FRUIT_NAMES[s.card.kind]}. ${s.card.got} caught. Score ${s.score}.`}
      onAccessibilityTap={() => dispatch({ type: 'tap' })}>
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width, height }}>
        <View style={{ position: 'absolute', left: 0, right: 0, top: frame.line, bottom: 0, backgroundColor: '#EBD7A3' }}/>
        <View style={{ position: 'absolute', top: frame.fieldTop, height: frame.h, left: px(-ENVELOPE / 2), width: ENVELOPE * frame.h, borderLeftWidth: 1, borderRightWidth: 1, borderColor: '#FFFFFF66' }}/>
        {s.sand.map((f, i) => <Fruit key={`sand-${i}`} kind={f.kind} size={fruit * 0.8} x={px(f.x)} y={frame.line + frame.h * SAND_SHARE * 0.5}/>)}
        {shownTower.map(f => <Fruit key={`tower-${f.i}`} kind={f.kind} size={fruit} x={px(towerX(f.i))} y={py(f.y)}/>)}
        {s.ribbons.filter(r => r * STEP_HEIGHT >= cam && r * STEP_HEIGHT <= cam + 1).map(r => <View key={`ribbon-${r}`} testID="order-ribbon" style={{ position: 'absolute', left: px(towerX(r - 1)) - fruit * 0.6, width: fruit * 1.2, top: py(r * STEP_HEIGHT) - 3, height: 6, borderRadius: 3, backgroundColor: '#3C8D3A' }}/>)}
        <View testID="order-tray" style={{ position: 'absolute', left: px(s.tray.x - trayWidth / 2), width: trayWidth * frame.h, top: py(0), height: Math.max(6, 0.03 * frame.h), borderRadius: 4, backgroundColor: '#9A6B3C' }}/>
        {s.fruit.map(f => {
          const bottom = bottomAt(f.from, f.at, s.tick, f.fall);
          return bottom <= cam + 1 ? <Fruit key={`fall-${f.n}`} kind={f.kind} size={fruit} x={px(f.x)} y={py(bottom + FRUIT_SIZE / 2)}/> : null;
        })}
        <View style={{ position: 'absolute', left: 0, right: 0, top: overlayTop, height: frame.fieldTop - overlayTop, backgroundColor: '#BFE6F2' }}/>
        <View testID="order-card" style={{ position: 'absolute', top: overlayTop + 6, alignSelf: 'center', left: Math.max(8, frame.middle - 130), width: Math.min(260, width - 16), height: CARD_ROOM - 12, borderRadius: 14, backgroundColor: '#FFF8E4', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, gap: 8 }}>
          <Text style={{ fontSize: 13, color: '#24414A' }}>Rio</Text>
          <Fruit kind={s.card.kind} size={36}/>
          <Text style={{ fontSize: 18, color: '#24414A' }}>{`${s.card.got}/${need}`}</Text>
          <Text style={{ fontSize: 13, color: '#24414A', marginLeft: 'auto' }}>{`${s.score}`}</Text>
        </View>
        {s.hold === 'tap' && !ended ? <View testID="order-tap" style={{ position: 'absolute', left: 0, right: 0, top: frame.fieldTop + frame.h * 0.35, alignItems: 'center' }}><Text style={{ fontSize: 24, color: '#24414A' }}>{TAP_TO_CONTINUE}</Text></View> : null}
        {count !== null && !ended ? <View testID="order-count" accessibilityLiveRegion="polite" accessibilityLabel={`${count}`} style={{ position: 'absolute', left: 0, right: 0, top: frame.fieldTop + frame.h * 0.3, alignItems: 'center' }}><Text maxFontSizeMultiplier={1.2} style={{ fontSize: 64, fontWeight: '900', color: '#24414A' }}>{count}</Text></View> : null}
        {ended ? <View testID="order-picnic" style={{ position: 'absolute', left: 0, right: 0, top: frame.fieldTop + frame.h * 0.3, alignItems: 'center' }}><Text style={{ fontSize: 28, color: '#24414A' }}>Picnic time!</Text></View> : null}
      </View>
      {s.level === 'endless' && !ended ? <View testID="order-finish" accessible accessibilityRole="button" accessibilityLabel="Finish" onStartShouldSetResponder={() => true} onResponderRelease={() => dispatch({ type: 'finish' })}
        style={{ position: 'absolute', right: 10, top: frame.fieldTop + 8, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12, backgroundColor: '#FFF8E4' }}><Text style={{ color: '#24414A' }}>Finish</Text></View> : null}
    </View>
  );
}

/** One fruit, drawn as a coloured round with its middle at (x, y) in points. */
function Fruit({ kind, size, x, y }: { kind: FruitKind; size: number; x?: number; y?: number }) {
  const at = x === undefined || y === undefined ? {} : { position: 'absolute' as const, left: x - size / 2, top: y - size / 2 };
  return <View style={{ ...at, width: size, height: size, borderRadius: size / 2, backgroundColor: FRUIT_COLOURS[kind], borderWidth: 2, borderColor: '#24414A' }}/>;
}
