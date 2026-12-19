import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, PixelRatio, View, type ViewStyle } from 'react-native';
import type { WebGLRenderer } from 'three';
import { nativeDriver, useReducedMotion } from '../../../../components/motion';
import { useActiveIslanderLook } from '../../../../islander/active';
import type { IslanderLook } from '../../../../islander/look';
import { coralIslander } from '../../../familyLearners';
import { GLStage } from '../../../kit3d/GLStage';
import type { OutfitId } from '../../../progress';
import { BeachWorld } from '../three/BeachWorld';
import type { Seat } from './controls';
import { BeachEffects } from './effects';
import { beachFraming, courtToScreen } from './framing';
import { BeachLessonRound, SOLO_LESSON, THUMB_Y, TOGETHER_LESSON } from './lesson';
import { beachScene } from './scene';

/** The finished lesson rests on its last moment for this many seconds before it starts again. */
export const LESSON_REST = 1.2;
/** Each fade between one showing and the next lasts this many seconds. With Reduce Motion the next showing starts with no fade. */
export const LESSON_FADE = 0.3;
const PAPER = '#FFFDF8';
/** The lesson draws no header and no safe areas: the court frames inside the picture's own edges. */
const NO_INSETS = { top: 0, bottom: 0, left: 0, right: 0 } as const;

/** This says where each end's thumb is drawn (pt from the picture's top left), or null while that thumb is lifted. */
export type LessonThumbs = readonly [{ x: number; y: number } | null, { x: number; y: number } | null];
const NO_THUMBS: LessonThumbs = [null, null];
const sameThumbs = (a: LessonThumbs, b: LessonThumbs) => a.every((t, i) => (t === null ? b[i] === null : b[i] !== null && b[i]!.x === t.x && b[i]!.y === t.y));

/** Each showing of the lesson has its real round, the effects tracker that reads it, and its own clock. */
type Showing = { round: BeachLessonRound; fx: BeachEffects; clock: number; rest: number; covered: boolean };
const show = (together: boolean): Showing => ({ round: new BeachLessonRound(together ? TOGETHER_LESSON : SOLO_LESSON), fx: new BeachEffects(), clock: 0, rest: 0, covered: false });

export type BeachLessonProps = {
  /** When this is set, both Islanders rally from opposite ends; otherwise the solo lesson plays against Bibi. */
  together?: boolean;
  /** This is Seat 0's paddle design, from the child's saved unlock. */
  outfit?: OutfitId;
  active?: boolean;
};

/**
 * "Show me" for the 3D Beach Ball (spec-beach-ball: "Real-engine Show me lesson"), played by the real rules
 * (lesson.ts) and drawn by the game's own beach (three/BeachWorld.ts) with its living effects (effects.ts), the
 * same way the board draws a match. The child's own saved Islander stands at the bottom paddle holding their chosen
 * paddle design. Solo, a thumb on the sand slides the paddle in front of the ball and keeps sliding as it hits, the
 * angled shot gets past Bibi's driftwood paddle, and the ball comes back on its shrinking drop-in ring. With two
 * players, Player 2's Islander follows the board's rule for a match with no saved learner given, the neutral coral
 * Islander, and both Islanders rally from opposite ends.
 *
 * It loops with a soft fade and makes no sounds. With Reduce Motion it is drawn as the board draws a match under
 * Reduce Motion: the ball, paddles, thumbs and the steady drop-in ring still move, every decorative effect is gone,
 * and the next showing starts with no fade. Nothing is built until the sheet draws it. While not active (the app in
 * the background, or the sheet closing) there is no GL surface at all and the beach and every GPU resource it made
 * are freed; the lesson holds where it was and goes on from there when it is active again. Everything goes when the
 * sheet closes.
 */
