/**
 * Reef Builder's 3D board (RB1.12, issue #586): World 1 and Free Play on the 3D Little Lagoon. RB1.13 (issue #587)
 * wires it into the shared screen behind `REEF_3D` (play/Round3D.tsx, loaded only when a 3D round first plays).
 *
 * - The round is RB1.05's runtime engine, held with RB1.07's gesture and RB1.08's "Show a fit" plan in a board run
 *   (run.ts). It steps on the GL stage's own frame clock, so a pause, a sheet or the background stops it where it is.
 * - Everything is placed by RB1.07's layout through the board's framing (band.ts): the lagoon stage (three/), the
 *   28 pt score line, the streak badge, the 44 pt "Show a fit" and "Finish" buttons, and the touch surface. The shared
 *   screen's 48 pt "controls" bar (Back and Pause) sits over the arena's top; the board frames below it.
 * - Touches: the native surface reads them on the UI thread and hands each to the board in order; the next GL frame
 *   draws the lift, the landing light and the drop. A touch that starts on "Show a fit" or "Finish" works the button
 *   alone; a drag passing over them never presses them.
 * - Drag cancellation is the board's alone: Pause, a sheet and the background (`active` false), a turn or resize, a
 *   tide starting and the round leaving play each send the coral home with nothing placed.
 * - The dragged coral is drawn above everything the board draws: while it passes a band control, that control steps
 *   aside (it is not drawn under the coral). Only the shared bar's Back and Pause stay over it, as the spec accepts.
 *
 * RB1.13 adds the round's life around the play:
 * - **Opening** (resume.ts): a new round, a device record's round as it was left, or today's v2 round converted once.
 *   A resumed `cleared` or `over` round replays its ending from the start, so its result is fixed there through
 *   `onEnd`; a resumed `stopped` Free Play round opens ended and hands its result over at once.
 * - **The device record**: the board sends the round's state to `onSaveReef` as it opens and every time the round
 *   itself changes: each drop, a refused drop past ten, a Helper switch and a Free Play Finish. The shared screen writes
 *   it to the learner's `reef-3d-v1` record, never to the family save.
 * - **The idle prompt** (idle.ts), **the first-time hint** (firstDrop.ts), **the frame meter** (meter.ts) and Free
 *   Play's **"passed best"** (best.ts).
 * - **Its size**: the board fills the view the shared screen gives it and lays out from its own measured size, read
 *   from `onLayout` on its own root, which mounts with the board. The arena size in its props is only the first guess
 *   until that measurement: on the web the shared screen's arena view is reused from the level map, so its own
 *   `onLayout` never reports and its size stays the screen's 62 pt-short opening guess.
 *
 * RB1.14 (issue #588) adds the round's life you can see, hear and feel:
 * - **Celebrations** (celebrate.ts): the slot bubbles, the sand puff, a clear's glow, lift and drift, the points and
 *   the praise word, freed fish, Clean Reef, the tide, the out-of-hearts settle, the win cheer, and the Islander's
 *   and Pip's moods. They run on the round's own play time, so they freeze under Pause, a sheet and the background.
 * - **Sounds** (sounds.ts): each event's cue plays on its frame through the shared screen's `onTone`, with no haptic
 *   there, so the shared Sound and effects switches gate them as every game's are.
 * - **Haptics**: the board vibrates itself with the app's existing `feel()` rows, only while the haptics setting is
 *   on (`haptics`), the round is active and motion isn't reduced. A bad drop gives nothing at all.
 */
import React, { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Platform, Text, useWindowDimensions, View, type LayoutChangeEvent, type ViewStyle } from "react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import Svg, { Circle, Path } from "react-native-svg";
import type { WebGLRenderer } from "three";
import { useReducedMotion } from "../../../../components/motion";
import { sendReaderTo } from "../../../../components/readerFocus";
import { announce, useScreenReader } from "../../../../components/screenReader";
import { useActiveIslanderLook } from "../../../../islander/active";
import { useNunitoLoaded } from "../../../../ui/fonts";
import { GLStage } from "../../../kit3d/GLStage";
import type { ArcadeBoardProps } from "../../../plays";
import type { ArcadeResult } from "../../../types";
import { LagoonWorld } from "../three/LagoonWorld";
import { reef3DBoardFrame, reef3DGoalText, reef3DNumber, reef3DOverlaps, REEF3D_HEART_GAP, REEF3D_HEART_SIZE, type Reef3DBoardFrame } from "./band";
import { CORALS } from "./corals";
import { makeTenPastTenAt, reef3DDisplay, reef3DResult, reef3DSkillAssisted, streakDisplayCount, type Reef3DEvent, type Reef3DRuntime } from "./engine3d";
import { reef3DPassedBest } from "./best";
import { reef3DTrayCoralRect } from "./gesture";
import { createReef3DIdle, reef3DIdleMove, reef3DIdlePose, reef3DIdleShowing, reef3DIdleStep, reef3DIdleTouched, REEF3D_IDLE_MS, type Reef3DIdleMove, type Reef3DIdlePose } from "./idle";
import type { Reef3DLayout, Reef3DLayoutMode, Reef3DRect } from "./layout";
import { Reef3DFrameClock } from "./meter";
import { reef3DOpening, type Reef3DSaved } from "./resume";
import type { Reef3DState } from "./state";
import { REEF3D_FIRST_DROP } from "./words";
import { createReef3DFx, reef3DCelebration, reef3DFxLabels, reef3DFxOn, reef3DFxPassedBest, reef3DFxPrune, type Reef3DFx, type ReefFxLabels } from "./celebrate";
import { reef3DCues, reef3DVibrate } from "./sounds";
import { REEF3D_CHOOSE_FIRST, reef3DChosenLine, reef3DCoralLabel, reef3DEventLines, reef3DFitLine, Reef3DReaderQueue, reef3DSpaceLabel } from "./a11y";
import { REEF3D_SPOT_DASH, REEF3D_SPOT_DASH_WIDTH, REEF3D_SPOT_EDGE, REEF3D_SPOT_EDGE_WIDTH, reef3DKeyAction, type Reef3DKeyAction } from "./keys";
import { Reef3DReaderReef } from "./ReaderReef";
import {
  createReef3DBoardRun,
  reef3DAimOf,
  reef3DAim,
  reef3DChoose,
  reef3DNudge,
  reef3DPlaceAimed,
  reef3DAimFresh,
  reef3DReaderMove,
  reef3DFreshAim,
  reef3DPutBack,
  reef3DStartAim,
  reef3DCancel,
  reef3DHintKey,
  reef3DFitGlowing,
  reef3DHeldRect,
  reef3DHintDue,
  reef3DNumberPreview,
  reef3DPause,
  reef3DPlanHint,
  reef3DResume,
  reef3DSceneFrame,
  reef3DSend,
  reef3DShowFit,
  reef3DStep,
  reef3DTouch,
  type Reef3DBoardRun,
  type Reef3DRunStep,
} from "./run";
import { ReefSurface } from "./Surface";
import { ReefTotals, reefTotalBoxes, type ReefTotalsReading } from "./ReefTotals";
import { reefLiftInside, type ReefPressStart, type ReefTouchKind } from "./touchSurface";

