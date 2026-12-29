import React, { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import { Platform, Text, View } from 'react-native';
import { announce } from '../components/screenReader';
import { FirstFrame } from './kit3d/firstFrame';
import { LESSON_HINT_DELAY, type LessonGate } from './lessonGate';
import { LESSON_HINT, LESSON_RADIUS, LESSON_SKY } from './lessonTables';

/** The teaching frame's own paper (PlayTeaching.tsx): what a 3D lesson's box shows while it has no picture. */
const PAPER = '#FFFDF8';
const FILL = { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 } as const;

/** What a page element or a native element (React Native's DOM-like host instance) says about its children, if anything. */
type CountsChildren = { childElementCount?: unknown };
type Rect = { left: number; top: number; width: number; height: number };
type HostNode = {
  firstElementChild?: unknown; offsetLeft?: unknown; offsetTop?: unknown; offsetWidth?: unknown; offsetHeight?: unknown;
  measureLayout?: (relativeTo: unknown, done: (left: number, top: number, width: number, height: number) => void, fail?: () => void) => void;
};
const isRect = (r: Partial<Rect>): r is Rect => typeof r.left === 'number' && typeof r.top === 'number' && typeof r.width === 'number'
  && typeof r.height === 'number' && r.width > 0 && r.height > 0;
/**
 * Where the lesson's own box (the frame's first child: the lesson's root) is laid out inside the frame, if the host can
 * say: a lesson box may be narrower than the frame and centred in it (Shell Song sideways, Reef). Always its layout,
 * never a transformed rect: the sheet the frame is in may still be scaling in (its wide-screen entrance starts at 0.96),
 * and a rect read then would be that much small, for the whole wait. On the web from its offsets (react-native-web views
 * are positioned, so they are the frame's, and its onLayout reads the same); on native from `measureLayout` against the
 * frame, which React Native answers from the layout, without transforms, at once. Given to `done`; nothing for a host
 * that can't say, or a box not laid out yet (0 x 0).
 */
const lessonBounds = (frame: unknown, done: (bounds: Rect | undefined) => void) => {
  const box = frame as HostNode | null, first = box?.firstElementChild as HostNode | null | undefined;
  if (!box || !first) return done(undefined);
  if (Platform.OS === 'web') {
    const at = { left: first.offsetLeft, top: first.offsetTop, width: first.offsetWidth, height: first.offsetHeight } as Partial<Rect>;
    return done(isRect(at) ? at : undefined);
  }
  if (typeof first.measureLayout !== 'function') return done(undefined);
  first.measureLayout(box, (left, top, width, height) => { const at = { left, top, width, height }; done(isRect(at) ? at : undefined); }, () => done(undefined));
};
const sameRect = (a: Rect | undefined, b: Rect | undefined) => a === b || (!!a && !!b && a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height);
const remeasure = (frame: unknown, set: React.Dispatch<React.SetStateAction<Rect | undefined>>) =>
  lessonBounds(frame, next => set(now => sameRect(now, next) ? now : next));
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
