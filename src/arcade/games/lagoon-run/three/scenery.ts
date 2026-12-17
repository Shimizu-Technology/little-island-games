import { BackSide, BufferGeometry, Color, Float32BufferAttribute, Mesh, PlaneGeometry, SphereGeometry, type Group } from 'three';
import { LANE_WIDTH } from '../track/tuning';
import { ball, box, cone, cyl, merge, paint, type SceneMaterials } from '../../../kit3d/paint';

export type SceneLook = { skyTop: string; skyHorizon: string; sea: string; seaFar: string; sand: string; sandShade: string; ridge: string; ridgeNear: string; sun: string };

/** Gradient sky dome: unlit and unfogged, so the horizon colour matches the fog. */
export function sky(look: SceneLook, materials: Pick<SceneMaterials, 'glowFlat'>) {
  const g = new SphereGeometry(400, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2 + .2);
  const pos = g.getAttribute('position'), colors = new Float32Array(pos.count * 3);
  const top = paint(new BufferGeometry().setAttribute('position', new Float32BufferAttribute([0, 0, 0], 3)), look.skyTop).getAttribute('color').array;
  const hor = paint(new BufferGeometry().setAttribute('position', new Float32BufferAttribute([0, 0, 0], 3)), look.skyHorizon).getAttribute('color').array;
  for (let i = 0; i < pos.count; i++) {
    const t = Math.max(0, Math.min(1, pos.getY(i) / 220)) ** .6;
    for (let k = 0; k < 3; k++) colors[i * 3 + k] = hor[k] + (top[k] - hor[k]) * t;
  }
  g.setAttribute('color', new Float32BufferAttribute(colors, 3));
  const mat = materials.glowFlat.clone();
  mat.side = BackSide; mat.depthWrite = false;
  const mesh = new Mesh(g, mat);
  mesh.renderOrder = -10;
  return mesh;
}

/**
 * Where the bent, fogged ground meets the sky, as a height at about 300 m. The backdrop is not bent,
 * so it sits this far down to line up with the track's curved horizon.
 */
const HORIZON_Y = -31;
/** Far, static backdrop: the open sea, green island hills, the sun and clouds. Moves with the camera. */
export function backdrop(look: SceneLook, materials: Pick<SceneMaterials, 'litFlat' | 'glowFlat'>) {
  const y0 = HORIZON_Y;
  const parts: BufferGeometry[] = [
    paint(new PlaneGeometry(1600, 700).rotateX(-Math.PI / 2).translate(0, y0 - .5, -560), look.seaFar),
  ];
  // Rolling island hills on both sides, a back row and a lighter front row, leaving the track's vanishing point open.
  for (const side of [-1, 1]) for (let i = 0; i < 6; i++) {
    const x = side * (70 + i * 46 + (i % 2) * 12), h = 26 + ((i * 37) % 17), r = 34 + (i % 3) * 9;
    parts.push(ball(r, [x, y0, -330 - (i % 2) * 20], look.ridge, 12, [1.25, h / r, .7]));
    if (i < 4) parts.push(ball(r * .7, [x - side * 22, y0, -300], look.ridgeNear, 10, [1.3, h * .55 / (r * .7), .6]));
  }
  const far = new Mesh(merge(parts), materials.litFlat);
  // Puffy clouds: clusters of flattened balls, unlit like the sky, spread wide so the vanishing point stays clear.
  const clouds: BufferGeometry[] = [];
  const spots: [number, number, number, number][] = [[-130, -6, -340, 1.1], [-60, 6, -360, .8], [110, -3, -330, 1], [180, 10, -370, .8], [-220, 2, -350, 1.1], [40, 16, -380, .7]];
  for (const [x, y, z, k] of spots) for (const [dx, dy, r] of [[0, 0, 11], [12, 2, 9], [-12, 1, 8.5], [5, 7, 8], [-5, 6, 7]] as const) {
    clouds.push(ball(r * k * 1.4, [x + dx * k * 1.5, y + dy * k, z], '#FFFFFF', 10, [1.3, .62, .6]));
  }
  const sun = new Mesh(merge([ball(13, [95, 6, -400], look.sun, 16), ...clouds]), materials.glowFlat);
  return { far, sun };
}

/** Near ground: wide sand under the track, lagoon water beyond the beach on both sides. */
export function ground(look: SceneLook, materials: Pick<SceneMaterials, 'lit'>) {
  return new Mesh(merge([
    paint(new PlaneGeometry(40, 520, 4, 104).rotateX(-Math.PI / 2).translate(0, -.02, -200), look.sand),
    paint(new PlaneGeometry(220, 520, 4, 104).rotateX(-Math.PI / 2).translate(-130, -.25, -200), look.sea),
    paint(new PlaneGeometry(220, 520, 4, 104).rotateX(-Math.PI / 2).translate(130, -.25, -200), look.sea),
  ]), materials.lit);
}

