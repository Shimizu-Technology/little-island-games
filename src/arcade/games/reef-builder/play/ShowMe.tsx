/**
 * "Show me" for the 3D Reef Builder (RB1.17, issue #591): the real round on the lesson reef (lesson.ts), drawn by the
 * game's own lagoon, with the child's own Islander and Pip behind the reef and Pip in the chosen outfit. A hand lifts
 * the tray's coral, the landing light shows where it would land, the bottom row glows as it comes over the gap, and the
 * drop clears the row as a fish swims free. It loops with a soft fade.
 *
 * - **Reduce Motion:** four still poses of the same round (`reefLessonStills`), each held, with a fade between. The
 *   lagoon's clock is held, so nothing drifts, and the GL surface draws each still once.
 * - **A screen reader:** the same stills, each held longer, and each step said once (`reefLessonSchedule`), the first a
 *   lead after the sheet opens. The lesson makes no sounds, so its words never talk over its own.
 * - **Sources:** nothing is built until the sheet draws the lesson. While it isn't active (the app in the background, or
 *   the sheet closing) there is no GL surface at all, and the lagoon, its geometry and materials are disposed; becoming
 *   active again starts the lesson from the beginning.
 */
import React, { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Animated, useWindowDimensions, View } from "react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";
import type { WebGLRenderer } from "three";
import { nativeDriver, useReducedMotion } from "../../../../components/motion";
import { announce, useScreenReader } from "../../../../components/screenReader";
import { useActiveIslanderLook } from "../../../../islander/active";
import { GLStage } from "../../../kit3d/GLStage";
import type { ArcadeTeachProps } from "../../../PlayTeaching";
import { LagoonWorld } from "../three/LagoonWorld";
import type { Reef3DLayoutMode } from "./layout";
import {
  REEF_LESSON_FADE_MS,
  REEF_LESSON_LABEL,
  REEF_LESSON_STILL_MS,
  ReefLessonRound,
  reefLessonFor,
  reefLessonSchedule,
  reefLessonStills,
  type ReefLessonScript,
} from "./lesson";
import { reefLessonModeOf } from "./lessonModes";
import { reefLessonBox, reefLessonView } from "./lessonView";

/** Seconds the finished lesson rests before it fades and starts again. */
export const REEF_LESSON_REST = 1.2;
const INK = "#24414A";
const PAPER = "#FFFDF8";
const ZERO = { top: 0, bottom: 0, left: 0, right: 0 } as const;

/** One showing of the lesson on its own lagoon: the round, how long it has played and rested, and whether it is covered. */
class Showing {
  clock = 0;
  rest = 0;
  covered = false;
  constructor(readonly round: ReefLessonRound, readonly world: LagoonWorld) {}
  /** Plays on by `dt` seconds. */
  play(dt: number) { this.round.advance(dt * 1000); this.clock += dt; }
  /** Rests by `dt` seconds after the lesson is done, and says how long it has rested. */
  wait(dt: number) { this.rest += dt; return this.rest; }
  cover() { this.covered = true; }
}
type Finger = { x: number; y: number } | null;

/** The kind of level the lesson is for: Free Play when the screen gives none. */
export const reefLessonMode = (level: ArcadeTeachProps["level"]): Reef3DLayoutMode => reefLessonModeOf(level ?? "endless");

export function ReefLesson({ level, outfit = "island", active = true, goal = "" }: ArcadeTeachProps) {
  const lesson = reefLessonFor(reefLessonMode(level));
  return lesson ? <ReefLessonPicture lesson={lesson} mode={reefLessonMode(level)} outfit={outfit} active={active} goal={goal}/> : null;
}

