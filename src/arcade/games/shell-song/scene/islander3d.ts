import { Euler, Matrix4, Quaternion, Vector3, type Mesh } from 'three';
import { defaultLook, type IslanderLook } from '../../../../islander/look';
import { buildIslander, type IslanderMaterials, type IslanderRig } from '../../../kit3d/islander';
import { inflate } from '../../../kit3d/paint';
import { COS_PITCH, SIN_PITCH } from './shells3d';

/**
 * Shell Song's own placement and posing of the child's saved 3D Islander (`kit3d/islander.ts`,
 * used read-only with `{ face: true }`). The Islander wears ONLY the child's saved look and is
 * never costumed by star unlocks.
 *
 * Sitting cross-legged on the wet sand behind the shells:
 * - Thighs splay wide and low (knees at or below hip height, far wider than the hips), shins fold
 *   across the front within 30° of horizontal with shoes angled downward and toes outward/tucked.
 * - For looks with a dress or skirt, Shell Song reshapes only its own scene instance of `rig.hips`'s
 *   direct mesh children into a shorter, wider lap draped forward on the sand (`kit3d/` stays
 *   byte-for-byte unchanged).
 * - At rest, hands sit calmly on the thighs/lap. During the 1.0 s rest and song playback
 *   (`still: true`), the Islander holds completely still: no idle sway, no blink, no nod, no reach.
 * - On the child's turn (`still: false`, `!reducedMotion`), the Islander leans forward and extends
 *   the nearer arm straight along the real screen direction `(aimX, aimY)` toward the tapped shell
 *   (including its row), staying behind the shell in camera depth. Under Reduce Motion the reach is
 *   dropped.
 */

/** Faces +z toward the fixed 45° shore camera (kit3d/islander.ts builds facing -z). */
export const SONG3D_ISLANDER_YAW = Math.PI;

export type SeatedIslander = {
  readonly rig: IslanderRig;
  /** Vertical lift on `rig.body` so the cross-legged base rests cleanly on the wet sand (y = 0). */
  readonly seatY: number;
  /** Initial shoulder offsets from `kit3d/islander.ts` (vary by build), restored cleanly at rest. */
  readonly armLRest: readonly [number, number, number];
  readonly armRRest: readonly [number, number, number];
  /** Projected screen bounds (in rig metres) across rest and peak reaches in all directions. */
  readonly bounds: IslanderLocalBounds;
  dispose(): void;
};

export type IslanderLocalBounds = {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  readonly width: number;
  readonly height: number;
  readonly cx: number;
  readonly cy: number;
};

