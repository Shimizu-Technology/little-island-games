import { describe, expect, it, vi } from 'vitest';
import { Box3, Mesh, PerspectiveCamera, Raycaster, Vector3 } from 'three';
import {
  accessories,
  defaultLook,
  hairStyles,
  hats,
  outfits,
} from '../src/islander/look';
import { createMaterials } from '../src/arcade/kit3d/paint';
import {
  buildFlightRider,
  DEFAULT_GLIDER_DESIGN,
  poseFlightRider,
  TOUCH_OVAL_RX,
  TOUCH_OVAL_RY,
} from '../src/arcade/games/fruit-bat-flight/three/glider';
import {
  applyFlightCamera,
  flightView,
  WORLD_H,
} from '../src/arcade/games/fruit-bat-flight/three/view';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

// Matches head ellipsoid constants in src/arcade/kit3d/islander.ts.
const HEAD_RX = 0.2;
const HEAD_RY = 0.204;
const HEAD_RZ = 0.196;
const HEAD_CY = 0.16;
const EYE_X = 0.072;
const EYE_Y = 0.148;

function localFacePoint(x: number, y: number, out = 0.012): Vector3 {
  const dx = x / HEAD_RX;
  const dy = (y - HEAD_CY) / HEAD_RY;
  const z = -HEAD_RZ * Math.sqrt(Math.max(0.02, 1 - dx * dx - dy * dy));
  const nx = x / (HEAD_RX * HEAD_RX);
  const ny = (y - HEAD_CY) / (HEAD_RY * HEAD_RY);
  const nz = z / (HEAD_RZ * HEAD_RZ);
  const len = Math.hypot(nx, ny, nz) || 1;
  return new Vector3(x + (nx / len) * out, y + (ny / len) * out, z + (nz / len) * out);
}

