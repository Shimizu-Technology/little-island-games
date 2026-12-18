/**
 * Tavi the Mariana fruit bat's colours (p2.09, issue #193), the same Tavi as the shelf's painted
 * one: dark brown wings, a warm brown body, a golden mantle over his neck and shoulders, big ears with
 * pink insides and round dark eyes. The 3D Tavi (tavi.ts) and the flat pictures (play/drawing.ts)
 * share them. Tavi wears no hat in the new game.
 * Constants only: the pictures load this file (tests/arcade-art-imports.test.ts).
 */
export const TAVI_COLOURS = {
  wing: '#5E4236',
  wingDeep: '#4A3329',
  finger: '#3A271F',
  body: '#8B5A3A',
  mantle: '#E9B850',
  face: '#94603E',
  muzzle: '#B07A55',
  ear: '#7A4B33',
  earInner: '#E89A8A',
  eye: '#2A1C16',
  nose: '#D9827A',
  shine: '#FFFFFF',
  cheek: '#F2A08F',
} as const;