export type SongIslanderPose = {
  /** Hold completely still (1.0 s rest, song playback, or slip). */
  readonly still: boolean;
  /**
   * Normalized screen-space direction `(aimX, aimY)` from the Islander toward the tapped shell
   * (`aimX < 0` viewer-left, `aimX > 0` viewer-right, `aimY > 0` downward toward the shell field),
   * or null when not reaching.
   */
  readonly reachAim: readonly [number, number] | null;
  /** Reach strength in [0, 1] (ignored when `still`, `reducedMotion`, or `reachAim === null`). */
  readonly reachStrength: number;
  /** Shore clock in seconds (used only for gentle calm breathing on the child's turn when `!still && !reducedMotion`). */
  readonly clock: number;
  readonly reducedMotion: boolean;
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

const REST_ARM_X = -0.08;
const REST_ARM_Z = 0.24;
const REST_FORE_X = 0.85;
const REST_FORE_Z = 0.22;

/**
 * Reshape this scene's own instance of `rig.hips`'s direct mesh children (lit + ink) when the
 * saved look wears any dress or skirt, flattening the hanging cylinder into a wider seated lap
 * draped cleanly over the crossed thighs on the wet sand. Recomputes vertex normals on the lit
 * mesh and updates the ink mesh in place from `inflate(lit, 0.014)` so normals and outlines stay
 * smooth with zero waist slivers, zero double rims, and zero disposal leaks. Does not touch
 * `kit3d/` or any other game.
 */
function reshapeDressLap(rig: IslanderRig): void {
  const hipMeshes = rig.hips.children.filter((c): c is Mesh => (c as Mesh).isMesh);
  if (hipMeshes.length === 0) return;
  const litMesh = hipMeshes[0];
  const inkMesh = hipMeshes[1];
  const pos = litMesh.geometry.getAttribute('position');
  if (!pos) return;

  let minY = Infinity;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y < minY) minY = y;
  }
  // Plain shorts/trousers end at y = -0.13; every skirt/dress (from tutu-set at -0.18 to comet-gown at -0.48) extends below -0.15.
  if (minY > -0.15) return;

  const waistY = 0.02;
  const maxDrop = Math.max(0.1, waistY - minY);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    if (y < waistY) {
      const drop = (waistY - y) / maxDrop;
      // Compress vertically so even wide/short skirts (like tutu-set) stay a low seated lap that
      // covers the splayed thighs without bulging the pelvis above the waist, and keep forward z
      // compact so the lap reads cleanly from 45°.
      const ny = waistY - drop * 0.045;
      const nx = x * (1 + 0.64 * drop);
      const nz = z * (0.76 + 0.08 * drop) - 0.025 * drop;
      pos.setXYZ(i, nx, ny, nz);
    }
  }
  pos.needsUpdate = true;
  litMesh.geometry.computeVertexNormals();
  litMesh.geometry.computeBoundingBox();
  litMesh.geometry.computeBoundingSphere();

  if (inkMesh) {
    // Re-inflate from the reshaped lit mesh and copy into the existing ink geometry buffers so
    // `rig.dispose()` continues to free the exact same BufferGeometry instance. Tuck inner waist
    // ink vertices beneath the lit lap surface so only the skirt's outer rim draws an ink outline
    // (no floating dark line on the lap below the torso hem).
    const freshInk = inflate(litMesh.geometry, 0.014);
    const inkPos = inkMesh.geometry.getAttribute('position');
    const inkNor = inkMesh.geometry.getAttribute('normal');
    const srcPos = freshInk.getAttribute('position');
    const srcNor = freshInk.getAttribute('normal');
    if (inkPos && srcPos && inkPos.count === srcPos.count) {
      const arr = inkPos.array as Float32Array;
      arr.set(srcPos.array as Float32Array);
      for (let i = 0; i < inkPos.count; i++) {
        const ix = arr[i * 3], iy = arr[i * 3 + 1], iz = arr[i * 3 + 2];
        if (Math.hypot(ix, iz) < 0.24 && iy > -0.02) {
          arr[i * 3 + 1] = iy - 0.05;
        }
      }
      inkPos.needsUpdate = true;
    }
    if (inkNor && srcNor && inkNor.count === srcNor.count) {
      (inkNor.array as Float32Array).set(srcNor.array as Float32Array);
      inkNor.needsUpdate = true;
    }
    inkMesh.geometry.computeBoundingBox();
    inkMesh.geometry.computeBoundingSphere();
    freshInk.dispose();
  }
}

/** Apply a real cross-legged seated leg posture to the shared rig's exposed leg joints. */
function setCrossLegged(rig: IslanderRig): void {
  rig.root.rotation.set(0, SONG3D_ISLANDER_YAW, 0);
  rig.body.rotation.set(0, 0, 0);
  rig.hips.rotation.set(0, 0, 0);
  // Thighs splay wide and low (knees at or below hip height, ~4× wider apart than the hips).
  rig.thighL.rotation.order = 'YXZ';
  rig.thighR.rotation.order = 'YXZ';
  rig.thighL.rotation.set(1.46, 1.08, 0);
  rig.thighR.rotation.set(1.42, -1.08, 0);
  // Shins fold across the front within ~14° of horizontal, rolled so the toes point across the
  // body toward the opposite knee (~15–17° from horizontal on screen) with zero pale upright "V".
  rig.shinL.rotation.order = 'XYZ';
  rig.shinR.rotation.order = 'XYZ';
  rig.shinL.rotation.set(2.47, 0.52, 1.39);
  rig.shinR.rotation.set(2.4, -0.47, -1.46);
}