export const SLEEPER = 1.6;
/** The railbed scrolls back by this much at a time, so its pattern repeats with this period. */
export const RAIL_PERIOD = SLEEPER * 4;
const GRAVEL = ['#8A715B', '#856C57', '#8F7661', '#826A55', '#8C735D', '#998169'];
/** A ballast bed: small flat facets in scattered stone colours, so it reads as crisp gravel, not mud. */
function ballast(width: number, length: number, x: number) {
  const g = new PlaneGeometry(width, length, 6, Math.round(length / .6)).rotateX(-Math.PI / 2).translate(x, .03, -length / 2).toNonIndexed();
  const pos = g.getAttribute('position'), colors = new Float32Array(pos.count * 3), c = new Color();
  for (let i = 0; i < pos.count; i += 3) {
    // Hash each facet's centre (z within one scroll period) so the strip tiles seamlessly as it scrolls.
    const cx = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3, cz = -(pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3;
    const zz = Math.round((cz % RAIL_PERIOD + RAIL_PERIOD) % RAIL_PERIOD * 20);
    const h = Math.imul(Math.round(cx * 20) * 73856093 ^ zz * 19349663, 2654435761) >>> 0;
    c.set(GRAVEL[h % GRAVEL.length]);
    for (let k = 0; k < 9; k += 3) { colors[i * 3 + k] = c.r; colors[i * 3 + k + 1] = c.g; colors[i * 3 + k + 2] = c.b; }
  }
  g.setAttribute('color', new Float32BufferAttribute(colors, 3));
  g.deleteAttribute('uv');
  return g;
}
/** One repeating strip of the three-lane railbed: gravel ballast, chunky sleepers and real rail profiles. */
export function railbed(length: number) {
  const parts: BufferGeometry[] = [];
  const gauge = .66;
  for (let lane = 0; lane < 3; lane++) {
    const x = (lane - 1) * LANE_WIDTH;
    parts.push(ballast(LANE_WIDTH - .5, length, x));
    for (let z = 0, i = 0; z < length; z += SLEEPER, i++) {
      parts.push(box(LANE_WIDTH * .84, .13, .46, [x, .08, -z], ['#5C3C27', '#68452D', '#553722', '#624130'][(i + lane) % 4]));
      // Steel tie plates under each rail.
      for (const r of [-gauge, gauge]) parts.push(box(.34, .035, .38, [x + r, .16, -z], '#5B6068'));
    }
    for (const r of [-gauge, gauge]) {
      // Foot, web and a bright worn head: the rail catches the light like steel.
      parts.push(box(.22, .04, length, [x + r, .19, -length / 2], '#4A4F57'));
      parts.push(box(.07, .13, length, [x + r, .27, -length / 2], '#5E646D'));
      parts.push(box(.13, .06, length, [x + r, .36, -length / 2], '#D9DEE4'));
    }
  }
  // Sandy boardwalk strips between and beside the lanes, with a timber kerb on each edge.
  for (const x of [-1.5, -.5, .5, 1.5]) {
    parts.push(box(.42, .1, length, [x * LANE_WIDTH, .05, -length / 2], '#E2C08A'));
    parts.push(box(.08, .14, length, [x * LANE_WIDTH - .23, .07, -length / 2], '#9A6B3F'), box(.08, .14, length, [x * LANE_WIDTH + .23, .07, -length / 2], '#9A6B3F'));
  }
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
      // Fronds arch up from the crown and droop at the tips: three tapering segments each.
      const top: [number, number, number] = [s * .5, 6.05, 0];
      for (let f = 0; f < 8; f++) {
        const a = f / 8 * Math.PI * 2 + .2, dx = Math.cos(a), dz = Math.sin(a);
        let x = top[0], y = top[1], z = top[2];
        for (let k = 0; k < 3; k++) {
          const len = .95 - k * .12, pitch = .35 - k * .45, w = .62 - k * .16;
          const mx = x + dx * Math.cos(pitch) * len / 2, my = y + Math.sin(pitch) * len / 2, mz = z + dz * Math.cos(pitch) * len / 2;
          // Pitch the segment along its length, then turn it to face outward.
          parts.push(box(w, .05, len, [mx, my, mz], (f + k) % 2 ? '#2F8F4E' : '#3FA65D', [-pitch, Math.PI / 2 - a, 0]));
          x += dx * Math.cos(pitch) * len; y += Math.sin(pitch) * len; z += dz * Math.cos(pitch) * len;
        }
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

/** Trail marker every MARKER_METRES: a little tiki post with a numbered flag. */
export function markerPost() {
  return merge([cyl(.16, .2, 2.2, [0, 1.1, 0], '#7A5236', 7), box(.9, .55, .05, [.45, 1.9, 0], '#F2B441'), ball(.22, [0, 2.35, 0], '#E8553F', 6)]);
}

export function add(group: Group, geo: BufferGeometry, materials: Pick<SceneMaterials, 'lit'>) {
  const m = new Mesh(geo, materials.lit);
  group.add(m);
  return m;
}