export const SHOW_A_FIT = "Show a fit";
export const FINISH = "Finish";
const INK = "#24414A", CREAM = "#FFF8E4", GOLD = "#FFD36A", HEART = "#F28B87", HEART_SPENT = "#C9D3D6";
const ZERO = { top: 0, bottom: 0, left: 0, right: 0 } as const;

export type ReefBoard3DProps = ArcadeBoardProps & {
  /** The system text size; read from the window when left out. */
  textScale?: number;
  /** Shows "Drag a coral onto the reef" until the first drop: set for a new round on a learner's first round. */
  firstDropHint?: boolean;
  /** The round's first drop happened: the hint ends with that saved drop, for good. */
  onFirstDrop?: () => void;
  /** Free Play: the chosen name's saved best on the family board, or null when it has none. */
  best?: number | null;
  /** Free Play: the round's score has just passed `best`, once a round. Pip's cheer (RB1.14) hooks on here. */
  onPassedBest?: () => void;
  /**
   * Feeds the frame meter (Little Island Dev only, `showReef3DFrameMeter`). Left out, the board keeps no frame clock
   * and never reads the frames shown on screen, so a family build never calls `getPresentedFrames`.
   */
  measureFrames?: boolean;
  /** A saved round was handed over that can't be played, so a new round opened instead. Called once, as it opens. */
  onRefusedSave?: () => void;
  /** The app's haptics setting (Sound and effects both on), read by RoundStore.tsx. Left out, nothing vibrates. */
  haptics?: boolean;
};

const modeOf = (level: ArcadeBoardProps["level"]): Reef3DLayoutMode => (level === "endless" ? "free" : level.world === "learn" ? "make-ten" : "world");
const box = (r: Reef3DRect): ViewStyle => ({ position: "absolute", left: r.x, top: r.y, width: r.width, height: r.height });
/** One line of text, its line box centred in `r` (the score line's 28 pt). */
const line = (r: Reef3DRect, lineHeight: number) => ({ position: "absolute" as const, left: r.x, top: r.y + (r.height - lineHeight) / 2, width: r.width, height: lineHeight });

/** What the board's views draw from the run: changes to these re-render the views; the GL stage draws every frame. */
type Hud = {
  readonly score: number;
  readonly lines: number;
  readonly target: number | null;
  readonly hearts: number;
  readonly maxHearts: number;
  readonly streak: number;
  readonly helper: boolean;
  readonly glowing: boolean;
  readonly selected: number | null;
  /** The selected coral's shape, so its ring is drawn from the hud alone. */
  readonly selectedShape: number | null;
  readonly playing: boolean;
  /** A coral is held, chosen by a tap, or aimed by the keyboard or the reader: the first-drop hint keeps off the reef. */
  readonly choosing: boolean;
  /** Band controls the held coral is passing over, drawn aside for now. */
  readonly aside: string;
  /** What the reader's buttons and the keyboard's spot read (RB1.16): the reef, the tray, the chosen coral, its spot and light. */
  readonly access: string;
  /** A screen reader is running: the reader's buttons are drawn. */
  readonly reader: boolean;
  /** Made from the run only when the hud changes (`withAccess`): the reader's labels, and the keyboard's outline. */
  readonly readerView: ReaderView | null;
  readonly aimCells: readonly { readonly row: number; readonly col: number }[] | null;
  readonly totals: ReefTotalsReading | null;
  readonly totalBoxes: ReturnType<typeof reefTotalBoxes> | null;
};

function hudOf(run: Reef3DBoardRun, frame: Reef3DBoardFrame | null, reader = false): Hud {
  const round = run.runtime.round, display = reef3DDisplay(run.runtime), stage = run.runtime.timeline.stage;
  // Out of hearts, the streak is over: its badge goes as the last heart does, through the hold, the settle and after.
  // Display only: the round keeps its streak as it was (the stored state, its moves and replays are unchanged).
  // A Helper switch off in Pause can end the round before its ending starts (round over, ending on Resume): hide it then too.
  const heartsOut = round.status === "over" || ((stage.kind === "ending" || stage.kind === "ended") && stage.reason === "over");
  const held = frame ? reef3DHeldRect(run, frame) : null;
  const preview = reef3DNumberPreview(run);
  const aside: string[] = [];
  if (held && frame) {
    const parts: [string, Reef3DRect | null][] = [["icon", frame.scoreLine.icon], ["goal", frame.scoreLine.goal], ["score", frame.scoreLine.score], ["hearts", frame.scoreLine.hearts], ["badge", frame.badge?.rect ?? null], ["fit", frame.showFit], ["finish", frame.finish]];
    for (const [id, r] of parts) if (r && reef3DOverlaps(r, held)) aside.push(id);
  }
  return {
    score: round.score,
    lines: round.lines,
    target: round.rules.target,
    hearts: display.hearts,
    maxHearts: round.rules.hearts === 0 ? 0 : round.helper ? round.rules.helperHearts : round.rules.hearts,
    streak: round.rules.targetSum !== undefined || heartsOut ? 0 : (streakDisplayCount(display.streak) ?? 0),
    helper: round.helper,
    glowing: reef3DFitGlowing(run),
    selected: run.gesture.drag ? null : run.gesture.selectedSlot,
    selectedShape: run.gesture.drag || run.gesture.selectedSlot === null ? null : (round.pieces[run.gesture.selectedSlot]?.shape ?? null),
    playing: round.status === "playing",
    choosing: run.gesture.drag !== null || run.gesture.activeFinger !== null || run.gesture.selectedSlot !== null || run.aim !== null,
    aside: aside.join(","),
    access: accessKey(run),
    reader,
    readerView: null,
    aimCells: null,
    totals: preview && preview.kind !== "blocked"
      ? [preview.row, preview.col, preview.rowSum.sum, preview.colSum.sum, preview.kind === "past-ten" ? preview.overLines.map(({ sum }) => {
        const value = run.runtime.round.pieces[run.gesture.drag?.slot ?? run.gesture.selectedSlot ?? -1]?.value ?? 0;
        return `${sum - value} + ${value} = ${sum}`;
      }).join(" · ") : ""]
      : null,
    totalBoxes: frame && preview && preview.kind !== "blocked" ? reefTotalBoxes(frame, preview.row, preview.col, held) : null,
  };
}
/** The hud with the reader's labels and the keyboard's outline made for it, from the same run. */
const withAccess = (h: Hud, run: Reef3DBoardRun): Hud => ({ ...h, readerView: h.reader ? readerLabels(run) : null, aimCells: aimOutline(run) });

/** Changes whenever a reader's label or the keyboard's spot would: a drop, a tide, the tray, the choice, the spot, the light. */
function accessKey(run: Reef3DBoardRun): string {
  const g = run.gesture, aim = reef3DAimOf(run), d = reef3DDisplay(run.runtime);
  return [reef3DHintKey(run.runtime), d.dimmed.join(""), d.washingRows.join(","), run.runtime.timeline.stage.kind, g.selectedSlot ?? "-", aim ? `${aim.row}.${aim.col}` : "-", g.tapTarget && !g.drag ? g.tapTarget.cells.map((c) => c.row * 8 + c.col).join(",") : "-"].join("|");
}
/** The same hud: every field but the two made from `access` and `reader`, which follow them. */
const sameHud = (a: Hud, b: Hud) => (Object.keys(a) as (keyof Hud)[]).every((k) => {
  if (k === "totals") return a.totals === b.totals || !!a.totals?.every((value, i) => b.totals?.[i] === value);
  if (k === "totalBoxes") return a.totalBoxes === b.totalBoxes || (a.totalBoxes && b.totalBoxes && (["row", "col"] as const).every((axis) => {
    const prev = a.totalBoxes![axis], next = b.totalBoxes![axis];
    return prev.x === next.x && prev.y === next.y && prev.width === next.width && prev.height === next.height;
  }));
  return k === "readerView" || k === "aimCells" || a[k] === b[k];
});