/**
 * Compute the local rotation on `arm` (child of `spine`) that points the extended arm (`-Y` local)
 * along `targetWorldDir` in world space.
 */
const _yAxis = new Vector3();
const _xAxis = new Vector3();
const _zAxis = new Vector3();
const _zHint = new Vector3(0, -SIN_PITCH, -COS_PITCH);
const _mW = new Matrix4();
const _mParentInv = new Matrix4();
const _qRest = new Quaternion();
const _qTgt = new Quaternion();
const _eTmp = new Euler(0, 0, 0, 'XYZ');

function aimArmQuaternion(spine: IslanderRig['spine'], targetWorldDir: Vector3, out: Quaternion): Quaternion {
  _yAxis.copy(targetWorldDir).negate().normalize();
  _xAxis.crossVectors(_yAxis, _zHint);
  if (_xAxis.lengthSq() < 1e-4) _xAxis.set(1, 0, 0);
  _xAxis.normalize();
  _zAxis.crossVectors(_xAxis, _yAxis).normalize();
  _mW.makeBasis(_xAxis, _yAxis, _zAxis);
  _mParentInv.extractRotation(spine.matrixWorld).invert();
  _mParentInv.multiply(_mW);
  return out.setFromRotationMatrix(_mParentInv);
}

/**
 * Compute the lowest world Y of the cross-legged seated rig (excluding the contact shadow) so
 * `body.position.y = seatY` plants the seated Islander right on the wet sand (y = 0).
 */
function computeSeatOffset(rig: IslanderRig): number {
  setCrossLegged(rig);
  rig.body.position.set(0, 0, 0);
  rig.spine.rotation.set(0.06, 0, 0);
  rig.head.rotation.set(0.28, 0, 0);
  rig.armR.rotation.order = 'YXZ';
  rig.armL.rotation.order = 'YXZ';
  rig.armR.rotation.set(REST_ARM_X, 0, REST_ARM_Z);
  rig.foreR.rotation.set(REST_FORE_X, 0, -REST_FORE_Z);
  rig.armL.rotation.set(REST_ARM_X, 0, -REST_ARM_Z);
  rig.foreL.rotation.set(REST_FORE_X, 0, REST_FORE_Z);
  rig.root.updateMatrixWorld(true);
  let low = Infinity;
  rig.body.traverse(o => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    const pos = mesh.geometry.getAttribute('position');
    if (!pos) return;
    const e = mesh.matrixWorld.elements;
    for (let i = 0; i < pos.count; i++) {
      const y = e[1] * pos.getX(i) + e[5] * pos.getY(i) + e[9] * pos.getZ(i) + e[13];
      if (y < low) low = y;
    }
  });
  return Number.isFinite(low) ? -low : -0.5;
}

const _targetDir = new Vector3();
const _protract = new Vector3();
/** How far the reaching shoulder leans into the reach at full strength, in rig metres. */
const SHOULDER_PROTRACT = 0.14;
/**
 * The reaching shoulder moves sideways only toward the body, and at most this far (#663 review, BLOCKER-1). The
 * shoulder joint already sits 4 cm outside the shirt, so moving it out along a sideways reach carried the sleeve
 * clear of the torso, with sea showing between them. A reach draws the shoulder in by this much, as a real shoulder
 * wraps forward and in around the ribs.
 */
const SHOULDER_SIDE_MAX = 0.03;
/** How far the reaching shoulder dips at full strength, in rig metres, staying beside the shirt. */
const SHOULDER_DROP = 0.03;
/** How far the torso leans forward toward the shells at full reach, in radians, pivoting at the waist. */
const SPINE_FORWARD_LEAN = 0.75;
/**
 * How far the torso leans sideways toward a wide reach at full strength, in radians, pivoting at the waist. The
 * shoulders and the shirt move out together, so a wide reach travels about as far as it did when the shoulder alone
 * slid out of the shirt, and the shore still fits the Islander at its usual size.
 */
