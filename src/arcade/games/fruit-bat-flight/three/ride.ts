/**
 * The child's Islander rides Tavi (spec amendment 2: "The Islander rides Tavi", Tavi, Saddles; issue #461).
 * Every flight draws it (p1.13b retired the hanging glider rider).
 *
 * Tavi carries the child's own saved Islander on a woven saddle between his shoulders. He keeps his own face
 * and colours (taviLook.ts); the saddle takes the chosen design's colours (gliders.ts). The rig has the shape of
 * `FlightRiderRig`, which the world and the effects slot read: `root` sits on the centre of the touch oval and
 * the hit wobble turns `root` and `gliderMount`.
 *
 * Fit to the unchanged hit oval (0.06 H, a circle of 0.3 world units): the solid bodies (Tavi's torso, and
 * the Islander's body and hips) sit inside it. Both heads, the wings, the legs, the ears, the saddle and its
 * ribbon are soft edges: they never cost a heart (the rules only see the oval), and `rideSoftDiscs` says where
 * the heads and wings reach each frame for the leaf flick (#462).
 *
 * Mount space: origin at the oval centre, +x forward along the flight, +y up, +z toward the camera.
 * Every pose follows the engine's state and changes nothing in it.
 */
import { Box3, BufferGeometry, Color, Euler, ExtrudeGeometry, Float32BufferAttribute, Group, Matrix4, Quaternion, Shape, Vector3, type Mesh, type Object3D } from 'three';
import type { IslanderLook } from '../../../../islander/look';
import { buildIslander, type IslanderMaterials, type IslanderRig } from '../../../kit3d/islander';
import { ball, box, cone, cyl, merge, outlined, paint, rbox } from '../../../kit3d/paint';
import type { FlightSceneFrame, FlightTreeData } from './frame';
import type { GliderDesign } from './gliders';
import { rod, tube } from './pieces';
import { TAVI_COLOURS as C } from './taviLook';
import { WORLD_H } from './view';

type P3 = [number, number, number];

/** What the world and the effects slot read of the rider (the ride's rig has this shape and more). */
export type FlightRiderRig = {
  /** Placed at the centre of the touch oval (never rotated). */
  readonly root: Group;
  /** Turns the whole ride by part of the nose angle about the oval centre. */
  readonly bodyPivot: Group;
  /** Tavi's presentation turn. */
  readonly gliderPivot: Group;
  /** The child's own kit3d Islander rig (face: true). */
  readonly islander: IslanderRig;
  /** The roll group the hit wobble turns. */
  readonly gliderMount: Group;
  gliderDesign: GliderDesign;
  /** Swap the saddle (frees the previous saddle geometry, leaves the Islander untouched). */
  setGliderDesign(design: GliderDesign): void;
  /** Free the Islander rig and the current saddle geometry (never the shared scene materials). */
  dispose(): void;
};

/** What the world hands the rider's pose each frame. */
export type FlightRiderPoseInput = {
  worldX: number;
  worldY: number;
  secondsSinceLift: number;
  hovering: boolean;
  fromAngleDeg?: number;
  /** Nose angle already eased by the world (degrees); when absent it comes from the lift curve. */
  noseDeg?: number;
  /** Weight of the hover bob and hover pose, 0..1, eased by the world; defaults to 1 hovering, 0 flying. */
  hoverBlend?: number;
  clock: number;
  reducedMotion: boolean;
  visible?: boolean;
};

/** The rider's scale (the glider's Islander was 0.92), and how much bigger their head is drawn so the face reads. */
export const RIDE_ISLANDER_SCALE = 0.54;
export const RIDE_HEAD_BOOST = 1.54;

/** Tavi's torso: an ellipsoid centred here (mount space), these semi-axes. Solid, inside the oval. */
export const RIDE_TORSO = { c: [-0.03, -0.14, 0] as P3, r: [0.25, 0.125, 0.16] as P3 };
/** The top of the saddle, where the rider sits. */
const SEAT_Y = RIDE_TORSO.c[1] + RIDE_TORSO.r[1] + 0.035;
/** Where the rider's hips joint sits (mount space). */
const HIPS_AT: P3 = [-0.06, SEAT_Y + 0.13 * RIDE_ISLANDER_SCALE - 0.02, 0];
/** Wing roots (shoulders), each side. */
const SHOULDER: P3 = [0.07, -0.085, 0.12];
/** Tavi's head pivot (the neck). */
const NECK: P3 = [0.19, -0.1, 0];
/** Tavi's head and wings are drawn larger than his torso: both are soft edges. */
const HEAD_SCALE = 1.45;
const WING_SCALE = 1.3;
/** The strap ring on Tavi's collar, which the rider's hands hold. */
const STRAP_RING: P3 = [0.19, -0.02, 0];

/** The presentation turn: Tavi's back rolled toward the child, so both wings and the saddle read in the side view. */
const PRESENT_ROLL = 0.42;
/** And his nose turned a little toward the child (a three-quarter view), so the wings spread back and forward on screen. */
const PRESENT_YAW = -0.42;
/** The rider rolls less than Tavi (balancing), so their face stays side-on. */
const RIDER_ROLL = 0.16;
/** The share of the nose angle the whole ride pitches by (the oval centre stays the pivot). */
export const RIDE_PITCH_SHARE = 0.8;
/** Hover bob amplitude (world units). */
export const RIDE_HOVER_BOB = 0.025;

/**
 * The landing: how far the settled ride reaches behind and ahead of its centre, and the room it keeps from a
 * trunk (world units). Measured from the landed pose, wings at rest and swept back (tests/flight-ride.test.ts:
 * 1.06 behind, 0.66 ahead).
 */
