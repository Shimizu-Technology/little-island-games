/**
 * PROTOTYPE (p1.21, design round only; never merges). The child's Islander rides a fruit bat.
 *
 * Option A: the bat is Tavi himself, grown big enough to carry the Islander (his face, golden mantle,
 * pink-lined ears and round dark eyes), wearing a woven saddle and blanket in the glider design's colours.
 * Option B: a bigger, plainer fruit bat (dusky, no golden mantle) carries the Islander, and small Tavi still
 * flies alongside through the companion slot.
 *
 * The rig is shaped like `FlightRiderRig` so FlightWorld and the effects slot work with it unchanged:
 * `root` sits on the centre of the touch oval, `gliderMount` is the roll group the hit wobble turns.
 * Sizes are chosen so the solid bodies (the bat's torso and the rider's torso) sit inside the touch oval
 * (semi-axes 0.3 world units); wings, heads, ears, legs and the scarf are the soft edges.
 *
 * Mount space: origin at the oval centre, +x forward along the flight, +y up, +z toward the camera.
 */
import { BufferGeometry, Euler, ExtrudeGeometry, Float32BufferAttribute, Group, Mesh, Quaternion, Shape } from 'three';
import type { IslanderLook } from '../../../../../islander/look';
import { buildIslander, type IslanderMaterials, type IslanderRig } from '../../../../kit3d/islander';
import { ball, box, cone, cyl, merge, outlined, paint, rbox } from '../../../../kit3d/paint';
import type { FlightSceneFrame } from '../frame';
import type { FlightRiderPoseInput, FlightRiderRig, GliderDesign } from '../glider';
import { TAVI_COLOURS } from '../taviLook';
import { rod, tube } from '../pieces';

type P3 = [number, number, number];

/** The bat's colours: Tavi's own (A, never change) or the plainer carrier's (B). */
export type BatColours = {
  wing: string; wingDeep: string; finger: string; body: string; mantle: string; face: string; muzzle: string;
  ear: string; earInner: string; eye: string; nose: string; shine: string; cheek: string | null;
};
export const TAVI_RIDE_COLOURS: BatColours = { ...TAVI_COLOURS };
export const PLAIN_BAT_COLOURS: BatColours = {
  wing: '#574B49',
  wingDeep: '#3A3231',
  finger: '#2B2423',
  body: '#7A675E',
  mantle: '#8C7A6A',
  face: '#6F5D55',
  muzzle: '#857064',
  ear: '#4F423E',
  earInner: '#9C7E78',
  eye: '#1E1816',
  nose: '#7E6660',
  shine: '#E8E8E8',
  cheek: null,
};

/** The rider's scale (the glider's Islander is 0.92) and how much bigger the head is drawn, so the face reads. */
export const RIDE_ISLANDER_SCALE = 0.54;
export const RIDE_HEAD_BOOST = 1.36;

/** The bat's torso: an ellipsoid centred here (mount space), these semi-axes. */
export const BAT_TORSO = { c: [-0.03, -0.14, 0] as P3, r: [0.25, 0.125, 0.16] as P3 };
/** The top of the saddle, where the rider sits. */
const SEAT_Y = BAT_TORSO.c[1] + BAT_TORSO.r[1] + 0.035;
/** Where the rider's hips joint sits (mount space). */
const HIPS_AT: P3 = [-0.075, SEAT_Y + 0.13 * RIDE_ISLANDER_SCALE, 0];
/** Wing roots (shoulders), each side. */
const SHOULDER: P3 = [0.07, -0.085, 0.12];
/** The bat's head pivot (the neck). */
const NECK: P3 = [0.19, -0.1, 0];
/** The bat's head and wings are drawn larger than his torso: both are soft edges. */
const HEAD_SCALE = 1.45;
const WING_SCALE = 1.3;
/** The strap ring on the bat's collar, which the rider's hands hold. */
const STRAP_RING: P3 = [0.19, -0.02, 0];

/** The presentation turn: the bat's back rolled toward the child so both wings read in the side view. */
const PRESENT_ROLL = 0.42;
/** And his nose turned a little toward the child (a 3/4 view), so the wings spread back and forward on screen. */
const PRESENT_YAW = -0.42;
/** The rider rolls less than the bat (balancing), so their face stays side-on. */
const RIDER_ROLL = 0.16;
/** The share of the nose angle the whole ride pitches by (the oval centre stays the pivot). */
const PITCH_SHARE = 0.8;