const SPINE_SIDE_LEAN = 0.45;
/**
 * The upper arm's radius in the shared rig: the arm hangs from the top of its capsule, so the shoulder's round cap is
 * centred this far down the arm from the joint.
 */
const ARM_CAP = 0.055;
const _cap = new Vector3();
const _capRest = new Vector3();

/** Pose the seated Islander for this frame. Root position and scale are ShoreWorld's job. */
export function poseSeatedIslander(seated: SeatedIslander, input: SongIslanderPose): void {
  const rig = seated.rig;
  setCrossLegged(rig);
  rig.body.position.set(0, seated.seatY, 0);
  rig.armL.position.set(seated.armLRest[0], seated.armLRest[1], seated.armLRest[2]);
  rig.armR.position.set(seated.armRRest[0], seated.armRRest[1], seated.armRRest[2]);

  const frozen = input.still || input.reducedMotion;
  const reach = !frozen && input.reachAim !== null ? clamp(input.reachStrength, 0, 1) : 0;
  let aimX = 0, aimY = 1;
  if (reach > 0 && input.reachAim !== null) {
    const len = Math.hypot(input.reachAim[0], input.reachAim[1]) || 1;
    aimX = input.reachAim[0] / len;
    aimY = Math.max(0.15, input.reachAim[1] / len);
    const nLen = Math.hypot(aimX, aimY) || 1;
    aimX /= nLen;
    aimY /= nLen;
  }

  // Zero idle sway during rest, playback, slip, or Reduce Motion.
  const breathe = frozen ? 0 : Math.sin(input.clock * 1.8) * 0.012;

  // On a reach, lean torso eagerly forward (-rotX tilts torso toward local -z / world +z) and turn
  // gently toward the shell while hips and crossed legs stay planted on the sand.
  // A wide reach also leans the torso sideways toward the shell (+z carries the shoulders toward local -x, which
  // the root's half turn makes the viewer's right, where aimX > 0 points).
  rig.spine.rotation.set(0.06 + breathe - SPINE_FORWARD_LEAN * reach, 0.24 * aimX * reach, SPINE_SIDE_LEAN * aimX * reach);
  // Head pitches up (+rotX lifts the face at local -z) and compensates for the forward lean so
  // eyes, cheeks and smile stay cleanly visible from the 45° camera even under wide hats.
  // The pitch follows the forward lean (0.57 against the 0.65 it was tuned for), and the head rolls back most of the
  // torso's side lean, so a child leaning toward a far shell keeps their head nearly level.
  rig.head.rotation.set(0.28 + (0.57 + SPINE_FORWARD_LEAN - 0.65) * reach, 0.22 * aimX * reach, -0.75 * SPINE_SIDE_LEAN * aimX * reach);

  // Resting arms: hands rest calmly on the knees with soft low elbows (never hands on hips).
  // After Math.PI root yaw: armR (+x local) is viewer-LEFT (-x world), armL (-x local) is viewer-RIGHT (+x world).
  rig.armR.rotation.order = 'YXZ';
  rig.armL.rotation.order = 'YXZ';
  rig.armR.rotation.set(REST_ARM_X + breathe, 0, REST_ARM_Z);
  rig.foreR.rotation.set(REST_FORE_X, 0, -REST_FORE_Z);
  rig.armL.rotation.set(REST_ARM_X + breathe, 0, -REST_ARM_Z);
  rig.foreL.rotation.set(REST_FORE_X, 0, REST_FORE_Z);

  if (reach > 0) {
    // Update spine world matrix so we can aim the nearer arm directly along the 45° screen line to the shell:
    // world vector `(aimX, -aimY * SIN_PITCH, aimY * COS_PITCH)` projects onto screen as `(aimX, aimY)`
    // while staying parallel to the camera plane (never poking forward in depth in front of the shell).
    rig.root.updateMatrixWorld(true);
    const useViewerLeft = aimX < 0;
    const arm = useViewerLeft ? rig.armR : rig.armL;
    const fore = useViewerLeft ? rig.foreR : rig.foreL;

    _targetDir.set(aimX, -aimY * SIN_PITCH, aimY * COS_PITCH).normalize();
    // The shoulder leans into the reach in spine space: forward (-z) and down (-y) only, and sideways at most
    // SHOULDER_SIDE_MAX toward the body, never out, so the sleeve stays seated in the shirt at every reach angle.
    _mParentInv.extractRotation(rig.spine.matrixWorld).invert();
    _protract.copy(_targetDir).applyMatrix4(_mParentInv).multiplyScalar(SHOULDER_PROTRACT * reach);
    const outward = Math.sign(arm.position.x) || 1;
    _protract.set(
      -outward * clamp(SHOULDER_SIDE_MAX * reach + Math.max(0, -_protract.x * outward), 0, SHOULDER_SIDE_MAX),
      Math.min(0, _protract.y) - SHOULDER_DROP * reach,
      Math.min(0, _protract.z),
    );
    arm.position.add(_protract);

    _qRest.setFromEuler(_eTmp.set(arm.rotation.x, arm.rotation.y, arm.rotation.z, 'YXZ'));
    aimArmQuaternion(rig.spine, _targetDir, _qTgt);
    arm.quaternion.copy(_qRest).slerp(_qTgt, reach);
    // Aiming the arm swings its round cap with it, out of a bare or long-sleeved shoulder's shirt. Place the joint so
    // the cap's centre (the drawn shoulder) sits where it rests plus the protraction above, whichever way the arm points.
    _cap.set(0, -ARM_CAP, 0).applyQuaternion(arm.quaternion);
    _capRest.set(0, -ARM_CAP, 0).applyQuaternion(_qRest);
    arm.position.add(_capRest).sub(_cap);
    // Straighten the elbow cleanly on full reach so the hand clearly leaves the knee line toward the shell.
    fore.rotation.set(REST_FORE_X * (1 - reach), 0, (useViewerLeft ? -REST_FORE_Z : REST_FORE_Z) * (1 - reach));

    // Keep the other (resting) arm resting calmly on the knee during the forward torso lean
    // instead of letting the spine's forward pitch cock its elbow up to a "hand on hip".
    const otherArm = useViewerLeft ? rig.armL : rig.armR;
    const otherFore = useViewerLeft ? rig.foreL : rig.foreR;
    const otherSign = useViewerLeft ? -1 : 1;
    otherArm.rotation.set(REST_ARM_X + breathe + 0.63 * reach, 0, otherSign * (REST_ARM_Z * (1 - 0.15 * reach)));
    otherFore.rotation.set(REST_FORE_X - 0.22 * reach, 0, -otherSign * (REST_FORE_Z * (1 - 0.25 * reach)));
  }
}

