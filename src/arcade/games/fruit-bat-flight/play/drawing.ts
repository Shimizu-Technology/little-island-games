/**
 * The flat drawing of a glider and of Tavi (p2.09, issue #193), as shapes: the pictures around the
 * game and the shelf and Home icon (play/pictures.tsx) draw them with react-native-svg. Colours come
 * from the 3D models' own (three/gliders.ts, three/taviLook.ts), so the pictures show the glider the
 * Islander flies. Tavi wears no hat, whatever the saved outfit: nothing here reads one. With the ride (amendment 2,
 * #463) the same colours make the saddle Tavi carries (`rideShapes`).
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

/** Tavi carrying the woven saddle (amendment 2, #463), as drawn in a 120 × 100 box, nose to the right. */
export const RIDE_BOX = { width: 120, height: 100 } as const;
/**
 * Where the rider sits on the saddle (the middle of their hips), and how tall the seated Islander is drawn, in the
 * ride box. From the 3D ride (three/ride.ts): the rider sits just behind Tavi's shoulders, and stands about as tall
 * above the saddle as Tavi's body is long, so the face reads.
 */
export const RIDE_SEAT = { x: 55, y: 54, islander: 68 } as const;

/** A circle as a path. */
const dot = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;

/**
 * Tavi carrying the saddle `g` (three/gliders.ts, the same colours as the 3D saddle), seen from the side and a
 * little from above, as the 3D ride presents him: the far wing raised behind, the woven saddle on his back with its
 * striped blanket edge, tassels, a woven roll and a trailing ribbon, and his head turned toward the child. `behind`
 * goes under the rider, `front` (the near wing, swept down and back) over them. Tavi's own colours never change.
 */
export function rideShapes(g: GliderDesign): { behind: Shape[]; front: Shape[] } {
  const hem = 'M41 67C50 69 63 69 73 67';
  const behind: Shape[] = [
    // Far wing, raised behind him.
    { d: 'M66 58C70 40 84 22 106 14C102 22 104 27 99 31C105 32 106 38 101 42C95 41 90 46 84 50C88 51 86 56 80 60Z', fill: T.wingDeep, stroke: INK, width: 1.8 },
    { d: 'M70 56L102 18M76 56L100 34M80 58L98 42', stroke: T.finger, width: 1, opacity: 0.7 },
    // The saddle's ribbon, trailing back from the roll.
    { d: 'M40 47C31 45 22 46 11 42L12 47C22 50 31 50 40 50Z', fill: g.bandA, stroke: INK, width: 1.2 },
    { d: 'M40 50C31 52 22 53 13 51L14 56C23 57 31 56 40 54Z', fill: g.bandB, stroke: INK, width: 1.2 },
    { d: 'M12 41.5L14 56.5', stroke: g.edge, width: 2.2 },
    // Feet tucked under, then the body.
    { d: 'M42 75L38 83M49 76L47 84', stroke: INK, width: 2.4 },
    { d: 'M32 64C32 54 46 50 62 50C78 50 88 56 88 64C88 72 76 77 60 77C44 77 32 73 32 64Z', fill: T.body, stroke: INK, width: 1.8 },
    // The woven blanket: a two-tone check over his back, a striped edge in the band colours, straw binding, tassels.
    { d: 'M40 55C48 50 62 49 73 51L74 67C63 69 50 69 41 67Z', fill: g.weaveLight },
    { d: 'M44 56h4v4h-4ZM52 54h4v4h-4ZM60 53h4v4h-4ZM68 53h4v4h-4ZM48 60h4v4h-4ZM56 58h4v4h-4ZM64 58h4v4h-4Z', fill: g.weaveDeep },
    { d: 'M41 64L47 64.8L47 68.6L41 67.4ZM53 65.2L59 65.4L59 69L53 69Z', fill: g.bandA },
    { d: 'M47 64.8L53 65.2L53 69L47 68.6ZM59 65.4L65 65.2L65 68.8L59 69ZM65 65.2L73 64.4L73 67.6L65 68.8Z', fill: g.bandB },
    { d: 'M40 55C48 50 62 49 73 51L74 67C63 69 50 69 41 67Z', stroke: INK, width: 1.4 },
    { d: hem, stroke: g.edge, width: 2 },
    { d: 'M43 68L41 74L45 74ZM71 68L69 74L73 74Z', fill: g.bandA, stroke: INK, width: 0.8 },
    // Seat pad, the woven roll behind the rider and the little horn in front.
    { d: 'M46 52C52 49 62 49 68 50.5L67.5 54C61 52.5 53 52.5 47 55Z', fill: g.weaveDeep, stroke: INK, width: 1 },
    { d: dot(42, 50, 5.2), fill: g.bandB, stroke: INK, width: 1.2 },
    { d: 'M40 45.2L40 54.8M44 45.2L44 54.8', stroke: g.bandA, width: 1.8 },
    { d: 'M71 51L72.4 44', stroke: g.bar, width: 3 },
    { d: dot(72.6, 43, 2.4), fill: g.bandA, stroke: INK, width: 0.9 },
    // Golden mantle and the woven collar.
    { d: 'M71 54C77 50 86 52 88 60C88 68 82 72 75 71C71 66 69 60 71 54Z', fill: T.mantle, stroke: INK, width: 1.4 },
    { d: 'M78 52C76 58 76 66 79 72', stroke: g.bar, width: 2.4 },
    // His head, turned toward the child: ears, face, muzzle, eye, nose and cheek.
    { d: 'M83 45L81 29L91 41Z', fill: T.ear, stroke: INK, width: 1.4 },
    { d: 'M84.4 41L83.4 33.5L88.6 40Z', fill: T.earInner },
    { d: 'M92 41L99 27L100 43Z', fill: T.ear, stroke: INK, width: 1.4 },
    { d: 'M93.6 40L98 31.5L98.6 41Z', fill: T.earInner },
    { d: 'M79 54C79 46 85 41 92 41C100 41 106 46 106 53C106 60 100 65 92 65C85 65 79 61 79 54Z', fill: T.face, stroke: INK, width: 1.6 },
    { d: 'M101 49.5C106 48.5 112 51.5 112 55C112 58.5 106 60 101 59Z', fill: T.muzzle, stroke: INK, width: 1.2 },
    { d: dot(110.6, 54, 1.9), fill: T.nose },
    { d: dot(97, 49.6, 2.8), fill: T.eye },
    { d: dot(97.9, 48.6, 1), fill: T.shine },
    { d: dot(95, 57.4, 2.1), fill: T.cheek, opacity: 0.8 },
    { d: 'M103 60Q106 61.6 109 60', stroke: INK, width: 1 },
  ];
  const front: Shape[] = [
    // Near wing, swept down and back past his body, with its finger bones.
    { d: 'M72 66C62 78 40 90 9 94C15 88 13 85 17 81C11 79 11 74 15 70C23 72 29 70 35 67C33 64 37 62 43 63C51 65 61 64 72 66Z', fill: T.wing, stroke: INK, width: 1.8 },
    { d: 'M68 67L13 92M62 67L16 81M55 66L18 71', stroke: T.finger, width: 1, opacity: 0.8 },
  ];
  return { behind, front };
}

/**
 * Where the shelf and Home icon (a 512 × 512 picture, clear around) puts each drawing: the woven
 * pandanus glider climbing, with Tavi a little behind and above it.
 */
export const SHELF_PLACES = { glider: 'translate(38 236) rotate(-11) scale(3.75)', tavi: 'translate(14 8) scale(3.2)' } as const;