export function ReefBoard3D(props: ReefBoard3DProps) {
  const { level, seed, helper, active, width, height, outfit, atmosphere, onResult, onEnd } = props;
  const reduced = useReducedMotion();
  const look = useActiveIslanderLook();
  const font = useNunitoLoaded();
  const safe = useContext(SafeAreaInsetsContext) ?? ZERO;
  const { fontScale } = useWindowDimensions();
  const textScale = props.textScale ?? fontScale ?? 1;
  const mode = modeOf(level);
  // The board's own size, once its root has been laid out; the props' arena until then.
  const [measured, setMeasured] = useState<{ width: number; height: number } | null>(null);
  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const { width: w, height: h } = e.nativeEvent.layout;
    if (w > 0 && h > 0) setMeasured((prev) => (prev && prev.width === w && prev.height === h ? prev : { width: w, height: h }));
  }, []);
  const boxWidth = measured?.width ?? width, boxHeight = measured?.height ?? height;

  // One run per round: the shared screen keys the board by round. A saved round opens as it was left (resume.ts).
  const [opening] = useState(() => reef3DOpening(level === "endless" ? "endless" : level.id, seed, helper, props.savedReef as Reef3DSaved));
  const [initial] = useState(() => createReef3DBoardRun(opening.runtime));
  // A saved round was handed over, but it can't be played: a new round opened in its place.
  const [refused] = useState(() => !!props.savedReef && opening.opened === "new");
  const run = useRef<Reef3DBoardRun>(initial);
  const [hud, setHud] = useState<Hud>(() => withAccess(hudOf(initial, null), initial));
  // The first-time hint, only on a new round of a learner's first round. It ends with the first saved drop (below).
  const hinting = !!props.firstDropHint && opening.opened === "new";
  // The hint ends the moment the first drop is recorded (review 2 on #673): set in the same commit that clears the
  // choice, so it never comes back over the reef after that drop.
  const [hintDone, setHintDone] = useState(false);
  const hintFrom = useRef(false);

  const frame = useMemo(() => reef3DBoardFrame({
    width: boxWidth, height: boxHeight, insets: { top: safe.top, bottom: safe.bottom, left: safe.left, right: safe.right }, textScale, mode,
    helper: hud.helper, streak: hud.streak, goalText: reef3DGoalText(hud.lines, hud.target), scoreText: reef3DNumber(hud.score),
  }), [boxWidth, boxHeight, safe.top, safe.bottom, safe.left, safe.right, textScale, mode, hud.helper, hud.streak, hud.lines, hud.target, hud.score]);
  // Touches and the GL frame read the latest framing; it is set before the screen shows the new one.
  const frameRef = useRef(frame);
  useLayoutEffect(() => { frameRef.current = frame; }, [frame]);

  // The result, fixed when the ending starts (`onEnd`), and shown when its beat is over (`onResult`). The runtime sends
  // each of these once a round.
  const { onSaveReef, onFirstDrop, onPassedBest, onRefusedSave, best = null, onTone, haptics = false } = props;
  const callbacks = useRef({ onEnd, onResult, onSaveReef, onFirstDrop, onPassedBest, onRefusedSave, best, onTone });
  useEffect(() => { callbacks.current = { onEnd, onResult, onSaveReef, onFirstDrop, onPassedBest, onRefusedSave, best, onTone }; }, [onEnd, onResult, onSaveReef, onFirstDrop, onPassedBest, onRefusedSave, best, onTone]);
  // What may sound and vibrate now: only while the round is active (never under Pause, a sheet or the background).
  const feelNow = useRef({ active, haptics, reduced });
  // RB1.16: VoiceOver and TalkBack. The board speaks only while a screen reader runs. Its lines wait while the round
  // isn't active, from this same moment, and for a short lead after it comes back, so the shared screen's move to
  // Pause is read first (a11y.ts).
  const reader = useScreenReader();
  const readerNow = useRef(reader);
  const speech = useRef(new Reef3DReaderQueue());
  useLayoutEffect(() => {
    feelNow.current = { active, haptics, reduced };
    readerNow.current = reader;
    speech.current.hold(!active);
    // A reader turned off takes its waiting lines and focus move with it.
    if (!reader) speech.current.clear();
  }, [active, haptics, reduced, reader]);
  // What waits is delivered after the board has drawn: the focus move first (its button drawn with its latest label),
  // then the line. The lines stay in the queue until that moment, which asks the queue again, so a Pause committed in
  // the same moment (its hold runs first, above) keeps them there until play is back and the lead has passed.
  const [due, setDue] = useState(0);
  const speak = useCallback((ms = 0) => {
    speech.current.tick(ms);
    if (speech.current.ready && readerNow.current) setDue((n) => n + 1);
  }, []);
  const coralNodes = useRef<(View | null)[]>([null, null, null]);
  const spaceNodes = useRef<(View | null)[]>([]);
  useLayoutEffect(() => {
    if (!due || !readerNow.current || !feelNow.current.active) return;
    const out = speech.current.take();
    if (!out) return;
    const { focus, line } = out;
    if (focus) sendReaderTo(focus.kind === "coral" ? coralNodes.current[focus.slot] ?? null : spaceNodes.current[focus.space] ?? null);
    if (line) announce(line);
  }, [due]);
  const fx = useRef<Reef3DFx>(createReef3DFx());
  const streaks = mode !== "make-ten";
  const clockMs = useRef(0);
  const [pipLine, setPipLine] = useState("");
  const pipLineUntil = useRef(0);
  // The play time at which Pip's cheer last sounded, so a same-frame "passed best" never sounds it again.
  const pipAt = useRef<number | null>(null);
  const handle = useCallback((events: readonly Reef3DEvent[], before: Reef3DRuntime) => {
    if (events.length) {
      const refused = events.find((e) => e.kind === "past-ten-refused");
      if (refused) {
        setPipLine(refused.overLines.map((line) => `That makes ${line.sum}.`).join(" "));
        pipLineUntil.current = run.current.runtime.timeline.playTimeMs + 1500;
      } else if (events.some((e) => e.kind === "place" || e.kind === "pick" || e.kind === "past-ten-preview")) {
        pipLineUntil.current = 0;
        setPipLine("");
      }
      fx.current = reef3DFxOn(fx.current, before, events, { streaks });
      const now = feelNow.current;
      if (now.active) {
        for (const cue of reef3DCues(events, { streaks })) {
          if (cue.tone === "reef3d-pip") pipAt.current = run.current.runtime.timeline.playTimeMs;
          if (cue.tone) callbacks.current.onTone(cue.tone, false);
          if (cue.feel && now.haptics && !now.reduced) void reef3DVibrate(cue.feel, { reduceMotion: now.reduced });
        }
      }
      if (readerNow.current) {
        speech.current.say(...reef3DEventLines(run.current.runtime, events, { streaks }));
        // After a tide, the reader goes to the fresh tray's first coral.
        const slot = run.current.runtime.round.pieces.findIndex((p) => p !== null);
        if (slot >= 0 && events.some((e) => e.kind === "tide-done")) speech.current.focus({ kind: "coral", slot });
      }
    }
    for (const e of events) {
      if (e.kind === "ending-start") {
        callbacks.current.onEnd?.({ result: e.result, helped: reef3DSkillAssisted(run.current.runtime.round) });
      } else if (e.kind === "result-ready") {
        const result: ArcadeResult = e.result;
        callbacks.current.onResult(result, reef3DSkillAssisted(run.current.runtime.round));
      } else if (e.kind === "place" && hinting && !hintFrom.current) {
        hintFrom.current = true;
        setHintDone(true);
        callbacks.current.onFirstDrop?.();
      }
    }
  }, [hinting, streaks]);
  // The device record: the round's state as it opens and after every change of the round itself (a drop, a refused
  // drop past ten, a Helper switch, Finish). Frame steps change only the timeline, so they send nothing.
  const sent = useRef<Reef3DState | null>(null);
  const passed = useRef(false);
  const sendRound = useCallback(() => {
    const round = run.current.runtime.round, before = sent.current;
    if (round === before) return;
    sent.current = round;
    if (level === "endless" && !passed.current && before && reef3DPassedBest(callbacks.current.best, before.score, round.score)) {
      passed.current = true;
      callbacks.current.onPassedBest?.();
      // Pip cheers as the name passes its own best (keeping a loop this same drop earned, and sounding once).
      const at = run.current.runtime.timeline.playTimeMs;
      fx.current = reef3DFxPassedBest(fx.current, at);
      if (feelNow.current.active && pipAt.current !== at) {
        pipAt.current = at;
        callbacks.current.onTone("reef3d-pip", false);
      }
    }
    callbacks.current.onSaveReef?.(round);
  }, [level]);
  // The opening state goes to the record at once, as the 2D board's does. A resumed Free Play round that was finished
  // opens ended: its result is fixed and handed over now (the record exists only while its finish is unsaved).
  useEffect(() => {
    // A saved round that can't be played opened a new round instead: noted once, before the new round is sent.
    if (refused) callbacks.current.onRefusedSave?.();
    sendRound();
    const rt = run.current.runtime;
    if (rt.timeline.stage.kind === "ended") {
      const result = reef3DResult(rt.round);
      if (result) {
        callbacks.current.onEnd?.({ result, helped: reef3DSkillAssisted(rt.round) });
        callbacks.current.onResult(result, reef3DSkillAssisted(rt.round));
      }
    }
  }, [sendRound, refused]);
  // While a coral floats home, the stage keeps drawing until it is home, even under a just-opened Pause: set wherever
  // the run changes, so a Pause that sends the coral home keeps the stage live on the very next frame.
  const [floating, setFloating] = useState(false);
  const apply = useCallback((step: Reef3DRunStep) => {
    const before = run.current.runtime;
    run.current = step.run;
    handle(step.events, before);
    sendRound();
    const next = hudOf(step.run, frameRef.current, readerNow.current);
    setHud((prev) => (sameHud(prev, next) ? prev : withAccess(next, step.run)));
    setFloating(step.run.runtime.timeline.floatHomes.length > 0);
    speak();
  }, [handle, sendRound, speak]);

  // Pause, a sheet and the background: the drag goes home and the reef freezes. Coming back plays on at once. A board
  // that opens inactive (under a sheet, or in the background) opens frozen: the runtime starts playing, so it pauses.
  const wasActive = useRef(true);
  useEffect(() => {
    if (wasActive.current === active) return;
    wasActive.current = active;
    apply(active ? reef3DResume(run.current) : reef3DPause(run.current, frameRef.current.layout));
  }, [active, apply]);
  // A turn, a resize or a Split View change: the drag goes home and the layout redraws; the rules don't change.
  const shape = `${frame.layout.window.width}x${frame.layout.window.height}|${frame.layout.orientation}|${frame.origin.x},${frame.origin.y}`;
  const lastShape = useRef(shape);
  useEffect(() => {
    if (lastShape.current === shape) return;
    lastShape.current = shape;
    apply(reef3DCancel(run.current, frameRef.current.layout, "turn"));
  }, [shape, apply]);
  // The Pause sheet's Helper switch reaches the round (hearts, hint and the forgiving drop follow on the next drag).
  useEffect(() => {
    const round = run.current.runtime.round;
    if (round.status === "playing" && round.helper !== helper) apply(reef3DSend(run.current, frameRef.current.layout, { type: "helper", enabled: helper }));
  }, [helper, apply]);

  const world = useMemo(() => new LagoonWorld(look, { outfit, ...(atmosphere ? { atmosphere } : {}) }), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => world.dispose(), [world]);
  const clock = useRef(0);
  // The Islander's and Pip's clock runs only in play: under Pause they hold still while a coral floats home.
  const live = useRef(active);
  useLayoutEffect(() => { live.current = active; }, [active]);
  // The idle prompt's clock and the coral it shows, the frame meter, and the board's own frame clock (ms).
  const idle = useRef(createReef3DIdle(initial));
  const idleMove = useRef<{ key: string; move: Reef3DIdleMove | null } | null>(null);
  const [idlePose, setIdlePose] = useState<Reef3DIdlePose | null>(null);
  // Under Reduce Motion the prompt rests still: drawn once for its coral and layout, not again every frame.
  const idleStill = useRef<{ key: string; layout: Reef3DLayout } | null>(null);
  const [meter] = useState(() => (props.measureFrames ? new Reef3DFrameClock() : null));
  // The points, the praise word and "Clean Reef!" over the reef (celebrate.ts), redrawn only when they change.
  const [labels, setLabels] = useState<ReefFxLabels>(NO_LABELS);
  const onFrame = (renderer: WebGLRenderer, _w: number, _h: number, dt: number, shown?: () => number[] | undefined) => {
    const f = frameRef.current, ms = Number.isFinite(dt) && dt > 0 ? dt * 1000 : 0;
    clockMs.current += ms;
    const before = run.current.runtime;
    const stepped = reef3DStep(run.current, f.layout, ms);
    run.current = stepped.run;
    if (pipLineUntil.current && run.current.runtime.timeline.playTimeMs >= pipLineUntil.current) {
      pipLineUntil.current = 0;
      setPipLine("");
    }
    handle(stepped.events, before);
    sendRound();
    meter?.frame(shown?.() ?? clockMs.current, live.current && run.current.runtime.round.status === "playing");
    idle.current = reef3DIdleStep(idle.current, run.current, mode, live.current, ms);
    if (reef3DIdleShowing(idle.current, run.current, mode, live.current)) {
      const key = reef3DHintKey(run.current.runtime);
      if (idleMove.current?.key !== key) idleMove.current = { key, move: reef3DIdleMove(run.current) };
      const move = idleMove.current.move;
      const still = idleStill.current;
      if (!reduced || !still || still.key !== key || still.layout !== f.layout) {
        idleStill.current = reduced ? { key, layout: f.layout } : null;
        setIdlePose(move ? reef3DIdlePose(f.layout, move, idle.current.ms - REEF3D_IDLE_MS, reduced) : null);
      }
    } else {
      idleStill.current = null;
      if (idlePose) setIdlePose(null);
    }
    if (live.current && !reduced) clock.current += dt;
    fx.current = reef3DFxPrune(fx.current, run.current.runtime.timeline.playTimeMs);
    const celebration = reef3DCelebration(fx.current, run.current.runtime, reduced, { bandRight: f.layout.orientation === "sideways" });
    world.update(reef3DSceneFrame(run.current, f, { clock: clock.current, reducedMotion: reduced, outfit, celebration, ...(atmosphere ? { atmosphere } : {}) }));
    const nextLabels = reef3DFxLabels(fx.current, run.current.runtime, reduced);
    if (!sameLabels(labels, nextLabels)) setLabels(nextLabels);
    world.render(renderer);
    // "Show a fit" is planned after the frame is drawn, once the new tray's bud is over, so the bud never stalls; a tap
    // inside the bud plans then.
    if (reef3DHintDue(run.current)) run.current = reef3DPlanHint(run.current);
    const now = run.current, next = hudOf(now, f, readerNow.current);
    setHud((prev) => (sameHud(prev, next) ? prev : withAccess(next, now)));
    const still = run.current.runtime.timeline.floatHomes.length > 0;
    if (still !== floating) setFloating(still);
    speak(ms);
  };

  const onTouch = useCallback((kind: ReefTouchKind, id: number, x: number, y: number) => {
    // A touch queued from the UI thread can arrive after the round turns inactive but before Pause reaches the reef.
    if (kind !== "cancel" && !feelNow.current.active) return;
    const f = frameRef.current, sx = x + f.origin.x, sy = y + f.origin.y;
    // Any touch stops the idle prompt and starts its clock again.
    if (kind === "down") { idle.current = reef3DIdleTouched(idle.current); idleStill.current = null; setIdlePose(null); }
    if (kind === "cancel") apply(reef3DTouch(run.current, f.layout, id < 0 ? { kind: "cancel" } : { kind: "cancel", fingerId: id }));
    else apply(reef3DTouch(run.current, f.layout, { kind, fingerId: id, x: sx, y: sy }));
  }, [apply]);
  // RB1.16: the keyboard and the screen reader choose, aim and place as two taps do, through the run (run.ts). Like
  // a touch, each stops the idle prompt, and none does anything while the round isn't active.
  const stirred = useCallback(() => { idle.current = reef3DIdleTouched(idle.current); idleStill.current = null; setIdlePose(null); }, []);
  const readerCoral = useCallback((slot: number) => {
    if (!feelNow.current.active) return;
    const cur = run.current, piece = cur.runtime.round.pieces[slot], next = reef3DChoose(cur, slot);
    if (!piece || next.gesture.selectedSlot !== slot) return;
    stirred();
    speech.current.say(reef3DChosenLine(piece));
    apply({ run: next, events: [], outcome: "selected" });
  }, [apply, stirred]);
  const readerSpace = useCallback((row: number, col: number) => {
    if (!feelNow.current.active) return;
    const cur = run.current, slot = cur.gesture.selectedSlot;
    const piece = slot === null ? null : cur.runtime.round.pieces[slot];
    if (slot === null || cur.gesture.drag || !piece) {
      speech.current.say(REEF3D_CHOOSE_FIRST);
      speak();
      return;
    }
    stirred();
    if (makeTenPastTenAt(cur.runtime.round, piece, row, col)) {
      apply(reef3DPlaceAimed(reef3DAim(cur, row, col), frameRef.current.layout, "voiceover"));
      return;
    }
    const aim = reef3DAimOf(cur), t = cur.gesture.tapTarget;
    const onLight = (aim !== null && aim.row === row && aim.col === col) || (t !== null && t.slot === slot && t.cells.some((c) => c.row === row && c.col === col));
    // A second double tap on the spot or its light places the coral; a first one shows the light and says if it fits.
    if (onLight && t) {
      // A light that no longer matches its spot (a Helper switch, Show a fit) places nothing: the pair is worked out
      // again and the spot's line as it is now is said.
      if (!reef3DAimFresh(cur)) {
        const fresh = reef3DFreshAim(cur), at = reef3DAimOf(fresh) ?? { row, col };
        speech.current.say(reef3DFitLine(fresh.runtime.round, slot, at.row, at.col));
        apply({ run: fresh, events: [], outcome: "tap-preview" });
        return;
      }
      apply(reef3DPlaceAimed(cur, frameRef.current.layout, "voiceover"));
      return;
    }
    const next = reef3DAim(cur, row, col);
    if (next === cur) return;
    speech.current.say(reef3DFitLine(next.runtime.round, slot, row, col));
    apply({ run: next, events: [], outcome: "tap-preview" });
  }, [apply, speak, stirred]);
  const readerMove = useCallback((dRow: number, dCol: number) => {
    if (!feelNow.current.active) return;
    const cur = run.current, moved = reef3DReaderMove(cur, dRow, dCol), to = reef3DAimOf(moved.run);
    if (!moved.edge && (moved.run === cur || !to)) return;
    stirred();
    // The reader follows the spot to the next space, whose label says whether the coral fits there; at the reef's
    // edge it stays, and says so.
    if (moved.edge || !to) { speech.current.say("Edge of the reef"); speak(); return; }
    speech.current.focus({ kind: "space", space: to.row * 8 + to.col });
    apply({ run: moved.run, events: [], outcome: "tap-preview" });
  }, [apply, speak, stirred]);
  const pauseNow = useRef(props.onPause);
  useLayoutEffect(() => { pauseNow.current = props.onPause; }, [props.onPause]);
  const keyAction = useCallback((a: Reef3DKeyAction) => {
    const layout = frameRef.current.layout;
    stirred();
    switch (a.kind) {
      case "pause": pauseNow.current?.(); return;
      case "back":
        // A mouse drag goes home with nothing placed, and the chosen coral is put back.
        if (run.current.gesture.drag || run.current.gesture.activeFinger !== null) apply(reef3DCancel(run.current, layout, "pause"));
        apply({ run: reef3DPutBack(run.current), events: [], outcome: "cancelled" });
        return;
      case "choose": {
        const chosen = reef3DChoose(run.current, a.slot);
        if (chosen.gesture.selectedSlot !== a.slot) return;
        const start = reef3DAimOf(chosen) ?? reef3DStartAim(chosen);
        apply({ run: start ? reef3DAim(chosen, start.row, start.col, true) : chosen, events: [], outcome: "selected" });
        return;
      }
      case "move":
        if (run.current.gesture.selectedSlot !== null) apply({ run: reef3DNudge(run.current, a.dRow, a.dCol), events: [], outcome: "tap-preview" });
        return;
      case "place":
        apply(reef3DPlaceAimed(run.current, layout, "keyboard"));
        return;
    }
  }, [apply, stirred]);
  // The web's keys, heard only while the round is active (and checked again as each arrives, so a key landing as
  // Pause opens does nothing).
  useEffect(() => {
    if (Platform.OS !== "web" || !active || typeof window === "undefined") return;
    let live = true;
    const onKey = (e: KeyboardEvent) => {
      // A key landing as Pause opens, or after the board has gone, is the page's again: neither taken nor prevented
      // (review 1 on #673).
      const action = reef3DKeyAction(e);
      if (!live || !action || !feelNow.current.active) return;
      e.preventDefault();
      keyAction(action);
    };
    window.addEventListener("keydown", onKey);
    return () => { live = false; window.removeEventListener("keydown", onKey); };
  }, [active, keyAction]);
  const readerView = reader ? hud.readerView : null, aimCells = hud.aimCells;

  // The band's buttons do nothing while the round isn't active (a press can land as Pause opens).
  const showFit = useCallback(() => { if (feelNow.current.active) apply({ run: reef3DShowFit(run.current), events: [], outcome: "ignored" }); }, [apply]);
  const finish = useCallback(() => { if (feelNow.current.active) apply(reef3DSend(run.current, frameRef.current.layout, { type: "finish" })); }, [apply]);

  const aside = new Set(hud.aside ? hud.aside.split(",") : []);
  const shown = (id: string) => (aside.has(id) ? 0 : 1);
  const sl = frame.scoreLine;
  const text = { fontSize: sl.fontSize, lineHeight: sl.lineHeight, color: INK, ...(font ? { fontFamily: "Nunito_800ExtraBold", fontWeight: "normal" as const } : { fontWeight: "800" as const }) };
  const selectedRing = hud.selected !== null && hud.selectedShape !== null ? ringFor(frame, hud.selected, hud.selectedShape) : null;
  const label = level === "endless" ? "Free Play reef" : `Reef, level ${level.id}`;

  return (
    <View testID="reef3d-board" onLayout={onLayout} style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0, overflow: "hidden", backgroundColor: "#BFE6F2" }}>
      <View testID="reef3d-arena" style={{ position: "absolute", left: 0, top: 0, width: frame.arena.width, height: frame.arena.height }}>
        <GLStage onFrame={onFrame} active={active || floating} testID="reef3d-gl"/>
        <View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, width: frame.arena.width, height: frame.arena.height }}>
          {/* The cream strip reaches 6 pt past the goal icon and the hearts, so neither sits on its rounded ends. */}
          <View testID="reef3d-score-line" style={box(sl.rect)}>
            <View style={{ position: "absolute", left: -6, top: 0, right: -6, bottom: 0, borderRadius: 14, backgroundColor: "#FFF8E4D9" }}/>
          </View>
          <View testID="reef3d-goal-icon" style={{ ...box(sl.icon), opacity: shown("icon") }}><GoalIcon size={sl.icon.width}/></View>
          <Text testID="reef3d-goal" allowFontScaling={false} numberOfLines={1} style={{ ...line(sl.goal, sl.lineHeight), ...text, opacity: shown("goal") }}>{reef3DGoalText(hud.lines, hud.target)}</Text>
          <Text testID="reef3d-score" allowFontScaling={false} numberOfLines={1} style={{ ...line(sl.score, sl.lineHeight), ...text, opacity: shown("score") }}>{reef3DNumber(hud.score)}</Text>
          {hud.maxHearts > 0 ? <View testID="reef3d-hearts" accessible accessibilityLabel={`${hud.hearts} of ${hud.maxHearts} hearts`} style={{ ...box(sl.hearts), flexDirection: "row", justifyContent: "flex-end", gap: REEF3D_HEART_GAP, opacity: shown("hearts") }}>
            {Array.from({ length: hud.maxHearts }, (_, i) => <HeartIcon key={i} full={i < hud.hearts}/>)}
          </View> : null}
          {frame.badge ? <View testID="reef3d-badge" accessible accessibilityLabel={frame.badge.accessibilityLabel} style={{ ...box(frame.badge.rect), opacity: shown("badge") }}>
            <View style={{ position: "absolute", left: -4, top: 0, right: -4, bottom: 0, borderRadius: frame.badge.rect.height / 2, backgroundColor: "#FFF8E4D9" }}/>
            <View style={{ position: "absolute", left: 0, top: frame.badge.shell.y - frame.badge.rect.y }}><ShellIcon size={frame.badge.shell.width}/></View>
            <Text testID="reef3d-badge-text" allowFontScaling={false} numberOfLines={1} style={{ position: "absolute", left: frame.badge.text.x - frame.badge.rect.x, top: 0, height: frame.badge.rect.height, fontSize: frame.badge.fontSize, lineHeight: frame.badge.rect.height, color: INK, ...(font ? { fontFamily: "Nunito_800ExtraBold", fontWeight: "normal" as const } : { fontWeight: "800" as const }) }}>{frame.badge.label}</Text>
          </View> : null}
          {selectedRing ? <View testID="reef3d-selected" style={{ ...box(selectedRing), borderRadius: 14, borderWidth: 2, borderColor: "#FFFFFFB3", backgroundColor: "#FFFFFF26" }}/> : null}
        </View>
        {hinting && !hintDone && hud.playing && !hud.choosing ? <View testID="reef3d-first-drop" pointerEvents="none" style={{ position: "absolute", left: frame.board.x + 8, top: frame.board.y + frame.board.height * 0.42, width: Math.max(0, frame.board.width - 16), alignItems: "center" }}>
          <Text allowFontScaling={false} style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 18, overflow: "hidden", backgroundColor: "#FFF8E4E6", color: INK, fontSize: 17, lineHeight: 22, textAlign: "center", ...(font ? { fontFamily: "Nunito_800ExtraBold", fontWeight: "normal" as const } : { fontWeight: "800" as const }) }}>{REEF3D_FIRST_DROP}</Text>
        </View> : null}
        {idlePose ? <IdlePrompt pose={idlePose} origin={frame.origin}/> : null}
        <FxLabels labels={labels} frame={frame} font={font}/>
        {mode === "make-ten" ? <ReefTotals frame={frame} totals={hud.totals} pipLine={pipLine} boxes={hud.totalBoxes}/> : null}
        {aimCells ? <View testID="reef3d-key-spot" pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0 }}>
          {aimCells.map((c) => {
            // A dark edge with a light dash inside it, so the outline reads on pale day sand and on night's (review 1).
            const radius = Math.max(3, frame.layout.space * 0.2);
            return <View key={`${c.row}.${c.col}`} style={{ position: "absolute", left: frame.board.x + c.col * frame.layout.space + 2, top: frame.board.y + c.row * frame.layout.space + 2, width: frame.layout.space - 4, height: frame.layout.space - 4, borderRadius: radius, borderWidth: REEF3D_SPOT_EDGE_WIDTH, borderColor: REEF3D_SPOT_EDGE }}>
              <View style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0, borderRadius: Math.max(1, radius - REEF3D_SPOT_EDGE_WIDTH), borderWidth: REEF3D_SPOT_DASH_WIDTH, borderColor: REEF3D_SPOT_DASH, borderStyle: "dashed" }}/>
            </View>;
          })}
        </View> : null}
        <ReefSurface active={active} label={label} onTouch={onTouch}>
          {readerView ? <Reef3DReaderReef slots={frame.slots} board={frame.board} corals={readerView.corals} spaces={readerView.spaces} chosen={readerView.chosen}
            onCoral={readerCoral} onSpace={readerSpace} onMove={readerMove}
            coralRef={(slot, node) => { coralNodes.current[slot] = node; }} spaceRef={(space, node) => { spaceNodes.current[space] = node; }}/> : null}
        </ReefSurface>
        {frame.showFit && hud.playing ? <BandButton testID="reef3d-show-fit" rect={frame.showFit} label={SHOW_A_FIT} glowing={hud.glowing} hidden={aside.has("fit")} onPress={showFit}><SparkIcon/></BandButton> : null}
        {frame.finish && hud.playing ? <BandButton testID="reef3d-finish" rect={frame.finish} label={FINISH} glowing={false} hidden={aside.has("finish")} onPress={finish}><FlagIcon/></BandButton> : null}
      </View>
    </View>
  );
}