export const RIDE_LANDED_REACH = { back: 1.1, front: 0.7 } as const;
export const RIDE_LANDING_ROOM = 0.1;
/** How long the drift clear of the trunks takes (seconds), eased. */
const LANDING_DRIFT_SECONDS = 0.35;
/** The leaf tops the landing settles on: the rules' lowest centre (flight/tuning.ts BOTTOM, 0.03 H). */
const LEAF_REST_Y = 0.03 * WORLD_H;

/** Tavi's cheer lasts this long on the ride (seconds): a small ear and head move. */
export const RIDE_CHEER_SECONDS = 0.9;

// ---------------------------------------------------------------------------------------------- Geometry

/** One ellipsoid surface point at x and angle phi around the long axis (0 = top, + toward the camera). */
function torsoPoint(x: number, phi: number, grow: number): P3 {
  const [cx, cy] = RIDE_TORSO.c,
    [rx, ry, rz] = RIDE_TORSO.r;
  const k = Math.sqrt(Math.max(0, 1 - ((x - cx) / rx) ** 2));
  return [x, cy + ry * k * grow * Math.cos(phi), rz * k * grow * Math.sin(phi)];
}

/** Body, golden mantle, chest tuft and tucked feet: one merged shape (Tavi's own colours). */
function bodyGeometry(): BufferGeometry {
  const [cx, cy, cz] = RIDE_TORSO.c,
    [rx, ry, rz] = RIDE_TORSO.r;
  return merge([
    ball(1, [cx, cy, cz], C.body, 16, [rx, ry, rz]),
    ball(1, [0.1, cy + 0.015, 0], C.mantle, 14, [0.15, 0.115, 0.145]),
    ball(1, [0.14, cy - 0.05, 0], C.mantle, 10, [0.08, 0.07, 0.1]),
    ...[-1, -0.5, 0, 0.5, 1].map(k => cone(0.035, 0.09, [0.0, cy + 0.06 - Math.abs(k) * 0.03, k * 0.11], C.mantle, 5, [k * 0.5, 0, Math.PI / 2 + 0.5])),
    ball(0.035, [cx - 0.2, cy - 0.06, 0.05], C.wingDeep, 6),
    ball(0.035, [cx - 0.2, cy - 0.06, -0.05], C.wingDeep, 6),
  ]);
}

/** Head, muzzle, eyes and cheek: turned toward the child on its own pivot at the neck. */
function headGeometry(): BufferGeometry {
  return merge([
    ball(0.115, [0.08, 0.02, 0], C.face, 16, [1.05, 1, 1.05]),
    cone(0.065, 0.12, [0.19, 0.0, 0], C.muzzle, 10, [0, 0, -Math.PI / 2]),
    ball(0.024, [0.25, 0.008, 0], C.nose, 8),
    ball(0.032, [0.15, 0.055, 0.075], C.eye, 10),
    ball(0.032, [0.15, 0.055, -0.075], C.eye, 10),
    ball(0.011, [0.168, 0.07, 0.1], C.shine, 5),
    ball(0.022, [0.14, -0.02, 0.085], C.cheek, 6),
  ]);
}

/** Where the ears turn (head space): they perk back on a cheer. */
const EAR_PIVOT: P3 = [0.04, 0.1, 0];
/** Tall rounded ears with pink insides, in ear-pivot space. */
function earsGeometry(): BufferGeometry {
  const at = (p: P3): P3 => [p[0] - EAR_PIVOT[0], p[1] - EAR_PIVOT[1], p[2] - EAR_PIVOT[2]];
  return merge([
    cone(0.06, 0.15, at([0.04, 0.14, 0.065]), C.ear, 8, [0.35, 0, 0.25]),
    cone(0.06, 0.15, at([0.04, 0.14, -0.065]), C.ear, 8, [-0.35, 0, 0.25]),
    cone(0.034, 0.09, at([0.052, 0.13, 0.092]), C.earInner, 6, [0.35, 0, 0.25]),
  ]);
}

/** One wing membrane piece as a thin flat shape: chord along x, span along +z (the near side). */
function membrane(outline: readonly [number, number][], color: string): BufferGeometry {
  const s = new Shape();
  s.moveTo(outline[0][0], outline[0][1]);
  for (let i = 1; i < outline.length; i += 2) {
    const c = outline[i],
      e = outline[(i + 1) % outline.length];
    s.quadraticCurveTo(c[0], c[1], e[0], e[1]);
  }
  const g = new ExtrudeGeometry(s, { depth: 0.022, bevelEnabled: false, curveSegments: 5 });
  g.translate(0, 0, -0.011);
  g.rotateX(Math.PI / 2);
  return paint(g, color);
}

/** The arm part of a wing: shoulder to wrist, with the forearm bone along the leading edge. */
function wingArmGeometry(): BufferGeometry {
  // After the first point, pairs of a control point and an end point.
  const outline: [number, number][] = [
    [0.1, -0.02],
    [0.2, 0.24], [0.14, 0.5],
    [-0.08, 0.53], [-0.3, 0.47],
    [-0.36, 0.22], [-0.3, -0.02],
    [-0.1, -0.04], [0.1, -0.02],
  ];
  return merge([membrane(outline, C.wing), rod([0.1, 0, 0], [0.14, 0, 0.5], 0.026, C.finger, 6)]);
}

/** The hand part of a wing: wrist to finger tips, scalloped between three fingers. */
function wingHandGeometry(): BufferGeometry {
  const outline: [number, number][] = [
    [0.0, 0.0],
    [0.04, 0.3], [-0.06, 0.62],
    [-0.12, 0.5], [-0.24, 0.52],
    [-0.26, 0.36], [-0.42, 0.3],
    [-0.36, 0.16], [-0.44, 0.0],
    [-0.2, -0.04], [0.0, 0.0],
  ];
  return merge([
    membrane(outline, C.wing),
    rod([0, 0, 0], [-0.06, 0, 0.62], 0.016, C.finger, 5),
    rod([0, 0, 0], [-0.24, 0, 0.52], 0.014, C.finger, 5),
    rod([0, 0, 0], [-0.42, 0, 0.3], 0.013, C.finger, 5),
    cone(0.018, 0.06, [0.03, 0.03, 0.0], C.finger, 5, [0, 0, -0.6]),
  ]);
}

