import { describe, expect, it, vi } from 'vitest';
import { Box3, Mesh, PerspectiveCamera, Raycaster, Vector3, type Object3D } from 'three';
import { accessories, defaultLook, hairStyles, hats, outfits, type IslanderLook } from '../src/islander/look';
import { createMaterials } from '../src/arcade/kit3d/paint';
import {
  buildFlightRider,
  DEFAULT_GLIDER_DESIGN,
  FLIGHT_ISLANDER_SCALE,
  GLIDER_GRIP,
  poseFlightRider,
  TOUCH_OVAL_RX,
  TOUCH_OVAL_RY,
  type FlightRiderRig,
} from '../src/arcade/games/fruit-bat-flight/three/glider';
import { applyFlightCamera, flightView, WORLD_H } from '../src/arcade/games/fruit-bat-flight/three/view';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

// Head ellipsoid in src/arcade/kit3d/islander.ts.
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
  const n = new Vector3(x / HEAD_RX ** 2, (y - HEAD_CY) / HEAD_RY ** 2, z / HEAD_RZ ** 2).normalize();
  return new Vector3(x, y, z).addScaledVector(n, out);
}

/** Hover, lift (nose rising), fall (nose easing down) and dive (-30°). */
const POSES = [
  { label: 'hover', yH: 0.5, secondsSinceLift: 0, hovering: true },
  { label: 'lift', yH: 0.88, secondsSinceLift: 0.12, hovering: false },
  { label: 'fall', yH: 0.5, secondsSinceLift: 0.67, hovering: false },
  { label: 'dive', yH: 0.12, secondsSinceLift: 1.2, hovering: false },
] as const;

const EYE_SAMPLES = [[0, 0], [0, 0.018], [0, -0.014], [-0.014, 0.006], [0.014, 0.006]] as const;

function meshes(root: Object3D): Mesh[] {
  const out: Mesh[] = [];
  root.traverse(o => {
    if ((o as Mesh).isMesh && o.visible) out.push(o as Mesh);
  });
  return out;
}