const NO_LABELS: ReefFxLabels = { points: [], praise: null, cleanReef: null };

type ReaderView = { readonly corals: readonly (string | null)[]; readonly spaces: readonly string[]; readonly chosen: boolean };
/** The reader's labels (RB1.16): each tray coral, and each reef space with the chosen coral's light and spot. */
function readerLabels(run: Reef3DBoardRun): ReaderView {
  const rt = run.runtime, round = rt.round, d = reef3DDisplay(rt), makeTen = round.rules.targetSum !== undefined;
  const g = run.gesture, aim = reef3DAimOf(run), selected = g.drag ? null : g.selectedSlot;
  const corals = d.pieces.map((p, slot) => (p ? reef3DCoralLabel(slot, p, !d.dimmed[slot], { makeTen, chosen: selected === slot }) : null));
  const lit = new Set(g.tapTarget && !g.drag ? g.tapTarget.cells.map((c) => c.row * 8 + c.col) : []);
  const aimSpace = aim ? aim.row * 8 + aim.col : -1;
  const aimLine = aim && selected !== null ? reef3DFitLine(round, selected, aim.row, aim.col) : null;
  const spaces = Array.from({ length: 64 }, (_, s) => reef3DSpaceLabel({ board: d.board, rules: round.rules }, d.fish, Math.floor(s / 8), s % 8, { lit: lit.has(s), aimLine: s === aimSpace ? aimLine : null }));
  return { corals, spaces, chosen: selected !== null };
}