/** A colour as the scene's vertex colours hold it (linear, as kit3d's `paint` writes them). */
const _c = new Color();
const linear = (c: string): P3 => {
  _c.set(c);
  return [_c.r, _c.g, _c.b];
};

/** Where the saddle's woven roll sits behind the rider (mount space); its ribbon is tied there. */
const ROLL_AT: P3 = (() => {
  const p = torsoPoint(-0.17, 0, 1.0);
  return [p[0], p[1] + 0.05, 0];
})();

/**
 * The woven saddle in a saddle design's colours: a two-tone check over Tavi's back, a striped blanket edge in
 * the two band colours with straw binding, a stitched seat pad, a woven roll behind the rider and a little horn
 * in front, the blanket's back corners with tassels, and the woven collar with the strap ring the rider holds.
 * Every piece lies on Tavi's torso or just above it.
 */
export function saddleGeometry(d: GliderDesign): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const pos: number[] = [];
  const col: number[] = [];
  const nu = 8,
    nv = 7,
    x0 = -0.17,
    x1 = 0.06,
    phiMax = 1.25;
  const colorOf = (i: number, j: number) => (j >= nv - 1 ? (i % 2 ? d.bandA : d.bandB) : j === nv - 2 ? d.bandB : (i + j) % 2 ? d.weaveLight : d.weaveDeep);
  for (const side of [1, -1]) {
    for (let i = 0; i < nu; i++) {
      for (let j = 0; j < nv; j++) {
        const xa = x0 + ((x1 - x0) * i) / nu,
          xb = x0 + ((x1 - x0) * (i + 1)) / nu;
        const pa = (side * phiMax * j) / nv,
          pb = (side * phiMax * (j + 1)) / nv;
        const rgb = linear(colorOf(i, j));
        const a = torsoPoint(xa, pa, 1.07),
          b = torsoPoint(xb, pa, 1.07),
          e = torsoPoint(xb, pb, 1.07),
          f = torsoPoint(xa, pb, 1.07);
        // Outward faces on both sides.
        for (const p of side > 0 ? [a, e, b, a, f, e] : [a, b, e, a, e, f]) {
          pos.push(p[0], p[1], p[2]);
          col.push(rgb[0], rgb[1], rgb[2]);
        }
      }
    }
  }
  const sheet = new BufferGeometry();
  sheet.setAttribute('position', new Float32BufferAttribute(pos, 3));
  sheet.setAttribute('color', new Float32BufferAttribute(col, 3));
  sheet.computeVertexNormals();
  parts.push(sheet);
  for (const side of [1, -1]) {
    const hem: P3[] = [];
    for (let i = 0; i <= nu; i++) hem.push(torsoPoint(x0 + ((x1 - x0) * i) / nu, side * phiMax, 1.1));
    parts.push(tube(hem, 0.012, d.edge, 5));
    for (const x of [x0, x1]) {
      const edge: P3[] = [];
      for (let j = 0; j <= nv; j++) edge.push(torsoPoint(x, (side * phiMax * j) / nv, 1.1));
      parts.push(tube(edge, 0.011, d.edge, 5));
    }
    for (const x of [x0 + 0.02, x1 - 0.02]) {
      const p = torsoPoint(x, side * phiMax, 1.1);
      parts.push(cone(0.016, 0.06, [p[0], p[1] - 0.035, p[2]], d.bandA, 5, [Math.PI, 0, 0]));
    }
  }
  const top = torsoPoint(-0.06, 0, 1.0);
  parts.push(rbox(0.18, 0.035, 0.17, [top[0], top[1] + 0.015, 0], d.weaveDeep, 0.015));
  parts.push(box(0.19, 0.006, 0.005, [top[0], top[1] + 0.034, 0.06], d.strut), box(0.19, 0.006, 0.005, [top[0], top[1] + 0.034, -0.06], d.strut));
  for (let k = 0; k < 5; k++) parts.push(cyl(0.045, 0.045, 0.05, [ROLL_AT[0], ROLL_AT[1], -0.1 + k * 0.05], k % 2 ? d.bandA : d.bandB, 10, [Math.PI / 2, 0, 0]));
  parts.push(ball(0.046, [ROLL_AT[0], ROLL_AT[1], 0.13], d.edge, 8), ball(0.046, [ROLL_AT[0], ROLL_AT[1], -0.13], d.edge, 8));
  const front = torsoPoint(0.06, 0, 1.0);
  parts.push(cyl(0.022, 0.03, 0.07, [front[0], front[1] + 0.04, 0], d.bar, 8), ball(0.03, [front[0], front[1] + 0.08, 0], d.bandA, 8));
  for (const side of [1, -1]) {
    const p0 = torsoPoint(-0.2, side * 0.9, 1.1);
    parts.push(rbox(0.09, 0.12, 0.012, [p0[0] - 0.03, p0[1] - 0.05, p0[2]], d.bandA, 0.004, [side * 0.5, 0, 0.35]));
    parts.push(rbox(0.09, 0.03, 0.014, [p0[0] - 0.05, p0[1] - 0.11, p0[2]], d.bandB, 0.004, [side * 0.5, 0, 0.35]));
    parts.push(cone(0.02, 0.07, [p0[0] - 0.08, p0[1] - 0.17, p0[2]], d.edge, 5, [Math.PI, 0, 0]));
  }
  const collar: P3[] = [];
  for (let k = 0; k <= 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    collar.push([0.15 + Math.sin(a) * 0.012, -0.1 + Math.cos(a) * 0.1, Math.sin(a) * 0.115]);
  }
  parts.push(tube(collar, 0.016, d.bar, 5));
  parts.push(ball(0.02, STRAP_RING, d.bandA, 6));
  return merge(parts);
}