// ---------------------------------------------------------------------------------------------- Geometry

/** One ellipsoid surface point at x and angle phi around the long axis (0 = top, + toward the camera). */
function torsoPoint(x: number, phi: number, grow: number): P3 {
  const [cx, cy] = BAT_TORSO.c,
    [rx, ry, rz] = BAT_TORSO.r;
  const k = Math.sqrt(Math.max(0, 1 - ((x - cx) / rx) ** 2));
  return [x, cy + ry * k * grow * Math.cos(phi), rz * k * grow * Math.sin(phi)];
}

/** Body, mantle and tucked feet: one merged shape. */
function batBodyGeometry(C: BatColours): BufferGeometry {
  const [cx, cy, cz] = BAT_TORSO.c,
    [rx, ry, rz] = BAT_TORSO.r;
  return merge([
    ball(1, [cx, cy, cz], C.body, 16, [rx, ry, rz]),
    // The mantle over neck and shoulders: Tavi's golden one, a muted one on the plain bat.
    ball(1, [0.1, cy + 0.015, 0], C.mantle, 14, [0.15, 0.115, 0.145]),
    // A fluffy chest tuft below the neck, and soft tufts along the mantle's back edge.
    ball(1, [0.14, cy - 0.05, 0], C.mantle, 10, [0.08, 0.07, 0.1]),
    ...[-1, -0.5, 0, 0.5, 1].map(k => cone(0.035, 0.09, [0.0, cy + 0.06 - Math.abs(k) * 0.03, k * 0.11], C.mantle, 5, [k * 0.5, 0, Math.PI / 2 + 0.5])),
    // Little feet tucked under the tail.
    ball(0.035, [cx - 0.2, cy - 0.06, 0.05], C.wingDeep, 6),
    ball(0.035, [cx - 0.2, cy - 0.06, -0.05], C.wingDeep, 6),
  ]);
}

/** Head, ears, muzzle and face: turned toward the child on its own pivot at the neck. */
function batHeadGeometry(C: BatColours, tavi: boolean): BufferGeometry {
  const parts: BufferGeometry[] = [
    ball(0.115, [0.08, 0.02, 0], C.face, 16, [1.05, 1, 1.05]),
    cone(0.065, 0.12, [0.19, 0.0, 0], C.muzzle, 10, [0, 0, -Math.PI / 2]),
    ball(0.024, [0.25, 0.008, 0], C.nose, 8),
    // Ears: tall, rounded, pink-lined.
    cone(tavi ? 0.06 : 0.045, tavi ? 0.15 : 0.11, [0.04, 0.14, 0.065], C.ear, 8, [0.35, 0, 0.25]),
    cone(tavi ? 0.06 : 0.045, tavi ? 0.15 : 0.11, [0.04, 0.14, -0.065], C.ear, 8, [-0.35, 0, 0.25]),
    cone(tavi ? 0.034 : 0.026, tavi ? 0.09 : 0.07, [0.052, 0.13, 0.092], C.earInner, 6, [0.35, 0, 0.25]),
    // Big round dark eyes with a spot of light, both sides (the camera side reads).
    ball(tavi ? 0.032 : 0.024, [0.15, 0.055, 0.075], C.eye, 10),
    ball(tavi ? 0.032 : 0.024, [0.15, 0.055, -0.075], C.eye, 10),
    ball(tavi ? 0.011 : 0.008, [0.168, 0.07, 0.1], C.shine, 5),
  ];
  if (C.cheek) parts.push(ball(0.022, [0.14, -0.02, 0.085], C.cheek, 6));
  return merge(parts);
}

/** One wing membrane piece as a flat, thin shape: chord along x, span along +z (the near side). */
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
  // Span (shape y) onto +z.
  g.rotateX(Math.PI / 2);
  return paint(g, color);
}

