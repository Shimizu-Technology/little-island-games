import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { Animated, PixelRatio, View, type TextStyle, type ViewStyle } from 'react-native';
import type { WebGLRenderer } from 'three';
import { nativeDriver, useReducedMotion } from '../../../../components/motion';
import { Text } from '../../../../components/Text';
import { useActiveIslanderLook } from '../../../../islander/active';
import { GLStage } from '../../../kit3d/GLStage';
import { lessonThumbScale, TALL_LESSON } from '../../../lessonBox';
import { useLessonBox } from '../../../useLessonBox';
import type { OutfitId } from '../../../progress';
import { groveView } from '../patrol/numberGrove';
import { patrolView } from '../patrol/view';
import { BURST_SECONDS } from '../three/bursts';
import type { GroveBurst } from '../three/frame';
import { GROVE_ACTORS } from '../three/look';
import type { CheerReason } from '../three/stance';
import { groveFraming, groveToScreen, ISLANDER_Y, screenPointsFromPixels, type GroveFraming } from '../three/view';
import { Effects } from './effects';
import { stageInsets } from './framing';
import { BADGE_LIFT, BADGE_MIN_PT, BADGE_U, PROMPT_Y } from './groveLayout';
import { NumberGroveStage } from './groveScene';
import { launcherFor } from './launchers';
import { GroveLessonRound, GROVE_LESSON, PatrolLessonRound, PATROL_LESSON } from './lesson';
import { cheerFor } from './reactions';
import { PatrolStage } from './scene';

/** Seconds the finished lesson rests before it fades and starts again. */
export const LESSON_REST = 1.2;
/** Seconds of each fade between one showing and the next. */
export const LESSON_FADE = 0.3;
/** Where the thumb rests on the sand: this far below the Islander's middle (u), in the thumb room the grove keeps. */
export const THUMB_BELOW = 45;
/**
 * The Reduce Motion still is laid out in steps of this many whole rules ticks (a sixtieth of a second each), so
 * the grove's effects see each moment as they would in play.
 */
const STILL_TICKS = 5;
const TICKS_PER_SECOND = 300;
const PAPER = '#FFFDF8';
/** The lesson draws no header, so its grove frames from the top of the picture, as a round does under the slim bar. */
const OVERLAY_TOP = 0;

/** What the lesson draws over the grove: the thumb, and in Number Grove the prompt and the number badges. */
export type LessonHud = {
  /** The picture's size in points, and where the thumb is (pt from its top left), or null while it is lifted. */
  width: number;
  height: number;
  thumb: { x: number; y: number; fade: number } | null;
  /** Number Grove only: the fact and where its top sits (pt), and each beetle's badge (pt), or null while that beetle wears none. */
  prompt: { text: string; y: number } | null;
  badges: ({ x: number; y: number; value: number } | null)[];
  badgeSize: number;
};
const EMPTY: LessonHud = { width: 0, height: 0, thumb: null, prompt: null, badges: [], badgeSize: 0 };
const round1 = (n: number) => Math.round(n);
const sameHud = (a: LessonHud, b: LessonHud) => JSON.stringify(a) === JSON.stringify(b);

type Arcade = { kind: 'arcade'; round: PatrolLessonRound; stage: PatrolStage; effects: Effects };
type Grove = { kind: 'grove'; round: GroveLessonRound; stage: NumberGroveStage; bursts: (GroveBurst & { at: number })[]; cheer: { reason: CheerReason; at: number } | null; matched: number };
type Showing = (Arcade | Grove) & { clock: number; rest: number; covered: boolean };

function show(learning: boolean, look: ReturnType<typeof useActiveIslanderLook>, outfit: OutfitId): Showing {
  const launcher = launcherFor(outfit);
  const base = { clock: 0, rest: 0, covered: false };
  if (learning) return { ...base, kind: 'grove', round: new GroveLessonRound(GROVE_LESSON), stage: new NumberGroveStage(look, { launcher }), bursts: [], cheer: null, matched: 0 };
  // The arcade lesson plays in World 1's own scenery, Coconut Cove.
  return { ...base, kind: 'arcade', round: new PatrolLessonRound(PATROL_LESSON), stage: new PatrolStage(look, { launcher, worlds: ['w1'] }), effects: new Effects() };
}

