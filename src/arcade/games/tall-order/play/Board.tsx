/**
 * Tall Order's board: the real engine on the arcade's shared loop, drawn as the 3D beach (Beach.tsx, `order p1.09`) or,
 * behind the game's own switch (switch.ts, `ORDER_3D`), as the plain stand-in board the rules were first built on. Both
 * draw the same round from the same state, and every touch, key and pause below works the same on both. The stand-in
 * draws the falling fruit, the tray and its bending tower with each order's ribbon, and the missed fruit in the sand,
 * under the engine's climbing camera, and Free Play's tower top wobbling as an unneeded fruit bounces off it; over
 * either, the board draws the order card (each kind's picture with its count under it), the tap, the 3, 2, 1 count, a
 * catch's "+1", a bounce's "−2" and Free Play's Finish. The tower's bend is the engine's; only the settle's bounce, the
 * "+1" and a bounced fruit's hop are drawing, and Reduce Motion drops the settle's bounce and the "+1"'s motion (order
 * p1.11, three/feel.ts). A catch gives a light tap and a finished order a vibration, when the app's haptics setting is
 * on. A finger, a mouse or a pen drags the tray; only its sideways position counts. On the web the arrow keys (and A and D)
 * move it too, and Escape pauses. The round runs on the arcade's shared loop, so pausing, a sheet or leaving the app
 * stops it exactly where it is. Coming back, and after the screen changes size (an iPad turned), the engine holds the
 * round until a tap, then counts 3, 2, 1. Nothing of a round is saved.
 *
 * Everything is placed by the view seam (framing.ts): the playfield, the card, Finish and the sand, which reaches the
 * screen's edges. A touch that starts on Back, Pause or Finish works the control and never steers.
 *
 * The end (order p1.10): the board says how many fruit tall the tower was. On the 3D beach the end view shows the whole
 * tower, then the tower goes off to the picnic with a cheer, and the result shows once the picnic's beat is over. A tap
 * skips the celebration and shows the result at once. The words wait for the end view's last frame and stand beside
 * the tower, never over it (order p1.18, endWords.ts).
 *
 * On the beach (order p1.19) the words stand above the whole tower, which the end frame zooms out to fit (endWords.ts
 * `endFit`), and they come in by the wall clock even when the GL view draws slowly: at the picnic's beat, or at the
 * latest a moment after the end view should have ended. The result waits until they have been on screen for the
 * picnic's beat (PICNIC_SECONDS), so on every device the tower and "<n> fruit tall!" hold for about 4 s before the card.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Text, useWindowDimensions, View, type GestureResponderEvent } from 'react-native';
import { useArcadeLoop } from '../../../loop';
import type { ArcadeResult } from '../../../types';
import type { OutfitId } from '../../../progress';
import { cameraBottom, catchLine } from '../order/camera';
import { bounceShown } from '../order/free';
import { cardParts, type CardPart } from '../order/orders';
import { createOrder, orderReduce, orderResult, type OrderInput, type OrderState } from '../order/engine';
import type { FruitKind, OrderLevel } from '../order/levels';
import { bottomAt } from '../order/plan';
import { pieceOffsets } from '../order/tower';
import { ENVELOPE_WIDTH } from '../three/view';
import { FRUIT_COLOURS, ribbonHeight } from '../three/pieces';
import { topLift } from '../three/alive';
import { endFit, endWordsPlace } from './endWords';
import { COUNT_TICKS, FRUIT_SIZE, HELPER_TRAY_WIDTH, STEP_HEIGHT, TRAY_WIDTH } from '../order/tuning';
import { CARD, CARD_NUMBER, cardSlots, controls, FINISH_TEXT_MAX, fruitShown, inside, orderFraming, type Box, type Insets, type OrderFraming } from './framing';
import { CardFruit } from './CardFruit';
import { CARD_BACKGROUND, CARD_TEXT } from './cardLook';
import { useReducedMotion } from '../../../../components/motion';
import type { Feel } from '../../../../components/feel';
import type { Atmosphere } from '../../../../home/atmosphere';
import { bounceHop, catchFeel, plusPop, PLUS_TEXT, towerTopX, towerWobble } from '../three/feel';
import { SKY_LOOKS } from '../three/sky';
import { RioPicture, rioPose, type RioPose } from './Rio';
import { cardHud, SCORE_WORD } from './cardHud';
import { PicnicPath } from './PicnicPath';
import { progressLabel, roundProgress, walkedAfter } from './progress';
import { heldDirection, orderKeyAction } from './keys';
import { touchInput, type OrderField, type TouchKind } from './touch';
import { OrderBeach, type EndBeat } from './Beach';
import { OrderBackdrop } from './Backdrop';
import { endSeconds, PICNIC_SECONDS } from '../three/endView';
import { ORDER_3D } from './switch';
import { useOrderCues } from './cues';
import { PICNIC_TONE } from './sounds';
import { FRUIT_NAMES, startWords } from './voice';

export { FRUIT_COLOURS };
export { FRUIT_NAMES };

export const TAP_TO_CONTINUE = 'Tap to continue';
export const PICNIC_TIME = 'Picnic time!';
/** What the end says of the tower. */
export const fruitTall = (n: number) => `${n} fruit tall!`;
/** The picnic's cheer: Tall Order's own (play/sounds.ts). */
export const PICNIC_CHEER = PICNIC_TONE;
/** The end's words grow with the text size up to the game's HUD cap, as Finish does, and wrap rather than run off a narrow screen. */
export const END_TEXT_MAX = FINISH_TEXT_MAX;
/** On the 3D beach, the words come in this long after the end view should have ended, if no frame has reached the picnic's beat by then. */
export const WORDS_LATE_MS = 250;
/** On the 3D beach, the words stay this long before the result: the picnic's beat. */
export const WORDS_HOLD_MS = PICNIC_SECONDS * 1000;
/** On the 3D beach, a round with a short tower shows its result by then at the latest, even if no frame has drawn the end view. */
export const END_BACKSTOP_MS = endSeconds(0) * 1000 + WORDS_LATE_MS + WORDS_HOLD_MS;
const wallNow = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
/** The number the 3, 2, 1 count shows, or null when it isn't counting. */
export const countShown = (s: Pick<OrderState, 'hold' | 'count'>) => (s.hold === 'count' && s.count > 0 ? Math.ceil((s.count * 3) / COUNT_TICKS) : null);

