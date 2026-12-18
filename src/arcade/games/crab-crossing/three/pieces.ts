import { BufferGeometry, Color, Float32BufferAttribute } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { ball, box, cone, cyl, merge, paint } from '../../../kit3d/paint';

type V3 = [number, number, number];

/**
 * Shared contract nominal lengths along the lane (whole squares).
 * Every piece is 1 row deep (<= 1.0 along z), and its drawn length along x is
 * within [nominal - 0.3, nominal] (never longer than nominal).
 */
export const PIECE_LENGTHS = {
  car: 2,
  bus: 3,
  tramCar: 3,
  tram: 9,
  raft: 2,
  log3: 3,
  log4: 4,
  canoe: 3,
  palm: 1,
  hibiscus: 1,
  boulder: 1,
  shell: 1,
  crossingLight: 1,
  latteStone: 1,
  seaTurtle: 1,
} as const;

export const CAR_PALETTES = [
  { body: '#E86352', shade: '#C4473A', roof: '#FFF5DF', stripe: '#F8C65B' }, // coral beach cruiser
  { body: '#36A8AE', shade: '#24818A', roof: '#FFF6E2', stripe: '#F4A950' }, // lagoon teal
  { body: '#F2B441', shade: '#D19125', roof: '#FFF8E8', stripe: '#E86352' }, // mango gold
  { body: '#5889D4', shade: '#3C69B0', roof: '#FFF6E4', stripe: '#7CD4C8' }, // pacific blue
] as const;

/** Lean rounded box helper so silhouettes stay soft and storybook-warm inside the triangle budget. */
function softBox(
  w: number,
  h: number,
  d: number,
  at: V3,
  color: string,
  radius = 0.06,
  segments = 1,
  rot?: V3,
): BufferGeometry {
  const r = Math.min(radius, w / 2 - 0.002, h / 2 - 0.002, d / 2 - 0.002);
  const g = new RoundedBoxGeometry(w, h, d, segments, Math.max(0.005, r));
  if (rot) {
    g.rotateX(rot[0]);
    g.rotateY(rot[1]);
    g.rotateZ(rot[2]);
  }
  g.translate(at[0], at[1], at[2]);
  return paint(g, color);
}

/**
 * Original Guam island car (2 squares long, 1 row deep).
 * Oriented along +x (direction +1); rotate Y by PI for direction -1.
 */
export function islandCar(variant = 0): BufferGeometry {
  const c = CAR_PALETTES[((variant % CAR_PALETTES.length) + CAR_PALETTES.length) % CAR_PALETTES.length];
  const parts: BufferGeometry[] = [
    // Lower chassis and rounded hood/trunk body (length 1.76, bumpers reach 1.82 <= 2.0).
    softBox(1.74, 0.34, 0.72, [0, 0.3, 0], c.body, 0.08, 1),
    // Subtle lower rocker trim.
    box(1.56, 0.08, 0.74, [0, 0.16, 0], c.shade),
    // Side beach stripe.
    box(1.62, 0.06, 0.74, [0, 0.33, 0], c.stripe),
    // Rounded cabin with bright cream island roof.
    softBox(0.98, 0.32, 0.64, [-0.1, 0.58, 0], c.body, 0.08, 1),
    box(0.92, 0.08, 0.62, [-0.1, 0.74, 0], c.roof),
    // Wraparound pale-sky windows (front windshield, rear glass, side panes).
    box(0.06, 0.22, 0.54, [0.38, 0.59, 0], '#BEE7F2'),
    box(0.06, 0.2, 0.52, [-0.58, 0.59, 0], '#A8D8E6'),
    box(0.78, 0.2, 0.66, [-0.1, 0.59, 0], '#BEE7F2'),
    // Pillars separating front/rear side windows.
    box(0.06, 0.22, 0.67, [-0.08, 0.59, 0], c.body),
    // Front (+x) and rear (-x) rounded chrome/sand bumpers (total x span: -0.91..+0.91 = 1.82).
    box(0.1, 0.1, 0.72, [0.86, 0.19, 0], '#E6DDD0'),
    box(0.1, 0.1, 0.72, [-0.86, 0.19, 0], '#E6DDD0'),
    // Front grille and headlights (+x).
    box(0.04, 0.1, 0.32, [0.87, 0.29, 0], '#3B4252'),
    box(0.08, 0.09, 0.12, [0.87, 0.32, -0.23], '#FFF6B8'),
    box(0.08, 0.09, 0.12, [0.87, 0.32, 0.23], '#FFF6B8'),
    // Rear taillights (-x).
    box(0.04, 0.09, 0.14, [-0.87, 0.32, -0.24], '#FF6B5E'),
    box(0.04, 0.09, 0.14, [-0.87, 0.32, 0.24], '#FF6B5E'),
  ];
  // Four wheels with warm cream hubcaps (z span <= 0.78).
  for (const x of [-0.52, 0.52]) {
    for (const z of [-0.34, 0.34]) {
      parts.push(cyl(0.16, 0.16, 0.1, [x, 0.16, z], '#2E2E38', 6, [Math.PI / 2, 0, 0]));
      parts.push(box(0.11, 0.11, 0.115, [x, 0.16, z], '#F5E7C8'));
    }
  }
  return merge(parts);
}

