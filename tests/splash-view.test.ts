/**
 * splash p1.13 (issue #481): the view seam, screen size in and view out (design note §2), on a device table as
 * tests/beach-ball-framing.test.ts has one. Every round draws edge to edge, so each device is the whole screen with its
 * insets; upright, the shared header's 48 pt bar ends at the top inset + 48.
 *
 * On every device: the launch band is whole and touches no control, header or Islander; the waterline sits at least the
 * bottom inset + 0.08 H above the bottom edge and the reach top (Helper's highest, largest fruit) at least the top inset
 * + 0.08 H below the top edge; the Islander is at least 0.22 H tall and on screen; the playfield fills 70–72% of an
 * upright iPad's height and 80–82% of a sideways screen's; it shrinks only where the band would otherwise not fit; and
 * the mapping both ways is exact.
 */
import { describe, expect, it } from 'vitest';
import { lagoonToScreen, screenToLagoon, splashView, type Insets, type Rect, type SplashView } from '../src/arcade/games/fruit-splash/play/view';

const none: Insets = { top: 0, bottom: 0, left: 0, right: 0 };
const mirror = (i: Insets): Insets => ({ ...i, left: i.right, right: i.left });
/** The largest text size iOS offers (Accessibility, largest). */
const LARGEST = 3.12;

type Device = { label: string; width: number; height: number; insets: Insets; fontScale?: number; fill?: [number, number]; narrow?: true };
const iphone15: Insets = { top: 0, bottom: 21, left: 59, right: 59 };
const ipadUp: Insets = { top: 24, bottom: 20, left: 0, right: 0 };
const cutout: Insets = { top: 0, bottom: 21, left: 48, right: 0 };
const devices: Device[] = [
  { label: 'small phone sideways', width: 667, height: 375, insets: none, fill: [0.8, 0.82] },
  { label: 'small phone held upright before the hold', width: 375, height: 667, insets: { top: 20, bottom: 0, left: 0, right: 0 }, narrow: true },
  ...[1, LARGEST].flatMap(fontScale => [iphone15, mirror(iphone15)].map((insets, i) => ({ label: `iPhone 15 sideways, ${i ? 'other' : 'one'} way round, text ${fontScale}`, width: 852, height: 393, insets, fontScale, fill: [0.8, 0.82] as [number, number] }))),
  ...[1, LARGEST].flatMap(fontScale => [
    { label: `iPad mini upright, text ${fontScale}`, width: 744, height: 1133, insets: ipadUp, fontScale, fill: [0.7, 0.72] as [number, number] },
    { label: `iPad mini sideways, text ${fontScale}`, width: 1133, height: 744, insets: ipadUp, fontScale, fill: [0.8, 0.82] as [number, number] },
  ]),
  { label: 'narrow iPad window', width: 320, height: 1133, insets: ipadUp, fontScale: LARGEST, narrow: true },
  { label: 'narrow web window', width: 390, height: 844, insets: none, narrow: true },
  { label: 'web, 1280 wide', width: 1280, height: 800, insets: none, fill: [0.8, 0.82] },
  // Large insets top and bottom: here the 0.08 H top clearance binds, not the header and score row.
  { label: 'tall window with large insets', width: 1400, height: 2200, insets: { top: 100, bottom: 100, left: 0, right: 0 } },
  // Upright windows where the header-and-score-row bound sets H: (height − overlayTop − row − bottom) / 1.2274.
  { label: 'upright window with large insets, under the header', width: 1100, height: 1600, insets: { top: 100, bottom: 100, left: 0, right: 0 } },
  { label: 'short iPad window, upright', width: 744, height: 850, insets: ipadUp, fontScale: LARGEST },
  ...[cutout, mirror(cutout)].map((insets, i) => ({ label: `phone with one 48 pt cutout, ${i ? 'right' : 'left'}`, width: 844, height: 390, insets, fill: [0.8, 0.82] as [number, number] })),
];

/** Where the shared header ends: upright, the top inset + its 48 pt bar; sideways it is hidden. */
const overlayTopOf = (d: Device) => d.width >= d.height ? 0 : d.insets.top + 48;
const viewOf = (d: Device) => splashView(d.width, d.height, d.insets, overlayTopOf(d), d.fontScale ?? 1);
const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.width - 1e-9 && b.x < a.x + a.width - 1e-9 && a.y < b.y + b.height - 1e-9 && b.y < a.y + a.height - 1e-9;
const controls = (v: SplashView) => [v.score, v.finish, ...(v.pause ? [v.pause] : [])];