describe('Islander on the woven leaf glider: eyes, wardrobe and touch oval', () => {
  it('keeps BOTH eyes unobstructed from the flight camera for every hairstyle x hat combo across hover, lift and dive', () => {
    const materials = createMaterials({ curved: false });
    const raycaster = new Raycaster();
    const view = flightView(390, 844);
    const cam = new PerspectiveCamera();
    applyFlightCamera(cam, view, 0);

    const eyeSamples = [
      { label: 'center', dx: 0, dy: 0 },
      { label: 'upper-iris', dx: 0, dy: 0.018 },
      { label: 'lower-iris', dx: 0, dy: -0.014 },
      { label: 'inner-iris', dx: -0.014, dy: 0.006 },
      { label: 'outer-iris', dx: 0.014, dy: 0.006 },
    ];

    const poses = [
      { label: 'hover-mid', yH: 0.5, secondsSinceLift: 0, hovering: true },
      { label: 'lift-top', yH: 0.88, secondsSinceLift: 0.15, hovering: false },
      { label: 'dive-low', yH: 0.12, secondsSinceLift: 1.0, hovering: false },
    ] as const;

    const blocked: string[] = [];

    for (const hairStyle of hairStyles) {
      for (const hat of hats) {
        const rig = buildFlightRider(
          { ...defaultLook, hairStyle, hat, accessory: 'none' },
          materials,
        );
        const headLit = rig.islander.head.children[0] as Mesh;
        const headInk = rig.islander.head.children[1] as Mesh;
        const faceMesh = rig.islander.head.children[rig.islander.head.children.length - 1] as Mesh;
        const gliderMeshes: Mesh[] = [];
        rig.gliderMount.traverse(o => {
          if ((o as Mesh).isMesh) gliderMeshes.push(o as Mesh);
        });
        const armMeshes: Mesh[] = [];
        for (const limb of [rig.islander.armL, rig.islander.foreL, rig.islander.armR, rig.islander.foreR]) {
          limb.traverse(o => {
            if ((o as Mesh).isMesh) armMeshes.push(o as Mesh);
          });
        }
        const targets = [headLit, headInk, faceMesh, ...gliderMeshes, ...armMeshes];

        for (const p of poses) {
          poseFlightRider(rig, {
            worldX: 0,
            worldY: p.yH * WORLD_H,
            secondsSinceLift: p.secondsSinceLift,
            hovering: p.hovering,
            clock: 0,
            reducedMotion: true,
          });
          rig.root.updateMatrixWorld(true);

          for (const side of [-1, 1] as const) {
            const eyeName = side < 0 ? 'L' : 'R';
            for (const pt of eyeSamples) {
              const worldPt = localFacePoint(side * EYE_X + side * pt.dx, EYE_Y + pt.dy).applyMatrix4(
                rig.islander.head.matrixWorld,
              );
              const dir = worldPt.clone().sub(cam.position).normalize();
              raycaster.set(cam.position, dir);
              const hits = raycaster.intersectObjects(targets, false);
              if (hits.length === 0 || hits[0].object !== faceMesh) {
                const blocker = hits[0]?.object === headInk
                  ? 'headInk'
                  : hits[0]?.object === headLit
                    ? 'headLit'
                    : gliderMeshes.includes(hits[0]?.object as Mesh)
                      ? 'glider'
                      : 'none';
                blocked.push(`${hairStyle} + ${hat} (${p.label}, eye ${eyeName} ${pt.label}, hit=${blocker})`);
              }
            }
          }
        }
        rig.dispose();
      }
    }

    materials.dispose();
    if (blocked.length > 0) console.log('FLIGHT EYES BLOCKED:', blocked.length, blocked.slice(0, 20));
    expect(blocked).toEqual([]);
  });

  it('builds every saved outfit and accessory cleanly on the glider', () => {
    const materials = createMaterials({ curved: false });
    for (const outfit of outfits) {
      const rig = buildFlightRider(
        {
          ...defaultLook,
          outfit,
          ...(outfit === 'mix' ? { top: 'aloha', bottom: 'skirt' } : {}),
        },
        materials,
      );
      expect(rig.islander.root.children.length).toBeGreaterThan(0);
      rig.dispose();
    }
    for (const accessory of accessories) {
      const rig = buildFlightRider({ ...defaultLook, accessory }, materials);
      expect(rig.islander.root.children.length).toBeGreaterThan(0);
      rig.dispose();
    }
    materials.dispose();
  });

  it('places the glider, feet, hat and hair crown outside the 0.06 H x 0.06 H touch oval while torso sits inside it', () => {
    const materials = createMaterials({ curved: false });
    const rig = buildFlightRider(
      { ...defaultLook, hairStyle: 'top-knot', hat: 'sunhat', shoes: 'sneakers' },
      materials,
    );
    poseFlightRider(rig, {
      worldX: 0,
      worldY: 0,
      secondsSinceLift: 0,
      hovering: true,
      clock: 0,
      reducedMotion: true,
    });
    rig.root.updateMatrixWorld(true);

    const ovalNormSq = (x: number, y: number) =>
      (x / TOUCH_OVAL_RX) * (x / TOUCH_OVAL_RX) + (y / TOUCH_OVAL_RY) * (y / TOUCH_OVAL_RY);

    // 1. Torso center sits squarely inside the 0.06 H x 0.06 H touch oval.
    const torsoBox = new Box3().setFromObject(rig.islander.spine.children[0]);
    const torsoCenter = torsoBox.getCenter(new Vector3());
    expect(ovalNormSq(torsoCenter.x, torsoCenter.y)).toBeLessThan(0.6);

    // 2. Every vertex of the woven leaf glider sits strictly outside the touch oval.
    const gliderBox = new Box3().setFromObject(rig.gliderMount);
    expect(gliderBox.min.y).toBeGreaterThan(TOUCH_OVAL_RY);

    // 3. Both feet/shins sit strictly outside the touch oval (trailing behind in -x).
    for (const shin of [rig.islander.shinL, rig.islander.shinR]) {
      const footWorld = new Vector3(0, -0.38, 0).applyMatrix4(shin.matrixWorld);
      expect(ovalNormSq(footWorld.x, footWorld.y)).toBeGreaterThan(1.5);
    }

    // 4. Hat and hair crown sit strictly outside the touch oval.
    const crownWorld = new Vector3(0, 0.34, 0).applyMatrix4(rig.islander.head.matrixWorld);
    expect(ovalNormSq(crownWorld.x, crownWorld.y)).toBeGreaterThan(1.4);

    // 5. Swappable glider design replaces only glider geometry without touching the Islander rig.
    const islanderRef = rig.islander.root;
    const altDesign = { ...DEFAULT_GLIDER_DESIGN, id: 'starlight' as const, name: 'Starlight Test', leafMain: '#5C7FD6' };
    rig.setGliderDesign(altDesign);
    expect(rig.gliderDesign.id).toBe('starlight');
    expect(rig.islander.root).toBe(islanderRef);

    rig.dispose();
    materials.dispose();
  });
});
