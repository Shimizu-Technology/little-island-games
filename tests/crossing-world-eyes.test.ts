import { describe, expect, it, vi } from 'vitest';
import { Mesh, Raycaster, Vector3 } from 'three';
import { defaultLook, hairStyles, hats } from '../src/islander/look';
import { buildIslander } from '../src/arcade/kit3d/islander';
import { createMaterials } from '../src/arcade/kit3d/paint';
import { CAMERA_YAW_DEG, cameraViewDirection } from '../src/arcade/games/crab-crossing/three/camera';
import { poseCrossingIslander, sampleHop } from '../src/arcade/games/crab-crossing/three/hop';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

// Matches head ellipsoid constants in src/arcade/kit3d/islander.ts.
const HEAD_RX = 0.2;
const HEAD_RY = 0.204;
const HEAD_RZ = 0.196;
const HEAD_CY = 0.16;
const EYE_X = 0.072;
const EYE_Y = 0.148;

function localFacePoint(x: number, y: number, out = 0.01): Vector3 {
  const dx = x / HEAD_RX;
  const dy = (y - HEAD_CY) / HEAD_RY;
  const z = -HEAD_RZ * Math.sqrt(Math.max(0.02, 1 - dx * dx - dy * dy));
  const nx = x / (HEAD_RX * HEAD_RX);
  const ny = (y - HEAD_CY) / (HEAD_RY * HEAD_RY);
  const nz = z / (HEAD_RZ * HEAD_RZ);
  const len = Math.hypot(nx, ny, nz) || 1;
  return new Vector3(x + (nx / len) * out, y + (ny / len) * out, z + (nz / len) * out);
}

describe('Islander eye visibility from the Crab Crossing game camera', () => {
  it('keeps both eyes unobstructed for every hairstyle and hat combination when facing the camera', () => {
    const materials = createMaterials({ curved: false });
    const [vx, vy, vz] = cameraViewDirection();
    const toCamera = new Vector3(vx, vy, vz).normalize();
    const rayDir = toCamera.clone().negate();
    const raycaster = new Raycaster();

    const facingAngles = [
      { label: 'hop-back', yaw: Math.PI },
      { label: 'facing-camera', yaw: Math.PI + (CAMERA_YAW_DEG * Math.PI) / 180 },
    ];

    const eyeSamples = [
      { label: 'center', dx: 0, dy: 0 },
      { label: 'upper-iris', dx: 0, dy: 0.02 },
      { label: 'lower-iris', dx: 0, dy: -0.016 },
      { label: 'inner-iris', dx: -0.016, dy: 0.008 },
      { label: 'outer-iris', dx: 0.016, dy: 0.008 },
    ];

    // Negative control: when facing away (yaw = 0), rays to the eyes must be blocked by the head.
    {
      const rig = buildIslander({ ...defaultLook, hairStyle: 'crop', hat: 'none' }, { face: true, materials });
      const headLit = rig.head.children[0] as Mesh;
      const faceMesh = rig.head.children[rig.head.children.length - 1] as Mesh;
      rig.root.rotation.y = 0;
      rig.root.updateMatrixWorld(true);
      const worldPt = localFacePoint(EYE_X, EYE_Y, 0.012).applyMatrix4(rig.head.matrixWorld);
      raycaster.set(worldPt.clone().addScaledVector(toCamera, 10), rayDir);
      const hits = raycaster.intersectObjects([headLit, faceMesh], false);
      expect(hits[0]?.object).toBe(headLit);
      rig.dispose();
    }

    const blocked: string[] = [];

    for (const hairStyle of hairStyles) {
      for (const hat of hats) {
        const rig = buildIslander(
          { ...defaultLook, hairStyle, hat, accessory: 'none' },
          { face: true, materials },
        );
        const headLit = rig.head.children[0] as Mesh;
        const headInk = rig.head.children[1] as Mesh;
        const faceMesh = rig.head.children[rig.head.children.length - 1] as Mesh;

        for (const mode of ['standing', 'crouch', 'mid-hop'] as const) {
          const progress = mode === 'mid-hop' ? 0.45 : 0;
          const crouch = mode === 'crouch' ? 1 : 0;
          const sample = sampleHop({
            fromRow: 0,
            fromCol: 4,
            toRow: mode === 'mid-hop' ? -1 : 0,
            toCol: 4,
            progress,
            direction: 'back',
            crouch,
          });
          poseCrossingIslander(rig, { sample, progress, crouch });

          for (const { label: faceLabel, yaw } of facingAngles) {
            rig.root.rotation.y = yaw;
            rig.root.updateMatrixWorld(true);

            for (const side of [-1, 1] as const) {
              const eyeName = side < 0 ? 'L' : 'R';
              for (const { label: ptLabel, dx, dy } of eyeSamples) {
                const worldPt = localFacePoint(side * EYE_X + side * dx, EYE_Y + dy, 0.012).applyMatrix4(rig.head.matrixWorld);
                const origin = worldPt.clone().addScaledVector(toCamera, 10);
                raycaster.set(origin, rayDir);
                const hits = raycaster.intersectObjects([headLit, headInk, faceMesh], false);
                if (hits.length === 0 || hits[0].object !== faceMesh) {
                  blocked.push(`${hairStyle} + ${hat} (${mode} ${faceLabel}, eye ${eyeName} ${ptLabel}, hit=${hits[0]?.object === headInk ? 'ink' : hits[0]?.object === headLit ? 'lit' : 'none'})`);
                }
              }
            }
          }
        }
        rig.dispose();
      }
    }

    materials.dispose();
    if (blocked.length > 0) console.log('BLOCKED:', blocked.length, blocked.slice(0, 30));
    expect(blocked).toEqual([]);
  });
});