/**
 * The Håfa Adai island bus (3 squares long, 1 row deep).
 * Bright lagoon-turquoise & mango-gold Guam bus with panoramic windows and hibiscus wave band.
 */
export function hafaAdaiBus(): BufferGeometry {
  const parts: BufferGeometry[] = [
    // Main lower turquoise body (x span: -1.39..+1.39 = 2.78, bumpers to 2.86 <= 3.0).
    box(2.78, 0.44, 0.8, [0, 0.38, 0], '#269DA6'),
    // Warm mango-gold mid band and hibiscus-coral accent stripe.
    box(2.8, 0.16, 0.81, [0, 0.56, 0], '#F4B63F'),
    box(2.8, 0.06, 0.815, [0, 0.47, 0], '#F06A5A'),
    // Upper cabin & bright cream rounded roof.
    softBox(2.74, 0.46, 0.78, [0, 0.84, 0], '#FFF6DF', 0.07, 1),
    box(2.58, 0.08, 0.72, [0, 1.09, 0], '#FFFBF0'),
    // Roof tropical A/C pods.
    box(0.58, 0.09, 0.44, [-0.55, 1.15, 0], '#E5DEC8'),
    box(0.52, 0.09, 0.44, [0.45, 1.15, 0], '#E5DEC8'),
    // Panoramic side passenger windows (4 bays per side).
    ...[-0.92, -0.32, 0.28, 0.88].map(x => box(0.46, 0.28, 0.8, [x, 0.84, 0], '#AEE4F2')),
    // Wide front windshield (+x) and destination header board.
    box(0.06, 0.32, 0.66, [1.36, 0.84, 0], '#BEEAF6'),
    box(0.05, 0.1, 0.52, [1.37, 1.03, 0], '#314563'),
    box(0.055, 0.045, 0.4, [1.375, 1.03, 0], '#FFD56B'),
    // Rear window (-x).
    box(0.06, 0.26, 0.6, [-1.36, 0.84, 0], '#9DD6E6'),
    // Bumpers (total x span: -1.43..+1.43 = 2.86 <= 3.0).
    box(0.1, 0.12, 0.8, [1.38, 0.2, 0], '#D9D2C5'),
    box(0.1, 0.12, 0.8, [-1.38, 0.2, 0], '#D9D2C5'),
    // Front grille, big friendly headlamps (+x) and rear taillights (-x).
    box(0.04, 0.14, 0.38, [1.39, 0.33, 0], '#2E3A4A'),
    box(0.09, 0.11, 0.13, [1.39, 0.36, -0.26], '#FFF6B4'),
    box(0.09, 0.11, 0.13, [1.39, 0.36, 0.26], '#FFF6B4'),
    box(0.05, 0.12, 0.12, [-1.39, 0.36, -0.28], '#F05D52'),
    box(0.05, 0.12, 0.12, [-1.39, 0.36, 0.28], '#F05D52'),
    // Little hibiscus flower emblem on the side flanks.
    box(0.12, 0.12, 0.04, [0.0, 0.34, 0.41], '#F56D78'),
    box(0.12, 0.12, 0.04, [0.0, 0.34, -0.41], '#F56D78'),
  ];
  // Wheels (z span <= 0.84).
  for (const x of [-0.88, 0.88]) {
    for (const z of [-0.37, 0.37]) {
      parts.push(cyl(0.19, 0.19, 0.1, [x, 0.19, z], '#2B2C36', 6, [Math.PI / 2, 0, 0]));
      parts.push(box(0.13, 0.13, 0.115, [x, 0.19, z], '#F5E7C8'));
    }
  }
  return merge(parts);
}

