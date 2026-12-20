import React, { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Animated, PixelRatio, useWindowDimensions, View, type TextStyle, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { WebGLRenderer } from 'three';
import { nativeDriver, useReducedMotion } from '../../../../components/motion';
import { Text } from '../../../../components/Text';
import { useActiveIslanderLook } from '../../../../islander/active';
import { GLStage } from '../../../kit3d/GLStage';
import type { OutfitId } from '../../../progress';
import { voyageSum } from '../cargo/pace';
import { cargoRowPreview, type CargoRowPreview } from '../cargo/voyage';
import { FRAME_CELLS, harborFraming, type HarborMode } from '../three/view';
import { CargoLessonRound, CARGO_LESSON, voyageLesson } from './lesson';
import { lessonBox, lessonReach, lessonSums, lessonThumb, THUMB_PT } from './lessonLayout';
import { CargoStage, type CargoView } from './scene';
import { harborWorldOf } from './scenery';
import { CargoSums } from './Sums';
import { CARGO_TEACHING, VOYAGE_TEACHING } from './words';

/** Seconds the finished lesson rests before it fades and starts again. */
export const LESSON_REST = 1.2;
/** Seconds of each fade between one showing and the next. */
export const LESSON_FADE = 0.3;
const PAPER = '#FFFDF8';
/** The lesson draws no header, so its harbor frames from the top of the picture. */
const OVERLAY_TOP = 0;
const NO_INSETS = { top: 0, bottom: 0, left: 0, right: 0 } as const;

/** What the lesson draws over the harbor: the thumb, and in Number Voyage the level's sum and the live row totals. */
export type LessonHud = {
  /** The picture's size in points. */
  width: number;
  height: number;
  /** Where the thumb is (pt from the picture's top left), or null while it is lifted. */
  thumb: { x: number; y: number } | null;
  /** Number Voyage only: the level's sum, and the rows' live totals as the rules read them. */
  sum: number | null;
  rows: readonly CargoRowPreview[];
};
const EMPTY: LessonHud = { width: 0, height: 0, thumb: null, sum: null, rows: [] };
const rowKey = (rows: readonly CargoRowPreview[]) => rows.map((r) => `${r.row}:${r.sum}:${r.missing}:${r.canoes}`).join('|');
const sameHud = (a: LessonHud, b: LessonHud) =>
  a.width === b.width && a.height === b.height && a.sum === b.sum && a.thumb?.x === b.thumb?.x && a.thumb?.y === b.thumb?.y && rowKey(a.rows) === rowKey(b.rows);

type Showing = { round: CargoLessonRound; stage: CargoStage; rest: number; covered: boolean };

function show(learning: boolean, sum: number | undefined, look: ReturnType<typeof useActiveIslanderLook>, outfit: OutfitId): Showing {
  const lesson = learning ? voyageLesson(sum) : CARGO_LESSON;
  const round = new CargoLessonRound(lesson);
  // Each lesson plays in its own level's harbor, as a round of that level does.
  const world = harborWorldOf(round.run.level === 'endless' ? 'w1' : round.run.level.world);
  return { round, stage: new CargoStage(look, outfit, undefined, [world]), rest: 0, covered: false };
}

/** Draws one moment of a showing into its stage and gives back what to draw over it. */
function draw(s: Showing, width: number, height: number, mode: HarborMode, reduced: boolean): LessonHud {
  const view: CargoView = { width, height, overlayTop: OVERLAY_TOP, mode };
  s.stage.update(s.round.run, view, reduced);
  const framing = harborFraming(width, height, NO_INSETS, OVERLAY_TOP, false, mode);
  const t = s.round.thumb, state = s.round.state;
  const thumb = t ? lessonThumb(framing, t, lessonReach(s.round.lesson)) : null;
  const voyage = mode === 'number-voyage';
  return { width, height, thumb, sum: voyage ? voyageSum(state.level) : null, rows: voyage ? cargoRowPreview(state) : [] };
}

/**
 * "Show me" for the 3D Canoe Cargo, played by the board's own round on the real rules (lesson.ts) and drawn by
 * the game's own harbor: the child's own Islander and Poko on the pier above the canoe hold, Poko in the chosen
 * outfit. In the arcade a thumb slides a bundle into a gap, taps to turn the next one, slides it over the last
 * space while the lantern light glows there, and flicks it down; the row flashes gold and a canoe sails away. In
 * Number Voyage the live row totals under the hold change as the thumb slides, and a row that makes the sum turns
 * gold and sails two canoes; its round makes the same `sum` as the level the child opened. It loops with a soft fade and makes no sounds. With Reduce Motion it is one still,
 * drawn once. Nothing is built until the sheet draws it, and everything goes when the sheet closes. While not
 * active (the app in the background, or the sheet closing) there is no GL surface at all, and becoming active
 * again starts the lesson from the beginning.
 */
export function CargoLesson({ learning = false, sum, outfit = 'island', active = true, goal = '' }: { learning?: boolean; sum?: number; outfit?: OutfitId; active?: boolean; goal?: string }) {
  const reduced = useReducedMotion();
  // The picture leaves the sheet room for its words and its buttons (lessonLayout.ts).
  const { width: screenW, height: screenH, fontScale } = useWindowDimensions(), { top: insetTop, bottom: insetBottom } = useSafeAreaInsets();
  const box = useMemo(() => lessonBox({ width: screenW, height: screenH, insets: { top: insetTop, bottom: insetBottom }, fontScale, goal, words: learning ? VOYAGE_TEACHING : CARGO_TEACHING }, learning),
    [screenW, screenH, insetTop, insetBottom, fontScale, goal, learning]);
  // The look is kept as the sheet opened with it: a fresh profile's look is a new object on every render.
  const islander = useActiveIslanderLook();
  const [look] = useState(islander);
  const [cover] = useState(() => new Animated.Value(0));
  const [hud, setHud] = useState<LessonHud>(EMPTY);
  const shown = useRef<LessonHud>(EMPTY);
  const showing = useRef<Showing | null>(null);
  const mode: HarborMode = learning ? 'number-voyage' : 'normal';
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
  }, [learning, sum, look, outfit, reduced, active, cover]);
  const fade = useCallback((to: number) => {
    Animated.timing(cover, { toValue: to, duration: LESSON_FADE * 1000, useNativeDriver: nativeDriver }).start();
  }, [cover]);
  const publish = useCallback((next: LessonHud) => {
    if (sameHud(shown.current, next)) return;
    shown.current = next;
    setHud(next);
  }, []);

  const frame = useCallback((renderer: WebGLRenderer, w: number, h: number, dt: number) => {
    const ratio = PixelRatio.get() > 0 ? PixelRatio.get() : 1;
    const width = w / ratio, height = h / ratio;
    let s = showing.current;
    if (!s) {
      s = showing.current = show(learning, sum, look, outfit);
      // One still: the rules run straight to it, and it is drawn once.
      if (reduced) s.round.seek(s.round.lesson.still);
    } else if (!reduced && s.round.done) {
      s.rest += dt;
      if (!s.covered && s.rest >= LESSON_REST) {
        s.covered = true;
        fade(1);
      } else if (s.covered && s.rest >= LESSON_REST + LESSON_FADE) {
        s.stage.dispose();
        s = showing.current = show(learning, sum, look, outfit);
        fade(0);
      }
    }
    // A finished showing holds its last moment: the round gets no time while it rests.
    if (!reduced && !s.round.done) s.round.advance(dt);
    const next = draw(s, width, height, mode, reduced);
    s.stage.render(renderer);
    publish(next);
  }, [learning, sum, look, outfit, reduced, mode, fade, publish]);

  const framing = useMemo(() => (hud.width > 0 ? harborFraming(hud.width, hud.height, NO_INSETS, OVERLAY_TOP, false, mode) : null), [hud.width, hud.height, mode]);
  const deck = framing?.items.find((i) => i.id === 'deck')?.rect;
  // In a wide picture the sum's pill uses the whole room beside the canoe, since the dock there is narrow.
  const pill = framing && deck ? (framing.orientation === 'portrait' ? { left: deck.x, width: deck.width } : { left: 4, width: framing.hold.x - FRAME_CELLS * framing.cell - 8 }) : null;
  const label = learning
    ? 'Your Islander and Poko on the pier. A thumb slides a bundle of numbers over the canoe hold, and the row total under the hold changes as it moves. When the total makes the sum, it turns gold, and a flick drops the bundle in. Two canoes sail away.'
    : 'Your Islander and Poko on the pier. A thumb slides a bundle over a gap in the canoe hold and flicks it down, taps to turn the next bundle, and slides it over the last space, where the lantern light glows. A flick drops it in, the row flashes gold, and a canoe sails away.';
  return <View testID="cargo-lesson" accessible accessibilityRole="image" accessibilityLabel={label}
    style={{ width: '100%', height: box.height, borderRadius: 20, overflow: 'hidden', backgroundColor: '#9FD8E8' }}>
    {active && <View style={{ height: box.height - box.band }}><GLStage onFrame={frame} active={!reduced} testID="cargo-lesson-gl"/></View>}
    {active && framing && hud.sum !== null ? <>
      {deck && pill ? <View pointerEvents="none" testID="cargo-lesson-sum" style={[styles.pill, { ...pill, top: deck.y + 6 }]}>
        <Text maxFontSizeMultiplier={1} style={styles.small}>MAKE</Text>
        <Text maxFontSizeMultiplier={1} style={styles.big}>{`${hud.sum}`}</Text>
      </View> : null}
      <CargoSums framing={lessonSums(framing, box.band)} rows={hud.rows} sum={hud.sum}/>
    </> : null}
    {/* The thumb is cut off at the harbor's bottom edge, so a flick never covers the row sums under a wide picture. */}
    {active && hud.thumb ? <View pointerEvents="none" style={[styles.over, { height: box.height - box.band }]}><Thumb x={hud.thumb.x} y={hud.thumb.y}/></View> : null}
    <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: PAPER, opacity: cover }}/>
  </View>;
}