/** Draws one moment of a showing into its stage, `dt` seconds after the last, and gives back what to draw over it. */
function draw(s: Showing, framing: GroveFraming, outfit: OutfitId, reduced: boolean, dt: number): LessonHud {
  s.clock += dt;
  const t = s.clock, launcher = launcherFor(outfit), view = { width: framing.width, height: framing.height, overlayTop: OVERLAY_TOP, clock: t, reducedMotion: reduced, launcher };
  const at = (x: number, y: number) => groveToScreen(framing, x, y);
  if (s.kind === 'arcade') {
    const state = s.round.state, v = patrolView(state);
    s.effects.observe(v, state, t, false);
    s.stage.update(v, { ...view, cheer: null, fx: s.effects.frame(v, t) });
    const x = s.round.thumb, p = x === null ? null : at(x, ISLANDER_Y + THUMB_BELOW);
    return { ...EMPTY, width: framing.width, height: framing.height, thumb: p && { x: round1(p.x), y: round1(p.y), fade: 1 } };
  }
  const state = s.round.state, v = groveView(state);
  if (state.matched > s.matched) {
    // The sparkle ring where the beetle was netted, and the Islander cheers, as in a round.
    const b = v.beetles.find((x) => x.mode === 'net');
    if (b) s.bursts.push({ kind: 'ring', x: b.x, y: b.y, t: 0, seed: state.matched, at: t });
    const reason = cheerFor('wave-clear');
    if (reason) s.cheer = { reason, at: t };
  }
  s.matched = state.matched;
  s.bursts = s.bursts.filter((b) => t - b.at < BURST_SECONDS[b.kind]);
  s.stage.update(v, {
    ...view,
    cheer: s.cheer ? { reason: s.cheer.reason, t: t - s.cheer.at } : null,
    bursts: s.bursts.map((b) => ({ kind: b.kind, x: b.x, y: b.y, t: t - b.at, seed: b.seed })),
  });
  const tap = s.round.thumb, p = tap && at(tap.x, tap.y);
  return {
    width: framing.width,
    height: framing.height,
    thumb: p && tap ? { x: round1(p.x), y: round1(p.y), fade: Math.round((1 - tap.t) * 20) / 20 } : null,
    prompt: { text: state.prompt, y: round1(at(0, PROMPT_Y).y) },
    badges: v.beetles.map((b) => {
      if (b.mode !== 'hover' && b.mode !== 'enter') return null;
      const c = at(b.x, b.y - BADGE_LIFT);
      return { x: round1(c.x), y: round1(c.y), value: b.value };
    }),
    // Badges are sized as the Number Grove board sizes them.
    badgeSize: round1(Math.max(BADGE_MIN_PT, BADGE_U * framing.scale)),
  };
}

/**
 * "Show me" for the 3D Palm Patrol, played by the real rules (lesson.ts) and drawn by the game's own grove. In the
 * arcade a thumb on the sand below the child's own Islander slides them along the beach and holds to toss coconut
 * nets from Coco's launcher, in the chosen design, and a net catches a beetle as it swoops in. In Number Grove a
 * tap lands right on the beetle wearing the answer, and the Islander nets it. It loops with a soft fade and makes no
 * sounds. With Reduce Motion it is one still, drawn once. Nothing is built until the sheet draws it, and everything
 * goes when the sheet closes. While not active (the app in the background, or the sheet closing) there is no GL
 * surface at all, and becoming active again starts the lesson from the beginning.
 */