/** The arm part of a wing: shoulder to wrist, with the forearm bone along the leading edge. */
function wingArmGeometry(C: BatColours): BufferGeometry {
  // Pairs after the first point: a control point, then an end point.
  const outline: [number, number][] = [
    [0.1, -0.02],
    [0.2, 0.24], [0.14, 0.5],
    [-0.08, 0.53], [-0.3, 0.47],
    [-0.36, 0.22], [-0.3, -0.02],
    [-0.1, -0.04], [0.1, -0.02],
  ];
  const sheet = membrane(outline, C.wing);
  // The forearm bone along the leading edge (shape y became +z).
  const bone = rod([0.1, 0, 0], [0.14, 0, 0.5], 0.026, C.finger, 6);
  return merge([sheet, bone]);
}

/** The hand part of a wing: wrist to finger tips, scalloped between three fingers. */
function wingHandGeometry(C: BatColours): BufferGeometry {
  const outline: [number, number][] = [
    [0.0, 0.0],
    [0.04, 0.3], [-0.06, 0.62],
    [-0.12, 0.5], [-0.24, 0.52],
    [-0.26, 0.36], [-0.42, 0.3],
    [-0.36, 0.16], [-0.44, 0.0],
    [-0.2, -0.04], [0.0, 0.0],
  ];
  const sheet = membrane(outline, C.wing);
  // Three finger bones, a shade darker, and a little thumb claw at the wrist.
  const bones = [rod([0, 0, 0], [-0.06, 0, 0.62], 0.016, C.finger, 5), rod([0, 0, 0], [-0.24, 0, 0.52], 0.014, C.finger, 5), rod([0, 0, 0], [-0.42, 0, 0.3], 0.013, C.finger, 5)];
  const thumb = cone(0.018, 0.06, [0.03, 0.03, 0.0], C.finger, 5, [0, 0, -0.6]);
  return merge([sheet, ...bones, thumb]);
}

