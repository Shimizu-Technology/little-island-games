import React, { useEffect, useRef } from 'react';
import { Asset } from 'expo-asset';
import { StyleSheet } from 'react-native';
import { createCanvasDraw2D } from './canvas2d';
import type { GameCanvasProps } from './GameCanvas.types';
export type { GameCanvasProps } from './GameCanvas.types';
const noSprites = {};
export function GameCanvas({ width, height, draw, frameTick, active = true, sprites = noSprites, style, testID }: GameCanvasProps) {
  const element = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = element.current;
    if (!canvas) return;
    const context = canvas.getContext('2d');
    if (!context) return;
    let cancelled = false, request = 0;
    const images: Record<string, HTMLImageElement> = {};
    for (const [key, source] of Object.entries(sprites)) {
      const image = new Image();
      image.onload = () => { if (!cancelled) { images[key] = image; if (!active) paint(); } };
      image.src = typeof source === 'number' ? Asset.fromModule(source).uri : source;
    }
    const ctx = createCanvasDraw2D(context, images);
    function paint() {
      if (!canvas || !context) return;
      const ratio = Math.max(1, window.devicePixelRatio || 1);
      const pixelWidth = Math.max(1, Math.round(width * ratio)), pixelHeight = Math.max(1, Math.round(height * ratio));
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) { canvas.width = pixelWidth; canvas.height = pixelHeight; }
      context.setTransform(ratio, 0, 0, ratio, 0, 0); context.clearRect(0, 0, width, height);
      context.save();
      try { draw(ctx, width, height); } finally { context.restore(); }
    }
    const frame = () => {
      // Read shared state on the JS thread; native uses the same draw worklet on UI.
      if (frameTick) void frameTick.value;
      paint();
      if (!cancelled && active) request = requestAnimationFrame(frame);
    };
    frame();
    return () => { cancelled = true; cancelAnimationFrame(request); };
  }, [width, height, draw, frameTick, active, sprites]);
  return <canvas ref={element} data-testid={testID} width={width} height={height} style={{ ...StyleSheet.flatten(style) as React.CSSProperties, width, height, display: 'block' }} />;
}
export default GameCanvas;
