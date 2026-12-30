/**
 * Tall Order's "Show me" picture: one of the lessons in play/lesson.ts, a real round played by its scripted drags, drawn
 * on the 3D beach the round itself draws on (Beach.tsx, the child's own Islander with the chosen tray), with Rio's card,
 * a catch's "+1", a bounce's "−2" and the finger sliding the tray. It lays out with the round's own view seam
 * (lessonLayout.ts). It runs on the arcade's shared loop. Each showing plays the lesson's clips in turn, rests on its
 * last moment, then starts again with a new round.
 *
 * With Reduce Motion it is one still frame of the real run, the script's still: the GL surface draws it and then stops
 * drawing, and no frame of the lesson ticks. Reduce Motion is followed live, as every other 3D lesson follows it:
 * turned on mid-lesson, the picture goes to the still; turned off, a new showing of the real run starts. A new level or
 * tray design starts a new showing too. While not active (the app in the background, or the sheet closing) there is
 * no GL surface at all and the beach and every GPU resource it made are freed; the showing holds where it was and
 * goes on from there when it is active again. Its frames never count into a round's frame meter.
 *
 * VoiceOver reads it as one picture, described in words (`orderLessonLabel`).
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
import { plusPop, PLUS_TEXT, towerTopX } from '../three/feel';
import { OrderBeach } from './Beach';
import { BOUNCE_TEXT, OrderCard } from './Board';
import { FallingNumbers, NumberCard } from './NumberMarks';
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

/** What the lesson shows, for a screen reader: the whole lesson, or the one still under Reduce Motion. */
export function orderLessonLabel(script: OrderLessonScript, reduced: boolean): string {
  if (script.name === 'number-stand') return reduced
    ? 'Rio’s card asks for 5. Your Islander has caught a 2 and a 3, which make 5, and the tower has a leaf ribbon.'
    : 'Rio’s card asks for 5. Your Islander catches a fruit with 2 on it, then one with 3. 2 and 3 make 5, and the tower gets a leaf ribbon.';
  if (script.level === 'endless') return reduced
    ? 'Your Islander holds the tray under the tall tower. A fruit Rio’s card doesn’t want has just bounced off the top.'
    : 'Your Islander slides the tray under the falling fruit Rio’s card asks for, and the tower gets a leaf ribbon. Then a fruit the card doesn’t want bounces off the top.';
  return reduced
    ? 'Your Islander has just caught the last fruit on Rio’s card. The tower has a leaf ribbon, and Rio cheers.'
    : 'Your Islander slides the tray under a falling fruit and catches it on the tray. Each fruit is one Rio’s card asks for. When the card is done, the tower gets a leaf ribbon.';
}

type ShowMeProps = { level?: ArcadeLevel | 'endless'; outfit?: OutfitId; active?: boolean };

export function OrderShowMe({ level, outfit = 'island', active = true }: ShowMeProps) {
  const reduced = useReducedMotion(), script = lessonFor(level);
  // A new lesson, tray design or motion setting is a new showing: the loop and the beach are built again from it.
  return <LessonShowing key={`${script.name}:${outfit}:${reduced ? 'still' : 'play'}`} script={script} outfit={outfit} active={active} reduced={reduced}/>;
}

function LessonShowing({ script, outfit, active, reduced }: { script: OrderLessonScript; outfit: OutfitId; active: boolean; reduced: boolean }) {
  const box = useLessonBox(TALL_LESSON), { fontScale } = useWindowDimensions();
  const frame = useMemo(() => orderLessonFraming(box.width, box.height, fontScale ?? 1, script), [box.width, box.height, fontScale, script]);
  // A still under Reduce Motion, whose loop never runs; otherwise the lesson plays on the shared loop.
  const [initial] = useState(() => (reduced ? stillShowing(script) : startShowing(script)));
  const { snapshot: sh, state } = useArcadeLoop<Showing, null>({ initial, step: (s, _i, dt) => showingStep(s, dt), reduce: keep, input: null, active: active && !reduced, measureBudget: false, shouldPublish: (a, b) => a !== b });
  // The beach reads the showing's round each frame, as a round's beach reads the board's state.
  const round = useMemo<MutableRefObject<OrderState>>(() => ({ get current() { return state.current.round.state; }, set current(_v) {} }), [state]);
  const s = sh.round.state, cam = cameraBottom(s.camera, s.height, s.tick, s.tune.easeTicks);
  const px = (x: number) => frame.middle + x * frame.H, py = (y: number) => frame.line - (y - cam) * frame.H;
  const plus = plusPop(s.bend.settle, s.height, s.tick, reduced, towerTopX(s)), bounced = s.free?.bounce ?? s.number?.bounce ?? null;
  const finger = sh.round.finger, thumb = finger === null ? null : lessonThumb(frame, finger);
  return (
    <View testID="order-lesson" accessible accessibilityRole="image" accessibilityLabel={orderLessonLabel(script, reduced)} style={{ width: box.width, height: box.height, overflow: 'hidden', borderRadius: 16, backgroundColor: '#BFE6F2' }}>
      {active && <OrderBeach state={round} framing={frame} active={!reduced} design={outfit} measure={false}/>}
      {active && <View testID="order-lesson-overlay" pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width: box.width, height: box.height, zIndex: 1 }}>
        <FallingNumbers state={s} frame={frame} cam={cam}/>
        {s.number
          ? <NumberCard frame={frame} card={s.card} score={s.score} rio={rioPose(sh.cheer.at < 0 ? -1 : s.tick - sh.cheer.at, false, reduced)}/>
          : <OrderCard frame={frame} parts={cardParts(s.card)} score={s.score} rio={rioPose(sh.cheer.at < 0 ? -1 : s.tick - sh.cheer.at, false, reduced)}/>}
        {plus ? <View testID="order-lesson-plus" style={{ position: 'absolute', left: px(plus.x) - 30, width: 60, top: py(plus.y) - 16, alignItems: 'center', opacity: plus.opacity, transform: [{ scale: plus.scale }] }}><Text maxFontSizeMultiplier={1.3} style={{ ...CHIP, color: '#24414A' }}>{s.number ? `+${s.number.added}` : PLUS_TEXT}</Text></View> : null}
        {bounceShown(bounced, s.tick) ? <View testID="order-lesson-bounce" style={{ position: 'absolute', left: px(bounced!.x) - 30, width: 60, top: py(catchLine(s.height) + FRUIT_SIZE) - 16, alignItems: 'center' }}><Text maxFontSizeMultiplier={1.3} style={{ ...CHIP, color: '#B23A2A' }}>{BOUNCE_TEXT}</Text></View> : null}
        {thumb ? <View testID="order-lesson-thumb" style={{ position: 'absolute', left: thumb.x0, top: thumb.y0, width: thumb.x1 - thumb.x0, height: thumb.y1 - thumb.y0, borderRadius: (thumb.x1 - thumb.x0) / 2, backgroundColor: '#FFFFFFB3', borderWidth: Math.max(1.5, 2.5 * lessonThumbScale(box.height)), borderColor: '#24414A' }}/> : null}
      </View>}
    </View>
  );
}
