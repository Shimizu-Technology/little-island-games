import { Matrix4, type Mesh } from 'three';
import { defaultLook, type IslanderLook } from '../../../../islander/look';
import { buildIslander, type IslanderMaterials, type IslanderRig } from '../../../kit3d/islander';
import { COS_PITCH, SIN_PITCH } from './shells3d';

/**
 * Shell Song's own placement and posing of the child's saved 3D Islander (`kit3d/islander.ts`,
 * used read-only with `{ face: true }`). The Islander wears ONLY the child's saved look and is
 * never costumed by star unlocks.
 *
 * Sitting cross-legged on the wet sand behind the shells:
 * - Faces +z (toward the fixed 45° camera) with their head pitched gently upward so their full
 *   face is always in view, even under wide hats.
 * - During the 1.0 s rest and song playback (`still: true`), holds completely still: no idle sway,
 *   no blink, no nod, no reach.
 * - On the child's turn (`still: false`, `!reducedMotion`), reaches the nearer hand toward the
 *   tapped shell without ever covering it or crossing the lower edge of the scene strip. Under
 *   Reduce Motion the reach is dropped.
 */

/** Faces +z toward the fixed 45° shore camera (kit3d/islander.ts builds facing -z). */
export const SONG3D_ISLANDER_YAW = Math.PI;

export type SeatedIslander = {
  readonly rig: IslanderRig;
  /** Vertical lift on `rig.body` so the cross-legged base rests cleanly on the wet sand (y = 0). */
  readonly seatY: number;
  /** Projected screen bounds (in rig metres) across rest and peak left/right reach poses. */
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
};

