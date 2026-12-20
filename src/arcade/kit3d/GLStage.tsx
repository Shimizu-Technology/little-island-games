import React, { useLayoutEffect, useRef } from 'react';
import { PixelRatio, Platform, View, type LayoutChangeEvent, type ViewStyle } from 'react-native';
import { GLView, type ExpoWebGLRenderingContext } from 'expo-gl';
import './hermes';
import { shownFrames, type ReadPresented, type ShownFrames } from './shownFrames';
import { frameBacklog } from './backlog';
import { WebGLRenderer } from 'three';

const FILL: ViewStyle = { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 };

/** Frames still drawn while paused after a turn or resize: the native buffer may follow the layout a few frames late. */
const RESIZE_STILLS = 12;

/**
 * `shown` reads the frames that reached the screen since it was last called (shownFrames.ts says what that
 * can't see). It is missing, or returns undefined, where the native side can't tell; time the callback itself then.
 */
export type GLFrame = (renderer: WebGLRenderer, width: number, height: number, dt: number, shown?: ShownFrames) => void;

/**
 * Our expo-gl patch adds this on iOS. Every build reads the count once per tick to bound the frames queued
 * ahead of the screen (backlog.ts); a frame meter reads it again when it asks.
 * Read from the JSI module table that `requireOptionalNativeModule` itself checks first, so this file imports
 * no Expo runtime (tests that load a board without mocking expo-gl stay importable).
 */
const presented = Platform.OS === 'ios'
  ? ((globalThis as { expo?: { modules?: Record<string, { getPresentedFrames?: ReadPresented } | undefined> } }).expo?.modules?.ExpoGL ?? null)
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
    const read = presented?.getPresentedFrames;
    const shown = shownFrames(gl.contextId, read);
    // Its own read, so a frame meter's readings stay its own. No getter: never holds.
    const backlog = frameBacklog(read && (() => read(gl.contextId)?.presented));
    let raf = 0, last = 0, running = true, stills = 1;
    const tick = (now: number) => {
      if (!running) return;
      raf = requestAnimationFrame(tick);
      const behind = backlog.behind(now);
      // Clamp both ends: a stalled frame never jumps the run, and an out-of-order timestamp never runs it backwards.
      const dt = last && now > last ? Math.min(.05, (now - last) / 1000) : 1 / 60;
      // Follow a rotation or resize, and skip frames while the surface has no size.
      const laid = Platform.OS === 'web' ? null : layout.current;
      const w = laid ? laid.width : gl.drawingBufferWidth, h = laid ? laid.height : gl.drawingBufferHeight;
      if (w <= 0 || h <= 0) { last = now; return; }
      if (w !== width || h !== height) { width = w; height = h; canvas.width = w; canvas.height = h; canvas.clientWidth = w; canvas.clientHeight = h; renderer.setSize(w, h, false); stills = RESIZE_STILLS; }
      // Paused or in the background: draw one still frame (a few after a resize), then stop drawing until play resumes.
      // Stills always draw. In play, a screen too far behind skips this tick and keeps `last`, so the next frame's
      // dt covers the wait, clamped as ever: a held board slows down and never jumps.
      if (!live.current) { if (stills <= 0) { last = now; return; } stills--; } else { if (behind) return; stills = Math.max(1, stills - 1); }
      last = now;
      frame.current(renderer, width, height, live.current ? dt : 0, shown);
      gl.endFrameEXP();
      backlog.sent();
    };
    raf = requestAnimationFrame(tick);
    stop.current = () => { running = false; cancelAnimationFrame(raf); renderer.dispose(); };
  };
  return <View style={FILL} pointerEvents="none" testID={testID} onLayout={onLayout}>
    <GLView style={FILL} onContextCreate={create} msaaSamples={4}/>
  </View>;
}