function ReefLessonPicture({ lesson, mode, outfit, active, goal }: { lesson: ReefLessonScript; mode: Reef3DLayoutMode; outfit: NonNullable<ArcadeTeachProps["outfit"]>; active: boolean; goal: string }) {
  const reduced = useReducedMotion();
  const reader = useScreenReader();
  // Reduce Motion and a screen reader see the stills.
  const stills = reduced || reader;
  const { width: screenW, height: screenH, fontScale } = useWindowDimensions();
  const safe = useContext(SafeAreaInsetsContext) ?? ZERO;
  const box = useMemo(() => reefLessonBox({ width: screenW, height: screenH, insets: { top: safe.top, bottom: safe.bottom }, fontScale: fontScale ?? 1, goal }),
    [screenW, screenH, safe.top, safe.bottom, fontScale, goal]);
  const view = useMemo(() => reefLessonView(box.width, box.height, mode), [box.width, box.height, mode]);
  // The look is kept as the sheet opened with it: a fresh profile's look is a new object on every render.
  const islander = useActiveIslanderLook();
  const [look] = useState(islander);
  const [cover] = useState(() => new Animated.Value(0));
  const [finger, setFinger] = useState<Finger>(null);
  const shownFinger = useRef<Finger>(null);
  const showing = useRef<Showing | null>(null);
  // Stills: which one shows, and whether the surface still has to draw it.
  const [still, setStill] = useState(0);
  const [drawing, setDrawing] = useState(true);
  const stillNow = useRef(0), drawNow = useRef(true);
  const [cycle, setCycle] = useState(0);

  // A new lesson, framing, look, outfit or motion setting, or coming back from inactive, starts a new showing on the
  // next drawn frame, and the old lagoon goes. A layout effect, so no frame draws the old showing in between.
  useLayoutEffect(() => () => {
    showing.current?.world.dispose();
    showing.current = null;
    shownFinger.current = null;
    setFinger(null);
    cover.stopAnimation();
    cover.setValue(0);
  }, [lesson, view, look, outfit, stills, active, cover]);

  const fade = useCallback((to: number, then?: () => void) => {
    Animated.timing(cover, { toValue: to, duration: REEF_LESSON_FADE_MS, useNativeDriver: nativeDriver }).start(() => then?.());
  }, [cover]);
  const showStill = useCallback((i: number) => {
    stillNow.current = i;
    drawNow.current = true;
    setStill(i);
    setDrawing(true);
  }, []);

  // The stills' timetable: each held, a fade between, a screen reader's line as each comes. Reduce Motion alone loops;
  // a screen reader hears it once.
  useEffect(() => {
    if (!stills || !active) return;
    const schedule = reefLessonSchedule(lesson, reader);
    const timers: ReturnType<typeof setTimeout>[] = [];
    // The first still: the surface's refs at once, so no frame draws another; the screen's state on the next tick.
    stillNow.current = 0;
    drawNow.current = true;
    timers.push(setTimeout(() => showStill(0), 0));
    schedule.forEach((s, i) => {
      if (i > 0) timers.push(setTimeout(() => fade(1, () => { showStill(i); fade(0); }), s.start - REEF_LESSON_FADE_MS));
      if (s.line) {
        const line = s.line;
        timers.push(setTimeout(() => announce(line), s.start));
      }
    });
    if (!reader) {
      const last = schedule[schedule.length - 1]!;
      timers.push(setTimeout(() => fade(1, () => setCycle((n) => n + 1)), last.start + REEF_LESSON_STILL_MS));
    }
    return () => { timers.forEach(clearTimeout); cover.stopAnimation(); };
  }, [stills, reader, active, lesson, cycle, fade, showStill, cover]);
  // A new loop of the stills starts on a fresh round, faded in.
  useEffect(() => { if (cycle > 0) fade(0); }, [cycle, fade]);

  const publish = useCallback((next: Finger) => {
    const was = shownFinger.current;
    if (was === next || (was && next && Math.abs(was.x - next.x) < 0.25 && Math.abs(was.y - next.y) < 0.25)) return;
    shownFinger.current = next;
    setFinger(next);
  }, []);

  const frame = useCallback((renderer: WebGLRenderer, _w: number, _h: number, dt: number) => {
    let s = showing.current;
    const fresh = () => new Showing(new ReefLessonRound(lesson, view.frame), new LagoonWorld(look, { outfit }));
    if (!s) s = showing.current = fresh();
    if (stills) {
      const want = reefLessonStills(lesson)[stillNow.current]!;
      // The round only plays on: going back to the first still is a new round.
      if (s.round.time > want.at) {
        s.world.dispose();
        s = showing.current = fresh();
      }
      s.round.seek(want.at);
    } else if (s.round.done) {
      const rested = s.wait(dt);
      if (!s.covered && rested >= REEF_LESSON_REST) {
        s.cover();
        fade(1);
      } else if (s.covered && rested >= REEF_LESSON_REST + REEF_LESSON_FADE_MS / 1000) {
        s.world.dispose();
        s = showing.current = fresh();
        fade(0);
      }
    } else {
      s.play(dt);
    }
    s.world.update(s.round.scene(s.clock, stills, outfit));
    s.world.render(renderer);
    publish(s.round.finger);
    if (stills && drawNow.current) {
      drawNow.current = false;
      setDrawing(false);
    }
  }, [lesson, view, look, outfit, stills, fade, publish]);

  const k = view.scale, arena = view.arena;
  // Scaled about its middle: placed so its top-left, past the cut bar, is the picture's.
  const left = (arena.width * (k - 1)) / 2, top = -view.crop * k + (arena.height * (k - 1)) / 2;
  return <View testID="reef-lesson" accessible accessibilityRole="image" accessibilityLabel={REEF_LESSON_LABEL}
    style={{ width: box.width, height: box.height, borderRadius: 20, overflow: "hidden", backgroundColor: "#BFE6F2", alignSelf: "center" }}>
    {active ? <View pointerEvents="none" testID="reef-lesson-arena" style={{ position: "absolute", left, top, width: arena.width, height: arena.height, transform: [{ scale: k }] }}>
      <GLStage onFrame={frame} active={stills ? drawing : true} testID="reef-lesson-gl"/>
      {finger ? <Hand x={finger.x - view.frame.origin.x} y={finger.y - view.frame.origin.y} room={arena.height - (finger.y - view.frame.origin.y)}/> : null}
    </View> : null}
    <Animated.View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: PAPER, opacity: cover }}/>
    {/* Which still shows, for the screen's tests and the look stills. */}
    <View testID={`reef-lesson-still-${stills ? still : "moving"}`} style={{ width: 0, height: 0 }}/>
  </View>;
}