function tramCarParts(offsetX: number, isFront: boolean, isBack: boolean): BufferGeometry[] {
  const parts: BufferGeometry[] = [
    // Lower skirt and rich coastal-teal body (car length 2.82, spaced 3.0 apart).
    softBox(2.76, 0.34, 0.78, [offsetX, 0.34, 0], '#279B96', 0.05, 1),
    box(2.78, 0.08, 0.8, [offsetX, 0.51, 0], '#FFF4D8'),
    // Teak cabin floor & wooden passenger benches.
    box(2.6, 0.06, 0.7, [offsetX, 0.54, 0], '#8A5B3A'),
    ...[-0.84, -0.28, 0.28, 0.84].map(dx => box(0.28, 0.16, 0.62, [offsetX + dx, 0.65, 0], '#B6794B')),
    // Open-air brass/cream cabin stanchion posts.
    ...[-1.22, -0.42, 0.42, 1.22].flatMap(dx => [
      box(0.06, 0.46, 0.06, [offsetX + dx, 0.78, -0.34], '#FFF4D8'),
      box(0.06, 0.46, 0.06, [offsetX + dx, 0.78, 0.34], '#FFF4D8'),
    ]),
    // Striped coral & cream island awning canopy roof.
    ...Array.from({ length: 6 }, (_, i) =>
      box(
        0.46,
        0.13,
        0.82,
        [offsetX - 1.15 + i * 0.46, 1.07, 0],
        i % 2 === 0 ? '#E8624D' : '#FFF6E0',
      ),
    ),
    box(2.82, 0.05, 0.84, [offsetX, 0.99, 0], '#F2B84B'),
  ];
  // Steel bogie blocks tucked under the skirt riding the rails (lean underside detail).
  for (const dx of [-0.88, 0.88]) {
    for (const z of [-0.31, 0.31]) {
      parts.push(box(0.26, 0.22, 0.08, [offsetX + dx, 0.11, z], '#333540'));
    }
  }
  // Leading nose (+x) gets a friendly brass headlamp, destination board and bumper.
  if (isFront) {
    parts.push(
      box(0.12, 0.14, 0.76, [offsetX + 1.37, 0.2, 0], '#3A3E4A'),
      box(0.08, 0.42, 0.72, [offsetX + 1.36, 0.72, 0], '#279B96'),
      box(0.09, 0.24, 0.56, [offsetX + 1.37, 0.79, 0], '#BCE8F5'),
      cyl(0.095, 0.095, 0.08, [offsetX + 1.39, 0.42, 0], '#FFF7BA', 6, [0, 0, Math.PI / 2]),
    );
  }
  if (isBack) {
    parts.push(
      box(0.12, 0.14, 0.76, [offsetX - 1.37, 0.2, 0], '#3A3E4A'),
      box(0.08, 0.42, 0.72, [offsetX - 1.36, 0.72, 0], '#279B96'),
      box(0.05, 0.1, 0.14, [offsetX - 1.4, 0.4, -0.22], '#F05D52'),
      box(0.05, 0.1, 0.14, [offsetX - 1.4, 0.4, 0.22], '#F05D52'),
    );
  }
  return parts;
}

/** Single island tram car (3 squares long, 1 row deep). */
export function tramCar(): BufferGeometry {
  return merge(tramCarParts(0, true, true));
}

/**
 * Full 3-car Guam island tram (9 squares long, 1 row deep).
 * Cars sit at x = -3, 0, +3 with iron couplers; total x span = 8.86 (within [8.7, 9.0]).
 */
export function islandTram(): BufferGeometry {
  const parts: BufferGeometry[] = [
    ...tramCarParts(-3, false, true),
    ...tramCarParts(0, false, false),
    ...tramCarParts(3, true, false),
    // Iron couplers linking the 3 cars.
    box(0.32, 0.1, 0.22, [-1.5, 0.26, 0], '#3D414D'),
    box(0.32, 0.1, 0.22, [1.5, 0.26, 0], '#3D414D'),
  ];
  return merge(parts);
}

/**
 * Tram crossing warning post & light (fits inside 1 square).
 * Returns lit post/crossbuck plus left & right lamp lens geometries so the scene can
 * flash them alternately before a tram (or hold both steady under Reduce Motion).
 */
export function crossingLight(): {
  post: BufferGeometry;
  lampLeft: BufferGeometry;
  lampRight: BufferGeometry;
  lampLeftOff: BufferGeometry;
  lampRightOff: BufferGeometry;
} {
  const post = merge([
    // Compact concrete base plinth & striped post (plinth radius 0.17 sits clear of tram path).
    cyl(0.14, 0.17, 0.12, [0, 0.06, 0], '#B9B5AC', 8),
    cyl(0.06, 0.07, 1.32, [0, 0.72, 0], '#474C59', 7),
    // Classic cream crossbuck X boards facing the road/camera.
    box(0.62, 0.1, 0.05, [0, 1.18, 0.07], '#FFF6E2', [0, 0, 0.56]),
    box(0.62, 0.1, 0.05, [0, 1.18, 0.09], '#FFF6E2', [0, 0, -0.56]),
    // Lamp cross-arm and dark lamp hoods.
    box(0.56, 0.07, 0.08, [0, 0.88, 0.04], '#3B404C'),
    cyl(0.1, 0.1, 0.12, [-0.21, 0.88, 0.08], '#2E323D', 8, [Math.PI / 2, 0, 0]),
    cyl(0.1, 0.1, 0.12, [0.21, 0.88, 0.08], '#2E323D', 8, [Math.PI / 2, 0, 0]),
    // Little brass crossing bell dome at the top.
    ball(0.1, [0, 1.43, 0], '#E5B24C', 8, [1, 0.75, 1]),
    cyl(0.04, 0.04, 0.08, [0, 1.37, 0], '#C69032', 6),
  ]);
  const lampLeft = merge([ball(0.105, [-0.21, 0.88, 0.14], '#FF3B2F', 7)]);
  const lampRight = merge([ball(0.105, [0.21, 0.88, 0.14], '#FFB319', 7)]);
  const lampLeftOff = merge([ball(0.088, [-0.21, 0.88, 0.13], '#5E2424', 6)]);
  const lampRightOff = merge([ball(0.088, [0.21, 0.88, 0.13], '#5E4624', 6)]);
  return { post, lampLeft, lampRight, lampLeftOff, lampRightOff };
}