/** How far each limit on H is from binding, in points. One of them is 0 wherever the fill is under its cap. */
function slacks(d: Device, v: SplashView) {
  const { top, bottom, left, right } = d.insets, bandRight = v.band.x + v.band.width;
  const out = [
    // The waterline's and the reach top's clearances, both at once (no spare height).
    (d.height - bottom - v.origin.y - 0.08 * v.H) + (v.band.y - top - 0.08 * v.H),
    // The band against the safe area's sides, with 8 pt either side upright.
    v.band.x - left - (v.layout === 'stack' ? 8 : 0), d.width - right - bandRight - (v.layout === 'stack' ? 8 : 0),
  ];
  if (v.layout === 'side') {
    // The band against the margins' controls and the Islander, 8 pt between, and each 8 pt from the safe edge.
    for (const r of [v.score, v.finish]) out.push(v.band.x - 8 - (r.x + r.width) + (r.x - left - 8));
    for (const r of [v.pause!, v.islander]) out.push(r.x - 8 - bandRight + (d.width - right - 8 - (r.x + r.width)));
  } else {
    // The score row's foot against the reach top, and the Islander's foot against the bottom inset.
    out.push(v.band.y - (overlayTopOf(d) + 4 + Math.max(v.score.height, v.finish.height) + 4));
    out.push(d.height - bottom - (v.origin.y + 0.24 * v.H));
  }
  return out;
}

describe('the view on every device', () => {
  for (const d of devices) it(d.label, () => {
    const v = viewOf(d), { top, bottom, left, right } = d.insets;
    expect(v.layout).toBe(d.width >= d.height ? 'side' : 'stack');

    // The band is 0.84 H wide, reaches 0.9874 H up from the waterline, is whole inside the safe area and is centred in it.
    expect(v.band.width).toBeCloseTo(0.84 * v.H, 9);
    expect(v.band.height).toBeCloseTo(0.9874 * v.H, 9);
    expect(v.band.x).toBeGreaterThanOrEqual(left - 1e-9);
    expect(v.band.x + v.band.width).toBeLessThanOrEqual(d.width - right + 1e-9);
    expect(v.origin.x).toBeCloseTo(left + (d.width - left - right) / 2, 9);

    // The header, score, Pause, Finish and the Islander stay off the band and off each other, inside the safe area.
    const placed = [...controls(v), v.islander];
    for (const r of [...placed, ...(v.header ? [v.header] : [])]) expect(overlaps(r, v.band), JSON.stringify(r)).toBe(false);
    for (let i = 0; i < placed.length; i++) for (let j = i + 1; j < placed.length; j++) expect(overlaps(placed[i], placed[j]), `${i} ${j}`).toBe(false);
    for (const r of controls(v)) {
      expect(r.x).toBeGreaterThanOrEqual(left - 1e-9);
      expect(r.x + r.width).toBeLessThanOrEqual(d.width - right + 1e-9);
      expect(r.y).toBeGreaterThanOrEqual(top - 1e-9);
      expect(r.y + r.height).toBeLessThanOrEqual(d.height - bottom + 1e-9);
      if (v.header) expect(overlaps(r, v.header)).toBe(false);
    }
    // Finish is at least 44 pt on every screen. Sideways the board draws its own Pause, at least 44 pt; upright the header has it.
    expect(Math.min(v.finish.width, v.finish.height)).toBeGreaterThanOrEqual(44);
    if (v.layout === 'side') expect(Math.min(v.pause!.width, v.pause!.height)).toBeGreaterThanOrEqual(44);
    else expect(v.pause).toBeNull();

    // Clear of the system edges.
    expect(d.height - v.origin.y).toBeGreaterThanOrEqual(bottom + 0.08 * v.H - 1e-9);
    expect(v.origin.y - 0.9874 * v.H).toBeGreaterThanOrEqual(top + 0.08 * v.H - 1e-9);

    // The Islander's place: at least 0.22 H tall, its top on screen, never past the safe area.
    expect(v.islander.height).toBeGreaterThanOrEqual(0.22 * v.H - 1e-9);
    expect(v.islander.y).toBeGreaterThanOrEqual(0);
    expect(v.islander.y + v.islander.height).toBeLessThanOrEqual(d.height - bottom + 1e-9);
    expect(v.islander.x).toBeGreaterThanOrEqual(left - 1e-9);
    expect(v.islander.x + v.islander.width).toBeLessThanOrEqual(d.width - right + 1e-9);
    // Upright, the whole 0.24 H shore under the waterline fits above the bottom inset.
    if (v.layout === 'stack') expect(v.origin.y + 0.24 * v.H).toBeLessThanOrEqual(d.height - bottom + 1e-9);
    // The basket is beside the band, never over it.
    const basket = lagoonToScreen(v, v.basket.x, v.basket.y);
    expect(basket.x > v.band.x + v.band.width || basket.y > v.origin.y).toBe(true);

    // The fill, and H shrinks only where the band would otherwise not fit.
    const fill = v.H / d.height;
    if (d.fill) {
      expect(fill).toBeGreaterThanOrEqual(d.fill[0] - 1e-9);
      expect(fill).toBeLessThanOrEqual(d.fill[1] + 1e-9);
    }
    const cap = v.layout === 'side' ? 0.82 : 0.7;
    if (fill < cap - 1e-9) expect(Math.min(...slacks(d, v).map(Math.abs)), 'a limit binds').toBeLessThan(1e-6);
    if (d.narrow) expect(fill).toBeLessThan(0.7);

    // The mapping both ways is exact, and the cameras see exactly the screen.
    for (const [x, y] of [[0, 0], [-0.42, 0.9874], [0.3, 0.5], [3, -2]]) {
      const p = lagoonToScreen(v, x, y), back = screenToLagoon(v, p.x, p.y);
      expect(Math.abs(back.x - x)).toBeLessThan(1e-9);
      expect(Math.abs(back.y - y)).toBeLessThan(1e-9);
    }
    const tl = lagoonToScreen(v, v.camera.left, v.camera.top), br = lagoonToScreen(v, v.camera.right, v.camera.bottom);
    expect(tl.x).toBeCloseTo(0, 9); expect(tl.y).toBeCloseTo(0, 9);
    expect(br.x).toBeCloseTo(d.width, 9); expect(br.y).toBeCloseTo(d.height, 9);
  });
});

