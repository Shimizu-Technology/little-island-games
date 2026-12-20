import React, { useLayoutEffect, useRef } from 'react';
import { PixelRatio, Platform, View, type LayoutChangeEvent, type ViewStyle } from 'react-native';
import { GLView, type ExpoWebGLRenderingContext } from 'expo-gl';
import './hermes';
import { shownFrames, type ReadPresented, type ShownFrames } from './shownFrames';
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
 * Our expo-gl patch adds this on iOS. Called only when a frame meter asks, so family builds never call it.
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
    const shown = shownFrames(gl.contextId, presented?.getPresentedFrames);
    let raf = 0, last = 0, running = true, stills = 1;
    const tick = (now: number) => {
      if (!running) return;
      raf = requestAnimationFrame(tick);
      // Clamp both ends: a stalled frame never jumps the run, and an out-of-order timestamp never runs it backwards.
      const dt = last && now > last ? Math.min(.05, (now - last) / 1000) : 1 / 60;
      last = now;
      // Follow a rotation or resize, and skip frames while the surface has no size.
      const laid = Platform.OS === 'web' ? null : layout.current;
      const w = laid ? laid.width : gl.drawingBufferWidth, h = laid ? laid.height : gl.drawingBufferHeight;
      if (w <= 0 || h <= 0) return;
      if (w !== width || h !== height) { width = w; height = h; canvas.width = w; canvas.height = h; canvas.clientWidth = w; canvas.clientHeight = h; renderer.setSize(w, h, false); stills = RESIZE_STILLS; }
      // Paused or in the background: draw one still frame (a few after a resize), then stop drawing until play resumes.
      if (!live.current) { if (stills <= 0) return; stills--; } else stills = Math.max(1, stills - 1);
      frame.current(renderer, width, height, live.current ? dt : 0, shown);
      gl.endFrameEXP();
    };
    raf = requestAnimationFrame(tick);
    stop.current = () => { running = false; cancelAnimationFrame(raf); renderer.dispose(); };
  };
  return <View style={FILL} pointerEvents="none" testID={testID} onLayout={onLayout}>
    <GLView style={FILL} onContextCreate={create} msaaSamples={4}/>
  </View>;
}