/**
 * Low, flat kerb warning studs placed across columns 0..8 on both kerbs of every tram row.
 * Flat enough never to look like an obstacle or cover the Islander; quiet studs when off,
 * flashing vivid red & amber together with the edge post lamps during warning.
 */
export function tramKerbLights(): {
  off: BufferGeometry;
  red: BufferGeometry;
  amber: BufferGeometry;
} {
  return {
    off: box(0.22, 0.036, 0.085, [0, 0.018, 0], '#544846'),
    red: box(0.24, 0.052, 0.095, [0, 0.026, 0], '#FF3B2F'),
    amber: box(0.24, 0.052, 0.095, [0, 0.026, 0], '#FFB81C'),
  };
}

/**
 * Floating tropical log (3 or 4 squares long, 1 row deep).
 * Flattened top deck makes the walkable ride unmistakable at phone size.
 */
export function lagoonLog(squares: 3 | 4 = 3): BufferGeometry {
  const len = squares - 0.16; // 2.84 for 3 squares, 3.84 for 4 squares (within [L-0.3, L])
  const half = len / 2;
  const parts: BufferGeometry[] = [
    // Main warm bark trunk (radius 0.29, flattened slightly into a friendly walkable ridge).
    cyl(0.28, 0.3, len - 0.06, [0, 0.02, 0], '#8C5B38', 8, [0, 0, Math.PI / 2]).scale(1, 0.62, 1.2),
    // Subtle sunlit top bark strip so the ride reads brightly against turquoise water.
    box(len - 0.18, 0.07, 0.44, [0, 0.15, 0], '#A8734B'),
    // Cut wood end-caps with cream sapwood and darker heartwood ring.
    cyl(0.24, 0.24, 0.05, [-half + 0.03, 0.02, 0], '#E8CFA2', 7, [0, 0, Math.PI / 2]).scale(1, 0.62, 1.12),
    cyl(0.24, 0.24, 0.05, [half - 0.03, 0.02, 0], '#E8CFA2', 7, [0, 0, Math.PI / 2]).scale(1, 0.62, 1.12),
    cyl(0.11, 0.11, 0.06, [-half + 0.025, 0.02, 0], '#B98756', 6, [0, 0, Math.PI / 2]).scale(1, 0.62, 1.1),
    cyl(0.11, 0.11, 0.06, [half - 0.025, 0.02, 0], '#B98756', 6, [0, 0, Math.PI / 2]).scale(1, 0.62, 1.1),
    // Bark knot and tiny moss sprout tucked on the near edge.
    ball(0.085, [-half * 0.45, 0.08, 0.31], '#73482B', 5, [1.2, 0.7, 0.7]),
    ball(0.07, [half * 0.4, 0.13, -0.26], '#5DA858', 5, [1.1, 0.7, 0.9]),
    // Crisp seafoam waterline collar (z span <= 0.78), above the waves drawn on the water.
    box(len + 0.02, 0.03, 0.76, [0, -0.04, 0], '#D8FAF2'),
  ];
  return merge(parts);
}

/**
 * Lashed bamboo island raft (2 squares long, 1 row deep).
 * Length 1.84 (within [1.7, 2.0]), depth 0.84 (<= 1.0).
 */
export function bambooRaft(): BufferGeometry {
  const len = 1.84;
  const parts: BufferGeometry[] = [
    // Five honey-gold bamboo poles lying along x.
    ...[-0.31, -0.155, 0, 0.155, 0.31].map((z, i) =>
      cyl(0.085, 0.085, len - (i === 0 || i === 4 ? 0.1 : 0), [0, 0.06, z], i % 2 ? '#D9AE5B' : '#E7BE6B', 7, [0, 0, Math.PI / 2]),
    ),
    // Twin lashed timber crossbars & dark coconut-fibre bindings.
    box(0.1, 0.07, 0.78, [-0.56, 0.13, 0], '#8C5B34'),
    box(0.1, 0.07, 0.78, [0.56, 0.13, 0], '#8C5B34'),
    box(0.13, 0.09, 0.12, [-0.56, 0.13, -0.31], '#5A3A22'),
    box(0.13, 0.09, 0.12, [-0.56, 0.13, 0.31], '#5A3A22'),
    box(0.13, 0.09, 0.12, [0.56, 0.13, -0.31], '#5A3A22'),
    box(0.13, 0.09, 0.12, [0.56, 0.13, 0.31], '#5A3A22'),
    // Cheerful woven pandanus mat in the middle of the deck.
    box(0.92, 0.04, 0.56, [0, 0.15, 0], '#F5DFAA'),
    box(0.84, 0.045, 0.1, [0, 0.152, 0], '#E8705A'),
    // Seafoam waterline highlight (z span <= 0.84).
    box(len + 0.02, 0.03, 0.84, [0, -0.04, 0], '#D8FAF2'),
  ];
  return merge(parts);
}

