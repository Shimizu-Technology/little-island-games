/**
 * "Show me" for the 3D Reef Builder (RB1.17, issue #591): the real round on the lesson reef (lesson.ts), drawn by the
 * game's own lagoon, with the child's own Islander and Pip behind the reef and Pip in the chosen outfit. A hand lifts
 * the tray's coral, the landing light shows where it would land, the bottom row glows as it comes over the gap, and the
 * drop clears the row as a fish swims free. It loops with a soft fade, the cover drawn from the lesson's own frame time
 * (`reefLessonVeil`), so the fade and the picture never part. The hand comes to the tray coral before it presses, the
 * emptied slot keeps the coral's outline while it is lifted, and a quiet line joins the fingertip to the coral it
 * carries (`ReefLessonRound.pointer` and `.cue`).
 *
 * - **Reduce Motion:** four still poses of the same round (`reefLessonStills`), each held, with a fade between. The
 *   lagoon's clock is held, so nothing drifts, and the GL surface draws each still once. Closing or leaving the sheet
 *   cancels every still still to come, a fade cut off part way included. Reframed part way (a rotation), the picture
 *   draws the pose it shows on the new framing and finishes the step under way at once.
 * - **A screen reader:** the same stills, each held longer. With recorded narration enabled, the sheet's intro is
 *   the automatic narration and Hear replays it. With narration disabled, the reader says each drawn step once.
 * - **Sources:** nothing is built until the sheet draws the lesson. While it isn't active (the app in the background, or
 *   the sheet closing) there is no GL surface at all, and the lagoon, its geometry and materials are disposed; becoming
 *   active again starts the lesson from the beginning.
 */
import React, { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Animated, useWindowDimensions, View } from "react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";
import type { WebGLRenderer } from "three";
import { AudioPreferences } from "../../../../components/Audio";
import { nativeDriver, useReducedMotion } from "../../../../components/motion";
import { announce, useScreenReader } from "../../../../components/screenReader";
import { useActiveIslanderLook } from "../../../../islander/active";
import { GLStage } from "../../../kit3d/GLStage";
import type { ArcadeTeachProps } from "../../../PlayTeaching";
import type { WorldId } from "../../../types";
import { LagoonWorld } from "../three/LagoonWorld";
import type { Reef3DLayoutMode } from "./layout";
import {
  REEF_LESSON_FADE_MS,
  REEF_LESSON_FRAME_SLACK_MS,
  REEF_LESSON_LABEL,
  REEF_LESSON_READER_LEAD_MS,
  REEF_LESSON_STILL_MS,
  ReefLessonRound,
  reefLessonFor,
  reefLessonSchedule,
  reefLessonStills,
  reefLessonVeil,
  type ReefLessonCue,
  type ReefLessonPointer,
  type ReefLessonScript,
} from "./lesson";
import { reefLessonModeOf } from "./lessonModes";
import { reefLessonBox, reefLessonScreenFrame, reefLessonView } from "./lessonView";
import { REEF3D_INTRO_WORDS } from "./words";

const INK = "#24414A";
const PAPER = "#FFFDF8";
const ZERO = { top: 0, bottom: 0, left: 0, right: 0 } as const;

/** One showing of the lesson on its own lagoon: the round, and how long it has played and rested (seconds). */
class Showing {
  clock = 0;
  rest = 0;
  /** The first showing since the sheet opened starts clear; every later one fades in from the cover. */
  constructor(readonly round: ReefLessonRound, readonly world: LagoonWorld, readonly first: boolean) {}
  /** Plays on by `dt` seconds, or rests once the lesson is done. */
  play(dt: number) {
    if (this.round.done) this.rest += dt;
    else { this.round.advance(dt * 1000); this.clock += dt; }
  }
}
/** What the picture draws over the lagoon: the hand and the two cues, in screen points. */
type Marks = { readonly pointer: ReefLessonPointer | null } & ReefLessonCue;
const NO_MARKS = { pointer: null, from: null, link: null } as Marks;
/** A clock that wall-time changes never move: the stills' plan runs on it. */
const monotonicNow = () => globalThis.performance?.now?.() ?? Date.now();
const near = (a: number, b: number) => Math.abs(a - b) < 0.25;
const sameMarks = (a: Marks, b: Marks) => {
  const p = a.pointer, q = b.pointer, f = a.from, g = b.from, l = a.link, m = b.link;
  return (p === q || (!!p && !!q && near(p.x, q.x) && near(p.y, q.y) && Math.abs(p.opacity - q.opacity) < 0.02))
    && (f === g || (!!f && !!g && near(f.x, g.x) && near(f.y, g.y)))
    && (l === m || (!!l && !!m && near(l.x, m.x) && near(l.top, m.top) && near(l.bottom, m.bottom)));
};

