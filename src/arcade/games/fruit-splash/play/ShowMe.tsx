/**
 * Fruit Splash's "Show me" picture: one of the lessons in play/lesson.ts, a real round played by its scripted swipes,
 * drawn by the 3D lagoon a round draws on (three/LagoonWorld.ts, with the child's own Islander holding the chosen
 * basket, and Flip), from the round's own frame (frame.ts `splashFrame`), with the finger drawn where it touches. It
 * lays out with the round's own view (lessonLayout.ts). It runs on the arcade's shared loop. Each showing plays the
 * lesson's clips in turn, rests on its last moment, then starts again with a new round.
 *
 * With Reduce Motion it is one still frame of the real run, the script's still: the GL surface draws it and then stops
 * drawing, and no frame of the lesson ticks. Reduce Motion is followed live, as every other 3D lesson follows it:
 * turned on mid-lesson, the picture goes to the still; turned off, a new showing of the real run starts. A new level or
 * basket starts a new showing too. While not active (the app in the background, or the sheet closing) there is no GL
 * surface at all and the lagoon and every GPU resource it made are freed; the showing holds where it was and goes on
 * from there when it is active again. Its frames never count into a round's frame meter: it has none.
 *
 * VoiceOver reads it as one picture, described in words (`splashLessonLabel`).
 *
 * It reads no save but the child's look, and writes none: no result, no stars, no basket choice. It makes no sounds.
 */
import React, { useEffect, useMemo, useState, type MutableRefObject } from 'react';
import { useWindowDimensions, View } from 'react-native';
import type { WebGLRenderer } from 'three';
import { useReducedMotion } from '../../../../components/motion';
import { useActiveIslanderLook } from '../../../../islander/active';
import { GLStage } from '../../../kit3d/GLStage';
import { useArcadeLoop } from '../../../loop';
import { lessonThumbScale, WIDE_LESSON } from '../../../lessonBox';
import type { OutfitId } from '../../../progress';
import type { ArcadeLevel } from '../../../types';
import { useLessonBox } from '../../../useLessonBox';
import type { SplashState } from '../splash/engine';
import { TICKS_PER_SECOND } from '../splash/tuning';
import { createSplashWorld } from './choose';
import { splashFrame } from './frame';
import { lessonAt, lessonFor, lessonLength, SplashLessonRound, type SplashLessonScript } from './lesson';
import { lessonThumb, splashLessonView } from './lessonLayout';
import { TrailMemory } from './trail';
import type { SplashView } from './view';

/** The finished lesson rests on its last moment for this many seconds before it starts again. */
export const LESSON_REST = 1.2;

/** One showing: its real round, and how far along what the lesson shows it is (ticks). */
export type Showing = { readonly round: SplashLessonRound; readonly shown: number; readonly carry: number; readonly rest: number };
export const startShowing = (script: SplashLessonScript): Showing => ({ round: new SplashLessonRound(script), shown: 0, carry: 0, rest: 0 });

/** `dt` seconds of the lesson: on through its clips, then its rest, then a new showing. */
export function showingStep(sh: Showing, dt: number): Showing {
  const script = sh.round.script, length = lessonLength(script);
  if (sh.shown >= length) return sh.rest + dt >= LESSON_REST ? startShowing(script) : { ...sh, rest: sh.rest + dt };
  const total = sh.carry + dt * TICKS_PER_SECOND, n = Math.floor(total + 1e-7), shown = Math.min(length, sh.shown + n);
  sh.round.seek(lessonAt(script, shown).tick);
  return { ...sh, shown, carry: total - n };
}

/** The Reduce Motion still: the real run up to the script's still tick. */
export function stillShowing(script: SplashLessonScript): Showing {
  const round = new SplashLessonRound(script);
  round.seek(script.still);
  return { round, shown: lessonLength(script), carry: 0, rest: 0 };
}

const keep = (sh: Showing) => sh;