/**
 * Chamorro outrigger canoe / proa (3 squares long, 1 row deep).
 * Length 2.86 (within [2.7, 3.0]), depth 0.86 (<= 1.0) including compact side outrigger float.
 */
export function islandCanoe(): BufferGeometry {
  const parts: BufferGeometry[] = [
    // Main warm-mahogany canoe hull sitting slightly offset toward -z so the outrigger fits inside 1 row.
    softBox(2.26, 0.22, 0.48, [0, 0.08, -0.14], '#9C5432', 0.08, 1),
    // Tapered upturned prow (+x) and stern (-x) tips reaching x = +-1.43 (total length 2.86).
    cone(0.24, 0.44, [1.21, 0.16, -0.14], '#9C5432', 6, [0, 0, -Math.PI / 2 + 0.24]).scale(1, 0.72, 0.92),
    cone(0.24, 0.44, [-1.21, 0.16, -0.14], '#9C5432', 6, [0, 0, Math.PI / 2 - 0.24]).scale(1, 0.72, 0.92),
    // Cream & coral painted gunwale accent trim along the hull.
    box(2.14, 0.055, 0.5, [0, 0.17, -0.14], '#FFF2D6'),
    box(1.9, 0.035, 0.51, [0, 0.11, -0.14], '#E86552'),
    // Warm sunlit teak interior deck & three cross-thwarts (benches).
    box(1.96, 0.05, 0.36, [0, 0.17, -0.14], '#C78A58'),
    ...[-0.64, 0, 0.64].map(x => box(0.18, 0.06, 0.42, [x, 0.21, -0.14], '#E4B278')),
    // Outrigger booms (kiato) linking the hull to the side float (ama) cleanly within z <= +0.43.
    box(0.07, 0.05, 0.52, [-0.52, 0.19, 0.12], '#7A4E2E'),
    box(0.07, 0.05, 0.52, [0.52, 0.19, 0.12], '#7A4E2E'),
    // Slender golden-wood outrigger float (ama) at z = +0.34 (outer edge +0.42 <= 0.5).
    cyl(0.075, 0.075, 1.8, [0, 0.04, 0.34], '#D9A75E', 7, [0, 0, Math.PI / 2]),
    cone(0.075, 0.22, [1.0, 0.05, 0.34], '#D9A75E', 6, [0, 0, -Math.PI / 2]),
    cone(0.075, 0.22, [-1.0, 0.05, 0.34], '#D9A75E', 6, [0, 0, Math.PI / 2]),
    // Waterline foam strip.
    box(2.5, 0.025, 0.56, [0, -0.04, -0.14], '#D8FAF2'),
  ];
  return merge(parts);
}

/**
 * Collectible gold scallop shell (fits comfortably inside 1 square, uses `mats.gold`).
 * Ribbed fan with scalloped rim and hinge ears so it glints cleanly on sand, grass and road.
 */
export function collectibleShell(): BufferGeometry {
  const R = 0.34;
  const ribs = 7;
  const t0 = -1.05;
  const t1 = 1.05;
  const nt = 16;
  const nr = 2;
  const pos: number[] = [];
  const col: number[] = [];
  const index: number[] = [];
  const c = new Color();
  const lo = new Color('#E39618');
  const hi = new Color('#FFE482');
  const back = new Color('#C98216');

  const ridge = (t: number) => Math.cos(((t - t0) / (t1 - t0)) * ribs * Math.PI) ** 2;
  const vert = (t: number, f: number, front: boolean) => {
    const rg = ridge(t);
    const r = f * R * (0.9 + 0.1 * rg);
    const z = front ? 0.11 * (1 - f ** 1.5) + 0.04 * f * rg + 0.015 : -0.04 * (1 - f) - 0.015;
    pos.push(Math.sin(t) * r, 0.14 + Math.cos(t) * r, z);
    if (front) c.copy(lo).lerp(hi, Math.min(1, rg * 0.75 + (1 - f) * 0.3));
    else c.copy(back);
    col.push(c.r, c.g, c.b);
    return pos.length / 3 - 1;
  };
  const grid = (front: boolean) => {
    const ids: number[][] = [];
    for (let i = 0; i <= nt; i++) {
      ids.push([]);
      for (let j = 0; j <= nr; j++) ids[i].push(vert(t0 + ((t1 - t0) * i) / nt, j / nr, front));
    }
    for (let i = 0; i < nt; i++) {
      for (let j = 0; j < nr; j++) {
        const a = ids[i][j];
        const b = ids[i + 1][j];
        const cc = ids[i + 1][j + 1];
        const d = ids[i][j + 1];
        if (front) index.push(a, b, cc, a, cc, d);
        else index.push(a, cc, b, a, d, cc);
      }
    }
    return ids;
  };
  const F = grid(true);
  const B = grid(false);
  for (let i = 0; i < nt; i++) {
    index.push(F[i][nr], B[i + 1][nr], F[i + 1][nr], F[i][nr], B[i][nr], B[i + 1][nr]);
  }
  for (let j = 0; j < nr; j++) {
    index.push(
      F[0][j], B[0][j + 1], F[0][j + 1], F[0][j], B[0][j], B[0][j + 1],
      F[nt][j], F[nt][j + 1], B[nt][j + 1], F[nt][j], B[nt][j + 1], B[nt][j],
    );
  }
  const fan = new BufferGeometry();
  fan.setAttribute('position', new Float32BufferAttribute(pos, 3));
  fan.setAttribute('color', new Float32BufferAttribute(col, 3));
  fan.setIndex(index);
  fan.computeVertexNormals();
  return merge([
    fan.toNonIndexed(),
    box(0.16, 0.06, 0.08, [0, 0.12, 0.02], '#D48A16'),
    box(0.08, 0.07, 0.08, [-0.1, 0.11, 0.02], '#D48A16'),
    box(0.08, 0.07, 0.08, [0.1, 0.11, 0.02], '#D48A16'),
  ]);
}