/**
 * One piece of the saddle's trailing ribbon: two streamers one above the other in the band colours, their
 * flat faces toward the camera so they read from the side, with a straw stitch across the end.
 */
function ribbonPieceGeometry(d: GliderDesign): BufferGeometry {
  return merge([
    box(0.13, 0.045, 0.014, [-0.065, 0.024, 0], d.bandA),
    box(0.13, 0.04, 0.016, [-0.065, -0.02, 0], d.bandB),
    box(0.016, 0.09, 0.02, [-0.122, 0.002, 0], d.edge),
  ]);
}
const RIBBON_PIECES = 3;
const RIBBON_STEP = 0.12;

// ---------------------------------------------------------------------------------------------- Rig

export type RideRig = FlightRiderRig & {
  readonly kind: 'ride';
  /** Tavi's presentation turn (three-quarters toward the child). */
  readonly present: Group;
  /** Tavi's torso (solid). */
  readonly taviBody: Group;
  /** Tavi's head (soft) and his ears on it. */
  readonly taviHead: Group;
  readonly taviEars: Group;
  readonly nearShoulder: Group;
  readonly nearWrist: Group;
  readonly farShoulder: Group;
  readonly farWrist: Group;
  readonly saddle: Group;
  readonly ribbon: readonly Group[];
  readonly riderSeat: Group;
  /** The groups whose own meshes are the solid bodies: Tavi's torso, the Islander's body and hips. */
  readonly solids: readonly Group[];
  /** The soft parts the leaf flick reads: both heads and the four wing pieces, each with its bounding sphere. */
  readonly softs: readonly RideSoftPart[];
  readonly state: RideState;
};

/** What the pose carries from frame to frame, so every stroke starts where the wings are. */
type RideState = {
  wing: number;
  fold: number;
  lastSince: number;
  strokeFrom: number;
  strokeFold: number;
  lean: number;
  hitClock: number;
  lastHit: number;
  cheerClock: number;
  cheerStart: number;
  landingStart: number;
  landedClock: number;
  /** The wings as they were when the ride came down: the settle eases from here. */
  landedWing: number;
  landedFold: number;
  lastClock: number;
  posed: boolean;
};

const freshState = (): RideState => ({
  wing: 0.15,
  fold: 0,
  lastSince: 1e9,
  strokeFrom: 0.15,
  strokeFold: 0,
  lean: 0.5,
  hitClock: -1e9,
  lastHit: Number.NaN,
  cheerClock: Number.NaN,
  cheerStart: -1e9,
  landingStart: -1e9,
  landedClock: -1e9,
  landedWing: 0,
  landedFold: 0,
  lastClock: 0,
  posed: false,
});

