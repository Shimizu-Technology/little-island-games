import { BufferGeometry, Color, Euler, Float32BufferAttribute, Group, Mesh, Quaternion } from 'three';
import type { IslanderLook } from '../../../../islander/look';
import type { OutfitId } from '../../../progress';
import { buildIslander, type IslanderMaterials, type IslanderRig } from '../../../kit3d/islander';
import { merge, outlined } from '../../../kit3d/paint';
import { FLIGHT_GLIDERS } from './gliders';
import { rod, tube } from './pieces';
import { flightNoseAngleRad, ISLANDER_OVAL_H, ISLANDER_OVAL_W, WORLD_H } from './view';

/** Scale of the kit3d Islander hanging under the glider: large enough that the face reads on a small phone. */
export const FLIGHT_ISLANDER_SCALE = 0.92;

/** Touch oval semi-axes in 3D world units (0.03 H each). */
export const TOUCH_OVAL_RX = ISLANDER_OVAL_W * 0.5 * WORLD_H;
export const TOUCH_OVAL_RY = ISLANDER_OVAL_H * 0.5 * WORLD_H;

/**
 * Glider design data, so p2.09 can swap unlocked designs without touching the Islander rig or the pose.
 */
export type GliderDesignId = OutfitId;

export type GliderDesign = {
  readonly id: GliderDesignId;
  readonly name: string;
  /** Its name as a woven saddle for Tavi (amendment 2), shown once the closet says "Saddles" (step 2). */
  readonly saddle: string;
  /** Two leaf greens woven in a check, and the underside. */
  readonly weaveLight: string;
  readonly weaveDeep: string;
  readonly underside: string;
  /** The woven band near nose and tail: two alternating colours. */
  readonly bandA: string;
  readonly bandB: string;
  /** Straw binding along both edges, the midrib, the two struts and the grip bar. */
  readonly edge: string;
  readonly midrib: string;
  readonly strut: string;
  readonly bar: string;
  /** Optional custom geometry for p2.09's designs (same mount, grip bar at GLIDER_GRIP). */
  readonly buildGeometry?: (design: GliderDesign) => BufferGeometry;
};

/** Default woven pandanus leaf glider (p2.03): the one Island friend opens. */
export const DEFAULT_GLIDER_DESIGN: GliderDesign = FLIGHT_GLIDERS.island;

/** The four designs (gliders.ts), one for each saved outfit. */
export const GLIDER_DESIGNS: Partial<Record<GliderDesignId, GliderDesign>> = FLIGHT_GLIDERS;

export function gliderDesignFor(id: GliderDesignId): GliderDesign {
  return GLIDER_DESIGNS[id] ?? DEFAULT_GLIDER_DESIGN;
}

/** Grip bar centre in glider mount space; the Islander's hands reach it. */
export const GLIDER_GRIP: readonly [number, number, number] = [0.04, -0.17, 0];

type P3 = [number, number, number];

/**
 * One arched woven leaf: a two-green check weave with a coral and gold band near nose and tail,
 * straw binding along both edges, a midrib on top, two struts and a grip bar underneath.
 * Origin at the mount; forward +x, up +y, camera side +z. Every vertex stays above the touch oval.
 */
