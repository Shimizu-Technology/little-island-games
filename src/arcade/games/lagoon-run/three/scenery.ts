import { BackSide, BufferGeometry, Float32BufferAttribute, Mesh, PlaneGeometry, SphereGeometry, type Group } from 'three';
import { LANE_WIDTH } from '../track/tuning';
import { ball, box, cone, cyl, glowFlat, lit, litFlat, merge, paint } from './paint';

export type SceneLook = { skyTop: string; skyHorizon: string; sea: string; seaFar: string; sand: string; sandShade: string; ridge: string; sun: string };

/** Gradient sky dome: unlit and unfogged, so the horizon colour matches the fog. */
export function sky(look: SceneLook) {
  const g = new SphereGeometry(400, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2 + .2);
  const pos = g.getAttribute('position'), colors = new Float32Array(pos.count * 3);
  const top = paint(new BufferGeometry().setAttribute('position', new Float32BufferAttribute([0, 0, 0], 3)), look.skyTop).getAttribute('color').array;
  const hor = paint(new BufferGeometry().setAttribute('position', new Float32BufferAttribute([0, 0, 0], 3)), look.skyHorizon).getAttribute('color').array;
  for (let i = 0; i < pos.count; i++) {
    const t = Math.max(0, Math.min(1, pos.getY(i) / 220)) ** .6;
    for (let k = 0; k < 3; k++) colors[i * 3 + k] = hor[k] + (top[k] - hor[k]) * t;
  }
  g.setAttribute('color', new Float32BufferAttribute(colors, 3));
  const mat = glowFlat.clone();
  mat.side = BackSide; mat.depthWrite = false;
  const mesh = new Mesh(g, mat);
  mesh.renderOrder = -10;
  return mesh;
}

/** Far, static backdrop: sea to the horizon, a green island ridge and the sun. Moves with the camera. */
export function backdrop(look: SceneLook) {
  const parts: BufferGeometry[] = [
    paint(new PlaneGeometry(900, 600).rotateX(-Math.PI / 2).translate(0, -9, -300), look.seaFar),
  ];
  // Two layered ridges on the horizon, left and right, leaving the track's vanishing point open.
  for (const side of [-1, 1]) for (let i = 0; i < 7; i++) {
    const x = side * (60 + i * 38 + (i % 2) * 14), h = 22 + ((i * 37) % 19);
    parts.push(cone(30 + (i % 3) * 8, h, [x, h / 2 - 2, -260 - (i % 3) * 25], i % 2 ? look.ridge : look.sandShade === '#000' ? look.ridge : look.ridge, 6));
  }
  const far = new Mesh(merge(parts), litFlat);
  const sun = new Mesh(merge([ball(14, [70, 95, -330], look.sun, 16)]), glowFlat);
  return { far, sun };
}

/** Near ground: wide sand under the track, lagoon water beyond the beach on both sides. */
export function ground(look: SceneLook) {
  return new Mesh(merge([
    paint(new PlaneGeometry(40, 520, 4, 104).rotateX(-Math.PI / 2).translate(0, -.02, -200), look.sand),
    paint(new PlaneGeometry(220, 520, 4, 104).rotateX(-Math.PI / 2).translate(-130, -.25, -200), look.sea),
    paint(new PlaneGeometry(220, 520, 4, 104).rotateX(-Math.PI / 2).translate(130, -.25, -200), look.sea),
  ]), lit);
}

export const SLEEPER = 1.6;
/** One repeating strip of the three-lane railbed: sleepers, gravel bed and rails, `length` long. */
export function railbed(length: number) {
  const parts: BufferGeometry[] = [];
  for (let lane = 0; lane < 3; lane++) {
    const x = (lane - 1) * LANE_WIDTH;
    parts.push(paint(new PlaneGeometry(LANE_WIDTH - .15, length, 1, Math.round(length / 4)).rotateX(-Math.PI / 2).translate(x, .005, -length / 2), '#C7A57A'));
    for (let z = 0; z < length; z += SLEEPER) parts.push(box(LANE_WIDTH * .78, .08, .32, [x, .04, -z], z % (SLEEPER * 2) ? '#8A5C36' : '#7A5034'));
    for (const r of [-.62, .62]) parts.push(box(.1, .12, length, [x + r, .14, -length / 2], '#9AA3AD'));
  }
  // Boardwalk edging between the lanes and on the outside.
  for (const x of [-1.5, -.5, .5, 1.5]) parts.push(box(.18, .06, length, [x * LANE_WIDTH, .03, -length / 2], '#E7CE9E'));
  return merge(parts);
}

