/**
 * Tall Order's stand-in board: plain views over the real engine, until the 3D beach comes (`order p1.09`). It draws the
 * order card, the falling fruit, the tray and its bending tower with each order's ribbon, and the missed fruit in the
 * sand, under the engine's climbing camera. The tower's bend is the engine's; only the settle's bounce is drawing. A
 * finger, a mouse or a pen drags the tray; only its sideways position counts. The round runs on the arcade's shared
 * loop, so pausing, a sheet or leaving the app stops it exactly where it is. Nothing of a round is saved.
 *
 * Everything is placed by the view seam (framing.ts): the playfield, the card, Finish and the sand, which reaches the
 * screen's edges. A touch that starts on Back, Pause or Finish works the control and never steers.
 */
import React, { useEffect, useMemo, useRef } from 'react';
import { Text, useWindowDimensions, View, type GestureResponderEvent } from 'react-native';
import { useArcadeLoop } from '../../../loop';
import type { ArcadeResult } from '../../../types';
import { cameraBottom } from '../order/camera';
import { createOrder, orderReduce, orderResult, orderStep, type OrderInput, type OrderState } from '../order/engine';
import type { FruitKind, OrderLevel } from '../order/levels';
import { bottomAt } from '../order/plan';
import { pieceOffsets, settleBounce } from '../order/tower';
import { ENVELOPE_WIDTH } from '../three/view';
import { FALL_SPEED, FRUIT_SIZE, STEP_HEIGHT, TRAY_WIDTH } from '../order/tuning';
import { CARD, controls, fruitShown, inside, orderFraming, type Insets, type OrderFraming } from './framing';
import { touchInput, type OrderField, type TouchKind } from './touch';

export const FRUIT_COLOURS: Record<FruitKind, string> = {
  mango: '#F29B30', banana: '#F2D33A', papaya: '#E8643C', starfruit: '#C9D94A', breadfruit: '#6FA94C', lime: '#3E8E41',
};
export const FRUIT_NAMES: Record<FruitKind, string> = {
  mango: 'mango', banana: 'banana', papaya: 'papaya', starfruit: 'starfruit', breadfruit: 'breadfruit', lime: 'lime',
};

/** The play envelope is 0.52 H wide; a narrow board scales down to keep it whole (framing.ts). */
const ENVELOPE = ENVELOPE_WIDTH;

const TICK: OrderInput = { type: 'tick' };

export type OrderBoardProps = {
  level: OrderLevel | 'endless';
  seed: number;
  helper: boolean;
  active: boolean;
  width: number;
  height: number;
  overlayTop?: number;
  /** The screen's safe areas, given while the round draws edge to edge (the play entry's `edgeToEdge`). */
  overlayInsets?: Partial<Insets>;
  onResult: (result: ArcadeResult, helped?: boolean) => void;
  onEnd?: (fixed: { result: ArcadeResult; helped: boolean }) => void;
};

type Touch = { identifier?: number | string; locationX: number; locationY: number; pageX?: number; pageY?: number };

