import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { Animated, PixelRatio, useWindowDimensions, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { WebGLRenderer } from 'three';
import { nativeDriver, useReducedMotion } from '../../../../components/motion';
import { useActiveIslanderLook } from '../../../../islander/active';
import type { IslanderLook } from '../../../../islander/look';
import { coralIslander } from '../../../familyLearners';
import { GLStage } from '../../../kit3d/GLStage';
import type { OutfitId } from '../../../progress';
import { BeachWorld } from '../three/BeachWorld';
import type { Seat } from './controls';
import type { Court } from './court';
import { BeachEffects } from './effects';
import { beachFraming, courtToScreen, type BeachFraming } from './framing';
import { BeachHud } from './Hud';
import { drawnHud, sameDrawn, type DrawnHud } from './hudView';
import { TICKS_PER_SECOND } from './constants';
import { BeachLessonRound, lessonFor, THUMB_Y, type BeachLessonScript } from './lesson';
import { lessonBox, lessonFraming, lessonInsets, lessonPop } from './lessonLayout';
import { beachScene } from './scene';
import type { SpokenNames } from './voice';

/** The finished lesson rests on its last moment for this many seconds before it starts again. */
export const LESSON_REST = 1.2;
/** Each fade between one showing and the next lasts this many seconds. */
export const LESSON_FADE = 0.3;
/**
 * The Reduce Motion still is run up to in steps of this many whole rules ticks (a hundredth of a second each), so
 * the beach's effects see each moment as they would in play.
 */
const STILL_TICKS = 5;
const PAPER = '#FFFDF8';

/** This says where each end's thumb is drawn (pt from the picture's top left), or null while that thumb is lifted. */
export type LessonThumbs = readonly [{ x: number; y: number } | null, { x: number; y: number } | null];
const NO_THUMBS: LessonThumbs = [null, null];
const sameThumbs = (a: LessonThumbs, b: LessonThumbs) => a.every((t, i) => (t === null ? b[i] === null : b[i] !== null && b[i]!.x === t.x && b[i]!.y === t.y));

/** This is Counting Coast's score line in the lesson: the board's own HUD for this moment, and where it stands. */
type Count = { readonly framing: BeachFraming; readonly drawn: DrawnHud };
/** The lesson has no Family Setup names, so its score line names the child "You" against Bibi, or the two players by number. */
const NAMES: Record<'solo' | 'together', SpokenNames> = { solo: ['You', 'Bibi'], together: ['Player 1', 'Player 2'] };
/** A lesson's HUD has no Finish to press. */
const noFinish = () => {};

/** Each showing of the lesson has its real round, the effects tracker that reads it, and its own clock. */
type Showing = { round: BeachLessonRound; fx: BeachEffects; clock: number; rest: number; covered: boolean };
const show = (script: BeachLessonScript): Showing => ({ round: new BeachLessonRound(script), fx: new BeachEffects(), clock: 0, rest: 0, covered: false });

/** This runs a new showing's real round, and its effects, straight on to the script's still, a few ticks at a time. */
function runToStill(s: Showing) {
  const still = s.round.lesson.still;
  for (let i = 0; i < 10_000 && s.round.tick < still; i++) {
    const before = s.round.tick;
    s.round.seek(Math.min(still, before + STILL_TICKS));
    if (s.round.tick === before) break;
    s.clock += (s.round.tick - before) / TICKS_PER_SECOND;
    s.fx.step(s.round.state, s.round.heard, s.clock);
  }
}

export type BeachLessonProps = {
  /** When this is set, both Islanders rally from opposite ends; otherwise the solo lesson plays against Bibi. */
  together?: boolean;
  /**
   * This is how many points each splash counts on the level the sheet teaches (court.ts). By twos or by fives, the
   * lesson is Counting Coast's own for that count, with the score over the beach. By ones, it is World 1's.
   */
  countBy?: Court['countBy'];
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
 * Islander, and both Islanders rally from opposite ends. Counting Coast's lesson also draws the board's own score line,
 * its "Count +2" or "Count +5" and the same count on each splash (Hud.tsx), worked out from the round as a match's are.
 *
 * It loops with a soft fade and makes no sounds. With Reduce Motion it is one still frame of the real run, as every
 * other 3D lesson is: the round is run up to the script's still and drawn once, with the board's Reduce Motion look,
 * and the GL surface then stops drawing. Nothing is built until the sheet draws it. While not active (the app in the
 * background, or the sheet closing) there is no GL surface at all and the beach and every GPU resource it made are
 * freed; the lesson holds where it was and goes on from there when it is active again, except that a showing already
 * fading out starts again from the beginning. Everything goes when the sheet closes.
 */
export function BeachLesson({ together = false, countBy = 1, outfit = 'island', active = true }: BeachLessonProps) {
  const reduced = useReducedMotion();
  const script = lessonFor(countBy, together);
  // The look is kept as the sheet opened with it: a fresh profile's look is a new object on every render.
  const islander = useActiveIslanderLook();
  const [look] = useState<IslanderLook>(islander);
  const [cover] = useState(() => new Animated.Value(0));
  const [thumbs, setThumbs] = useState<LessonThumbs>(NO_THUMBS);
  const shown = useRef<LessonThumbs>(NO_THUMBS);
  const [count, setCount] = useState<Count | null>(null);
  const counted = useRef<Count | null>(null);
  const showing = useRef<Showing | null>(null);
  const world = useRef<BeachWorld | null>(null);
  // The picture is sized so the whole court shows above the sheet's pinned start button (lessonLayout.ts).
  const { width: screenW, height: screenH, fontScale } = useWindowDimensions(), { top: insetTop, bottom: insetBottom } = useSafeAreaInsets();
  const box = lessonBox({ width: screenW, height: screenH, insets: { top: insetTop, bottom: insetBottom }, fontScale });

  // A new lesson, paddle design or motion setting starts a new showing on the next drawn frame. This and the next are
  // layout effects, so they run before that frame: an inactive stage draws its still only once, and must not draw it
  // from the old showing or have it cleared after.
  useLayoutEffect(() => () => {
    showing.current = null;
  }, [script, outfit, reduced]);
  // The beach is freed whenever its surface goes: on becoming inactive, on any change that builds a new one, and
  // when the sheet closes. The veil is lifted too, so a fade cut short never hides what comes next, and a showing that
  // was already fading out is dropped, so coming back starts the next showing instead of an uncovered last moment.
  useLayoutEffect(() => () => {
    if (showing.current?.covered) showing.current = null;
    world.current?.dispose();
    world.current = null;
    shown.current = NO_THUMBS;
    setThumbs(NO_THUMBS);
    counted.current = null;
    setCount(null);
    cover.stopAnimation();
    cover.setValue(0);
  }, [look, script, outfit, reduced, active, cover]);

  const fade = useCallback((to: number) => {
    Animated.timing(cover, { toValue: to, duration: LESSON_FADE * 1000, useNativeDriver: nativeDriver }).start();
  }, [cover]);

  const frame = useCallback((renderer: WebGLRenderer, w: number, h: number, dt: number) => {
    const ratio = PixelRatio.get(), width = w / ratio, height = h / ratio;
    const beach = (world.current ??= new BeachWorld(look, together ? coralIslander : null, { designs: [outfit] }));
    let s = showing.current;
    if (!s) {
      s = showing.current = show(script);
      // With Reduce Motion the real run goes straight on to its still, which every frame after this draws again.
      if (reduced) runToStill(s);
    } else if (!reduced && s.round.done) {
      s.rest += dt;
      if (!s.covered && s.rest >= LESSON_REST) {
        s.covered = true;
        fade(1);
      } else if (s.covered && s.rest >= LESSON_REST + LESSON_FADE) {
        s = showing.current = show(script);
        fade(0);
      }
    }
    // A finished showing holds its last moment, and the still holds its own: the beach gets no time in either.
    if (!reduced) {
      if (!s.round.done) {
        s.round.advance(dt);
        s.clock += dt;
      } else s.round.advance(0);
      s.fx.step(s.round.state, s.round.heard, s.clock);
    }
    // The lesson draws no header and has no safe areas. The court is framed by the board's own rule (`beachFraming`),
    // which in a picture at least as tall as it is wide keeps the 48 pt top bar in a solo match and the right rail in a
    // two-player one, so the beach sits as it does in a match. A wider picture keeps a little sand at each end for
    // the thumbs (lessonLayout.ts). The thumbs are placed by the same framing, so they line up with the beach.
    const insets = lessonInsets(width, height);
    const state = s.round.state;
    beach.update(beachScene(state, { width, height, insets, clock: s.clock, reducedMotion: reduced, design: outfit, fx: s.fx.frame(state, reduced) }));
    beach.render(renderer);

    const framing = beachFraming(width, height, insets, state.mode);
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
    if (countBy !== 1) {
      const own = lessonFraming(framing), drawn = drawnHud(state, own);
      const now: Count = { framing: own, drawn: { ...drawn, pops: drawn.pops.map(pop => lessonPop(own, pop)) } };
      if (!sameDrawn(counted.current, now)) {
        counted.current = now;
        setCount(now);
      }
    }
  }, [look, together, countBy, script, outfit, reduced, fade]);

  return <View testID="beach-lesson" accessible accessibilityRole="image" accessibilityLabel={lessonLabel(countBy, together, reduced)} style={[styles.frame, { height: box.height }]}>
    {active && <GLStage onFrame={frame} active={!reduced} testID="beach-lesson-gl"/>}
    {active && count ? <BeachHud framing={count.framing} drawn={count.drawn} mode={script.mode} names={NAMES[script.mode]} freePlay={false} ownPause={false}
      active={active} over={false} reduced={reduced} onFinish={noFinish}/> : null}
    {active && thumbs[0] ? <Thumb seat={0} x={thumbs[0].x} y={thumbs[0].y}/> : null}
    {active && thumbs[1] ? <Thumb seat={1} x={thumbs[1].x} y={thumbs[1].y}/> : null}
    <Animated.View pointerEvents="none" style={[styles.fill, { backgroundColor: PAPER, opacity: cover }]}/>
  </View>;
}

/** This says what the lesson shows, for a screen reader: the whole lesson, or the one still under Reduce Motion. */
function lessonLabel(countBy: Court['countBy'], together: boolean, reduced: boolean): string {
  if (countBy !== 1) {
    if (reduced) return together
      ? `The ball has just splashed past Player 2’s paddle. The splash counts ${countBy}, so Player 1’s score is ${countBy}.`
      : `The ball has just splashed past Bibi’s paddle. The splash counts ${countBy}, so your score is ${countBy}.`;
    return together
      ? `Player 1 slides their paddle through the ball as it hits, so the ball flies off at an angle, past Player 2’s paddle. The splash counts ${countBy}, so Player 1’s score is ${countBy}. Then Player 2 sends the next ball back.`
      : `Your Islander slides the paddle through the ball as it hits, so the ball flies off at an angle, past Bibi’s paddle. The splash counts ${countBy}, so your score is ${countBy}. Then the ball drops back in on its shrinking ring.`;
  }
  if (reduced) return together
    ? 'Two Islanders rally from opposite ends of the beach. Player 2 has just slid their paddle in front of the ball and sent it back down to Player 1.'
    : 'Your Islander has just slid the paddle through the ball as it hit, so the ball flies off at an angle, up the beach toward Bibi’s end.';
  return together
    ? 'Two Islanders rally from opposite ends of the beach. Each player slides their own paddle in front of the ball, and the ball goes back and forth.'
    : 'Your Islander slides the paddle in front of the ball and keeps sliding as it hits, so the ball flies off at an angle, past Bibi’s paddle. Then the ball drops back in on its shrinking ring.';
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
  frame: { width: '100%', borderRadius: 20, overflow: 'hidden', backgroundColor: '#F3DDA8' },
  fill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 },
  ring: { position: 'absolute', top: THUMB_PT * 0.25, width: THUMB_PT * 1.5, height: THUMB_PT * 1.5, borderRadius: THUMB_PT * 0.75, borderWidth: 3, borderColor: 'rgba(255,255,255,.85)' },
  thumb: { position: 'absolute', top: THUMB_PT * 0.55, width: THUMB_PT * 0.9, height: THUMB_PT * 1.6, borderRadius: THUMB_PT * 0.45, backgroundColor: 'rgba(255,248,232,.95)', borderWidth: 2, borderColor: '#173D4A' },
};