/**
 * The woven saddle and blanket in a glider design's colours: a two-tone check over the bat's back, a
 * striped hem in the two band colours, straw binding along the hem, a stitched seat pad, tassels, and the
 * woven collar with its strap ring. Every piece lies on the bat's torso, so it adds nothing to the oval.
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
  const g = new BufferGeometry();
  const colorOf = (i: number, j: number) => (j >= nv - 1 ? (i % 2 ? d.bandA : d.bandB) : j === nv - 2 ? d.bandB : (i + j) % 2 ? d.weaveLight : d.weaveDeep);
  const push = (p: P3, c: string) => {
    pos.push(p[0], p[1], p[2]);
    const k = parseInt(c.slice(1), 16);
    col.push(((k >> 16) & 255) / 255, ((k >> 8) & 255) / 255, (k & 255) / 255);
  };
  for (const side of [1, -1]) {
    for (let i = 0; i < nu; i++) {
      for (let j = 0; j < nv; j++) {
        const xa = x0 + ((x1 - x0) * i) / nu,
          xb = x0 + ((x1 - x0) * (i + 1)) / nu;
        const pa = (side * phiMax * j) / nv,
          pb = (side * phiMax * (j + 1)) / nv;
        const c = colorOf(i, j);
        const a = torsoPoint(xa, pa, 1.07),
          b = torsoPoint(xb, pa, 1.07),
          e = torsoPoint(xb, pb, 1.07),
          f = torsoPoint(xa, pb, 1.07);
        // Outward faces: wind so the normal points away from the torso on both sides.
        const quad = side > 0 ? [a, e, b, a, f, e] : [a, b, e, a, e, f];
        for (const p of quad) push(p, c);
      }
    }
  }
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  parts.push(g);
  // Straw binding along the hem and the front and back edges.
  for (const side of [1, -1]) {
    const hem: P3[] = [];
    for (let i = 0; i <= nu; i++) hem.push(torsoPoint(x0 + ((x1 - x0) * i) / nu, side * phiMax, 1.1));
    parts.push(tube(hem, 0.012, d.edge, 5));
    for (const x of [x0, x1]) {
      const edge: P3[] = [];
      for (let j = 0; j <= nv; j++) edge.push(torsoPoint(x, (side * phiMax * j) / nv, 1.1));
      parts.push(tube(edge, 0.011, d.edge, 5));
    }
    // Two tassels hanging from the hem corners.
    for (const x of [x0 + 0.02, x1 - 0.02]) {
      const p = torsoPoint(x, side * phiMax, 1.1);
      parts.push(cone(0.016, 0.06, [p[0], p[1] - 0.035, p[2]], d.bandA, 5, [Math.PI, 0, 0]));
    }
  }
  // The seat pad on top, stitched in the strut colour.
  const top = torsoPoint(-0.06, 0, 1.0);
  parts.push(rbox(0.18, 0.035, 0.17, [top[0], top[1] + 0.015, 0], d.weaveDeep, 0.015));
  parts.push(box(0.19, 0.006, 0.005, [top[0], top[1] + 0.034, 0.06], d.strut), box(0.19, 0.006, 0.005, [top[0], top[1] + 0.034, -0.06], d.strut));
  // A woven roll behind the rider (striped in the band colours) and a little horn in front: they show above the bat's back.
  const back = torsoPoint(-0.17, 0, 1.0);
  for (let k = 0; k < 5; k++) {
    const z = -0.1 + k * 0.05;
    parts.push(cyl(0.045, 0.045, 0.05, [back[0], back[1] + 0.05, z], k % 2 ? d.bandA : d.bandB, 10, [Math.PI / 2, 0, 0]));
  }
  parts.push(ball(0.046, [back[0], back[1] + 0.05, 0.13], d.edge, 8), ball(0.046, [back[0], back[1] + 0.05, -0.13], d.edge, 8));
  const front = torsoPoint(0.06, 0, 1.0);
  parts.push(cyl(0.022, 0.03, 0.07, [front[0], front[1] + 0.04, 0], d.bar, 8), ball(0.03, [front[0], front[1] + 0.08, 0], d.bandA, 8));
  // The blanket's back corner hangs past the bat's rump, with a tassel, where no wing covers it.
  for (const side of [1, -1]) {
    const p0 = torsoPoint(-0.2, side * 0.9, 1.1);
    parts.push(rbox(0.09, 0.12, 0.012, [p0[0] - 0.03, p0[1] - 0.05, p0[2]], d.bandA, 0.004, [side * 0.5, 0, 0.35]));
    parts.push(rbox(0.09, 0.03, 0.014, [p0[0] - 0.05, p0[1] - 0.11, p0[2]], d.bandB, 0.004, [side * 0.5, 0, 0.35]));
    parts.push(cone(0.02, 0.07, [p0[0] - 0.08, p0[1] - 0.17, p0[2]], d.edge, 5, [Math.PI, 0, 0]));
  }
  // The woven collar round the bat's neck and the strap ring the rider holds.
  const collar: P3[] = [];
  for (let k = 0; k <= 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    collar.push([0.15 + Math.sin(a) * 0.012, -0.1 + Math.cos(a) * 0.1, Math.sin(a) * 0.115]);
  }
  parts.push(tube(collar, 0.016, d.bar, 5));
  parts.push(ball(0.02, STRAP_RING, d.bandA, 6));
  return merge(parts);
}

/** The scarf's tail: one short ribbon piece; three of them hang one from another and wave. */
function scarfPieceGeometry(color: string, light: string): BufferGeometry {
  return merge([box(0.07, 0.014, 0.115, [0, 0, 0.055], color), box(0.072, 0.016, 0.02, [0, 0, 0.1], light)]);
}

// ---------------------------------------------------------------------------------------------- Rig

export type BatRideRig = FlightRiderRig & {
  readonly kind: 'A' | 'B';
  readonly present: Group;
  readonly batBody: Group;
  readonly head: Group;
  readonly nearShoulder: Group;
  readonly nearWrist: Group;
  readonly farShoulder: Group;
  readonly farWrist: Group;
  readonly riderSeat: Group;
  readonly scarf: readonly Group[];
  readonly state: RideState;
};

/** What the pose carries from frame to frame, so every stroke starts from where the wings are. */
type RideState = {
  wing: number;
  fold: number;
  lastSince: number;
  strokeFrom: number;
  strokeFold: number;
  lean: number;
  hitClock: number;
  lastHit: number;
  landedClock: number;
  scarfLag: number[];
  lastClock: number;
};