/** The keyboard's spot where the chosen coral can't land (no light there): its spaces, outlined. Null otherwise. */
function aimOutline(run: Reef3DBoardRun): { row: number; col: number }[] | null {
  const aim = run.aim, g = run.gesture;
  if (!aim || g.drag || g.selectedSlot !== aim.slot || g.tapTarget) return null;
  const coral = CORALS[run.runtime.round.pieces[aim.slot]?.shape ?? -1];
  return coral ? coral.cells.map(([r, c]) => ({ row: aim.row + r, col: aim.col + c })).filter((c) => c.row < 8 && c.col < 8) : null;
}
const round2 = (v: number) => Math.round(v * 50) / 50;
const sameLabels = (a: ReefFxLabels, b: ReefFxLabels) =>
  a.points.length === b.points.length && a.points.every((p, i) => p.text === b.points[i]!.text && p.space === b.points[i]!.space && round2(p.opacity) === round2(b.points[i]!.opacity) && round2(p.rise) === round2(b.points[i]!.rise))
  && (a.praise?.text ?? null) === (b.praise?.text ?? null) && round2(a.praise?.opacity ?? 0) === round2(b.praise?.opacity ?? 0)
  && (a.cleanReef?.text ?? null) === (b.cleanReef?.text ?? null) && round2(a.cleanReef?.opacity ?? 0) === round2(b.cleanReef?.opacity ?? 0);