/** The hand reaches this far under its fingertip, with a little to spare (arena pt); nearer the picture's bottom edge
 * than that, it tilts, all the way by `HAND_LOW`. */
const HAND_REACH = 54, HAND_LOW = 24;
/** How far it tilts at most (degrees, anticlockwise): it then points in from the right. */
const HAND_TILT = 80;

/**
 * The lesson's hand: a soft pointing hand, its fingertip on the touch point (x, y), under the lifted coral. Where the
 * picture's bottom edge would cut it (`room` arena points under the fingertip), it turns about its fingertip, so it is
 * whole over the bottom row too.
 */
function Hand({ x, y, room }: { x: number; y: number; room: number }) {
  const tilt = HAND_TILT * Math.min(1, Math.max(0, (HAND_REACH - room) / (HAND_REACH - HAND_LOW)));
  // Turned about the fingertip, (15, 3) in its 40 × 50 box, which is (-5, -22) from the box's middle.
  const turn = tilt > 0 ? [{ translateX: -5 }, { translateY: -22 }, { rotate: `${-tilt}deg` }, { translateY: 22 }, { translateX: 5 }] : undefined;
  return <View testID="reef-lesson-hand" pointerEvents="none" style={{ position: "absolute", left: x - 15, top: y - 3, transform: turn }}>
    <Svg width={40} height={50} viewBox="0 0 40 50">
      <Path d="M11 22V7a4 4 0 0 1 8 0v13h2v-3a4 4 0 0 1 8 0v4a4 4 0 0 1 7 2.5V35c0 7-5 12-12 12h-3c-6 0-10-3-13-8l-5-8a3.6 3.6 0 0 1 6-4z" fill="#FFFFFF" stroke={INK} strokeWidth={2.4} strokeLinejoin="round"/>
    </Svg>
  </View>;
}