/** The play envelope is 0.52 H wide; a narrow board scales down to keep it whole (framing.ts). */
const ENVELOPE = ENVELOPE_WIDTH;

const TICK: OrderInput = { type: 'tick' };
/** How long the celebration plays before the result shows. */
export const CELEBRATION_MS = 1500;
/** What a bounce that cost points shows over the tower top. */
export const BOUNCE_TEXT = '−2';
/** The light chip "+1" and "−2" are drawn on. */
const CHIP = { fontSize: 22, fontWeight: '900' as const, backgroundColor: '#FFF8E4', borderRadius: 10, paddingHorizontal: 6, overflow: 'hidden' as const };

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
  /** The shared screen's Pause, for Escape on the web. */
  onPause?: () => void;
  /** Which picture draws the round: the 3D beach, or the stand-in board (switch.ts, `ORDER_3D`). */
  stage?: OrderStage;
  /** The arcade's sounds: each catch, settle, bounce-off and ribbon as the engine hears it (play/cues.ts), and the picnic's cheer. */
  onTone?: (tone: string, haptic?: boolean) => void;
  /** Home's sky and weather, drawn on the 3D beach (order p1.11). */
  atmosphere?: Atmosphere;
  /**
   * The app's feel helper (components/feel.ts), given only while the app's haptics setting is on (play/entry.tsx): a
   * catch's light tap and a finished order's vibration. Absent, nothing vibrates.
   */
  onFeel?: (kind: Feel) => void;
  /** The tray design chosen in the Trays closet, saved as the game's outfit (three/trayLook.ts). */
  outfit?: OutfitId;
};
export type OrderStage = 'beach' | 'stand-in';

