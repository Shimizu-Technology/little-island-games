/**
 * The flat drawing of a glider and of Tavi (p2.09, issue #193), as shapes: the pictures around the
 * game (play/pictures.tsx) draw them with react-native-svg, and the shelf and Home icon is baked from
 * the same shapes (scripts/art/flight-icon.ts). Colours come from the 3D models' own (three/gliders.ts,
 * three/taviLook.ts), so the pictures show the glider the Islander flies. Tavi wears no hat, whatever
 * the saved outfit: nothing here reads one.
 * Shapes only: the pictures load this file (tests/arcade-art-imports.test.ts).
 */
import type { GliderDesign } from '../three/glider';
import { TAVI_COLOURS as T } from '../three/taviLook';

/** One filled or stroked path. */
export type Shape = {
  readonly d: string;
  readonly fill?: string;
  readonly stroke?: string;
  readonly width?: number;
  readonly opacity?: number;
};

const INK = '#2E211B';

/** A glider seen from the side, nose to the right, in a 120 × 48 box. The grip bar is at (60, 44). */
export function gliderShapes(g: GliderDesign): Shape[] {
  const top = 'M4 27C30 5 86 3 116 21';
  return [
    // Struts down to the grip bar, behind the leaf.
    { d: 'M48 20L54 44M72 19L66 44', stroke: g.strut, width: 3 },
    { d: 'M48 20L54 44M72 19L66 44', stroke: INK, width: 0.8, opacity: 0.5 },
    { d: 'M50 44H70', stroke: INK, width: 5.6 },
    { d: 'M50 44H70', stroke: g.bar, width: 3.6 },
    // The leaf: its underside, then the woven top.
    { d: `${top}C100 25 76 26 60 28C44 30 22 31 4 27Z`, fill: g.underside, stroke: INK, width: 2.2 },
    { d: 'M9 25C36 10 84 7 111 20C86 16 42 16 9 25Z', fill: g.weaveLight },
    // The weave: two rows of short checks across the top.
    { d: 'M30 18.5l4-1.6M44 14.6l4-1.2M58 12.6l4-0.6M72 12.2l4 0M86 13.2l4 0.8', stroke: g.weaveDeep, width: 2.6 },
    { d: 'M37 18.4l4-1.2M51 15.6l4-0.8M65 14.4l4-0.2M79 14.6l4 0.4M93 16l3 0.8', stroke: g.weaveDeep, width: 2 },
    // A woven band near the nose and the tail.
    { d: 'M95 13L101 15L100 20L94 18Z', fill: g.bandA },
    { d: 'M101 15L106 17L105 21L100 20Z', fill: g.bandB },
    { d: 'M17 21L23 18L24 23L18 25Z', fill: g.bandB },
    { d: 'M23 18L29 16L30 21L24 23Z', fill: g.bandA },
    // Straw binding along the edge and the midrib on top.
    { d: top, stroke: g.edge, width: 2.6 },
    { d: 'M10 24C38 11 82 8 110 20', stroke: g.midrib, width: 1.6 },
  ];
}

/** Tavi flying, facing right, wings up, in a 72 × 56 box. */
export function taviShapes(): Shape[] {
  return [
    // Far wing behind him.
    { d: 'M30 28C26 12 18 4 6 3C11 9 9 13 13 17C7 17 5 21 7 26C13 24 19 27 30 32Z', fill: T.wingDeep, stroke: INK, width: 1.8 },
    // Body and feet.
    { d: 'M20 40L16 46M25 41L23 47', stroke: INK, width: 2.4 },
    { d: 'M18 36C18 27 30 25 40 28C46 31 46 40 38 43C30 46 18 44 18 36Z', fill: T.body, stroke: INK, width: 1.8 },
    // Near wing, spread up and back, with its finger bones.
    { d: 'M36 28C38 10 50 2 64 4C58 9 61 13 57 17C63 17 65 22 61 26C55 24 47 28 38 34Z', fill: T.wing, stroke: INK, width: 1.8 },
    { d: 'M38 30L58 8M40 31L59 18M40 32L58 25', stroke: T.finger, width: 1, opacity: 0.8 },
    // Golden mantle and head.
    { d: 'M34 30C36 22 46 20 50 26C52 32 46 37 40 37C35 36 33 34 34 30Z', fill: T.mantle, stroke: INK, width: 1.6 },
    { d: 'M44 18L45 8L51 15Z', fill: T.ear, stroke: INK, width: 1.4 },
    { d: 'M45.5 15L46 10.5L49 14Z', fill: T.earInner },
    { d: 'M52 15L57 7L57 17Z', fill: T.ear, stroke: INK, width: 1.4 },
    { d: 'M53.5 15L56.2 10.5L56 16Z', fill: T.earInner },
    { d: 'M43 24C43 17 50 14 55 17C59 19 61 23 63 25C62 28 58 30 52 30C46 30 43 28 43 24Z', fill: T.face, stroke: INK, width: 1.6 },
    { d: 'M60 24.5C62.4 24.2 63.6 25.4 62.6 26.6C61.6 27.4 60 26.6 60 24.5Z', fill: T.nose },
    { d: 'M51 22.4A2.3 2.3 0 1 0 51.01 22.4Z', fill: T.eye },
    { d: 'M51.9 21.6A0.8 0.8 0 1 0 51.91 21.6Z', fill: T.shine },
    { d: 'M54 26.8A1.6 1.6 0 1 0 54.01 26.8Z', fill: T.cheek, opacity: 0.8 },
    { d: 'M56 27.4Q58 28.8 60 27.6', stroke: INK, width: 1 },
  ];
}

const attr = (s: Shape) =>
  `d="${s.d}" fill="${s.fill ?? 'none'}"${s.stroke ? ` stroke="${s.stroke}" stroke-width="${s.width ?? 1}" stroke-linecap="round" stroke-linejoin="round"` : ''}${s.opacity !== undefined ? ` opacity="${s.opacity}"` : ''}`;
/** The same shapes as SVG markup, for the baked shelf picture. */
export const shapesSvg = (shapes: readonly Shape[], transform: string) => `<g transform="${transform}">${shapes.map(s => `<path ${attr(s)}/>`).join('')}</g>`;

/**
 * The shelf and Home icon (512 × 512, clear around): the woven pandanus glider climbing, with Tavi a
 * little behind and above it. scripts/art/flight-icon.ts bakes it to WebP.
 */
export function flightIconSvg(glider: GliderDesign): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">`
    + shapesSvg(gliderShapes(glider), 'translate(38 236) rotate(-11) scale(3.75)')
    + shapesSvg(taviShapes(), 'translate(14 8) scale(3.2)')
    + `</svg>`;
}