/** A thumb pressing at (x, y): a ring round the touch, and the thumb's tip on it, a soft rounded shape reaching up from below. */
function Thumb({ x, y }: { x: number; y: number }) {
  return <View pointerEvents="none" testID="cargo-lesson-thumb" style={{ position: 'absolute', left: x - THUMB_PT, top: y - THUMB_PT, width: THUMB_PT * 2, height: THUMB_PT * 4, alignItems: 'center' }}>
    <View style={styles.ring}/>
    <View style={styles.thumb}/>
  </View>;
}

const styles: Record<string, ViewStyle & TextStyle> = {
  over: { position: 'absolute', left: 0, right: 0, top: 0, overflow: 'hidden' },
  pill: { position: 'absolute', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingVertical: 3, borderRadius: 16, backgroundColor: 'rgba(16,47,57,.72)' },
  big: { color: '#FFF8E8', fontSize: 16, fontWeight: '900', fontVariant: ['tabular-nums'] },
  small: { color: '#FFF4C7', fontSize: 10, fontWeight: '900' },
  ring: { position: 'absolute', top: THUMB_PT * 0.25, width: THUMB_PT * 1.5, height: THUMB_PT * 1.5, borderRadius: THUMB_PT * 0.75, borderWidth: 3, borderColor: 'rgba(255,255,255,.85)' },
  thumb: { position: 'absolute', top: THUMB_PT * 0.55, width: THUMB_PT * 0.9, height: THUMB_PT * 3, borderRadius: THUMB_PT * 0.45, backgroundColor: 'rgba(255,248,232,.95)', borderWidth: 2, borderColor: '#173D4A' },
};