export function buildWovenLeafGliderGeometry(design: GliderDesign = DEFAULT_GLIDER_DESIGN): BufferGeometry {
  const nu = 14;
  const nv = 4;
  // Leaf outline: widest just behind the middle, tapering to a point at both ends.
  const W = (u: number) => Math.pow(Math.max(0, 1 - Math.abs(u) ** 2.2), 0.62) * (1 - 0.18 * u);
  // Arched ridge along the leaf, with a gentle lift at the tail.
  const ridge = (u: number) => 0.02 + 0.3 * Math.pow(Math.max(0, 1 - u * u), 0.8) + 0.12 * Math.max(0, -u - 0.45);
  const at = (u: number, v: number, side: number): P3 => {
    const w = W(u);
    const s = (v * Math.PI) / 2;
    return [u * 1.02 + 0.02, ridge(u) - (1 - Math.cos(s)) * 0.32 * Math.min(1, w * 1.15), side * Math.sin(s) * 0.66 * w];
  };

  const pos: number[] = [];
  const col: number[] = [];
  const c = new Color();
  const tri = (a: P3, b: P3, d: P3, color: string) => {
    c.set(color);
    for (const p of [a, b, d]) {
      pos.push(p[0], p[1], p[2]);
      col.push(c.r, c.g, c.b);
    }
  };
  const quad = (a: P3, b: P3, cc: P3, d: P3, color: string) => {
    tri(a, b, cc, color);
    tri(a, cc, d, color);
  };
  const under = (p: P3): P3 => [p[0], p[1] - 0.045, p[2]];
  for (const side of [1, -1]) {
    for (let i = 0; i < nu; i++) {
      for (let j = 0; j < nv; j++) {
        const u0 = -1 + (2 * i) / nu;
        const u1 = -1 + (2 * (i + 1)) / nu;
        const v0 = j / nv;
        const v1 = (j + 1) / nv;
        let color = (i + j) % 2 ? design.weaveLight : design.weaveDeep;
        if (i === nu - 3) color = j % 2 ? design.bandA : design.bandB;
        if (i === 3) color = j % 2 ? design.bandB : design.bandA;
        const a = at(u0, v1, side);
        const b = at(u1, v1, side);
        const cc = at(u1, v0, side);
        const d = at(u0, v0, side);
        if (side > 0) {
          quad(a, b, cc, d, color);
          quad(under(d), under(cc), under(b), under(a), design.underside);
        } else {
          quad(d, cc, b, a, color);
          quad(under(a), under(b), under(cc), under(d), design.underside);
        }
      }
    }
  }
  const sheet = new BufferGeometry();
  sheet.setAttribute('position', new Float32BufferAttribute(pos, 3));
  sheet.setAttribute('color', new Float32BufferAttribute(col, 3));
  sheet.computeVertexNormals();

  const parts: BufferGeometry[] = [sheet];
  const line = (v: number, side: number): P3[] => {
    const pts: P3[] = [];
    for (let i = 0; i <= nu; i++) pts.push(at(-1 + (2 * i) / nu, v, side));
    return pts;
  };
  // Straw binding along both edges and the midrib along the ridge.
  parts.push(tube(line(1, 1), 0.036, design.edge, 6), tube(line(1, -1), 0.036, design.edge, 6));
  parts.push(tube(line(0, 1).map(p => [p[0], p[1] + 0.012, p[2]] as P3), 0.028, design.midrib, 5));
  // Two struts from under the leaf down to the grip bar, and the bar itself.
  const [bx, by] = GLIDER_GRIP;
  for (const s of [1, -1]) parts.push(rod([0.04, 0.02, s * 0.5], [bx, by, s * 0.27], 0.02, design.strut, 6));
  parts.push(rod([bx, by, -0.3], [bx, by, 0.3], 0.027, design.bar, 7));
  return merge(parts);
}

/** Build a glider mesh group (lit + cartoon ink outline) and return a disposer for its own geometry. */
export function buildGlider(design: GliderDesign, materials: IslanderMaterials): { group: Group; dispose(): void } {
  const group = new Group();
  const geo = design.buildGeometry ? design.buildGeometry(design) : buildWovenLeafGliderGeometry(design);
  outlined(group, geo, materials, 0.012);
  const owned: BufferGeometry[] = [];
  group.traverse(o => {
    const m = o as Mesh;
    if (m.isMesh) owned.push(m.geometry);
  });
  return {
    group,
    dispose() {
      for (const g of owned) g.dispose();
      owned.length = 0;
    },
  };
}

export type FlightRiderRig = {
  /** Placed at the centre of the touch oval (never rotated). */
  readonly root: Group;
  /** Turns the hanging Islander by part of the nose angle about the oval centre. */
  readonly bodyPivot: Group;
  /** Sits on the grip bar and turns the glider by the full nose angle about it. */
  readonly gliderPivot: Group;
  /** The child's own kit3d Islander rig (face: true). */
  readonly islander: IslanderRig;
  /** Mount point for the glider so p2.09 can swap designs without touching the Islander rig. */
  readonly gliderMount: Group;
  gliderDesign: GliderDesign;
  /** Swap the glider (frees the previous glider geometry, leaves the Islander untouched). */
  setGliderDesign(design: GliderDesign): void;
  /** Free the Islander rig and current glider geometry (never the shared scene materials). */
  dispose(): void;
};