/** Build the ride: Tavi, the woven saddle in `design`'s colours, and the child's own Islander astride it. */
export function buildRide(look: IslanderLook, materials: IslanderMaterials, design: GliderDesign): RideRig {
  const root = new Group();
  root.name = 'flight-ride';
  const bodyPivot = new Group();
  root.add(bodyPivot);
  // The roll group the hit wobble turns (FlightRiderRig.gliderMount).
  const gliderMount = new Group();
  bodyPivot.add(gliderMount);
  const present = new Group();
  gliderMount.add(present);

  const taviBody = new Group();
  taviBody.name = 'tavi-body';
  present.add(taviBody);
  outlined(taviBody, bodyGeometry(), materials, 0.012);

  const taviHead = new Group();
  taviHead.name = 'tavi-head';
  taviHead.position.set(...NECK);
  taviHead.scale.setScalar(HEAD_SCALE);
  present.add(taviHead);
  outlined(taviHead, headGeometry(), materials, 0.012);
  const taviEars = new Group();
  taviEars.name = 'tavi-ears';
  taviEars.position.set(...EAR_PIVOT);
  taviHead.add(taviEars);
  outlined(taviEars, earsGeometry(), materials, 0.01);

  const saddle = new Group();
  saddle.name = 'saddle';
  present.add(saddle);
  outlined(saddle, saddleGeometry(design), materials, 0.008);

  // The saddle's ribbon, tied to the woven roll, trailing behind.
  const ribbonKnot = new Group();
  ribbonKnot.position.set(ROLL_AT[0] - 0.03, ROLL_AT[1] + 0.05, 0.1);
  present.add(ribbonKnot);
  const ribbon: Group[] = [];
  let parent: Group = ribbonKnot;
  for (let i = 0; i < RIBBON_PIECES; i++) {
    const piece = new Group();
    piece.name = 'saddle-ribbon';
    if (i > 0) piece.position.set(-RIBBON_STEP, 0, 0);
    parent.add(piece);
    ribbon.push(piece);
    parent = piece;
  }
  const dressRibbon = (d: GliderDesign) => {
    const g = ribbonPieceGeometry(d);
    ribbon.forEach((piece, i) => outlined(piece, i === 0 ? g : g.clone(), materials, 0.008));
  };
  dressRibbon(design);

  const arm = wingArmGeometry(),
    hand = wingHandGeometry();
  const wing = (side: 1 | -1) => {
    const shoulder = new Group();
    shoulder.name = 'tavi-wing';
    shoulder.position.set(SHOULDER[0], SHOULDER[1], side * SHOULDER[2]);
    shoulder.scale.setScalar(WING_SCALE);
    const spanFlip = new Group();
    if (side < 0) spanFlip.rotation.x = Math.PI;
    shoulder.add(spanFlip);
    const armPart = new Group();
    spanFlip.add(armPart);
    outlined(armPart, side > 0 ? arm : arm.clone(), materials, 0.01);
    const wrist = new Group();
    wrist.position.set(0.14, 0, 0.5);
    armPart.add(wrist);
    outlined(wrist, side > 0 ? hand : hand.clone(), materials, 0.009);
    present.add(shoulder);
    return { shoulder, wrist };
  };
  const near = wing(1),
    far = wing(-1);

  // The rider: the child's own Islander, astride, rolled a little less than Tavi.
  const riderSeat = new Group();
  riderSeat.position.set(...HIPS_AT);
  gliderMount.add(riderSeat);
  const islander = buildIslander(look, { face: true, materials });
  islander.shadow.visible = false;
  islander.root.scale.setScalar(RIDE_ISLANDER_SCALE);
  islander.head.scale.setScalar(1.16 * RIDE_HEAD_BOOST);
  riderSeat.add(islander.root);

  // The Islander's rig frees its own geometry; everything else in the ride is the ride's.
  const islanderGeometry = new Set<BufferGeometry>();
  islander.root.traverse(o => {
    const m = o as Mesh;
    if (m.isMesh) islanderGeometry.add(m.geometry);
  });
  const freeOwn = (group: Object3D) => {
    group.traverse(o => {
      const m = o as Mesh;
      if (m.isMesh && !islanderGeometry.has(m.geometry)) m.geometry.dispose();
    });
  };
  const clearMeshes = (group: Group) => {
    for (const child of [...group.children]) {
      if (!(child as Mesh).isMesh) continue;
      group.remove(child);
      (child as Mesh).geometry.dispose();
    }
  };

  const rig: RideRig = {
    kind: 'ride',
    root,
    bodyPivot,
    gliderPivot: present,
    islander: islander as IslanderRig,
    gliderMount,
    gliderDesign: design,
    present,
    taviBody,
    taviHead,
    taviEars,
    nearShoulder: near.shoulder,
    nearWrist: near.wrist,
    farShoulder: far.shoulder,
    farWrist: far.wrist,
    saddle,
    ribbon,
    riderSeat,
    solids: [taviBody, islander.spine, islander.hips],
    softs: [],
    state: freshState(),
    setGliderDesign(next: GliderDesign) {
      // Only the saddle and its ribbon change: Tavi's own colours and the Islander never do.
      clearMeshes(saddle);
      outlined(saddle, saddleGeometry(next), materials, 0.008);
      for (const piece of ribbon) clearMeshes(piece);
      dressRibbon(next);
      rig.gliderDesign = next;
    },
    dispose() {
      freeOwn(root);
      islander.dispose();
    },
  };
  poseRide(rig, { worldX: 0, worldY: 0, secondsSinceLift: 1, hovering: true, clock: 0, reducedMotion: false }, null, 0);
  rig.state.posed = false;
  // The soft parts' spheres, measured once in each part's own space (the look never changes on a rig; the saddle
  // swap changes no soft part). Tavi's ears turn about their pivot on a cheer, so they count at any turn.
  (rig.softs as RideSoftPart[]).push(
    softPart(taviHead, [taviEars]),
    softPart(islander.head),
    softPart(near.wrist.parent!, [], [near.wrist]),
    softPart(near.wrist),
    softPart(far.wrist.parent!, [], [far.wrist]),
    softPart(far.wrist),
  );
  return rig;
}

// ---------------------------------------------------------------------------------------------- Pose

const clamp01 = (u: number) => Math.max(0, Math.min(1, u));
const smooth = (u: number) => {
  const v = clamp01(u);
  return v * v * (3 - 2 * v);
};
const easeOut = (u: number) => 1 - (1 - clamp01(u)) ** 3;
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;

/** Wing angles (radians, + raises the tip). */
const GLIDE = 0.2;
const DOWN = -0.62;
const UP = 0.62;
/**
 * Down on the leaves: the wings lowered and swept back to rest, as a bat settles (a negative fold sweeps back).
 * The far wing drops behind Tavi's back; the near wing droops down onto the leaves (it skips the beat's cape guard).
 */
const LANDED_WING = -0.7;
const LANDED_FOLD = -0.5;
const LANDED_NEAR_WING = -0.1;
/** The downbeat on a tap lasts this long (seconds): one strong stroke, 0.2 to 0.3 s with its recovery. */
export const DOWNBEAT_SECONDS = 0.11;
export const STROKE_SECONDS = 0.27;

/** One strong downbeat right on the tap, a folded recovery, then wings out into the glide. */
export function strokeAt(t: number, from: number): { wing: number; fold: number } {
  if (t < DOWNBEAT_SECONDS) return { wing: lerp(from, DOWN, easeOut(t / DOWNBEAT_SECONDS)), fold: lerp(0, -0.12, easeOut(t / DOWNBEAT_SECONDS)) };
  if (t < STROKE_SECONDS) {
    const u = (t - DOWNBEAT_SECONDS) / (STROKE_SECONDS - DOWNBEAT_SECONDS);
    return { wing: lerp(DOWN, UP, smooth(u)), fold: lerp(-0.12, 0.85, Math.sin(u * Math.PI * 0.5)) };
  }
  if (t < 0.5) {
    const u = (t - STROKE_SECONDS) / (0.5 - STROKE_SECONDS);
    return { wing: lerp(UP, GLIDE, easeOut(u)), fold: lerp(0.85, 0, smooth(u)) };
  }
  return { wing: GLIDE, fold: 0 };
}

/**
 * Where the landing settles (world x): the drawn centre nearest `x`, behind it when it can, at which the landed
 * ride is clear of every trunk by `RIDE_LANDING_ROOM`. Trunks are in H, as the frame gives them.
 */