export function OrderBoard({ level, seed, helper, active, width, height, overlayTop, overlayInsets, onResult, onEnd }: OrderBoardProps) {
  const initial = useMemo(() => createOrder(level, seed, helper), [level, seed]); // eslint-disable-line react-hooks/exhaustive-deps
  const { snapshot: s, dispatch, state } = useArcadeLoop<OrderState, OrderInput>({ initial, step: orderStep, reduce: orderReduce, input: TICK, active, measureBudget: false });
  const { fontScale } = useWindowDimensions();
  const { top = 0, bottom = 0, left = 0, right = 0 } = overlayInsets ?? {};
  const frame = useMemo(() => orderFraming(width, height, { top, bottom, left, right }, fontScale ?? 1, level === 'endless', overlayTop), [width, height, top, bottom, left, right, fontScale, level, overlayTop]);
  const field: OrderField = { h: frame.H, middle: frame.middle };
  const reported = useRef(false);
  // Where the board sits on the page: a touch's page point less this is its point on the board, whatever view it started on.
  const origin = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (active && state.current.helper !== helper) dispatch({ type: 'helper', on: helper });
  }, [active, helper, dispatch, state]);
  // While the round is paused, covered or in the background, the loop drops every touch, a lift or a cancel included.
  // So whenever it plays again, no finger from before steers: only a new touch takes the tray.
  useEffect(() => {
    if (active) dispatch({ type: 'cancel' });
  }, [active, dispatch]);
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

  const touchesOf = (e: GestureResponderEvent): Touch[] => (e.nativeEvent.changedTouches?.length ? e.nativeEvent.changedTouches : [e.nativeEvent]) as Touch[];
  /** A touch's point on the board. */
  const pointOf = (t: Touch) => {
    const o = origin.current;
    return o && Number.isFinite(t.pageX) && Number.isFinite(t.pageY) ? { x: (t.pageX as number) - o.x, y: (t.pageY as number) - o.y } : { x: t.locationX, y: t.locationY };
  };
  /** A touch that starts on Back, Pause or Finish works that control and never steers. */
  const onControl = (t: Touch) => { const p = pointOf(t); return controls(frame).some(b => inside(b, p.x, p.y)); };
  const feed = (kind: TouchKind, e: GestureResponderEvent) => {
    for (const t of touchesOf(e)) {
      if (kind === 'down' && onControl(t)) continue;
      dispatch(touchInput(field, kind, t.identifier === undefined ? undefined : Number(t.identifier), pointOf(t).x));
    }
  };
  const grant = (e: GestureResponderEvent) => {
    // The touch that makes the board the responder starts on the board itself, so its location is the board's own.
    const t = touchesOf(e)[0];
    if (t && Number.isFinite(t.pageX) && Number.isFinite(t.pageY)) origin.current = { x: (t.pageX as number) - t.locationX, y: (t.pageY as number) - t.locationY };
    feed('down', e);
  };
  // The system took the touch: the steering finger lets go.
  const lift = () => { dispatch({ type: 'cancel' }); };
  // While a finger steers, a touch that starts on a control still works it: the board lets that control have the touch.
  const letGo = (e: GestureResponderEvent) => touchesOf(e).some(onControl);
  const finish = () => dispatch({ type: 'finish' });
  // The surface never claims a touch that started on a control.
  const claim = (e: GestureResponderEvent) => !touchesOf(e).some(onControl);

  const cam = cameraBottom(s.camera, s.height, s.tick), px = (x: number) => frame.middle + x * frame.H, py = (y: number) => frame.line - (y - cam) * frame.H;
  const fruit = frame.fruit, need = s.card.need, sandTop = frame.line, sandDepth = Math.max(0, height - frame.line);
  // Each kept piece stands at its bent place; below them the tower stands straight on the tray. The top fruit bounces as it settles.
  const bent = pieceOffsets(s.bend, s.tick, s.tray.x), straight = s.height - bent.length, bounce = settleBounce(s.bend, s.tick);
  const towerX = (i: number) => s.tray.x + (i >= straight ? bent[i - straight] : 0);
  const below = s.height - s.tower.length, shownTower = s.tower.map((kind, k) => ({ kind, i: below + k, y: (below + k + 1) * STEP_HEIGHT - FRUIT_SIZE / 2 + (below + k === s.height - 1 ? bounce : 0) })).filter(f => f.y >= cam - 0.2 && f.y <= cam + 1.05);
  const ended = s.phase !== 'play';
  return (
    <View testID="order-stage" style={{ width, height, overflow: 'hidden', backgroundColor: '#BFE6F2' }}>
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width, height }}>
        {/* The sand reaches the screen's edges, below the tray's line. */}
        <View testID="order-sand" style={{ position: 'absolute', left: 0, right: 0, top: sandTop, height: sandDepth, backgroundColor: '#EBD7A3' }}/>
        <View style={{ position: 'absolute', top: frame.fieldTop, height: frame.H, left: px(-ENVELOPE / 2), width: ENVELOPE * frame.H, borderLeftWidth: 1, borderRightWidth: 1, borderColor: '#FFFFFF66' }}/>
        {s.sand.map((f, i) => <Fruit key={`sand-${i}`} kind={f.kind} size={fruit * 0.8} x={px(f.x)} y={frame.line + Math.min(sandDepth / 2, frame.H * 0.03)}/>)}
        {shownTower.map(f => <Fruit key={`tower-${f.i}`} kind={f.kind} size={fruit} x={px(towerX(f.i))} y={py(f.y)}/>)}
        {s.ribbons.filter(r => r * STEP_HEIGHT >= cam && r * STEP_HEIGHT <= cam + 1).map(r => <View key={`ribbon-${r}`} testID="order-ribbon" style={{ position: 'absolute', left: px(towerX(r - 1)) - fruit * 0.6, width: fruit * 1.2, top: py(r * STEP_HEIGHT) - 3, height: 6, borderRadius: 3, backgroundColor: '#3C8D3A' }}/>)}
        <View testID="order-tray" style={{ position: 'absolute', left: px(s.tray.x - TRAY_WIDTH / 2), width: TRAY_WIDTH * frame.H, top: py(0), height: Math.max(6, 0.03 * frame.H), borderRadius: 4, backgroundColor: '#9A6B3C' }}/>
        {/* Once the camera climbs, the tray's shadow on the playfield's bottom shows where the tray is. */}
        {cam > 0 ? <View testID="order-shadow" style={{ position: 'absolute', left: px(s.tray.x - TRAY_WIDTH / 2), width: TRAY_WIDTH * frame.H, top: frame.line - 3, height: 6, borderRadius: 3, backgroundColor: '#24414A44' }}/> : null}
        {/* Falling fruit are drawn only below the playfield's top edge, so they slide in through it, even during an ease. */}
        <View testID="order-window" style={{ position: 'absolute', left: 0, right: 0, top: frame.fieldTop, bottom: 0, overflow: 'hidden' }}>
          {s.fruit.map(f => {
            const bottom = bottomAt(f.from, f.at, s.tick, FALL_SPEED);
            return fruitShown(frame, f.x, bottom, cam) ? <Fruit key={`fall-${f.n}`} kind={f.kind} size={fruit} x={px(f.x)} y={py(bottom + FRUIT_SIZE / 2) - frame.fieldTop}/> : null;
          })}
        </View>
        <OrderCard frame={frame} kind={s.card.kind} got={s.card.got} need={need} score={s.score}/>
        {ended ? <View testID="order-picnic" style={{ position: 'absolute', left: 0, right: 0, top: frame.fieldTop + frame.H * 0.3, alignItems: 'center' }}><Text style={{ fontSize: 28, color: '#24414A' }}>Picnic time!</Text></View> : null}
      </View>
      {/* The steering surface lies under the controls, never around them: a touch that starts on Finish is Finish's
          alone, so a wiggle while it is pressed never passes the touch to the surface or steers. */}
      <View testID="order-board" style={{ position: 'absolute', left: 0, top: 0, width, height }}
        onStartShouldSetResponder={claim} onMoveShouldSetResponder={claim}
        onResponderGrant={grant} onResponderStart={e => feed('down', e)} onResponderMove={e => feed('move', e)}
        onResponderRelease={e => feed('up', e)} onResponderEnd={e => feed('up', e)} onResponderTerminate={lift} onResponderTerminationRequest={letGo}
        accessible accessibilityLabel={`Tall Order. Catch ${need} ${FRUIT_NAMES[s.card.kind]}. ${s.card.got} caught. Score ${s.score}.`}/>
      {frame.finish && !ended ? <View testID="order-finish" accessible accessibilityRole="button" accessibilityLabel="Finish" onStartShouldSetResponder={() => true} onResponderTerminationRequest={() => false} onResponderRelease={finish} onAccessibilityTap={finish}
        style={{ position: 'absolute', left: frame.finish.x0, top: frame.finish.y0, width: frame.finish.x1 - frame.finish.x0, height: frame.finish.y1 - frame.finish.y0, alignItems: 'center', justifyContent: 'center', borderRadius: 12, borderWidth: 2, borderColor: '#E8D8BE', backgroundColor: '#FFF8E4' }}>
        <Text maxFontSizeMultiplier={frame.finishText} style={{ fontSize: 15, color: '#24414A' }}>Finish</Text></View> : null}
    </View>
  );
}

