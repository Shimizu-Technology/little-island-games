import { BufferGeometry, Color, Float32BufferAttribute } from 'three';
import { BAR_BOTTOM, BAR_TOP, BLOCK_TOP, CAR_LENGTH, HURDLE_TOP, LANE_WIDTH, RAMP_LENGTH, TROLLEY_TOP } from '../track/tuning';
import { ball, box, cone, cyl, merge } from '../../../kit3d/paint';

/**
 * Prop models. Each returns one merged geometry (one draw call). Local origin: lane centre,
 * ground level, near (front) edge at z = 0, extending toward -z (away from Kai).
 */
const W = LANE_WIDTH * .86;
const BAMBOO = ['#C9A24C', '#B48A38', '#D9B65E'];

export function hurdle(look: number): BufferGeometry {
  const parts: BufferGeometry[] = [];
  // Two bamboo posts and three rails, striped hazard rail on top.
  for (const x of [-W / 2 + .1, W / 2 - .1]) parts.push(cyl(.07, .08, HURDLE_TOP + .05, [x, (HURDLE_TOP + .05) / 2, -.25], BAMBOO[1], 7));
  for (let i = 0; i < 3; i++) parts.push(cyl(.055, .055, W, [0, .25 + i * .3, -.25], BAMBOO[(i + look) % 3], 7, [0, 0, Math.PI / 2]));
  for (let i = 0; i < 6; i++) parts.push(box(W / 6 - .02, .14, .14, [-W / 2 + W / 12 + i * W / 6, HURDLE_TOP - .05, -.25], i % 2 ? '#FFF4DA' : '#E8553F'));
  return merge(parts);
}

export function bar(look: number): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const posts = ['#7A5236', '#6B4630'];
  for (const x of [-W / 2 - .05, W / 2 + .05]) parts.push(cyl(.09, .11, BAR_TOP + .4, [x, (BAR_TOP + .4) / 2, -.25], posts[look % 2], 7));
  // A thatched palm-frond awning: the solid band Kai must roll under.
  parts.push(box(W + .4, BAR_TOP - BAR_BOTTOM, .5, [0, (BAR_TOP + BAR_BOTTOM) / 2, -.25], '#3E9A5A'));
  for (let i = 0; i < 9; i++) parts.push(cone(.17, .42, [-W / 2 + i * W / 8, BAR_BOTTOM - .12, -.25], i % 2 ? '#56B36B' : '#2F7F49', 4, [Math.PI, 0, 0]));
  parts.push(box(W * .7, .34, .08, [0, (BAR_TOP + BAR_BOTTOM) / 2 + .05, .02], '#FFE7A8'));
  parts.push(box(W * .62, .1, .09, [0, (BAR_TOP + BAR_BOTTOM) / 2 + .05, .04], '#E8553F'));
  return merge(parts);
}

export function stack(look: number): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const wood = [['#C98B4F', '#A86E3B'], ['#5FA3B8', '#3F7F93'], ['#E3A548', '#B97F2B']][look % 3];
  const s = 1.15;
  for (let row = 0; row < 2; row++) for (let i = 0; i < 2; i++) {
    const x = -s / 2 + i * s - (row % 2 ? .08 : 0), y = s / 2 + row * s;
    parts.push(box(s - .04, s - .04, 1.3, [x, y, -.65], wood[(row + i) % 2]));
    parts.push(box(s - .02, .1, 1.32, [x, y - s / 2 + .12, -.65], '#6B4630'), box(s - .02, .1, 1.32, [x, y + s / 2 - .12, -.65], '#6B4630'));
  }
  parts.push(box(.9, .3, .9, [.2, BLOCK_TOP - .15, -.6], '#4EB389'));
  return merge(parts);
}