/** The kind of level the lesson is for: Free Play when the screen gives none. */
export const reefLessonMode = (level: ArcadeTeachProps["level"]): Reef3DLayoutMode => reefLessonModeOf(level ?? "endless");

export function ReefLesson({ level, outfit = "island", active = true, goal = "", held = false }: ArcadeTeachProps) {
  const mode = reefLessonMode(level);
  const lesson = reefLessonFor(mode);
  const scenery = level === "endless" ? "w1" : level?.world;
  return lesson ? <ReefLessonPicture lesson={lesson} mode={mode} scenery={scenery} outfit={outfit} active={active} goal={goal} held={held}/> : null;
}

function ReefLessonPicture({ lesson, mode, scenery, outfit, active, goal, held }: { lesson: ReefLessonScript; mode: Reef3DLayoutMode; scenery?: WorldId; outfit: NonNullable<ArcadeTeachProps["outfit"]>; active: boolean; goal: string; held: boolean }) {
  // Held over a round that is starting (the hub's `held`): the picture keeps drawing and its timetable keeps time, but no
  // line is said. The lesson makes no sound of its own, so its lines are all there is to hold.
  const heldNow = useRef(held);
  useLayoutEffect(() => { heldNow.current = held; }, [held]);
  const reduced = useReducedMotion();
  const reader = useScreenReader();
  const { sound, narration, narrationVolume } = useContext(AudioPreferences);
  const recordedNarration = sound !== false && narration !== false && narrationVolume !== 0;
  // Reduce Motion and a screen reader see the stills.
  const stills = reduced || reader;
  const { width: screenW, height: screenH, fontScale } = useWindowDimensions();
  const safe = useContext(SafeAreaInsetsContext) ?? ZERO;
  // The sheet shows the world intro's words under the goal (entry.tsx `teachingDetail`): the picture leaves them room.
  const { top: safeTop, bottom: safeBottom, left: safeLeft, right: safeRight } = safe;
  const screen = useMemo(() => reefLessonScreenFrame(screenW, screenH, { top: safeTop, bottom: safeBottom, left: safeLeft, right: safeRight }, mode),
    [screenW, screenH, safeTop, safeBottom, safeLeft, safeRight, mode]);
  const box = useMemo(() => reefLessonBox({ width: screenW, height: screenH, insets: { top: safeTop, bottom: safeBottom }, fontScale: fontScale ?? 1, goal, detail: REEF3D_INTRO_WORDS }, screen),
    [screenW, screenH, safeTop, safeBottom, fontScale, goal, screen]);
  const view = useMemo(() => reefLessonView(box, mode, screen), [box, mode, screen]);
  // The look is kept as the sheet opened with it: a fresh profile's look is a new object on every render.
  const islander = useActiveIslanderLook();
  const [look] = useState(islander);
  const [cover] = useState(() => new Animated.Value(0));
  const coverNow = useRef(0);
  const [marks, setMarks] = useState<Marks>(NO_MARKS);
  const shownMarks = useRef<Marks>(NO_MARKS);
  const showing = useRef<Showing | null>(null);
  // Stills: which one shows, and whether the surface still has to draw it.
  const [still, setStill] = useState(0);
  const [drawing, setDrawing] = useState(true);
  const stillNow = useRef(0), drawNow = useRef(true);
  const [cycle, setCycle] = useState(0);
  /** The still step waiting on its fade (the next pose, or the next loop): run once, by the fade or by a reframe. */
  const pendingStep = useRef<(() => void) | null>(null);
  /**
   * The still the GL surface last drew, -1 for none: set only by `frame` once it has rendered that very pose, and
   * cleared whenever the lagoon goes. A screen reader's line waits for it; `poseDrawn` tells the timetable.
   */
  const drawnPose = useRef(-1);
  const poseDrawn = useRef<((i: number) => void) | null>(null);
  /** When the next loop of the stills was planned to start (Reduce Motion), so frame latency never builds up loop to loop. */
  const loopDue = useRef<{ cycle: number; at: number; lagoon: number; lesson: ReefLessonScript } | null>(null);
  /** Counts the drawn lagoons discarded (a reframe, a new look, the background): a step whose lagoon went is interrupted. */
  const lagoons = useRef(0);
  /** The count as of the last frame drawn: behind `lagoons` while a discarded lagoon's replacement has yet to draw. */
  const drawnLagoon = useRef(0);

  // A new lesson, framing, look, outfit or motion setting, or coming back from inactive, starts a new showing on the
  // next drawn frame, and the old lagoon goes. A layout effect, so no frame draws the old showing in between.
  useLayoutEffect(() => () => {
    if (showing.current) lagoons.current += 1;
    showing.current?.world.dispose();
    showing.current = null;
    drawnPose.current = -1;
    shownMarks.current = NO_MARKS;
    setMarks(NO_MARKS);
    cover.stopAnimation();
    cover.setValue(0);
    coverNow.current = 0;
  }, [lesson, view, look, outfit, stills, active, cover]);

  // A still's fade: what follows it runs only once the fade has finished, never after one cut off part way.
  const fade = useCallback((to: number, then?: () => void) => {
    Animated.timing(cover, { toValue: to, duration: REEF_LESSON_FADE_MS, useNativeDriver: nativeDriver }).start((result) => { if (result?.finished) then?.(); });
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
    // A showing that stops (closed, the background) keeps no loop deadline: it starts fresh when it shows again.
    if (!stills || !active) { loopDue.current = null; return; }
    const schedule = reefLessonSchedule(lesson, reader);
    const timers: ReturnType<typeof setTimeout>[] = [];
    // Closing or leaving the sheet cancels every still to come: the timers, and what a fade under way would bring.
    let live = true;
    const then = (next: () => void) => () => { if (live) next(); };
    // Each step waits for the GL surface to draw its own pose, says its line (each a lead after the last), and only
    // then starts the clock to the next step. The stills never run on past a pose that hasn't drawn, so a slow or
    // interrupted surface (a rotation, a context that comes late) delays the lesson but never skips or reorders a line.
    // The gap between lines runs on a timer, not the wall clock, so a clock change neither stretches nor cuts it. A line
    // that comes inside the gap waits for it, then asks again that its pose is drawn: a reframe in the gap discards it.
    let quiet = true;
    let queued: (() => void) | null = null;
    const whenDrawn = (i: number, next: () => void) => {
      if (drawnPose.current === i) { next(); return; }
      poseDrawn.current = (drawn) => {
        if (drawn !== i || !live) return;
        poseDrawn.current = null;
        next();
      };
    };
    const say = (i: number, line: string, next: () => void) => {
      if (!live) return;
      if (!quiet) { queued = () => whenDrawn(i, () => say(i, line, next)); return; }
      quiet = false;
      timers.push(setTimeout(() => {
        quiet = true;
        const retry = queued;
        queued = null;
        if (live) retry?.();
      }, REEF_LESSON_READER_LEAD_MS));
      if (!heldNow.current && !recordedNarration) announce(line);
      next();
    };
    // Each step keeps to its planned time across the frame or two a draw takes, so ordinary latency never builds up from
    // still to still or loop to loop. A step that is really held (a late draw, a line waiting for the gap) moves the plan
    // on: the still after it still gets its full hold.
    const sheetAt = monotonicNow();
    // Only the loop this very showing asked for keeps its deadline: the next cycle of the same lesson, still without a
    // screen reader. Any other start (a new lesson, a reader turned on, coming back from the background) is fresh.
    const loop = loopDue.current;
    loopDue.current = null;
    const ours = loop && loop.cycle === cycle && loop.lesson === lesson && !reader ? loop : null;
    let planned = ours && Math.abs(sheetAt - ours.at) <= REEF_LESSON_FRAME_SLACK_MS ? ours.at : sheetAt;
    // A still is interrupted when a drawn lagoon is discarded (a reframe) after the last frame drawn before its fade
    // began, up to its hold: then, however soon it draws again, it gets its full hold. `since[i]` is the count as of that
    // frame (for the first still of a loop, as the loop's fade began), so a reframe whose new lagoon has yet to draw as
    // the fade begins counts too. A reframe that a still's own hold has already outlasted costs the next still nothing.
    // A fresh showing starts on its own lagoon: the one about to draw, never the last one drawn before it.
    const since: number[] = [ours ? ours.lagoon : lagoons.current];
    const hold = (i: number, ms: number) => {
      const at = monotonicNow();
      const late = at - planned;
      if (lagoons.current !== since[i] || Math.abs(late) > REEF_LESSON_FRAME_SLACK_MS) { planned = at; return ms; }
      return Math.max(0, ms - late);
    };
    // A step after a fade up: run when the fade has finished, or at once if the picture is reframed part way.
    const step = (next: () => void) => {
      const run = () => {
        if (pendingStep.current !== run) return;
        pendingStep.current = null;
        next();
      };
      pendingStep.current = run;
      fade(1, then(run));
    };
    // Still i: its line is due when it shows (the first a lead after the sheet opens), and the next still's fade starts
    // a hold after that line is said, or after the pose is drawn when there is no line.
    const at = (i: number) => {
      const s = schedule[i]!;
      const onward = () => {
        if (!live) return;
        const next = schedule[i + 1];
        if (next) {
          const wait = hold(i, next.start - REEF_LESSON_FADE_MS - s.start);
          planned += next.start - s.start;
          timers.push(setTimeout(then(() => { since[i + 1] = drawnLagoon.current; step(() => { showStill(i + 1); fade(0); at(i + 1); }); }), wait));
        } else if (!reader) {
          const wait = hold(i, REEF_LESSON_STILL_MS);
          const due = planned + REEF_LESSON_STILL_MS + REEF_LESSON_FADE_MS;
          timers.push(setTimeout(then(() => {
            const lagoon = drawnLagoon.current;
            step(() => { loopDue.current = { cycle: cycle + 1, at: due, lagoon, lesson }; setCycle((n) => n + 1); });
          }), wait));
        }
      };
      const due = i === 0 ? Math.max(0, planned + s.start - monotonicNow()) : 0;
      if (i === 0) planned += s.start;
      timers.push(setTimeout(then(() => whenDrawn(i, () => { if (s.line) say(i, s.line, onward); else onward(); })), due));
    };
    // The first still: the surface's refs at once, so no frame draws another; the screen's state on the next tick.
    stillNow.current = 0;
    drawNow.current = true;
    timers.push(setTimeout(() => showStill(0), 0));
    at(0);
    return () => { live = false; pendingStep.current = null; poseDrawn.current = null; timers.forEach(clearTimeout); cover.stopAnimation(); };
  }, [stills, reader, active, lesson, cycle, fade, showStill, cover, recordedNarration]);
  // Reframed while the stills show (a rotation, a new text size): the old lagoon has gone with its framing (above), so
  // the pose showing is drawn again on the new one, and a step whose fade was cut off by the reframe runs at once.
  // Closing and the background are not reframes: they cancel (the timetable's cleanup).
  const framed = useRef(view);
  useLayoutEffect(() => {
    if (framed.current === view) return;
    framed.current = view;
    if (!stills || !active) return;
    const run = pendingStep.current;
    if (run) run();
    else showStill(stillNow.current);
  }, [view, stills, active, showStill]);
  // A new loop of the stills starts on a fresh round, faded in.
  useEffect(() => { if (cycle > 0) fade(0); }, [cycle, fade]);

  const publish = useCallback((next: Marks) => {
    if (sameMarks(shownMarks.current, next)) return;
    shownMarks.current = next;
    setMarks(next);
  }, []);
  /** The moving lesson's cover, from its own frame time: set only when it changes. */
  const veil = useCallback((to: number) => {
    if (to === coverNow.current) return;
    coverNow.current = to;
    cover.setValue(to);
  }, [cover]);

  const frame = useCallback((renderer: WebGLRenderer, _w: number, _h: number, dt: number) => {
    let s = showing.current;
    const fresh = (first: boolean) => new Showing(new ReefLessonRound(lesson, view.frame), new LagoonWorld(look, { outfit }), first);
    if (!s) s = showing.current = fresh(true);
    if (stills) {
      const want = reefLessonStills(lesson)[stillNow.current]!;
      // The round only plays on: going back to the first still is a new round.
      if (s.round.time > want.at) {
        s.world.dispose();
        s = showing.current = fresh(true);
      }
      s.round.seek(want.at);
    } else {
      s.play(dt);
      // Fully covered after its rest: the next showing starts under the cover, and fades in as it plays.
      if (reefLessonVeil(s) >= 1 && s.round.done) {
        s.world.dispose();
        s = showing.current = fresh(false);
      }
      veil(reefLessonVeil(s));
    }
    s.world.update({ ...s.round.scene(s.clock, stills, outfit), scenery });
    s.world.render(renderer);
    drawnLagoon.current = lagoons.current;
    // Drawn: a line waiting for this very pose may now be said.
    if (stills && drawnPose.current !== stillNow.current) {
      drawnPose.current = stillNow.current;
      poseDrawn.current?.(drawnPose.current);
    }
    publish({ pointer: s.round.pointer, ...s.round.cue });
    if (stills && drawNow.current) {
      drawNow.current = false;
      setDrawing(false);
    }
  }, [lesson, view, look, outfit, stills, scenery, veil, publish]);

  const k = view.scale, arena = view.arena, o = view.frame.origin;
  // Scaled about its middle: placed so its top-left, past the cut bar, is the picture's (or centred in it).
  const left = view.offset.x + (arena.width * (k - 1)) / 2, top = view.offset.y - view.crop * k + (arena.height * (k - 1)) / 2;
  const { pointer, from, link } = marks;
  return <View testID="reef-lesson" accessible accessibilityRole="image" accessibilityLabel={REEF_LESSON_LABEL}
    style={{ width: box.width, height: box.height, borderRadius: 20, overflow: "hidden", backgroundColor: "#BFE6F2", alignSelf: "center" }}>
    {active ? <View pointerEvents="none" testID="reef-lesson-arena" style={{ position: "absolute", left, top, width: arena.width, height: arena.height, transform: [{ scale: k }] }}>
      <GLStage onFrame={frame} active={stills ? drawing : true} testID="reef-lesson-gl"/>
      {from || link ? <Svg testID="reef-lesson-cue" width={arena.width} height={arena.height} style={{ position: "absolute", left: 0, top: 0 }}>
        {from ? <Path testID="reef-lesson-from" d={roundRect(from.x - o.x - 3, from.y - o.y - 3, from.width + 6, from.height + 6, 8)} fill="#FFFFFF" fillOpacity={0.22} stroke="#FFFFFF" strokeOpacity={0.9} strokeWidth={3} strokeDasharray="7 6"/> : null}
        {link ? <Path testID="reef-lesson-link" d={`M${link.x - o.x} ${link.top - o.y}V${link.bottom - o.y}`} stroke="#FFFFFF" strokeOpacity={0.85} strokeWidth={4} strokeLinecap="round" strokeDasharray="1 9"/> : null}
      </Svg> : null}
      {pointer ? <Hand x={pointer.x - o.x} y={pointer.y - o.y} room={arena.height - (pointer.y - o.y)} opacity={pointer.opacity}/> : null}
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
/** A rounded rectangle's outline (an Svg path). */
const roundRect = (x: number, y: number, w: number, h: number, r: number) =>
  `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`;

function Hand({ x, y, room, opacity }: { x: number; y: number; room: number; opacity: number }) {
  const tilt = HAND_TILT * Math.min(1, Math.max(0, (HAND_REACH - room) / (HAND_REACH - HAND_LOW)));
  // Turned about the fingertip, (15, 3) in its 40 × 50 box, which is (-5, -22) from the box's middle.
  const turn = tilt > 0 ? [{ translateX: -5 }, { translateY: -22 }, { rotate: `${-tilt}deg` }, { translateY: 22 }, { translateX: 5 }] : undefined;
  return <View testID="reef-lesson-hand" pointerEvents="none" style={{ position: "absolute", left: x - 15, top: y - 3, opacity, transform: turn }}>
    <Svg width={40} height={50} viewBox="0 0 40 50">
      <Path d="M11 22V7a4 4 0 0 1 8 0v13h2v-3a4 4 0 0 1 8 0v4a4 4 0 0 1 7 2.5V35c0 7-5 12-12 12h-3c-6 0-10-3-13-8l-5-8a3.6 3.6 0 0 1 6-4z" fill="#FFFFFF" stroke={INK} strokeWidth={2.4} strokeLinejoin="round"/>
    </Svg>
  </View>;
}
