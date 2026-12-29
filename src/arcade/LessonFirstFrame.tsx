import React, { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import { Platform, Text, View } from 'react-native';
import { announce } from '../components/screenReader';
import { FirstFrame } from './kit3d/firstFrame';
import { LESSON_HINT_DELAY, type LessonGate } from './lessonGate';

/** The words the cover shows (and says once to a screen reader) while a lesson's first picture is still to come. */
export const LESSON_HINT = 'Getting ready';
/** The teaching frame's own paper (PlayTeaching.tsx): what a 3D lesson's box shows while it has no picture. */
const PAPER = '#FFFDF8';
/** The cover's colour for a lesson whose entry gives no `lessonBackdrop` (plays.tsx): the calm sky most lessons draw on. */
export const LESSON_SKY = '#BFE6F2';
/**
 * Each 3D lesson's own backdrop, as its lesson box draws it (games/<game>/play/ShowMe.tsx), for the cover: kept here so
 * the games' entries stay as they are. An entry's own `lessonBackdrop` (plays.tsx) comes first. Having one is also how
 * the screen knows a game's own lesson draws in 3D and may be covered, so its intro waits for the first picture; a game
 * with neither (Lagoon Run's 2D rehearsal) speaks at once.
 */
export const LESSON_BACKDROPS: Readonly<Partial<Record<string, string>>> = {
  'beach-ball': '#F3DDA8', 'canoe-cargo': '#9FD8E8', 'crab-crossing': '#BFE6DF', 'fruit-bat-flight': '#F6C98B',
  'fruit-splash': '#BFE6F2', 'palm-patrol': '#BFE6B0', 'rail-parade': '#BFE6B0', 'reef-builder': '#BFE6F2',
  'shell-song': '#9FDCEA', 'tall-order': '#BFE6F2',
};
/** The lessons' boxes are rounded 16 to 20 pt; the cover is the box's own colour, so the larger corner never shows. */
const COVER_RADIUS = 20;
const FILL = { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 } as const;

/** What a page element or a native element (React Native's DOM-like host instance) says about its children, if anything. */
type CountsChildren = { childElementCount?: unknown };
const childCount = (node: unknown) => {
  const n = (node as CountsChildren | null)?.childElementCount;
  return typeof n === 'number' ? n : undefined;
};

/**
 * Around a Show me lesson (the `Teach` inside PlayTeaching): the lesson's GL stages report their first picture through
 * `gate` (as `FirstFrame`, as a round's stages report to the screen), and until it has reached the screen the box is
 * covered. The cover is opaque, in the lesson's own backdrop colour (`backdrop`, the entry's `lessonBackdrop`), over the
 * whole box, the lesson's own pictures and pointers drawn over its scene included, so nothing of the lesson moves over an
 * empty scene and a native GL view that has not drawn yet never shows. "Getting ready" shows on it once the wait has
 * passed LESSON_HINT_DELAY (said once to a screen reader, never while the round started from the sheet is held under
 * it). While a 3D lesson is not active (the sheet closing, the app in the background) its stage is gone, and the box is
 * covered with the frame's own paper, so the sheet never fades out over an empty sky.
 *
 * Nothing else changes: a lesson that draws no GL stage is never covered, the cover takes no touch and is hidden from
 * screen readers and the focus order, and the lesson is drawn, sized and laid out as before.
 */
export function LessonFirstFrame({ gate, active, held, backdrop = LESSON_SKY, children }: {
  gate: LessonGate; active: boolean;
  /** Whether the round started from the sheet is held under it, for what the cover draws; the gate has it from the screen. */
  held: boolean;
  backdrop?: string;
  children: React.ReactNode;
}) {
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  // The box's own children are the lesson's, and the cover while it is drawn.
  const box = useRef<View>(null), coverDrawn = useRef(false);
  useLayoutEffect(() => gate.attach(() => { const n = childCount(box.current); return n === undefined ? undefined : n - (coverDrawn.current ? 1 : 0) > 0; }, redraw), [gate]);
  // After the lesson's own layout effects, so a stage that mounts with the lesson has asked by now.
  useLayoutEffect(() => {
    if (!active) return;
    gate.activate();
    return () => gate.deactivate();
  }, [gate, active]);
  const covering = gate.covering, blank = !covering && gate.blank;
  useLayoutEffect(() => { coverDrawn.current = covering || blank; });
  // The hint waits a moment, so a quick first picture never flickers it, and is said once each time it shows.
  const [hint, setHint] = useState(false);
  useEffect(() => {
    if (!covering) return;
    const due = setTimeout(() => setHint(true), LESSON_HINT_DELAY);
    return () => { clearTimeout(due); setHint(false); };
  }, [covering]);
  useEffect(() => { if (hint && !gate.isHeld && Platform.OS !== 'web') announce(LESSON_HINT); }, [hint, gate]);
  // The paper is the frame's own (PlayTeaching draws on it), so it needs no corners of its own.
  const coverLook = blank ? { backgroundColor: PAPER } : { backgroundColor: backdrop, borderRadius: COVER_RADIUS, overflow: 'hidden' as const };
  return <View ref={box} testID="arcade-lesson-box" onLayout={() => gate.check()} style={{ alignSelf: 'stretch', alignItems: 'center' }}>
    <FirstFrame.Provider value={gate.hold}>{children}</FirstFrame.Provider>
    {covering || blank ? <View testID={blank ? 'arcade-lesson-blank' : 'arcade-lesson-cover'} pointerEvents="none" style={[FILL, { alignItems: 'center', justifyContent: 'center' }, coverLook]}
      // Never an element of its own for VoiceOver or TalkBack (the hint is announced). On the web it is a polite live
      // region, filled once the hint shows, so it is read once; it is never in the Tab order.
      {...Platform.OS !== 'web' ? { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' as const } : covering && !held ? { 'aria-live': 'polite' as const } : { 'aria-hidden': true }}>
      {covering && hint ? <Text testID="arcade-lesson-hint" maxFontSizeMultiplier={1.5} style={{ color: '#173D4A', fontSize: 20, fontWeight: '900', backgroundColor: 'rgba(255,248,232,.92)', paddingHorizontal: 16, paddingVertical: 6, borderRadius: 16, overflow: 'hidden' }}>{LESSON_HINT}</Text> : null}
    </View> : null}
  </View>;
}