describe('the numbers the spec gives', () => {
  it('fills 82% of the sideways iPhone 15, and keeps the band clear of its 59 pt sides', () => {
    for (const insets of [iphone15, mirror(iphone15)]) {
      const v = splashView(852, 393, insets);
      expect(v.H / 393).toBeCloseTo(0.82, 9);
      expect(v.score.x).toBeGreaterThanOrEqual(59);
      expect(v.pause!.x + v.pause!.width).toBeLessThanOrEqual(852 - 59);
    }
  });

  it('fills 71% of an upright iPad mini at text size 1, and at the largest text the score grows while the fill stays 70% or more', () => {
    const small = splashView(744, 1133, ipadUp, 72, 1), large = splashView(744, 1133, ipadUp, 72, LARGEST);
    expect(small.H / 1133).toBeCloseTo(0.71, 9);
    expect(large.textCap).toBeGreaterThan(1);
    expect(large.score.height).toBeGreaterThan(small.score.height);
    expect(large.H / 1133).toBeGreaterThanOrEqual(0.7);
  });

  it('in a window too narrow for the band, shows the playfield smaller and keeps the band whole with 8 pt either side', () => {
    for (const [w, h, insets, top] of [[390, 844, none, 48], [320, 1133, ipadUp, 72]] as const) {
      const v = splashView(w, h, insets, top);
      expect(v.band.width).toBeCloseTo(w - 16, 9);
      expect(v.H / h).toBeLessThan(0.7);
    }
  });

  it('in the tall window with large insets, the reach top sits exactly the top inset + 0.08 H below the top edge', () => {
    const v = splashView(1400, 2200, { top: 100, bottom: 100, left: 0, right: 0 }, 148);
    expect(v.band.y).toBeCloseTo(100 + 0.08 * v.H, 6);
  });

  it('the 48 pt cutout moves the band to the safe area\'s centre, with equal margins inside it', () => {
    const v = splashView(844, 390, cutout);
    expect(v.band.x - 48).toBeCloseTo(844 - (v.band.x + v.band.width), 9);
  });

  it('in the upright windows where the header and score row set H, the score row sits right on the reach top', () => {
    for (const [w, h, insets, top, fontScale] of [[1100, 1600, { top: 100, bottom: 100, left: 0, right: 0 }, 148, 1], [744, 850, ipadUp, 72, LARGEST]] as const) {
      const v = splashView(w, h, insets, top, fontScale);
      const row = 4 + Math.max(v.score.height, v.finish.height) + 4;
      expect(v.H).toBeCloseTo((h - top - row - insets.bottom) / 1.2274, 6);
      expect(v.H / h).toBeLessThan(0.7);
      expect(v.band.y).toBeCloseTo(top + row, 6);
    }
  });

  it('a near-square board under the shared header (600 × 578 under a 48 pt bar) frames upright, with no Pause of its own', () => {
    const v = splashView(600, 578, none, 48);
    expect(v.layout).toBe('stack');
    expect(v.pause).toBeNull();
    expect(v.score.y).toBeGreaterThanOrEqual(48);
    // The same board with no header over it is sideways and draws its own Pause.
    expect(splashView(600, 578, none, 0).pause).not.toBeNull();
  });
});
