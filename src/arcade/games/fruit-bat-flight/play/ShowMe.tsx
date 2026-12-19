import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, View, type LayoutChangeEvent } from 'react-native';
import type { WebGLRenderer } from 'three';
import { nativeDriver, useReducedMotion } from '../../../../components/motion';
import { useActiveIslanderLook } from '../../../../islander/active';
import { Text } from '../../../../components/Text';
import { GLStage } from '../../../kit3d/GLStage';
import { WIDE_LESSON } from '../../../lessonBox';
import { useLessonBox } from '../../../useLessonBox';
import { equation } from '../../scrolling/content';
import { TICKS_PER_SECOND } from '../flight/tuning';
import { createRingsSlot, type FlightRingsExtra } from '../three/rings';
import { projectFlightPoint } from '../three/view';
import { CanopyLessonRound, FlightLessonRound, canopyLesson, flightLesson } from './lesson';
import { CANOPY_LESSON_LABEL, FLIGHT_LESSON_LABEL } from './lessonWords';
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
const TAP_SIZE = 56;
const PAPER = '#FFFDF8';

type Round = FlightLessonRound | CanopyLessonRound;
type Showing = { round: Round; stage: FlightStage; rest: number; covered: boolean };
type Mutable<T> = { -readonly [K in keyof T]: T[K] };

function show(learning: boolean, look: ReturnType<typeof useActiveIslanderLook>): Showing {
  // Sunset Forest's scenery for both, as the boards draw them in this build.
  const round = learning ? new CanopyLessonRound(canopyLesson()) : new FlightLessonRound(flightLesson());
  const stage = new FlightStage({ world: 'w1', look, ...(learning ? { rings: createRingsSlot } : {}) });
  return { round, stage, rest: 0, covered: false };
}

/**
 * "Show me" for the new flight (issue #196): the child's own Islander on the glider takes off, glides
 * down to brush the soft leaves and lifts through two openings (Number Canopy: waits by three rings and
 * flies through the answer, twice). It is a round of the real game, played by scripted taps (lesson.ts)
 * and drawn by the game's own forest (scene.ts); each tap shows as a ring where a finger would go. It
 * loops with a soft fade and makes no sounds. With Reduce Motion it is one still, drawn once. Nothing
 * is built until the sheet draws it, and everything goes when the sheet closes or the app leaves the
 * foreground; becoming active again starts the lesson from the beginning.
 */
export function FlightShowMe({ learning, active = true }: { learning: boolean; active?: boolean }) {
  const reduced = useReducedMotion();
  // The picture is sized so all of it shows above the sheet's pinned start button.
  const { width: pictureWidth, height: pictureHeight } = useLessonBox(WIDE_LESSON);
  // In a short, wide picture the rings reach up beside a centred sum, so the sum goes in the clear sky on the left.
  const sumOnLeft = pictureWidth > pictureHeight * 1.5;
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
  const ringResult = useRef<{ index: 0 | 1 | 2; right: boolean; clock: number }>({ index: 0, right: true, clock: 0 });
  const point = useRef({ screenX: 0, screenY: 0 });
  /** Number Canopy's sum, shown above the forest as the board shows it; it changes twice a showing. */
  const [sum, setSum] = useState<string | null>(null);
  const sumShown = useRef<string | null>(null);
  useEffect(() => () => {
    showing.current?.stage.dispose();
    showing.current = null;
    cover.stopAnimation();
    cover.setValue(0);
    tapGrow.stopAnimation();
    tapGrow.setValue(0);
  }, [learning, look, reduced, active, cover, tapGrow]);
  const fade = useCallback((to: number) => {
    Animated.timing(cover, { toValue: to, duration: LESSON_FADE * 1000, useNativeDriver: nativeDriver }).start();
  }, [cover]);

  /** Puts the tap ring on the ring the tap picks, or on the forest, for the latest layout. */
  const placeTap = useCallback((s: Showing) => {
    const { width, height } = box.current;
    if (s.round instanceof CanopyLessonRound) {
      const v = s.round.view(), ring = v.chosen ?? 1;
      projectFlightPoint(s.stage.world.currentView, v.x, v.rings.x, v.rings.heights[ring], point.current);
      tapX.setValue(point.current.screenX * width - TAP_SIZE / 2);
      tapY.setValue(point.current.screenY * height - TAP_SIZE / 2);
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
    if (reduced) tapGrow.setValue(0.5);
    else {
      tapGrow.setValue(0);
      Animated.timing(tapGrow, { toValue: 1, duration: TAP_SHOW * 1000, useNativeDriver: nativeDriver }).start();
    }
  }, [reduced, placeTap, tapGrow]);

  const draw = useCallback((s: Showing, dt: number, w: number, h: number) => {
    if (s.round instanceof CanopyLessonRound) {
      const v = s.round.view(), r = rings.current;
      r.x = v.rings.x;
      r.numbers = v.rings.numbers;
      r.heights = v.rings.heights;
      r.chosen = v.chosen;
      if (v.result) {
        const res = ringResult.current;
        res.index = v.result.index;
        res.right = v.result.right;
        res.clock = v.result.seconds;
        r.result = res;
      } else r.result = null;
      s.stage.setRings(r);
      s.stage.update(s.round.run.stage(v), dt, w, h, reduced);
      const now = equation(v.question);
      if (now !== sumShown.current) {
        sumShown.current = now;
        setSum(now);
      }
    } else s.stage.update(s.round.view(), dt, w, h, reduced, undefined, s.round.take());
  }, [reduced, setSum]);

  const frame = useCallback((renderer: WebGLRenderer, w: number, h: number, dt: number) => {
    let s = showing.current;
    if (!s) {
      s = showing.current = show(learning, look);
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
        s = showing.current = show(learning, look);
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
  }, [learning, look, reduced, fade, draw, showTap]);

  const tapScale = tapGrow.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1.4] });
  const tapFade = tapGrow.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 0.95, 0] });
  return <View testID="flight-lesson" accessible accessibilityRole="image" onLayout={onLayout}
    accessibilityLabel={learning ? CANOPY_LESSON_LABEL : FLIGHT_LESSON_LABEL}
    style={{ width: '100%', height: pictureHeight, borderRadius: 20, overflow: 'hidden', backgroundColor: '#F6C98B' }}>
    {active && <GLStage onFrame={frame} active={!reduced} testID="flight-lesson-gl"/>}
    {active && <Animated.View pointerEvents="none" testID="flight-lesson-tap" style={{
      position: 'absolute', left: 0, top: 0, width: TAP_SIZE, height: TAP_SIZE, borderRadius: TAP_SIZE / 2, borderWidth: 4, borderColor: '#FFFFFF',
      backgroundColor: 'rgba(255,255,255,.25)', opacity: reduced ? tapGrow : tapFade, transform: [{ translateX: tapX }, { translateY: tapY }, { scale: reduced ? 1 : tapScale }],
    }}/>}
    {learning && active && sum ? <View pointerEvents="none" testID="flight-lesson-sum" style={{ position: 'absolute', top: 10, ...(sumOnLeft ? { left: 12 } : { alignSelf: 'center' }), paddingHorizontal: 16, paddingVertical: 4, borderRadius: 18, backgroundColor: '#FFF4DA', borderWidth: 2, borderColor: '#3E2A22' }}>
      <Text maxFontSizeMultiplier={1.3} style={{ color: '#173D3A', fontSize: 22, fontWeight: '900', fontVariant: ['tabular-nums'] }}>{sum}</Text>
    </View> : null}
    <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: PAPER, opacity: cover }}/>
  </View>;
}