export function BeachLesson({ together = false, outfit = 'island', active = true }: BeachLessonProps) {
  const reduced = useReducedMotion();
  // The look is kept as the sheet opened with it: a fresh profile's look is a new object on every render.
  const islander = useActiveIslanderLook();
  const [look] = useState<IslanderLook>(islander);
  const [cover] = useState(() => new Animated.Value(0));
  const [thumbs, setThumbs] = useState<LessonThumbs>(NO_THUMBS);
  const shown = useRef<LessonThumbs>(NO_THUMBS);
  const showing = useRef<Showing | null>(null);
  const world = useRef<BeachWorld | null>(null);

  // A new lesson, paddle design or motion setting starts a new showing on the next drawn frame.
  useEffect(() => () => {
    showing.current = null;
  }, [together, outfit, reduced]);
  // The beach is freed whenever its surface goes: on becoming inactive, on any change that builds a new one, and
  // when the sheet closes. The veil is lifted too, so a fade cut short never hides what comes next.
  useEffect(() => () => {
    world.current?.dispose();
    world.current = null;
    shown.current = NO_THUMBS;
    setThumbs(NO_THUMBS);
    cover.stopAnimation();
    cover.setValue(0);
  }, [look, together, outfit, reduced, active, cover]);

  const fade = useCallback((to: number) => {
    Animated.timing(cover, { toValue: to, duration: LESSON_FADE * 1000, useNativeDriver: nativeDriver }).start();
  }, [cover]);

  const frame = useCallback((renderer: WebGLRenderer, w: number, h: number, dt: number) => {
    const ratio = PixelRatio.get(), width = w / ratio, height = h / ratio;
    const beach = (world.current ??= new BeachWorld(look, together ? coralIslander : null, { designs: [outfit] }));
    let s = showing.current;
    if (!s) s = showing.current = show(together);
    else if (s.round.done) {
      s.rest += dt;
      if (reduced && s.rest >= LESSON_REST) s = showing.current = show(together);
      else if (!reduced && !s.covered && s.rest >= LESSON_REST) {
        s.covered = true;
        fade(1);
      } else if (!reduced && s.covered && s.rest >= LESSON_REST + LESSON_FADE) {
        s = showing.current = show(together);
        fade(0);
      }
    }
    // A finished showing holds its last moment: the beach gets no time while it rests.
    const moving = !s.round.done;
    if (moving) {
      s.round.advance(dt);
      s.clock += dt;
    } else s.round.advance(0);
    const state = s.round.state;
    s.fx.step(state, s.round.heard, s.clock);
    beach.update(beachScene(state, { width, height, insets: NO_INSETS, clock: s.clock, reducedMotion: reduced, design: outfit, fx: s.fx.frame(state, reduced) }));
    beach.render(renderer);

    const framing = beachFraming(width, height, NO_INSETS, state.mode);
    const at = (seat: Seat) => {
      const x = s!.round.thumb(seat);
      if (x === null) return null;
      const p = courtToScreen(framing, x, THUMB_Y[seat]);
      return { x: Math.round(p.x), y: Math.round(p.y) };
    };
    const next: LessonThumbs = [at(0), at(1)];
    if (!sameThumbs(shown.current, next)) {
      shown.current = next;
      setThumbs(next);
    }
  }, [look, together, outfit, reduced, fade]);

  const label = together
    ? 'Two Islanders rally from opposite ends of the beach. Each player slides their own paddle in front of the ball, and the ball goes back and forth.'
    : 'Your Islander slides the paddle in front of the ball and keeps sliding as it hits, so the ball flies off at an angle, past Bibi’s paddle. Then the ball drops back in on its shrinking ring.';
  return <View testID="beach-lesson" accessible accessibilityRole="image" accessibilityLabel={label} style={styles.frame}>
    {active && <GLStage onFrame={frame} active testID="beach-lesson-gl"/>}
    {active && thumbs[0] ? <Thumb seat={0} x={thumbs[0].x} y={thumbs[0].y}/> : null}
    {active && thumbs[1] ? <Thumb seat={1} x={thumbs[1].x} y={thumbs[1].y}/> : null}
    <Animated.View pointerEvents="none" style={[styles.fill, { backgroundColor: PAPER, opacity: cover }]}/>
  </View>;
}

/** This is the size of the thumb's touch-point ring, in points. */
const THUMB_PT = 26;
/**
 * A thumb pressing the sand at (x, y): a ripple ring round the touch, and the thumb reaching in from that player's
 * own end of the picture, from below for Player 1 and from above for Player 2.
 */
function Thumb({ seat, x, y }: { seat: Seat; x: number; y: number }) {
  return <View pointerEvents="none" testID={`beach-lesson-thumb-${seat + 1}`}
    style={{ position: 'absolute', left: x - THUMB_PT, top: y - THUMB_PT, width: THUMB_PT * 2, height: THUMB_PT * 2, alignItems: 'center', transform: seat === 1 ? [{ rotate: '180deg' }] : undefined }}>
    <View style={styles.ring}/>
    <View style={styles.thumb}/>
  </View>;
}

const styles: Record<string, ViewStyle> = {
  frame: { width: '100%', aspectRatio: 3 / 4, maxHeight: 420, borderRadius: 20, overflow: 'hidden', backgroundColor: '#F3DDA8' },
  fill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 },
  ring: { position: 'absolute', top: THUMB_PT * 0.25, width: THUMB_PT * 1.5, height: THUMB_PT * 1.5, borderRadius: THUMB_PT * 0.75, borderWidth: 3, borderColor: 'rgba(255,255,255,.85)' },
  thumb: { position: 'absolute', top: THUMB_PT * 0.55, width: THUMB_PT * 0.9, height: THUMB_PT * 1.6, borderRadius: THUMB_PT * 0.45, backgroundColor: 'rgba(255,248,232,.95)', borderWidth: 2, borderColor: '#173D4A' },
};