/**
 * The ink line around a shell: its whole shape cut a little larger, standing inside the shell so only the
 * edge shows, as wide on one side as the other however it rocks. Gold on sand or grass is hard to see with
 * red-green colour blindness, and the shell's own rim is too thin to push out along its normals like the
 * other pieces. Wound for the ink material, which draws back faces.
 */
export function shellOutline(line = 0.03): BufferGeometry {
  const steps = 12, spread = 1.05, sin = Math.sin(spread), cos = Math.cos(spread), r = 0.34 + line, ear = 0.14 + line,
    // Seen from above, the shell's front covers its own lower edge and bares its upper one: set the line down to even them.
    down = 0.024,
    // The fan's straight edge, moved out by the line, and where the ear below it meets that edge.
    waist = 0.14 - line * sin + ((ear - line * cos) / sin) * cos, pos: number[] = [],
    half: [number, number][] = [[ear, 0.075 - line], [ear, waist], [sin * r + line * cos, 0.14 + cos * r - line * sin]],
    rim = [...half];
  for (let i = 0; i <= steps; i++) {
    const t = spread - (i / steps) * 2 * spread;
    rim.push([Math.sin(t) * r, 0.14 + Math.cos(t) * r]);
  }
  for (const [x, y] of half.reverse()) rim.push([-x, y]);
  rim.forEach((a, i) => {
    const b = rim[(i + 1) % rim.length];
    pos.push(0, 0.2 - down, 0, b[0], b[1] - down, 0, a[0], a[1] - down, 0);
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

/**
 * Tropical Guam coconut palm (blocking obstacle on rest strips & border scenery).
 * Compact toy-diorama silhouette strictly within 1 square (<= 0.96 x 0.96) so neighbouring tiles never clip.
 */
export function coconutPalm(): BufferGeometry {
  const parts: BufferGeometry[] = [];
  // Gently curving ringed trunk (4 stacked tapering segments).
  const segs = 4;
  for (let i = 0; i < segs; i++) {
    const t = i / (segs - 1);
    const lean = t * t * 0.1;
    parts.push(
      cyl(
        0.095 - i * 0.01,
        0.12 - i * 0.01,
        0.38,
        [lean, 0.18 + i * 0.34, 0],
        i % 2 ? '#8B623E' : '#A4784E',
        5,
        [0, 0, -t * 0.15],
      ),
    );
  }
  const top: V3 = [0.1, 1.48, 0];
  // Three coconuts tucked under the frond crown.
  parts.push(
    box(0.13, 0.13, 0.13, [top[0] - 0.055, top[1] - 0.09, 0.065], '#6D4B28'),
    box(0.13, 0.13, 0.13, [top[0] + 0.065, top[1] - 0.1, 0.035], '#7D5830'),
    box(0.12, 0.12, 0.12, [top[0] + 0.01, top[1] - 0.085, -0.065], '#634323'),
  );
  // Seven arching, pointed tropical palm fronds kept strictly inside 1 square (<= 0.96 x 0.96).
  const frondCount = 7;
  for (let f = 0; f < frondCount; f++) {
    const a = (f / frondCount) * Math.PI * 2 + 0.25;
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    const baseCol = f % 2 === 0 ? '#329650' : '#45B362';
    const tipCol = f % 2 === 0 ? '#4AB866' : '#62C872';
    const x0 = top[0] * 0.55;
    const y0 = top[1];
    const z0 = top[2];
    const len1 = 0.25;
    const pitch1 = 0.38;
    const mx1 = x0 + dx * Math.cos(pitch1) * (len1 / 2);
    const my1 = y0 + Math.sin(pitch1) * (len1 / 2);
    const mz1 = z0 + dz * Math.cos(pitch1) * (len1 / 2);
    parts.push(box(0.18, 0.038, len1, [mx1, my1, mz1], baseCol, [-pitch1, Math.PI / 2 - a, 0]));

    const x1 = x0 + dx * Math.cos(pitch1) * len1;
    const y1 = y0 + Math.sin(pitch1) * len1;
    const z1 = z0 + dz * Math.cos(pitch1) * len1;
    const len2 = 0.22;
    const pitch2 = -0.45;
    const mx2 = x1 + dx * Math.cos(pitch2) * (len2 / 2);
    const my2 = y1 + Math.sin(pitch2) * (len2 / 2);
    const mz2 = z1 + dz * Math.cos(pitch2) * (len2 / 2);
    parts.push(
      cone(0.095, len2, [mx2, my2, mz2], tipCol, 4, [Math.PI / 2 - pitch2, Math.PI / 2 - a, 0]).scale(1, 1, 1),
    );
  }
  return merge(parts);
}

/**
 * Flowering Guam hibiscus bush (blocking obstacle on rest strips & border scenery).
 * Fits cleanly within 1 square (<= 0.86 x 0.86).
 */
export function hibiscusBush(): BufferGeometry {
  const parts: BufferGeometry[] = [
    // Layered plush foliage mounds.
    ball(0.34, [0, 0.26, 0], '#2F8A4D', 4, [1.18, 0.88, 1.12]),
    ball(0.24, [-0.18, 0.22, 0.14], '#3DA15A', 4, [1.05, 0.9, 1.0]),
    ball(0.23, [0.19, 0.24, -0.1], '#44AB5E', 4, [1.05, 0.95, 1.0]),
    ball(0.2, [0.04, 0.42, 0.05], '#52BA68', 4, [1.1, 0.85, 1.05]),
  ];
  // Four bright coral-pink & sunny-gold Guam hibiscus blossoms perched on top.
  const blooms: [V3, string][] = [
    [[-0.14, 0.47, 0.18], '#F55B6E'],
    [[0.17, 0.5, 0.12], '#FF8266'],
    [[0.01, 0.58, -0.06], '#F55B6E'],
    [[-0.22, 0.34, -0.14], '#FFBA49'],
  ];
  for (const [at, petal] of blooms) {
    parts.push(box(0.17, 0.06, 0.17, at, petal));
    parts.push(box(0.05, 0.04, 0.05, [at[0], at[1] + 0.04, at[2]], '#FFE26A'));
  }
  return merge(parts);
}

/**
 * Sculpted coastal limestone/volcanic boulder (blocking obstacle on rest strips).
 * Fits cleanly within 1 square (<= 0.86 x 0.84).
 */
export function islandBoulder(): BufferGeometry {
  return merge([
    // Main warm coastal limestone mass.
    ball(0.35, [-0.04, 0.26, 0], '#8A9399', 4, [1.14, 0.88, 1.04]),
    // Sunlit shoulder cap.
    ball(0.24, [-0.08, 0.38, -0.04], '#A6B0B3', 4, [1.08, 0.72, 0.96]),
    // Companion side rock.
    ball(0.23, [0.21, 0.18, 0.13], '#717C85', 4, [0.95, 0.82, 0.92]),
    // Little coastal grass tuft tucked beside the base.
    cone(0.09, 0.18, [-0.28, 0.09, 0.22], '#52A85D', 4, [0.15, 0, 0.2]),
    cone(0.075, 0.15, [-0.22, 0.08, 0.26], '#6DC06A', 4, [0.1, 0, -0.15]),
  ]);
}

/**
 * Iconic Chamorro latte stone: tapered coral-limestone pillar (haligi) crowned by a
 * hemispherical bowl capstone (tasa). Scenery only — placed outside the playable columns.
 */
export function latteStone(): BufferGeometry {
  return merge([
    // Grassy/limestone plinth pad.
    cyl(0.34, 0.38, 0.08, [0, 0.04, 0], '#A8A08E', 6),
    // Tapered rectangular haligi pillar (wider at base, narrower at top).
    cyl(0.18, 0.27, 0.82, [0, 0.49, 0], '#CFC6B4', 4, [0, Math.PI / 4, 0]).scale(1.05, 1, 0.82),
    // Subtle weathered neck collar right under the capstone.
    cyl(0.2, 0.19, 0.07, [0, 0.89, 0], '#B9B09E', 5),
    // Hemispherical tasa capstone (flat top, rounded bowl underside).
    ball(0.36, [0, 1.04, 0], '#DDD5C4', 6, [1.08, 0.56, 0.96]),
    cyl(0.36, 0.38, 0.11, [0, 1.15, 0], '#E6DFCE', 6).scale(1.06, 1, 0.95),
  ]);
}

/**
 * Lean coconut palm for off-playfield border scenery (keeps triangle budget well under 105k
 * while preserving the warm Guam coast silhouette).
 */
export function borderPalm(): BufferGeometry {
  const parts: BufferGeometry[] = [];
  for (let i = 0; i < 3; i++) {
    const t = i / 2;
    parts.push(
      cyl(
        0.095 - i * 0.014,
        0.12 - i * 0.014,
        0.5,
        [t * t * 0.09, 0.24 + i * 0.46, 0],
        i % 2 ? '#8B623E' : '#A4784E',
        4,
        [0, 0, -t * 0.14],
      ),
    );
  }
  const top: V3 = [0.09, 1.44, 0];
  const frondCount = 5;
  for (let f = 0; f < frondCount; f++) {
    const a = (f / frondCount) * Math.PI * 2 + 0.25;
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    const baseCol = f % 2 === 0 ? '#329650' : '#45B362';
    const tipCol = f % 2 === 0 ? '#4AB866' : '#62C872';
    const x0 = top[0] * 0.55;
    const len1 = 0.25;
    const pitch1 = 0.36;
    parts.push(
      box(
        0.19,
        0.038,
        len1,
        [x0 + dx * Math.cos(pitch1) * (len1 / 2), top[1] + Math.sin(pitch1) * (len1 / 2), dz * Math.cos(pitch1) * (len1 / 2)],
        baseCol,
        [-pitch1, Math.PI / 2 - a, 0],
      ),
    );
    const x1 = x0 + dx * Math.cos(pitch1) * len1;
    const y1 = top[1] + Math.sin(pitch1) * len1;
    const z1 = dz * Math.cos(pitch1) * len1;
    const len2 = 0.22;
    const pitch2 = -0.45;
    parts.push(
      cone(
        0.1,
        len2,
        [x1 + dx * Math.cos(pitch2) * (len2 / 2), y1 + Math.sin(pitch2) * (len2 / 2), z1 + dz * Math.cos(pitch2) * (len2 / 2)],
        tipCol,
        4,
        [Math.PI / 2 - pitch2, Math.PI / 2 - a, 0],
      ),
    );
  }
  return merge(parts);
}

/** Lean flowering hibiscus bush for off-playfield border scenery. */
export function borderHibiscus(): BufferGeometry {
  return merge([
    ball(0.35, [0, 0.27, 0], '#2F8A4D', 4, [1.18, 0.88, 1.12]),
    ball(0.22, [0.14, 0.36, -0.06], '#49B363', 4, [1.1, 0.85, 1.05]),
    box(0.14, 0.06, 0.14, [-0.14, 0.46, 0.16], '#F55B6E'),
    box(0.14, 0.06, 0.14, [0.16, 0.49, 0.1], '#FF8266'),
    box(0.12, 0.06, 0.12, [-0.02, 0.54, -0.08], '#FFBA49'),
  ]);
}

/** Lean coastal boulder for off-playfield border scenery. */
export function borderBoulder(): BufferGeometry {
  return merge([
    ball(0.35, [-0.03, 0.26, 0], '#8A9399', 4, [1.14, 0.88, 1.04]),
    ball(0.22, [0.2, 0.18, 0.12], '#717C85', 4, [0.95, 0.82, 0.92]),
  ]);
}

/**
 * Green sea turtle (Guam haggan) swimming peacefully in the border lagoon waters.
 * Scenery only — nobody stands on sea turtles. Fits cleanly inside 1 square (<= 0.88 x 0.86).
 */
export function seaTurtle(): BufferGeometry {
  return merge([
    // Domed olive-emerald carapace with warm golden rim & scute crest.
    ball(0.27, [0, 0.11, 0], '#3D8C5C', 4, [1.18, 0.56, 1.0]),
    ball(0.21, [0, 0.17, 0], '#58A86C', 4, [1.05, 0.44, 0.86]),
    cyl(0.28, 0.3, 0.05, [0, 0.07, 0], '#C9A45A', 6).scale(1.16, 1, 0.98),
    // Friendly rounded turtle head peeking forward (+x) with tiny dark eyes.
    ball(0.105, [0.34, 0.11, 0], '#6BB574', 4, [1.15, 0.85, 0.92]),
    box(0.036, 0.036, 0.036, [0.4, 0.14, -0.055], '#231D1A'),
    box(0.036, 0.036, 0.036, [0.4, 0.14, 0.055], '#231D1A'),
    // Sweeping front flippers.
    box(0.14, 0.045, 0.28, [0.12, 0.07, -0.29], '#5BA364', [0, 0.35, 0]),
    box(0.14, 0.045, 0.28, [0.12, 0.07, 0.29], '#5BA364', [0, -0.35, 0]),
    // Small rear flippers.
    box(0.12, 0.04, 0.16, [-0.24, 0.06, -0.19], '#4E9458', [0, -0.3, 0]),
    box(0.12, 0.04, 0.16, [-0.24, 0.06, 0.19], '#4E9458', [0, 0.3, 0]),
    // Gentle white water ripple halo at the surface.
    cyl(0.42, 0.42, 0.02, [0.02, 0.0, 0], '#D9FAF4', 6).scale(1.04, 1, 0.98),
  ]);
}
