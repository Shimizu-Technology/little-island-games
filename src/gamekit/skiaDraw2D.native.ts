import { ClipOp, PaintStyle, Skia, TileMode, type SkCanvas, type SkFont, type SkImage } from '@shopify/react-native-skia';
import { clamp, type Draw2D } from './draw2d';
/** Every factory/helper/method runs on UI. No React/DOM/JS-only captures. */
export function createSkiaDraw2D(canvas: SkCanvas, images: Readonly<Record<string, SkImage>>): Draw2D {
  'worklet';
  const paint = Skia.Paint(); paint.setAntiAlias(true);
  const path = Skia.Path.Make();
  let font: SkFont | null = null;
  let opacity = 1;
  const stack: number[] = [];
  function ink(color: string, strokeWidth = 0) {
    'worklet';
    paint.setShader(null); paint.setColor(Skia.Color(color));
    // setAlphaf overrides color alpha, so multiply the authored color's alpha too.
    paint.setAlphaf(opacity * Skia.Color(color)[3]);
    paint.setStyle(strokeWidth > 0 ? PaintStyle.Stroke : PaintStyle.Fill);
    paint.setStrokeWidth(strokeWidth);
    return paint;
  }
  function rounded(x: number, y: number, w: number, h: number, r: number) {
    'worklet';
    const radius = clamp(r, 0, Math.min(w, h) / 2);
    return Skia.RRectXY(Skia.XYWHRect(x, y, w, h), radius, radius);
  }
  return {
    save() { 'worklet'; canvas.save(); stack.push(opacity); },
    restore() { 'worklet'; if (stack.length) { canvas.restore(); opacity = stack.pop()!; } },
    translate(x, y) { 'worklet'; canvas.translate(x, y); },
    rotate(rad) { 'worklet'; canvas.rotate(rad * 180 / Math.PI, 0, 0); },
    scale(x, y) { 'worklet'; canvas.scale(x, y); },
    alpha(a) { 'worklet'; opacity *= clamp(a, 0, 1); },
    clipRect(x, y, w, h) { 'worklet'; canvas.clipRect(Skia.XYWHRect(x, y, w, h), ClipOp.Intersect, true); },
    fillRect(x, y, w, h, color) { 'worklet'; canvas.drawRect(Skia.XYWHRect(x, y, w, h), ink(color)); },
    fillRRect(x, y, w, h, r, color) { 'worklet'; canvas.drawRRect(rounded(x, y, w, h, r), ink(color)); },
    strokeRRect(x, y, w, h, r, color, width) { 'worklet'; canvas.drawRRect(rounded(x, y, w, h, r), ink(color, width)); },
    fillLinearRect(x, y, w, h, x0, y0, x1, y1, colors) {
      'worklet';
      if (!colors.length) return;
      ink(colors[0]);
      if (colors.length > 1 && (x0 !== x1 || y0 !== y1)) {
        paint.setAlphaf(opacity);
        paint.setShader(Skia.Shader.MakeLinearGradient({ x: x0, y: y0 }, { x: x1, y: y1 }, colors.map(c => Skia.Color(c)), null, TileMode.Clamp));
      }
      canvas.drawRect(Skia.XYWHRect(x, y, w, h), paint);
    },
    fillCircle(x, y, r, color) { 'worklet'; canvas.drawCircle(x, y, Math.max(0, r), ink(color)); },
    strokeCircle(x, y, r, color, width) { 'worklet'; canvas.drawCircle(x, y, Math.max(0, r), ink(color, width)); },
    fillOval(x, y, w, h, color) { 'worklet'; canvas.drawOval(Skia.XYWHRect(x, y, w, h), ink(color)); },
    fillPolygon(points, color) {
      'worklet';
      if (points.length < 3) return;
      path.reset(); path.moveTo(points[0].x, points[0].y);
      for (let i = 1; i < points.length; i++) path.lineTo(points[i].x, points[i].y);
      path.close(); canvas.drawPath(path, ink(color));
    },
    strokeLine(x0, y0, x1, y1, color, width) { 'worklet'; canvas.drawLine(x0, y0, x1, y1, ink(color, width)); },
    drawImage(key, x, y, w, h, alpha = 1) {
      'worklet';
      const image = images[key]; if (!image) return;
      ink('#ffffff'); paint.setAlphaf(opacity * clamp(alpha, 0, 1));
      canvas.drawImageRect(image, Skia.XYWHRect(0, 0, image.width(), image.height()), Skia.XYWHRect(x, y, w, h), paint);
    },
    fillPill(x, y, w, h, color) { 'worklet'; canvas.drawRRect(rounded(x, y, w, h, Math.min(w, h) / 2), ink(color)); },
    fillText(text, x, y, size, color, align = 'left') {
      'worklet';
      // Skia 2.6.2's native two-argument constructor requires a real typeface.
      // Resolve only when text is used, never for sprite-only frames.
      if (!font) font = Skia.Font(Skia.FontMgr.System().matchFamilyStyle('System', { weight: 400, width: 5, slant: 0 }), size);
      font.setSize(size); ink(color);
      const width = align === 'left' ? 0 : font.measureText(text, paint).width;
      canvas.drawText(text, x - (align === 'center' ? width / 2 : width), y, paint, font);
    },
  };
}
