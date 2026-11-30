/** Logical pixels, radians, CSS colors. alpha() multiplies the current opacity;
 * save/restore include opacity. Paths are closed; text y is an alphabetic baseline.
 * Keep game draw callbacks and everything they capture worklet-safe. */
export type Point2D = Readonly<{ x: number; y: number }>;
export type TextAlign2D = 'left' | 'center' | 'right';
export interface Draw2D {
  save(): void;
  restore(): void;
  translate(x: number, y: number): void;
  rotate(rad: number): void;
  scale(sx: number, sy: number): void;
  alpha(a: number): void;
  clipRect(x: number, y: number, w: number, h: number): void;
  fillRect(x: number, y: number, w: number, h: number, color: string): void;
  fillRRect(x: number, y: number, w: number, h: number, r: number, color: string): void;
  strokeRRect(x: number, y: number, w: number, h: number, r: number, color: string, strokeWidth: number): void;
  fillLinearRect(x: number, y: number, w: number, h: number, x0: number, y0: number, x1: number, y1: number, colors: readonly string[]): void;
  fillCircle(cx: number, cy: number, r: number, color: string): void;
  strokeCircle(cx: number, cy: number, r: number, color: string, strokeWidth: number): void;
  fillOval(x: number, y: number, w: number, h: number, color: string): void;
  fillPolygon(points: readonly Point2D[], color: string): void;
  strokeLine(x0: number, y0: number, x1: number, y1: number, color: string, strokeWidth: number): void;
  drawImage(key: string, x: number, y: number, w: number, h: number, opacity?: number): void;
  fillPill(x: number, y: number, w: number, h: number, color: string): void;
  fillText(text: string, x: number, y: number, size: number, color: string, align?: TextAlign2D): void;
}
export type DrawFrame = (ctx: Draw2D, w: number, h: number) => void;
export function clamp(value: number, min: number, max: number) {
  'worklet';
  return Math.min(max, Math.max(min, value));
}
export function lerp(a: number, b: number, t: number) {
  'worklet';
  return a + (b - a) * t;
}
/** Small deterministic RNG; callers own the seed, including particle emitters. */
export function nextSeed(seed: number) {
  'worklet';
  return (Math.imul(seed, 1664525) + 1013904223) >>> 0;
}
export function rgba(r: number, g: number, b: number, a = 1) {
  'worklet';
  return `rgba(${Math.round(clamp(r, 0, 255))},${Math.round(clamp(g, 0, 255))},${Math.round(clamp(b, 0, 255))},${clamp(a, 0, 1)})`;
}