/**
 * The words over the reef: a drop's points at its line's end, the praise word above them, and "Clean Reef!" over the
 * empty reef. Each sits on a cream pill so it reads on sand and coral alike, stays inside the board, and takes no
 * touches: play goes on under them.
 */
/**
 * Where "Clean Reef!" sits, in board rows from the top: the middle, unless the points (at their line's end) or the
 * praise word (above its line) are there; then the upper or lower quarter, whichever is farther from them.
 */
export function cleanReefRow(labels: ReefFxLabels): number {
  const taken = [...labels.points.map((p) => Math.floor(p.space / 8) + 0.5), ...(labels.praise ? [praiseRow(labels.praise.row)] : [])];
  const room = (row: number) => Math.min(...taken.map((t) => Math.abs(t - row)), Infinity);
  return [4, 2, 6].reduce((best, row) => (room(best) >= 2.5 ? best : room(row) > room(best) ? row : best));
}

/**
 * The praise word's line, in board rows: just above the points as they rise from its cleared row, or below that row
 * when it is the top or the next one, so it never shares the points' line (they sit at the row's end, clamped to the
 * board's top).
 */
const praiseBelow = (row: number) => row <= 1;
export const praiseRow = (row: number) => (praiseBelow(row) ? row + 2 : row - 1.5);

