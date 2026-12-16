import React, { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { GLView, type ExpoWebGLRenderingContext } from 'expo-gl';
import { WebGLRenderer } from 'three';

export type GLFrame = (renderer: WebGLRenderer, width: number, height: number, dt: number) => void;

/**
 * One expo-gl surface driven by three.js. The frame callback runs on the JS thread once per
 * display frame; it owns simulation and drawing so input, state and pixels stay in lockstep.
 */
export function GLStage({ onFrame, active, testID }: { onFrame: GLFrame; active: boolean; testID?: string }) {
  const frame = useRef(onFrame), live = useRef(active);
  frame.current = onFrame;
  live.current = active;
  const stop = useRef<() => void>(() => {});
  useEffect(() => () => stop.current(), []);
  const create = (gl: ExpoWebGLRenderingContext) => {
    const width = gl.drawingBufferWidth, height = gl.drawingBufferHeight;
    // three only needs a canvas-shaped object: the context does all drawing.
    const canvas = { width, height, style: {}, clientWidth: width, clientHeight: height, addEventListener() {}, removeEventListener() {}, getContext: () => gl } as unknown as HTMLCanvasElement;
    const renderer = new WebGLRenderer({ canvas, context: gl as unknown as WebGL2RenderingContext, antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(1);
    renderer.setSize(width, height, false);
    let raf = 0, last = 0, running = true;
    const tick = (now: number) => {
      if (!running) return;
      raf = requestAnimationFrame(tick);
      const dt = last ? Math.min(.05, (now - last) / 1000) : 1 / 60;
      last = now;
      frame.current(renderer, width, height, live.current ? dt : 0);
      gl.endFrameEXP();
    };
    raf = requestAnimationFrame(tick);
    stop.current = () => { running = false; cancelAnimationFrame(raf); renderer.dispose(); };
  };
  return <View style={StyleSheet.absoluteFill} pointerEvents="none" testID={testID}>
    <GLView style={StyleSheet.absoluteFill} onContextCreate={create} msaaSamples={4}/>
  </View>;
}