/** What the lesson shows, for a screen reader: the whole lesson, or the one still under Reduce Motion. */
export function splashLessonLabel(script: SplashLessonScript, reduced: boolean): string {
  if (script.level === 'endless') return reduced
    ? 'A fruit has just been sliced, and its halves drop into the basket your Islander holds. The puffer fish beside it is left alone.'
    : 'Flip tosses a fruit, and one swipe slices it into the basket your Islander holds. A puffer fish is left alone and splashes back into the sea. Then one swipe slices two fruit at once: a big splash.';
  return reduced
    ? 'One swipe has just sliced two fruit at once: a big splash. Their halves drop into the basket your Islander holds, and Flip leaps.'
    : 'Flip tosses a fruit, and one swipe slices it. Its halves drop into the basket your Islander holds. Then one swipe slices two fruit at once: a big splash.';
}

type ShowMeProps = { level?: ArcadeLevel | 'endless'; outfit?: OutfitId; active?: boolean };

export function SplashShowMe({ level, outfit = 'island', active = true }: ShowMeProps) {
  const reduced = useReducedMotion(), script = lessonFor(level);
  // A new lesson, basket or motion setting is a new showing: the loop and the lagoon are built again from it.
  return <LessonShowing key={`${script.name}:${outfit}:${reduced ? 'still' : 'play'}`} script={script} outfit={outfit} active={active} reduced={reduced}/>;
}

function LessonShowing({ script, outfit, active, reduced }: { script: SplashLessonScript; outfit: OutfitId; active: boolean; reduced: boolean }) {
  const box = useLessonBox(WIDE_LESSON), { fontScale } = useWindowDimensions();
  const view = useMemo(() => splashLessonView(box.width, box.height, fontScale ?? 1), [box.width, box.height, fontScale]);
  // A still under Reduce Motion, whose loop never runs; otherwise the lesson plays on the shared loop.
  const [initial] = useState(() => (reduced ? stillShowing(script) : startShowing(script)));
  const { snapshot: sh, state } = useArcadeLoop<Showing, null>({ initial, step: (s, _i, dt) => showingStep(s, dt), reduce: keep, input: null, active: active && !reduced, measureBudget: false, shouldPublish: (a, b) => a !== b });
  // The lagoon reads the showing's round each frame, as a round's lagoon reads the board's state.
  const round = useMemo<MutableRefObject<SplashState>>(() => ({ get current() { return state.current.round.state; }, set current(_v) {} }), [state]);
  const finger = sh.round.finger, thumb = finger && lessonThumb(view, finger.x, finger.y);
  return (
    <View testID="splash-lesson" accessible accessibilityRole="image" accessibilityLabel={splashLessonLabel(script, reduced)} style={{ width: box.width, height: box.height, overflow: 'hidden', borderRadius: 16, backgroundColor: '#BFE6F2' }}>
      {active && <LessonLagoon state={round} view={view} outfit={outfit} reduced={reduced}/>}
      {active && thumb ? <View testID="splash-lesson-thumb" pointerEvents="none" style={{ position: 'absolute', left: thumb.x0, top: thumb.y0, width: thumb.x1 - thumb.x0, height: thumb.y1 - thumb.y0, borderRadius: (thumb.x1 - thumb.x0) / 2, backgroundColor: '#FFFFFFB3', borderWidth: Math.max(1.5, 2.5 * lessonThumbScale(box.height)), borderColor: '#173D4A' }}/> : null}
    </View>
  );
}

/**
 * The lagoon for one showing: the child's Islander in their saved look with the chosen basket, built once and freed when
 * the lesson goes. It draws each frame from the round's own state, through the round's own frame, and never meters.
 */
export function LessonLagoon({ state, view, outfit, reduced }: { state: MutableRefObject<SplashState>; view: SplashView; outfit: OutfitId; reduced: boolean }) {
  const look = useActiveIslanderLook();
  const [world] = useState(() => createSplashWorld(look, 'lagoon', outfit));
  useEffect(() => () => world.dispose(), [world]);
  const [lifted] = useState(() => new TrailMemory());
  // The stage keeps the latest of these, so each frame draws with this render's view and settings. Flip's clock is the
  // round's own time.
  const frame = (renderer: WebGLRenderer) => {
    const s = state.current;
    world.update(splashFrame(s, view, s.tick / TICKS_PER_SECOND, reduced, lifted.see(s)));
    world.render(renderer);
  };
  return <GLStage onFrame={frame} active={!reduced} testID="splash-lesson-gl"/>;
}
