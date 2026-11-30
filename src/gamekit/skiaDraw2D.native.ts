import { ClipOp, PaintStyle, Skia, TileMode, type SkCanvas, type SkFont, type SkImage } from '@shopify/react-native-skia';
import { clamp, type Draw2D } from './draw2d';
/** One font per JS/UI runtime. The native font retains its typeface after wrapper disposal. */
export function systemScoreFont(size: number): SkFont {
  'worklet';
  const runtime = globalThis as typeof globalThis & { __littleIslandDraw2DFont?: SkFont };
  if (!runtime.__littleIslandDraw2DFont) {
    const manager = Skia.FontMgr.System();
    // JsiSkFontMgr in Skia 2.6.2 does not expose dispose, despite its TS interface.
    const face = manager.matchFamilyStyle('System', { weight: 400, width: 5, slant: 0 });
    try { runtime.__littleIslandDraw2DFont = Skia.Font(face, size); } finally { face.dispose(); }
  }
  return runtime.__littleIslandDraw2DFont;
}
export type SkiaDraw2D = Draw2D & { dispose(): void };
/** Only the factory crosses runtimes. Inner methods keep live lexical state on UI. */
export function createSkiaDraw2D(canvas: SkCanvas, images: Readonly<Record<string, SkImage>>): SkiaDraw2D {
  'worklet';
  const paint = Skia.Paint(); paint.setAntiAlias(true);
  let disposed = false;
  let opacity = 1;
  const stack: number[] = [];
  function ink(color: string, strokeWidth = 0) {
    const parsed = Skia.Color(color);
    paint.setShader(null); paint.setColor(parsed);
    // setAlphaf overrides color alpha, so multiply the authored color's alpha too.
    paint.setAlphaf(opacity * parsed[3]);
    paint.setStyle(strokeWidth > 0 ? PaintStyle.Stroke : PaintStyle.Fill);
    paint.setStrokeWidth(strokeWidth);
    return paint;
  }
  function rounded(x: number, y: number, w: number, h: number, r: number) {
    const width = Math.max(0, w), height = Math.max(0, h);
    const radius = clamp(r, 0, Math.min(width, height) / 2);
    return Skia.RRectXY(Skia.XYWHRect(x, y, width, height), radius, radius);
  }
  return {
    dispose() { if (!disposed) { disposed = true; paint.dispose(); } },
    save() { canvas.save(); stack.push(opacity); },
    restore() { if (stack.length) { canvas.restore(); opacity = stack.pop()!; } },
    translate(x, y) { canvas.translate(x, y); },
    rotate(rad) { canvas.rotate(rad * 180 / Math.PI, 0, 0); },
    scale(x, y) { canvas.scale(x, y); },
    alpha(a) { opacity *= clamp(a, 0, 1); },
    clipRect(x, y, w, h) { canvas.clipRect(Skia.XYWHRect(x, y, w, h), ClipOp.Intersect, true); },
    fillRect(x, y, w, h, color) { canvas.drawRect(Skia.XYWHRect(x, y, w, h), ink(color)); },
    fillRRect(x, y, w, h, r, color) { canvas.drawRRect(rounded(x, y, w, h, r), ink(color)); },
    strokeRRect(x, y, w, h, r, color, width) { canvas.drawRRect(rounded(x, y, w, h, r), ink(color, width)); },
    fillLinearRect(x, y, w, h, x0, y0, x1, y1, colors) {
      if (!colors.length) return;
      ink(colors[0]);
      if (colors.length > 1 && (x0 !== x1 || y0 !== y1)) {
        const shader = Skia.Shader.MakeLinearGradient({ x: x0, y: y0 }, { x: x1, y: y1 }, colors.map(c => Skia.Color(c)), null, TileMode.Clamp);
        try {
          paint.setAlphaf(opacity); paint.setShader(shader);
          canvas.drawRect(Skia.XYWHRect(x, y, w, h), paint);
        } finally { paint.setShader(null); shader.dispose(); }
      } else canvas.drawRect(Skia.XYWHRect(x, y, w, h), paint);
    },
    fillCircle(x, y, r, color) { canvas.drawCircle(x, y, Math.max(0, r), ink(color)); },
    strokeCircle(x, y, r, color, width) { canvas.drawCircle(x, y, Math.max(0, r), ink(color, width)); },
    fillOval(x, y, w, h, color) { canvas.drawOval(Skia.XYWHRect(x, y, Math.max(0, w), Math.max(0, h)), ink(color)); },
    fillPolygon(points, color) {
      if (points.length < 3) return;
      const builder = Skia.PathBuilder.Make();
      try {
        builder.moveTo(points[0].x, points[0].y);
        for (let i = 1; i < points.length; i++) builder.lineTo(points[i].x, points[i].y);
        builder.close();
        const path = builder.detach();
        try { canvas.drawPath(path, ink(color)); } finally { path.dispose(); }
      } finally { builder.dispose(); }
    },
    strokeLine(x0, y0, x1, y1, color, width) { canvas.drawLine(x0, y0, x1, y1, ink(color, width)); },
    drawImage(key, x, y, w, h, alpha = 1) {
      const image = images[key]; if (!image) return;
      ink('#ffffff'); paint.setAlphaf(opacity * clamp(alpha, 0, 1));
      canvas.drawImageRect(image, Skia.XYWHRect(0, 0, image.width(), image.height()), Skia.XYWHRect(x, y, w, h), paint);
    },
    fillPill(x, y, w, h, color) { canvas.drawRRect(rounded(x, y, w, h, Math.min(w, h) / 2), ink(color)); },
    fillText(text, x, y, size, color, align = 'left') {
      const font = systemScoreFont(size);
      font.setSize(size); ink(color);
      const width = align === 'left' ? 0 : font.measureText(text, paint).width;
      canvas.drawText(text, x - (align === 'center' ? width / 2 : width), y, paint, font);
    },
  };
}