const TRAM = [
  { body: '#2FA8A0', trim: '#FFF3D6', roofA: '#F06E55', roofB: '#FFF3D6' },
  { body: '#F2B441', trim: '#FFF8E8', roofA: '#2F86B5', roofB: '#FFF8E8' },
  { body: '#E8667A', trim: '#FFF3D6', roofA: '#3BA676', roofB: '#FFF3D6' },
  { body: '#5D8FD6', trim: '#FFF8E8', roofA: '#F2B441', roofB: '#FFF8E8' },
];
/** An open-air island tram, `cars` cars long. Moving trams face Kai with lit headlamps. */
export function trolley(cars: number, look: number, oncoming: boolean): BufferGeometry {
  const c = TRAM[look % TRAM.length], parts: BufferGeometry[] = [], L = CAR_LENGTH;
  for (let i = 0; i < cars; i++) {
    const z0 = -i * L, mid = z0 - L / 2;
    parts.push(box(W, .55, L - .5, [0, .55, mid], c.body));                 // chassis skirt
    parts.push(box(W + .04, .14, L - .45, [0, .9, mid], c.trim));           // waist stripe
    parts.push(box(W, .6, L - .5, [0, 1.3, mid], c.body));                  // lower body
    parts.push(box(W - .3, .06, L - .9, [0, 1.62, mid], '#7B5135'));        // floor of the open cabin
    for (let p = 0; p < 6; p++) parts.push(box(.12, 1.2, .12, [-W / 2 + .1, 2.2, z0 - .5 - p * (L - 1) / 5], c.trim), box(.12, 1.2, .12, [W / 2 - .1, 2.2, z0 - .5 - p * (L - 1) / 5], c.trim));
    for (let b = 0; b < 4; b++) parts.push(box(W - .5, .35, .5, [0, 1.85, z0 - 1.6 - b * 2.4], '#A8693F'));
    // Striped canopy roof, flat on top so Kai can run along it.
    for (let s = 0; s < 6; s++) parts.push(box(W / 6 + .02, .3, L - .3, [-W / 2 + W / 12 + s * W / 6, TROLLEY_TOP - .15, mid], s % 2 ? c.roofB : c.roofA));
    parts.push(box(W + .16, .08, L - .2, [0, TROLLEY_TOP - .32, mid], c.trim));
    for (const x of [-W / 2 + .35, W / 2 - .35]) for (const z of [z0 - 1.5, z0 - L + 1.5]) parts.push(cyl(.34, .34, .2, [x, .34, z], '#2D2B33', 10, [0, 0, Math.PI / 2]));
    if (i < cars - 1) parts.push(box(.4, .3, .6, [0, .5, z0 - L + .1], '#3A3A44'));
  }
  // Front face: windscreen frame, grille, headlamps.
  parts.push(box(W, .25, .2, [0, 1.95, -.05], c.trim), box(W * .7, .5, .12, [0, .65, .02], '#3A3A44'));
  parts.push(box(W + .1, .25, .25, [0, .2, -.1], '#3A3A44'));
  const lamp = oncoming ? '#FFF6B0' : '#F3E6C4';
  parts.push(ball(.16, [-W / 2 + .3, 1.1, .03], lamp, 8), ball(.16, [W / 2 - .3, 1.1, .03], lamp, 8));
  parts.push(box(1.1, .3, .06, [0, 2.75, .03], '#FFF8E8'), box(.9, .16, .07, [0, 2.75, .04], c.roofA));
  return merge(parts);
}

/** Wooden boarding ramp rising to the tram roof. */
export function ramp(): BufferGeometry {
  const parts: BufferGeometry[] = [], L = RAMP_LENGTH, H = TROLLEY_TOP, slope = Math.atan2(H, L), len = Math.hypot(L, H);
  parts.push(box(W, .14, len, [0, H / 2 - .07, -L / 2], '#B98552', [slope, 0, 0]));
  for (let i = 1; i < 12; i++) { const f = i / 12; parts.push(box(W + .02, .05, .1, [0, f * H + .02, -f * L], '#8A5C36', [slope, 0, 0])); }
  for (const x of [-W / 2, W / 2]) {
    parts.push(box(.1, .1, len, [x, H / 2 + .25, -L / 2], '#7A5236', [slope, 0, 0]));
    for (let i = 1; i < 5; i++) { const f = i / 5; parts.push(box(.1, f * H + .25, .1, [x, (f * H + .25) / 2, -f * L], '#7A5236')); }
  }
  parts.push(box(W, .3, .15, [0, .15, 0], '#F2B441'));
  return merge(parts);
}

/**
 * A chunky gold scallop shell standing upright, facing the runner: a domed, ribbed fan with a
 * scalloped rim, a flatter back and two hinge ears. Ridges are lighter than grooves, so the ribs
 * read even when the shell is small.
 */