export function buildBatRide(kind: 'A' | 'B', look: IslanderLook, materials: IslanderMaterials, design: GliderDesign): BatRideRig {
  const C = kind === 'A' ? TAVI_RIDE_COLOURS : PLAIN_BAT_COLOURS;
  const root = new Group();
  root.name = `flight-ride-${kind}`;
  // Pitch about the oval centre (the effects slot adds its rock to root.rotation.z).
  const bodyPivot = new Group();
  root.add(bodyPivot);
  // The roll group the hit wobble turns (FlightRiderRig.gliderMount).
  const gliderMount = new Group();
  bodyPivot.add(gliderMount);
  const present = new Group();
  gliderMount.add(present);
  const batBody = new Group();
  present.add(batBody);
  const owned: BufferGeometry[] = [];
  const add = (parent: Group, g: BufferGeometry, ink = 0.012) => {
    outlined(parent, g, materials, ink);
  };
  add(batBody, batBodyGeometry(C));

  const head = new Group();
  head.position.set(...NECK);
  head.scale.setScalar(HEAD_SCALE);
  present.add(head);
  add(head, batHeadGeometry(C, kind === 'A'));

  const saddleHolder = new Group();
  present.add(saddleHolder);
  add(saddleHolder, saddleGeometry(design), 0.008);

  const arm = wingArmGeometry(C),
    hand = wingHandGeometry(C);
  const wing = (side: 1 | -1) => {
    const shoulder = new Group();
    shoulder.position.set(SHOULDER[0], SHOULDER[1], side * SHOULDER[2]);
    shoulder.scale.setScalar(WING_SCALE);
    const spanFlip = new Group();
    if (side < 0) spanFlip.rotation.x = Math.PI;
    shoulder.add(spanFlip);
    const armPart = new Group();
    spanFlip.add(armPart);
    add(armPart, side > 0 ? arm : arm.clone(), 0.01);
    const wrist = new Group();
    wrist.position.set(0.14, 0, 0.5);
    armPart.add(wrist);
    add(wrist, side > 0 ? hand : hand.clone(), 0.009);
    present.add(shoulder);
    return { shoulder, spanFlip, wrist };
  };
  const near = wing(1),
    far = wing(-1);

  // The rider: their own Islander, seated astride, rolled a little less than the bat.
  const riderSeat = new Group();
  riderSeat.position.set(...HIPS_AT);
  gliderMount.add(riderSeat);
  const islander = buildIslander(look, { face: true, materials });
  islander.shadow.visible = false;
  islander.root.scale.setScalar(RIDE_ISLANDER_SCALE);
  islander.head.scale.setScalar(1.16 * RIDE_HEAD_BOOST);
  riderSeat.add(islander.root);

  // A woven scarf in the saddle's colours, tied at the neck, its tail trailing behind.
  const scarfKnot = new Group();
  islander.spine.add(scarfKnot);
  scarfKnot.position.set(0, 0.44, 0.1);
  const scarf: Group[] = [];
  let parent: Group = scarfKnot;
  for (let i = 0; i < 3; i++) {
    const piece = new Group();
    if (i > 0) piece.position.set(0, 0, 0.11);
    parent.add(piece);
    add(piece, scarfPieceGeometry(design.bandA, design.bandB), 0.008);
    scarf.push(piece);
    parent = piece;
  }
  add(scarfKnot, ball(0.05, [0, 0, -0.02], design.bandA, 8, [1.25, 0.6, 1.1]), 0.008);

  root.traverse(o => {
    const m = o as Mesh;
    if (m.isMesh && !owned.includes(m.geometry)) owned.push(m.geometry);
  });
  const islanderGeos = new Set<BufferGeometry>();
  islander.root.traverse(o => {
    const m = o as Mesh;
    if (m.isMesh) islanderGeos.add(m.geometry);
  });

  const rig: BatRideRig = {
    kind,
    root,
    bodyPivot,
    gliderPivot: present,
    islander: islander as IslanderRig,
    gliderMount,
    gliderDesign: design,
    present,
    batBody,
    head,
    nearShoulder: near.shoulder,
    nearWrist: near.wrist,
    farShoulder: far.shoulder,
    farWrist: far.wrist,
    riderSeat,
    scarf,
    state: { wing: 0.15, fold: 0, lastSince: 1e9, strokeFrom: 0.15, strokeFold: 0, lean: 0.4, hitClock: -1e9, lastHit: Number.NaN, landedClock: -1e9, scarfLag: [0, 0, 0], lastClock: 0 },
    setGliderDesign(next: GliderDesign) {
      // Only the saddle and the scarf change: the bat's own colours never do.
      for (const m of [...saddleHolder.children] as Mesh[]) {
        saddleHolder.remove(m);
        m.geometry.dispose();
      }
      add(saddleHolder, saddleGeometry(next), 0.008);
      rig.gliderDesign = next;
    },
    dispose() {
      root.traverse(o => {
        const m = o as Mesh;
        if (m.isMesh && !islanderGeos.has(m.geometry)) m.geometry.dispose();
      });
      islander.dispose();
    },
  };
  poseBatRide(rig, { worldX: 0, worldY: 0, secondsSinceLift: 1, hovering: true, clock: 0, reducedMotion: false }, null, 0);
  return rig;
}

