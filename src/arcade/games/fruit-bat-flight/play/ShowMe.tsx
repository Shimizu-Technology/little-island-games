import React, { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Animated, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import type { WebGLRenderer } from 'three';
import { nativeDriver, useReducedMotion } from '../../../../components/motion';
import { useActiveIslanderLook } from '../../../../islander/active';
import { Text } from '../../../../components/Text';
import { GLStage } from '../../../kit3d/GLStage';
import { WIDE_LESSON } from '../../../lessonBox';
import { useLessonBox } from '../../../useLessonBox';
import { equation } from '../../scrolling/content';
import { TICKS_PER_SECOND } from '../flight/tuning';
import type { OutfitId } from '../../../progress';
import { flightGlider } from '../three/gliders';
import { createRaisedRingsSlot, createRingsSlot, type FlightRingsExtra } from '../three/rings';
import { projectFlightPoint } from '../three/view';
import { CanopyLessonRound, FlightLessonRound, canopyLesson, flightLesson } from './lesson';
import { LESSON_SUM, TAP_GROW, TAP_SIZE, lessonSumBox, lessonSumLayout, lessonSums, type LessonSumLayout } from './lessonSum';
import { CANOPY_LESSON_LABEL, FLIGHT_LESSON_LABEL, RIDE_CANOPY_LESSON_LABEL, RIDE_LESSON_LABEL } from './lessonWords';
import { FlightStage } from './scene';

/** Seconds the finished scene rests before it fades and starts again. */
export const LESSON_REST = 1.2;
/** Seconds of each fade between one showing and the next. */
export const LESSON_FADE = 0.3;
/** Seconds a tap's ring takes to grow and fade. */
const TAP_SHOW = 0.45;
/** The still is laid out in steps this long, so the forest has caught up with the glider. */
const STILL_STEP = 1 / 60;
/** Where a tap anywhere is shown on the flying lesson, as shares of its width and height. */
const TAP_SPOT = { x: 0.78, y: 0.72 };
const PAPER = '#FFFDF8';
/** How strongly the still tap shows under Reduce Motion: the flying lesson's sits on open forest; Number Canopy's sits on a ring's rim, so it is drawn stronger. */
export const STILL_TAP = 0.5;
export const STILL_RING_TAP = 0.85;

type Round = FlightLessonRound | CanopyLessonRound;
/**
 * `learning`, `reduced` and `framing`: the lesson, the motion setting, and Number Canopy's sum and camera (lessonSum.ts) the
 * showing was built for. A change to any of them starts a new showing on the next frame drawn.
 */
type Showing = { round: Round; stage: FlightStage; rest: number; covered: boolean; learning: boolean; reduced: boolean; framing: LessonSumLayout | null; ride: Ride };
/**
 * The ride (amendment 2, #463): `on` draws the Islander riding Tavi in the saddle the outfit maps to (three/gliders.ts);
 * off draws today's glider. The lesson's caller (plays.tsx) reads the level's mode, so the stage never guesses it.
 */
type Ride = { on: boolean; outfit: OutfitId };
type Mutable<T> = { -readonly [K in keyof T]: T[K] };

function show(learning: boolean, look: ReturnType<typeof useActiveIslanderLook>, reduced: boolean, framing: LessonSumLayout | null, ride: Ride): Showing {
  // Sunset Forest's scenery for both, as the boards draw them in this build. The same rules and taps drive the ride:
  // only the drawing changes, on the same oval (three/ride.ts). A mode that rides is in RIDE_LOOK, so its lesson shows
  // the raised forest too (#462), as its board does.
  const round = learning ? new CanopyLessonRound(canopyLesson()) : new FlightLessonRound(flightLesson());
  const stage = new FlightStage({
    // In the raised forest the rings are the raised ones, as Number Canopy's board draws them (play/canopyStage.ts).
    world: 'w1', look, ...(learning ? { rings: ride.on ? createRaisedRingsSlot : createRingsSlot } : {}),
    ride: ride.on, ...(ride.on ? { gliderDesign: flightGlider(ride.outfit), raised: true } : {}),
  });
  if (framing) stage.setClearTop(framing.clearTop);
  return { round, stage, rest: 0, covered: false, learning, reduced, framing, ride };
}

/**
 * "Show me" for the new flight (issue #196): the child's own Islander on the glider (with `ride`, riding Tavi in their
 * outfit's saddle, #463) takes off, glides
 * down to brush the soft leaves and lifts through two openings (Number Canopy: waits by three rings and
 * flies through the answer, twice). It is a round of the real game, played by scripted taps (lesson.ts)
 * and drawn by the game's own forest (scene.ts); each tap shows as a ring where a finger would go. It
 * loops with a soft fade and makes no sounds. Number Canopy's sum stands in the sky at the top right, clear of every
 * ring, the glider and the tap at every size (lessonSum.ts, issue #408). With Reduce Motion it is one still, drawn once. Nothing
 * is built until the sheet draws it, and everything goes when the sheet closes or the app leaves the
 * foreground; becoming active again starts the lesson from the beginning.
 */
export function FlightShowMe({ learning, active = true, ride: on = false, outfit = 'island' }: { learning: boolean; active?: boolean; ride?: boolean; outfit?: OutfitId }) {
  const reduced = useReducedMotion();
  const ride = useMemo<Ride>(() => ({ on, outfit }), [on, outfit]);
  // The picture is sized so all of it shows above the sheet's pinned start button.
  const { width: pictureWidth, height: pictureHeight } = useLessonBox(WIDE_LESSON);
  const { fontScale } = useWindowDimensions();
  // Number Canopy's sum and the lesson's framing round it, for this picture at this text size. Under Reduce Motion the
  // still is drawn once and the GL surface doesn't draw again for a text-size change alone, so it is framed for the
  // largest the sum grows to: any text size then fits above the same still.
  const frameScale = reduced ? LESSON_SUM.maxScale : fontScale;
  const framing = useMemo(() => (learning ? lessonSumLayout({ width: pictureWidth, height: pictureHeight }, frameScale) : null), [learning, pictureWidth, pictureHeight, frameScale]);
  // The sum as drawn, at this text size: anchored at the same corner, never bigger than the box the framing kept clear.
  const sumBox = useMemo(() => (learning ? lessonSumBox(lessonSums(), pictureWidth, fontScale) : null), [learning, pictureWidth, fontScale]);
  const tapSize = framing ? framing.tap : TAP_SIZE;
  // The look is kept as the sheet opened with it, as on the board.
  const islander = useActiveIslanderLook();
  const [look] = useState(islander);
  const [cover] = useState(() => new Animated.Value(0));
  const [tapGrow] = useState(() => new Animated.Value(0));
  const [tapX] = useState(() => new Animated.Value(-999));
  const [tapY] = useState(() => new Animated.Value(-999));
  const box = useRef({ width: 1, height: 1 });
  const showing = useRef<Showing | null>(null);
  /** The taps already shown, for the round on screen. */
  const shown = useRef<{ round: Round | null; taps: number }>({ round: null, taps: 0 });
  const rings = useRef<Mutable<FlightRingsExtra>>({ x: 0, numbers: [0, 0, 0], heights: [0, 0, 0], chosen: null, result: null });
  const heights = useRef<[number, number, number]>([0, 0, 0]);
  const ringResult = useRef<{ index: 0 | 1 | 2; right: boolean; clock: number }>({ index: 0, right: true, clock: 0 });
  const point = useRef({ screenX: 0, screenY: 0 });
  /** Number Canopy's sum, shown above the forest as the board shows it; it changes twice a showing. */
  const [sum, setSum] = useState<string | null>(null);
  const sumShown = useRef<string | null>(null);
  // The forest goes with the surface: when the sheet closes, the app leaves the foreground, or the lesson goes. A change of
  // lesson or motion setting is handled by the next frame instead (`frame`), so it can never undo a still already drawn:
  // Reduce Motion's answer can arrive after the surface has drawn its one still frame with it. Only a live surface leaves
  // anything to let go: with no surface there is no cleanup, so coming back never undoes the still the new surface draws.
  // A layout effect, as in the other games' lessons, so the reset always runs before the surface's next draw.
  useLayoutEffect(() => {
    if (!active) return;
    return () => {
      showing.current?.stage.dispose();
      showing.current = null;
      cover.stopAnimation();
      cover.setValue(0);
      tapGrow.stopAnimation();
      tapGrow.setValue(0);
      tapX.setValue(-999);
      tapY.setValue(-999);
    };
  }, [active, cover, tapGrow, tapX, tapY]);
  const fade = useCallback((to: number) => {
    Animated.timing(cover, { toValue: to, duration: LESSON_FADE * 1000, useNativeDriver: nativeDriver }).start();
  }, [cover]);

  /** Puts the tap ring on the ring the tap picks, or on the forest, for the latest layout. */
  const placeTap = useCallback((s: Showing) => {
    const { width, height } = box.current;
    if (s.round instanceof CanopyLessonRound) {
      const v = s.round.view(), ring = v.chosen ?? 1, size = s.framing?.tap ?? TAP_SIZE;
      projectFlightPoint(s.stage.world.currentView, v.x, v.rings.x, v.rings.heights[ring] - (s.framing?.drop ?? 0), point.current);
      tapX.setValue(point.current.screenX * width - size / 2);
      tapY.setValue(point.current.screenY * height - size / 2);
    } else {
      tapX.setValue(TAP_SPOT.x * width - TAP_SIZE / 2);
      tapY.setValue(TAP_SPOT.y * height - TAP_SIZE / 2);
    }
  }, [tapX, tapY]);
  // A layout can arrive after the first frame, or change on rotation or resize: a tap already
  // shown (the still one under Reduce Motion stays up) moves with it.
  const onLayout = useCallback((e: LayoutChangeEvent) => {
    box.current = { width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height };
    const s = showing.current;
    if (s && s.round.tapped > 0) placeTap(s);
  }, [placeTap]);

  /** Shows a tap: on the ring it picks, or anywhere on the forest. With Reduce Motion it stays, still. */
  const showTap = useCallback((s: Showing) => {
    placeTap(s);
    tapGrow.stopAnimation();
    if (reduced) tapGrow.setValue(s.framing ? STILL_RING_TAP : STILL_TAP);
    else {
      tapGrow.setValue(0);
      Animated.timing(tapGrow, { toValue: 1, duration: TAP_SHOW * 1000, useNativeDriver: nativeDriver }).start();
    }
  }, [reduced, placeTap, tapGrow]);

  const draw = useCallback((s: Showing, dt: number, w: number, h: number) => {
    if (s.round instanceof CanopyLessonRound) {
      // The rings and the glider are drawn lowered together by the framing's drop; the rules never see it.
      const v = s.round.view(), r = rings.current, drop = s.framing?.drop ?? 0, lowered = heights.current;
      for (let i = 0; i < 3; i++) lowered[i] = v.rings.heights[i] - drop;
      r.x = v.rings.x;
      r.numbers = v.rings.numbers;
      r.heights = lowered;
      r.chosen = v.chosen;
      if (v.result) {
        const res = ringResult.current;
        res.index = v.result.index;
        res.right = v.result.right;
        res.clock = v.result.seconds;
        r.result = res;
      } else r.result = null;
      s.stage.setRings(r);
      const drawn = s.round.run.stage(v);
      drawn.y = v.y - drop;
      s.stage.update(drawn, dt, w, h, reduced);
      const now = equation(v.question);
      if (now !== sumShown.current) {
        sumShown.current = now;
        setSum(now);
      }
    } else s.stage.update(s.round.view(), dt, w, h, reduced, undefined, s.round.take());
  }, [reduced, setSum]);

  const frame = useCallback((renderer: WebGLRenderer, w: number, h: number, dt: number) => {
    let s = showing.current;
    // A new size or text size frames Number Canopy's sum anew, and a change of lesson or motion setting needs its own
    // showing: the lesson starts again with it.
    const reframed = !!s && (s.framing !== framing || s.reduced !== reduced || s.learning !== learning || s.ride !== ride);
    if (s && reframed) {
      // A clean start: no cover left from a fade, and no tap left on the old picture.
      s.stage.dispose();
      cover.stopAnimation();
      cover.setValue(0);
      tapGrow.stopAnimation();
      tapGrow.setValue(0);
      tapX.setValue(-999);
      tapY.setValue(-999);
    }
    if (!s || reframed) {
      s = showing.current = show(learning, look, reduced, framing, ride);
      if (reduced) {
        // One still: the rules and the forest are run up to it, and it is drawn once.
        const still = s.round.script.still;
        for (let i = 0; i < 4000 && s.round.tick < still; i++) {
          s.round.seek(Math.min(still, s.round.tick + STILL_STEP * TICKS_PER_SECOND));
          draw(s, STILL_STEP, w, h);
        }
      }
    } else if (!reduced && s.round.done) {
      s.rest += dt;
      if (!s.covered && s.rest >= LESSON_REST) {
        s.covered = true;
        fade(1);
      } else if (s.covered && s.rest >= LESSON_REST + LESSON_FADE) {
        s.stage.dispose();
        s = showing.current = show(learning, look, reduced, framing, ride);
        fade(0);
      }
    }
    if (!reduced) s.round.advance(dt);
    // A finished showing holds its last pose: the forest gets no time while it rests.
    draw(s, reduced || s.round.done ? 0 : dt, w, h);
    s.stage.render(renderer);
    const before = shown.current.round === s.round ? shown.current.taps : 0;
    if (s.round.tapped > before) showTap(s);
    shown.current = { round: s.round, taps: s.round.tapped };
  }, [learning, look, reduced, framing, ride, fade, draw, showTap, cover, tapGrow, tapX, tapY]);

  const tapScale = tapGrow.interpolate({ inputRange: [0, 1], outputRange: [0.5, TAP_GROW] });
  const tapFade = tapGrow.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 0.95, 0] });
  return <View testID="flight-lesson" accessible accessibilityRole="image" onLayout={onLayout}
    accessibilityLabel={on ? (learning ? RIDE_CANOPY_LESSON_LABEL : RIDE_LESSON_LABEL) : learning ? CANOPY_LESSON_LABEL : FLIGHT_LESSON_LABEL}
    style={{ width: '100%', height: pictureHeight, borderRadius: 20, overflow: 'hidden', backgroundColor: '#F6C98B' }}>
    {active && <GLStage onFrame={frame} active={!reduced} testID="flight-lesson-gl"/>}
    {active && <Animated.View pointerEvents="none" testID="flight-lesson-tap" style={{
      position: 'absolute', left: 0, top: 0, width: tapSize, height: tapSize, borderRadius: tapSize / 2, borderWidth: 4, borderColor: '#FFFFFF',
      backgroundColor: 'rgba(255,255,255,.25)', opacity: reduced ? tapGrow : tapFade, transform: [{ translateX: tapX }, { translateY: tapY }, { scale: reduced ? 1 : tapScale }],
    }}/>}
    {learning && active && sum && sumBox ? <View pointerEvents="none" testID="flight-lesson-sum" style={{
      position: 'absolute', top: sumBox.y0, right: LESSON_SUM.inset, width: sumBox.x1 - sumBox.x0, height: sumBox.y1 - sumBox.y0,
      alignItems: 'center', justifyContent: 'center', borderRadius: 18, backgroundColor: '#FFF4DA', borderWidth: LESSON_SUM.border, borderColor: '#3E2A22',
    }}>
      <Text maxFontSizeMultiplier={LESSON_SUM.maxScale} numberOfLines={1} style={{ color: '#173D3A', fontSize: LESSON_SUM.size, fontWeight: '900', fontVariant: ['tabular-nums'] }}>{sum}</Text>
    </View> : null}
    <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: PAPER, opacity: cover }}/>
  </View>;
}