export function PalmLesson({ learning = false, outfit = 'island', active = true }: { learning?: boolean; outfit?: OutfitId; active?: boolean }) {
  const reduced = useReducedMotion();
  // The picture is sized so all of it shows above the sheet's pinned start button.
  const { height: pictureHeight } = useLessonBox(TALL_LESSON);
  // The look is kept as the sheet opened with it: a fresh profile's look is a new object on every render.
  const islander = useActiveIslanderLook();
  const [look] = useState(islander);
  const [cover] = useState(() => new Animated.Value(0));
  const [hud, setHud] = useState<LessonHud>(EMPTY);
  const shown = useRef<LessonHud>(EMPTY);
  const showing = useRef<Showing | null>(null);
  // A new lesson, look, outfit or motion setting, or coming back from inactive, starts a new showing on the next
  // drawn frame. The veil is lifted too: a fade cut short must not hide what comes next.
  // A layout effect, so it runs before that frame: an inactive stage draws its still only once, and must not draw it
  // from the old showing.
  useLayoutEffect(() => () => {
    showing.current?.stage.dispose();
    showing.current = null;
    shown.current = EMPTY;
    setHud(EMPTY);
    cover.stopAnimation();
    cover.setValue(0);
  }, [learning, look, outfit, reduced, active, cover]);
  const fade = useCallback((to: number) => {
    Animated.timing(cover, { toValue: to, duration: LESSON_FADE * 1000, useNativeDriver: nativeDriver }).start();
  }, [cover]);
  const publish = useCallback((next: LessonHud) => {
    if (sameHud(shown.current, next)) return;
    shown.current = next;
    setHud(next);
  }, []);

  const frame = useCallback((renderer: WebGLRenderer, w: number, h: number, dt: number) => {
    const pts = screenPointsFromPixels(w, h, PixelRatio.get());
    const framing = groveFraming(pts.width, pts.height, stageInsets(OVERLAY_TOP));
    let s = showing.current, next: LessonHud;
    if (!s) {
      s = showing.current = show(learning, look, outfit);
      if (reduced) {
        // One still: the rules and the grove are run up to it together, and it is drawn once.
        const still = s.round.lesson.still;
        for (let i = 0; i < 2000 && s.round.tick < still; i++) {
          const before = s.round.tick;
          s.round.seek(Math.min(still, before + STILL_TICKS));
          draw(s, framing, outfit, true, (s.round.tick - before) / TICKS_PER_SECOND);
        }
      }
    } else if (!reduced && s.round.done) {
      s.rest += dt;
      if (!s.covered && s.rest >= LESSON_REST) {
        s.covered = true;
        fade(1);
      } else if (s.covered && s.rest >= LESSON_REST + LESSON_FADE) {
        s.stage.dispose();
        s = showing.current = show(learning, look, outfit);
        fade(0);
      }
    }
    const playing = !reduced && !s.round.done;
    if (playing) s.round.advance(dt);
    // A finished showing holds its last moment: the grove gets no time while it rests.
    next = draw(s, framing, outfit, reduced, playing ? dt : 0);
    s.stage.render(renderer);
    publish(next);
  }, [learning, look, outfit, reduced, fade, publish]);

  const label = learning
    ? 'Three beetles wear numbers under a sum. A tap on the beetle with the answer, and your Islander tosses a coconut net that catches it.'
    : 'A thumb on the sand below your Islander slides them along the beach and holds to toss coconut nets. A net catches a beetle as it swoops in.';
  const b = hud.badgeSize;
  return <View testID="palm-lesson" accessible accessibilityRole="image" accessibilityLabel={label}
    style={{ width: '100%', height: pictureHeight, borderRadius: 20, overflow: 'hidden', backgroundColor: '#BFE6B0' }}>
    {active && <GLStage onFrame={frame} active={!reduced} testID="palm-lesson-gl"/>}
    {active && hud.prompt ? <View pointerEvents="none" testID="palm-lesson-prompt" style={[styles.prompt, { top: hud.prompt.y }]}>
      <Text maxFontSizeMultiplier={1} style={styles.promptText}>{hud.prompt.text}</Text>
    </View> : null}
    {active ? hud.badges.map((badge, i) => badge ? <View key={i} pointerEvents="none" testID={`palm-lesson-badge-${i + 1}`}
      style={[styles.badge, { width: b, height: b, borderRadius: b / 2, left: badge.x - b / 2, top: badge.y - b / 2 }]}>
      <Text maxFontSizeMultiplier={1} style={[styles.badgeText, { fontSize: Math.round(b * 0.56) }]}>{badge.value}</Text>
    </View> : null) : null}
    {active && hud.thumb ? <Thumb x={hud.thumb.x} y={hud.thumb.y} fade={hud.thumb.fade} scale={lessonThumbScale(pictureHeight)}/> : null}
    <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: PAPER, opacity: cover }}/>
  </View>;
}

/** The thumb's touch-point ring (pt) and the thumb itself, a soft rounded shape reaching up from below the picture. */
const THUMB_PT = 30;
/** A thumb pressing at (x, y): a ripple ring in the sand round the touch, and the thumb's tip on it. It shrinks toward the touch, which is above the middle of its box. */
function Thumb({ x, y, fade, scale }: { x: number; y: number; fade: number; scale: number }) {
  return <View pointerEvents="none" testID="palm-lesson-thumb" style={{ position: 'absolute', left: x - THUMB_PT, top: y - THUMB_PT, width: THUMB_PT * 2, height: THUMB_PT * 4, opacity: fade, alignItems: 'center', transform: scale < 1 ? [{ translateY: -THUMB_PT * (1 - scale) }, { scale }] : undefined }}>
    <View style={styles.ring}/>
    <View style={styles.thumb}/>
  </View>;
}

const styles: Record<string, ViewStyle & TextStyle> = {
  prompt: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  promptText: { color: '#173D4A', fontSize: 24, fontWeight: '900', fontVariant: ['tabular-nums'], backgroundColor: 'rgba(255,248,232,.92)', paddingHorizontal: 14, paddingVertical: 2, borderRadius: 14, overflow: 'hidden' },
  badge: { position: 'absolute', alignItems: 'center', justifyContent: 'center', backgroundColor: GROVE_ACTORS.badge, borderColor: GROVE_ACTORS.badgeRim, borderWidth: 3 },
  badgeText: { color: GROVE_ACTORS.badgeDigit, fontWeight: '900', fontVariant: ['tabular-nums'] },
  ring: { position: 'absolute', top: THUMB_PT * 0.25, width: THUMB_PT * 1.5, height: THUMB_PT * 1.5, borderRadius: THUMB_PT * 0.75, borderWidth: 3, borderColor: 'rgba(255,255,255,.85)' },
  thumb: { position: 'absolute', top: THUMB_PT * 0.55, width: THUMB_PT * 0.9, height: THUMB_PT * 3, borderRadius: THUMB_PT * 0.45, backgroundColor: 'rgba(255,248,232,.95)', borderWidth: 2, borderColor: '#173D4A' },
};