/**
 * Project every vertex of the seated Islander (in rig metres, through the 45° orthographic camera)
 * across the calm seated pose and full reaches across left/centre/right/wide directions, so
 * ShoreWorld can fit them inside the scene strip with mathematical certainty that no hairstyle,
 * hat, accessory or reaching hand ever covers a shell, palm, touch area, or bar/dots.
 */
function measureSeatedBounds(
  rig: IslanderRig,
  seatY: number,
  armLRest: readonly [number, number, number],
  armRRest: readonly [number, number, number],
): IslanderLocalBounds {
  const probe: SeatedIslander = {
    rig,
    seatY,
    armLRest,
    armRRest,
    bounds: { minX: 0, maxX: 0, minY: 0, maxY: 0, width: 0, height: 0, cx: 0, cy: 0 },
    dispose: () => rig.dispose(),
  };
  const samples: readonly SongIslanderPose[] = [
    { still: true, reachAim: null, reachStrength: 0, clock: 0, reducedMotion: true },
    { still: false, reachAim: [-1, 0.15], reachStrength: 1, clock: 0, reducedMotion: false },
    { still: false, reachAim: [-0.96, 0.28], reachStrength: 1, clock: 0, reducedMotion: false },
    { still: false, reachAim: [-0.45, 0.89], reachStrength: 1, clock: 0, reducedMotion: false },
    { still: false, reachAim: [-0.01, 1], reachStrength: 1, clock: 0, reducedMotion: false },
    { still: false, reachAim: [0.01, 1], reachStrength: 1, clock: 0, reducedMotion: false },
    { still: false, reachAim: [0.45, 0.89], reachStrength: 1, clock: 0, reducedMotion: false },
    { still: false, reachAim: [0.96, 0.28], reachStrength: 1, clock: 0, reducedMotion: false },
    { still: false, reachAim: [1, 0.15], reachStrength: 1, clock: 0, reducedMotion: false },
  ];
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  const savedPos = rig.root.position.clone(), savedScale = rig.root.scale.clone();
  rig.root.position.set(0, 0, 0);
  rig.root.scale.setScalar(1);
  const m = new Matrix4();
  for (const s of samples) {
    poseSeatedIslander(probe, s);
    rig.root.updateMatrixWorld(true);
    rig.root.traverseVisible(o => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      const pos = mesh.geometry.getAttribute('position');
      if (!pos) return;
      m.copy(mesh.matrixWorld);
      const e = m.elements;
      for (let i = 0; i < pos.count; i++) {
        const lx = pos.getX(i), ly = pos.getY(i), lz = pos.getZ(i);
        const wx = e[0] * lx + e[4] * ly + e[8] * lz + e[12];
        const wy = e[1] * lx + e[5] * ly + e[9] * lz + e[13];
        const wz = e[2] * lx + e[6] * ly + e[10] * lz + e[14];
        const sx = wx;
        const sy = wz * SIN_PITCH - wy * COS_PITCH;
        if (sx < minX) minX = sx;
        if (sx > maxX) maxX = sx;
        if (sy < minY) minY = sy;
        if (sy > maxY) maxY = sy;
      }
    });
  }
  rig.root.position.copy(savedPos);
  rig.root.scale.copy(savedScale);
  poseSeatedIslander(probe, samples[0]);
  return {
    minX,
    maxX,
    minY,
    maxY,
    width: maxX - minX,
    height: maxY - minY,
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
  };
}