// ---------------------------------------------------------------------------------------------- Pose

const clamp01 = (u: number) => Math.max(0, Math.min(1, u));
const smooth = (u: number) => {
  const v = clamp01(u);
  return v * v * (3 - 2 * v);
};
const easeOut = (u: number) => 1 - (1 - clamp01(u)) ** 3;
const easeIn = (u: number) => clamp01(u) ** 2;
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;

/** Wing angles (radians, + raises the tip) through one stroke, `t` seconds after a tap. */
const GLIDE = 0.2;
const DOWN = -0.62;
const UP = 0.62;
/** One strong downbeat right on the tap, a folded recovery, then wings out into the glide. */
export function strokeAt(t: number, from: number): { wing: number; fold: number } {
  if (t < 0.11) return { wing: lerp(from, DOWN, easeOut(t / 0.11)), fold: lerp(0, -0.12, easeOut(t / 0.11)) };
  if (t < 0.27) {
    const u = (t - 0.11) / 0.16;
    return { wing: lerp(DOWN, UP, smooth(u)), fold: lerp(-0.12, 0.85, Math.sin(u * Math.PI * 0.5)) };
  }
  if (t < 0.5) {
    const u = (t - 0.27) / 0.23;
    return { wing: lerp(UP, GLIDE, easeOut(u)), fold: lerp(0.85, 0, smooth(u)) };
  }
  return { wing: GLIDE, fold: 0 };
}

const _q = new Quaternion(),
  _qp = new Quaternion(),
  _e = new Euler(0, 0, 0, 'XYZ');

/** The face's turn from the flight direction toward the child (radians). */
const FACE_TOWARD_CHILD = (58 * Math.PI) / 180;
/** The bat's own face turns this much toward the child. */
const BAT_FACE_TOWARD_CHILD = 0.35;

/**
 * Pose the ride for one frame from the engine's own view: a downbeat on each tap, the glide with a
 * rippling wing tip while falling, the pitch of the climb and the fall, the rider leaning into the lift
 * and settling, a wobble on a hit, and a flutter down and a landing when the hearts are gone.
 */