describe('Islander on the woven leaf glider', () => {
  it('keeps both eyes clear for every hairstyle, hat and accessory in hover, lift, fall and dive', () => {
    const materials = createMaterials({ curved: false });
    const raycaster = new Raycaster();
    const cam = new PerspectiveCamera();
    applyFlightCamera(cam, flightView(390, 844), 0);
    const blocked: string[] = [];
    // Every hairstyle with every hat, then every accessory with every hairstyle and with every hat.
    const looks: IslanderLook[] = [];
    for (const hairStyle of hairStyles) for (const hat of hats) looks.push({ ...defaultLook, hairStyle, hat, accessory: 'none' });
    for (const accessory of accessories) {
      if (accessory === 'none') continue;
      for (const hairStyle of hairStyles) looks.push({ ...defaultLook, hairStyle, hat: 'none', accessory });
      for (const hat of hats) looks.push({ ...defaultLook, hat, accessory });
    }
    for (const look of looks) {
      const rig = buildFlightRider(look, materials);
      const face = rig.islander.head.children[rig.islander.head.children.length - 1] as Mesh;
      const targets = meshes(rig.root);
      for (const p of POSES) {
        poseFlightRider(rig, { worldX: 0, worldY: p.yH * WORLD_H, secondsSinceLift: p.secondsSinceLift, hovering: p.hovering, clock: 0, reducedMotion: true });
        rig.root.updateMatrixWorld(true);
        for (const side of [-1, 1] as const) {
          for (const [dx, dy] of EYE_SAMPLES) {
            const pt = localFacePoint(side * (EYE_X + dx), EYE_Y + dy).applyMatrix4(rig.islander.head.matrixWorld);
            raycaster.set(cam.position, pt.clone().sub(cam.position).normalize());
            const hit = raycaster.intersectObjects(targets, false)[0];
            if (!hit || hit.object !== face) blocked.push(`${look.hairStyle}+${look.hat}+${look.accessory} ${p.label} eye ${side}`);
          }
        }
      }
      rig.dispose();
    }
    materials.dispose();
    expect(blocked).toEqual([]);
  });

  it('draws the body where the counted oval is in every pose and outfit: the belly within 1.3% of H of the oval bottom', () => {
    const materials = createMaterials({ curved: false });
    const v = new Vector3();
    for (const outfit of outfits) {
      const rig = buildFlightRider({ ...defaultLook, outfit, ...(outfit === 'mix' ? { top: 'aloha', bottom: 'skirt' } : {}) }, materials);
      for (const p of POSES) {
        poseFlightRider(rig, { worldX: 0, worldY: 0, secondsSinceLift: p.secondsSinceLift, hovering: p.hovering, clock: 0, reducedMotion: true });
        rig.root.updateMatrixWorld(true);
        let belly = Infinity;
        let cx = 0;
        let n = 0;
        // A skirt or dress hangs off the hips and may swing below the oval; every other outfit's hips count as belly.
        const skirt = /dress|skirt|tutu|gown|skater|mix/.test(outfit);
        for (const m of [...rig.islander.spine.children, ...(skirt ? [] : rig.islander.hips.children)]) {
          if (!(m as Mesh).isMesh) continue;
          const pos = (m as Mesh).geometry.getAttribute('position');
          for (let i = 0; i < pos.count; i++) {
            v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
            belly = Math.min(belly, v.y);
            cx += v.x;
            n++;
          }
        }
        const tag = `${outfit} ${p.label}`;
        expect(Math.abs(belly - -TOUCH_OVAL_RY) / WORLD_H, tag).toBeLessThanOrEqual(0.013);
        expect(Math.abs(cx / n) / WORLD_H, `${tag} torso centre`).toBeLessThan(0.02);
      }
      rig.dispose();
    }
    materials.dispose();
  });

  it('keeps the glider, feet, hat and hair crown outside the touch oval in every pose, and the hands on the grip bar', () => {
    const materials = createMaterials({ curved: false });
    const rig: FlightRiderRig = buildFlightRider({ ...defaultLook, hairStyle: 'top-knot', hat: 'sunhat', shoes: 'sneakers' }, materials);
    const v = new Vector3();
    const inOval = (x: number, y: number) => (x / TOUCH_OVAL_RX) ** 2 + (y / TOUCH_OVAL_RY) ** 2;
    expect(FLIGHT_ISLANDER_SCALE).toBeCloseTo(0.92, 6);
    for (const p of POSES) {
      poseFlightRider(rig, { worldX: 0, worldY: 0, secondsSinceLift: p.secondsSinceLift, hovering: p.hovering, clock: 0, reducedMotion: true });
      rig.root.updateMatrixWorld(true);
      for (const m of meshes(rig.gliderMount)) {
        const pos = m.geometry.getAttribute('position');
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
          expect(inOval(v.x, v.y), `${p.label} glider`).toBeGreaterThan(1);
        }
      }
      for (const shin of [rig.islander.shinL, rig.islander.shinR]) {
        v.set(0, -0.38, 0).applyMatrix4(shin.matrixWorld);
        expect(inOval(v.x, v.y), `${p.label} foot`).toBeGreaterThan(1.5);
      }
      v.set(0, 0.34, 0).applyMatrix4(rig.islander.head.matrixWorld);
      expect(inOval(v.x, v.y), `${p.label} crown`).toBeGreaterThan(1.4);
      // Both hands stay on the grip bar however the glider pitches.
      const grip = new Vector3(...GLIDER_GRIP).applyMatrix4(rig.gliderMount.matrixWorld);
      const handBox = new Box3();
      for (const fore of [rig.islander.foreL, rig.islander.foreR]) handBox.expandByObject(fore);
      const handTop = handBox.max.y;
      expect(Math.abs(handTop - grip.y), `${p.label} hands at bar height`).toBeLessThan(0.12);
      expect(Math.abs((handBox.min.x + handBox.max.x) / 2 - grip.x), `${p.label} hands under the bar`).toBeLessThan(0.15);
    }
    // A new glider design replaces only the glider.
    const islanderRef = rig.islander.root;
    rig.setGliderDesign({ ...DEFAULT_GLIDER_DESIGN, id: 'starlight', name: 'Starlight Test', weaveLight: '#5C7FD6' });
    expect(rig.gliderDesign.id).toBe('starlight');
    expect(rig.islander.root).toBe(islanderRef);
    rig.dispose();
    materials.dispose();
  });

  it('builds every saved outfit and accessory on the glider', () => {
    const materials = createMaterials({ curved: false });
    for (const outfit of outfits) {
      const rig = buildFlightRider({ ...defaultLook, outfit, ...(outfit === 'mix' ? { top: 'aloha', bottom: 'skirt' } : {}) }, materials);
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
});
