import { Euler, Group, Mesh, Quaternion, type BufferGeometry } from 'three';
import type { IslanderLook } from '../../../../islander/look';
import type { OutfitId } from '../../../progress';
import { buildIslander, type IslanderMaterials, type IslanderRig } from '../../../kit3d/islander';
import { ball, box, cone, cyl, merge, outlined, rbox } from '../../../kit3d/paint';
import { flightNoseAngleRad, ISLANDER_OVAL_H, ISLANDER_OVAL_W, WORLD_H } from './view';

/**
 * Scale for the kit3d Islander rig hanging under the glider:
 * keeps the core torso centered inside the 0.06 H x 0.06 H touch oval (0.60 x 0.60 world units)
 * while the glider, hat, hair crown and feet sit cleanly outside it and the face stays large
 * and crisp on small phones.
 */
export const FLIGHT_ISLANDER_SCALE = 0.78;

/** Touch oval semi-axes in 3D world units (0.03 H each). */
export const TOUCH_OVAL_RX = (ISLANDER_OVAL_W * 0.5) * WORLD_H;
export const TOUCH_OVAL_RY = (ISLANDER_OVAL_H * 0.5) * WORLD_H;

/**
 * Glider design data — built so p2.09 can swap unlocked glider designs (Island friend,
 * Sun hat, Ocean explorer, Starlight) without touching the Islander rig or flight pose.
 */
export type GliderDesignId = OutfitId;

export type GliderDesign = {
  readonly id: GliderDesignId;
  readonly name: string;
  readonly leafMain: string;
  readonly leafLight: string;
  readonly leafShade: string;
  readonly weave: string;
  readonly bamboo: string;
  readonly bambooShade: string;
  readonly lashing: string;
  readonly accent: string;
  /** Optional custom geometry builder for p2.09 specialty silhouettes. */
  readonly buildGeometry?: (design: GliderDesign) => BufferGeometry;
};

/** Default woven pandanus leaf glider palette (p2.03). p2.09 can extend or override per unlock. */
export const DEFAULT_GLIDER_DESIGN: GliderDesign = {
  id: 'island',
  name: 'Woven Pandanus Leaf',
  leafMain: '#5EB64E',
  leafLight: '#8AD466',
  leafShade: '#3D893B',
  weave: '#E9C978',
  bamboo: '#CE9B52',
  bambooShade: '#9F6E33',
  lashing: '#E86A5A',
  accent: '#F8DF8E',
};

export const GLIDER_DESIGNS: Partial<Record<GliderDesignId, GliderDesign>> = {
  island: DEFAULT_GLIDER_DESIGN,
};

export function gliderDesignFor(id: GliderDesignId): GliderDesign {
  return GLIDER_DESIGNS[id] ?? DEFAULT_GLIDER_DESIGN;
}

/**
 * Build the original handmade woven pandanus leaf glider in local rig coordinates.
 * Origin sits at the glider mount point above the Islander's shoulders; forward is +x, up is +y,
 * camera side is +z. Every vertex stays strictly above y = -0.30 from mount (y > +0.34 in rig
 * space), safely outside the 0.06 H x 0.06 H touch oval and clear of every hairstyle and hat.
 */