/**
 * The order card, where the view seam places it: Rio's picture, the kind's picture with its count on it, and the score
 * under them. The pictures keep their size at every text size; only the numbers grow, up to 2x.
 */
function OrderCard({ frame, kind, got, need, score }: { frame: OrderFraming; kind: FruitKind; got: number; need: number; score: number }) {
  const c = frame.card;
  return (
    // Hidden from screen readers: the board's own label carries the order. Only the card is hidden, so a live region
    // beside it (the order count) is still heard.
    <View testID="order-card" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', left: c.x0, top: c.y0, width: c.x1 - c.x0, height: c.y1 - c.y0, borderRadius: 14, backgroundColor: '#FFF8E4', paddingHorizontal: CARD.pad, paddingTop: CARD.pad }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: CARD.gap, height: CARD.picture }}>
        <View testID="order-card-rio" style={{ width: CARD.rio, height: CARD.rio, borderRadius: CARD.rio / 2, backgroundColor: '#6B7B86', alignItems: 'center', justifyContent: 'center' }}>
          <Text maxFontSizeMultiplier={1} style={{ fontSize: 11, color: '#FFFDF8' }}>Rio</Text>
        </View>
        <View testID="order-card-picture" style={{ width: CARD.picture, height: CARD.picture, alignItems: 'center', justifyContent: 'center' }}>
          <Fruit kind={kind} size={CARD.picture}/>
          <Text maxFontSizeMultiplier={CARD.textMax} style={{ position: 'absolute', fontSize: 13, color: '#24414A' }}>{`${got}/${need}`}</Text>
        </View>
      </View>
      <Text maxFontSizeMultiplier={CARD.textMax} style={{ marginTop: CARD.below, fontSize: 12, lineHeight: CARD.scoreLine, color: '#24414A' }}>{`${score}`}</Text>
    </View>
  );
}

/** One fruit, drawn as a coloured round with its middle at (x, y) in points. */
function Fruit({ kind, size, x, y }: { kind: FruitKind; size: number; x?: number; y?: number }) {
  const at = x === undefined || y === undefined ? {} : { position: 'absolute' as const, left: x - size / 2, top: y - size / 2 };
  return <View style={{ ...at, width: size, height: size, borderRadius: size / 2, backgroundColor: FRUIT_COLOURS[kind], borderWidth: 2, borderColor: '#24414A' }}/>;
}
