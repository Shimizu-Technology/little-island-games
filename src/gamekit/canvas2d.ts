import { clamp, type Draw2D } from './draw2d';
/** Kept independent of React/DOM construction so parity is testable in Node. */
export function createCanvasDraw2D(ctx: CanvasRenderingContext2D, images: Readonly<Record<string, CanvasImageSource>> = {}): Draw2D {
  const rounded = (x: number, y: number, w: number, h: number, r: number) => {
    const width = Math.max(0, w), height = Math.max(0, h);
    ctx.beginPath(); ctx.roundRect(x, y, width, height, clamp(r, 0, Math.min(width, height) / 2));
  };
  return {
    save() { ctx.save(); }, restore() { ctx.restore(); },
    translate(x, y) { ctx.translate(x, y); }, rotate(rad) { ctx.rotate(rad); }, scale(x, y) { ctx.scale(x, y); },
    alpha(a) { ctx.globalAlpha *= clamp(a, 0, 1); },
    clipRect(x, y, w, h) { ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); },
    fillRect(x, y, w, h, color) { ctx.fillStyle = color; ctx.fillRect(x, y, w, h); },
    fillRRect(x, y, w, h, r, color) { rounded(x, y, w, h, r); ctx.fillStyle = color; ctx.fill(); },
    strokeRRect(x, y, w, h, r, color, strokeWidth) { rounded(x, y, w, h, r); ctx.strokeStyle = color; ctx.lineWidth = strokeWidth; ctx.stroke(); },
    fillLinearRect(x, y, w, h, x0, y0, x1, y1, colors) {
      if (!colors.length) return;
      if (colors.length === 1 || (x0 === x1 && y0 === y1)) { ctx.fillStyle = colors[0]; }
      else {
        const gradient = ctx.createLinearGradient(x0, y0, x1, y1);
        for (let i = 0; i < colors.length; i++) gradient.addColorStop(i / (colors.length - 1), colors[i]);
        ctx.fillStyle = gradient;
      }
      ctx.fillRect(x, y, w, h);
    },
    fillCircle(x, y, r, color) { ctx.beginPath(); ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill(); },
    strokeCircle(x, y, r, color, strokeWidth) { ctx.beginPath(); ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2); ctx.strokeStyle = color; ctx.lineWidth = strokeWidth; ctx.stroke(); },
    fillOval(x, y, w, h, color) { const width = Math.max(0, w), height = Math.max(0, h); ctx.beginPath(); ctx.ellipse(x + width / 2, y + height / 2, width / 2, height / 2, 0, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill(); },
    fillPolygon(points, color) {
      if (points.length < 3) return;
      ctx.beginPath(); ctx.moveTo(points[0].x, points[0].y);
      for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
      ctx.closePath(); ctx.fillStyle = color; ctx.fill();
    },
    strokeLine(x0, y0, x1, y1, color, strokeWidth) { ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.strokeStyle = color; ctx.lineWidth = strokeWidth; ctx.lineCap = 'butt'; ctx.stroke(); },
    drawImage(key, x, y, w, h, opacity = 1) { const image = images[key]; if (!image) return; ctx.save(); ctx.globalAlpha *= clamp(opacity, 0, 1); ctx.drawImage(image, x, y, w, h); ctx.restore(); },
    fillPill(x, y, w, h, color) { rounded(x, y, w, h, Math.min(w, h) / 2); ctx.fillStyle = color; ctx.fill(); },
    fillText(text, x, y, size, color, align = 'left') { ctx.font = `${size}px sans-serif`; ctx.textAlign = align; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = color; ctx.fillText(text, x, y); },
  };
}