export function shell(): BufferGeometry {
  const R = .56, ribs = 9, t0 = -1.05, t1 = 1.05, nt = 36, nr = 3;
  const pos: number[] = [], col: number[] = [], index: number[] = [], c = new Color(), lo = new Color('#E59A1A'), hi = new Color('#FFE27A'), back = new Color('#C98516');
  const ridge = (t: number) => Math.cos(((t - t0) / (t1 - t0)) * ribs * Math.PI) ** 2;
  const vert = (t: number, f: number, front: boolean) => {
    const rg = ridge(t), r = f * R * (.9 + .1 * rg);
    const z = front ? .17 * (1 - f ** 1.6) + .06 * f * rg + .02 : -.05 * (1 - f) - .02;
    pos.push(Math.sin(t) * r, .02 + Math.cos(t) * r, z);
    if (front) c.copy(lo).lerp(hi, Math.min(1, rg * .75 + (1 - f) * .3)); else c.copy(back);
    col.push(c.r, c.g, c.b);
    return pos.length / 3 - 1;
  };
  const grid = (front: boolean) => {
    const ids: number[][] = [];
    for (let i = 0; i <= nt; i++) { ids.push([]); for (let j = 0; j <= nr; j++) ids[i].push(vert(t0 + (t1 - t0) * i / nt, j / nr, front)); }
    for (let i = 0; i < nt; i++) for (let j = 0; j < nr; j++) {
      const a = ids[i][j], b = ids[i + 1][j], cc = ids[i + 1][j + 1], d = ids[i][j + 1];
      if (front) index.push(a, b, cc, a, cc, d); else index.push(a, cc, b, a, d, cc);
    }
    return ids;
  };
  const F = grid(true), B = grid(false);
  // Rim: join the front and back edges around the scalloped outline.
  for (let i = 0; i < nt; i++) index.push(F[i][nr], B[i + 1][nr], F[i + 1][nr], F[i][nr], B[i][nr], B[i + 1][nr]);
  for (let j = 0; j < nr; j++) index.push(F[0][j], B[0][j + 1], F[0][j + 1], F[0][j], B[0][j], B[0][j + 1], F[nt][j], F[nt][j + 1], B[nt][j + 1], F[nt][j], B[nt][j + 1], B[nt][j]);
  const fan = new BufferGeometry();
  fan.setAttribute('position', new Float32BufferAttribute(pos, 3));
  fan.setAttribute('color', new Float32BufferAttribute(col, 3));
  fan.setIndex(index);
  fan.computeVertexNormals();
  return merge([
    fan.toNonIndexed(),
    box(.2, .08, .12, [0, .0, .04], '#D48A16'), box(.1, .1, .12, [-.12, -.01, .04], '#D48A16'), box(.1, .1, .12, [.12, -.01, .04], '#D48A16'),
  ]);
}

export function pickup(kind: 'magnet' | 'kite' | 'sandals' | 'shield'): BufferGeometry {
  const ring = [cyl(.62, .62, .08, [0, 0, 0], '#FFFFFF', 18, [Math.PI / 2, 0, 0])];
  switch (kind) {
    case 'magnet': return merge([...ring, box(.24, .7, .2, [-.28, -.05, .05], '#E8553F'), box(.24, .7, .2, [.28, -.05, .05], '#E8553F'), box(.8, .24, .2, [0, .38, .05], '#E8553F'), box(.24, .18, .21, [-.28, -.38, .06], '#F1F1F1'), box(.24, .18, .21, [.28, -.38, .06], '#F1F1F1')]);
    case 'kite': return merge([...ring, box(.62, .62, .1, [0, 0, .06], '#4AC0C5', [0, 0, Math.PI / 4]), box(.06, .86, .12, [0, 0, .1], '#F59B5E'), box(.86, .06, .12, [0, .1, .1], '#F59B5E')]);
    case 'sandals': return merge([...ring, box(.34, .14, .7, [-.2, -.1, .1], '#F2B441', [-.6, 0, 0]), box(.34, .14, .7, [.2, -.1, .1], '#F2B441', [-.6, 0, 0]), box(.36, .08, .12, [-.2, .05, .2], '#E8553F'), box(.36, .08, .12, [.2, .05, .2], '#E8553F')]);
    case 'shield': return merge([...ring, ball(.42, [0, 0, .08], '#3BA676', 10, [1, 1, .55]), ball(.2, [0, 0, .3], '#7FD39A', 6, [1, 1, .4]), ball(.12, [0, .48, .05], '#9BD07A', 6)]);
  }
}

/**
 * The chasing coconut crab: a big, round, friendly crab that scuttles up beside Kai at the start of a
 * run and after a hit. The body stands alone; legs, claws and the claws' thumbs are separate so they can move.
 */
