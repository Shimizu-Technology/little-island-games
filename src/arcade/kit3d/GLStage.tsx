import React, { useContext, useLayoutEffect, useRef } from 'react';
import { PixelRatio, Platform, View, type LayoutChangeEvent, type ViewStyle } from 'react-native';
import { GLView, type ExpoWebGLRenderingContext } from 'expo-gl';
import './hermes';
import { shownFrames, type ReadPresented, type ShownFrames } from './shownFrames';
import { BUSY, frameBacklog } from './backlog';
import { FirstFrame } from './firstFrame';
import { WebGLRenderer } from 'three';

const FILL: ViewStyle = { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 };

/** Frames still drawn while paused after a turn or resize: the native buffer may follow the layout a few frames late. */
const RESIZE_STILLS = 12;

/**
 * Display frames from a round's first frame reading drawn to letting the round show. The GL thread's count moves as it
 * runs the frame's flush, before the display link asks for that frame's present on its next display frame. That present
 * can queue behind one more frame sent meanwhile (backlog.ts holds at two), and it reaches the screen a display frame
 * after it runs: 50 ms at 60 Hz, which the screen's own limit still bounds.
 */
export const FIRST_PRESENT_FRAMES = 3;

/**
 * `shown` reads the frames that reached the screen since it was last called (shownFrames.ts says what that
 * can't see). It is missing, or returns undefined, where the native side can't tell; time the callback itself then.
 */
export type GLFrame = (renderer: WebGLRenderer, width: number, height: number, dt: number, shown?: ShownFrames) => void;

/**
 * iOS builds made with our expo-gl patch (patches/README.md) have both. `getPresentedFrames` is called only
 * when a frame meter asks, so family builds never call it. `getFramesDrawn` is read for each frame about to be
 * sent, in play or a paused still, in every such build, to bound the frames queued for the GL thread (backlog.ts),
 * and while a round waits for its first picture, until that frame is drawn. Never more than once a display frame.
 * Read from the JSI module table that `requireOptionalNativeModule` itself checks first, so this file imports
 * no Expo runtime (tests that load a board without mocking expo-gl stay importable).
 */
const native = Platform.OS === 'ios'
  ? ((globalThis as { expo?: { modules?: Record<string, { getPresentedFrames?: ReadPresented; getFramesDrawn?: (contextId: number) => number | null } | undefined> } }).expo?.modules?.ExpoGL ?? null)
  : null;

/**
 * One expo-gl surface driven by three.js. The frame callback runs on the JS thread once per
 * display frame; it owns simulation and drawing so input, state and pixels stay in lockstep.
 */