/** Build the child's saved 3D Islander (`face: true`), seated cross-legged on the wet sand. */
export function buildSeatedIslander(look: IslanderLook = defaultLook, materials: IslanderMaterials): SeatedIslander {
  const rig = buildIslander(look, { face: true, materials });
  rig.root.name = 'islander';
  rig.shadow.name = 'islander.shadow';
  reshapeDressLap(rig);
  // Widen the contact shadow to sit cleanly under the wide cross-legged seat on the wet sand.
  rig.shadow.position.set(0, 0.002, -0.04);
  rig.shadow.scale.set(1.36, 1, 1.05);
  rig.shadow.renderOrder = 1;
  rig.root.traverse(o => { if ((o as Mesh).isMesh) o.frustumCulled = false; });

  const armLRest: readonly [number, number, number] = [rig.armL.position.x, rig.armL.position.y, rig.armL.position.z];
  const armRRest: readonly [number, number, number] = [rig.armR.position.x, rig.armR.position.y, rig.armR.position.z];
  const seatY = computeSeatOffset(rig);
  const bounds = measureSeatedBounds(rig, seatY, armLRest, armRRest);
  const seated: SeatedIslander = { rig, seatY, armLRest, armRRest, bounds, dispose: () => rig.dispose() };
  poseSeatedIslander(seated, { still: true, reachAim: null, reachStrength: 0, clock: 0, reducedMotion: true });
  return seated;
}