/** Roadside dressing, one merged model per kind. Side = -1 left, 1 right. */
export const SIDE_KINDS = 7;
export function sideProp(kind: number, side: number, look: SceneLook): BufferGeometry {
  const s = side;
  switch (kind) {
    case 0: { // Coconut palm, leaning out over the beach.
      const parts: BufferGeometry[] = [];
      for (let i = 0; i < 6; i++) parts.push(cyl(.17 - i * .012, .19 - i * .012, 1.05, [s * i * .09, .5 + i * 1, 0], i % 2 ? '#8D6A45' : '#A27C52', 7, [0, 0, -s * .09]));
      for (let f = 0; f < 7; f++) {
        const a = f / 7 * Math.PI * 2;
        parts.push(box(.5, .08, 2.6, [s * .55 + Math.cos(a) * 1.15, 6.1 - .25, Math.sin(a) * 1.15], f % 2 ? '#2F8F4E' : '#3FA65D', [.45 * Math.sin(a), a, .45 * Math.cos(a)]));
      }
      parts.push(ball(.18, [s * .5, 5.75, .2], '#7A5A2E', 6), ball(.18, [s * .5 + .2, 5.8, -.15], '#6B4E28', 6));
      return merge(parts);
    }
    case 1: // Palapa hut: thatched cone roof on a small shop.
      return merge([
        box(3.2, 2.4, 3, [s * 1.2, 1.2, 0], ['#F4E3C3', '#F7D7A6', '#E9F1E3'][0]), box(1, 1.6, .1, [s * 1.2, .8, 1.52], '#7A5236'),
        box(1.2, .7, .12, [s * 1.2 - s * 1.1, 1.6, 1.52], '#5EB5C8'), cone(2.8, 2.2, [s * 1.2, 3.5, 0], '#C9A24C', 8), cone(2.85, .4, [s * 1.2, 2.5, 0], '#B48A38', 8),
      ]);
    case 2: // Latte stone pair.
      return merge([
        box(.45, 1.5, .45, [s * .4, .75, -.6], '#B8AFA0'), ball(.55, [s * .4, 1.65, -.6], '#C9C0B0', 8, [1.1, .55, 1]),
        box(.45, 1.5, .45, [s * .4, .75, .9], '#AFA696'), ball(.55, [s * .4, 1.65, .9], '#BFB6A6', 8, [1.1, .55, 1]),
      ]);
    case 3: // Beach flags and a striped umbrella.
      return merge([
        cyl(.05, .05, 2.6, [s * .8, 1.3, 0], '#FFF4DA', 6), cone(1.4, .6, [s * .8, 2.6, 0], '#E8553F', 10), cone(1.42, .58, [s * .8, 2.62, 0], '#FFF4DA', 5),
        cyl(.04, .04, 3.4, [s * 2.4, 1.7, -1], '#7A5236', 5), box(.9, .55, .03, [s * 2.4 + s * .45, 3, -1], '#2FA8A0'),
      ]);
    case 4: // Colourful village house with a tin roof.
      return merge([
        box(4.2, 3.4, 4.5, [s * 2.4, 1.7, 0], ['#7CC4C8', '#F4A6A0', '#F7D27E', '#A9D6A0'][Math.abs(s) % 4]), box(4.6, .3, 5, [s * 2.4, 3.55, 0], '#E8553F'),
        box(4.4, .9, 4.7, [s * 2.4, 3.95, 0], '#D9DFE3', [0, 0, s * .25]), box(.9, 1.1, .1, [s * 2.4 - s * .9, 2, 2.27], '#FFF8E8'), box(1, 1.9, .1, [s * 2.4 + s * .8, .95, 2.27], '#7A5236'),
      ]);
    case 5: // Hibiscus bush.
      return merge([ball(.9, [s * .6, .7, 0], '#3D9455', 8, [1.2, .8, 1]), ball(.18, [s * .3, 1.2, .5], '#F0566A', 5), ball(.18, [s * 1, 1, -.4], '#F7A541', 5), ball(.16, [s * .5, .9, -.7], '#F0566A', 5)]);
    default: // Low timber fence section.
      return merge([box(.12, .9, .12, [s * .1, .45, -1.4], '#8A5C36'), box(.12, .9, .12, [s * .1, .45, 1.4], '#8A5C36'), box(.08, .14, 3, [s * .1, .7, 0], '#A8743F'), box(.08, .14, 3, [s * .1, .35, 0], '#A8743F')]);
  }
}

/** Trail marker every 50 m: a little tiki post with a numbered flag. */
export function markerPost() {
  return merge([cyl(.16, .2, 2.2, [0, 1.1, 0], '#7A5236', 7), box(.9, .55, .05, [.45, 1.9, 0], '#F2B441'), ball(.22, [0, 2.35, 0], '#E8553F', 6)]);
}

export function add(group: Group, geo: BufferGeometry) { const m = new Mesh(geo, lit); group.add(m); return m; }