export function FxLabels({ labels, frame, font }: { labels: ReefFxLabels; frame: Reef3DBoardFrame; font: boolean }) {
  if (!labels.points.length && !labels.praise && !labels.cleanReef) return null;
  const b = frame.board, space = frame.layout.space;
  const face = font ? { fontFamily: "Nunito_800ExtraBold", fontWeight: "normal" as const } : { fontWeight: "800" as const };
  const pill = { paddingHorizontal: 10, borderRadius: 14, overflow: "hidden" as const, backgroundColor: "#FFF8E4E6", color: INK, textAlign: "center" as const, ...face };
  const size = Math.max(16, Math.min(24, space * 0.5));
  // The points' top on a row as they rise, kept inside the board.
  const pointsTop = (row: number, rise: number) => Math.max(b.y, b.y + (row + 0.5) * space - size * 0.8 - rise * space * 0.45);
  return <View testID="reef3d-fx-labels" pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0 }}>
    {labels.points.map((p, i) => {
      const row = Math.floor(p.space / 8), col = p.space % 8, width = space * 3;
      const centre = b.x + (col + 0.5) * space, left = Math.max(b.x, Math.min(b.x + b.width - width, centre - width / 2));
      return <View key={i} testID="reef3d-points" style={{ position: "absolute", left, top: pointsTop(row, p.rise), width, alignItems: "center", opacity: p.opacity }}>
        <Text allowFontScaling={false} numberOfLines={1} style={{ ...pill, fontSize: size, lineHeight: size * 1.3 }}>{p.text}</Text>
      </View>;
    })}
    {labels.praise ? <View testID="reef3d-praise" style={{ position: "absolute", left: b.x, width: b.width, top: praiseBelow(labels.praise.row) ? b.y + (labels.praise.row + 1.5) * space : Math.max(b.y, pointsTop(labels.praise.row, labels.praise.rise) - 2 - size * 1.5), alignItems: "center", opacity: labels.praise.opacity }}>
      <Text allowFontScaling={false} numberOfLines={1} style={{ ...pill, fontSize: size * 1.15, lineHeight: size * 1.5 }}>{labels.praise.text}</Text>
    </View> : null}
    {labels.cleanReef ? <View testID="reef3d-clean-reef" style={{ position: "absolute", left: b.x, width: b.width, top: b.y + cleanReefRow(labels) * space - size * 1.2, alignItems: "center", opacity: labels.cleanReef.opacity }}>
      <Text allowFontScaling={false} numberOfLines={1} style={{ ...pill, paddingHorizontal: 16, fontSize: size * 1.4, lineHeight: size * 1.85 }}>{labels.cleanReef.text}</Text>
    </View> : null}
  </View>;
}

