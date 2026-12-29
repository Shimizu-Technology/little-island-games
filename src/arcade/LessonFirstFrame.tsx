import React, { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import { Platform, Text, View } from 'react-native';
import { announce } from '../components/screenReader';
import { FirstFrame } from './kit3d/firstFrame';
import { LESSON_HINT_DELAY, type LessonGate } from './lessonGate';
import type { ArcadeLevel } from './types';

/** The words the cover shows (and says once to a screen reader) while a lesson's first picture is still to come. */
export const LESSON_HINT = 'Getting ready';
/** The teaching frame's own paper (PlayTeaching.tsx): what a 3D lesson's box shows while it has no picture. */
const PAPER = '#FFFDF8';
/** The cover's colour for a lesson whose entry gives no `lessonBackdrop` (plays.tsx): the calm sky most lessons draw on. */
export const LESSON_SKY = '#BFE6F2';
/**
 * Each 3D lesson's own backdrop, as its lesson box draws it (games/<game>/play/ShowMe.tsx), for the cover: kept here so
 * the games' entries stay as they are. Only the colour; an entry's own `lessonBackdrop` (plays.tsx) comes first.
 */
export const LESSON_BACKDROPS: Readonly<Partial<Record<string, string>>> = {
  'beach-ball': '#F3DDA8', 'canoe-cargo': '#9FD8E8', 'crab-crossing': '#BFE6DF', 'fruit-bat-flight': '#F6C98B',
  'fruit-splash': '#BFE6F2', 'palm-patrol': '#BFE6B0', 'rail-parade': '#BFE6B0', 'reef-builder': '#BFE6F2',
  'shell-song': '#9FDCEA', 'tall-order': '#BFE6F2',
};
/** Every level's own lesson draws a GLStage. */
const always = () => true;
/**
 * Whether a game's own lesson (`Teach`, on a level `ownLesson` gives it) draws a GLStage, by level: what the screen
 * covers, and whose intro waits for the first picture. An entry's own `lesson3D` (plays.tsx) comes first. Each game here
 * draws its lesson in 3D on every level it is shown for (Reef and Shell Song show it only on their 3D levels, by
 * `ownLesson`); Lagoon Run's 2D rehearsal is not here. tests/arcade-lesson-first-frame.test.tsx draws every game's
 * lesson on every level and holds this table to it.
 */
export const LESSON_3D: Readonly<Partial<Record<string, (level: ArcadeLevel | 'endless' | undefined) => boolean>>> = {
  'beach-ball': always, 'canoe-cargo': always, 'crab-crossing': always, 'fruit-bat-flight': always, 'fruit-splash': always,
  'palm-patrol': always, 'rail-parade': always, 'reef-builder': always, 'shell-song': always, 'tall-order': always,
};
/** Each 3D lesson box's corner radius (games/<game>/play/ShowMe.tsx), for the cover; an entry's `lessonRadius` comes first. */
export const LESSON_RADII: Readonly<Partial<Record<string, number>>> = { 'fruit-splash': 16, 'shell-song': 16, 'tall-order': 16 };
/** The corner most lesson boxes have. */
export const LESSON_RADIUS = 20;
const FILL = { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 } as const;

/** What a page element or a native element (React Native's DOM-like host instance) says about its children, if anything. */
type CountsChildren = { childElementCount?: unknown };
type Rect = { left: number; top: number; width: number; height: number };
type HostNode = {
  firstElementChild?: unknown; offsetLeft?: unknown; offsetTop?: unknown; offsetWidth?: unknown; offsetHeight?: unknown;
  getBoundingClientRect?: () => Partial<Rect> | undefined;
};
/**
 * Where the lesson's own box (the box's first child: the lesson's root) sits inside the frame, if the host can say: a
 * lesson box may be narrower than the frame and centred in it (Shell Song sideways, Reef). On the web from its offsets
 * (react-native-web views are positioned, so they are the frame's); on native from both rects.
 */
const lessonBounds = (frame: unknown): Rect | undefined => {
  const box = frame as HostNode | null, first = box?.firstElementChild as HostNode | null | undefined;
  if (!box || !first) return undefined;
  if (Platform.OS === 'web') {
    const { offsetLeft: left, offsetTop: top, offsetWidth: width, offsetHeight: height } = first;
    return typeof left === 'number' && typeof top === 'number' && typeof width === 'number' && typeof height === 'number' ? { left, top, width, height } : undefined;
  }
  if (typeof box.getBoundingClientRect !== 'function' || typeof first.getBoundingClientRect !== 'function') return undefined;
  const outer = box.getBoundingClientRect(), inner = first.getBoundingClientRect();
  const read = (r: Partial<Rect> | undefined): r is Rect => !!r && [r.left, r.top, r.width, r.height].every(n => typeof n === 'number');
  return read(outer) && read(inner) ? { left: inner.left - outer.left, top: inner.top - outer.top, width: inner.width, height: inner.height } : undefined;
};
const sameRect = (a: Rect | undefined, b: Rect | undefined) => a === b || (!!a && !!b && a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height);
const remeasure = (frame: unknown, set: React.Dispatch<React.SetStateAction<Rect | undefined>>) => {
  const next = lessonBounds(frame);
  set(now => sameRect(now, next) ? now : next);
};
const childCount = (node: unknown) => {
  const n = (node as CountsChildren | null)?.childElementCount;
  return typeof n === 'number' ? n : undefined;
};

/**
 * Around a Show me lesson (the `Teach` inside PlayTeaching): the lesson's GL stages report their first picture through
 * `gate` (as `FirstFrame`, as a round's stages report to the screen), and until it has reached the screen the box is
 * covered. The cover is opaque, in the lesson's own backdrop colour (`backdrop`) and corner (`radius`), over the lesson's
 * own box as it is laid out in the frame (its first child), the lesson's own pictures and pointers drawn over its scene included, so nothing of the lesson moves over an
 * empty scene and a native GL view that has not drawn yet never shows. "Getting ready" shows on it once the wait has
 * passed LESSON_HINT_DELAY (said once to a screen reader, never while the round started from the sheet is held under
 * it). While a 3D lesson is not active (the sheet closing, the app in the background) its stage is gone, and the box is
 * covered with the frame's own paper, so the sheet never fades out over an empty sky.
 *
 * Nothing else changes: a lesson that draws no GL stage is never covered, the cover takes no touch and is hidden from
 * screen readers and the focus order, and the lesson is drawn, sized and laid out as before.
 */
export function LessonFirstFrame({ gate, active, held, backdrop = LESSON_SKY, radius = LESSON_RADIUS, children }: {
  gate: LessonGate; active: boolean;
  /** Whether the round started from the sheet is held under it, for what the cover draws; the gate has it from the screen. */
  held: boolean;
  backdrop?: string;
  /** The lesson box's corner radius. */
  radius?: number;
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
  // The cover is drawn in the lesson box's own bounds, read as it goes up and whenever the frame is laid out again.
  const [bounds, setBounds] = useState<Rect | undefined>(undefined);
  useLayoutEffect(() => { if (covering) remeasure(box.current, setBounds); }, [covering]);
  // The hint waits a moment, so a quick first picture never flickers it, and is said once each time it shows.
  const [hint, setHint] = useState(false);
  useEffect(() => {
    if (!covering) return;
    const due = setTimeout(() => setHint(true), LESSON_HINT_DELAY);
    return () => { clearTimeout(due); setHint(false); };
  }, [covering]);
  useEffect(() => { if (hint && !gate.isHeld && Platform.OS !== 'web') announce(LESSON_HINT); }, [hint, gate]);
  // The paper is the frame's own (PlayTeaching draws on it), so it needs no corners of its own.
  const coverLook = blank ? { backgroundColor: PAPER } : { backgroundColor: backdrop, borderRadius: radius, overflow: 'hidden' as const };
  const place = !blank && bounds ? { position: 'absolute' as const, ...bounds } : FILL;
  return <View ref={box} testID="arcade-lesson-box" onLayout={() => { if (gate.covering) remeasure(box.current, setBounds); gate.check(); }} style={{ alignSelf: 'stretch', alignItems: 'center' }}>
    <FirstFrame.Provider value={gate.hold}>{children}</FirstFrame.Provider>
    {covering || blank ? <View testID={blank ? 'arcade-lesson-blank' : 'arcade-lesson-cover'} pointerEvents="none" style={[place, { alignItems: 'center', justifyContent: 'center' }, coverLook]}
      // Never an element of its own for VoiceOver or TalkBack (the hint is announced). On the web it is a polite live
      // region, filled once the hint shows, so it is read once; it is never in the Tab order.
      {...Platform.OS !== 'web' ? { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' as const } : covering && !held ? { 'aria-live': 'polite' as const } : { 'aria-hidden': true }}>
      {covering && hint ? <Text testID="arcade-lesson-hint" maxFontSizeMultiplier={1.5} style={{ color: '#173D4A', fontSize: 20, fontWeight: '900', backgroundColor: 'rgba(255,248,232,.92)', paddingHorizontal: 16, paddingVertical: 6, borderRadius: 16, overflow: 'hidden' }}>{LESSON_HINT}</Text> : null}
    </View> : null}
  </View>;
}