export function buildWovenLeafGliderGeometry(design: GliderDesign = DEFAULT_GLIDER_DESIGN): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const { leafMain, leafLight, leafShade, weave, bamboo, bambooShade, lashing, accent } = design;

  // 18° display bank toward the camera (+z) so the child sees both the sleek aerodynamic
  // leaf profile AND the sunlit woven pandanus leaf pattern across the wide wing canopy.
  const bankX = 0.32;

  // Wide, sculpted pandanus leaf canopy with curved airfoil camber (gracefully arched top,
  // tapered forward tip +x, notched woven leaf tail -x).
  const wingPanels: readonly [number, number, number, number, number, string][] = [
    // [xCenter, chordX, spanZ, yArch, pitchZ, color]
    [0.58, 0.34, 0.68, 0.05, -0.14, leafLight],
    [0.3, 0.42, 1.18, 0.12, -0.05, leafMain],
    [-0.02, 0.46, 1.42, 0.14, 0.01, leafLight],
    [-0.36, 0.42, 1.24, 0.11, 0.07, leafMain],
    [-0.66, 0.32, 0.86, 0.05, 0.13, leafShade],
  ];
  for (let i = 0; i < wingPanels.length; i++) {
    const [x, chord, span, y, pitchZ, col] = wingPanels[i];
    parts.push(rbox(chord, 0.055, span, [x, y, 0], col, 0.022, [bankX, 0, pitchZ]));
  }

  // Graceful woven leaf nose point (+x) and twin trailing pandanus leaf tips (-x).
  parts.push(
    cone(0.11, 0.28, [0.84, 0.03, 0], leafLight, 6, [0, 0, -Math.PI / 2]),
    cone(0.095, 0.28, [-0.9, 0.01, 0.24], leafShade, 5, [0.18, 0, Math.PI / 2]),
    cone(0.095, 0.28, [-0.9, 0.01, -0.24], leafShade, 5, [-0.18, 0, Math.PI / 2]),
    // Playful coral woven tail streamers trailing lightly from the back edge.
    box(0.24, 0.03, 0.07, [-0.96, 0.01, 0.06], lashing, [0.1, 0, 0.12]),
    box(0.2, 0.028, 0.06, [-0.92, -0.01, -0.08], accent, [-0.1, 0, 0.18]),
  );

  // Central pandanus midrib spine + cross-woven straw ribbons across the full wing span.
  parts.push(cyl(0.024, 0.034, 1.56, [-0.02, 0.15, 0], weave, 7, [0, 0, Math.PI / 2 - 0.02]));
  const weaveXs = [0.42, 0.16, -0.12, -0.4];
  for (let i = 0; i < weaveXs.length; i++) {
    const wx = weaveXs[i];
    const span = i === 0 ? 0.96 : i === 3 ? 1.02 : 1.3;
    const wy = i === 0 || i === 3 ? 0.095 : 0.14;
    parts.push(box(0.068, 0.068, span, [wx, wy, 0], i % 2 === 0 ? weave : accent, [bankX, 0, 0]));
  }

  // Swept bamboo leading-edge spars on both sides, lashed cleanly at the nose.
  for (const side of [-1, 1]) {
    parts.push(
      cyl(0.02, 0.024, 1.32, [-0.02, 0.07 + side * 0.09, side * 0.36], bamboo, 6, [
        bankX,
        side * -0.44,
        Math.PI / 2,
      ]),
    );
  }
  // Coral twine lashings at the nose and centre keel joint.
  parts.push(
    ball(0.048, [0.66, 0.065, 0], lashing, 7),
    box(0.09, 0.05, 0.14, [0.06, 0.08, 0], lashing),
  );

  // Bamboo A-frame keel & hang-glider grip bar directly above the Islander's shoulders (center of lift).
  // Mount sits at (0.04, 0.67, 0); grip bar sits at local (+0.04, -0.21) -> rig (+0.08, +0.46),
  // cleanly behind the Islander's head/face line so BOTH arms reach straight up from the shoulders
  // to grip the bar without ever crossing the child's cheek, glasses or eyes!
  parts.push(cyl(0.022, 0.025, 1.18, [0.06, 0.04, 0], bambooShade, 6, [0, 0, Math.PI / 2]));
  const barX = 0.04;
  const barY = -0.21;
  parts.push(cyl(0.024, 0.024, 0.56, [barX, barY, 0], bamboo, 7, [Math.PI / 2, 0, 0]));
  // Twin side A-frame struts angled cleanly from the upper bamboo keel down to the outer grip bar ends.
  for (const side of [-1, 1]) {
    parts.push(
      cyl(0.017, 0.017, 0.28, [0.04, -0.09, side * 0.23], bambooShade, 6, [side * -0.18, 0, 0]),
      ball(0.032, [barX, barY, side * 0.25], lashing, 6),
    );
  }
  // Subtle woven rear harness strap behind the Islander's back (well behind head/hat, above touch oval).
  parts.push(cyl(0.013, 0.013, 0.34, [-0.26, -0.12, 0], weave, 5, [0, 0, 0.28]));

  return merge(parts);
}