type Touch = { identifier?: number | string; locationX: number; locationY: number; pageX?: number; pageY?: number };

export function OrderBoard({ level, seed, helper, active, width, height, overlayTop, overlayInsets, onResult, onEnd, onPause, onTone, atmosphere, onFeel, outfit = 'island', stage = ORDER_3D.has(level === 'endless' ? level : level.world) ? 'beach' : 'stand-in' }: OrderBoardProps) {
  const initial = useMemo(() => createOrder(level, seed, helper), [level, seed]); // eslint-disable-line react-hooks/exhaustive-deps
  // Each frame plays the sounds its ticks made and says their words (play/cues.ts); the loop's steps collect them.
  const cues = useOrderCues(onTone);
  const { snapshot: s, dispatch, state } = useArcadeLoop<OrderState, OrderInput>({ initial, step: cues.step, reduce: orderReduce, input: TICK, active, onFrame: cues.onFrame, measureBudget: false });
  const { fontScale } = useWindowDimensions();
  const { top = 0, bottom = 0, left = 0, right = 0 } = overlayInsets ?? {};
  const frame = useMemo(() => orderFraming(width, height, { top, bottom, left, right }, fontScale ?? 1, level === 'endless', overlayTop), [width, height, top, bottom, left, right, fontScale, level, overlayTop]);
  const field: OrderField = { h: frame.H, middle: frame.middle };
  const reported = useRef(false);
  // Where the board sits on the page: a touch's page point less this is its point on the board, whatever view it started on.
  const origin = useRef<{ x: number; y: number } | null>(null);

  // The result, once: after the celebration, or at once when a tap skips it.
  const report = useRef(() => {});
  useEffect(() => {
    report.current = () => {
      const result = orderResult(state.current);
      if (!result || reported.current) return;
      reported.current = true;
      onResult(result, result.helped);
    };
  }, [state, onResult]);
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
      // Space and Enter tap; once the round has ended, they skip the celebration as a tap does.
      if (action === 'tap') { if (state.current.phase !== 'play') report.current(); else dispatch({ type: 'tap' }); return; }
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
  // A catch gives a light tap, and a finished order a vibration, through the app's own feel helper when its haptics
  // setting is on; misses and bounces give none (three/feel.ts). Seen once a frame, from the counts that changed.
  const felt = useRef({ height: s.height, orders: s.orders });
  useEffect(() => {
    const kind = catchFeel(felt.current, s);
    felt.current = { height: s.height, orders: s.orders };
    if (kind && active) onFeel?.(kind);
  }, [s, onFeel, active]);
  // The 3D beach's end beats: the picnic's cheer, then the result.
  const [beat, setBeat] = useState<EndBeat | null>(null);
  const toneRef = useRef(onTone);
  useEffect(() => { toneRef.current = onTone; }, [onTone]);
  // A tap that skipped the celebration skips its cheer too. The cheer gives no vibration: only a catch and a ribbon do.
  // When the words came in (wall clock), noted once, as the beat arrives or by the board's own clock if that came first;
  // a pause starts their hold again when the round comes back. The cheer plays once, with the words, whichever brings them.
  const wordsAt = useRef(0);
  const cheered = useRef(false);
  const wordsIn = useCallback(() => {
    if (!wordsAt.current) wordsAt.current = wallNow();
    if (!cheered.current && !reported.current) { cheered.current = true; toneRef.current?.(PICNIC_CHEER, false); }
  }, []);
  const onBeat = useCallback((b: EndBeat) => {
    if (b === 'picnic') wordsIn();
    setBeat(b);
  }, [wordsIn]);
  // On the beach the words come in at the picnic's beat, or by the wall clock if the GL view is late to it.
  const [late, setLate] = useState(false);
  const ended0 = s.phase !== 'play';
  const wordsUp = ended0 && stage === 'beach' && (beat !== null || late);
  const back = useRef(active);
  useEffect(() => { if (active && !back.current && wordsUp) wordsAt.current = wallNow(); back.current = active; }, [active, wordsUp]);
  const reduced0 = useReducedMotion();
  useEffect(() => {
    const result = orderResult(s);
    if (!result || !active || reported.current) return;
    // The stand-in plays the celebration's short beat, at a round's end and when Free Play is finished.
    if (stage !== 'beach') { const timer = setTimeout(() => report.current(), CELEBRATION_MS); return () => clearTimeout(timer); }
    // On the 3D beach the end view comes first; if no frame has brought the picnic's beat a moment after it should have
    // ended, the words come in anyway.
    if (!wordsUp) { const timer = setTimeout(() => { wordsIn(); setLate(true); }, endSeconds(s.height * STEP_HEIGHT, reduced0) * 1000 + WORDS_LATE_MS); return () => clearTimeout(timer); }
    // Then the words hold for the picnic's beat, by the wall clock, before the result: the GL view's own end of the beat
    // only counts once they have been up that long (a frame's slack allowed).
    const left = WORDS_HOLD_MS - (wallNow() - wordsAt.current);
    if (left <= 0 || (beat === 'done' && left <= 50)) { report.current(); return; }
    const timer = setTimeout(() => report.current(), left);
    return () => clearTimeout(timer);
  }, [s, active, stage, beat, wordsUp, reduced0, wordsIn]);

  const touchesOf = (e: GestureResponderEvent): Touch[] => (e.nativeEvent.changedTouches?.length ? e.nativeEvent.changedTouches : [e.nativeEvent]) as Touch[];
  /** A touch's point on the board. */
  const pointOf = (t: Touch) => {
    const o = origin.current;
    return o && Number.isFinite(t.pageX) && Number.isFinite(t.pageY) ? { x: (t.pageX as number) - o.x, y: (t.pageY as number) - o.y } : { x: t.locationX, y: t.locationY };
  };
  /** A touch that starts on Back, Pause or Finish works that control and never steers. */
  const onControl = (t: Touch) => { const p = pointOf(t); return controls(frame).some(b => inside(b, p.x, p.y)); };
  const feed = (kind: TouchKind, e: GestureResponderEvent) => {
    // Once the round has ended, a tap skips the celebration.
    if (state.current.phase !== 'play') { if (kind === 'down' && active) report.current(); return; }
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

  const cam = cameraBottom(s.camera, s.height, s.tick, s.tune.easeTicks), px = (x: number) => frame.middle + x * frame.H, py = (y: number) => frame.line - (y - cam) * frame.H;
  const reduced = reduced0;
  const fruit = frame.fruit, parts = cardParts(s.card), bounced = s.free?.bounce ?? null, wobble = towerWobble(s.height, bounced, s.tick), hop = bounceHop(bounced, s.tick), trayWidth = s.helper ? HELPER_TRAY_WIDTH : TRAY_WIDTH, count = countShown(s), sandTop = frame.line, sandDepth = Math.max(0, height - frame.line);
  // Each kept piece stands at its bent place; below them the tower stands straight on the tray. The top fruit sinks from
  // where it was caught into its nestled place as it settles (three/alive.ts).
  const bent = pieceOffsets(s.bend, s.tick, s.tray.x), straight = s.height - bent.length, bounce = topLift(s.bend.settle, s.tick, reduced);
  const towerX = (i: number) => s.tray.x + (i >= straight ? bent[i - straight] : 0) + (i === s.height - 1 ? wobble : 0);
  const below = s.height - s.tower.length, shownTower = s.tower.map((kind, k) => ({ kind, i: below + k, y: (below + k + 1) * STEP_HEIGHT - FRUIT_SIZE / 2 + (below + k === s.height - 1 ? bounce : 0) })).filter(f => f.y >= cam - 0.2 && f.y <= cam + 1.05);
  const ended = ended0;
  // Rio cheers on the card each time the engine finishes an order (its count of finished orders goes up), and at the
  // end. The tick of the last finish is kept beside the count it was seen at, updated as the count changes.
  const [cheer, setCheer] = useState({ orders: s.orders, at: -1 });
  if (s.orders !== cheer.orders) setCheer({ orders: s.orders, at: s.orders > cheer.orders ? s.tick : -1 });
  const rio = rioPose(cheer.at < 0 ? -1 : s.tick - cheer.at, ended, reduced);
  // The picnic path's place (progress.ts): read from the round, and kept at the furthest it has reached.
  const [walked, setWalked] = useState(() => roundProgress(initial));
  const progress = walkedAfter(walked, s);
  if (progress !== walked) setWalked(progress);
  // The "+1" over the tower top after a catch, riding with it, still under Reduce Motion; words on the beach in the sky's own ink.
  const plus = ended ? null : plusPop(s.bend.settle, s.height, s.tick, reduced, towerTopX(s));
  const words = (stage === 'beach' ? SKY_LOOKS[atmosphere?.timeOfDay ?? 'day'] : SKY_LOOKS.day).words;
  // The end's words. On the beach: above the whole tower, with the end frame's zoom worked out beside them (endWords.ts
  // `endFit`), shown from the picnic's beat or by the wall clock. On the stand-in board: beside the tower.
  const fit = ended && stage === 'beach' ? endFit(frame, s.tray.x, s.height * STEP_HEIGHT, { tall: fruitTall(s.height), picnic: PICNIC_TIME }, fontScale ?? 1, END_TEXT_MAX, left, right) : null;
  const endWords = stage === 'beach'
    ? (wordsUp ? fit : null)
    : ended ? endWordsPlace(frame, s.tray.x, 1, { tall: fruitTall(s.height), picnic: PICNIC_TIME }, fontScale ?? 1, END_TEXT_MAX, left, right, 'wider') : null;
  return (
    <View testID="order-stage" style={{ width, height, overflow: 'hidden', backgroundColor: '#BFE6F2' }}>
      {/* Under the GL view, the beach painted flat: what shows if the round is on screen before the GL view's first picture (Backdrop.tsx). */}
      {stage === 'beach' ? <OrderBackdrop frame={frame} atmosphere={atmosphere}/> : null}
      {stage === 'beach' ? <OrderBeach state={state} framing={frame} active={active} onBeat={onBeat} atmosphere={atmosphere} design={outfit} endZoom={fit?.zoom} endShift={fit?.shift} endLower={fit?.lower}/> : null}
      {/* Everything the board writes over the beach stands above every GL pixel, a falling fruit's included. */}
      <View testID="order-overlay" pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width, height, zIndex: 1 }}>
        {stage === 'stand-in' ? <>
        {/* The sand reaches the screen's edges, below the tray's line. */}
        <View testID="order-sand" style={{ position: 'absolute', left: 0, right: 0, top: sandTop, height: sandDepth, backgroundColor: '#EBD7A3' }}/>
        <View style={{ position: 'absolute', top: frame.fieldTop, height: frame.H, left: px(-ENVELOPE / 2), width: ENVELOPE * frame.H, borderLeftWidth: 1, borderRightWidth: 1, borderColor: '#FFFFFF66' }}/>
        {s.sand.map((f, i) => <Fruit key={`sand-${i}`} kind={f.kind} size={fruit * 0.8} x={px(f.x)} y={frame.line + Math.min(sandDepth / 2, frame.H * 0.03)}/>)}
        {shownTower.map(f => <Fruit key={`tower-${f.i}`} kind={f.kind} size={fruit} x={px(towerX(f.i))} y={py(f.y)}/>)}
        {s.ribbons.filter(r => r * STEP_HEIGHT >= cam && r * STEP_HEIGHT <= cam + 1).map(r => <View key={`ribbon-${r}`} testID="order-ribbon" style={{ position: 'absolute', left: px(towerX(r - 1)) - fruit * 0.6, width: fruit * 1.2, top: py(ribbonHeight(r) + (r === s.height ? bounce : 0)) - 3, height: 6, borderRadius: 3, backgroundColor: '#3C8D3A' }}/>)}
        <View testID="order-tray" style={{ position: 'absolute', left: px(s.tray.x - trayWidth / 2), width: trayWidth * frame.H, top: py(0), height: Math.max(6, 0.03 * frame.H), borderRadius: 4, backgroundColor: '#9A6B3C' }}/>
        {/* Once the camera climbs, the tray's shadow on the playfield's bottom shows where the tray is. */}
        {cam > 0 ? <View testID="order-shadow" style={{ position: 'absolute', left: px(s.tray.x - trayWidth / 2), width: trayWidth * frame.H, top: frame.line - 3, height: 6, borderRadius: 3, backgroundColor: '#24414A44' }}/> : null}
        {/* Falling fruit are drawn only below the playfield's top edge, so they slide in through it, even during an ease. */}
        <View testID="order-window" style={{ position: 'absolute', left: 0, right: 0, top: frame.fieldTop, bottom: 0, overflow: 'hidden' }}>
          {s.fruit.map(f => {
            const bottom = bottomAt(f.from, f.at, s.tick, f.fall);
            return fruitShown(frame, f.x, bottom, cam) ? <Fruit key={`fall-${f.n}`} kind={f.kind} size={fruit} x={px(f.x)} y={py(bottom + FRUIT_SIZE / 2) - frame.fieldTop}/> : null;
          })}
          {/* A bounced fruit hops off the tower top through the same window. */}
          {hop && bounced && !ended ? <Fruit testID="order-hop" kind={bounced.kind} size={fruit} x={px(hop.x)} y={py(hop.y) - frame.fieldTop}/> : null}
        </View>
        </> : null}
        <OrderCard frame={frame} parts={parts} score={s.score} rio={rio} progress={progress}/>
        {/* "+1" and "−2" sit on a light chip, so they read on every sky. */}
        {plus ? <View testID="order-plus" style={{ position: 'absolute', left: px(plus.x) - 30, width: 60, top: py(plus.y) - 16, alignItems: 'center', opacity: plus.opacity, transform: [{ scale: plus.scale }] }}><Text maxFontSizeMultiplier={1.3} style={{ ...CHIP, color: '#24414A' }}>{PLUS_TEXT}</Text></View> : null}
        {bounceShown(bounced, s.tick) && !ended ? <View testID="order-bounce" style={{ position: 'absolute', left: px(bounced!.x) - 30, width: 60, top: py(catchLine(s.height) + FRUIT_SIZE) - 16, alignItems: 'center' }}><Text maxFontSizeMultiplier={1.3} style={{ ...CHIP, color: '#B23A2A' }}>{BOUNCE_TEXT}</Text></View> : null}
        {/* The tap and the 3, 2, 1 count stand in the playfield. The count is a live region beside the hidden card, so a
            screen reader hears each number. */}
        {s.hold === 'tap' && !ended ? <View testID="order-tap" style={{ position: 'absolute', left: 0, right: 0, top: frame.fieldTop + frame.H * 0.35, alignItems: 'center' }}><Text style={{ fontSize: 24, color: words }}>{TAP_TO_CONTINUE}</Text></View> : null}
        {count !== null && !ended ? <View testID="order-count" accessibilityLiveRegion="polite" accessibilityLabel={`${count}`} style={{ position: 'absolute', left: 0, right: 0, top: frame.fieldTop + frame.H * 0.3, alignItems: 'center' }}><Text maxFontSizeMultiplier={1.2} style={{ fontSize: 64, fontWeight: '900', color: words }}>{count}</Text></View> : null}
        {/* The end says how many fruit tall the tower was; on the 3D beach, the picnic's words come once the end view
            has shown the tower. A live region, so a screen reader hears it. */}
        {endWords ? <View testID="order-picnic" accessibilityLiveRegion="polite" style={{ position: 'absolute', left: endWords.x0, width: endWords.x1 - endWords.x0, top: endWords.top, alignItems: 'center' }}>
          <Text testID="order-tall" allowFontScaling={false} style={{ fontSize: endWords.tall, fontWeight: '900', color: words, textAlign: 'center' }}>{fruitTall(s.height)}</Text>
          <Text testID="order-picnic-time" allowFontScaling={false} style={{ fontSize: endWords.picnic, color: words, textAlign: 'center' }}>{PICNIC_TIME}</Text>
        </View> : null}
      </View>
      {/* The steering surface lies under the controls, never around them: a touch that starts on Finish is Finish's
          alone, so a wiggle while it is pressed never passes the touch to the surface or steers. */}
      <View testID="order-board" style={{ position: 'absolute', left: 0, top: 0, width, height }}
        onStartShouldSetResponder={claim} onMoveShouldSetResponder={claim}
        onResponderGrant={grant} onResponderStart={e => feed('down', e)} onResponderMove={e => feed('move', e)}
        onResponderRelease={e => feed('up', e)} onResponderEnd={e => feed('up', e)} onResponderTerminate={lift} onResponderTerminationRequest={letGo}
        accessible accessibilityLabel={`${startWords(s.card)} ${parts.reduce((sum, p) => sum + p.got, 0)} caught. Score ${s.score}.`}
        onAccessibilityTap={() => { if (state.current.phase !== 'play') report.current(); else dispatch({ type: 'tap' }); }}/>
      {frame.finish && !ended ? <View testID="order-finish" accessible accessibilityRole="button" accessibilityLabel="Finish" onStartShouldSetResponder={() => true} onResponderTerminationRequest={() => false} onResponderRelease={finish} onAccessibilityTap={finish}
        style={{ position: 'absolute', left: frame.finish.x0, top: frame.finish.y0, width: frame.finish.x1 - frame.finish.x0, height: frame.finish.y1 - frame.finish.y0, alignItems: 'center', justifyContent: 'center', borderRadius: 12, borderWidth: 2, borderColor: '#E8D8BE', backgroundColor: '#FFF8E4' }}>
        <Text maxFontSizeMultiplier={frame.finishText} style={{ fontSize: 15, color: '#24414A' }}>Finish</Text></View> : null}
    </View>
  );
}