/** Local mount point of the glider inside `FlightRiderRig.root`, above the tallest hats. */
export const GLIDER_MOUNT_POS: readonly [number, number, number] = [0.055, 0.66, 0];

/** Islander placement under the glider (rig space), at FLIGHT_ISLANDER_SCALE. */
const ISLANDER_POS: readonly [number, number] = [-0.873, -0.467];

/** Build the hero: the child's saved Islander hanging under their woven leaf glider. */
export function buildFlightRider(look: IslanderLook, materials: IslanderMaterials, design: GliderDesign = DEFAULT_GLIDER_DESIGN): FlightRiderRig {
  const root = new Group();
  root.name = 'flight-rider';

  const bodyPivot = new Group();
  const gliderPivot = new Group();
  root.add(bodyPivot, gliderPivot);

  const islander = buildIslander(look, { face: true, materials });
  islander.shadow.visible = false;
  islander.root.scale.setScalar(FLIGHT_ISLANDER_SCALE);
  bodyPivot.add(islander.root);

  // The glider hangs from the grip bar: the mount sits at -GLIDER_GRIP inside the pivot on the bar.
  const gliderMount = new Group();
  gliderMount.position.set(-GLIDER_GRIP[0], -GLIDER_GRIP[1], -GLIDER_GRIP[2]);
  gliderPivot.add(gliderMount);

  let activeGlider = buildGlider(design, materials);
  gliderMount.add(activeGlider.group);

  const rig: FlightRiderRig = {
    root,
    bodyPivot,
    gliderPivot,
    islander,
    gliderMount,
    gliderDesign: design,
    setGliderDesign(nextDesign: GliderDesign) {
      gliderMount.remove(activeGlider.group);
      activeGlider.dispose();
      activeGlider = buildGlider(nextDesign, materials);
      gliderMount.add(activeGlider.group);
      rig.gliderDesign = nextDesign;
    },
    dispose() {
      gliderMount.remove(activeGlider.group);
      activeGlider.dispose();
      islander.dispose();
    },
  };

  poseFlightRider(rig, { worldX: 0, worldY: 0, secondsSinceLift: 0, hovering: true, clock: 0, reducedMotion: false });
  return rig;
}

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

const _qPivot = new Quaternion();
const _qRoot = new Quaternion();
const _qBody = new Quaternion();
const _qSpine = new Quaternion();
const _qParent = new Quaternion();
const _qDesired = new Quaternion();
const _qPart = new Quaternion();
const _eScratch = new Euler(0, 0, 0, 'XYZ');

// 30° off the camera axis toward forward: a warm 3/4 view with both eyes clear of every hat and hairstyle.
const FACE_YAW_FROM_CAMERA = (30 * Math.PI) / 180;
const DESIRED_HEAD_YAW = -Math.PI + FACE_YAW_FROM_CAMERA;
const BODY_PITCH_X = -1.16;
const SPINE_ARCH_X = 0.1;
/**
 * The body hangs from the grip bar, so it turns by only this share of the nose angle while the glider
 * turns fully about the bar. It keeps the drawn torso over the counted oval in a lift and a dive.
 */
export const BODY_PITCH_SHARE = 0.45;

/** Hover bob amplitude in world units. */
export const HOVER_BOB = 0.07;

/**
 * Pose the Islander hanging stretched out under the glider: torso over the touch oval, arms up to the
 * grip bar, legs trailing behind, head turned toward the child so both eyes stay clear in every pose.
 */