export function crabBody(): BufferGeometry {
  return merge([
    ball(.95, [0, .95, 0], '#4D5FB0', 14, [1.15, .62, 1]),
    ball(.9, [0, 1.08, -.05], '#6E84E0', 14, [1.05, .45, .92]),
    // Pale spots on the shell, which is the side the camera sees.
    ball(.15, [-.42, 1.36, .3], '#B9C6FF', 8, [1, .5, 1]), ball(.19, [.08, 1.43, .25], '#B9C6FF', 8, [1, .5, 1]), ball(.13, [.5, 1.36, .2], '#B9C6FF', 8, [1, .5, 1]),
    ball(.22, [-.32, 1.75, -.5], '#FFFFFF', 10), ball(.22, [.32, 1.75, -.5], '#FFFFFF', 10),
    ball(.11, [-.32, 1.77, -.69], '#1D2340', 6), ball(.11, [.32, 1.77, -.69], '#1D2340', 6),
    cyl(.06, .07, .55, [-.32, 1.42, -.45], '#4D5FB0', 6), cyl(.06, .07, .55, [.32, 1.42, -.45], '#4D5FB0', 6),
    ball(.5, [0, .8, -.75], '#F2A07A', 8, [1.1, .5, .4]),
  ]);
}
/** Three of the six legs, as one piece: the two sets step in turn. Origin at hip height. */
export function crabLegs(gait: number): BufferGeometry {
  const parts: BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) {
    if (i % 2 !== gait) continue;
    const side = i < 3 ? -1 : 1, z = -.35 + (i % 3) * .42;
    parts.push(cyl(.1, .09, .5, [side * 1.14, .1, z], '#3E4E96', 6, [0, 0, side * -1.1]), cyl(.09, .04, .75, [side * 1.42, -.33, z], '#3E4E96', 6, [0, 0, side * .25]), ball(.12, [side * 1.34, .1, z], '#5366BE', 6));
  }
  return merge(parts);
}
/** Arm, palm and fixed finger, reaching up from the shoulder. */
export function crabClaw(): BufferGeometry {
  return merge([cyl(.11, .14, .6, [0, .28, 0], '#4D5FB0', 7), ball(.34, [0, .78, 0], '#F0623F', 12, [1, 1.1, .75]), cone(.19, .62, [-.17, 1.22, 0], '#F0623F', 8, [0, 0, .12]), cone(.06, .16, [-.21, 1.5, 0], '#FFE3C8', 6, [0, 0, .12])]);
}
/** The claw's thumb, hinged at its base so the claw can snap. */
export function crabFinger(): BufferGeometry {
  return merge([cone(.14, .52, [0, .24, 0], '#FF7F57', 8), cone(.05, .14, [0, .45, 0], '#FFE3C8', 6)]);
}

/** Stroke digits for the learning arches: rounded tubes that read at a distance. */
const STROKES: Record<string, [number, number, number, number][]> = {
  '0': [[0, 0, 1, 0], [1, 0, 1, 2], [1, 2, 0, 2], [0, 2, 0, 0]], '1': [[.5, 0, .5, 2], [.2, 1.7, .5, 2]], '2': [[0, 2, 1, 2], [1, 2, 1, 1], [1, 1, 0, 1], [0, 1, 0, 0], [0, 0, 1, 0]],
  '3': [[0, 2, 1, 2], [1, 2, 1, 0], [0, 1, 1, 1], [0, 0, 1, 0]], '4': [[0, 2, 0, 1], [0, 1, 1, 1], [1, 2, 1, 0]], '5': [[1, 2, 0, 2], [0, 2, 0, 1], [0, 1, 1, 1], [1, 1, 1, 0], [1, 0, 0, 0]],
  '6': [[1, 2, 0, 2], [0, 2, 0, 0], [0, 0, 1, 0], [1, 0, 1, 1], [1, 1, 0, 1]], '7': [[0, 2, 1, 2], [1, 2, .4, 0]], '8': [[0, 0, 1, 0], [1, 0, 1, 2], [1, 2, 0, 2], [0, 2, 0, 0], [0, 1, 1, 1]],
  '9': [[1, 0, 1, 2], [1, 2, 0, 2], [0, 2, 0, 1], [0, 1, 1, 1], [1, 0, 0, 0]],
};
export function number(n: number, color: string): BufferGeometry {
  const text = String(n), parts: BufferGeometry[] = [], size = .42, gap = .3, width = text.length * size + (text.length - 1) * gap;
  [...text].forEach((ch, i) => {
    const x0 = -width / 2 + i * (size + gap);
    for (const [x1, y1, x2, y2] of STROKES[ch]) {
      const ax = x0 + x1 * size, ay = y1 * size, bx = x0 + x2 * size, by = y2 * size, len = Math.hypot(bx - ax, by - ay);
      parts.push(cyl(.075, .075, len + .15, [(ax + bx) / 2, (ay + by) / 2, 0], color, 6, [0, 0, Math.atan2(bx - ax, by - ay) * -1]));
    }
  });
  return merge(parts);
}
/** The learning arch frame across all three lanes. */
export function arch(): BufferGeometry {
  const parts: BufferGeometry[] = [], span = LANE_WIDTH * 3 + .6;
  for (const x of [-span / 2, -LANE_WIDTH / 2, LANE_WIDTH / 2, span / 2]) parts.push(cyl(.12, .14, 3.4, [x, 1.7, 0], '#7A5236', 8));
  parts.push(box(span + .4, .3, .3, [0, 3.45, 0], '#F2B441'));
  for (let i = 0; i < 3; i++) parts.push(box(LANE_WIDTH - .5, 1.25, .12, [(i - 1) * LANE_WIDTH, 2.55, .02], '#FFF4DA'));
  return merge(parts);
}