/** Build a glider mesh group (lit + cartoon ink outline) and return a disposer for its own geometry. */
export function buildGlider(
  design: GliderDesign,
  materials: IslanderMaterials,
): { group: Group; dispose(): void } {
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
  /** Top-level transform placed at (islander.x * WORLD_H, islander.y * WORLD_H, 0) and pitched by nose angle. */
  readonly root: Group;
  /** The child's own kit3d Islander rig (face: true). */
  readonly islander: IslanderRig;
  /** Dedicated mount point for the glider so p2.09 can swap designs without touching the Islander rig. */
  readonly gliderMount: Group;
  /** Current glider design metadata. */
  gliderDesign: GliderDesign;
  /** Swap the glider visual cleanly (frees the previous glider geometry, leaves Islander untouched). */
  setGliderDesign(design: GliderDesign): void;
  /** Free the Islander rig and current glider geometry (never the shared scene materials). */
  dispose(): void;
};

/**
 * Local mount point of the woven leaf glider inside `FlightRiderRig.root`.
 * Sits cleanly above the tallest hats (bookworm-beanie, top-knot, afro-puffs) and above the touch oval.
 */
export const GLIDER_MOUNT_POS: readonly [number, number, number] = [0.04, 0.67, 0];

/** Build the hero assembly: the child's saved Islander hanging under their woven leaf glider. */
export function buildFlightRider(
  look: IslanderLook,
  materials: IslanderMaterials,
  design: GliderDesign = DEFAULT_GLIDER_DESIGN,
): FlightRiderRig {
  const root = new Group();

  const islander = buildIslander(look, { face: true, materials });
  // Airborne hero: hide the ground contact shadow disc.
  islander.shadow.visible = false;
  islander.root.scale.setScalar(FLIGHT_ISLANDER_SCALE);
  root.add(islander.root);

  const gliderMount = new Group();
  gliderMount.position.set(GLIDER_MOUNT_POS[0], GLIDER_MOUNT_POS[1], GLIDER_MOUNT_POS[2]);
  root.add(gliderMount);

  let activeGlider = buildGlider(design, materials);
  gliderMount.add(activeGlider.group);

  const rig: FlightRiderRig = {
    root,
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

  // Start in a clean level hover pose so even an un-updated rig is valid.
  poseFlightRider(rig, {
    worldX: 0,
    worldY: 0,
    secondsSinceLift: 0,
    hovering: true,
    clock: 0,
    reducedMotion: false,
  });

  return rig;
}

export type FlightRiderPoseInput = {
  worldX: number;
  worldY: number;
  secondsSinceLift: number;
  hovering: boolean;
  fromAngleDeg?: number;
  clock: number;
  reducedMotion: boolean;
  visible?: boolean;
};

// Scratch objects so poseFlightRider allocates zero objects per frame.
const _qRoot = new Quaternion();
const _qBody = new Quaternion();
const _qHips = new Quaternion();
const _qSpine = new Quaternion();
const _qParent = new Quaternion();
const _qDesired = new Quaternion();
const _qChin = new Quaternion();
const _qRoll = new Quaternion();
const _eScratch = new Euler(0, 0, 0, 'XYZ');

// Facing angle off the camera axis (+z) toward forward (+x): 30° gives a warm 3/4 view where
// the Islander looks along the flight path while keeping BOTH eyes unobstructed with every hat & hairstyle.
const FACE_YAW_FROM_CAMERA = (30 * Math.PI) / 180;
const DESIRED_HEAD_YAW = -Math.PI + FACE_YAW_FROM_CAMERA;

/**
 * Pose the Islander hanging stretched out under the woven leaf glider:
 * - Core torso sits centered inside the 0.06 H x 0.06 H touch oval.
 * - Arms reach UP and FORWARD to grip the bamboo glider bar; legs trail gracefully behind with a playful flutter.
 * - Head lifts and turns toward the child (+z) so BOTH eyes remain completely visible with every
 *   hairstyle and hat, across hover (0°), lift (+20°), and dive (-30°).
 * - Glider, hat, hair crown and feet sit outside the touch oval.
 */
export function poseFlightRider(rig: FlightRiderRig, input: FlightRiderPoseInput): void {
  const { islander, root } = rig;
  root.visible = input.visible ?? true;

  const pitchRad = flightNoseAngleRad(input.secondsSinceLift, input.hovering, input.fromAngleDeg ?? 0);
  const hoverBob = input.hovering && !input.reducedMotion ? Math.sin(input.clock * 4.2) * 0.07 : 0;

  root.position.set(input.worldX, input.worldY + hoverBob, 0);
  root.rotation.set(0, 0, pitchRad);

  // Subtle lively leg flutter in flight (paused under Reduce Motion).
  const tLift = Math.max(0, input.secondsSinceLift);
  const liftKick = !input.hovering && !input.reducedMotion && tLift < 0.25
    ? Math.sin((tLift / 0.25) * Math.PI) * 0.22
    : 0;
  const flutter = input.reducedMotion ? 0 : Math.sin(input.clock * 5.2) * 0.08;

  // Orient Islander forward (+x), stretched horizontally beneath the glider (belly down, chest slightly raised).
  // Positions core torso right around (0, 0) in rig space so the 0.06 H oval hugs the torso while
  // head/hat/hair, feet and glider sit cleanly outside it.
  islander.root.position.set(-0.74, -0.32, 0);
  islander.root.rotation.set(0, -Math.PI / 2, 0);

  const bodyPitchX = -1.16;
  const spineArchX = 0.1;
  islander.body.position.set(0, 0, 0);
  islander.body.rotation.set(bodyPitchX, 0, 0);
  islander.hips.position.set(0, 0.78, 0);
  islander.hips.rotation.set(0, 0, 0);
  islander.spine.rotation.set(spineArchX, 0, 0);

  // Arms reach UP and slightly BACK behind the ears to grip the overhead bamboo bar at (+0.08, +0.46, ±0.24),
  // right at the wing's centre of lift, keeping the entire face, cheeks, glasses and BOTH eyes 100% open!
  islander.armL.rotation.set(-1.72, 0, -0.18);
  islander.armR.rotation.set(-1.72, 0, 0.18);
  islander.foreL.rotation.set(-0.24, 0, 0);
  islander.foreR.rotation.set(-0.24, 0, 0);

  // Legs stretch gracefully back behind the torso, well outside the touch oval.
  islander.thighL.rotation.set(0.14 + flutter - liftKick, 0, -0.05);
  islander.thighR.rotation.set(0.24 - flutter + liftKick * 0.6, 0, 0.05);
  islander.shinL.rotation.set(0.22 + flutter * 0.5, 0, 0);
  islander.shinR.rotation.set(0.32 - flutter * 0.5, 0, 0);

  // Exact head orientation in rig space: upright, turned toward the child (+z / +x 3/4 view),
  // counter-pitching gently during dives so hat brims never dip over either eye.
  _eScratch.set(0, -Math.PI / 2, 0);
  _qRoot.setFromEuler(_eScratch);
  _eScratch.set(bodyPitchX, 0, 0);
  _qBody.setFromEuler(_eScratch);
  _qHips.identity();
  _eScratch.set(spineArchX, 0, 0);
  _qSpine.setFromEuler(_eScratch);

  _qParent.copy(_qRoot).multiply(_qBody).multiply(_qHips).multiply(_qSpine);

  // Desired world-aligned head rotation inside flightRoot:
  // 1) Yaw toward camera-front 3/4 (+x and +z)
  _eScratch.set(0, DESIRED_HEAD_YAW, 0);
  _qDesired.setFromEuler(_eScratch);
  // 2) Counter-lift chin gently during dives (and tiny neutral lift so brims clear brows completely)
  const chinLift = 0.08 + Math.max(0, -pitchRad) * 0.52;
  _eScratch.set(chinLift, 0, 0);
  _qChin.setFromEuler(_eScratch);
  // 3) Subtle tilt into climbs/dives so the pose feels fluid rather than locked.
  _eScratch.set(0, 0, -pitchRad * 0.25);
  _qRoll.setFromEuler(_eScratch);
  _qDesired.multiply(_qChin).multiply(_qRoll);

  islander.head.quaternion.copy(_qParent).invert().multiply(_qDesired);

  // Subtle wing flex/flutter on lift (paused under Reduce Motion).
  const wingRoll = input.reducedMotion ? 0 : Math.sin(input.clock * 3.4) * 0.03 + liftKick * 0.14;
  rig.gliderMount.rotation.set(wingRoll, 0, 0);
}
