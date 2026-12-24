/**
 * Tall Order's "Show me" picture: one of the lessons in play/lesson.ts, a real round played by its scripted drags, drawn
 * on the 3D beach the round itself draws on (Beach.tsx, the child's own Islander with the chosen tray), with Rio's card,
 * a catch's "+1", a bounce's "−2" and the finger sliding the tray. It lays out with the round's own view seam
 * (lessonLayout.ts). It runs on the arcade's shared loop, so a sheet that closes or an app in the background stops it.
 * Each showing plays the lesson's clips in turn, rests on its last moment, then starts again with a new round. With
 * Reduce Motion it is one still frame of the real run.
 *
 * It reads no save and writes none: no result, no stars, no tray choice. It makes no sounds of its own.
 */
import React, { useMemo, useState, type MutableRefObject } from 'react';
import { Text, useWindowDimensions, View } from 'react-native';
import { useReducedMotion } from '../../../../components/motion';
import { useArcadeLoop } from '../../../loop';
import { lessonThumbScale, TALL_LESSON } from '../../../lessonBox';
import type { OutfitId } from '../../../progress';
import type { ArcadeLevel } from '../../../types';
import { useLessonBox } from '../../../useLessonBox';
import { cameraBottom, catchLine } from '../order/camera';
import type { OrderState } from '../order/engine';
import { bounceShown } from '../order/free';
import { cardParts } from '../order/orders';
import { FRUIT_SIZE, TICKS_PER_SECOND } from '../order/tuning';
import { plusPop, PLUS_TEXT } from '../three/feel';
import { OrderBeach } from './Beach';
import { BOUNCE_TEXT, OrderCard } from './Board';
import { lessonAt, lessonFor, lessonLength, OrderLessonRound, type OrderLessonScript } from './lesson';
import { lessonThumb, orderLessonFraming } from './lessonLayout';
import { rioPose } from './Rio';

/** The finished lesson rests on its last moment for this many seconds before it starts again. */
export const LESSON_REST = 1.2;

/** One showing: its real round, how far along what the lesson shows it is (ticks), and Rio's last cheer. */
export type Showing = {
  readonly round: OrderLessonRound;
  readonly shown: number;
  readonly carry: number;
  readonly rest: number;
  readonly cheer: { readonly orders: number; readonly at: number };
};
export const startShowing = (script: OrderLessonScript): Showing => ({ round: new OrderLessonRound(script), shown: 0, carry: 0, rest: 0, cheer: { orders: 0, at: -1 } });

/** Rio cheers on the card from the tick an order is finished, as in a round. */
const cheered = (cheer: Showing['cheer'], s: OrderState) => (s.orders === cheer.orders ? cheer : { orders: s.orders, at: s.orders > cheer.orders ? s.tick : -1 });

/** `dt` seconds of the lesson: on through its clips, then its rest, then a new showing. */
export function showingStep(sh: Showing, dt: number): Showing {
  const script = sh.round.script, length = lessonLength(script);
  if (sh.shown >= length) return sh.rest + dt >= LESSON_REST ? startShowing(script) : { ...sh, rest: sh.rest + dt };
  const total = sh.carry + dt * TICKS_PER_SECOND, n = Math.floor(total + 1e-7), shown = Math.min(length, sh.shown + n);
  sh.round.seek(lessonAt(script, shown).tick);
  return { ...sh, shown, carry: total - n, cheer: cheered(sh.cheer, sh.round.state) };
}

/** The Reduce Motion still: the real run up to the script's still tick. */
export function stillShowing(script: OrderLessonScript): Showing {
  const round = new OrderLessonRound(script);
  let cheer = { orders: 0, at: -1 };
  while (round.tick < script.still && round.state.phase === 'play') { round.seek(round.tick + 1); cheer = cheered(cheer, round.state); }
  return { round, shown: lessonLength(script), carry: 0, rest: 0, cheer };
}

const keep = (sh: Showing) => sh;
const CHIP = { fontSize: 22, fontWeight: '900' as const, backgroundColor: '#FFF8E4', borderRadius: 10, paddingHorizontal: 6, overflow: 'hidden' as const };

export function OrderShowMe({ level, outfit = 'island', active = true }: { level?: ArcadeLevel | 'endless'; outfit?: OutfitId; active?: boolean }) {
  const box = useLessonBox(TALL_LESSON), { fontScale } = useWindowDimensions(), reduced = useReducedMotion();
  const script = lessonFor(level);
  const frame = useMemo(() => orderLessonFraming(box.width, box.height, fontScale ?? 1, script), [box.width, box.height, fontScale, script]);
  // A still under Reduce Motion; otherwise the lesson plays on the shared loop.
  const [initial] = useState(() => (reduced ? stillShowing(script) : startShowing(script)));
  const { snapshot: sh, state } = useArcadeLoop<Showing, null>({ initial, step: (s, _i, dt) => showingStep(s, dt), reduce: keep, input: null, active: active && !reduced, measureBudget: false, shouldPublish: (a, b) => a !== b });
  // The beach reads the showing's round each frame, as a round's beach reads the board's state.
  const round = useMemo<MutableRefObject<OrderState>>(() => ({ get current() { return state.current.round.state; }, set current(_v) {} }), [state]);
  const s = sh.round.state, cam = cameraBottom(s.camera, s.height, s.tick, s.tune.easeTicks);
  const px = (x: number) => frame.middle + x * frame.H, py = (y: number) => frame.line - (y - cam) * frame.H;
  const plus = plusPop(s.bend.settle, s.height, s.tick, reduced), bounced = s.free?.bounce ?? null;
  const finger = sh.round.finger, thumb = finger === null ? null : lessonThumb(frame, finger);
  return (
    <View testID="order-lesson" accessible={false} style={{ width: box.width, height: box.height, overflow: 'hidden', borderRadius: 16, backgroundColor: '#BFE6F2' }}>
      <OrderBeach state={round} framing={frame} active={active} design={outfit}/>
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width: box.width, height: box.height }}>
        <OrderCard frame={frame} parts={cardParts(s.card)} score={s.score} rio={rioPose(sh.cheer.at < 0 ? -1 : s.tick - sh.cheer.at, false, reduced)}/>
        {plus ? <View testID="order-lesson-plus" style={{ position: 'absolute', left: px(plus.x) - 30, width: 60, top: py(plus.y) - 16, alignItems: 'center', opacity: plus.opacity, transform: [{ scale: plus.scale }] }}><Text maxFontSizeMultiplier={1.3} style={{ ...CHIP, color: '#24414A' }}>{PLUS_TEXT}</Text></View> : null}
        {bounceShown(bounced, s.tick) ? <View testID="order-lesson-bounce" style={{ position: 'absolute', left: px(bounced!.x) - 30, width: 60, top: py(catchLine(s.height) + FRUIT_SIZE) - 16, alignItems: 'center' }}><Text maxFontSizeMultiplier={1.3} style={{ ...CHIP, color: '#B23A2A' }}>{BOUNCE_TEXT}</Text></View> : null}
        {thumb ? <View testID="order-lesson-thumb" style={{ position: 'absolute', left: thumb.x0, top: thumb.y0, width: thumb.x1 - thumb.x0, height: thumb.y1 - thumb.y0, borderRadius: (thumb.x1 - thumb.x0) / 2, backgroundColor: '#FFFFFFB3', borderWidth: Math.max(1.5, 2.5 * lessonThumbScale(box.height)), borderColor: '#24414A' }}/> : null}
      </View>
    </View>
  );
}