export function poseBatRide(rig: BatRideRig, input: FlightRiderPoseInput, frame: FlightSceneFrame | null, step: number): void {
  const st = rig.state;
  const reduced = input.reducedMotion;
  const clock = input.clock;
  if (clock < st.lastClock) {
    st.hitClock = -1e9;
    st.landedClock = -1e9;
    st.lastHit = Number.NaN;
  }
  st.lastClock = clock;
  rig.root.visible = input.visible ?? true;
  const hoverBlend = input.hoverBlend ?? (input.hovering ? 1 : 0);
  const flying = 1 - hoverBlend;
  const noseRad = ((input.noseDeg ?? 0) * Math.PI) / 180;
  const phase = (frame as (FlightSceneFrame & { protoPhase?: string }) | null)?.protoPhase ?? 'fly';
  const landing = phase === 'landing';
  const landed = phase === 'over' || phase === 'stopped' || (phase === 'cleared' && false);

  // A new hit starts the hit reaction (the effects slot rocks the whole ride too).
  const hit = frame?.effects?.hit ?? null;
  if (hit && hit.clock !== st.lastHit) {
    st.lastHit = hit.clock;
    st.hitClock = hit.clock;
  }
  const hitAge = clock - st.hitClock;
  const hitting = !reduced && hitAge >= 0 && hitAge < 0.7;
  if (landed && st.landedClock < 0) st.landedClock = clock;
  if (!landed) st.landedClock = -1e9;

  // ---- Wings
  const t = input.secondsSinceLift;
  if (t < st.lastSince) {
    // A new tap: the stroke starts from wherever the wings are now.
    st.strokeFrom = st.wing;
    st.strokeFold = st.fold;
  }
  st.lastSince = t;
  let wing: number, fold: number, ripple: number;
  if (reduced) {
    wing = GLIDE + 0.06;
    fold = 0;
    ripple = 0;
  } else if (landed) {
    // Down on the leaves: wings folded along the body, a slow breath.
    const u = smooth((clock - st.landedClock) / 0.5);
    wing = lerp(st.wing, 0.32, u);
    fold = lerp(st.fold, 1.55, u);
    ripple = Math.sin(clock * 2.2) * 0.03;
  } else if (landing) {
    // A soft flutter down: quick small beats held high, like a parachute.
    wing = 0.42 + Math.sin(clock * Math.PI * 2 * 4.2) * 0.32;
    fold = 0.15 + Math.sin(clock * Math.PI * 2 * 4.2 - 1.2) * 0.2;
    ripple = Math.sin(clock * 21) * 0.06;
  } else {
    const s = strokeAt(t, st.strokeFrom);
    // Blend in the stroke's own fold from where it was.
    const foldIn = t < 0.11 ? lerp(st.strokeFold, s.fold, easeOut(t / 0.11)) : s.fold;
    // Falling: the faster the fall, the more the wing tips ripple and the wings sweep back a touch.
    const fall = clamp01(-noseRad / 0.52);
    const glideWing = s.wing - fall * 0.08 + Math.sin(clock * 1.7) * 0.03;
    const glideFold = foldIn + fall * 0.18;
    // Hovering (before the first tap, after a hit): gentle beats in place.
    const hoverWing = 0.3 + Math.sin(clock * Math.PI * 2 * 2.1) * 0.45;
    const hoverFold = 0.2 + Math.sin(clock * Math.PI * 2 * 2.1 - 1.3) * 0.3;
    wing = lerp(hoverWing, glideWing, flying);
    fold = lerp(hoverFold, glideFold, flying);
    ripple = (0.04 + 0.07 * fall) * Math.sin(clock * 17) * flying * smooth((t - 0.45) / 0.2);
    if (hitting) {
      // A startled flap: the wings flick up and shiver as the ride rocks.
      const k = Math.exp(-hitAge * 4) * (1 - hitAge / 0.7);
      wing += Math.sin(hitAge * 26) * 0.35 * k + 0.25 * k;
      fold += 0.3 * k;
    }
  }
  st.wing = wing;
  st.fold = fold;
  // Near wing: rotation.x < 0 raises the tip (span along +z). Far wing sits on a half turn, so the same sign raises it.
  // The near wing (toward the child) beats down less far, so it never hangs like a cape over the ride.
  const low = Math.max(0, 0.15 - wing);
  const nearWing = wing >= 0.15 ? wing : 0.15 - low * 0.3;
  const nearFold = fold + low * 0.7;
  rig.nearShoulder.rotation.set(-nearWing, 0.08 + nearFold * 0.35, 0);
  rig.farShoulder.rotation.set(wing, -0.08 - fold * 0.35, 0);
  // The hand part folds back and down, and its tip ripples.
  rig.nearWrist.rotation.set(-0.18 * nearFold + ripple, nearFold * 0.9, 0);
  rig.farWrist.rotation.set(-0.18 * fold + ripple * 0.8 - Math.max(0, -wing) * 0.25, fold * 0.9, 0);

  // ---- Body: the whole ride pitches with the climb and the fall, a heave against each beat.
  const hoverBob = reduced ? 0 : Math.sin(clock * 4.2) * 0.06 * hoverBlend;
  let pitch = noseRad * PITCH_SHARE;
  let lift = hoverBob;
  if (!reduced && !landed && !landing && flying > 0) lift += (t < 0.11 ? -0.025 * easeOut(t / 0.11) : -0.025 * (1 - smooth((t - 0.11) / 0.25))) * flying;
  if (landing) pitch = lerp(pitch, 0.12, 0.7);
  if (landed) pitch = lerp(noseRad * PITCH_SHARE, 0.05, smooth((clock - st.landedClock) / 0.4));
  rig.root.position.set(input.worldX, input.worldY + lift, 0);
  rig.root.rotation.set(0, 0, 0);
  rig.bodyPivot.rotation.set(0, 0, pitch);
  rig.gliderMount.rotation.set(0, 0, 0);
  rig.present.rotation.set(PRESENT_ROLL, PRESENT_YAW, 0, 'YXZ');
  // The bat's head looks into the flight, turned toward the child, chin up a little in a dive.
  rig.head.rotation.set(0, -BAT_FACE_TOWARD_CHILD, -pitch * 0.35 + (landed ? 0.15 : 0));

  // ---- Rider: astride the saddle, leaning in on a lift and settling in the glide.
  const isl = rig.islander;
  rig.riderSeat.rotation.set(RIDER_ROLL, 0, 0);
  const kick = landed || landing || reduced ? 0 : (t < 0.08 ? easeOut(t / 0.08) : Math.exp(-(t - 0.08) * 3.4)) * flying;
  const wantLean = landed ? 0.12 : landing ? 0.6 : 0.5 + 0.32 * kick + Math.max(0, -noseRad) * 0.25 - Math.max(0, noseRad) * 0.15;
  st.lean += (wantLean - st.lean) * (1 - Math.exp(-Math.max(step, 1 / 120) / 0.05));
  if (step === 0) st.lean = wantLean;
  const sway = hitting ? Math.sin(hitAge * 18) * 0.22 * Math.exp(-hitAge * 4) : 0;
  isl.root.position.set(0, -0.78 * RIDE_ISLANDER_SCALE + (kick * 0.012), 0);
  isl.root.rotation.set(0, -Math.PI / 2, 0);
  isl.body.position.set(0, 0, 0);
  isl.body.rotation.set(0, 0, 0);
  isl.hips.position.set(0, 0.78, 0);
  isl.hips.rotation.set(-0.12, 0, sway * 0.5);
  isl.spine.rotation.set(-st.lean, 0, sway);
  // Straddling: thighs forward and out round the bat's back, shins down along the blanket.
  isl.thighL.rotation.set(1.05, 0, -0.78);
  isl.thighR.rotation.set(1.05, 0, 0.78);
  // Heels in on a lift, as a rider urges the bat up; they swing back out in the glide.
  const kneeKick = kick * 0.35;
  isl.shinL.rotation.set(-1.25 - kneeKick, 0, 0.15);
  isl.shinR.rotation.set(-1.25 - kneeKick, 0, -0.15);
  // Arms forward and down to the strap ring on the collar.
  const reach = 0.95 + st.lean * 0.55;
  isl.armL.rotation.set(reach, 0, -0.32);
  isl.armR.rotation.set(reach, 0, 0.32);
  isl.foreL.rotation.set(0.55 - st.lean * 0.3, 0, 0);
  isl.foreR.rotation.set(0.55 - st.lean * 0.3, 0, 0);
  if (landed) {
    // Down safe: one hand up in a little wave.
    const w = Math.sin((clock - st.landedClock) * 7) * 0.25;
    isl.armR.rotation.set(-2.5, 0, 0.5 + w);
    isl.foreR.rotation.set(-0.4, 0, 0);
  }

  // Head: turned toward the child, level with the flight, every frame from the parent's world turn.
  rig.root.updateMatrixWorld(true);
  isl.head.parent!.getWorldQuaternion(_qp);
  _e.set(0, 0, pitch * 0.6, 'XYZ');
  _q.setFromEuler(_e);
  _e.set(-0.08 + Math.max(0, -pitch) * 0.3, -Math.PI / 2 - FACE_TOWARD_CHILD, 0, 'YXZ');
  _q.multiply(new Quaternion().setFromEuler(_e));
  isl.head.quaternion.copy(_qp.invert().multiply(_q));

  // ---- Scarf: trails behind, waving faster the faster the air goes by; lifts on a climb.
  const speedWave = reduced ? 0 : 1;
  const climb = Math.max(-1, Math.min(1, noseRad / 0.35));
  for (let i = 0; i < rig.scarf.length; i++) {
    const wave = Math.sin(clock * 11 - i * 1.3) * (0.22 + i * 0.1) * speedWave;
    const droop = landed ? 0.9 : 0.1 - climb * 0.25 + hoverBlend * 0.2;
    rig.scarf[i].rotation.set(i === 0 ? 0.35 + st.lean * 0.6 + droop : droop * 0.4 + wave, i === 0 ? -0.2 : wave * 0.4, 0);
  }
}
