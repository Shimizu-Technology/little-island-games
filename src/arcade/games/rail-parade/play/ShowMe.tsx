import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { Animated, View } from 'react-native';
import type { WebGLRenderer } from 'three';
import { nativeDriver, useReducedMotion } from '../../../../components/motion';
import { useActiveIslanderLook } from '../../../../islander/active';
import { GLStage } from '../../../kit3d/GLStage';
import { TALL_LESSON } from '../../../lessonBox';
import { useLessonBox } from '../../../useLessonBox';
import type { OutfitId } from '../../../progress';
import { ParadeLessonRound, RAIL_LEARN_LESSON, RAIL_LESSON, type ParadeLessonScript } from './lesson';
import { ParadeStage } from './scene';

/** Seconds the finished garden rests before it fades and starts again. */
export const LESSON_REST = 1.2;
/** Seconds of each fade between one showing and the next. */
export const LESSON_FADE = 0.3;
/**
 * The still is laid out in steps of this many whole engine ticks (about a frame each), so the
 * camera and the walk have settled on it.
 */
const STILL_TICKS = 16;
const PAPER = '#FFFDF8';

type Showing = { round: ParadeLessonRound; stage: ParadeStage; rest: number; covered: boolean };

function show(look: ReturnType<typeof useActiveIslanderLook>, outfit: OutfitId, script: ParadeLessonScript): Showing {
  const round = new ParadeLessonRound(script);
  return { round, stage: new ParadeStage({ world: round.level.world, look, outfit }), rest: 0, covered: false };
}

/**
 * "Show me" for the 3D parade: the child's own Islander leads Rilla, in the chosen outfit, and a
 * chick through World 1's garden, swipes to turn into a mango and grows the line, played by the real
 * rules (lesson.ts) and drawn by the game's own garden (scene.ts). It loops with a soft fade and
 * makes no sounds. With Reduce Motion it is one still, drawn once. Nothing is built until the sheet
 * draws it, and everything goes when the sheet closes. While not active (the app in the background,
 * or the sheet closing) there is no GL surface at all, only the plain background, and becoming
 * active again starts the lesson from the beginning.
 */
export function ParadeLesson({ outfit = 'island', active = true, learning = false }: { outfit?: OutfitId; active?: boolean; learning?: boolean }) {
  const reduced = useReducedMotion();
  // The picture is sized so all of it shows above the sheet's pinned start button.
  const { height: pictureHeight } = useLessonBox(TALL_LESSON);
  // Clever Chicks shows one untimed swipe onto the next tile; every other level, the parade's turn into a mango.
  const script = learning ? RAIL_LEARN_LESSON : RAIL_LESSON;
  // The look is kept as the sheet opened with it: a fresh profile's look is a new object on every
  // render, and the look can't change while the sheet is open (as in the board).
  const islander = useActiveIslanderLook();
  const [look] = useState(islander);
  const [cover] = useState(() => new Animated.Value(0));
  const showing = useRef<Showing | null>(null);
  // A new look, outfit or motion setting, or coming back from inactive, starts a new showing on the
  // next drawn frame. The veil is lifted too: a fade cut short must not hide what comes next.
  // A layout effect, so it runs before that frame: an inactive stage draws its still only once, and must not draw it
  // from the old showing.
  useLayoutEffect(() => () => {
    showing.current?.stage.dispose();
    showing.current = null;
    cover.stopAnimation();
    cover.setValue(0);
  }, [look, outfit, reduced, active, cover, script]);
  const fade = useCallback((to: number) => {
    Animated.timing(cover, { toValue: to, duration: LESSON_FADE * 1000, useNativeDriver: nativeDriver }).start();
  }, [cover]);

  const frame = useCallback((renderer: WebGLRenderer, w: number, h: number, dt: number) => {
    let s = showing.current;
    if (!s) {
      s = showing.current = show(look, outfit, script);
      if (reduced) {
        // One still: the rules and the garden are run up to it, and it is drawn once.
        for (let i = 0; i < 2000 && s.round.tick < script.still; i++) {
          const before = s.round.tick;
          s.round.seek(Math.min(script.still, before + STILL_TICKS));
          // The garden gets exactly the time the rules took.
          s.stage.update(s.round.state, (s.round.tick - before) / 1000, w, h, true);
        }
      }
    } else if (!reduced && s.round.done) {
      s.rest += dt;
      if (!s.covered && s.rest >= LESSON_REST) {
        s.covered = true;
        fade(1);
      } else if (s.covered && s.rest >= LESSON_REST + LESSON_FADE) {
        s.stage.dispose();
        s = showing.current = show(look, outfit, script);
        fade(0);
      }
    }
    if (!reduced) s.round.advance(dt);
    // A finished showing holds its last pose: the garden gets no time while it rests.
    s.stage.update(s.round.state, reduced || s.round.done ? 0 : dt, w, h, reduced);
    s.stage.render(renderer);
  }, [look, outfit, reduced, fade, script]);

  return <View testID="parade-lesson" accessible accessibilityRole="image"
    accessibilityLabel={learning
      ? 'Your Islander waits in the garden. One swipe steps them one square and they wait again; one more swipe steps them onto the 1, and a chick joins the parade.'
      : 'Your Islander leads Rilla and a chick across the garden. A swipe turns them into a mango, and each mango brings one more chick into the parade.'}
    style={{ width: '100%', height: pictureHeight, borderRadius: 20, overflow: 'hidden', backgroundColor: '#BFE6B0' }}>
    {active && <GLStage onFrame={frame} active={!reduced} testID="parade-lesson-gl"/>}
    <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: PAPER, opacity: cover }}/>
  </View>;
}
