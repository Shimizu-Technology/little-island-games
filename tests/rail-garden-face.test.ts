import { describe, expect, it, vi } from 'vitest';
import { Mesh, Raycaster, Vector3 } from 'three';
import { accessories, defaultLook, hairStyles, hats, outfits, type IslanderLook } from '../src/islander/look';
import { buildIslander, type IslanderRig } from '../src/arcade/kit3d/islander';
import { createMaterials } from '../src/arcade/kit3d/paint';
import { TO_CAMERA } from '../src/arcade/games/rail-parade/three/camera';
import { FACING_CHILD, poseParadeIslander } from '../src/arcade/games/rail-parade/three/pose';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

// Matches the head ellipsoid in src/arcade/kit3d/islander.ts (as tests/crossing-world-eyes.test.ts does).
const HEAD_RX = 0.2, HEAD_RY = 0.204, HEAD_RZ = 0.196, HEAD_CY = 0.16;
const EYE_X = 0.072, EYE_Y = 0.148;

function localFacePoint(x: number, y: number, out = 0.012): Vector3 {
  const dx = x / HEAD_RX, dy = (y - HEAD_CY) / HEAD_RY;
  const z = -HEAD_RZ * Math.sqrt(Math.max(0.02, 1 - dx * dx - dy * dy));
  const nx = x / (HEAD_RX * HEAD_RX), ny = (y - HEAD_CY) / (HEAD_RY * HEAD_RY), nz = z / (HEAD_RZ * HEAD_RZ);
  const len = Math.hypot(nx, ny, nz) || 1;
  return new Vector3(x + (nx / len) * out, y + (ny / len) * out, z + (nz / len) * out);
}

const EYE_SAMPLES = [[0, 0], [0, 0.02], [0, -0.016], [-0.016, 0.008], [0.016, 0.008]] as const;
const toCamera = new Vector3(...TO_CAMERA).normalize();
const raycaster = new Raycaster();

/** Which eye samples the game camera cannot see on this posed rig. */
function hiddenEyes(rig: IslanderRig): string[] {
  rig.root.updateMatrixWorld(true);
  const headLit = rig.head.children[0] as Mesh, headInk = rig.head.children[1] as Mesh;
  const face = rig.head.children[rig.head.children.length - 1] as Mesh;
  // Anything of the rig can be in the way: hair, hats, hands.
  const blockers: Mesh[] = [];
  rig.root.traverse(o => { if ((o as Mesh).isMesh && o !== rig.shadow) blockers.push(o as Mesh); });
  const hidden: string[] = [];
  for (const side of [-1, 1]) {
    for (const [dx, dy] of EYE_SAMPLES) {
      const p = localFacePoint(side * (EYE_X + dx), EYE_Y + dy).applyMatrix4(rig.head.matrixWorld);
      raycaster.set(p.clone().addScaledVector(toCamera, 10), toCamera.clone().negate());
      const hit = raycaster.intersectObjects(blockers, false)[0];
      if (hit?.object !== face) hidden.push(`${side < 0 ? 'L' : 'R'}(${dx},${dy}) hit ${hit?.object === headLit ? 'head' : hit?.object === headInk ? 'ink' : hit ? 'other' : 'none'}`);
    }
  }
  return hidden;
}

const POSES = [
  { label: 'standing, looking at the child', yaw: FACING_CHILD, moving: false, travelled: 0 },
  { label: 'walking toward the camera', yaw: FACING_CHILD, moving: true, travelled: 0.5 },
  { label: 'mid-stride toward the camera', yaw: FACING_CHILD, moving: true, travelled: 1.25 },
] as const;

function check(look: IslanderLook, materials: ReturnType<typeof createMaterials>, blocked: string[]) {
  const rig = buildIslander(look, { face: true, materials });
  for (const pose of POSES) {
    poseParadeIslander(rig, { x: 0, z: 0, yaw: pose.yaw, moving: pose.moving, travelled: pose.travelled, reduceMotion: false });
    const hidden = hiddenEyes(rig);
    if (hidden.length) blocked.push(`${look.hairStyle} + ${look.hat} + ${look.outfit} + ${look.accessory} (${pose.label}): ${hidden.join(', ')}`);
  }
  rig.dispose();
}

describe("The Islander's face from Rail Parade's 65° view", () => {
  it('cannot be seen from behind (the check can fail)', () => {
    const materials = createMaterials({ curved: false });
    const rig = buildIslander({ ...defaultLook, hairStyle: 'crop' }, { face: true, materials });
    poseParadeIslander(rig, { x: 0, z: 0, yaw: 0, moving: true, travelled: 0.5, reduceMotion: false });
    expect(hiddenEyes(rig)).toHaveLength(10);
    rig.dispose();
    materials.dispose();
  });

  it('shows both eyes with every hairstyle and hat when the Islander faces the child', () => {
    const materials = createMaterials({ curved: false });
    const blocked: string[] = [];
    for (const hairStyle of hairStyles) for (const hat of hats) check({ ...defaultLook, hairStyle, hat, accessory: 'none' }, materials, blocked);
    materials.dispose();
    expect(blocked).toEqual([]);
  });

  it('shows both eyes with every outfit and accessory', () => {
    const materials = createMaterials({ curved: false });
    const blocked: string[] = [];
    for (const outfit of outfits) check({ ...defaultLook, outfit }, materials, blocked);
    for (const accessory of accessories) for (const hat of ['none', 'woven-sunhat', 'captain-cap'] as const) check({ ...defaultLook, accessory, hat, hairStyle: 'long-wavy' }, materials, blocked);
    materials.dispose();
    expect(blocked).toEqual([]);
  });
});