export function GLStage({ onFrame, active, testID }: { onFrame: GLFrame; active: boolean; testID?: string }) {
  const frame = useRef(onFrame), live = useRef(active);
  useLayoutEffect(() => { frame.current = onFrame; live.current = active; }, [onFrame, active]);
  const stop = useRef<() => void>(() => {});
  // Layout effects, so no frame falls between a board or lesson freeing its scene as this stage goes and the loop stopping.
  useLayoutEffect(() => () => stop.current(), []);
  // expo-gl sets the context's drawing size once, when it is made. After a turn only the layout knows
  // the new size, and the native buffer follows the layout in physical pixels. On the web the canvas is live.
  const layout = useRef<{ width: number; height: number } | null>(null);
  const onLayout = (e: LayoutChangeEvent) => { layout.current = { width: PixelRatio.getPixelSizeForLayoutSize(e.nativeEvent.layout.width), height: PixelRatio.getPixelSizeForLayoutSize(e.nativeEvent.layout.height) }; };
  const gone = useRef(false);
  useLayoutEffect(() => { gone.current = false; return () => { gone.current = true; }; }, []);
  // Around a round's board (FirstFrame), the screen keeps the view the round started from up until this stage's first
  // frame has reached the screen, so the round never opens on its own controls over an empty scene. Where the GL thread's
  // drawn count exists (iOS builds with our expo-gl patch) that is FIRST_PRESENT_FRAMES display frames after the count
  // says it is drawn: under load, context creation and the first frame's shader compiles can keep a sent frame queued for
  // many display frames. Elsewhere it is a display frame after the frame is sent. A stage that never draws lets go as it
  // goes, and the screen stops waiting at its limit anyway.
  const firstFrame = useContext(FirstFrame), firstDrawn = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    if (!firstFrame) return;
    const done = firstFrame();
    firstDrawn.current = done;
    return () => { firstDrawn.current = null; done(); };
  }, [firstFrame]);
  const create = (gl: ExpoWebGLRenderingContext) => {
    // The context can arrive after the stage has already unmounted: start nothing then.
    if (gone.current) return;
    // A second context (StrictMode or a GL view remount) replaces the first loop and renderer.
    stop.current();
    let width = gl.drawingBufferWidth, height = gl.drawingBufferHeight;
    // three only needs a canvas-shaped object: the context does all drawing.
    const canvas = { width, height, style: {}, clientWidth: width, clientHeight: height, addEventListener() {}, removeEventListener() {}, getContext: () => gl } as unknown as HTMLCanvasElement & { clientWidth: number; clientHeight: number };
    const renderer = new WebGLRenderer({ canvas, context: gl as unknown as WebGL2RenderingContext, antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(1);
    renderer.setSize(width, height, false);
    const shown = shownFrames(gl.contextId, native?.getPresentedFrames);
    // No getter (web, Android, an older native build): never holds.
    const drawnCount = native?.getFramesDrawn;
    // Read at most once a display frame: the backlog and a round's first picture share the reading.
    let ticks = 0, readAt = -1, count: number | null | undefined;
    const readDrawn = drawnCount && (() => { if (readAt !== ticks) { readAt = ticks; count = drawnCount(gl.contextId); } return count; });
    const backlog = frameBacklog(readDrawn);
    // 1 once this context's first frame is sent, 2 once the round is let go. `presentIn` counts down from the display
    // frame the count first said drawn.
    let raf = 0, last = 0, running = true, stills = 1, first = 0, presentIn = -1;
    // Read only while a round waits (a stage nobody waits on reads the count only for frames it sends), until the frame
    // is drawn, resting or sizeless included: a paused round's still is drawn all the same. A busy lock says nothing this
    // tick: ask again on the next. No count (an older build, a context gone, a reading that is not a count) lets go as
    // before the count existed.
    const firstShown = () => {
      if (!firstDrawn.current || !readDrawn) return true;
      if (presentIn < 0) {
        const n = readDrawn();
        if (n === BUSY) return false;
        if (typeof n !== 'number' || !(n >= 0)) return true;
        if (n < 1) return false;
        presentIn = FIRST_PRESENT_FRAMES;
      }
      return presentIn-- <= 0;
    };
    const tick = (now: number) => {
      if (!running) return;
      raf = requestAnimationFrame(tick);
      ticks++;
      if (first === 1 && firstShown()) { first = 2; const done = firstDrawn.current; firstDrawn.current = null; done?.(); }
      // Clamp both ends: a stalled frame never jumps the run, and an out-of-order timestamp never runs it backwards.
      const dt = last && now > last ? Math.min(.05, (now - last) / 1000) : 1 / 60;
      // Follow a rotation or resize, and skip frames while the surface has no size.
      const laid = Platform.OS === 'web' ? null : layout.current;
      const w = laid ? laid.width : gl.drawingBufferWidth, h = laid ? laid.height : gl.drawingBufferHeight;
      if (w <= 0 || h <= 0) { last = now; return; }
      if (w !== width || h !== height) { width = w; height = h; canvas.width = w; canvas.height = h; canvas.clientWidth = w; canvas.clientHeight = h; renderer.setSize(w, h, false); stills = RESIZE_STILLS; }
      // Paused or in the background: draw one still frame (a few after a resize), then stop drawing until play resumes.
      // A resting or sizeless stage reads the count only while a round waits for its first picture. A GL thread too far behind skips this tick and keeps
      // `last`, so in play the next frame's dt covers the wait, clamped as ever: a held board slows down and never
      // jumps. Stills wait the same way and are counted only when sent. The native buffer is resized by a job on
      // the same GL queue, asked for at the turn: stills sent all at once could all queue ahead of it and draw into
      // the old buffer, leaving the paused picture squeezed until play resumed. Held to two queued, the rest draw
      // after it. The valve still lets one through every half second, so a paused picture always comes.
      if (!live.current && stills <= 0) { last = now; return; }
      if (backlog.behind(now)) return;
      stills = live.current ? Math.max(1, stills - 1) : stills - 1;
      last = now;
      frame.current(renderer, width, height, live.current ? dt : 0, shown);
      gl.endFrameEXP();
      backlog.sent(now);
      if (!first) first = 1;
    };
    raf = requestAnimationFrame(tick);
    stop.current = () => { running = false; cancelAnimationFrame(raf); renderer.dispose(); };
  };
  return <View style={FILL} pointerEvents="none" testID={testID} onLayout={onLayout}>
    <GLView style={FILL} onContextCreate={create} msaaSamples={4}/>
  </View>;
}