export function landingX(x: number, trees: readonly FlightTreeData[]): number {
  const { back, front } = RIDE_LANDED_REACH,
    room = RIDE_LANDING_ROOM;
  const clear = (c: number) => {
    for (const t of trees) {
      const half = t.width * 0.5 * WORLD_H,
        tx = t.x * WORLD_H;
      if (c + front + room > tx - half && c - back - room < tx + half) return false;
    }
    return true;
  };
  if (clear(x)) return x;
  let best = Number.NaN,
    bestCost = Infinity;
  for (const t of trees) {
    const half = t.width * 0.5 * WORLD_H,
      tx = t.x * WORLD_H;
    for (const c of [tx - half - room - front, tx + half + room + back]) {
      if (!clear(c)) continue;
      // Behind is where the ride came from: going forward would pass through the trunk.
      const cost = Math.abs(c - x) + (c > x ? 100 : 0);
      if (cost < bestCost) {
        bestCost = cost;
        best = c;
      }
    }
  }
  return Number.isNaN(best) ? x : best;
}

const _qParent = new Quaternion(),
  _qWant = new Quaternion(),
  _qPart = new Quaternion(),
  _e = new Euler(0, 0, 0, 'XYZ');

/** The rider's face turns from the flight direction toward the child by this much (radians). */
const FACE_TOWARD_CHILD = (58 * Math.PI) / 180;
/** Tavi's own face turns this much toward the child. */
const TAVI_FACE_TOWARD_CHILD = 0.35;

/** The frame fields the ride reads beyond the pose input: hits, cheers, the landing and the trees. */
export type RideFrame = Pick<FlightSceneFrame, 'trees' | 'effects' | 'companion' | 'islander'>;

/**
 * Pose the ride for one frame from the engine's own view: one strong downbeat on each tap, the glide with a
 * small ripple at the wing tips, the whole ride pitched by the nose angle, the rider leaning into the lift
 * and settling in the glide with the saddle's ribbon trailing, a wobble on a hit, a cheer (ears and head
 * only), and out of hearts a flutter down to the leaves, clear of every trunk.
 */
