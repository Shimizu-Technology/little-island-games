/**
 * The view seam's device table (splash p1.13, design note §2), shared by the view test and the 3D lagoon's tests
 * (splash p1.14): every screen the view seam covers, each the whole screen with its safe insets, since every round draws
 * edge to edge. Upright, the shared header's 48 pt bar ends at the top inset + 48.
 */
import { splashView, type Insets } from '../../src/arcade/games/fruit-splash/play/view';

export const none: Insets = { top: 0, bottom: 0, left: 0, right: 0 };
export const mirror = (i: Insets): Insets => ({ ...i, left: i.right, right: i.left });
/** The largest text size iOS offers (Accessibility, largest). */
export const LARGEST = 3.12;

export type Device = { label: string; width: number; height: number; insets: Insets; fontScale?: number; fill?: [number, number]; narrow?: true };
export const iphone15: Insets = { top: 0, bottom: 21, left: 59, right: 59 };
export const ipadUp: Insets = { top: 24, bottom: 20, left: 0, right: 0 };
export const cutout: Insets = { top: 0, bottom: 21, left: 48, right: 0 };
export const devices: Device[] = [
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
export const overlayTopOf = (d: Device) => d.width >= d.height ? 0 : d.insets.top + 48;
export const viewOf = (d: Device) => splashView(d.width, d.height, d.insets, overlayTopOf(d), d.fontScale ?? 1);