/**
 * The idle prompt: a see-through coral sliding to a spot where it fits, with a soft hand under it. Takes no touches.
 * White with the board's ink outline, so it reads on pale sand and on the water alike.
 */
function IdlePrompt({ pose, origin }: { pose: Reef3DIdlePose; origin: { x: number; y: number } }) {
  const r = Math.max(3, pose.space * 0.28);
  return <View testID="reef3d-idle-prompt" pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0, opacity: pose.opacity }}>
    {pose.cells.map((c, i) => <View key={i} style={{ position: "absolute", left: c.x - origin.x + 1, top: c.y - origin.y + 1, width: c.width - 2, height: c.height - 2, borderRadius: r, backgroundColor: "#FFFFFF", borderWidth: 2, borderColor: INK }}/>)}
    <View style={{ position: "absolute", left: pose.hand.x - origin.x - 15, top: pose.hand.y - origin.y - 8 }}><HandIcon/></View>
  </View>;
}

/** A soft pointing hand, its fingertip at (15, 3). */
function HandIcon() {
  return <Svg width={40} height={50} viewBox="0 0 40 50">
    <Path d="M11 22V7a4 4 0 0 1 8 0v13h2v-3a4 4 0 0 1 8 0v4a4 4 0 0 1 7 2.5V35c0 7-5 12-12 12h-3c-6 0-10-3-13-8l-5-8a3.6 3.6 0 0 1 6-4z" fill="#FFFFFF" stroke={INK} strokeWidth={2.4} strokeLinejoin="round"/>
  </Svg>;
}

/** The soft ring around a selected tray coral, risen in its slot (arena points). */
function ringFor(frame: Reef3DBoardFrame, slot: number, shape: number): Reef3DRect | null {
  const coral = CORALS[shape] as (typeof CORALS)[number] | undefined;
  if (!coral) return null;
  const r = reef3DTrayCoralRect(frame.layout, slot, coral), pad = Math.max(6, frame.layout.space * 0.25);
  return { x: r.x - frame.origin.x - pad, y: r.y - frame.origin.y - pad - 5, width: r.width + 2 * pad, height: r.height + 2 * pad };
}

type PressEvent = { nativeEvent: Partial<ReefPressStart> };
const pressPoint = (e: PressEvent | undefined): ReefPressStart => {
  const n = e?.nativeEvent ?? {};
  return { locationX: n.locationX ?? NaN, locationY: n.locationY ?? NaN, pageX: n.pageX ?? NaN, pageY: n.pageY ?? NaN };
};

/**
 * A 44 × 44 pt band button. A touch that starts on it is its own until it lifts, so the board never steers from it;
 * a drag that started on the tray never presses it. It presses only when the finger lifts inside it: one that slides
 * off first presses nothing. Its icon takes no touches, so the touch's point is always the button's own.
 */
function BandButton({ testID, rect, label, glowing, hidden, onPress, children }: { testID: string; rect: Reef3DRect; label: string; glowing: boolean; hidden: boolean; onPress: () => void; children: React.ReactNode }) {
  const start = useRef<ReefPressStart | null>(null);
  // The web draws this as a <button>: Enter or Space on it (and a screen reader's click) sends one click with no
  // pointer behind it (`detail` 0), which presses it once (review 1 on #673). A pointer's click (`detail` 1 or more)
  // has already pressed through the responder above, and a click while a press is under way leaves that press its own.
  const webClick = Platform.OS === "web"
    ? { onClick: (e: { detail?: number }) => { if (!e.detail && start.current === null) onPress(); } }
    : {};
  return <View testID={testID} accessible accessibilityRole="button" accessibilityLabel={label} {...(webClick as object)}
    onStartShouldSetResponder={() => true} onResponderTerminationRequest={() => false}
    onResponderGrant={(e: PressEvent) => { start.current = pressPoint(e); }}
    onResponderRelease={(e: PressEvent) => {
      const from = start.current;
      start.current = null;
      if (from && reefLiftInside(from, pressPoint(e), rect.width, rect.height)) onPress();
    }}
    onResponderTerminate={() => { start.current = null; }}
    onAccessibilityTap={onPress}
    style={{ ...box(rect), alignItems: "center", justifyContent: "center", borderRadius: rect.width / 2, backgroundColor: glowing ? GOLD : CREAM, borderWidth: 2, borderColor: glowing ? "#E89B2E" : "#E8D8BE", opacity: hidden ? 0 : 1 }}>
    <View pointerEvents="none">{children}</View>
  </View>;
}

function HeartIcon({ full }: { full: boolean }) {
  return <Svg width={REEF3D_HEART_SIZE} height={REEF3D_HEART_SIZE} viewBox="0 0 24 24">
    <Path d="M12 21C8 17 2 13 2 7C2 1 10 1 12 6C14 1 22 1 22 7C22 13 16 17 12 21Z" fill={full ? HEART : HEART_SPENT} stroke={INK} strokeWidth={1.6}/>
  </Svg>;
}

/** The goal's line icon: three coral spaces in a row. */
function GoalIcon({ size }: { size: number }) {
  return <Svg width={size} height={size} viewBox="0 0 20 20">
    <Path d="M1 7h5.4v6H1zM7.3 7h5.4v6H7.3zM13.6 7H19v6h-5.4z" fill="#41C4A5" stroke={INK} strokeWidth={1.2} strokeLinejoin="round"/>
  </Svg>;
}

function ShellIcon({ size }: { size: number }) {
  return <Svg width={size} height={size} viewBox="0 0 20 20">
    <Path d="M10 2C5 2 2 6 2 11c0 2 1 4 3 5h10c2-1 3-3 3-5 0-5-3-9-8-9z" fill="#FFBE47" stroke={INK} strokeWidth={1.3} strokeLinejoin="round"/>
    <Path d="M10 3v13M6 5l1.6 11M14 5l-1.6 11" stroke={INK} strokeWidth={1} strokeLinecap="round"/>
  </Svg>;
}

/** "Show a fit": a small sparkle. */
function SparkIcon() {
  return <Svg width={24} height={24} viewBox="0 0 24 24">
    <Path d="M12 2l2.4 6.6L21 11l-6.6 2.4L12 20l-2.4-6.6L3 11l6.6-2.4z" fill="#FFBE47" stroke={INK} strokeWidth={1.5} strokeLinejoin="round"/>
    <Circle cx={19} cy={19} r={2} fill="#FFBE47" stroke={INK} strokeWidth={1.2}/>
  </Svg>;
}

/** "Finish": a little flag. */
function FlagIcon() {
  return <Svg width={24} height={24} viewBox="0 0 24 24">
    <Path d="M6 21V3" stroke={INK} strokeWidth={2} strokeLinecap="round"/>
    <Path d="M6 4h11l-2.5 4L17 12H6z" fill="#41C4A5" stroke={INK} strokeWidth={1.5} strokeLinejoin="round"/>
  </Svg>;
}