export type SongIslanderPose = {
  /** Hold completely still (1.0 s rest, song playback, or slip). */
  readonly still: boolean;
  /** Direction toward the tapped shell in [-1, 1] (-1 viewer-left, +1 viewer-right), or null when not reaching. */
  readonly reachDir: number | null;
  /** Reach strength in [0, 1] (ignored when `still`, `reducedMotion`, or `reachDir === null`). */
  readonly reachStrength: number;
  /** Shore clock in seconds (used only for gentle calm breathing on the child's turn when `!still && !reducedMotion`). */
  readonly clock: number;
  readonly reducedMotion: boolean;
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Apply the cross-legged seated leg posture to the shared rig's exposed leg joints. */
function setCrossLegged(rig: IslanderRig): void {
  rig.root.rotation.set(0, SONG3D_ISLANDER_YAW, 0);
  rig.body.rotation.set(0, 0, 0);
  rig.hips.rotation.set(0, 0, 0);
  // Knees lift slightly and splay outward like a child sitting comfortably on the sand;
  // shins tuck inward toward the front while keeping sneaker soles flat on the wet sand and toes
  // pointed cleanly outward (never an upright pale V).
  rig.thighL.rotation.order = 'YXZ';
  rig.thighR.rotation.order = 'YXZ';
  rig.thighL.rotation.set(2.1, 0.78, 0);
  rig.thighR.rotation.set(2.1, -0.78, 0);
  rig.shinL.rotation.order = 'XYZ';
  rig.shinR.rotation.order = 'XYZ';
  rig.shinL.rotation.set(-2.22, 0.09, 0.46);
  rig.shinR.rotation.set(-2.22, -0.09, -0.46);
}

/**
 * Compute the lowest world Y of the cross-legged seated rig (excluding the contact shadow) so
 * `body.position.y = seatY` plants the seated Islander right on the wet sand (y = 0).
 */
function computeSeatOffset(rig: IslanderRig): number {
  setCrossLegged(rig);
  rig.body.position.set(0, 0, 0);
  rig.spine.rotation.set(0.04, 0, 0);
  rig.head.rotation.set(0.3, 0, 0);
  rig.armL.rotation.set(0.42, 0, -0.22);
  rig.foreL.rotation.set(0.65, 0, 0.28);
  rig.armR.rotation.set(0.42, 0, 0.22);
  rig.foreR.rotation.set(0.65, 0, -0.28);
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
  return Number.isFinite(low) ? -low : -0.6;
}

/** Pose the seated Islander for this frame. Root position and scale are ShoreWorld's job. */
export function poseSeatedIslander(seated: SeatedIslander, input: SongIslanderPose): void {
  const rig = seated.rig;
  setCrossLegged(rig);
  rig.body.position.set(0, seated.seatY, 0);

  const frozen = input.still || input.reducedMotion;
  const reach = !frozen && input.reachDir !== null ? clamp(input.reachStrength, 0, 1) : 0;
  const dir = reach > 0 && input.reachDir !== null ? clamp(input.reachDir, -1, 1) : 0;
  // Zero idle sway during rest, playback, slip, or Reduce Motion.
  const breathe = frozen ? 0 : Math.sin(input.clock * 1.8) * 0.012;

  // Spine leans gently forward (-rotX tilts torso toward local -z / world +z) and turns slightly
  // toward the tapped shell while reaching.
  rig.spine.rotation.set(-0.04 + breathe - 0.14 * reach, 0.1 * dir * reach, 0);
  // Head pitches gently up (+rotX lifts the face at local -z) and compensates for the reach lean so
  // the eyes, cheeks and smile stay cleanly in view from the 45° camera even under wide hats.
  // Positive head.rotation.y turns the face toward viewer-right (+x world) after Math.PI root yaw.
  rig.head.rotation.set(0.32 + 0.12 * reach, 0.22 * dir * reach, 0);

  // Resting arms: hands relaxed near the splayed knees; reaching arm yaws toward the tapped shell
  // and extends forward-and-downward toward the sand (YXZ order so yawing outward never lifts the arm up).
  // Remember after Math.PI root yaw: armR (+x local) is viewer-LEFT (-x world), armL (-x local) is viewer-RIGHT (+x world).
  const leftReach = reach > 0 && dir < 0 ? reach : 0;
  const rightReach = reach > 0 && dir >= 0 ? reach : 0;
  const spread = Math.abs(dir);

  rig.armR.rotation.order = 'YXZ';
  rig.armL.rotation.order = 'YXZ';

  // Viewer-left arm (`armR`, +x local): rests gently onto the knee, or reaches forward-left toward a left shell.
  rig.armR.rotation.set(
    0.24 + breathe + 0.48 * leftReach,
    -(0.1 + 0.42 * spread) * leftReach,
    0.22 * (1 - 0.82 * leftReach),
  );
  rig.foreR.rotation.set(
    0.76 - 0.68 * leftReach,
    0,
    -0.36 * (1 - leftReach),
  );

  // Viewer-right arm (`armL`, -x local): rests gently onto the knee, or reaches forward-right toward a right shell.
  rig.armL.rotation.set(
    0.24 + breathe + 0.48 * rightReach,
    (0.1 + 0.42 * spread) * rightReach,
    -0.22 * (1 - 0.82 * rightReach),
  );
  rig.foreL.rotation.set(
    0.76 - 0.68 * rightReach,
    0,
    0.36 * (1 - rightReach),
  );
}

/**
 * Project every vertex of the seated Islander (in rig metres, through the 45° orthographic camera)
 * across the calm seated pose and full left/centre/right reaches, so ShoreWorld can fit them inside
 * the scene strip with mathematical certainty that no hairstyle, hat, accessory or reaching hand
 * ever covers a shell, touch area, or bar/dots.
 */
function measureSeatedBounds(rig: IslanderRig, seatY: number): IslanderLocalBounds {
  const probe: SeatedIslander = { rig, seatY, bounds: { minX: 0, maxX: 0, minY: 0, maxY: 0, width: 0, height: 0, cx: 0 }, dispose: () => rig.dispose() };
  const samples: readonly SongIslanderPose[] = [
    { still: true, reachDir: null, reachStrength: 0, clock: 0, reducedMotion: true },
    { still: false, reachDir: -1, reachStrength: 1, clock: 0, reducedMotion: false },
    { still: false, reachDir: 0, reachStrength: 1, clock: 0, reducedMotion: false },
    { still: false, reachDir: 1, reachStrength: 1, clock: 0, reducedMotion: false },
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
  return { minX, maxX, minY, maxY, width: maxX - minX, height: maxY - minY, cx: (minX + maxX) / 2 };
}

/** Build the child's saved 3D Islander (`face: true`), seated cross-legged on the wet sand. */
export function buildSeatedIslander(look: IslanderLook = defaultLook, materials: IslanderMaterials): SeatedIslander {
  const rig = buildIslander(look, { face: true, materials });
  rig.root.name = 'islander';
  rig.shadow.name = 'islander.shadow';
  // Widen the contact shadow slightly to sit cleanly under the cross-legged base on the sand.
  rig.shadow.position.set(0, 0.002, -0.06);
  rig.shadow.scale.set(1.22, 1, 1.05);
  rig.shadow.renderOrder = 1;
  rig.root.traverse(o => { if ((o as Mesh).isMesh) o.frustumCulled = false; });

  const seatY = computeSeatOffset(rig);
  const bounds = measureSeatedBounds(rig, seatY);
  const seated: SeatedIslander = { rig, seatY, bounds, dispose: () => rig.dispose() };
  poseSeatedIslander(seated, { still: true, reachDir: null, reachStrength: 0, clock: 0, reducedMotion: true });
  return seated;
}
