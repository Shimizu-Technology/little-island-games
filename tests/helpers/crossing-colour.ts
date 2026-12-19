/** Colours as the crossing's light shows them, and how far apart they look, with and without colour blindness. */
import { Color, Vector3, type BufferGeometry, type Object3D, type Scene } from 'three';
import { cameraViewDirection } from '../../src/arcade/games/crab-crossing/three/camera';

/** Linear-light red, green and blue. */
export type Rgb = readonly [number, number, number];
export const rgb = (hex: string): Rgb => new Color(hex).toArray() as [number, number, number];
export const hexOf = (c: Rgb) => `#${new Color(...(c.map((v) => Math.min(1, Math.max(0, v))) as [number, number, number])).getHexString()}`;
const each = (f: (i: 0 | 1 | 2) => number): Rgb => [f(0), f(1), f(2)];

export const UP: Rgb = [0, 1, 0];
type AnyLight = Object3D & { isLight?: true; isAmbientLight?: true; isHemisphereLight?: true; color: Color; groundColor: Color; intensity: number };
/** The light the scene's own lamps throw on a face, as three's Lambert material adds it up. */
export function lightOn(scene: Scene, normal: Rgb = UP): Rgb {
  const sum: [number, number, number] = [0, 0, 0],
    add = (c: Color, by: number) => c.toArray().forEach((v, i) => (sum[i] += (v as number) * by));
  for (const o of scene.children as AnyLight[]) {
    if (!o.isLight) continue;
    if (o.isAmbientLight) add(o.color, o.intensity);
    else if (o.isHemisphereLight) {
      const sky = (normal[1] + 1) / 2;
      add(o.color, o.intensity * sky);
      add(o.groundColor, o.intensity * (1 - sky));
    } else {
      const at = o.position, far = at.length();
      add(o.color, o.intensity * Math.max(0, (at.x * normal[0] + at.y * normal[1] + at.z * normal[2]) / far));
    }
  }
  return each((i) => sum[i] / Math.PI);
}
/** A surface's colour under that light, as it leaves the screen: each channel stops at full. */
export const lit = (surface: string | Rgb, light: Rgb): Rgb => {
  const s = typeof surface === 'string' ? rgb(surface) : surface;
  return each((i) => Math.min(1, s[i] * light[i]));
};
/** `over` laid on `under` at `alpha`. The screen mixes display values, not light. */
export function laid(over: Rgb, under: Rgb, alpha: number): Rgb {
  const a = new Color(...over).convertLinearToSRGB().toArray(), b = new Color(...under).convertLinearToSRGB().toArray();
  return new Color(...(each((i) => a[i] * alpha + b[i] * (1 - alpha)) as [number, number, number])).convertSRGBToLinear().toArray() as [number, number, number];
}

export const luminance = (c: Rgb) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
/** WCAG contrast, 1 to 21. */
export const contrast = (a: Rgb, b: Rgb) => {
  const [lo, hi] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (hi + 0.05) / (lo + 0.05);
};

/**
 * Normal sight and the three common kinds of colour blindness at full strength
 * (Machado, Oliveira and Fernandes 2009, on linear light).
 */
export const SIGHTS = {
  normal: [1, 0, 0, 0, 1, 0, 0, 0, 1],
  protanopia: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
  deuteranopia: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
  tritanopia: [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039],
} as const;
export type Sight = keyof typeof SIGHTS;
export const SIGHT_NAMES = Object.keys(SIGHTS) as Sight[];
export function seen(c: Rgb, sight: Sight): Rgb {
  const m = SIGHTS[sight];
  return each((i) => Math.min(1, Math.max(0, m[i * 3] * c[0] + m[i * 3 + 1] * c[1] + m[i * 3 + 2] * c[2])));
}