export function poseFlightRider(rig: FlightRiderRig, input: FlightRiderPoseInput): void {
  const { islander, root } = rig;
  root.visible = input.visible ?? true;

  const pitchRad = input.noseDeg !== undefined
    ? (input.noseDeg * Math.PI) / 180
    : flightNoseAngleRad(input.secondsSinceLift, input.hovering, input.fromAngleDeg ?? 0);
  const hoverBlend = input.hoverBlend ?? (input.hovering ? 1 : 0);
  const hoverBob = input.reducedMotion ? 0 : Math.sin(input.clock * 4.2) * HOVER_BOB * hoverBlend;

  root.position.set(input.worldX, input.worldY + hoverBob, 0);
  root.rotation.set(0, 0, 0);

  // Body turns by part of the pitch about the oval centre; the glider turns fully about the grip bar,
  // which stays in the Islander's hands.
  const bodyPitch = pitchRad * BODY_PITCH_SHARE;
  rig.bodyPivot.rotation.set(0, 0, bodyPitch);
  const gx = GLIDER_MOUNT_POS[0] + GLIDER_GRIP[0];
  const gy = GLIDER_MOUNT_POS[1] + GLIDER_GRIP[1];
  const cb = Math.cos(bodyPitch);
  const sb = Math.sin(bodyPitch);
  rig.gliderPivot.position.set(gx * cb - gy * sb, gx * sb + gy * cb, 0);
  rig.gliderPivot.rotation.set(0, 0, pitchRad);

  const flying = 1 - hoverBlend;
  const tLift = Math.max(0, input.secondsSinceLift);
  const liftKick = !input.reducedMotion && tLift < 0.25 ? Math.sin((tLift / 0.25) * Math.PI) * 0.22 * flying : 0;
  const flutter = input.reducedMotion ? 0 : Math.sin(input.clock * 5.2) * 0.08;

  islander.root.position.set(ISLANDER_POS[0], ISLANDER_POS[1], 0);
  islander.root.rotation.set(0, -Math.PI / 2, 0);
  islander.body.position.set(0, 0, 0);
  islander.body.rotation.set(BODY_PITCH_X, 0, 0);
  islander.hips.position.set(0, 0.78, 0);
  islander.hips.rotation.set(0, 0, 0);
  islander.spine.rotation.set(SPINE_ARCH_X, 0, 0);

  islander.armL.rotation.set(-1.72, 0, -0.18);
  islander.armR.rotation.set(-1.72, 0, 0.18);
  islander.foreL.rotation.set(-0.24, 0, 0);
  islander.foreR.rotation.set(-0.24, 0, 0);

  islander.thighL.rotation.set(0.14 + flutter - liftKick, 0, -0.05);
  islander.thighR.rotation.set(0.24 - flutter + liftKick * 0.6, 0, 0.05);
  islander.shinL.rotation.set(0.22 + flutter * 0.5, 0, 0);
  islander.shinR.rotation.set(0.32 - flutter * 0.5, 0, 0);

  // Head: turned toward the child and tilted with the flight, chin lifted a little more in a dive.
  _eScratch.set(0, 0, bodyPitch);
  _qPivot.setFromEuler(_eScratch);
  _eScratch.set(0, -Math.PI / 2, 0);
  _qRoot.setFromEuler(_eScratch);
  _eScratch.set(BODY_PITCH_X, 0, 0);
  _qBody.setFromEuler(_eScratch);
  _eScratch.set(SPINE_ARCH_X, 0, 0);
  _qSpine.setFromEuler(_eScratch);
  _qParent.copy(_qPivot).multiply(_qRoot).multiply(_qBody).multiply(_qSpine);

  _eScratch.set(0, 0, pitchRad);
  _qDesired.setFromEuler(_eScratch);
  _eScratch.set(0, DESIRED_HEAD_YAW, 0);
  _qPart.setFromEuler(_eScratch);
  _qDesired.multiply(_qPart);
  _eScratch.set(0.08 + Math.max(0, -pitchRad) * 0.52, 0, 0);
  _qPart.setFromEuler(_eScratch);
  _qDesired.multiply(_qPart);
  _eScratch.set(0, 0, -pitchRad * 0.25);
  _qPart.setFromEuler(_eScratch);
  _qDesired.multiply(_qPart);
  islander.head.quaternion.copy(_qParent).invert().multiply(_qDesired);

  const wingRoll = input.reducedMotion ? 0 : Math.sin(input.clock * 3.4) * 0.03 + liftKick * 0.14;
  rig.gliderMount.rotation.set(wingRoll, 0, 0);
}
