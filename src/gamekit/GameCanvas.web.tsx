import React, { useEffect, useRef } from 'react';
import { Asset } from 'expo-asset';
import { StyleSheet } from 'react-native';
import { createCanvasDraw2D } from './canvas2d';
import type { GameCanvasProps, SpriteSource } from './GameCanvas.types';
export type { GameCanvasProps } from './GameCanvas.types';
const noSprites = {};
export function resolveSpriteURI(source: SpriteSource): string {
  return typeof source === 'string' ? source : typeof source === 'object' ? source.uri : Asset.fromModule(source).uri;
}
export function GameCanvas({ width, height, draw, frameTick, active = true, sprites = noSprites, style, testID }: GameCanvasProps) {
  const element = useRef<HTMLCanvasElement>(null);
  const images = useRef<Record<string, HTMLImageElement>>({});
  const cache = useRef(new Map<string, { image: HTMLImageElement; ready: boolean }>());
  const refresh = useRef<(() => void) | undefined>(undefined);
  const repaint = useRef<(() => void) | undefined>(undefined);
  // URI identity keeps inline source maps, resizing and pause/resume from reloading images.
  const spriteKey = JSON.stringify(Object.entries(sprites).map(([key, source]) => [key, resolveSpriteURI(source)]));
  useEffect(() => {
    const entries = JSON.parse(spriteKey) as [string, string][];
    const sync = () => {
      for (const key of Object.keys(images.current)) delete images.current[key];
      for (const [key, uri] of entries) {
        const entry = cache.current.get(uri);
        if (entry?.ready) images.current[key] = entry.image;
      }
      repaint.current?.();
    };
    refresh.current = sync;
    for (const [, uri] of entries) {
      if (cache.current.has(uri)) continue;
      const entry = { image: new Image(), ready: false };
      cache.current.set(uri, entry);
      entry.image.onload = () => { entry.ready = true; refresh.current?.(); };
      entry.image.src = uri;
    }
    sync();
    return () => { refresh.current = undefined; };
  }, [spriteKey]);
  useEffect(() => {
    const canvas = element.current;
    if (!canvas) return;
    const context = canvas.getContext('2d');
    if (!context) return;
    let cancelled = false, request = 0;
    const ctx = createCanvasDraw2D(context, images.current);
    function paint() {
      if (!canvas || !context) return;
      const ratio = Math.max(1, window.devicePixelRatio || 1);
      const pixelWidth = Math.max(1, Math.round(width * ratio)), pixelHeight = Math.max(1, Math.round(height * ratio));
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) { canvas.width = pixelWidth; canvas.height = pixelHeight; }
      context.setTransform(ratio, 0, 0, ratio, 0, 0); context.clearRect(0, 0, width, height);
      context.save();
      try { draw(ctx, width, height); } finally { context.restore(); }
    }
    repaint.current = paint;
    const frame = () => {
      if (frameTick) void frameTick.value;
      paint();
      if (!cancelled && active) request = requestAnimationFrame(frame);
    };
    frame();
    return () => { cancelled = true; repaint.current = undefined; cancelAnimationFrame(request); };
  }, [width, height, draw, frameTick, active]);
  return <canvas ref={element} data-testid={testID} width={width} height={height} style={{ ...StyleSheet.flatten(style) as React.CSSProperties, width, height, display: 'block' }} />;
}
export default GameCanvas;