/**
 * The order card, where the view seam places it: Rio's picture (Rio.tsx), cheering when an order is finished, and each
 * kind's own picture (CardFruit.tsx) in a row, with each kind's count (got/need) under its picture, never over it
 * (framing.ts `cardSlots`). To their right (cardHud.ts, order p1.27c): in a world round the picnic path (PicnicPath.tsx,
 * progress.ts), and at the card's far end, set apart from Rio by a thin line, the word "Score" over its number. The
 * pictures keep their size at every text size; only the words and numbers grow, and the path and then the word give way
 * first. The card's background is the same under every Home sky.
 */
export function OrderCard({ frame, parts, score, rio, progress = null }: { frame: OrderFraming; parts: readonly CardPart[]; score: number; rio: RioPose; progress?: number | null }) {
  const c = frame.card, w = c.x1 - c.x0, h = c.y1 - c.y0, slots = cardSlots(parts.length, frame.cardText);
  const hud = cardHud(w, h, parts.length, frame.cardText, score, progress !== null);
  const at = (b: Box) => ({ position: 'absolute' as const, left: b.x0, top: b.y0, width: b.x1 - b.x0, height: b.y1 - b.y0 });
  const number = { fontSize: CARD_NUMBER.size, lineHeight: CARD.scoreLine, color: CARD_TEXT };
  // The Score's word over its number, together in the middle of their column. Sizes are worked out here, so the system
  // doesn't scale them again.
  const sc = hud.score, col = sc.box, wordLine = sc.word ? Math.ceil(sc.word * 1.25) : 0, numberLine = Math.ceil(sc.number * 1.2);
  const y = sc.place === 'right' ? col.y0 + Math.max(0, (col.y1 - col.y0 - wordLine - numberLine) / 2) : col.y0;
  const scoreAt = sc.place === 'right' ? { left: col.x0, width: col.x1 - col.x0, top: y + wordLine, height: numberLine } : { left: col.x0, width: col.x1 - col.x0, top: col.y0, height: col.y1 - col.y0 };
  return (
    <>
      {/* Hidden from screen readers: the board's own label carries the order. Only the card is hidden, so a live region
          beside it (the order count) is still heard. */}
      <View testID="order-card" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', left: c.x0, top: c.y0, width: w, height: h, borderRadius: 14, backgroundColor: CARD_BACKGROUND }}>
        <View testID="order-card-rio" style={at(slots.rio)}>
          <RioPicture size={CARD.rio} pose={rio}/>
        </View>
        {parts.map(({ kind }, i) => <View key={kind} testID="order-card-picture" style={{ ...at(slots.pictures[i]), alignItems: 'center', justifyContent: 'center' }}>
          <CardFruit kind={kind} size={CARD.picture}/>
        </View>)}
        {parts.map(({ kind, got, need }, i) => <Text key={kind} testID="order-card-count" numberOfLines={1} maxFontSizeMultiplier={CARD.textMax} style={{ ...at(slots.counts[i]), ...number, fontWeight: '800', textAlign: 'center' }}>{`${got}/${need}`}</Text>)}
        {hud.rule ? <View testID="order-card-rule" style={{ ...at(hud.rule), backgroundColor: CARD_TEXT, opacity: 0.18 }}/> : null}
      </View>
      {/* Over the card, each with its own VoiceOver label, and never announced: the Score, and the picnic path. */}
      <View testID="order-card-hud" pointerEvents="none" style={{ position: 'absolute', left: c.x0, top: c.y0, width: w, height: h }}>
        {sc.word ? <Text testID="order-card-score-word" accessible={false} importantForAccessibility="no" allowFontScaling={false} numberOfLines={1} style={{ position: 'absolute', left: col.x0, width: col.x1 - col.x0, top: y, height: wordLine, fontSize: sc.word, lineHeight: wordLine, color: CARD_TEXT, textAlign: 'center' }}>{SCORE_WORD}</Text> : null}
        <Text testID="order-card-score" accessible accessibilityLabel={`Score ${score}`} allowFontScaling={false} numberOfLines={1}
          style={{ position: 'absolute', ...scoreAt, fontSize: sc.number, lineHeight: sc.place === 'right' ? numberLine : CARD.scoreLine * Math.min(Math.max(frame.cardText, 1), CARD.textMax), fontWeight: sc.place === 'right' ? '900' : 'normal', color: CARD_TEXT, textAlign: sc.place === 'right' ? 'center' : 'left' }}>{`${score}`}</Text>
        {hud.path && progress !== null ? <View testID="order-progress" accessible accessibilityRole="image" accessibilityLabel={progressLabel(progress)} style={at(hud.path)}>
          <PicnicPath width={hud.path.x1 - hud.path.x0} height={hud.path.y1 - hud.path.y0} progress={progress}/>
        </View> : null}
      </View>
    </>
  );
}

/**
 * One fruit, drawn as a coloured round with its middle at (x, y) in points: the stand-in board's falling fruit, tower and
 * sand (switch.ts). The card draws each kind's own picture instead (CardFruit.tsx).
 */
export function Fruit({ kind, size, x, y, testID }: { kind: FruitKind; size: number; x?: number; y?: number; testID?: string }) {
  const at = x === undefined || y === undefined ? {} : { position: 'absolute' as const, left: x - size / 2, top: y - size / 2 };
  return <View testID={testID} style={{ ...at, width: size, height: size, borderRadius: size / 2, backgroundColor: FRUIT_COLOURS[kind], borderWidth: 2, borderColor: '#24414A' }}/>;
}