function lab(c: Rgb): Rgb {
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116),
    x = f((0.4124564 * c[0] + 0.3575761 * c[1] + 0.1804375 * c[2]) / 0.95047),
    y = f(0.2126729 * c[0] + 0.7151522 * c[1] + 0.072175 * c[2]),
    z = f((0.0193339 * c[0] + 0.119192 * c[1] + 0.9503041 * c[2]) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
/** CIEDE2000 between two Lab colours. */
export function ciede2000([L1, a1, b1]: Rgb, [L2, a2, b2]: Rgb): number {
  const rad = Math.PI / 180,
    mean7 = ((Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2) ** 7,
    g = 0.5 * (1 - Math.sqrt(mean7 / (mean7 + 25 ** 7))),
    p1 = a1 * (1 + g), p2 = a2 * (1 + g),
    C1 = Math.hypot(p1, b1), C2 = Math.hypot(p2, b2),
    hue = (b: number, a: number) => (a === 0 && b === 0 ? 0 : (Math.atan2(b, a) / rad + 360) % 360),
    h1 = hue(b1, p1), h2 = hue(b2, p2), grey = C1 * C2 === 0,
    dL = L2 - L1, dC = C2 - C1;
  let dh = grey ? 0 : h2 - h1;
  if (dh > 180) dh -= 360;
  else if (dh < -180) dh += 360;
  const dH = 2 * Math.sqrt(C1 * C2) * Math.sin((dh / 2) * rad),
    L = (L1 + L2) / 2, C = (C1 + C2) / 2,
    H = grey ? h1 + h2 : Math.abs(h1 - h2) <= 180 ? (h1 + h2) / 2 : h1 + h2 < 360 ? (h1 + h2 + 360) / 2 : (h1 + h2 - 360) / 2,
    T = 1 - 0.17 * Math.cos((H - 30) * rad) + 0.24 * Math.cos(2 * H * rad) + 0.32 * Math.cos((3 * H + 6) * rad) - 0.2 * Math.cos((4 * H - 63) * rad),
    sL = 1 + (0.015 * (L - 50) ** 2) / Math.sqrt(20 + (L - 50) ** 2), sC = 1 + 0.045 * C, sH = 1 + 0.015 * C * T,
    rT = -2 * Math.sqrt(C ** 7 / (C ** 7 + 25 ** 7)) * Math.sin(60 * Math.exp(-(((H - 275) / 25) ** 2)) * rad);
  return Math.sqrt((dL / sL) ** 2 + (dC / sC) ** 2 + (dH / sH) ** 2 + rT * (dC / sC) * (dH / sH));
}
/** How far apart two colours look to one kind of sight (CIEDE2000; 1 is about the least anyone can tell). */
export const apart = (a: Rgb, b: Rgb, sight: Sight = 'normal') => ciede2000(lab(seen(a, sight)), lab(seen(b, sight)));

export type Face = { readonly color: Rgb; readonly normal: Rgb; readonly area: number; readonly at: Rgb };
/** A shape's triangles: colour, which way they face, size, and middle. */
export function faces(g: BufferGeometry): Face[] {
  const p = g.getAttribute('position'), c = g.getAttribute('color'), idx = g.getIndex(), out: Face[] = [],
    v = (i: number): Rgb => [p.getX(i), p.getY(i), p.getZ(i)];
  for (let t = 0; t < (idx ? idx.count : p.count); t += 3) {
    const [i, j, k] = [t, t + 1, t + 2].map((n) => (idx ? idx.getX(n) : n)), a = v(i), b = v(j), d = v(k),
      u = each((n) => b[n] - a[n]), w = each((n) => d[n] - a[n]),
      x: Rgb = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], len = Math.hypot(...x);
    if (len > 0) out.push({ color: each((n) => (c.getComponent(i, n) + c.getComponent(j, n) + c.getComponent(k, n)) / 3), normal: each((n) => x[n] / len), area: len / 2, at: each((n) => (a[n] + b[n] + d[n]) / 3) });
  }
  return out;
}
/** The colour that covers most of a strip's top between two distances from its middle. */
export function topColour(g: BufferGeometry, from: number, to: number): Rgb {
  const area = new Map<string, { color: Rgb; area: number }>();
  for (const f of faces(g)) {
    if (f.normal[1] < 0.99 || Math.abs(f.at[0]) < from || Math.abs(f.at[0]) > to) continue;
    const key = f.color.map((v) => v.toFixed(5)).join(), seen = area.get(key);
    if (seen) seen.area += f.area;
    else area.set(key, { color: f.color, area: f.area });
  }
  return [...area.values()].sort((a, b) => b.area - a.area)[0].color;
}
const EYE = cameraViewDirection() as Rgb;
/** What the camera sees of a shape: each face it looks at, in its lit colour, with the area it fills on screen. */
export const facing = (g: BufferGeometry, scene: Scene, glow: Rgb = [0, 0, 0]): { color: Rgb; area: number }[] =>
  faces(g).flatMap((f) => {
    const area = f.area * (f.normal[0] * EYE[0] + f.normal[1] * EYE[1] + f.normal[2] * EYE[2]);
    if (area <= 0) return [];
    const c = lit(f.color, lightOn(scene, f.normal));
    return [{ color: each((i) => Math.min(1, c[i] + glow[i])), area }];
  });

/** This gives the tones of a geometry the straight-down camera sees most of: upward faces weighted by their area from above. */
export function topTones(g: BufferGeometry): { hex: string; share: number; rgb: Rgb }[] {
  const p = g.getAttribute('position'), c = g.getAttribute('color'), idx = g.getIndex();
  const area = new Map<string, number>();
  const n = idx ? idx.count : p.count;
  let total = 0;
  for (let k = 0; k < n; k += 3) {
    const [a, b, d] = idx ? [idx.getX(k), idx.getX(k + 1), idx.getX(k + 2)] : [k, k + 1, k + 2];
    const ax = p.getX(b) - p.getX(a), az = p.getZ(b) - p.getZ(a), bx = p.getX(d) - p.getX(a), bz = p.getZ(d) - p.getZ(a);
    const s = Math.abs(ax * bz - az * bx) / 2;
    const e1 = new Vector3().fromBufferAttribute(p, b).sub(new Vector3().fromBufferAttribute(p, a));
    const e2 = new Vector3().fromBufferAttribute(p, d).sub(new Vector3().fromBufferAttribute(p, a));
    if (e1.cross(e2).normalize().y < 0.3) continue;
    const hex = hexOf([c.getX(a), c.getY(a), c.getZ(a)]);
    area.set(hex, (area.get(hex) ?? 0) + s);
    total += s;
  }
  return [...area.entries()].sort((x, y) => y[1] - x[1]).map(([hex, s]) => ({ hex, share: s / total, rgb: rgb(hex) }));
}
