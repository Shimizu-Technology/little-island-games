import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { Animated, View } from 'react-native';
import type { WebGLRenderer } from 'three';
import { nativeDriver, useReducedMotion } from '../../../../components/motion';
import { useActiveIslanderLook } from '../../../../islander/active';
import { GLStage } from '../../../kit3d/GLStage';
import { WIDE_LESSON } from '../../../lessonBox';
import { useLessonBox } from '../../../useLessonBox';
import type { OutfitId } from '../../../progress';
import { crossingLevel } from '../crossing/levels';
import { TICKS_PER_SECOND } from '../crossing/tuning';
import { LessonRound, lessonFor, type Lesson } from './lesson';
import { CrossingStage } from './scene';

/** Seconds the finished scene rests before it fades and starts again. */
export const LESSON_REST = 1.2;
/** Seconds of each fade between one showing and the next. */
export const LESSON_FADE = 0.3;
/** The still is laid out in steps this long, so the camera has followed the Islander to it. */
const STILL_STEP = 1 / 60;
const PAPER = '#FFFDF8';

type Showing = { round: LessonRound; stage: CrossingStage; rest: number; covered: boolean };

function show(lesson: Lesson, look: ReturnType<typeof useActiveIslanderLook>, outfit: OutfitId): Showing {
  const round = new LessonRound(lesson),
    level = crossingLevel(lesson.level)!;
  // No finish or best mark: the lesson is about the next few rows.
  return { round, stage: new CrossingStage(round.state, level.world, look, null, outfit), rest: 0, covered: false };
}

/**
 * "Show me" for Crab Crossing: the child's own Islander, with Kiko, crosses a road and rides a log
 * (Number Lagoon: hops onto the right number stones), played by the real rules (lesson.ts) and
 * drawn by the game's own 3D stage. It loops with a soft fade. With Reduce Motion it is one still,
 * drawn once. Nothing is built until the sheet draws it, and everything goes when the sheet closes.
 * While not active (the app in the background, or the sheet closing) there is no GL surface at all,
 * only the plain background, and becoming active again starts the lesson from the beginning.
 */
export function CrossingLesson({ learning, outfit = 'island', active = true }: { learning: boolean; outfit?: OutfitId; active?: boolean }) {
  const reduced = useReducedMotion();
  // The picture is sized so all of it shows above the sheet's pinned start button.
  const { height: pictureHeight } = useLessonBox(WIDE_LESSON);
  // The look is kept as the sheet opened with it: a fresh profile's look is a new object on every
  // render, and the look can't change while the sheet is open (as in the board).
  const islander = useActiveIslanderLook();
  const [look] = useState(islander);
  const lesson = lessonFor(learning);
  const [cover] = useState(() => new Animated.Value(0));
  const showing = useRef<Showing | null>(null);
  // A new lesson, look, outfit or motion setting, or coming back from inactive, starts a new showing
  // on the next drawn frame. The veil is lifted too: a fade cut short must not hide what comes next.
  // A layout effect, so it runs before that frame: an inactive stage draws its still only once, and must not draw it
  // from the old showing.
  useLayoutEffect(() => () => {
    showing.current?.stage.dispose();
    showing.current = null;
    cover.stopAnimation();
    cover.setValue(0);
  }, [lesson, look, outfit, reduced, active, cover]);
  const fade = useCallback((to: number) => {
    Animated.timing(cover, { toValue: to, duration: LESSON_FADE * 1000, useNativeDriver: nativeDriver }).start();
  }, [cover]);

  const frame = useCallback((renderer: WebGLRenderer, w: number, h: number, dt: number) => {
    let s = showing.current;
    if (!s) {
      s = showing.current = show(lesson, look, outfit);
      if (reduced) {
        // One still: the rules and the camera are run up to it, and it is drawn once.
        for (let i = 0; i < 2000 && s.round.tick < lesson.still; i++) {
          s.round.seek(Math.min(lesson.still, s.round.tick + STILL_STEP * TICKS_PER_SECOND));
          s.stage.update(s.round, STILL_STEP, w, h, true);
        }
      }
    } else if (!reduced && s.round.done) {
      s.rest += dt;
      if (!s.covered && s.rest >= LESSON_REST) {
        s.covered = true;
        fade(1);
      } else if (s.covered && s.rest >= LESSON_REST + LESSON_FADE) {
        s.stage.dispose();
        s = showing.current = show(lesson, look, outfit);
        fade(0);
      }
    }
    if (!reduced) s.round.advance(dt);
    s.stage.update(s.round, reduced ? 0 : dt, w, h, reduced);
    s.stage.render(renderer);
  }, [lesson, look, outfit, reduced, fade]);

  return <View testID="crossing-lesson" accessible accessibilityRole="image"
    accessibilityLabel={learning
      ? 'Your Islander walks along the sand and hops onto the stone with 1, then onto the stone with 2.'
      : 'Your Islander waits for a car to pass, hops over the road, rides a log across the water, and hops onto the sand. Kiko follows.'}
    style={{ width: '100%', height: pictureHeight, borderRadius: 20, overflow: 'hidden', backgroundColor: '#BFE6DF' }}>
    {active && <GLStage onFrame={frame} active={!reduced} testID="crossing-lesson-gl"/>}
    <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: PAPER, opacity: cover }}/>
  </View>;
}
