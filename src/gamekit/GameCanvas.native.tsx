import React, { useEffect } from 'react';
import { Canvas, Picture, Skia, useImage, type SkImage } from '@shopify/react-native-skia';
import { useDerivedValue, useFrameCallback, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { createSkiaDraw2D } from './skiaDraw2D.native';
import type { GameCanvasProps, SpriteSource } from './GameCanvas.types';
export type { GameCanvasProps } from './GameCanvas.types';
function Sprite({ name, source, images }: { name: string; source: SpriteSource; images: SharedValue<Record<string, SkImage>> }) {
  const image = useImage(typeof source === 'object' ? source.uri : source);
  useEffect(() => {
    if (!image) return;
    images.modify(current => { 'worklet'; return { ...current, [name]: image }; });
    return () => { images.modify(current => { 'worklet'; const next = { ...current }; delete next[name]; return next; }); };
  }, [image, images, name]);
  return null;
}
export function GameCanvas({ width, height, draw, frameTick, active = true, sprites, style, testID }: GameCanvasProps) {
  const clock = useSharedValue(0);
  const images = useSharedValue<Record<string, SkImage>>({});
  const frame = useFrameCallback(info => {
    'worklet';
    clock.value = info.timestamp;
  }, false);
  useEffect(() => {
    frame.setActive(active && !frameTick);
    return () => frame.setActive(false);
  }, [frame, active, frameTick]);
  const tick = frameTick ?? clock;
  const picture = useDerivedValue(() => {
    'worklet';
    // Establish dependency without crossing back to JS or scheduling React renders.
    void tick.value;
    const recorder = Skia.PictureRecorder();
    try {
      const canvas = recorder.beginRecording(Skia.XYWHRect(0, 0, width, height));
      const ctx = createSkiaDraw2D(canvas, images.value);
      try { draw(ctx, width, height); return recorder.finishRecordingAsPicture(); }
      finally { ctx.dispose(); }
    } finally { recorder.dispose(); }
  }, [draw, width, height, tick, images]);
  return <>
    {sprites && Object.entries(sprites).map(([name, source]) => <Sprite key={name} name={name} source={source} images={images} />)}
    <Canvas testID={testID} style={[{ width, height }, style]}><Picture picture={picture} /></Canvas>
  </>;
}
export default GameCanvas;