export function poseRide(rig: RideRig, input: FlightRiderPoseInput, frame: RideFrame | null, step: number): void {
  const st = rig.state;
  const reduced = input.reducedMotion;
  const clock = input.clock;
  // The clock went back: a new flight on the same scene.
  if (st.posed && clock < st.lastClock) Object.assign(st, freshState());
  st.lastClock = clock;
  rig.root.visible = input.visible ?? true;
  const hoverBlend = input.hoverBlend ?? (input.hovering ? 1 : 0);
  const flying = 1 - hoverBlend;
  const noseRad = ((input.noseDeg ?? 0) * Math.PI) / 180;

  // ---- The landing: out of hearts, the rules let the ride fall straight down. It drifts clear of the trunks.
  const landing = frame?.islander.landing ?? false;
  if (landing && st.landingStart < -1e8) st.landingStart = clock;
  if (!landing) {
    st.landingStart = -1e9;
    st.landedClock = -1e9;
  }
  const down = landing && input.worldY <= LEAF_REST_Y + 1e-6;
  if (down && st.landedClock < -1e8) {
    st.landedClock = clock;
    st.landedWing = st.wing;
    st.landedFold = st.fold;
  }
  const landed = down;
  let drawX = input.worldX;
  if (landing && frame) {
    const goal = landingX(input.worldX, frame.trees);
    drawX = lerp(input.worldX, goal, smooth((clock - st.landingStart) / LANDING_DRIFT_SECONDS));
  }

  // ---- A new hit starts the startled flap (the effects slot rocks the whole ride as well).
  const hit = frame?.effects?.hit ?? null;
  if (hit && hit.clock !== st.lastHit) {
    st.lastHit = hit.clock;
    st.hitClock = hit.clock;
  }
  const hitAge = clock - st.hitClock;
  const hitting = !reduced && hitAge >= 0 && hitAge < 0.7;

  // ---- A new cheer: ears and head only.
  const cheer = frame?.companion?.cheer ?? null;
  if (cheer && cheer.clock !== st.cheerClock) {
    st.cheerClock = cheer.clock;
    st.cheerStart = clock;
  }
  const cheerAge = clock - st.cheerStart;
  const cheerU = cheerAge >= 0 && cheerAge < RIDE_CHEER_SECONDS ? cheerAge / RIDE_CHEER_SECONDS : -1;

  // ---- Wings
  const t = input.secondsSinceLift;
  if (t < st.lastSince) {
    st.strokeFrom = st.wing;
    st.strokeFold = st.fold;
  }
  st.lastSince = t;
  let wing: number, fold: number, ripple: number;
  // How far the wings have settled to rest on the leaves (0 in the air).
  let rest = 0;
  if (reduced) {
    rest = landed ? 1 : 0;
    wing = landed ? LANDED_WING : GLIDE + 0.06;
    fold = landed ? LANDED_FOLD : 0;
    ripple = 0;
  } else if (landed) {
    // Eased by time from where the wings were on touching down: the same at any frame rate, still on a pause.
    const u = smooth((clock - st.landedClock) / 0.5);
    rest = u;
    wing = lerp(st.landedWing, LANDED_WING, u);
    fold = lerp(st.landedFold, LANDED_FOLD, u);
    ripple = Math.sin(clock * 2.2) * 0.03;
  } else if (landing) {
    // A soft flutter down: quick small beats held high.
    wing = 0.42 + Math.sin(clock * Math.PI * 2 * 4.2) * 0.32;
    fold = 0.15 + Math.sin(clock * Math.PI * 2 * 4.2 - 1.2) * 0.2;
    ripple = Math.sin(clock * 21) * 0.06;
  } else {
    const s = strokeAt(t, st.strokeFrom);
    const foldIn = t < DOWNBEAT_SECONDS ? lerp(st.strokeFold, s.fold, easeOut(t / DOWNBEAT_SECONDS)) : s.fold;
    // Falling: the faster the fall, the more the tips ripple and the wings sweep back a touch.
    const fall = clamp01(-noseRad / 0.52);
    const glideWing = s.wing - fall * 0.08 + Math.sin(clock * 1.7) * 0.03;
    const glideFold = foldIn + fall * 0.18;
    // Hovering (before the first tap, after a hit): gentle beats in place, smaller while the nose still points down.
    const calm = 1 - 0.7 * fall;
    const hoverWing = 0.3 + Math.sin(clock * Math.PI * 2 * 2.1) * 0.45 * calm;
    const hoverFold = (0.2 + Math.sin(clock * Math.PI * 2 * 2.1 - 1.3) * 0.3) * calm;
    wing = lerp(hoverWing, glideWing, flying);
    fold = lerp(hoverFold, glideFold, flying);
    ripple = (0.04 + 0.07 * fall) * Math.sin(clock * 17) * flying * smooth((t - 0.45) / 0.2);
    if (hitting) {
      const k = Math.exp(-hitAge * 4) * (1 - hitAge / 0.7);
      wing += Math.sin(hitAge * 26) * 0.3 * k + 0.1 * k;
      fold += 0.3 * k;
    }
  }
  st.wing = wing;
  st.fold = fold;
  // Near wing: rotation.x < 0 raises its tip. It beats down less far, so it never hangs like a cape over the ride.
  const low = Math.max(0, 0.15 - wing);
  const nearWing = lerp(wing >= 0.15 ? wing : 0.15 - low * 0.3, LANDED_NEAR_WING, rest);
  const nearFold = lerp(fold + low * 0.7, fold, rest);
  rig.nearShoulder.rotation.set(-nearWing, 0.08 + nearFold * 0.35, 0);
  rig.farShoulder.rotation.set(wing, -0.08 - fold * 0.35, 0);
  rig.nearWrist.rotation.set(-0.18 * nearFold + ripple, nearFold * 0.9, 0);
  rig.farWrist.rotation.set(-0.18 * fold + ripple * 0.8 - Math.max(0, -wing) * 0.25, fold * 0.9, 0);

  // ---- Body: the whole ride pitches with the climb and the fall, with a small heave against each beat.
  const hoverBob = reduced ? 0 : Math.sin(clock * 4.2) * RIDE_HOVER_BOB * hoverBlend;
  let pitch = noseRad * RIDE_PITCH_SHARE;
  let lift = hoverBob;
  if (!reduced && !landing && flying > 0)
    lift += (t < DOWNBEAT_SECONDS ? -0.025 * easeOut(t / DOWNBEAT_SECONDS) : -0.025 * (1 - smooth((t - DOWNBEAT_SECONDS) / 0.25))) * flying;
  if (landing && !landed) pitch = lerp(pitch, 0.12, 0.7);
  if (landed) pitch = lerp(0.12, 0.05, smooth((clock - st.landedClock) / 0.4));
  rig.root.position.set(drawX, input.worldY + lift, 0);
  rig.root.rotation.set(0, 0, 0);
  rig.bodyPivot.rotation.set(0, 0, pitch);
  rig.gliderMount.rotation.set(0, 0, 0);
  rig.present.rotation.set(PRESENT_ROLL, PRESENT_YAW, 0, 'YXZ');

  // Tavi's head looks into the flight, turned toward the child; a cheer is a little nod up and his ears perk.
  const cheerHead = cheerU >= 0 ? Math.sin(cheerU * Math.PI) * (reduced ? 0 : 1) : 0;
  const cheerEars = cheerU >= 0 ? Math.sin(cheerU * Math.PI * 2) : 0;
  rig.taviHead.rotation.set(0, -TAVI_FACE_TOWARD_CHILD, -pitch * 0.35 + (landed ? 0.15 : 0) + cheerHead * 0.22);
  rig.taviEars.rotation.set(0, 0, reduced ? (cheerU >= 0 ? 0.3 : 0) : cheerEars * 0.35 + cheerHead * 0.15);

  // ---- Rider: astride the saddle, leaning in on a lift and settling in the glide.
  const isl = rig.islander;
  rig.riderSeat.rotation.set(RIDER_ROLL, 0, 0);
  const kick = landing || reduced ? 0 : (t < 0.08 ? easeOut(t / 0.08) : Math.exp(-(t - 0.08) * 3.4)) * flying;
  const wantLean = landed ? 0.3 : landing ? 0.6 : 0.5 + 0.32 * kick + Math.max(0, -noseRad) * 0.25 - Math.max(0, noseRad) * 0.15;
  // Eased by the step; a pause frame (step 0) holds the lean where it is.
  if (!st.posed) st.lean = wantLean;
  else if (step > 0) st.lean += (wantLean - st.lean) * (1 - Math.exp(-step / 0.05));
  const sway = hitting ? Math.sin(hitAge * 18) * 0.22 * Math.exp(-hitAge * 4) : 0;
  isl.root.position.set(0, -0.78 * RIDE_ISLANDER_SCALE + kick * 0.012, 0);
  isl.root.rotation.set(0, -Math.PI / 2, 0);
  isl.body.position.set(0, 0, 0);
  isl.body.rotation.set(0, 0, 0);
  isl.hips.position.set(0, 0.78, 0);
  isl.hips.rotation.set(-0.12, 0, sway * 0.5);
  isl.spine.rotation.set(-st.lean, 0, sway);
  // Straddling: thighs forward and out round Tavi's back, shins down along the blanket.
  isl.thighL.rotation.set(1.05, 0, -0.78);
  isl.thighR.rotation.set(1.05, 0, 0.78);
  const kneeKick = kick * 0.35;
  isl.shinL.rotation.set(-1.25 - kneeKick, 0, 0.15);
  isl.shinR.rotation.set(-1.25 - kneeKick, 0, -0.15);
  // Both hands forward and down to the strap ring on the collar.
  const reach = 0.95 + st.lean * 0.55;
  isl.armL.rotation.set(reach, 0, -0.32);
  isl.armR.rotation.set(reach, 0, 0.32);
  isl.foreL.rotation.set(0.55 - st.lean * 0.3, 0, 0);
  isl.foreR.rotation.set(0.55 - st.lean * 0.3, 0, 0);

  // The rider's head: turned toward the child and level with the flight, from the parent's world turn.
  rig.root.updateMatrixWorld(true);
  isl.head.parent!.getWorldQuaternion(_qParent);
  _e.set(0, 0, pitch * 0.6, 'XYZ');
  _qWant.setFromEuler(_e);
  _e.set(-0.08 + Math.max(0, -pitch) * 0.3, -Math.PI / 2 - FACE_TOWARD_CHILD, 0, 'YXZ');
  _qPart.setFromEuler(_e);
  _qWant.multiply(_qPart);
  isl.head.quaternion.copy(_qParent.invert().multiply(_qWant));

  // ---- The saddle's ribbon: trails behind, waving faster in the air, lifting on a climb, resting when down.
  const climb = Math.max(-1, Math.min(1, noseRad / 0.35));
  for (let i = 0; i < rig.ribbon.length; i++) {
    const wave = reduced ? 0 : Math.sin(clock * 11 - i * 1.3) * (0.18 + i * 0.08);
    // The ribbon runs back (-x), so a turn about z swings its tail down (+) or up (-). It trails back and a little
    // down along the flight: lower against a climb, higher in a dive, hanging in a hover and draped when down.
    const droop = landed ? 0.9 : -0.05 + climb * 0.3 + hoverBlend * 0.25;
    rig.ribbon[i].rotation.set(wave * 0.25, wave * 0.2, (i === 0 ? droop : droop * 0.35) + wave * 0.55);
  }
  st.posed = true;
}

/**
 * One soft part's reach this frame, as the leaf flick reads it: a disc in the flight's plane, centre `x`, `y` and
 * radius `r` in world units (x along the flight, y up). It is the part's bounding sphere as drawn, ink included,
 * seen from the side, so it covers every pixel the part draws.
 */
export type RideSoftDisc = { x: number; y: number; r: number };

/** How many discs `rideSoftDiscs` fills: both heads, and each wing's arm (mid-wing) and hand (wing tip). */
export const RIDE_SOFT_DISCS = 6;

/** A soft part and its bounding sphere in its own space. */
export type RideSoftPart = { readonly part: Object3D; readonly centre: Vector3; readonly radius: number };

const _box = new Box3(),
  _m = new Box3(),
  _v = new Vector3(),
  _inv = new Matrix4(),
  _rel = new Matrix4();

/** The bounding box, in `space`'s own coordinates, of the meshes under `group` (not under `skip`), as posed now. */
function boxIn(space: Object3D, group: Object3D, skip: readonly Object3D[], out: Box3): Box3 {
  _inv.copy(space.matrixWorld).invert();
  out.makeEmpty();
  const walk = (o: Object3D) => {
    if (skip.includes(o)) return;
    const m = o as Mesh;
    if (m.isMesh) {
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      _rel.multiplyMatrices(_inv, m.matrixWorld);
      out.union(_m.copy(m.geometry.boundingBox!).applyMatrix4(_rel));
    }
    for (const c of o.children) walk(c);
  };
  walk(group);
  return out;
}

/**
 * The sphere round a soft part's meshes, in its own space. A child in `turning` turns about its own origin, so
 * the sphere takes in its meshes at any turn (Tavi's ears): the pivot's distance plus their reach. A child in
 * `skip` is a part of its own (the wrist's hand under the arm).
 */
function softPart(part: Object3D, turning: readonly Object3D[] = [], skip: readonly Object3D[] = []): RideSoftPart {
  part.updateWorldMatrix(true, true);
  boxIn(part, part, [...turning, ...skip], _box);
  const centre = _box.getCenter(new Vector3());
  let radius = _box.getSize(_v).length() / 2;
  for (const t of turning) {
    // Turning's meshes, in turning's space: their farthest corner from its pivot (scale aside, turns keep distance).
    boxIn(t, t, [], _m);
    let reach = 0;
    for (let k = 0; k < 8; k++) {
      _v.set(k & 1 ? _m.max.x : _m.min.x, k & 2 ? _m.max.y : _m.min.y, k & 4 ? _m.max.z : _m.min.z);
      reach = Math.max(reach, _v.length());
    }
    _v.setFromMatrixScale(t.matrix);
    const pivot = t.position.clone();
    radius = Math.max(radius, pivot.distanceTo(centre) + reach * Math.max(_v.x, _v.y, _v.z));
  }
  return { part, centre, radius };
}

/**
 * Fills `out` (`RIDE_SOFT_DISCS` discs, kept from frame to frame) with where the soft parts reach this frame:
 * Tavi's head, the rider's head, then the near wing's arm and hand and the far wing's. It reads the world matrices
 * as last updated, so it runs after the pose, the effects (the hit wobble) and the scene's matrix update; the
 * world does that at the end of each update, and the leaf flick reads it after. It allocates nothing.
 */
export function rideSoftDiscs(rig: RideRig, out: RideSoftDisc[]): RideSoftDisc[] {
  for (let i = 0; i < rig.softs.length; i++) {
    const s = rig.softs[i];
    _v.copy(s.centre).applyMatrix4(s.part.matrixWorld);
    const d = out[i] ?? (out[i] = { x: 0, y: 0, r: 0 });
    d.x = _v.x;
    d.y = _v.y;
    d.r = s.radius * s.part.matrixWorld.getMaxScaleOnAxis();
  }
  out.length = rig.softs.length;
  return out;
}
